const COMMIT_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;

/** How long to leave the notice up before reloading. */
export const UPDATE_RELOAD_DELAY_MS = 10 * 60 * 1000;

/** Gap between checks of the deployed build manifest. */
export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;

/**
 * Same-origin manifest written by the build next to `index.html`.
 *
 * The running bundle is compared against what the server is actually serving,
 * not against the repository. A commit that has been pushed but not deployed
 * yet -- or whose deployment failed -- is therefore never announced as an
 * update, and no third-party API or rate limit is involved.
 */
export const UPDATE_MANIFEST_PATH = "/version.json";

/** Delay before the first check, so it never races the first wallpaper. */
export const UPDATE_FIRST_CHECK_DELAY_MS = 60 * 1000;

/**
 * How long to wait before reloading again for a commit that a previous reload
 * failed to pick up.
 *
 * The manifest names the deployed build, so a reload normally lands on it. A
 * stale CDN or HTTP cache in front of `index.html` can still serve the old
 * bundle for a while, and without this every check would find the difference,
 * reload, come back on the same build and do it again -- a reload loop the
 * viewer cannot fix. Waiting instead means the update is still picked up once
 * the caches catch up, just not immediately.
 */
export const UPDATE_RELOAD_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export const UPDATE_STORAGE_KEY = "moemoe-update-attempt";

export interface UpdateReloadAttempt {
  sha: string;
  reloadedAt: number;
}

export type UpdateDecision = "unknown" | "current" | "reload" | "cooling-down";

/**
 * Reads the commit from the deployed `version.json`. Anything that is not a
 * plain commit SHA is treated as "unknown", never as an update.
 */
export function parseDeployedCommit(payload: unknown): string | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const { commit } = payload as { commit?: unknown };
  return typeof commit === "string" && COMMIT_SHA_PATTERN.test(commit)
    ? commit
    : null;
}

/**
 * True when two SHAs name different commits.
 *
 * Comparison is over the shorter of the two, so a short SHA supplied through
 * `VITE_APP_COMMIT` still matches the full one the API returns.
 */
export function isDifferentCommit(local: string, remote: string): boolean {
  if (!(COMMIT_SHA_PATTERN.test(local) && COMMIT_SHA_PATTERN.test(remote))) {
    return false;
  }
  const length = Math.min(local.length, remote.length);
  return (
    local.slice(0, length).toLowerCase() !==
    remote.slice(0, length).toLowerCase()
  );
}

export function decideUpdateAction(input: {
  localCommit: string;
  remoteCommit: string | null;
  lastAttempt: UpdateReloadAttempt | null;
  now?: number;
}): UpdateDecision {
  const { localCommit, remoteCommit, lastAttempt, now = Date.now() } = input;

  if (!(remoteCommit && COMMIT_SHA_PATTERN.test(localCommit))) {
    return "unknown";
  }
  if (!isDifferentCommit(localCommit, remoteCommit)) {
    return "current";
  }
  if (
    lastAttempt &&
    !isDifferentCommit(lastAttempt.sha, remoteCommit) &&
    now - lastAttempt.reloadedAt < UPDATE_RELOAD_COOLDOWN_MS
  ) {
    return "cooling-down";
  }
  return "reload";
}

export function parseUpdateReloadAttempt(
  raw: string | null,
): UpdateReloadAttempt | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return null;
    }
    const { sha, reloadedAt } = parsed as {
      sha?: unknown;
      reloadedAt?: unknown;
    };
    if (
      typeof sha !== "string" ||
      !COMMIT_SHA_PATTERN.test(sha) ||
      typeof reloadedAt !== "number" ||
      !Number.isFinite(reloadedAt)
    ) {
      return null;
    }
    return { sha, reloadedAt };
  } catch {
    return null;
  }
}
