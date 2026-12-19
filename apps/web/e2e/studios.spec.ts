import { expect, test, type Page } from "@playwright/test";

// The start page and the studios' addresses (backlog 7.1 e; the check studio's project, section 8.3 and item e's
// acceptance): an old bookmark of the root reaches the editor in one tap, back and forward move between studios, what
// was typed survives a visit to another studio, and the start page works with the keyboard, each studio named.

const studios = (page: Page) => page.getByRole("main", { name: "Choose a studio" });

test("the root offers the four studios, each named and a link; one tap reaches the editor", async ({ page }) => {
  await page.goto("/");
  const start = studios(page);
  await expect(start.getByRole("listitem")).toHaveCount(4);
  await expect(start.getByRole("link")).toHaveCount(4);
  await expect(start.getByRole("link", { name: /^Label Studio/ })).toHaveAttribute("href", "#/label");
  await expect(start.getByRole("link", { name: /^Barcode Studio/ })).toHaveAttribute("href", "#/barcode");
  await expect(start.getByRole("link", { name: /^Check Studio/ })).toHaveAttribute("href", "#/check");
  await expect(start.getByRole("link", { name: /^RFID Studio/ })).toHaveAttribute("href", "#/rfid");
  await expect(start).not.toContainText("Coming soon");
  // The editor's controls are not shown beside the start page
  await expect(page.locator("#paste")).toBeHidden();
  await start.getByRole("link", { name: /^Label Studio/ }).click();
  await expect(page).toHaveURL(/#\/label$/);
  await expect(studios(page)).toHaveCount(0);
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  // Coming from the start page, the Label Studio shows the kinds of label; the Barcode Studio, the barcode alone
  await expect(page.locator(".segments")).toBeAttached();
  await page.getByRole("link", { name: "GS1 Label Studio" }).click();
  await studios(page).getByRole("link", { name: /^Barcode Studio/ }).click();
  await expect(page.locator(".segments")).toHaveCount(0);
});

test("the keyboard reaches each studio, and Enter opens it", async ({ page }) => {
  await page.goto("/#/");
  const barcode = studios(page).getByRole("link", { name: /^Barcode Studio/ });
  for (let i = 0; i < 12 && !(await barcode.evaluate((a) => a === document.activeElement)); i++) await page.keyboard.press("Tab");
  await expect(barcode).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/barcode$/);
  // The Barcode Studio: the barcode alone
  await expect(page.locator("#opt-label [role=radio]").first()).toHaveAttribute("aria-checked", "true");
  await expect(page.locator(".segments")).toHaveCount(0);
});

test("back and forward move between studios, and what was typed survives the visit", async ({ page }) => {
  await page.goto("/#/label");
  await page.fill("#paste", "(01)09506000134352(10)LOT42");
  await page.getByRole("link", { name: "GS1 Label Studio" }).click();
  await expect(studios(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/label$/);
  await expect(page.locator("#paste")).toHaveValue("(01)09506000134352(10)LOT42");
  await page.goForward();
  await expect(studios(page)).toBeVisible();
  await studios(page).getByRole("link", { name: /^Barcode Studio/ }).click();
  await expect(page.locator("#paste")).toHaveValue("(01)09506000134352(10)LOT42");
});

test("an installed app has Back, Forward and All studios before the name; a browser's tab does not", async ({ page }) => {
  // Backlog 8.1 (the owner, 23 November 2026: an installed app has no browser buttons; mock-up A of two)
  await page.goto("/#/label");
  await expect(page.locator(".preview .symbol svg")).toBeAttached();
  await expect(page.getByRole("navigation", { name: "Getting around" })).toHaveCount(0);
  // As the installed app: the page in display-mode standalone
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => (/display-mode:\s*standalone/.test(query) ? ({ ...real(query), matches: true, media: query } as MediaQueryList) : real(query));
  });
  await page.reload();
  const nav = page.getByRole("navigation", { name: "Getting around" });
  await expect(nav).toBeVisible();
  const box = await nav.boundingBox();
  const name = await page.getByRole("link", { name: "GS1 Label Studio" }).boundingBox();
  expect(box!.x).toBeLessThan(name!.x); // before the name
  await expect(page.locator("header.top .tagline")).toBeHidden(); // the installed app's header keeps one row
  await page.fill("#paste", "(01)09506000134352(10)LOT42");
  await nav.getByRole("link", { name: "All studios" }).click();
  await expect(studios(page)).toBeVisible();
  await expect(nav).toBeVisible(); // on the start page too
  await expect(nav.getByRole("link", { name: "All studios" })).toHaveAttribute("aria-current", "page");
  await studios(page).getByRole("link", { name: /^Check Studio/ }).click();
  await expect(page).toHaveURL(/#\/check$/);
  await expect(nav).toBeVisible(); // and in the Check Studio, whose header shows only the name and the language
  await nav.getByRole("button", { name: "Back" }).click();
  await expect(studios(page)).toBeVisible();
  await nav.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/#\/label$/);
  await expect(page.locator("#paste")).toHaveValue("(01)09506000134352(10)LOT42");
  await expect(nav.getByRole("link", { name: "All studios" })).not.toHaveAttribute("aria-current", "page");
  await nav.getByRole("button", { name: "Forward" }).click();
  await expect(studios(page)).toBeVisible();
  await nav.getByRole("button", { name: "Forward" }).click();
  await expect(page).toHaveURL(/#\/check$/);
  // At the end of the history Forward has nowhere to go: shown as such where the browser says so (Navigation API)
  if (await page.evaluate(() => "navigation" in window)) await expect(nav.getByRole("button", { name: "Forward" })).toBeDisabled();
  await expect(nav.getByRole("button", { name: "Back" })).toBeEnabled();
});

test("the installed application offers each studio as a shortcut", async ({ page, baseURL }) => {
  const manifest = await (await page.request.get(`${baseURL}/manifest.webmanifest`)).json();
  expect(manifest.shortcuts.map((s: { name: string; url: string }) => [s.name, s.url])).toEqual([
    ["Label Studio", "./#/label"],
    ["Barcode Studio", "./#/barcode"],
    ["RFID Studio", "./#/rfid"],
    ["Check Studio", "./#/check"],
  ]);
});
