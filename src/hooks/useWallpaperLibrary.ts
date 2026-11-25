import { useCallback, useEffect, useMemo, useState } from "react";
import { ALL_IMAGE_SOURCES, type AnimeImage } from "../types/image.ts";
import {
  createWallpaperFeedback,
  type WallpaperAspect,
  type WallpaperFeedback,
  type WallpaperSentiment,
} from "../utils/wallpaperPreferences.ts";
import { isSafeHttpsUrl, isSafeRemoteImageUrl } from "../utils/safeUrl.ts";
import { isOneOf, isPositiveNumber, isRecord } from "../utils/typeGuards.ts";
import {
  archiveFavorite,
  pruneArchivedFavorites,
  readArchivedFavoriteUrl,
  removeArchivedFavorite,
} from "../services/favoriteImageStore.ts";

const STORAGE_KEY = "moemoe-wallpaper-library";
const MAX_FAVORITES = 50;
const MAX_BLOCKED_URLS = 200;
const MAX_FEEDBACK = 300;

/** Ceiling on a single background archive download. */
const ARCHIVE_TIMEOUT_MS = 30_000;

interface WallpaperLibraryData {
  favorites: AnimeImage[];
  blockedUrls: string[];
  feedback: WallpaperFeedback[];
}

/** Image URLs: HTTPS anywhere, or this origin's bundled wallpapers. */
function isSafeRemoteUrl(value: unknown): value is string {
  return isSafeRemoteImageUrl(value);
}

const VALID_SENTIMENTS: readonly WallpaperSentiment[] = ["liked", "disliked"];
const VALID_ASPECTS: readonly WallpaperAspect[] = [
  "landscape",
  "portrait",
  "square",
];

function sanitizeFavorite(item: unknown): AnimeImage[] {
  // The bundled wallpapers live on this origin, which is plain http under
  // the dev server; the links below stay HTTPS-only.
  if (!(isRecord(item) && isSafeRemoteUrl(item.url))) {
    return [];
  }
  const sanitized: AnimeImage = { url: item.url };
  if (isSafeHttpsUrl(item.proxiedUrl)) {
    sanitized.proxiedUrl = item.proxiedUrl;
  }
  if (isSafeHttpsUrl(item.sourceUrl)) {
    sanitized.sourceUrl = item.sourceUrl;
  }
  if (isSafeHttpsUrl(item.artistHref)) {
    sanitized.artistHref = item.artistHref;
  }
  if (typeof item.animeName === "string") {
    sanitized.animeName = item.animeName.slice(0, 500);
  }
  if (typeof item.artistName === "string") {
    sanitized.artistName = item.artistName.slice(0, 500);
  }
  if (isOneOf(item.source, ALL_IMAGE_SOURCES)) {
    sanitized.source = item.source;
  }
  const { dimensions } = item;
  if (
    isRecord(dimensions) &&
    isPositiveNumber(dimensions.width) &&
    isPositiveNumber(dimensions.height)
  ) {
    sanitized.dimensions = {
      width: dimensions.width,
      height: dimensions.height,
    };
  }
  return [sanitized];
}

function sanitizeFeedbackEntry(item: unknown): WallpaperFeedback[] {
  if (
    !(
      isRecord(item) &&
      isSafeRemoteUrl(item.url) &&
      isOneOf(item.sentiment, VALID_SENTIMENTS)
    )
  ) {
    return [];
  }
  return [
    {
      url: item.url,
      sentiment: item.sentiment,
      source: isOneOf(item.source, ALL_IMAGE_SOURCES) ? item.source : undefined,
      artist:
        typeof item.artist === "string"
          ? item.artist.trim().toLocaleLowerCase().slice(0, 200) || undefined
          : undefined,
      aspect: isOneOf(item.aspect, VALID_ASPECTS) ? item.aspect : undefined,
      updatedAt:
        typeof item.updatedAt === "number" && Number.isFinite(item.updatedAt)
          ? item.updatedAt
          : 0,
    },
  ];
}

/** Newest entry per URL, newest first. */
function dedupeFeedback(entries: WallpaperFeedback[]): WallpaperFeedback[] {
  const seen = new Set<string>();
  return entries
    .slice()
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .filter((entry) => {
      if (seen.has(entry.url)) {
        return false;
      }
      seen.add(entry.url);
      return true;
    });
}

function sanitizeWallpaperLibrary(value: unknown): WallpaperLibraryData {
  if (!isRecord(value)) {
    return { favorites: [], blockedUrls: [], feedback: [] };
  }
  const favorites = Array.isArray(value.favorites)
    ? value.favorites.flatMap(sanitizeFavorite).slice(0, MAX_FAVORITES)
    : [];
  const blockedUrls = Array.isArray(value.blockedUrls)
    ? [...new Set(value.blockedUrls.filter(isSafeRemoteUrl))].slice(
        0,
        MAX_BLOCKED_URLS,
      )
    : [];
  const feedback = Array.isArray(value.feedback)
    ? dedupeFeedback(value.feedback.flatMap(sanitizeFeedbackEntry)).slice(
        0,
        MAX_FEEDBACK,
      )
    : [];
  return { favorites, blockedUrls, feedback };
}

function upsertFeedback(
  feedback: readonly WallpaperFeedback[],
  entry: WallpaperFeedback,
): WallpaperFeedback[] {
  return [entry, ...feedback.filter((item) => item.url !== entry.url)].slice(
    0,
    MAX_FEEDBACK,
  );
}

function useWallpaperLibrary() {
  const [library, setLibrary] = useState<WallpaperLibraryData>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return saved
        ? sanitizeWallpaperLibrary(JSON.parse(saved))
        : { favorites: [], blockedUrls: [], feedback: [] };
    } catch {
      return { favorites: [], blockedUrls: [], feedback: [] };
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    } catch {
      // Keep the in-memory library when persistent storage is unavailable.
    }
  }, [library]);

  const favoriteUrls = useMemo(
    () => new Set(library.favorites.map((image) => image.url)),
    [library.favorites],
  );

  const toggleFavorite = useCallback((image: AnimeImage) => {
    setLibrary((current) => {
      const exists = current.favorites.some((item) => item.url === image.url);
      if (exists) {
        removeArchivedFavorite(image.url).catch(() => undefined);
      } else {
        // Archiving runs alongside the state update rather than gating it, so
        // marking a favourite stays instant even on a slow connection. A
        // failure just leaves the favourite loading from the network.
        archiveFavorite(image, AbortSignal.timeout(ARCHIVE_TIMEOUT_MS)).catch(
          () => undefined,
        );
      }
      return {
        ...current,
        favorites: exists
          ? current.favorites.filter((item) => item.url !== image.url)
          : [image, ...current.favorites].slice(0, MAX_FAVORITES),
        blockedUrls: exists
          ? current.blockedUrls
          : current.blockedUrls.filter((url) => url !== image.url),
        feedback: exists
          ? current.feedback.filter(
              (entry) => entry.url !== image.url || entry.sentiment !== "liked",
            )
          : upsertFeedback(
              current.feedback,
              createWallpaperFeedback(image, "liked"),
            ),
      };
    });
  }, []);

  const removeFavorite = useCallback((url: string) => {
    removeArchivedFavorite(url).catch(() => undefined);
    setLibrary((current) => ({
      ...current,
      favorites: current.favorites.filter((image) => image.url !== url),
      feedback: current.feedback.filter(
        (entry) => entry.url !== url || entry.sentiment !== "liked",
      ),
    }));
  }, []);

  const blockWallpaper = useCallback((image: AnimeImage) => {
    removeArchivedFavorite(image.url).catch(() => undefined);
    setLibrary((current) => ({
      favorites: current.favorites.filter((item) => item.url !== image.url),
      blockedUrls: [image.url, ...current.blockedUrls]
        .filter((url, index, urls) => urls.indexOf(url) === index)
        .slice(0, MAX_BLOCKED_URLS),
      feedback: upsertFeedback(
        current.feedback,
        createWallpaperFeedback(image, "disliked"),
      ),
    }));
  }, []);

  const isFavorite = useCallback(
    (url: string | undefined) => Boolean(url && favoriteUrls.has(url)),
    [favoriteUrls],
  );

  // Blob URLs for favourites whose bytes are archived, so the gallery keeps
  // working after a provider rotates or deletes the original path.
  const [archivedUrls, setArchivedUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    let cancelled = false;
    const urls = library.favorites.map((image) => image.url);

    const loadArchivedUrls = async () => {
      const resolved = await Promise.all(
        urls.map(
          async (url) => [url, await readArchivedFavoriteUrl(url)] as const,
        ),
      );
      if (cancelled) {
        return;
      }
      setArchivedUrls(
        Object.fromEntries(
          resolved.filter((entry): entry is [string, string] =>
            Boolean(entry[1]),
          ),
        ),
      );
    };

    loadArchivedUrls().catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [library.favorites]);

  // Drop archived blobs for anything no longer favourited, which covers
  // unfavouriting in another tab and settings imports.
  useEffect(() => {
    pruneArchivedFavorites(library.favorites.map((image) => image.url)).catch(
      () => undefined,
    );
  }, [library.favorites]);

  const resolveFavoriteUrl = useCallback(
    (url: string) => archivedUrls[url] ?? url,
    [archivedUrls],
  );

  return {
    resolveFavoriteUrl,
    favorites: library.favorites,
    blockedUrls: library.blockedUrls,
    feedback: library.feedback,
    isFavorite,
    toggleFavorite,
    removeFavorite,
    blockWallpaper,
  };
}

export { sanitizeWallpaperLibrary, useWallpaperLibrary };
export type { WallpaperLibraryData };
