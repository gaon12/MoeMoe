import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnimeImage, ImageSource } from "../../types/image.ts";
import type { ImageApiConfig } from "../../services/imageApiTypes.ts";
import {
  getProviderHealth,
  recordProviderFailure,
  resetProviderHealth,
} from "../../services/providerHealth.ts";
import {
  loadWallpaper,
  type WallpaperLoaderDependencies,
  type WallpaperRequest,
} from "./loadWallpaper.ts";
import { asImageElement, FakeImage } from "./fakeImage.testUtils.ts";

const WIDE = { width: 1920, height: 1080 };
const LAST_ATTEMPT_PATTERN = /Attempt 3: \[pic_re\]/;
const NO_SOURCES_PATTERN = /No image sources/;

function request(overrides: Partial<WallpaperRequest> = {}): WallpaperRequest {
  return {
    sources: ["pic_re"],
    allowNSFW: false,
    aspectPreference: "any",
    viewport: WIDE,
    excludedUrls: [],
    feedback: [],
    signal: new AbortController().signal,
    startedAt: Date.now(),
    ...overrides,
  };
}

/**
 * Providers that answer from a script: each source returns its next URL in
 * order, or fails when the script says "fail" or has run out.
 */
function scriptedProviders(
  script: Partial<Record<ImageSource, string[]>>,
  size = WIDE,
) {
  const calls: ImageApiConfig[] = [];
  const dependencies: WallpaperLoaderDependencies = {
    fetchImage: (config) => {
      calls.push(config);
      const next = script[config.source]?.shift();
      if (!next || next === "fail") {
        return Promise.reject(new Error(`${config.source} is down`));
      }
      const image: AnimeImage = { url: next, source: config.source };
      return Promise.resolve(image);
    },
    preload: (candidate) =>
      Promise.resolve({
        element: asImageElement(new FakeImage(new Map(), size)),
        loadedUrl: candidate.url,
      }),
  };
  return { calls, dependencies };
}

describe("loadWallpaper", () => {
  afterEach(() => {
    resetProviderHealth();
    vi.restoreAllMocks();
  });

  it("returns the first acceptable wallpaper and records the success", async () => {
    const { dependencies } = scriptedProviders({ pic_re: ["https://a/1.jpg"] });
    const loaded = await loadWallpaper(request(), dependencies);
    expect(loaded.image.url).toBe("https://a/1.jpg");
    expect(getProviderHealth("pic_re").state).toBe("ok");
  });

  it("moves on from a failing provider and records the failure", async () => {
    const { calls, dependencies } = scriptedProviders({
      danbooru: ["fail"],
      pic_re: ["https://a/1.jpg"],
    });
    vi.spyOn(Math, "random").mockReturnValue(0);
    const loaded = await loadWallpaper(
      request({ sources: ["danbooru", "pic_re"] }),
      dependencies,
    );
    expect(loaded.image.source).toBe("pic_re");
    expect(calls.map((call) => call.source)).toEqual(["danbooru", "pic_re"]);
    expect(getProviderHealth("danbooru").state).toBe("failing");
  });

  it("does not blame a provider for an image the user blocked", async () => {
    const { dependencies } = scriptedProviders({
      pic_re: ["https://a/blocked.jpg", "https://a/2.jpg"],
    });
    const loaded = await loadWallpaper(
      request({ excludedUrls: ["https://a/blocked.jpg"] }),
      dependencies,
    );
    expect(loaded.image.url).toBe("https://a/2.jpg");
    expect(getProviderHealth("pic_re").consecutiveFailures).toBe(0);
  });

  it("skips a provider that is cooling down while others are healthy", async () => {
    recordProviderFailure("danbooru", new Error("down"));
    recordProviderFailure("danbooru", new Error("down"));
    const { calls, dependencies } = scriptedProviders({
      pic_re: ["https://a/1.jpg"],
    });
    vi.spyOn(Math, "random").mockReturnValue(0);
    await loadWallpaper(
      request({ sources: ["danbooru", "pic_re"] }),
      dependencies,
    );
    expect(calls.map((call) => call.source)).toEqual(["pic_re"]);
  });

  it("still tries a cooling provider when it is the only one", async () => {
    recordProviderFailure("pic_re", new Error("down"));
    recordProviderFailure("pic_re", new Error("down"));
    const { dependencies } = scriptedProviders({ pic_re: ["https://a/1.jpg"] });
    const loaded = await loadWallpaper(request(), dependencies);
    expect(loaded.image.url).toBe("https://a/1.jpg");
  });

  it("passes the time of day through to the providers", async () => {
    const { calls, dependencies } = scriptedProviders({
      moemoe: ["https://app/w.webp"],
    });
    await loadWallpaper(
      request({ sources: ["moemoe"], dayPeriod: "night" }),
      dependencies,
    );
    expect(calls[0]?.dayPeriod).toBe("night");
  });

  it("falls back to the last loaded image rather than show an error", async () => {
    // Every candidate is portrait, so none passes the landscape check.
    const { dependencies } = scriptedProviders(
      { pic_re: ["https://a/1.jpg", "https://a/2.jpg", "https://a/3.jpg"] },
      { width: 900, height: 1600 },
    );
    const loaded = await loadWallpaper(
      request({ aspectPreference: "landscape" }),
      dependencies,
    );
    expect(loaded.image.url).toBe("https://a/3.jpg");
  });

  it("shows a bundled wallpaper when every provider fails", async () => {
    const { calls, dependencies } = scriptedProviders({
      local_folder: [],
      fallback: ["https://app/wallpapers/night.webp"],
    });
    const loaded = await loadWallpaper(
      request({ sources: ["local_folder"], dayPeriod: "night" }),
      dependencies,
    );
    expect(loaded.image.url).toBe("https://app/wallpapers/night.webp");
    // Still matched to the time of day, and the real failure is kept.
    expect(calls.at(-1)).toMatchObject({
      source: "fallback",
      dayPeriod: "night",
    });
    expect(getProviderHealth("local_folder").state).toBe("failing");
  });

  it("reports every attempt when not even the fallback loads", async () => {
    const { dependencies } = scriptedProviders({ pic_re: [] });
    const failure = loadWallpaper(request(), dependencies);
    await expect(failure).rejects.toBeInstanceOf(AggregateError);
    await expect(failure).rejects.toThrow(LAST_ATTEMPT_PATTERN);
  });

  it("rejects with an AbortError, without recording failures, when cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const { dependencies } = scriptedProviders({ pic_re: ["https://a/1.jpg"] });
    await expect(
      loadWallpaper(request({ signal: controller.signal }), dependencies),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(getProviderHealth("pic_re").state).toBe("unchecked");
  });

  it("refuses to run without sources", async () => {
    await expect(loadWallpaper(request({ sources: [] }))).rejects.toThrow(
      NO_SOURCES_PATTERN,
    );
  });
});
