import type { AnimeImage } from "../types/image.ts";

/**
 * Wallpapers shipped with MoeMoe and served from this origin.
 *
 * They need no network beyond the app's own server, no CORS proxy and no
 * third-party uptime, which makes them both a source in their own right and
 * the last-resort fallback when every provider fails.
 *
 * Each one is tagged with the time of day and the weather it depicts. This is
 * a clock, so by default a rainy dusk is shown on a rainy evening.
 */

const DAY_PERIODS = ["dawn", "morning", "day", "evening", "night"] as const;
type DayPeriod = (typeof DAY_PERIODS)[number];

const WALLPAPER_WEATHERS = [
  "clear",
  "cloudy",
  "fog",
  "rain",
  "snow",
  "storm",
] as const;
type WallpaperWeather = (typeof WALLPAPER_WEATHERS)[number];

/** Local hour at which each period starts, in order through the day. */
const PERIOD_START_HOURS: readonly [DayPeriod, number][] = [
  ["dawn", 4],
  ["morning", 6],
  ["day", 10],
  ["evening", 17],
  ["night", 20],
];

interface BuiltinWallpaper {
  path: string;
  title: string;
  width: number;
  height: number;
  periods: readonly DayPeriod[];
  weathers: readonly WallpaperWeather[];
}

/**
 * Every bundled painting, tagged with when and in what weather it belongs.
 * The picker loosens the match when a combination has no painting yet, so
 * the catalog does not need to cover every time of day and weather: a new
 * painting is added by dropping the file in public/wallpapers and listing it
 * here.
 */
const BUILTIN_WALLPAPERS: readonly BuiltinWallpaper[] = [
  {
    path: "/wallpapers/seaside-station.webp",
    title: "Seaside Station at Dusk",
    width: 1672,
    height: 941,
    periods: ["evening"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/starlit-hillside.webp",
    title: "Starlit Hillside",
    width: 1672,
    height: 941,
    periods: ["night"],
    weathers: ["clear"],
  },
  // One painting for every time of day and weather, 2560x1440.
  {
    path: "/wallpapers/dawn-clear.webp",
    title: "Country Road Before Sunrise",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/dawn-cloudy.webp",
    title: "Harbour Under a Low Sky",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["cloudy"],
  },
  {
    path: "/wallpapers/dawn-fog.webp",
    title: "Level Crossing in the Mist",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["fog"],
  },
  {
    path: "/wallpapers/dawn-rain.webp",
    title: "Bus Shelter in the Early Rain",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["rain"],
  },
  {
    path: "/wallpapers/dawn-snow.webp",
    title: "Shrine Steps After Snowfall",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["snow"],
  },
  {
    path: "/wallpapers/dawn-storm.webp",
    title: "Storm Over the Coastal Road",
    width: 2560,
    height: 1440,
    periods: ["dawn"],
    weathers: ["storm"],
  },
  {
    path: "/wallpapers/morning-clear.webp",
    title: "Hill Street Down to the Sea",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/morning-cloudy.webp",
    title: "School Rooftop, Overcast",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["cloudy"],
  },
  {
    path: "/wallpapers/morning-fog.webp",
    title: "Riverside Path in the Fog",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["fog"],
  },
  {
    path: "/wallpapers/morning-rain.webp",
    title: "Shopping Street in the Rain",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["rain"],
  },
  {
    path: "/wallpapers/morning-snow.webp",
    title: "Snowy Road Toward the Mountains",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["snow"],
  },
  {
    path: "/wallpapers/morning-storm.webp",
    title: "Storm Front Over the Town",
    width: 2560,
    height: 1440,
    periods: ["morning"],
    weathers: ["storm"],
  },
  {
    path: "/wallpapers/day-clear.webp",
    title: "Country Station in Midsummer",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/day-cloudy.webp",
    title: "Under the Overpass",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["cloudy"],
  },
  {
    path: "/wallpapers/day-fog.webp",
    title: "Mountain Road in the Clouds",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["fog"],
  },
  {
    path: "/wallpapers/day-rain.webp",
    title: "Alley in the Summer Rain",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["rain"],
  },
  {
    path: "/wallpapers/day-snow.webp",
    title: "Station Square in the Snow",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["snow"],
  },
  {
    path: "/wallpapers/day-storm.webp",
    title: "Thunderhead Over the Rice Fields",
    width: 2560,
    height: 1440,
    periods: ["day"],
    weathers: ["storm"],
  },
  {
    path: "/wallpapers/evening-clear.webp",
    title: "Rooftops at Sunset",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/evening-cloudy.webp",
    title: "Arcade at Dusk",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["cloudy"],
  },
  {
    path: "/wallpapers/evening-fog.webp",
    title: "Footbridge in the Sea Fog",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["fog"],
  },
  {
    path: "/wallpapers/evening-rain.webp",
    title: "Rainy Crossing at Dusk",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["rain"],
  },
  {
    path: "/wallpapers/evening-snow.webp",
    title: "Hot Spring Street at Dusk",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["snow"],
  },
  {
    path: "/wallpapers/evening-storm.webp",
    title: "Veranda Before the Storm",
    width: 2560,
    height: 1440,
    periods: ["evening"],
    weathers: ["storm"],
  },
  {
    path: "/wallpapers/night-clear.webp",
    title: "Quiet Street Under the Stars",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["clear"],
  },
  {
    path: "/wallpapers/night-cloudy.webp",
    title: "City Across the River",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["cloudy"],
  },
  {
    path: "/wallpapers/night-fog.webp",
    title: "Lane in the Night Fog",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["fog"],
  },
  {
    path: "/wallpapers/night-rain.webp",
    title: "Corner Shop in the Rain",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["rain"],
  },
  {
    path: "/wallpapers/night-snow.webp",
    title: "Snowy Slope at Night",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["snow"],
  },
  {
    path: "/wallpapers/night-storm.webp",
    title: "Lightning Over the City",
    width: 2560,
    height: 1440,
    periods: ["night"],
    weathers: ["storm"],
  },
];

/** Used only when there is no page origin, such as in a Node test run. */
const FALLBACK_ORIGIN = "https://moemoe.uiharu.dev";

/** The part of the day `date` falls in, by local time. */
function getDayPeriod(date: Date): DayPeriod {
  const hour = date.getHours();
  let period: DayPeriod = "night";
  for (const [candidate, startHour] of PERIOD_START_HOURS) {
    if (hour >= startHour) {
      period = candidate;
    }
  }
  return period;
}

function resolveBuiltinUrl(path: string): string {
  const origin = globalThis.location?.origin;
  return new URL(
    path,
    origin && origin !== "null" ? origin : FALLBACK_ORIGIN,
  ).toString();
}

function toAnimeImage(wallpaper: BuiltinWallpaper): AnimeImage {
  return {
    url: resolveBuiltinUrl(wallpaper.path),
    animeName: wallpaper.title,
    artistName: "MoeMoe",
    dimensions: { width: wallpaper.width, height: wallpaper.height },
  };
}

function listBuiltinWallpapers(): AnimeImage[] {
  return BUILTIN_WALLPAPERS.map(toAnimeImage);
}

function findBuiltin(url: string): BuiltinWallpaper | undefined {
  return BUILTIN_WALLPAPERS.find(
    (wallpaper) => resolveBuiltinUrl(wallpaper.path) === url,
  );
}

/** The periods a bundled wallpaper depicts, or undefined if it is not one. */
function getBuiltinWallpaperPeriods(
  url: string,
): readonly DayPeriod[] | undefined {
  return findBuiltin(url)?.periods;
}

interface WallpaperContext {
  /** When set, wallpapers depicting this period are preferred. */
  period?: DayPeriod;
  /** When set, wallpapers depicting this weather are preferred. */
  weather?: WallpaperWeather;
}

interface BuiltinPickOptions extends WallpaperContext {
  /** Avoided when there is another choice, so a refresh visibly changes. */
  currentUrl?: string;
  random?: () => number;
}

function matches(
  wallpaper: BuiltinWallpaper,
  { period, weather }: WallpaperContext,
): boolean {
  return (
    (!period || wallpaper.periods.includes(period)) &&
    (!weather || wallpaper.weathers.includes(weather))
  );
}

/**
 * The best-fitting wallpapers, loosening the match until something fits:
 * period and weather, then period alone, then weather alone, then all. A
 * missing painting therefore never leaves the source empty.
 */
function candidatePool(
  context: WallpaperContext,
  catalog: readonly BuiltinWallpaper[] = BUILTIN_WALLPAPERS,
): readonly BuiltinWallpaper[] {
  const attempts = [
    context,
    { period: context.period },
    { weather: context.weather },
  ].filter((attempt) => attempt.period || attempt.weather);
  for (const attempt of attempts) {
    const pool = catalog.filter((wallpaper) => matches(wallpaper, attempt));
    if (pool.length > 0) {
      return pool;
    }
  }
  return catalog;
}

/** Picks one bundled wallpaper that suits the time of day and weather. */
function pickBuiltinWallpaper({
  currentUrl,
  period,
  weather,
  random = Math.random,
}: BuiltinPickOptions = {}): AnimeImage {
  const pool = candidatePool({ period, weather }).map(toAnimeImage);
  const candidates =
    pool.length > 1 ? pool.filter((image) => image.url !== currentUrl) : pool;
  const index = Math.min(
    candidates.length - 1,
    Math.floor(random() * candidates.length),
  );
  const picked = candidates[index] ?? pool[0];
  if (!picked) {
    throw new Error("No bundled wallpapers are configured");
  }
  return picked;
}

/**
 * Whether a bundled wallpaper on screen no longer fits the time of day or the
 * weather while a better one exists, so the display can swap it.
 */
function shouldSwapBuiltin(url: string, context: WallpaperContext): boolean {
  const wallpaper = findBuiltin(url);
  if (!(wallpaper && (context.period || context.weather))) {
    return false;
  }
  const best = candidatePool(context);
  return !best.includes(wallpaper);
}

export {
  candidatePool,
  DAY_PERIODS,
  getBuiltinWallpaperPeriods,
  getDayPeriod,
  listBuiltinWallpapers,
  pickBuiltinWallpaper,
  shouldSwapBuiltin,
  WALLPAPER_WEATHERS,
};
export type { BuiltinWallpaper, DayPeriod, WallpaperContext, WallpaperWeather };
