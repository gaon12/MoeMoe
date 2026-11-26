import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type BuiltinWallpaper,
  candidatePool,
  DAY_PERIODS,
  getBuiltinWallpaperPeriods,
  getDayPeriod,
  listBuiltinWallpapers,
  pickBuiltinWallpaper,
  shouldSwapBuiltin,
  WALLPAPER_WEATHERS,
} from "./builtinWallpapers.ts";
import { fetchRandomImage } from "./imageProviders.ts";

const BUILTIN_FILE_PATTERN = /\/wallpapers\/[a-z-]+\.webp$/;

describe("built-in wallpapers", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("serves the bundled files from the page's own origin", () => {
    vi.stubGlobal("location", { origin: "http://localhost:5173" });
    const urls = listBuiltinWallpapers().map((image) => image.url);
    expect(urls).toContain(
      "http://localhost:5173/wallpapers/seaside-station.webp",
    );
    for (const url of urls) {
      expect(url.startsWith("http://localhost:5173/wallpapers/")).toBe(true);
    }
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
      pickBuiltinWallpaper({ currentUrl: second?.url, random: () => 0 }).url,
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

describe("time-of-day and weather matching", () => {
  it("splits the day into five local periods", () => {
    expect(getDayPeriod(at(3))).toBe("night");
    expect(getDayPeriod(at(4))).toBe("dawn");
    expect(getDayPeriod(at(5))).toBe("dawn");
    expect(getDayPeriod(at(6))).toBe("morning");
    expect(getDayPeriod(at(9))).toBe("morning");
    expect(getDayPeriod(at(10))).toBe("day");
    expect(getDayPeriod(at(16))).toBe("day");
    expect(getDayPeriod(at(17))).toBe("evening");
    expect(getDayPeriod(at(19))).toBe("evening");
    expect(getDayPeriod(at(20))).toBe("night");
    expect(getDayPeriod(at(23))).toBe("night");
  });

  it("picks the painting tagged for the time and weather", () => {
    const evening = pickBuiltinWallpaper({
      period: "evening",
      weather: "clear",
    });
    expect(getBuiltinWallpaperPeriods(evening.url)).toEqual(["evening"]);
    expect(
      pickBuiltinWallpaper({ period: "night", weather: "rain" }).url,
    ).toContain("/wallpapers/night-rain.webp");
    expect(
      pickBuiltinWallpaper({ period: "dawn", weather: "snow" }).url,
    ).toContain("/wallpapers/dawn-snow.webp");
  });

  it("matches the period alone when the weather is unknown", () => {
    const image = pickBuiltinWallpaper({ period: "night" });
    expect(getBuiltinWallpaperPeriods(image.url)).toEqual(["night"]);
  });

  it("loosens the match step by step when a painting is missing", () => {
    const wallpaper = (
      path: string,
      period: BuiltinWallpaper["periods"][number],
      weather: BuiltinWallpaper["weathers"][number],
    ): BuiltinWallpaper => ({
      path,
      title: path,
      width: 1,
      height: 1,
      periods: [period],
      weathers: [weather],
    });
    const catalog = [
      wallpaper("night-clear", "night", "clear"),
      wallpaper("day-rain", "day", "rain"),
    ];
    const paths = (context: Parameters<typeof candidatePool>[0]) =>
      candidatePool(context, catalog).map((entry) => entry.path);

    expect(paths({ period: "night", weather: "clear" })).toEqual([
      "night-clear",
    ]);
    // No rainy night: the night painting beats the rainy day.
    expect(paths({ period: "night", weather: "rain" })).toEqual([
      "night-clear",
    ]);
    // No dawn at all: fall back to the weather.
    expect(paths({ period: "dawn", weather: "rain" })).toEqual(["day-rain"]);
    // Nothing fits: everything.
    expect(paths({ period: "dawn", weather: "snow" })).toHaveLength(2);
  });

  it("swaps a bundled wallpaper only when conditions change", () => {
    const eveningClear = pickBuiltinWallpaper({
      period: "evening",
      weather: "clear",
    });
    expect(
      shouldSwapBuiltin(eveningClear.url, {
        period: "evening",
        weather: "clear",
      }),
    ).toBe(false);
    expect(
      shouldSwapBuiltin(eveningClear.url, {
        period: "night",
        weather: "clear",
      }),
    ).toBe(true);
    // A rainy evening has its own painting now.
    expect(
      shouldSwapBuiltin(eveningClear.url, {
        period: "evening",
        weather: "rain",
      }),
    ).toBe(true);
    // Weather-only matching keeps any clear-sky painting.
    expect(shouldSwapBuiltin(eveningClear.url, { weather: "clear" })).toBe(
      false,
    );
    // Nothing to match against, or not a bundled image: leave it alone.
    expect(shouldSwapBuiltin(eveningClear.url, {})).toBe(false);
    expect(
      shouldSwapBuiltin("https://pic.re/image.jpg", { period: "night" }),
    ).toBe(false);
  });
});

describe("bundled catalog", () => {
  it("has a painting for every time of day and weather", () => {
    for (const period of DAY_PERIODS) {
      for (const weather of WALLPAPER_WEATHERS) {
        const pool = candidatePool({ period, weather });
        expect(
          pool.every(
            (wallpaper) =>
              wallpaper.periods.includes(period) &&
              wallpaper.weathers.includes(weather),
          ),
          `${period}-${weather}`,
        ).toBe(true);
      }
    }
  });
});
