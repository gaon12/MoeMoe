import { useCallback, useEffect, useRef, useState } from "react";
import type { AnimeImage, ImageSource } from "../../types/image.ts";
import type { ImageAspectPreference } from "../../types/settings.ts";
import type { WallpaperFeedback } from "../../utils/wallpaperPreferences.ts";
import {
  getDayPeriod,
  pickBuiltinWallpaper,
  shouldSwapBuiltin,
  type WallpaperContext,
} from "../../services/builtinWallpapers.ts";
import {
  getCurrentWallpaperWeather,
  subscribeCurrentWeather,
} from "../../services/currentWeather.ts";
import { getLocalFolderGeneration } from "../../services/localFolderSource.ts";
import { toError } from "../../utils/typeGuards.ts";
import { getViewportDimensions } from "./aspectMatching.ts";
import {
  loadWallpaper,
  type LoadedWallpaper,
  type WallpaperRequest,
} from "./loadWallpaper.ts";

/** Default length of the outgoing transition before a new wallpaper shows. */
const DEFAULT_TRANSITION_DELAY_MS = 300;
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
  matchWeather: boolean;
  /** Time the outgoing wallpaper needs to animate away before the swap. */
  transitionDelayMs?: number;
  excludedUrls: readonly string[];
  feedback: readonly WallpaperFeedback[];
  onImageLoad?: (image: AnimeImage) => void;
  onImageError?: (error: Error) => void;
}

interface Prefetch {
  /** The settings it was made for; a mismatch makes it useless. */
  key: string;
  context: WallpaperContext;
  /** Local folder it may have read from; a different folder voids it. */
  localFolder: number;
  controller: AbortController;
  promise: Promise<LoadedWallpaper | null>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

function sameContext(a: WallpaperContext, b: WallpaperContext): boolean {
  return a.period === b.period && a.weather === b.weather;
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
 * settings it was made for change, when it was since blocked, when the
 * local folder was changed, or when the time of day or the weather has
 * turned.
 */
export function useWallpaperLoader({
  sources,
  allowNSFW,
  aspectPreference,
  matchTimeOfDay,
  matchWeather,
  transitionDelayMs = DEFAULT_TRANSITION_DELAY_MS,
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
  const transitionDelayRef = useRef(transitionDelayMs);
  useEffect(() => {
    transitionDelayRef.current = transitionDelayMs;
    excludedUrlsRef.current = excludedUrls;
    feedbackRef.current = feedback;
    onImageLoadRef.current = onImageLoad;
    onImageErrorRef.current = onImageError;
  }, [excludedUrls, feedback, onImageLoad, onImageError, transitionDelayMs]);

  const loadKey = `${sources.join(",")}|${allowNSFW}|${aspectPreference}|${matchTimeOfDay}|${matchWeather}`;

  const display = useCallback((image: AnimeImage) => {
    currentImageRef.current = image;
    setCurrentImage(image);
    setIsTransitioning(false);
    setErrorMessage(null);
    onImageLoadRef.current?.(image);
  }, []);

  /** The time of day and weather the next wallpaper should depict. */
  const currentContext = useCallback(
    (): WallpaperContext => ({
      period: matchTimeOfDay ? getDayPeriod(new Date()) : undefined,
      weather: matchWeather ? getCurrentWallpaperWeather() : undefined,
    }),
    [matchTimeOfDay, matchWeather],
  );

  const buildRequest = useCallback(
    (signal: AbortSignal, previousUrl?: string): WallpaperRequest => {
      const context = currentContext();
      return {
        sources,
        allowNSFW,
        aspectPreference,
        viewport: getViewportDimensions(),
        dayPeriod: context.period,
        weather: context.weather,
        excludedUrls: excludedUrlsRef.current,
        feedback: feedbackRef.current,
        previousUrl,
        signal,
        startedAt: Date.now(),
      };
    },
    [sources, allowNSFW, aspectPreference, currentContext],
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
        context: currentContext(),
        localFolder: getLocalFolderGeneration(),
        controller,
        promise: loadWallpaper(
          buildRequest(controller.signal, currentImageRef.current?.url),
        ).catch(() => null),
      };
    }, PREFETCH_DELAY_MS);
  }, [buildRequest, cancelPrefetch, currentContext, loadKey]);

  /** The prefetched wallpaper, if it is still the right one to show. */
  const takePrefetch =
    useCallback(async (): Promise<LoadedWallpaper | null> => {
      const prefetch = prefetchRef.current;
      prefetchRef.current = null;
      // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome does not track writes through ref.current; it is null until the first prefetch starts.
      if (!prefetch) {
        return null;
      }
      if (
        prefetch.key !== loadKey ||
        prefetch.localFolder !== getLocalFolderGeneration() ||
        !sameContext(prefetch.context, currentContext())
      ) {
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
    }, [currentContext, loadKey]);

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
        delay(transitionDelayRef.current),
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

  // When the time of day or the weather turns, a bundled wallpaper painted
  // for the old conditions is swapped for one that fits, if there is one.
  // Other providers' images are left alone: they carry no such tags.
  useEffect(() => {
    if (!(matchTimeOfDay || matchWeather)) {
      return;
    }
    const check = () => {
      const image = currentImageRef.current;
      // Nothing on screen yet, or a load is running and will pick for the new
      // conditions itself.
      // biome-ignore lint/suspicious/noUnnecessaryConditions: Biome does not track writes through ref.current; both change during a load.
      if (!image || isLoadingRef.current) {
        return;
      }
      const context = currentContext();
      if (shouldSwapBuiltin(image.url, context)) {
        // The next prefetch was chosen for the old conditions.
        cancelPrefetch();
        showImage({
          ...pickBuiltinWallpaper({ currentUrl: image.url, ...context }),
          source: image.source,
        });
        schedulePrefetch();
      }
    };
    const interval = globalThis.setInterval(check, PERIOD_CHECK_INTERVAL_MS);
    const unsubscribe = matchWeather
      ? subscribeCurrentWeather(check)
      : undefined;
    return () => {
      globalThis.clearInterval(interval);
      unsubscribe?.();
    };
  }, [
    matchTimeOfDay,
    matchWeather,
    currentContext,
    cancelPrefetch,
    schedulePrefetch,
    showImage,
  ]);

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
