export function getSafeHttpsUrl(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) {
    return undefined;
  }
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

export function isSafeHttpsUrl(value: unknown): value is string {
  return getSafeHttpsUrl(value) !== undefined;
}

/**
 * True for an absolute http(s) URL on the page's own origin.
 *
 * The bundled wallpapers are served next to the app. In production that is
 * HTTPS and already passes `isSafeHttpsUrl`, but the dev server and
 * `vite preview` run on plain `http://localhost`, where an HTTPS-only rule
 * would reject the app's own files.
 */
export function isSameOriginUrl(value: unknown): value is string {
  if (typeof value !== "string" || !globalThis.location?.origin) {
    return false;
  }
  try {
    const url = new URL(value);
    return (
      (url.protocol === "https:" || url.protocol === "http:") &&
      url.origin === globalThis.location.origin
    );
  } catch {
    return false;
  }
}

/** A URL that may be shown or stored as a remote (non-blob) image. */
export function isSafeRemoteImageUrl(value: unknown): value is string {
  return isSafeHttpsUrl(value) || isSameOriginUrl(value);
}

export function isSafeImageUrl(
  value: unknown,
  isLocal = false,
): value is string {
  if (typeof value !== "string") {
    return false;
  }
  if (isLocal) {
    return value.startsWith("blob:");
  }
  return isSafeRemoteImageUrl(value);
}
