import { describe, expect, it } from "vitest";
import { preloadImage } from "./preloadImage.ts";
import {
  asImageElement,
  FakeImage,
  type FakeOutcome,
} from "./fakeImage.testUtils.ts";

const DIRECT = "https://cdn.example/a.jpg";
const PROXIED = "https://proxy.example/?url=a";
const PRELOAD_FAILED_PATTERN = /Failed to preload image/;
const TIMED_OUT_PATTERN = /timed out/;

function setup(outcomes: [string, FakeOutcome][]) {
  const fake = new FakeImage(new Map(outcomes));
  return { fake, createImage: () => asImageElement(fake) };
}

describe("preloadImage", () => {
  it("resolves with the direct URL when it loads", async () => {
    const { fake, createImage } = setup([]);
    const result = await preloadImage(
      { url: DIRECT, proxiedUrl: PROXIED },
      { signal: new AbortController().signal, timeoutMs: 1000, createImage },
    );
    expect(result.loadedUrl).toBe(DIRECT);
    expect(fake.requested).toEqual([DIRECT]);
  });

  it("retries once through the proxy with CORS enabled", async () => {
    const { fake, createImage } = setup([[DIRECT, "error"]]);
    const result = await preloadImage(
      { url: DIRECT, proxiedUrl: PROXIED },
      { signal: new AbortController().signal, timeoutMs: 1000, createImage },
    );
    expect(result.loadedUrl).toBe(PROXIED);
    expect(fake.crossOrigin).toBe("anonymous");
    expect(fake.requested).toEqual([DIRECT, PROXIED]);
  });

  it("fails when both the direct and proxied URLs fail", async () => {
    const { createImage } = setup([
      [DIRECT, "error"],
      [PROXIED, "error"],
    ]);
    await expect(
      preloadImage(
        { url: DIRECT, proxiedUrl: PROXIED },
        { signal: new AbortController().signal, timeoutMs: 1000, createImage },
      ),
    ).rejects.toThrow(PRELOAD_FAILED_PATTERN);
  });

  it("times out and stops the download", async () => {
    const { fake, createImage } = setup([[DIRECT, "hang"]]);
    await expect(
      preloadImage(
        { url: DIRECT },
        { signal: new AbortController().signal, timeoutMs: 5, createImage },
      ),
    ).rejects.toThrow(TIMED_OUT_PATTERN);
    expect(fake.src).toBe("");
  });

  it("rejects with an AbortError when cancelled", async () => {
    const { createImage } = setup([[DIRECT, "hang"]]);
    const controller = new AbortController();
    const pending = preloadImage(
      { url: DIRECT },
      { signal: controller.signal, timeoutMs: 1000, createImage },
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });
});
