import { afterEach, describe, expect, it } from "vitest";
import { ProviderSetupError } from "./imageApiUtils.ts";
import {
  getProviderHealth,
  getProviderHealthSnapshot,
  isProviderCoolingDown,
  recordProviderFailure,
  recordProviderSuccess,
  resetProviderHealth,
  subscribeProviderHealth,
} from "./providerHealth.ts";

const MINUTE = 60_000;

describe("provider health", () => {
  afterEach(() => resetProviderHealth());

  it("starts unchecked", () => {
    expect(getProviderHealth("pic_re").state).toBe("unchecked");
  });

  it("records success and clears the failure count", () => {
    recordProviderFailure("pic_re", new Error("down"), 0);
    recordProviderSuccess("pic_re", 10);
    expect(getProviderHealth("pic_re")).toMatchObject({
      state: "ok",
      checkedAt: 10,
      consecutiveFailures: 0,
    });
  });

  it("keeps only the first line of a failure for the tooltip", () => {
    recordProviderFailure(
      "danbooru",
      new Error("danbooru API error\nrequestUrl: https://x"),
    );
    expect(getProviderHealth("danbooru").lastError).toBe("danbooru API error");
  });

  it("reports a missing proxy as a setup problem, not an outage", () => {
    recordProviderFailure("konachan", new ProviderSetupError("needs proxy"));
    expect(getProviderHealth("konachan").state).toBe("needs-proxy");
    expect(isProviderCoolingDown("konachan")).toBe(true);
  });

  it("tolerates one failure, then backs off for longer each time", () => {
    recordProviderFailure("nekosia", new Error("x"), 0);
    expect(isProviderCoolingDown("nekosia", 1)).toBe(false);

    recordProviderFailure("nekosia", new Error("x"), 0);
    expect(isProviderCoolingDown("nekosia", 2 * MINUTE - 1)).toBe(true);
    expect(isProviderCoolingDown("nekosia", 2 * MINUTE)).toBe(false);

    for (let index = 0; index < 30; index += 1) {
      recordProviderFailure("nekosia", new Error("x"), 0);
    }
    // Capped, so a provider that comes back is retried within 15 minutes.
    expect(isProviderCoolingDown("nekosia", 15 * MINUTE)).toBe(false);
  });

  it("publishes a new snapshot to subscribers on every change", () => {
    const before = getProviderHealthSnapshot();
    let notified = 0;
    const unsubscribe = subscribeProviderHealth(() => {
      notified += 1;
    });
    recordProviderSuccess("wallhaven");
    unsubscribe();
    recordProviderSuccess("wallhaven");

    expect(notified).toBe(1);
    expect(getProviderHealthSnapshot()).not.toBe(before);
  });
});
