import { expect, type Page, test } from "@playwright/test";

const SETTINGS_KEY = "moemoe-settings";
const WALLPAPER = 'img.background-image[alt="Anime Background"]';
/** Matches App.tsx: refreshes closer together than this are ignored. */
const REFRESH_COOLDOWN_MS = 5000;
const BUNDLED_WALLPAPER_PATTERN = /\/wallpapers\/[a-z-]+\.webp$/;
const CROSSFADE_CLASS_PATTERN = /transition-crossfade/;
const BLOB_URL_PATTERN = /^blob:/;
const LOCAL_TITLE_PATTERN = /^bright-(?:sand|sky) - my-wallpapers$/;
/** Matches useWallpaperLoader: the next wallpaper is fetched this long after one shows. */
const PREFETCH_SETTLE_MS = 4000 + 1500;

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
        // Off so every bundled painting is a candidate, whatever the hour.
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

/**
 * Puts a folder with two very bright images (one in a subfolder) and a text file
 * into the origin-private file system and stores its handle where the app
 * keeps the folder the user picked. The OS folder picker cannot be driven
 * from a test; everything after the pick runs the real code.
 */
function seedLocalFolder(page: Page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("my-wallpapers", {
      create: true,
    });
    const nested = await folder.getDirectoryHandle("nested", { create: true });
    const paint = (color: string) => {
      const canvas = new OffscreenCanvas(1920, 1080);
      const context = canvas.getContext("2d");
      if (context) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1920, 1080);
      }
      return canvas.convertToBlob();
    };
    const files: [FileSystemDirectoryHandle, string, Blob][] = [
      [folder, "bright-sand.png", await paint("rgb(255, 248, 225)")],
      [nested, "bright-sky.png", await paint("rgb(245, 250, 255)")],
      [folder, "notes.txt", new Blob(["not an image"])],
    ];
    await Promise.all(
      files.map(async ([directory, name, blob]) => {
        const handle = await directory.getFileHandle(name, { create: true });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      }),
    );
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("moemoe-local-folder", 1);
      request.addEventListener("upgradeneeded", () =>
        request.result.createObjectStore("handles"),
      );
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
    });
    await new Promise((resolve, reject) => {
      const transaction = database.transaction("handles", "readwrite");
      transaction.objectStore("handles").put(folder, "directory");
      transaction.addEventListener("complete", resolve);
      transaction.addEventListener("error", () => reject(transaction.error));
    });
    database.close();
  });
}

test("shows a local folder's images and keeps going after it is disconnected", async ({
  page,
}) => {
  await page.clock.install();
  await openApp(page, { imageSources: ["local_folder"], autoContrast: true });
  await seedLocalFolder(page);
  await page.reload();

  const wallpaper = page.locator(WALLPAPER).last();
  await expect(wallpaper).toHaveAttribute("src", BLOB_URL_PATTERN);
  await expect(page.getByText(LOCAL_TITLE_PATTERN)).toBeVisible();
  // White clock text over a near-white image gets shade behind it.
  await expect(page.locator("html")).toHaveAttribute(
    "data-backdrop",
    "very-bright",
  );

  // Let the next wallpaper be fetched from the folder in the background.
  await page.clock.fastForward(PREFETCH_SETTLE_MS);

  await page.keyboard.press("s");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("tab", { name: "Images" }).click();
  // Only images count, including the one in the subfolder.
  await expect(dialog.getByText("my-wallpapers · 2 images")).toBeVisible();
  await dialog.getByRole("button", { name: "Disconnect folder" }).click();
  await expect(dialog.getByText("No folder selected.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // The image fetched in advance from the old folder must be dropped, and
  // with no source left that works, a bundled wallpaper shown instead of an
  // error.
  await page.clock.fastForward(REFRESH_COOLDOWN_MS);
  await page.keyboard.press("r");
  await expect(wallpaper).toHaveAttribute("src", BUNDLED_WALLPAPER_PATTERN);
  // No image error dialog either.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await wallpaper.evaluate((element) =>
      element instanceof HTMLImageElement ? element.naturalWidth : 0,
    ),
  ).toBeGreaterThan(0);
});

test("the weather widget and weather matching share one WeatherAPI request", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 37.5665, longitude: 126.978 });
  const weatherRequests: string[] = [];
  // Registered after openApp's catch-all, so it takes precedence.
  const fakeWeather = {
    location: {
      name: "Seoul",
      region: "",
      country: "South Korea",
      lat: 37.57,
      lon: 126.98,
      tz_id: "Asia/Seoul",
      localtime_epoch: 1_795_000_000,
    },
    current: { temp_c: 12, condition: { code: 1189, text: "Rain" } },
  };

  await openApp(
    page,
    {
      weatherApiKey: "e2e-placeholder",
      matchWeather: true,
      widgets: [
        {
          id: "weather",
          type: "weather",
          enabled: true,
          position: { x: 0, y: 0 },
          positionUnit: "percent",
        },
      ],
    },
    {
      beforeLoad: () =>
        page.route("https://api.weatherapi.com/**", (route) => {
          weatherRequests.push(route.request().url());
          return route.fulfill({ json: fakeWeather });
        }),
    },
  );
  await wallpaperSrc(page);
  await expect(page.getByText("12°")).toBeVisible();

  expect(weatherRequests).toHaveLength(1);
  // Only a coarse position leaves the browser.
  expect(weatherRequests[0]).toContain("q=37.57%2C126.98");
});

test("a Ken Burns zoom carries on under the incoming wallpaper", async ({
  page,
}) => {
  await page.clock.install();
  await openApp(page, { wallpaperTransition: "kenburns" });
  const first = page.locator(WALLPAPER).last();
  await wallpaperSrc(page);

  const scaleOf = (locator: typeof first) =>
    locator.evaluate(
      (element) => new DOMMatrix(getComputedStyle(element).transform).a,
    );
  // CSS animations run on real time; wait until the zoom has visibly begun.
  await expect
    .poll(() => scaleOf(first), { timeout: 10_000 })
    .toBeGreaterThan(1.0005);
  await first.evaluate((element) => {
    element.dataset.e2eMark = "first";
  });
  const zoomBefore = await scaleOf(first);

  await page.clock.fastForward(REFRESH_COOLDOWN_MS + 500);
  await page.keyboard.press("r");
  const outgoing = page.locator(".background-image-outgoing");
  await expect(outgoing).toHaveAttribute("data-e2e-mark", "first");
  // Not reset to the start of the zoom.
  expect(await scaleOf(outgoing)).toBeGreaterThanOrEqual(zoomBefore);
});

const LAYOUT_VIEWPORTS = [
  { name: "small phone", width: 320, height: 568 },
  { name: "phone", width: 390, height: 844 },
  { name: "phone held sideways", width: 844, height: 390 },
  { name: "small laptop", width: 1024, height: 768 },
] as const;

for (const viewport of LAYOUT_VIEWPORTS) {
  test(`toolbar, image credit and widgets stay apart on a ${viewport.name}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.clock.install();
    await openApp(page, {
      widgets: ["clock", "animeQuote", "customText", "location"].map(
        (type, index) => ({
          id: `w${index}`,
          type,
          enabled: true,
          position: { x: 0, y: 0 },
          positionUnit: "percent",
        }),
      ),
    });
    await wallpaperSrc(page);
    // A step into the history adds the Back button: the widest toolbar.
    await page.clock.fastForward(REFRESH_COOLDOWN_MS + 500);
    await page.keyboard.press("r");
    await expect(
      page.getByRole("button", { name: "Previous wallpaper" }),
    ).toBeVisible();

    const boxes = await page.evaluate(() => {
      const rect = (selector: string) =>
        [...document.querySelectorAll(selector)]
          .filter(
            (element) =>
              getComputedStyle(element).visibility !== "hidden" &&
              element.getBoundingClientRect().height > 0,
          )
          .map((element) => element.getBoundingClientRect().toJSON());
      return {
        toolbar: rect(".control-dock"),
        credit: rect(".image-attribution"),
        widgets: rect(
          ".widget-card-wrapper.active, .widget-cards:not(.widget-cards-stack) .widget-card-positioner, .widget-pagination",
        ),
      };
    });

    const [toolbar] = boxes.toolbar;
    expect(toolbar).toBeDefined();
    expect(toolbar?.left).toBeGreaterThanOrEqual(0);
    expect(toolbar?.right).toBeLessThanOrEqual(viewport.width);

    const overlaps = (a: DOMRectInit[], b: DOMRectInit[]) =>
      a.some((first) =>
        b.some(
          (second) =>
            Math.min(
              (first.x ?? 0) + (first.width ?? 0),
              (second.x ?? 0) + (second.width ?? 0),
            ) -
              Math.max(first.x ?? 0, second.x ?? 0) >
              2 &&
            Math.min(
              (first.y ?? 0) + (first.height ?? 0),
              (second.y ?? 0) + (second.height ?? 0),
            ) -
              Math.max(first.y ?? 0, second.y ?? 0) >
              2,
        ),
      );
    expect(overlaps(boxes.toolbar, boxes.credit)).toBe(false);
    expect(overlaps(boxes.toolbar, boxes.widgets)).toBe(false);
    expect(overlaps(boxes.credit, boxes.widgets)).toBe(false);
  });
}

test("shows the demo painting for the time of day until the first wallpaper arrives", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-11-26T22:00:00"));
  // Wallpaper requests wait here until the demo has been checked.
  const gate: { open?: () => void } = {};
  const wallpaperHeld = new Promise<void>((resolve) => {
    gate.open = resolve;
  });
  await openApp(
    page,
    {},
    {
      beforeLoad: () =>
        page.route("**/wallpapers/**", async (route) => {
          await wallpaperHeld;
          await route.continue();
        }),
    },
  );

  const demo = page.getByRole("img", { name: "Demo background" });
  await expect(demo).toHaveAttribute("src", "/demo/night.webp");
  await expect(demo).toHaveJSProperty("complete", true);
  expect(
    await demo.evaluate((image: HTMLImageElement) => image.naturalWidth),
  ).toBe(3840);

  gate.open?.();
  await expect(demo).toHaveCount(0);
  await wallpaperSrc(page);
});
