/*
 * Parts of the File System Access API and User-Agent Client Hints that
 * Chromium ships but TypeScript's DOM library does not describe yet. Every
 * member is optional, because other browsers do not have them: code must
 * check before calling, which is exactly what the types should force.
 */

interface DirectoryPickerOptions {
  /** Remembers the last directory per id across sessions. */
  id?: string;
  mode?: "read" | "readwrite";
  startIn?: "desktop" | "documents" | "downloads" | "pictures";
}

interface FileSystemHandlePermissionDescriptor {
  mode?: "read" | "readwrite";
}

interface FileSystemHandle {
  queryPermission?: (
    descriptor?: FileSystemHandlePermissionDescriptor,
  ) => Promise<PermissionState>;
  requestPermission?: (
    descriptor?: FileSystemHandlePermissionDescriptor,
  ) => Promise<PermissionState>;
}

interface Window {
  showDirectoryPicker?: (
    options?: DirectoryPickerOptions,
  ) => Promise<FileSystemDirectoryHandle>;
}

interface NavigatorUABrand {
  brand: string;
  version: string;
}

interface NavigatorUAData {
  readonly brands: readonly NavigatorUABrand[];
  readonly mobile: boolean;
}

interface Navigator {
  readonly userAgentData?: NavigatorUAData;
}
