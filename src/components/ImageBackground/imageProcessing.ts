const EDGE_COLOR_FALLBACK = "#1a1a1a";

/** How bright the part of a wallpaper behind the clock is. */
type BackdropBrightness = "dark" | "bright" | "very-bright";

const BRIGHTNESS_SAMPLE_WIDTH = 64;
const BRIGHTNESS_SAMPLE_HEIGHT = 36;
/** Relative luminance above which white text needs help. */
const BRIGHT_THRESHOLD = 0.55;
const VERY_BRIGHT_THRESHOLD = 0.72;

/** sRGB channel (0-255) to linear light, per WCAG. */
function toLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.039_28 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function averageRgbSamples(samples: readonly number[][]): string {
  if (samples.length === 0) {
    return EDGE_COLOR_FALLBACK;
  }
  const average = (channel: number) =>
    Math.floor(
      samples.reduce((sum, sample) => sum + (sample[channel] ?? 0), 0) /
        samples.length,
    );
  return `rgb(${average(0)}, ${average(1)}, ${average(2)})`;
}

export function extractEdgeColor(img: HTMLImageElement): string {
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return EDGE_COLOR_FALLBACK;
    }

    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    if (canvas.width <= 0 || canvas.height <= 0) {
      return EDGE_COLOR_FALLBACK;
    }
    ctx.drawImage(img, 0, 0);
    const sampleSize = 10;
    const samples: number[][] = [];
    const stepX = Math.max(1, Math.floor(canvas.width / sampleSize));
    for (let x = 0; x < canvas.width; x += stepX) {
      const top = ctx.getImageData(x, 0, 1, 1).data;
      const bottom = ctx.getImageData(x, canvas.height - 1, 1, 1).data;
      samples.push([top[0], top[1], top[2]], [bottom[0], bottom[1], bottom[2]]);
    }
    const stepY = Math.max(1, Math.floor(canvas.height / sampleSize));
    for (let y = 0; y < canvas.height; y += stepY) {
      const left = ctx.getImageData(0, y, 1, 1).data;
      const right = ctx.getImageData(canvas.width - 1, y, 1, 1).data;
      samples.push([left[0], left[1], left[2]], [right[0], right[1], right[2]]);
    }
    return averageRgbSamples(samples);
  } catch {
    return EDGE_COLOR_FALLBACK;
  }
}

export function loadReadableImage(
  url: string,
  signal?: AbortSignal,
  timeoutMs = 5000,
): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    const timeoutId = globalThis.setTimeout(() => {
      cleanup();
      image.src = "";
      reject(new Error(`Edge-color image load timed out: ${url}`));
    }, timeoutMs);
    const cleanup = () => {
      globalThis.clearTimeout(timeoutId);
      signal?.removeEventListener("abort", handleAbort);
      image.onload = null;
      image.onerror = null;
    };
    const handleAbort = () => {
      cleanup();
      image.src = "";
      reject(new DOMException("Image load aborted", "AbortError"));
    };

    if (signal?.aborted) {
      handleAbort();
      return;
    }
    signal?.addEventListener("abort", handleAbort, { once: true });
    image.onload = () => {
      cleanup();
      resolve(image);
    };
    image.onerror = () => {
      cleanup();
      reject(
        new Error(`Image is not readable for edge-color sampling: ${url}`),
      );
    };
    image.src = url;
  });
}

/**
 * Mean relative luminance of the region the clock sits over -- the middle
 * half horizontally and the upper-middle band vertically -- from a small
 * downscaled copy, so even a 4K image costs a few thousand pixels.
 */
export function measureCenterLuminance(img: HTMLImageElement): number | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = BRIGHTNESS_SAMPLE_WIDTH;
    canvas.height = BRIGHTNESS_SAMPLE_HEIGHT;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return null;
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const x0 = Math.floor(canvas.width * 0.25);
    const y0 = Math.floor(canvas.height * 0.2);
    const width = Math.floor(canvas.width * 0.5);
    const height = Math.floor(canvas.height * 0.5);
    const { data } = ctx.getImageData(x0, y0, width, height);
    let total = 0;
    for (let index = 0; index < data.length; index += 4) {
      total +=
        0.2126 * toLinear(data[index] ?? 0) +
        0.7152 * toLinear(data[index + 1] ?? 0) +
        0.0722 * toLinear(data[index + 2] ?? 0);
    }
    return total / (data.length / 4);
  } catch {
    // A tainted canvas (no CORS) cannot be read; treat as unknown.
    return null;
  }
}

/** Buckets a luminance into the levels the stylesheet knows. */
export function classifyBrightness(
  luminance: number | null,
): BackdropBrightness {
  if (luminance === null || luminance < BRIGHT_THRESHOLD) {
    return "dark";
  }
  return luminance < VERY_BRIGHT_THRESHOLD ? "bright" : "very-bright";
}

/**
 * An element of the current wallpaper that a canvas may read: the preloaded
 * one when it is a local blob or was loaded with CORS, otherwise a fresh copy
 * through the proxy so the canvas is not tainted.
 */
export function getReadableWallpaper(
  image: { url: string; proxiedUrl?: string; isLocal?: boolean },
  preloaded: HTMLImageElement | null,
  signal: AbortSignal,
): Promise<HTMLImageElement> {
  if (preloaded && (image.isLocal || preloaded.crossOrigin === "anonymous")) {
    return Promise.resolve(preloaded);
  }
  return loadReadableImage(image.proxiedUrl ?? image.url, signal);
}

export type { BackdropBrightness };
