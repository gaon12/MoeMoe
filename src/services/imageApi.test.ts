import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDanbooruAspectTags,
  buildDanbooruRatingTags,
  buildWallhavenSearchUrl,
} from "./imageAspect.ts";
import { fetchRandomImage } from "./imageProviders.ts";

const PIC_RE_REFRESH_URL_PATTERN =
  /^https:\/\/pic\.re\/image\?_moemoe_refresh=/;
const SERVICE_UNAVAILABLE_PATTERN = /503 Service Unavailable/;
const UNSAFE_IMAGE_URL_PATTERN = /Unsafe image URL/;

describe("fetchRandomImage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("cache-busts Pic.re requests so refreshes request a new image", async () => {
    const first = await fetchRandomImage({
      source: "pic_re",
      allowNSFW: false,
    });
    const second = await fetchRandomImage({
      source: "pic_re",
      allowNSFW: false,
    });

    expect(first.url).toMatch(PIC_RE_REFRESH_URL_PATTERN);
    expect(second.url).toMatch(PIC_RE_REFRESH_URL_PATTERN);
    expect(first.url).not.toBe(second.url);
    expect(first.sourceUrl).toBe(first.url);
    expect(first.source).toBe("pic_re");
  });

  it("asks Nekosia's API subdomain, not the main site", async () => {
    // The main domain answers API paths with an HTML notice page.
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          image: { original: { url: "https://cdn.nekosia.cat/images/a.png" } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const image = await fetchRandomImage({ source: "nekosia" });

    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://api.nekosia.cat/api/v1/images/catgirl",
    );
    expect(image.url).toBe("https://cdn.nekosia.cat/images/a.png");
  });

  it("builds Danbooru aspect metatags from the screen", () => {
    expect(
      buildDanbooruAspectTags({
        preference: "screen",
        viewport: { width: 1920, height: 1080 },
      }),
    ).toEqual(["ratio:16:9"]);
    expect(
      buildDanbooruAspectTags({
        preference: "screen",
        viewport: { width: 929, height: 917 },
      }),
    ).toEqual(["ratio:1:1"]);
    expect(buildDanbooruAspectTags({ preference: "portrait" })).toEqual([
      "ratio:<1",
    ]);
  });

  it("uses Danbooru's general rating for SFW, not the sensitive one", () => {
    // `rating:s` is "sensitive" since Danbooru's 2022 rating change.
    expect(buildDanbooruRatingTags(false)).toEqual(["rating:g"]);
    // Allowing NSFW must not exclude safe images.
    expect(buildDanbooruRatingTags(true)).toEqual([]);
  });

  it("requests only general-rated Danbooru posts in SFW mode", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(
          JSON.stringify([
            { file_url: "https://cdn.donmai.us/original/aa/bb/x.jpg" },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    await fetchRandomImage({ source: "danbooru", allowNSFW: false });

    const requested = new URL(String(fetchMock.mock.calls[0]?.[0]));
    const tags = requested.searchParams.get("tags")?.split(" ") ?? [];
    expect(tags).toContain("rating:g");
    expect(tags).not.toContain("rating:s");
  });

  it("does not turn 'allow NSFW' into 'NSFW only' on nekos.moe", async () => {
    // A fresh Response per call: a body can only be read once.
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ images: [{ id: "abc" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    await fetchRandomImage({ source: "nekos_moe", allowNSFW: true });
    const allowed = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(allowed.searchParams.has("nsfw")).toBe(false);

    await fetchRandomImage({ source: "nekos_moe", allowNSFW: false });
    const safe = new URL(String(fetchMock.mock.calls[1]?.[0]));
    expect(safe.searchParams.get("nsfw")).toBe("false");
  });

  it("drops Wallhaven dimensions when the resolution is missing", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          data: [{ path: "https://w.wallhaven.cc/full/ab/wallhaven-ab.jpg" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const image = await fetchRandomImage({ source: "wallhaven" });
    expect(image.dimensions).toBeUndefined();
  });

  it("asks NekosAPI through the proxy only, as it sends no CORS headers", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            url: "https://cdn.nekosapi.com/nekos-api/images/original/a.webp",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await fetchRandomImage({ source: "nekosapi" });

    expect(fetchMock).toHaveBeenCalledOnce();
    const requested = String(fetchMock.mock.calls[0]?.[0]);
    expect(requested.startsWith("https://api.nekosapi.com")).toBe(false);
    expect(requested).toContain(
      encodeURIComponent("https://api.nekosapi.com/v4/images/random"),
    );
  });

  it("builds a SFW anime Wallhaven query for the current screen", () => {
    const url = new URL(
      buildWallhavenSearchUrl({
        preference: "screen",
        viewport: { width: 1920, height: 1080 },
      }),
    );
    expect(url.searchParams.get("categories")).toBe("010");
    expect(url.searchParams.get("purity")).toBe("100");
    expect(url.searchParams.get("sorting")).toBe("random");
    expect(url.searchParams.get("ratios")).toContain("16x9");
    expect(url.searchParams.get("atleast")).toBe("1920x1080");
  });

  it("surfaces provider errors instead of silently returning a placeholder", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("maintenance", {
        status: 503,
        statusText: "Service Unavailable",
      }),
    );

    await expect(
      fetchRandomImage({ source: "nekos_best", allowNSFW: false }),
    ).rejects.toThrow(SERVICE_UNAVAILABLE_PATTERN);
  });

  it("rejects active URLs returned by a compromised provider", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          image: { original: { url: "javascript:alert(1)" } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    await expect(fetchRandomImage({ source: "nekosia" })).rejects.toThrow(
      UNSAFE_IMAGE_URL_PATTERN,
    );
  });

  it("passes cancellation signals to providers", async () => {
    const controller = new AbortController();
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new DOMException("aborted", "AbortError"));

    await expect(
      fetchRandomImage({
        source: "nekos_best",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ signal: controller.signal }),
    );
  });
});
