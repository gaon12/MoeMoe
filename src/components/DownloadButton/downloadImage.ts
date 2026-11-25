// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are exactly what this pattern removes.
const UNSAFE_FILE_NAME_PATTERN = /[\u0000-\u001f\u007f<>:"/\\|?*]+/g;
const EDGE_DOTS_AND_SPACES_PATTERN = /^[\s.]+|[\s.]+$/g;
const WINDOWS_RESERVED_NAME_PATTERN = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const MAX_FILE_NAME_LENGTH = 80;

/**
 * Turns a provider-supplied title into a file name that is valid on every
 * desktop OS: no path separators or reserved characters, no control
 * characters, no leading or trailing dots, no reserved Windows device names,
 * and short enough to leave room for the extension.
 */
export function toSafeFileName(name: string, fallback = "anime-image"): string {
  const cleaned = name
    .normalize("NFC")
    .replace(UNSAFE_FILE_NAME_PATTERN, "_")
    .replace(EDGE_DOTS_AND_SPACES_PATTERN, "")
    .slice(0, MAX_FILE_NAME_LENGTH)
    .trim();
  if (!cleaned || WINDOWS_RESERVED_NAME_PATTERN.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export async function fetchImageBlobWithFallback(
  primaryUrl: string,
  fallbackUrl: string | null | undefined,
  signal: AbortSignal,
): Promise<Blob> {
  const candidates: string[] = [
    ...new Set(
      [primaryUrl, fallbackUrl].filter((url): url is string => Boolean(url)),
    ),
  ];
  const failures: Error[] = [];

  const fetchCandidate = async (index: number): Promise<Blob> => {
    const candidate = candidates[index];
    if (!candidate) {
      throw new AggregateError(
        failures,
        "Image download failed from every available source.",
      );
    }

    try {
      const response = await fetch(candidate, { signal });
      if (!response.ok) {
        throw new Error(
          `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`,
        );
      }
      return await response.blob();
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError")
      ) {
        throw error;
      }
      const reason = error instanceof Error ? error.message : String(error);
      failures.push(
        new Error(`Download source ${index + 1} failed: ${reason}`, {
          cause: error,
        }),
      );
      return fetchCandidate(index + 1);
    }
  };

  // Awaited rather than returned directly so this frame stays on the stack
  // when a candidate rejects, which keeps the AggregateError traceable.
  return await fetchCandidate(0);
}
