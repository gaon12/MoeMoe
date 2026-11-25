import { describe, expect, it } from "vitest";
import {
  buildIssueUrl,
  buildMetadataText,
  getLetterboxBackgroundColor,
  getOriginalUrl,
  toCssUrl,
  unwrapProxiedUrl,
} from "./imageMetadata.ts";

const PROXY = "https://moemoe.uiharu.dev/api/fixcors.php?url=";

describe("toCssUrl", () => {
  it("quotes an ordinary URL", () => {
    expect(toCssUrl("https://a.example/x.jpg")).toBe(
      'url("https://a.example/x.jpg")',
    );
  });

  it("cannot be broken out of with quotes, backslashes or newlines", () => {
    const hostile = 'https://a.example/x.jpg") ; background: red; ("\\n';
    const css = toCssUrl(hostile);
    // Exactly one opening and one closing quote: the ones toCssUrl adds.
    expect(css.match(/"/g)).toHaveLength(2);
    expect(css).not.toContain("\n");
    expect(css.startsWith('url("')).toBe(true);
    expect(css.endsWith('")')).toBe(true);
  });
});

describe("metadata text", () => {
  it("shows the real image URL rather than the proxy wrapper", () => {
    const direct = "https://cdn.example/a b.jpg";
    expect(unwrapProxiedUrl(PROXY + encodeURIComponent(direct), PROXY)).toBe(
      direct,
    );
    expect(unwrapProxiedUrl(direct, PROXY)).toBe(direct);
    expect(unwrapProxiedUrl(`${PROXY}%E0%A4%A`, PROXY)).toBe(
      `${PROXY}%E0%A4%A`,
    );
  });

  it("lists every field, with N/A for what is missing", () => {
    const text = buildMetadataText({
      url: "https://cdn.example/a.jpg",
      dimensions: { width: 10, height: 20 },
    });
    expect(text).toContain("url: https://cdn.example/a.jpg");
    expect(text).toContain("animeName: N/A");
    expect(text).toContain("dimensions: 10x20");
  });
});

describe("buildIssueUrl", () => {
  it("prefills title and body on the repository", () => {
    const url = new URL(
      buildIssueUrl("https://github.com/o/r/", "Title", "Body") ?? "",
    );
    expect(url.pathname).toBe("/o/r/issues/new");
    expect(url.searchParams.get("title")).toBe("Title");
    expect(url.searchParams.get("body")).toBe("Body");
  });

  it("keeps long reports under GitHub's URL limit", () => {
    const url = buildIssueUrl(
      "https://github.com/o/r",
      "T",
      "x".repeat(20_000),
    );
    expect(url?.length).toBeLessThan(8000);
  });

  it("is null without a repository", () => {
    expect(buildIssueUrl(undefined, "T", "B")).toBeNull();
  });
});

describe("small helpers", () => {
  it("links the source page first, then the artist, then the image", () => {
    expect(
      getOriginalUrl({
        url: "https://i/a.jpg",
        sourceUrl: "https://s",
        artistHref: "https://a",
      }),
    ).toBe("https://s");
    expect(
      getOriginalUrl({ url: "https://i/a.jpg", artistHref: "https://a" }),
    ).toBe("https://a");
    expect(getOriginalUrl({ url: "https://i/a.jpg" })).toBe("https://i/a.jpg");
  });

  it("chooses the letterbox colour for each fill mode", () => {
    expect(getLetterboxBackgroundColor("custom", "#123456", "#abcdef")).toBe(
      "#123456",
    );
    expect(
      getLetterboxBackgroundColor("edge-color", "#123456", "#abcdef"),
    ).toBe("#abcdef");
    expect(getLetterboxBackgroundColor("solid", "#123456", "#abcdef")).toBe(
      "#000000",
    );
    expect(getLetterboxBackgroundColor("blur", "#123456", "#abcdef")).toBe(
      "transparent",
    );
  });
});
