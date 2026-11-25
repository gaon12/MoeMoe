import { afterEach, describe, expect, it, vi } from "vitest";
import {
  listBuiltinWallpapers,
  pickBuiltinWallpaper,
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
    expect(pickBuiltinWallpaper(first?.url, () => 0).url).toBe(second?.url);
    expect(pickBuiltinWallpaper(second?.url, () => 0.99).url).toBe(first?.url);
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
