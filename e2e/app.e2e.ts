import { expect, type Page, test } from "@playwright/test";

const SETTINGS_KEY = "moemoe-settings";
const WALLPAPER = 'img.background-image[alt="Anime Background"]';
/** Matches App.tsx: refreshes closer together than this are ignored. */
const REFRESH_COOLDOWN_MS = 5000;
const BUNDLED_WALLPAPER_PATTERN = /\/wallpapers\/[a-z-]+\.webp$/;
const CROSSFADE_CLASS_PATTERN = /transition-crossfade/;

/**
 * Starts every test from known settings and with the network limited to the
 * app's own origin: only the bundled wallpapers are used, so a third-party
 * provider being slow or down can never fail the suite.
 */
async function openApp(
  page: Page,
  settings: Record<string, unknown> = {},
  { beforeLoad }: { beforeLoad?: () => Promise<unknown> } = {},
) {
  await page.route(
    (url) => url.hostname !== "localhost",
    (route) => route.abort(),
  );
  await page.addInitScript(
    ([key, value]) => {
      // Only on the first load, so tests can check what a reload keeps.
      if (!sessionStorage.getItem("e2e-seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("e2e-seeded", "1");
      }
    },
    [
      SETTINGS_KEY,
      JSON.stringify({
        language: "en",
        imageSources: ["moemoe"],
        autoUpdate: false,
        // With only a few bundled paintings, matching would pin the same one
        // at some hours and make "the next wallpaper differs" untestable.
        matchTimeOfDay: false,
        matchWeather: false,
        ...settings,
      }),
    ] as const,
  );
  await beforeLoad?.();
  await page.goto("/");
}

async function wallpaperSrc(page: Page): Promise<string> {
  const image = page.locator(WALLPAPER).last();
  await expect(image).toHaveAttribute("src", BUNDLED_WALLPAPER_PATTERN);
  return (await image.getAttribute("src")) ?? "";
}

async function storedSettings(page: Page): Promise<Record<string, unknown>> {
  const raw = await page.evaluate(
    (key) => localStorage.getItem(key),
    SETTINGS_KEY,
  );
  const parsed: unknown = JSON.parse(raw ?? "{}");
  return typeof parsed === "object" && parsed !== null
    ? Object.fromEntries(Object.entries(parsed))
    : {};
}

test("shows a bundled wallpaper without CSP violations or errors", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy")) {
      problems.push(message.text());
    }
  });
  page.on("pageerror", (error) => problems.push(error.message));

  await openApp(page);
  await wallpaperSrc(page);
  const decoded = await page
    .locator(WALLPAPER)
    .last()
    .evaluate((element) =>
      element instanceof HTMLImageElement ? element.naturalWidth : 0,
    );

  expect(decoded).toBeGreaterThan(0);
  expect(problems).toEqual([]);
});

test("keyboard shortcuts still work after clicking a toolbar button", async ({
  page,
}) => {
  await openApp(page);
  await wallpaperSrc(page);

  // Clicking leaves the button focused, which used to swallow shortcuts.
  await page.getByRole("button", { name: "Refresh wallpaper" }).click();
  await page.keyboard.press("s");

  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
});

test("walks back and forward through wallpaper history", async ({ page }) => {
  await page.clock.install();
  await openApp(page);
  const first = await wallpaperSrc(page);

  await page.clock.fastForward(REFRESH_COOLDOWN_MS + 500);
  await page.keyboard.press("r");
  await expect(page.locator(WALLPAPER).last()).not.toHaveAttribute(
    "src",
    first,
  );
  const second = await wallpaperSrc(page);

  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(WALLPAPER).last()).toHaveAttribute("src", first);
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(WALLPAPER).last()).toHaveAttribute("src", second);
});

test("saved settings survive a reload", async ({ page }) => {
  await openApp(page);
  await wallpaperSrc(page);

  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Images" }).click();
  await dialog
    .getByLabel("Wallpaper transition")
    .selectOption({ value: "crossfade" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await wallpaperSrc(page);
  expect((await storedSettings(page)).wallpaperTransition).toBe("crossfade");
  await expect(page.locator(WALLPAPER).last()).toHaveClass(
    CROSSFADE_CLASS_PATTERN,
  );
});

test("offers the local folder source in Chromium", async ({ page }) => {
  await openApp(page);
  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Images" }).click();

  await expect(
    dialog.getByRole("checkbox", { name: "Local folder" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Choose folder" }),
  ).toBeVisible();
});

test("warns when the local folder source is forced on without support", async ({
  page,
}) => {
  await openApp(
    page,
    { imageSources: ["moemoe", "local_folder"] },
    {
      beforeLoad: () =>
        page.addInitScript(() => {
          // Behave like Firefox or Safari.
          Reflect.deleteProperty(globalThis, "showDirectoryPicker");
        }),
    },
  );

  const warning = page.getByRole("alertdialog");
  await expect(warning).toBeVisible();
  await warning.getByRole("button", { name: "Turn off local folder" }).click();
  await expect(warning).toBeHidden();
  expect((await storedSettings(page)).imageSources).toEqual(["moemoe"]);

  // The option is not offered either.
  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Images" }).click();
  await expect(
    dialog.getByRole("checkbox", { name: "Local folder" }),
  ).toHaveCount(0);
});
