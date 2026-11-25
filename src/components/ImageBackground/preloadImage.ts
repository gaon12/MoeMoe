import type { AnimeImage } from "../../types/image.ts";

interface PreloadOptions {
  signal: AbortSignal;
  timeoutMs: number;
  /** Injected in tests; the browser's Image constructor otherwise. */
  createImage?: () => HTMLImageElement;
}

interface PreloadedImage {
  element: HTMLImageElement;
  /**
   * The URL that actually loaded: the direct one, or the proxied one when the
   * direct request failed. The display must use this, not the original.
   */
  loadedUrl: string;
}

/**
 * Downloads and decodes an image before it is shown, so the swap on screen is
 * instant.
 *
 * The direct URL is tried first. When it fails -- hotlink protection, a CORS
 * rule, a flaky CDN -- the proxied URL gets one attempt, with `crossOrigin`
 * set so the result can also be read back by a canvas. The whole thing is
 * bounded by `timeoutMs` and cancelled by `signal`.
 */
export function preloadImage(
  candidate: Pick<AnimeImage, "url" | "proxiedUrl">,
  { signal, timeoutMs, createImage = () => new Image() }: PreloadOptions,
): Promise<PreloadedImage> {
  if (signal.aborted) {
    return Promise.reject(new DOMException("Image load aborted", "AbortError"));
  }

  const element = createImage();
  return new Promise<PreloadedImage>((resolve, reject) => {
    let triedProxy = false;

    const cleanup = () => {
      globalThis.clearTimeout(timeoutId);
      signal.removeEventListener("abort", handleAbort);
      element.onload = null;
      element.onerror = null;
    };
    const fail = (error: Error) => {
      cleanup();
      // Clearing src stops the browser from finishing a download nobody
      // will look at.
      element.src = "";
      reject(error);
    };
    function handleAbort() {
      fail(new DOMException("Image load aborted", "AbortError"));
    }

    const timeoutId = globalThis.setTimeout(
      () => fail(new Error(`Image preload timed out: ${candidate.url}`)),
      timeoutMs,
    );
    signal.addEventListener("abort", handleAbort, { once: true });

    element.onload = () => {
      cleanup();
      resolve({ element, loadedUrl: element.src || candidate.url });
    };
    element.onerror = () => {
      const { proxiedUrl } = candidate;
      if (!triedProxy && proxiedUrl && proxiedUrl !== candidate.url) {
        triedProxy = true;
        element.crossOrigin = "anonymous";
        element.src = proxiedUrl;
        return;
      }
      cleanup();
      reject(
        new Error(
          [
            "Failed to preload image.",
            `directUrl: ${candidate.url}`,
            proxiedUrl ? `proxiedUrl: ${proxiedUrl}` : undefined,
          ]
            .filter(Boolean)
            .join("\n"),
        ),
      );
    };
    element.src = candidate.url;
  });
}

export type { PreloadedImage, PreloadOptions };
