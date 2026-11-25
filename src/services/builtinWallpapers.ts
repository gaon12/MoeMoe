import type { AnimeImage } from "../types/image.ts";

/**
 * Wallpapers shipped with MoeMoe and served from this origin.
 *
 * They need no network beyond the app's own server, no CORS proxy and no
 * third-party uptime, which makes them both a source in their own right and
 * the last-resort fallback when every provider fails.
 *
 * Each one is tagged with the parts of the day it depicts. This is a clock,
 * so by default a sunset is shown in the evening and a night sky at night.
 */

const DAY_PERIODS = ["morning", "day", "evening", "night"] as const;
type DayPeriod = (typeof DAY_PERIODS)[number];

/** Local hour at which each period starts, in order through the day. */
const PERIOD_START_HOURS: readonly [DayPeriod, number][] = [
  ["morning", 5],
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
}

const BUILTIN_WALLPAPERS: readonly BuiltinWallpaper[] = [
  {
    path: "/wallpapers/seaside-station.webp",
    title: "Seaside Station at Dusk",
    width: 1672,
    height: 941,
    periods: ["evening"],
  },
  {
    path: "/wallpapers/starlit-hillside.webp",
    title: "Starlit Hillside",
    width: 1672,
    height: 941,
    periods: ["night"],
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

/** The periods a bundled wallpaper depicts, or undefined if it is not one. */
function getBuiltinWallpaperPeriods(
  url: string,
): readonly DayPeriod[] | undefined {
  return BUILTIN_WALLPAPERS.find(
    (wallpaper) => resolveBuiltinUrl(wallpaper.path) === url,
  )?.periods;
}

interface BuiltinPickOptions {
  /** Avoided when there is another choice, so a refresh visibly changes. */
  currentUrl?: string;
  /** When set, wallpapers depicting this period are preferred. */
  period?: DayPeriod;
  random?: () => number;
}

/**
 * Picks one bundled wallpaper. With a period, only wallpapers for that time
 * of day are considered -- unless there are none, in which case every
 * wallpaper is, so a missing "morning" picture never leaves the source empty.
 */
function pickBuiltinWallpaper({
  currentUrl,
  period,
  random = Math.random,
}: BuiltinPickOptions = {}): AnimeImage {
  const inPeriod = period
    ? BUILTIN_WALLPAPERS.filter((wallpaper) =>
        wallpaper.periods.includes(period),
      )
    : [];
  const pool = (inPeriod.length > 0 ? inPeriod : BUILTIN_WALLPAPERS).map(
    toAnimeImage,
  );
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
 * Whether a bundled wallpaper on screen is out of place at `period` while a
 * better one exists, so the display can swap it when the period turns.
 */
function shouldSwapBuiltinForPeriod(url: string, period: DayPeriod): boolean {
  const periods = getBuiltinWallpaperPeriods(url);
  if (!periods || periods.includes(period)) {
    return false;
  }
  return BUILTIN_WALLPAPERS.some((wallpaper) =>
    wallpaper.periods.includes(period),
  );
}

export {
  DAY_PERIODS,
  getBuiltinWallpaperPeriods,
  getDayPeriod,
  listBuiltinWallpapers,
  pickBuiltinWallpaper,
  shouldSwapBuiltinForPeriod,
};
export type { DayPeriod };
