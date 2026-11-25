import { useCallback, useEffect, useRef, useState } from "react";
import type { AnimeImage, ImageSource } from "../../types/image.ts";
import type { ImageAspectPreference } from "../../types/settings.ts";
import type { WallpaperFeedback } from "../../utils/wallpaperPreferences.ts";
import {
  getDayPeriod,
  pickBuiltinWallpaper,
  shouldSwapBuiltinForPeriod,
  type DayPeriod,
} from "../../services/builtinWallpapers.ts";
import { toError } from "../../utils/typeGuards.ts";
import { getViewportDimensions } from "./aspectMatching.ts";
import {
  loadWallpaper,
  type LoadedWallpaper,
  type WallpaperRequest,
} from "./loadWallpaper.ts";

/** Length of the blur-out before a new wallpaper fades in. */
const TRANSITION_DELAY_MS = 300;
/**
 * Pause after a wallpaper appears before the next one is fetched, so the
 * prefetch never competes with the image the viewer is waiting for.
 */
const PREFETCH_DELAY_MS = 4000;
/** How often to check whether the time of day has turned. */
const PERIOD_CHECK_INTERVAL_MS = 60_000;

interface WallpaperLoaderOptions {
  sources: readonly ImageSource[];
  allowNSFW: boolean;
  aspectPreference: ImageAspectPreference;
  matchTimeOfDay: boolean;
  excludedUrls: readonly string[];
  feedback: readonly WallpaperFeedback[];
  onImageLoad?: (image: AnimeImage) => void;
  onImageError?: (error: Error) => void;
}

interface Prefetch {
  /** The settings it was made for; a mismatch makes it useless. */
  key: string;
  dayPeriod?: DayPeriod;
  controller: AbortController;
  promise: Promise<LoadedWallpaper | null>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * Owns which wallpaper is on screen and how the next one is found.
 *
 * After each wallpaper appears, the next one is fetched and decoded in the
 * background. A refresh then only waits for the blur transition, not for a
 * provider and a multi-megabyte download. A prefetch is discarded when the
 * settings it was made for change, when it was since blocked, or when the
 * time of day has turned.
 */
export function useWallpaperLoader({
  sources,
  allowNSFW,
  aspectPreference,
  matchTimeOfDay,
  excludedUrls,
  feedback,
  onImageLoad,
  onImageError,
}: WallpaperLoaderOptions) {
  const [currentImage, setCurrentImage] = useState<AnimeImage | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const preloadedElementRef = useRef<HTMLImageElement | null>(null);
  const currentImageRef = useRef<AnimeImage | null>(null);
  const sequenceRef = useRef(0);
  const loadControllerRef = useRef<AbortController | null>(null);
  const prefetchRef = useRef<Prefetch | null>(null);
  const prefetchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLoadingRef = useRef(false);

  // Read at call time rather than captured, so blocking an image or liking
  // one does not restart the current load, and a parent that passes fresh
  // callbacks each render does not trigger a reload either.
  const excludedUrlsRef = useRef(excludedUrls);
  const feedbackRef = useRef(feedback);
  const onImageLoadRef = useRef(onImageLoad);
  const onImageErrorRef = useRef(onImageError);
  useEffect(() => {
    excludedUrlsRef.current = excludedUrls;
    feedbackRef.current = feedback;
    onImageLoadRef.current = onImageLoad;
    onImageErrorRef.current = onImageError;
  }, [excludedUrls, feedback, onImageLoad, onImageError]);

  const loadKey = `${sources.join(",")}|${allowNSFW}|${aspectPreference}|${matchTimeOfDay}`;

  const display = useCallback((image: AnimeImage) => {
    currentImageRef.current = image;
    setCurrentImage(image);
    setIsTransitioning(false);
    setErrorMessage(null);
    onImageLoadRef.current?.(image);
  }, []);

  const currentPeriod = useCallback(
    (): DayPeriod | undefined =>
      matchTimeOfDay ? getDayPeriod(new Date()) : undefined,
    [matchTimeOfDay],
  );

  const buildRequest = useCallback(
    (signal: AbortSignal, previousUrl?: string): WallpaperRequest => ({
      sources,
      allowNSFW,
      aspectPreference,
      viewport: getViewportDimensions(),
      dayPeriod: currentPeriod(),
      excludedUrls: excludedUrlsRef.current,
      feedback: feedbackRef.current,
      previousUrl,
      signal,
      startedAt: Date.now(),
    }),
    [sources, allowNSFW, aspectPreference, currentPeriod],
  );

  const cancelPrefetch = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      globalThis.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
    prefetchRef.current?.controller.abort();
    prefetchRef.current = null;
  }, []);

  const schedulePrefetch = useCallback(() => {
    cancelPrefetch();
    prefetchTimerRef.current = globalThis.setTimeout(() => {
      prefetchTimerRef.current = null;
      // A hidden tab gains nothing from a ready wallpaper; the next refresh
      // simply loads one the normal way.
      if (document.visibilityState !== "visible") {
        return;
      }
      const controller = new AbortController();
      prefetchRef.current = {
        key: loadKey,
        dayPeriod: currentPeriod(),
        controller,
        promise: loadWallpaper(
          buildRequest(controller.signal, currentImageRef.current?.url),
        ).catch(() => null),
      };
    }, PREFETCH_DELAY_MS);
  }, [buildRequest, cancelPrefetch, currentPeriod, loadKey]);

  /** The prefetched wallpaper, if it is still the right one to show. */
  const takePrefetch =
    useCallback(async (): Promise<LoadedWallpaper | null> => {
      const prefetch = prefetchRef.current;
      prefetchRef.current = null;
      // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome does not track writes through ref.current; it is null until the first prefetch starts.
      if (!prefetch) {
        return null;
      }
      if (prefetch.key !== loadKey || prefetch.dayPeriod !== currentPeriod()) {
        prefetch.controller.abort();
        return null;
      }
      // An in-flight prefetch is usually most of the way there; waiting for it
      // beats starting over.
      const result = await prefetch.promise;
      if (
        !result ||
        excludedUrlsRef.current.includes(result.image.url) ||
        result.image.url === currentImageRef.current?.url
      ) {
        return null;
      }
      return result;
    }, [currentPeriod, loadKey]);

  const refresh = useCallback(async () => {
    loadControllerRef.current?.abort();
    const controller = new AbortController();
    loadControllerRef.current = controller;
    sequenceRef.current += 1;
    const sequence = sequenceRef.current;
    const isStale = () =>
      controller.signal.aborted || sequence !== sequenceRef.current;

    if (prefetchTimerRef.current !== null) {
      globalThis.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
    setErrorMessage(null);
    setIsTransitioning(true);
    isLoadingRef.current = true;

    try {
      // The transition and the fetch run together; the image appears as soon
      // as both are done.
      const [loaded] = await Promise.all([
        (async () =>
          (await takePrefetch()) ??
          loadWallpaper(
            buildRequest(controller.signal, currentImageRef.current?.url),
          ))(),
        delay(TRANSITION_DELAY_MS),
      ]);
      if (isStale()) {
        return;
      }
      preloadedElementRef.current = loaded.element;
      display(loaded.image);
      schedulePrefetch();
    } catch (error) {
      if (isStale() || isAbortError(error)) {
        return;
      }
      const lines = [
        "Failed to load image.",
        `imageSources: ${sources.join(", ")}`,
        `allowNSFW: ${allowNSFW}`,
      ];
      const { message } = toError(error);
      if (message) {
        lines.push("--- inner error ---", message);
      }
      setErrorMessage(lines.join("\n"));
      setIsTransitioning(false);
      onImageErrorRef.current?.(toError(error));
    } finally {
      if (sequence === sequenceRef.current) {
        isLoadingRef.current = false;
      }
    }
  }, [
    allowNSFW,
    buildRequest,
    display,
    schedulePrefetch,
    sources,
    takePrefetch,
  ]);

  /**
   * Shows a wallpaper the user has already seen, for history navigation. No
   * provider request and no preload: the browser still holds it, so going
   * back should be instant.
   */
  const showImage = useCallback(
    (image: AnimeImage) => {
      loadControllerRef.current?.abort();
      sequenceRef.current += 1;
      isLoadingRef.current = false;
      // The preloaded element belongs to the outgoing image; edge-colour
      // extraction re-reads the incoming one on demand.
      preloadedElementRef.current = null;
      display(image);
    },
    [display],
  );

  // Load when mounted and whenever the settings that shape a load change.
  // The prefetch made for the old settings goes with them.
  useEffect(() => {
    cancelPrefetch();
    refresh().catch(() => undefined);
    return () => {
      loadControllerRef.current?.abort();
      cancelPrefetch();
    };
  }, [refresh, cancelPrefetch]);

  // When the time of day turns, a bundled wallpaper painted for the previous
  // period is swapped for one that fits, if there is one. Other providers'
  // images are left alone: they carry no time of day.
  useEffect(() => {
    if (!matchTimeOfDay) {
      return;
    }
    const check = () => {
      const image = currentImageRef.current;
      // Nothing on screen yet, or a load is running and will pick for the new
      // period itself.
      // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome does not track writes through ref.current; both change during a load.
      if (!image || isLoadingRef.current) {
        return;
      }
      const period = getDayPeriod(new Date());
      if (shouldSwapBuiltinForPeriod(image.url, period)) {
        showImage({
          ...pickBuiltinWallpaper({ currentUrl: image.url, period }),
          source: image.source,
        });
      }
    };
    const interval = globalThis.setInterval(check, PERIOD_CHECK_INTERVAL_MS);
    return () => globalThis.clearInterval(interval);
  }, [matchTimeOfDay, showImage]);

  return {
    currentImage,
    isTransitioning,
    errorMessage,
    setErrorMessage,
    preloadedElementRef,
    refresh,
    showImage,
  };
}
