import type { ImageDimensions } from "../../types/image.ts";
import type { ImageAspectPreference } from "../../types/settings.ts";

const LANDSCAPE_MINIMUM_RATIO = 1.05;
const PORTRAIT_MAXIMUM_RATIO = 0.95;
const SQUARE_RATIO_TOLERANCE = 0.12;
const SCREEN_RATIO_TOLERANCE = 0.24;

/**
 * Whether a decoded image has the shape the user asked for. Unknown sizes
 * pass: rejecting an image only because its size could not be read would
 * turn a metadata gap into a failed load.
 */
export function matchesAspectPreference(
  image: ImageDimensions,
  preference: ImageAspectPreference,
  viewport: ImageDimensions,
): boolean {
  if (preference === "any" || image.width <= 0 || image.height <= 0) {
    return true;
  }

  const ratio = image.width / image.height;
  switch (preference) {
    case "landscape":
      return ratio > LANDSCAPE_MINIMUM_RATIO;
    case "portrait":
      return ratio < PORTRAIT_MAXIMUM_RATIO;
    case "square":
      return Math.abs(ratio - 1) <= SQUARE_RATIO_TOLERANCE;
    default: {
      const targetRatio = viewport.width / Math.max(1, viewport.height);
      return Math.abs(ratio - targetRatio) <= SCREEN_RATIO_TOLERANCE;
    }
  }
}

/** The decoded size of a loaded image element. */
export function getElementDimensions(
  element: HTMLImageElement,
): ImageDimensions {
  return {
    width: element.naturalWidth || element.width,
    height: element.naturalHeight || element.height,
  };
}

/** The current viewport, never zero so ratios stay finite. */
export function getViewportDimensions(): ImageDimensions {
  return {
    width: globalThis.innerWidth || document.documentElement.clientWidth || 1,
    height:
      globalThis.innerHeight || document.documentElement.clientHeight || 1,
  };
}
