import { afterEach, describe, expect, it, vi } from "vitest";
import { getSafeHttpsUrl, isSameOriginUrl, isSafeImageUrl } from "./safeUrl.ts";

describe("safe URL handling", () => {
  it("accepts HTTPS and rejects active or cleartext schemes", () => {
    expect(getSafeHttpsUrl("https://example.com/path")).toBe(
      "https://example.com/path",
    );
    expect(getSafeHttpsUrl("http://example.com/path")).toBeUndefined();
    expect(getSafeHttpsUrl("javascript:alert(1)")).toBeUndefined();
    expect(getSafeHttpsUrl("not a url")).toBeUndefined();
  });

  it("allows blob images only for explicitly local records", () => {
    expect(isSafeImageUrl("blob:https://app.example/id", true)).toBe(true);
    expect(isSafeImageUrl("blob:https://app.example/id", false)).toBe(false);
    expect(isSafeImageUrl("https://images.example/a.jpg", false)).toBe(true);
  });
});

describe("same-origin images", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts the app's own files over plain http on the dev server", () => {
    vi.stubGlobal("location", { origin: "http://localhost:5173" });
    expect(isSameOriginUrl("http://localhost:5173/wallpapers/a.webp")).toBe(
      true,
    );
    expect(isSafeImageUrl("http://localhost:5173/wallpapers/a.webp")).toBe(
      true,
    );
  });

  it("still rejects cleartext images from any other origin", () => {
    vi.stubGlobal("location", { origin: "http://localhost:5173" });
    expect(isSafeImageUrl("http://localhost:4000/a.webp")).toBe(false);
    expect(isSafeImageUrl("http://images.example/a.jpg")).toBe(false);
    expect(isSameOriginUrl("javascript:alert(1)")).toBe(false);
  });

  it("is false when there is no page origin", () => {
    expect(isSameOriginUrl("http://localhost:5173/a.webp")).toBe(false);
  });
});
