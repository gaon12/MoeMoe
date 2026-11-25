import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildMoebooruSearchUrl,
  chooseMoebooruPost,
  MOEBOORU_CANDIDATE_COUNT,
} from "./moebooruProviders.ts";
import { fetchRandomImage } from "./imageProviders.ts";

const KONACHAN_EMPTY_PATTERN = /No image returned from Konachan/;

const WIDE = {
  id: 1,
  jpeg_url: "https://files.yande.re/jpeg/wide.jpg",
  width: 3840,
  height: 2160,
};
const TALL = {
  id: 2,
  jpeg_url: "https://files.yande.re/jpeg/tall.jpg",
  width: 1200,
  height: 2400,
};
const SQUARE = {
  id: 3,
  jpeg_url: "https://files.yande.re/jpeg/square.jpg",
  width: 2000,
  height: 2000,
};

describe("buildMoebooruSearchUrl", () => {
  it("asks for random safe posts by default", () => {
    const url = new URL(buildMoebooruSearchUrl("yandere", false));
    expect(url.host).toBe("yande.re");
    expect(url.pathname).toBe("/post.json");
    expect(url.searchParams.get("limit")).toBe(
      String(MOEBOORU_CANDIDATE_COUNT),
    );
    expect(url.searchParams.get("tags")).toBe("order:random rating:s");
  });

  it("drops the rating filter on yande.re when NSFW is allowed", () => {
    const url = new URL(buildMoebooruSearchUrl("yandere", true));
    expect(url.searchParams.get("tags")).toBe("order:random");
  });

  it("keeps Konachan on its safe mirror whatever is allowed", () => {
    const url = new URL(buildMoebooruSearchUrl("konachan", true));
    expect(url.host).toBe("konachan.net");
    expect(url.searchParams.get("tags")).toBe("order:random rating:s");
  });
});

describe("chooseMoebooruPost", () => {
  it("prefers the candidate closest to the wanted shape", () => {
    const posts = [TALL, SQUARE, WIDE];
    expect(chooseMoebooruPost(posts, { preference: "landscape" })).toBe(WIDE);
    expect(chooseMoebooruPost(posts, { preference: "portrait" })).toBe(TALL);
    expect(chooseMoebooruPost(posts, { preference: "square" })).toBe(SQUARE);
    expect(
      chooseMoebooruPost(posts, {
        preference: "screen",
        viewport: { width: 1920, height: 1080 },
      }),
    ).toBe(WIDE);
  });

  it("takes the first usable post when any shape will do", () => {
    expect(chooseMoebooruPost([TALL, WIDE], { preference: "any" })).toBe(TALL);
  });

  it("skips posts without a safe image URL", () => {
    const unsafe = { ...WIDE, jpeg_url: "javascript:alert(1)" };
    expect(chooseMoebooruPost([unsafe, TALL])).toBe(TALL);
    expect(chooseMoebooruPost([unsafe])).toBeUndefined();
  });
});

describe("fetching from Moebooru", () => {
  afterEach(() => vi.restoreAllMocks());

  it("goes through the proxy and links the post page", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify([TALL, WIDE]), { status: 200 }),
      );

    const image = await fetchRandomImage({
      source: "yandere",
      aspectPreference: "landscape",
    });

    const requested = String(fetchMock.mock.calls[0]?.[0]);
    // The sites send no CORS headers, so the API URL must be wrapped.
    expect(requested).toContain(
      encodeURIComponent("https://yande.re/post.json?"),
    );
    expect(requested.startsWith("https://yande.re")).toBe(false);
    expect(image.url).toBe(WIDE.jpeg_url);
    expect(image.sourceUrl).toBe("https://yande.re/post/show/1");
    expect(image.dimensions).toEqual({ width: 3840, height: 2160 });
    expect(image.source).toBe("yandere");
  });

  it("reports an empty result as a provider failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("[]", { status: 200 }),
    );
    await expect(fetchRandomImage({ source: "konachan" })).rejects.toThrow(
      KONACHAN_EMPTY_PATTERN,
    );
  });
});
