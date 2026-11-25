import type { AnimeImage } from "../../types/image.ts";
import type { LetterboxFillMode } from "../../types/settings.ts";

const TRAILING_SLASH_PATTERN = /\/+$/;
const CSS_STRING_UNSAFE_PATTERN = /["\\\n\r\f]/g;

/**
 * GitHub rejects issue URLs past roughly 8 KB. Error reports can carry long
 * proxied URLs, so the body is capped well below that.
 */
const MAX_ISSUE_BODY_LENGTH = 6000;

export const DEFAULT_LETTERBOX_COLOR = "#1a1a1a";

/**
 * A CSS `url()` with the URL as a quoted, escaped string.
 *
 * Interpolating a provider-supplied URL bare into `url(...)` lets a `)` or a
 * quote end the value early and smuggle in more CSS. Validated URLs rarely
 * contain those characters, but escaping costs nothing.
 */
export function toCssUrl(url: string): string {
  const escaped = url.replace(
    CSS_STRING_UNSAFE_PATTERN,
    (character) => `\\${character.charCodeAt(0).toString(16)} `,
  );
  return `url("${escaped}")`;
}

/** Undoes the CORS-proxy wrapping so reports show the real image URL. */
export function unwrapProxiedUrl(url: string, proxyPrefix?: string): string {
  if (!(proxyPrefix && url.startsWith(proxyPrefix))) {
    return url;
  }
  try {
    return decodeURIComponent(url.slice(proxyPrefix.length)) || url;
  } catch {
    return url;
  }
}

export function buildMetadataText(
  image: AnimeImage,
  proxyPrefix?: string,
): string {
  const dimensions = image.dimensions
    ? `${image.dimensions.width}x${image.dimensions.height}`
    : "N/A";
  return [
    `url: ${unwrapProxiedUrl(image.url, proxyPrefix)}`,
    `animeName: ${image.animeName ?? "N/A"}`,
    `artistName: ${image.artistName ?? "N/A"}`,
    `artistHref: ${image.artistHref ?? "N/A"}`,
    `sourceUrl: ${image.sourceUrl ?? "N/A"}`,
    `dimensions: ${dimensions}`,
  ].join("\n");
}

/** A prefilled "new issue" link, or null without a repository. */
export function buildIssueUrl(
  repositoryUrl: string | undefined,
  title: string,
  body: string,
): string | null {
  if (!repositoryUrl) {
    return null;
  }
  const trimmedBody =
    body.length > MAX_ISSUE_BODY_LENGTH
      ? `${body.slice(0, MAX_ISSUE_BODY_LENGTH)}\n…`
      : body;
  const params = new URLSearchParams({ title, body: trimmedBody });
  return `${repositoryUrl.replace(TRAILING_SLASH_PATTERN, "")}/issues/new?${params.toString()}`;
}

/** Where to send the viewer who clicks the attribution. */
export function getOriginalUrl(image: AnimeImage): string {
  return image.sourceUrl || image.artistHref || image.url;
}

export function getLetterboxBackgroundColor(
  mode: LetterboxFillMode,
  customColor: string,
  edgeColor: string,
): string {
  switch (mode) {
    case "custom":
      return customColor;
    case "edge-color":
      return edgeColor;
    case "solid":
      return "#000000";
    default:
      return "transparent";
  }
}
