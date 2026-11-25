import type { ImageSource } from "../types/image.ts";
import { getCorsProxyUrl, ProviderSetupError } from "./imageApiUtils.ts";

/**
 * Per-provider health for this browser session.
 *
 * Every wallpaper attempt reports here, so the settings screen can say which
 * sources work, which are failing and which cannot work without the CORS
 * proxy, and the loader can stop spending its time budget on a provider that
 * keeps failing.
 *
 * It lives in memory only: a provider that was down yesterday says nothing
 * about today, and nothing here is worth persisting.
 */

type ProviderState =
  | "unchecked"
  | "ok"
  | "failing"
  | "needs-proxy"
  | "needs-setup";

interface ProviderHealth {
  state: ProviderState;
  /** When the provider last answered, successfully or not. */
  checkedAt?: number;
  consecutiveFailures: number;
  /** First line of the last failure, for the status tooltip. */
  lastError?: string;
}

/** Providers whose JSON API sends no CORS headers. */
/** Their APIs send no CORS headers, so a browser needs the proxy. */
const PROXY_REQUIRED_SOURCES: ReadonlySet<ImageSource> = new Set([
  "konachan",
  "yandere",
  "wallhaven",
  "nekosapi",
]);

const MAX_ERROR_LENGTH = 160;
const COOLDOWN_STEP_MS = 60_000;
const MAX_COOLDOWN_MS = 15 * 60_000;
/** One failure can be a blip; two in a row is a pattern. */
const FAILURES_BEFORE_COOLDOWN = 2;

const UNCHECKED: ProviderHealth = Object.freeze({
  state: "unchecked",
  consecutiveFailures: 0,
});
const NEEDS_PROXY: ProviderHealth = Object.freeze({
  state: "needs-proxy",
  consecutiveFailures: 0,
});

let snapshot: ReadonlyMap<ImageSource, ProviderHealth> = new Map();
const listeners = new Set<() => void>();

function publish(source: ImageSource, health: ProviderHealth) {
  // A new map per change keeps `useSyncExternalStore` snapshots immutable,
  // so React re-renders exactly when something changed.
  const next = new Map(snapshot);
  next.set(source, Object.freeze(health));
  snapshot = next;
  for (const listener of listeners) {
    listener();
  }
}

function summarizeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const [firstLine = ""] = message.split("\n");
  return firstLine.length > MAX_ERROR_LENGTH
    ? `${firstLine.slice(0, MAX_ERROR_LENGTH)}…`
    : firstLine;
}

function setupState(error: unknown): ProviderState | undefined {
  if (!(error instanceof ProviderSetupError)) {
    return undefined;
  }
  return error.reason === "setup" ? "needs-setup" : "needs-proxy";
}

function recordProviderSuccess(source: ImageSource, now = Date.now()) {
  publish(source, { state: "ok", checkedAt: now, consecutiveFailures: 0 });
}

function recordProviderFailure(
  source: ImageSource,
  error: unknown,
  now = Date.now(),
) {
  const previous = snapshot.get(source) ?? UNCHECKED;
  publish(source, {
    state: setupState(error) ?? "failing",
    checkedAt: now,
    consecutiveFailures: previous.consecutiveFailures + 1,
    lastError: summarizeError(error),
  });
}

function requiresProxy(source: ImageSource): boolean {
  return PROXY_REQUIRED_SOURCES.has(source);
}

/**
 * The recorded health, or what is known without asking: a source that needs
 * a proxy is reported as such before it is ever tried when none is set.
 */
function getProviderHealth(
  source: ImageSource,
  healthMap: ReadonlyMap<ImageSource, ProviderHealth> = snapshot,
): ProviderHealth {
  const recorded = healthMap.get(source);
  if (recorded) {
    return recorded;
  }
  return requiresProxy(source) && !getCorsProxyUrl() ? NEEDS_PROXY : UNCHECKED;
}

/**
 * True while a repeatedly failing provider should be skipped. The pause grows
 * by a minute per consecutive failure, capped at 15, so a provider that comes
 * back is retried soon and one that stays down costs one attempt per pause.
 */
function isProviderCoolingDown(source: ImageSource, now = Date.now()): boolean {
  const health = getProviderHealth(source);
  if (health.state === "needs-proxy" || health.state === "needs-setup") {
    return true;
  }
  if (
    health.state !== "failing" ||
    health.consecutiveFailures < FAILURES_BEFORE_COOLDOWN ||
    health.checkedAt === undefined
  ) {
    return false;
  }
  const cooldown = Math.min(
    MAX_COOLDOWN_MS,
    COOLDOWN_STEP_MS * health.consecutiveFailures,
  );
  return now - health.checkedAt < cooldown;
}

function subscribeProviderHealth(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getProviderHealthSnapshot(): ReadonlyMap<ImageSource, ProviderHealth> {
  return snapshot;
}

/** Test helper: forget everything recorded. */
function resetProviderHealth() {
  snapshot = new Map();
  for (const listener of listeners) {
    listener();
  }
}

export {
  getProviderHealth,
  getProviderHealthSnapshot,
  isProviderCoolingDown,
  recordProviderFailure,
  recordProviderSuccess,
  requiresProxy,
  resetProviderHealth,
  subscribeProviderHealth,
};
export type { ProviderHealth, ProviderState };
