import { useEffect, useState, type RefObject } from "react";
import type { AnimeImage } from "../../types/image.ts";
import type { ImageFitMode, LetterboxFillMode } from "../../types/settings.ts";
import { extractEdgeColor, loadReadableImage } from "./imageProcessing.ts";
import { DEFAULT_LETTERBOX_COLOR } from "./imageMetadata.ts";

/**
 * The average edge colour of the current wallpaper, for the `edge-color`
 * letterbox. Only computed when that mode is visible.
 *
 * The preloaded element is reused when a canvas may read it: local blobs
 * always, remote images only when they were loaded with CORS. Otherwise the
 * image is fetched again through the proxy so the canvas is not tainted.
 */
export function useLetterboxColor(
  image: AnimeImage | null,
  preloadedElementRef: RefObject<HTMLImageElement | null>,
  fitMode: ImageFitMode,
  fillMode: LetterboxFillMode,
): string {
  const [color, setColor] = useState(DEFAULT_LETTERBOX_COLOR);

  useEffect(() => {
    if (fitMode !== "contain" || fillMode !== "edge-color" || !image) {
      return;
    }

    const controller = new AbortController();
    const update = async () => {
      try {
        let readable = preloadedElementRef.current;
        if (
          !readable ||
          (!image.isLocal && readable.crossOrigin !== "anonymous")
        ) {
          readable = await loadReadableImage(
            image.proxiedUrl ?? image.url,
            controller.signal,
          );
        }
        if (!controller.signal.aborted) {
          setColor(extractEdgeColor(readable));
        }
      } catch {
        if (!controller.signal.aborted) {
          setColor(DEFAULT_LETTERBOX_COLOR);
        }
      }
    };

    update().catch(() => undefined);
    return () => controller.abort();
  }, [image, preloadedElementRef, fitMode, fillMode]);

  return color;
}
