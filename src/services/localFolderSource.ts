import type { AnimeImage } from "../types/image.ts";
import { ProviderSetupError } from "./imageApiUtils.ts";

/**
 * A folder on the user's disk, picked with the File System Access API, as an
 * image source.
 *
 * The directory handle is kept in IndexedDB so the folder survives reloads.
 * The browser still asks again for permission in a later session; that needs
 * a click, so until then the source reports itself as needing setup instead
 * of failing silently.
 *
 * Only Chromium-based browsers implement directory picking. Elsewhere the
 * source is hidden, and if it was switched on anyway -- by importing settings
 * or editing storage -- the app warns instead of pretending it works.
 */

const DATABASE_NAME = "moemoe-local-folder";
const DATABASE_VERSION = 1;
const STORE_NAME = "handles";
const HANDLE_KEY = "directory";
const PICKER_ID = "moemoe-wallpapers";

const IMAGE_EXTENSION_PATTERN = /\.(?:avif|gif|jpe?g|png|webp)$/i;
const FILE_EXTENSION_PATTERN = /\.[^.]+$/;
const CHROMIUM_USER_AGENT_PATTERN = /\b(?:Chrome|Chromium|Edg)\//;
/** Chrome and Firefox on iOS are WebKit underneath. */
const IOS_WRAPPER_PATTERN = /\bFxiOS\b|\bCriOS\b/;
/** Enough for a big wallpaper folder; stops a mistaken pick of a whole drive. */
const MAX_LISTED_FILES = 5000;
const MAX_IMAGE_BYTES = 50 * 1024 * 1024;
/** How long a folder listing is reused before the disk is read again. */
const LISTING_TTL_MS = 5 * 60_000;
/**
 * Blob URLs kept alive: the one on screen, a prefetched next one, and enough
 * for the 20-step history to go back without a broken image.
 */
const MAX_LIVE_OBJECT_URLS = 25;

type LocalFolderErrorCode =
  | "unsupported"
  | "not-configured"
  | "permission"
  | "empty";

class LocalFolderError extends ProviderSetupError {
  readonly code: LocalFolderErrorCode;

  constructor(code: LocalFolderErrorCode, message: string) {
    super(message, "setup");
    this.code = code;
  }
}

// ------------------------------------------------------------------
// Browser support
// ------------------------------------------------------------------

/**
 * True in Chromium-based browsers (Chrome, Edge, Opera, Brave, Arc...).
 * Client Hints are authoritative where present; the user-agent string covers
 * the rest. Feature detection alone is not enough: some browsers expose a
 * stub `showDirectoryPicker` that is not usable.
 */
function isChromiumBrowser(nav: Navigator | undefined = globalThis.navigator) {
  if (!nav) {
    return false;
  }
  const brands = nav.userAgentData?.brands;
  if (brands && brands.length > 0) {
    return brands.some((entry) => entry.brand === "Chromium");
  }
  const userAgent = nav.userAgent ?? "";
  return (
    CHROMIUM_USER_AGENT_PATTERN.test(userAgent) &&
    !IOS_WRAPPER_PATTERN.test(userAgent)
  );
}

/** Whether this browser can use a local folder as a wallpaper source. */
function isLocalFolderSupported(): boolean {
  return (
    "window" in globalThis &&
    typeof globalThis.window.showDirectoryPicker === "function" &&
    isChromiumBrowser()
  );
}

// ------------------------------------------------------------------
// Handle persistence
// ------------------------------------------------------------------

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available"));
  }
  const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
  request.addEventListener("upgradeneeded", () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) {
      request.result.createObjectStore(STORE_NAME);
    }
  });
  return requestResult(request);
}

function isDirectoryHandle(value: unknown): value is FileSystemDirectoryHandle {
  return (
    typeof FileSystemDirectoryHandle !== "undefined" &&
    value instanceof FileSystemDirectoryHandle
  );
}

async function loadStoredHandle(): Promise<FileSystemDirectoryHandle | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const value: unknown = await requestResult(
      transaction.objectStore(STORE_NAME).get(HANDLE_KEY),
    );
    return isDirectoryHandle(value) ? value : null;
  } finally {
    database.close();
  }
}

async function storeHandle(handle: FileSystemDirectoryHandle | null) {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    if (handle) {
      await requestResult(store.put(handle, HANDLE_KEY));
    } else {
      await requestResult(store.delete(HANDLE_KEY));
    }
  } finally {
    database.close();
  }
}

// ------------------------------------------------------------------
// State shared with the settings screen
// ------------------------------------------------------------------

interface LocalFolderStatus {
  /** Folder name as the browser reports it; never a full path. */
  name?: string;
  permission: PermissionState | "none";
  imageCount?: number;
}

let status: LocalFolderStatus = { permission: "none" };
/**
 * Bumped whenever the chosen folder changes or is forgotten, so an image
 * fetched in advance from the old folder can be recognised and dropped.
 */
let generation = 0;
const listeners = new Set<() => void>();
let listing: { at: number; files: FileSystemFileHandle[] } | null = null;
/** Live blob URLs by file path, oldest first. */
const objectUrls = new Map<string, string>();

function setStatus(next: LocalFolderStatus) {
  status = next;
  for (const listener of listeners) {
    listener();
  }
}

function getLocalFolderStatus(): LocalFolderStatus {
  return status;
}

function getLocalFolderGeneration(): number {
  return generation;
}

function subscribeLocalFolder(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function queryReadPermission(
  handle: FileSystemDirectoryHandle,
): Promise<PermissionState> {
  return (await handle.queryPermission?.({ mode: "read" })) ?? "granted";
}

/** Reads the stored folder and its permission, without prompting. */
async function refreshLocalFolderStatus(): Promise<LocalFolderStatus> {
  if (!isLocalFolderSupported()) {
    setStatus({ permission: "none" });
    return status;
  }
  const handle = await loadStoredHandle().catch(() => null);
  if (!handle) {
    setStatus({ permission: "none" });
    return status;
  }
  setStatus({
    name: handle.name,
    permission: await queryReadPermission(handle),
    imageCount: status.name === handle.name ? status.imageCount : undefined,
  });
  return status;
}

/**
 * Opens the folder picker. Must run from a click. Returns false when the user
 * cancels.
 */
async function chooseLocalFolder(): Promise<boolean> {
  const picker = isLocalFolderSupported()
    ? globalThis.window.showDirectoryPicker
    : undefined;
  if (!picker) {
    throw new LocalFolderError(
      "unsupported",
      "Local folders need a Chromium-based browser.",
    );
  }
  let handle: FileSystemDirectoryHandle;
  try {
    handle = await picker({ id: PICKER_ID, mode: "read", startIn: "pictures" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return false;
    }
    throw error;
  }
  await storeHandle(handle);
  listing = null;
  generation += 1;
  const files = await listImages(handle);
  setStatus({
    name: handle.name,
    permission: "granted",
    imageCount: files.length,
  });
  return true;
}

/** Asks again for access to the stored folder. Must run from a click. */
async function regrantLocalFolder(): Promise<boolean> {
  const handle = await loadStoredHandle();
  if (!handle) {
    return false;
  }
  const permission =
    (await handle.requestPermission?.({ mode: "read" })) ?? "granted";
  listing = null;
  setStatus({
    name: handle.name,
    permission,
    imageCount:
      permission === "granted" ? (await listImages(handle)).length : undefined,
  });
  return permission === "granted";
}

/**
 * Forgets the folder. Blob URLs already handed out stay valid -- one may be
 * on screen or in the history -- and age out through the usual limit.
 */
async function forgetLocalFolder() {
  await storeHandle(null);
  listing = null;
  generation += 1;
  setStatus({ permission: "none" });
}

// ------------------------------------------------------------------
// Reading images
// ------------------------------------------------------------------

/** Image files directly inside the folder and its subfolders. */
async function listImages(
  directory: FileSystemDirectoryHandle,
  now = Date.now(),
): Promise<FileSystemFileHandle[]> {
  if (listing && now - listing.at < LISTING_TTL_MS) {
    return listing.files;
  }
  const files: FileSystemFileHandle[] = [];
  const pending: FileSystemDirectoryHandle[] = [directory];
  while (pending.length > 0 && files.length < MAX_LISTED_FILES) {
    const current = pending.pop();
    if (!current) {
      break;
    }
    // Walking a directory tree is inherently sequential per directory.
    // biome-ignore lint/performance/noAwaitInLoops: each directory's entries are only known once the parent has been read.
    for await (const entry of current.values()) {
      if (entry.kind === "directory") {
        pending.push(entry);
      } else if (IMAGE_EXTENSION_PATTERN.test(entry.name)) {
        files.push(entry);
        if (files.length >= MAX_LISTED_FILES) {
          break;
        }
      }
    }
  }
  listing = { at: now, files };
  return files;
}

/** A blob URL for `file`, reusing a live one and retiring the oldest. */
function objectUrlFor(key: string, file: File): string {
  const existing = objectUrls.get(key);
  if (existing) {
    // Re-insert so it counts as recently used.
    objectUrls.delete(key);
    objectUrls.set(key, existing);
    return existing;
  }
  const url = URL.createObjectURL(file);
  objectUrls.set(key, url);
  while (objectUrls.size > MAX_LIVE_OBJECT_URLS) {
    const [oldestKey, oldestUrl] = objectUrls.entries().next().value ?? [];
    if (oldestKey === undefined || oldestUrl === undefined) {
      break;
    }
    URL.revokeObjectURL(oldestUrl);
    objectUrls.delete(oldestKey);
  }
  return url;
}

function stripExtension(name: string): string {
  return name.replace(FILE_EXTENSION_PATTERN, "");
}

/** A random image from the chosen folder, as a same-tab blob URL. */
async function fetchFromLocalFolder(
  signal?: AbortSignal,
  random = Math.random,
): Promise<AnimeImage> {
  if (!isLocalFolderSupported()) {
    throw new LocalFolderError(
      "unsupported",
      "This browser cannot read local folders. Use a Chromium-based browser such as Chrome or Edge.",
    );
  }
  const handle = await loadStoredHandle();
  if (!handle) {
    throw new LocalFolderError(
      "not-configured",
      "No local folder is selected. Choose one in Settings → Images.",
    );
  }
  if ((await queryReadPermission(handle)) !== "granted") {
    setStatus({ name: handle.name, permission: "prompt" });
    throw new LocalFolderError(
      "permission",
      "Access to the local folder has to be granted again in Settings → Images.",
    );
  }
  signal?.throwIfAborted();

  const files = await listImages(handle);
  if (status.imageCount !== files.length || status.permission !== "granted") {
    setStatus({
      name: handle.name,
      permission: "granted",
      imageCount: files.length,
    });
  }
  if (files.length === 0) {
    throw new LocalFolderError("empty", "The local folder contains no images.");
  }

  const fileHandle =
    files[Math.min(files.length - 1, Math.floor(random() * files.length))];
  if (!fileHandle) {
    throw new LocalFolderError("empty", "The local folder contains no images.");
  }
  const file = await fileHandle.getFile();
  signal?.throwIfAborted();
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`Local image is too large: ${file.name}`);
  }

  return {
    url: objectUrlFor(
      `${fileHandle.name}|${file.size}|${file.lastModified}`,
      file,
    ),
    animeName: stripExtension(file.name),
    artistName: handle.name,
    isLocal: true,
  };
}

export {
  chooseLocalFolder,
  fetchFromLocalFolder,
  forgetLocalFolder,
  getLocalFolderGeneration,
  getLocalFolderStatus,
  isChromiumBrowser,
  isLocalFolderSupported,
  LocalFolderError,
  refreshLocalFolderStatus,
  regrantLocalFolder,
  subscribeLocalFolder,
};
export type { LocalFolderErrorCode, LocalFolderStatus };
