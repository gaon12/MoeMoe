import type { ImageSource } from "./image.ts";
import type { TemperatureUnit } from "../utils/temperature.ts";

/**
 * Theme mode options
 */
export type ThemeMode = "light" | "dark" | "auto";

/**
 * Language options
 */
export type Language = "ko" | "en" | "ja";

/**
 * Image fit mode options
 */
export type ImageFitMode = "cover" | "contain";

/**
 * Preferred source image aspect before CSS fitting is applied
 */
export type ImageAspectPreference =
  | "any"
  | "screen"
  | "landscape"
  | "portrait"
  | "square";

/**
 * Letterbox fill mode options (for 'contain' mode)
 */
export type LetterboxFillMode = "blur" | "edge-color" | "custom" | "solid";

/** What clicking a saved wallpaper in the favourites gallery does. */
export type FavoriteClickAction = "apply" | "openSource";

/**
 * Widget types
 */
export type WidgetType =
  | "clock"
  | "weather"
  | "location"
  | "animeQuote"
  | "customText";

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
  amPmPosition: "before" | "after"; // Only applies when showAmPm is true
  amPmStyle: "locale" | "latin"; // Non-English: locale words vs AM/PM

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
