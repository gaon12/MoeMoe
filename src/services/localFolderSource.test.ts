import { afterEach, describe, expect, it, vi } from "vitest";
import {
  fetchFromLocalFolder,
  isChromiumBrowser,
  isLocalFolderSupported,
  LocalFolderError,
} from "./localFolderSource.ts";
import { ProviderSetupError } from "./imageApiUtils.ts";
import {
  getProviderHealth,
  isProviderCoolingDown,
  recordProviderFailure,
  resetProviderHealth,
} from "./providerHealth.ts";

const CHROME_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const FIREFOX_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
const SAFARI_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

function navigatorWith(
  userAgent: string,
  brands?: { brand: string; version: string }[],
): Navigator {
  // A minimal stand-in: only the fields the detector reads.
  return Object.create(Navigator.prototype, {
    userAgent: { value: userAgent },
    userAgentData: {
      value: brands ? { brands, mobile: false } : undefined,
    },
  });
}

describe("local folder support", () => {
  afterEach(() => {
    resetProviderHealth();
    vi.unstubAllGlobals();
  });

  it("recognises Chromium browsers by client hints or user agent", () => {
    expect(
      isChromiumBrowser(
        navigatorWith(CHROME_UA, [
          { brand: "Chromium", version: "140" },
          { brand: "Microsoft Edge", version: "140" },
        ]),
      ),
    ).toBe(true);
    expect(isChromiumBrowser(navigatorWith(CHROME_UA))).toBe(true);
    expect(isChromiumBrowser(navigatorWith(FIREFOX_UA))).toBe(false);
    expect(isChromiumBrowser(navigatorWith(SAFARI_UA))).toBe(false);
    // Client hints win over a spoofed user agent string.
    expect(
      isChromiumBrowser(
        navigatorWith(CHROME_UA, [{ brand: "Firefox", version: "140" }]),
      ),
    ).toBe(false);
    expect(isChromiumBrowser(undefined)).toBe(false);
  });

  it("is unsupported without a directory picker", () => {
    expect(isLocalFolderSupported()).toBe(false);
  });

  it("fails as a setup problem, not an outage, where unsupported", async () => {
    const failure = fetchFromLocalFolder();
    await expect(failure).rejects.toBeInstanceOf(LocalFolderError);
    await expect(failure).rejects.toBeInstanceOf(ProviderSetupError);
    await expect(failure).rejects.toMatchObject({ code: "unsupported" });

    recordProviderFailure(
      "local_folder",
      await failure.catch((error: unknown) => error),
    );
    expect(getProviderHealth("local_folder").state).toBe("needs-setup");
    // Never tried again while it cannot work.
    expect(isProviderCoolingDown("local_folder")).toBe(true);
  });
});
