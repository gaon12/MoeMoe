import type { ImageSource } from "./image.ts";
import type { TemperatureUnit } from "../utils/temperature.ts";

/*
 * Each option list is the single source of truth for its type: validation of
 * stored and imported settings, and the settings form's `<select>` handlers,
 * check values against these lists instead of asserting a type.
 */

export const THEME_MODES = ["light", "dark", "auto"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const LANGUAGES = ["ko", "en", "ja"] as const;
export type Language = (typeof LANGUAGES)[number];

export const IMAGE_FIT_MODES = ["cover", "contain"] as const;
export type ImageFitMode = (typeof IMAGE_FIT_MODES)[number];

/** Preferred source image aspect before CSS fitting is applied. */
export const IMAGE_ASPECT_PREFERENCES = [
  "any",
  "screen",
  "landscape",
  "portrait",
  "square",
] as const;
export type ImageAspectPreference = (typeof IMAGE_ASPECT_PREFERENCES)[number];

/** Letterbox fill for `contain` mode. */
export const LETTERBOX_FILL_MODES = [
  "blur",
  "edge-color",
  "custom",
  "solid",
] as const;
export type LetterboxFillMode = (typeof LETTERBOX_FILL_MODES)[number];

/** How one wallpaper gives way to the next. */
export const WALLPAPER_TRANSITIONS = [
  "blur",
  "crossfade",
  "kenburns",
  "none",
] as const;
export type WallpaperTransition = (typeof WALLPAPER_TRANSITIONS)[number];

/** What clicking a saved wallpaper in the favourites gallery does. */
export const FAVORITE_CLICK_ACTIONS = ["apply", "openSource"] as const;
export type FavoriteClickAction = (typeof FAVORITE_CLICK_ACTIONS)[number];

export const AM_PM_POSITIONS = ["before", "after"] as const;
export type AmPmPosition = (typeof AM_PM_POSITIONS)[number];

export const AM_PM_STYLES = ["locale", "latin"] as const;
export type AmPmStyle = (typeof AM_PM_STYLES)[number];

export const WIDGET_TYPES = [
  "clock",
  "weather",
  "location",
  "animeQuote",
  "customText",
] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

/**
 * Widget configuration
 */
export interface Widget {
  id: string;
  type: WidgetType;
  enabled: boolean;
  /**
   * Offset from the widget's place in the dock, as a percentage of the
   * viewport, so an arrangement made on one display keeps its proportions on
   * another.
   */
  position: {
    x: number;
    y: number;
  };
  /**
   * Absent on settings written while offsets were stored in pixels. Its
   * absence is what triggers the one-time migration in the sanitiser.
   */
  positionUnit?: "percent";
  data?: Record<string, unknown>;
}

/**
 * Visibility of optional interface elements. The settings button is
 * intentionally excluded so users always have a way to restore hidden UI.
 */
export interface UiVisibilitySettings {
  clock: boolean;
  widgets: boolean;
  autoRefreshIndicator: boolean;
  fullscreenButton: boolean;
  downloadButton: boolean;
  refreshButton: boolean;
  wallpaperActions: boolean;
  historyNav: boolean;
}

/**
 * Application settings
 */
export interface AppSettings {
  // Appearance
  theme: ThemeMode;
  language: Language;
  fontSize: number;

  // Image settings
  imageSources: ImageSource[]; // Multiple sources can be enabled
  allowNSFW: boolean;
  /** Prefer bundled wallpapers that depict the current time of day. */
  matchTimeOfDay: boolean;
  /** Prefer bundled wallpapers that depict the current weather. */
  matchWeather: boolean;
  wallpaperTransition: WallpaperTransition;
  /** Shade the clock and widgets when the wallpaper behind them is bright. */
  autoContrast: boolean;
  imageFitMode: ImageFitMode;
  imageAspectPreference: ImageAspectPreference;
  letterboxFillMode: LetterboxFillMode;
  letterboxCustomColor: string;
  imageChangeInterval: number;
  favoriteClickAction: FavoriteClickAction; // Auto-refresh interval in seconds (0 = disabled)

  // Clock settings
  showSeconds: boolean;
  use24Hour: boolean;
  showAmPm: boolean; // Only applies when use24Hour is false
  amPmPosition: AmPmPosition; // Only applies when showAmPm is true
  amPmStyle: AmPmStyle; // Non-English: locale words vs AM/PM

  /** Poll the repository for a newer build and reload when one appears. */
  autoUpdate: boolean;

  // Time source
  useServerTime: boolean;
  serverTimeUpdateIntervalSec: number; // How often to resync server offset

  // Widgets
  widgets: Widget[];
  weatherApiKey: string;
  temperatureUnit: TemperatureUnit;

  // Interface visibility
  uiVisibility: UiVisibilitySettings;

  // Custom
  customText?: string;
}

/**
 * Default application settings
 */
export const defaultSettings: AppSettings = {
  theme: "dark",
  language: "en",
  fontSize: 16,
  imageSources: ["moemoe", "pic_re"],
  allowNSFW: false,
  matchTimeOfDay: true,
  matchWeather: true,
  wallpaperTransition: "blur",
  autoContrast: true,
  imageFitMode: "contain",
  imageAspectPreference: "screen",
  letterboxFillMode: "blur",
  letterboxCustomColor: "#1a1a1a",
  imageChangeInterval: 0,
  favoriteClickAction: "apply",
  showSeconds: false,
  use24Hour: false,
  showAmPm: true,
  amPmPosition: "after",
  amPmStyle: "locale",
  autoUpdate: true,
  useServerTime: false,
  serverTimeUpdateIntervalSec: 60,
  widgets: [],
  weatherApiKey: "",
  temperatureUnit: "celsius",
  uiVisibility: {
    clock: true,
    widgets: true,
    autoRefreshIndicator: true,
    fullscreenButton: true,
    downloadButton: true,
    refreshButton: true,
    wallpaperActions: true,
    historyNav: true,
  },
};
