import type { ImageDimensions, ImageSource } from "../types/image.ts";
import type { ImageAspectPreference } from "../types/settings.ts";
import type { DayPeriod } from "./builtinWallpapers.ts";

/**
 * Configuration for image fetching
 */
export interface ImageApiConfig {
  source: ImageSource;
  allowNSFW?: boolean;
  fallbackUrl?: string;
  aspectPreference?: ImageAspectPreference;
  viewport?: ImageDimensions;
  /**
   * Time of day to match. Only the bundled wallpapers carry this tag; other
   * providers ignore it. Unset means "do not match".
   */
  dayPeriod?: DayPeriod;
  signal?: AbortSignal;
}

export interface ImageAspectRequest {
  preference: ImageAspectPreference;
  viewport?: ImageDimensions;
}
