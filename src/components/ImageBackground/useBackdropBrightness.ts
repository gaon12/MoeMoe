import { useEffect, type RefObject } from "react";
import type { AnimeImage } from "../../types/image.ts";
import {
  classifyBrightness,
  getReadableWallpaper,
  measureCenterLuminance,
} from "./imageProcessing.ts";

/**
 * Publishes how bright the wallpaper is behind the clock as
 * `<html data-backdrop="dark | bright | very-bright">`, so the clock and the
 * widgets can add shade where white text would otherwise vanish into a
 * bright sky. An attribute rather than React state: the elements that react
 * to it are scattered across the tree and only need CSS.
 */
export function useBackdropBrightness(
  image: AnimeImage | null,
  preloadedElementRef: RefObject<HTMLImageElement | null>,
  enabled: boolean,
): void {
  useEffect(() => {
    const root = document.documentElement;
    if (!(enabled && image)) {
      delete root.dataset.backdrop;
      return;
    }

    const controller = new AbortController();
    getReadableWallpaper(image, preloadedElementRef.current, controller.signal)
      .then((element) => {
        if (!controller.signal.aborted) {
          root.dataset.backdrop = classifyBrightness(
            measureCenterLuminance(element),
          );
        }
      })
      .catch(() => {
        // Unreadable (no CORS, proxy down): keep whatever was set before
        // rather than flicker the clock's shading.
      });

    return () => controller.abort();
  }, [image, preloadedElementRef, enabled]);

  useEffect(
    () => () => {
      delete document.documentElement.dataset.backdrop;
    },
    [],
  );
}
