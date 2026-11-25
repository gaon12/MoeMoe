import type { WeatherConditionKey } from "../components/WidgetDock/widgetTypes.ts";
import type { WallpaperWeather } from "./builtinWallpapers.ts";

/**
 * The most recent weather the app has seen, shared between the weather widget
 * and the wallpaper picker so the two never disagree and the forecast is not
 * fetched twice.
 *
 * In memory only: yesterday's weather says nothing about today's wallpaper.
 */

const CONDITION_TO_WALLPAPER: Record<
  WeatherConditionKey,
  WallpaperWeather | undefined
> = {
  clear: "clear",
  partlyCloudy: "cloudy",
  cloudy: "cloudy",
  fog: "fog",
  drizzle: "rain",
  rain: "rain",
  freezingRain: "rain",
  snow: "snow",
  thunderstorm: "storm",
  unknown: undefined,
};

let current: WallpaperWeather | undefined;
const listeners = new Set<() => void>();

/** The wallpaper weather that best depicts a reported condition. */
function toWallpaperWeather(
  condition: WeatherConditionKey,
): WallpaperWeather | undefined {
  return CONDITION_TO_WALLPAPER[condition];
}

function publishWeatherCondition(condition: WeatherConditionKey | undefined) {
  const next = condition ? toWallpaperWeather(condition) : undefined;
  if (next === current) {
    return;
  }
  current = next;
  for (const listener of listeners) {
    listener();
  }
}

function getCurrentWallpaperWeather(): WallpaperWeather | undefined {
  return current;
}

function subscribeCurrentWeather(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export {
  getCurrentWallpaperWeather,
  publishWeatherCondition,
  subscribeCurrentWeather,
  toWallpaperWeather,
};
