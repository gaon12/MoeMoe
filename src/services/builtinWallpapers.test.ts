import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getBuiltinWallpaperPeriods,
  getDayPeriod,
  listBuiltinWallpapers,
  pickBuiltinWallpaper,
  shouldSwapBuiltinForPeriod,
} from "./builtinWallpapers.ts";
import { fetchRandomImage } from "./imageProviders.ts";

const BUILTIN_FILE_PATTERN = /\/wallpapers\/[a-z-]+\.webp$/;

describe("built-in wallpapers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("serves the bundled files from the page's own origin", () => {
    vi.stubGlobal("location", { origin: "http://localhost:5173" });
    const urls = listBuiltinWallpapers().map((image) => image.url);
    expect(urls).toEqual([
      "http://localhost:5173/wallpapers/seaside-station.webp",
      "http://localhost:5173/wallpapers/starlit-hillside.webp",
    ]);
  });

  it("describes every wallpaper with a title and real dimensions", () => {
    for (const image of listBuiltinWallpapers()) {
      expect(image.animeName).toBeTruthy();
      expect(image.dimensions?.width).toBeGreaterThan(0);
      expect(image.dimensions?.height).toBeGreaterThan(0);
    }
  });

  it("never repeats the current wallpaper when there is a choice", () => {
    const [first, second] = listBuiltinWallpapers();
    expect(
      pickBuiltinWallpaper({ currentUrl: first?.url, random: () => 0 }).url,
    ).toBe(second?.url);
    expect(
      pickBuiltinWallpaper({ currentUrl: second?.url, random: () => 0.99 }).url,
    ).toBe(first?.url);
  });

  it("alternates when requested as a source", async () => {
    const first = await fetchRandomImage({ source: "moemoe" });
    const second = await fetchRandomImage({ source: "moemoe" });
    expect(first.source).toBe("moemoe");
    expect(first.url).not.toBe(second.url);
    // Same-origin files need neither the proxy nor a fallback URL.
    expect(first.proxiedUrl).toBeUndefined();
  });

  it("backs the fallback source instead of a stock photo", async () => {
    const image = await fetchRandomImage({ source: "fallback" });
    expect(image.url).toMatch(BUILTIN_FILE_PATTERN);
    expect(image.url).not.toContain("picsum");
  });
});

const at = (hour: number) => new Date(2026, 0, 1, hour, 30);

describe("time-of-day matching", () => {
  it("splits the day into four local periods", () => {
    expect(getDayPeriod(at(4))).toBe("night");
    expect(getDayPeriod(at(5))).toBe("morning");
    expect(getDayPeriod(at(9))).toBe("morning");
    expect(getDayPeriod(at(10))).toBe("day");
    expect(getDayPeriod(at(16))).toBe("day");
    expect(getDayPeriod(at(17))).toBe("evening");
    expect(getDayPeriod(at(19))).toBe("evening");
    expect(getDayPeriod(at(20))).toBe("night");
    expect(getDayPeriod(at(23))).toBe("night");
  });

  it("shows the sunset in the evening and the night sky at night", () => {
    const evening = pickBuiltinWallpaper({ period: "evening" });
    const night = pickBuiltinWallpaper({ period: "night" });
    expect(evening.url).toContain("seaside-station");
    expect(night.url).toContain("starlit-hillside");
    expect(getBuiltinWallpaperPeriods(evening.url)).toContain("evening");
  });

  it("keeps the only match even when it is already on screen", () => {
    const night = pickBuiltinWallpaper({ period: "night" });
    expect(
      pickBuiltinWallpaper({ period: "night", currentUrl: night.url }).url,
    ).toBe(night.url);
  });

  it("falls back to every wallpaper for a period with no art", () => {
    const urls = new Set(
      [0, 0.99].map(
        (value) =>
          pickBuiltinWallpaper({ period: "morning", random: () => value }).url,
      ),
    );
    expect(urls.size).toBe(2);
  });

  it("swaps an out-of-period wallpaper only when a fitting one exists", () => {
    const evening = pickBuiltinWallpaper({ period: "evening" });
    expect(shouldSwapBuiltinForPeriod(evening.url, "night")).toBe(true);
    expect(shouldSwapBuiltinForPeriod(evening.url, "evening")).toBe(false);
    // No morning art: keep what is there rather than shuffle pointlessly.
    expect(shouldSwapBuiltinForPeriod(evening.url, "morning")).toBe(false);
    // Other providers' images are never touched.
    expect(
      shouldSwapBuiltinForPeriod("https://pic.re/image.jpg", "night"),
    ).toBe(false);
  });
});
