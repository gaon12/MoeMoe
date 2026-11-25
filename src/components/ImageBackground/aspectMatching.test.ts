import { describe, expect, it } from "vitest";
import { matchesAspectPreference } from "./aspectMatching.ts";

const SCREEN = { width: 1920, height: 1080 };
const WIDE = { width: 1600, height: 900 };
const TALL = { width: 900, height: 1600 };
const SQUARE = { width: 1000, height: 1000 };

describe("matchesAspectPreference", () => {
  it("accepts anything for 'any' and for unknown sizes", () => {
    expect(matchesAspectPreference(TALL, "any", SCREEN)).toBe(true);
    expect(
      matchesAspectPreference({ width: 0, height: 0 }, "landscape", SCREEN),
    ).toBe(true);
  });

  it("checks each named shape", () => {
    expect(matchesAspectPreference(WIDE, "landscape", SCREEN)).toBe(true);
    expect(matchesAspectPreference(TALL, "landscape", SCREEN)).toBe(false);
    expect(matchesAspectPreference(TALL, "portrait", SCREEN)).toBe(true);
    expect(matchesAspectPreference(SQUARE, "square", SCREEN)).toBe(true);
    expect(matchesAspectPreference(WIDE, "square", SCREEN)).toBe(false);
  });

  it("compares against the viewport for 'screen'", () => {
    expect(matchesAspectPreference(WIDE, "screen", SCREEN)).toBe(true);
    expect(matchesAspectPreference(TALL, "screen", SCREEN)).toBe(false);
    expect(
      matchesAspectPreference(TALL, "screen", { width: 1080, height: 1920 }),
    ).toBe(true);
  });
});
