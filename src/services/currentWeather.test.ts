import { describe, expect, it } from "vitest";
import {
  getCurrentWallpaperWeather,
  publishWeatherCondition,
  subscribeCurrentWeather,
  toWallpaperWeather,
} from "./currentWeather.ts";

describe("current weather", () => {
  it("folds reported conditions into the painted weathers", () => {
    expect(toWallpaperWeather("clear")).toBe("clear");
    expect(toWallpaperWeather("partlyCloudy")).toBe("cloudy");
    expect(toWallpaperWeather("drizzle")).toBe("rain");
    expect(toWallpaperWeather("freezingRain")).toBe("rain");
    expect(toWallpaperWeather("thunderstorm")).toBe("storm");
    expect(toWallpaperWeather("unknown")).toBeUndefined();
  });

  it("notifies subscribers only when the painted weather changes", () => {
    publishWeatherCondition(undefined);
    let calls = 0;
    const unsubscribe = subscribeCurrentWeather(() => {
      calls += 1;
    });
    publishWeatherCondition("rain");
    publishWeatherCondition("drizzle"); // still "rain"
    publishWeatherCondition("snow");
    unsubscribe();
    publishWeatherCondition("clear");

    expect(calls).toBe(2);
    expect(getCurrentWallpaperWeather()).toBe("clear");
  });
});
