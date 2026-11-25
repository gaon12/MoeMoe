import { describe, expect, it } from "vitest";
import {
  decideUpdateAction,
  isDifferentCommit,
  parseDeployedCommit,
  parseUpdateReloadAttempt,
  UPDATE_MANIFEST_PATH,
  UPDATE_RELOAD_COOLDOWN_MS,
} from "./appUpdate.ts";

const LOCAL = "a".repeat(40);
const REMOTE = "b".repeat(40);

describe("UPDATE_MANIFEST_PATH", () => {
  it("is a same-origin path, so no third-party API is consulted", () => {
    expect(UPDATE_MANIFEST_PATH.startsWith("/")).toBe(true);
    expect(UPDATE_MANIFEST_PATH.startsWith("//")).toBe(false);
  });
});

describe("parseDeployedCommit", () => {
  it("reads the commit the server is serving", () => {
    expect(parseDeployedCommit({ commit: REMOTE })).toBe(REMOTE);
    expect(parseDeployedCommit({ commit: LOCAL.slice(0, 7) })).toBe(
      LOCAL.slice(0, 7),
    );
  });

  it("rejects manifests that do not carry a plain sha", () => {
    expect(parseDeployedCommit(null)).toBeNull();
    expect(parseDeployedCommit([{ commit: REMOTE }])).toBeNull();
    expect(parseDeployedCommit({})).toBeNull();
    expect(parseDeployedCommit({ commit: "" })).toBeNull();
    expect(parseDeployedCommit({ commit: "not-a-sha" })).toBeNull();
    expect(parseDeployedCommit({ commit: 42 })).toBeNull();
  });
});

describe("isDifferentCommit", () => {
  it("compares two full shas", () => {
    expect(isDifferentCommit(LOCAL, REMOTE)).toBe(true);
    expect(isDifferentCommit(LOCAL, LOCAL)).toBe(false);
  });

  it("ignores case", () => {
    expect(isDifferentCommit(LOCAL.toUpperCase(), LOCAL)).toBe(false);
  });

  it("matches a short sha against a full one", () => {
    expect(isDifferentCommit(LOCAL.slice(0, 7), LOCAL)).toBe(false);
    expect(isDifferentCommit(REMOTE.slice(0, 7), LOCAL)).toBe(true);
  });

  it("treats unusable values as not different, never as an update", () => {
    expect(isDifferentCommit("", REMOTE)).toBe(false);
    expect(isDifferentCommit("unknown", REMOTE)).toBe(false);
  });
});

describe("decideUpdateAction", () => {
  it("does nothing without a usable pair of commits", () => {
    expect(
      decideUpdateAction({
        localCommit: "",
        remoteCommit: REMOTE,
        lastAttempt: null,
      }),
    ).toBe("unknown");
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: null,
        lastAttempt: null,
      }),
    ).toBe("unknown");
  });

  it("reports a matching build as current", () => {
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: LOCAL,
        lastAttempt: null,
      }),
    ).toBe("current");
  });

  it("schedules a reload when the deployment has moved on", () => {
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: REMOTE,
        lastAttempt: null,
      }),
    ).toBe("reload");
  });

  it("does not reload again for a commit a reload already failed to pick up", () => {
    // A cache in front of index.html can keep serving the old bundle after
    // the manifest has moved on. Reloading again would just come back on the
    // same build and repeat, forever.
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: REMOTE,
        lastAttempt: { sha: REMOTE, reloadedAt: 1000 },
        now: 1000 + UPDATE_RELOAD_COOLDOWN_MS - 1,
      }),
    ).toBe("cooling-down");
  });

  it("tries again once the cooldown has passed", () => {
    // The deployment may have caught up in the meantime.
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: REMOTE,
        lastAttempt: { sha: REMOTE, reloadedAt: 1000 },
        now: 1000 + UPDATE_RELOAD_COOLDOWN_MS,
      }),
    ).toBe("reload");
  });

  it("reloads immediately for a commit newer than the failed one", () => {
    expect(
      decideUpdateAction({
        localCommit: LOCAL,
        remoteCommit: REMOTE,
        lastAttempt: { sha: "c".repeat(40), reloadedAt: Date.now() },
      }),
    ).toBe("reload");
  });
});

describe("parseUpdateReloadAttempt", () => {
  it("round-trips a stored attempt", () => {
    expect(
      parseUpdateReloadAttempt(
        JSON.stringify({ sha: REMOTE, reloadedAt: 1234 }),
      ),
    ).toEqual({ sha: REMOTE, reloadedAt: 1234 });
  });

  it("discards anything malformed", () => {
    expect(parseUpdateReloadAttempt(null)).toBeNull();
    expect(parseUpdateReloadAttempt("{")).toBeNull();
    expect(
      parseUpdateReloadAttempt(JSON.stringify({ sha: REMOTE })),
    ).toBeNull();
    expect(
      parseUpdateReloadAttempt(
        JSON.stringify({ sha: "nope", reloadedAt: 1234 }),
      ),
    ).toBeNull();
  });
});
