import type { AnimeImage } from "../types/image.ts";

/**
 * Wallpapers shipped with MoeMoe and served from this origin.
 *
 * They need no network beyond the app's own server, no CORS proxy and no
 * third-party uptime, which makes them both a source in their own right and
 * the last-resort fallback when every provider fails.
 */
interface BuiltinWallpaper {
  path: string;
  title: string;
  width: number;
  height: number;
}

const BUILTIN_WALLPAPERS: readonly BuiltinWallpaper[] = [
  {
    path: "/wallpapers/seaside-station.webp",
    title: "Seaside Station at Dusk",
    width: 1672,
    height: 941,
  },
  {
    path: "/wallpapers/starlit-hillside.webp",
    title: "Starlit Hillside",
    width: 1672,
    height: 941,
  },
];

/** Used only when there is no page origin, such as in a Node test run. */
const FALLBACK_ORIGIN = "https://moemoe.uiharu.dev";

function resolveBuiltinUrl(path: string): string {
  const origin = globalThis.location?.origin;
  return new URL(
    path,
    origin && origin !== "null" ? origin : FALLBACK_ORIGIN,
  ).toString();
}

export function listBuiltinWallpapers(): AnimeImage[] {
  return BUILTIN_WALLPAPERS.map((wallpaper) => ({
    url: resolveBuiltinUrl(wallpaper.path),
    animeName: wallpaper.title,
    artistName: "MoeMoe",
    dimensions: { width: wallpaper.width, height: wallpaper.height },
  }));
}

/**
 * Picks one bundled wallpaper, avoiding `currentUrl` when there is a choice so
 * a refresh visibly changes the picture.
 */
export function pickBuiltinWallpaper(
  currentUrl?: string,
  random: () => number = Math.random,
): AnimeImage {
  const all = listBuiltinWallpapers();
  const candidates =
    all.length > 1 ? all.filter((image) => image.url !== currentUrl) : all;
  const index = Math.min(
    candidates.length - 1,
    Math.floor(random() * candidates.length),
  );
  // The list is a non-empty constant, so the index is always in range.
  return candidates[index] as AnimeImage;
}
