import { fetchRandomImage } from "../../services/imageProviders.ts";
import type { ImageApiConfig } from "../../services/imageApiTypes.ts";
import type {
  DayPeriod,
  WallpaperWeather,
} from "../../services/builtinWallpapers.ts";
import {
  isProviderCoolingDown,
  recordProviderFailure,
  recordProviderSuccess,
} from "../../services/providerHealth.ts";
import type {
  AnimeImage,
  ImageDimensions,
  ImageSource,
} from "../../types/image.ts";
import type { ImageAspectPreference } from "../../types/settings.ts";
import {
  chooseWeightedImageSource,
  shouldAcceptWallpaperCandidate,
  type WallpaperFeedback,
} from "../../utils/wallpaperPreferences.ts";
import {
  capWallpaperAttemptBudget,
  getRemainingWallpaperLoadBudget,
  WALLPAPER_PRELOAD_BUDGET_MS,
  WALLPAPER_PROVIDER_BUDGET_MS,
} from "../../utils/wallpaperLoadBudget.ts";
import { toError } from "../../utils/typeGuards.ts";
import {
  getElementDimensions,
  matchesAspectPreference,
} from "./aspectMatching.ts";
import { preloadImage, type PreloadedImage } from "./preloadImage.ts";

const MIN_WALLPAPER_ATTEMPTS = 3;
const MAX_WALLPAPER_ATTEMPTS = 6;
const BUDGET_EXHAUSTED_MESSAGE = "Wallpaper load time budget was exhausted.";

interface WallpaperRequest {
  sources: readonly ImageSource[];
  allowNSFW: boolean;
  aspectPreference: ImageAspectPreference;
  viewport: ImageDimensions;
  /** Time of day the bundled wallpapers should match, if any. */
  dayPeriod?: DayPeriod;
  /** Weather the bundled wallpapers should match, if any. */
  weather?: WallpaperWeather;
  excludedUrls: readonly string[];
  feedback: readonly WallpaperFeedback[];
  /** The wallpaper on screen, which a new load should not repeat. */
  previousUrl?: string;
  signal: AbortSignal;
  /** Start of the overall time budget, from `Date.now()`. */
  startedAt: number;
}

interface LoadedWallpaper {
  image: AnimeImage;
  element: HTMLImageElement;
}

/** Seams for tests. Production uses the real provider and preloader. */
interface WallpaperLoaderDependencies {
  fetchImage: (config: ImageApiConfig) => Promise<AnimeImage>;
  preload: typeof preloadImage;
}

const defaultDependencies: WallpaperLoaderDependencies = {
  fetchImage: fetchRandomImage,
  preload: preloadImage,
};

/** A candidate that loaded but was turned down, not a provider fault. */
class CandidateRejected extends Error {
  override readonly name = "CandidateRejected";
}

function abortError(): DOMException {
  return new DOMException("Wallpaper load aborted", "AbortError");
}

/**
 * Runs `task` with its own signal that aborts when the caller's does or after
 * `timeoutMs`, so one slow provider cannot eat the whole budget.
 */
async function withAttemptTimeout<T>(
  parent: AbortSignal,
  timeoutMs: number,
  task: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort(parent.reason);
  parent.addEventListener("abort", forwardAbort, { once: true });
  const timeoutId = globalThis.setTimeout(
    () =>
      controller.abort(
        new Error(`Wallpaper provider timed out after ${timeoutMs}ms`),
      ),
    timeoutMs,
  );
  try {
    return await task(controller.signal);
  } finally {
    globalThis.clearTimeout(timeoutId);
    parent.removeEventListener("abort", forwardAbort);
  }
}

/**
 * Fetches, preloads and vets wallpapers until one is acceptable or the
 * attempts or the time budget run out.
 *
 * - A provider that fails is not drawn again in the same load, and one that
 *   keeps failing across loads is skipped while it cools down (see
 *   providerHealth). Either rule falls back to the full list rather than give
 *   up when nothing else is left.
 * - Every provider outcome is reported to providerHealth for the settings
 *   screen. A candidate that loaded but was turned down -- blocked, wrong
 *   shape, the one already on screen -- is not held against its provider.
 * - When attempts run out after at least one image loaded, the last loaded
 *   image is used rather than showing an error over a working picture.
 *
 * Rejects with an AbortError when `signal` aborts, and with an AggregateError
 * listing every attempt when nothing could be loaded.
 */
async function loadWallpaper(
  request: WallpaperRequest,
  dependencies: WallpaperLoaderDependencies = defaultDependencies,
): Promise<LoadedWallpaper> {
  const { sources, signal, startedAt, previousUrl } = request;
  if (sources.length === 0) {
    throw new Error("No image sources are enabled.");
  }

  const maxAttempts = Math.max(
    MIN_WALLPAPER_ATTEMPTS,
    Math.min(MAX_WALLPAPER_ATTEMPTS, sources.length),
  );
  const failedSources = new Set<ImageSource>();
  const attemptErrors: Error[] = [];
  let lastLoaded: LoadedWallpaper | null = null;

  const pickSource = (): ImageSource => {
    const now = Date.now();
    const healthy = sources.filter(
      (source) =>
        !(failedSources.has(source) || isProviderCoolingDown(source, now)),
    );
    const untried = sources.filter((source) => !failedSources.has(source));
    let pool: readonly ImageSource[] = sources;
    if (healthy.length > 0) {
      pool = healthy;
    } else if (untried.length > 0) {
      pool = untried;
    }
    return chooseWeightedImageSource(pool, request.feedback);
  };

  // Attempts are sequential on purpose: each one depends on which providers
  // the previous ones found broken, and on how much budget they left.
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (signal.aborted) {
      throw abortError();
    }
    const source = pickSource();
    try {
      const providerBudget = capWallpaperAttemptBudget(
        getRemainingWallpaperLoadBudget(startedAt),
        WALLPAPER_PROVIDER_BUDGET_MS,
      );
      if (providerBudget === 0) {
        throw new Error(BUDGET_EXHAUSTED_MESSAGE);
      }

      // biome-ignore lint/performance/noAwaitInLoops: attempts are sequential by design (see the loop comment).
      const candidate = await withAttemptTimeout(
        signal,
        providerBudget,
        (attemptSignal) =>
          dependencies.fetchImage({
            source,
            allowNSFW: request.allowNSFW,
            aspectPreference: request.aspectPreference,
            viewport: request.viewport,
            dayPeriod: request.dayPeriod,
            weather: request.weather,
            signal: attemptSignal,
          }),
      );

      if (request.excludedUrls.includes(candidate.url)) {
        throw new CandidateRejected(`Wallpaper is excluded: ${candidate.url}`);
      }

      const preloadBudget = capWallpaperAttemptBudget(
        getRemainingWallpaperLoadBudget(startedAt),
        WALLPAPER_PRELOAD_BUDGET_MS,
      );
      if (preloadBudget === 0) {
        throw new Error(BUDGET_EXHAUSTED_MESSAGE);
      }

      const preloaded: PreloadedImage = await dependencies.preload(candidate, {
        signal,
        timeoutMs: preloadBudget,
      });
      recordProviderSuccess(source);

      const image: AnimeImage = { ...candidate, url: preloaded.loadedUrl };
      lastLoaded = { image, element: preloaded.element };

      const accepted =
        image.url !== previousUrl &&
        (image.isLocal ||
          matchesAspectPreference(
            getElementDimensions(preloaded.element),
            request.aspectPreference,
            request.viewport,
          )) &&
        shouldAcceptWallpaperCandidate(image, request.feedback, {
          hasPreviousImage: Boolean(previousUrl),
          isFinalAttempt: attempt === maxAttempts - 1,
        });
      if (accepted) {
        return lastLoaded;
      }
    } catch (error) {
      if (signal.aborted) {
        throw abortError();
      }
      if (!(error instanceof CandidateRejected)) {
        failedSources.add(source);
        recordProviderFailure(source, error);
      }
      // Naming the provider is what makes a repeated failure diagnosable.
      attemptErrors.push(
        new Error(`[${source}] ${toError(error).message}`, { cause: error }),
      );
    }
  }

  if (lastLoaded) {
    return lastLoaded;
  }
  throw new AggregateError(
    attemptErrors,
    [
      `No image could be loaded after ${maxAttempts} attempts.`,
      ...attemptErrors.map(
        (attemptError, index) =>
          `Attempt ${index + 1}: ${attemptError.message}`,
      ),
    ].join("\n"),
  );
}

export { loadWallpaper };
export type { LoadedWallpaper, WallpaperLoaderDependencies, WallpaperRequest };
