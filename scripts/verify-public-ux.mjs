import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright-core";

const appUrl = new URL(process.env.NEXT_PUBLIC_APP_URL || "http://127.0.0.1:3100");
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const allowedHosts = new Set(["127.0.0.1", "localhost", "[::1]"]);
assert.ok(allowedHosts.has(appUrl.hostname), "UX verification only runs against loopback URLs");
assert.ok(browserExecutablePath, "BROWSER_EXECUTABLE_PATH is required");

const outputDir = path.resolve("tmp/public-ux-verification");
await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({ executablePath: browserExecutablePath, headless: true });
const identifiedConsoleErrorPatterns = [
  /eval\(\) is not supported in this environment/i,
  /hydrated but some attributes of the server[- ]rendered HTML didn't match/i,
  /hydration (?:failed|mismatch)/i,
];

try {
  await verifyMobileNavigation();
  await verifyDesktopNavigationAndHistory();
  await verifyHashNavigation();
  await verifyFilterStaging();
  console.log(`Public UX verification passed; screenshots saved in ${outputDir}`);
} finally {
  await browser.close();
}

async function verifyMobileNavigation() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const { page, identifiedConsoleErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: /Browse current season/i }).getAttribute("href");
  assert.ok(seasonHref);
  await page.getByRole("button", { name: "Open menu" }).click();
  const dialog = page.getByRole("dialog", { name: "Site menu" });
  const seasonLink = dialog.locator(`a[href="${seasonHref}"]`);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), seasonLink.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator("body").getAttribute("data-scroll-locked"), null);
  assert.equal(
    await page.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null),
    false,
  );
  const header = await page.locator("header").boundingBox();
  const main = await page.locator("main").boundingBox();
  assert.ok(header && Math.abs(header.y) < 1);
  assert.ok(main && main.y >= header.height - 1);
  await captureScreenshot(page, "mobile-season.png", identifiedConsoleErrors);
  await context.close();
}

async function verifyDesktopNavigationAndHistory() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const { page, identifiedConsoleErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  await page.evaluate(() => window.scrollTo(0, 240));
  const previousScrollY = await page.evaluate(() => window.scrollY);
  const viewAll = page.getByRole("link", { name: "View all" });
  const seasonHref = await viewAll.getAttribute("href");
  assert.ok(seasonHref);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), viewAll.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  const tableViewport = page.getByTestId("desktop-job-table");
  const trackerActions = tableViewport.getByRole("link", { name: "Sign in to track", exact: true });
  await trackerActions.first().waitFor({ state: "visible" });
  const trackerActionCount = await trackerActions.count();
  assert.ok(trackerActionCount > 0, "Desktop season table must show tracker actions");
  const tableViewportDimensions = await tableViewport.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  assert.equal(
    tableViewportDimensions.scrollWidth,
    tableViewportDimensions.clientWidth,
    "Desktop season table must not overflow its scroll viewport",
  );
  const tableViewportRectangle = await tableViewport.evaluate((element) => {
    const rectangle = element.getBoundingClientRect();
    return {
      bottom: rectangle.bottom,
      left: rectangle.left,
      right: rectangle.right,
      top: rectangle.top,
    };
  });
  const trackerActionRectangles = await trackerActions.evaluateAll((elements) =>
    elements.map((element) => {
      const rectangle = element.getBoundingClientRect();
      return {
        bottom: rectangle.bottom,
        left: rectangle.left,
        right: rectangle.right,
        top: rectangle.top,
      };
    }),
  );
  for (const rectangle of trackerActionRectangles) {
    assert.ok(
      rectangle.bottom <= tableViewportRectangle.bottom &&
        rectangle.left >= tableViewportRectangle.left &&
        rectangle.right <= tableViewportRectangle.right &&
        rectangle.top >= tableViewportRectangle.top,
      "Every desktop tracker action must remain fully within the table viewport",
    );
  }
  await captureScreenshot(page, "desktop-season.png", identifiedConsoleErrors);
  await page.goBack({ waitUntil: "networkidle" });
  await settle(page);
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - previousScrollY) <= 1);
  await assertNoNextIssues(page, identifiedConsoleErrors);
  await context.close();
}

async function verifyHashNavigation() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const { page, identifiedConsoleErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: "View all" }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
  const jobHref = await page.locator('main a[href^="/jobs/"]').first().getAttribute("href");
  assert.ok(jobHref);
  await visit(page, jobHref);
  await Promise.all([
    page.waitForURL((url) => url.pathname === seasonHref && url.hash === "#maintainers"),
    page.getByRole("link", { name: /season maintainers/i }).click(),
  ]);
  await settle(page);
  const target = await page.locator("#maintainers").boundingBox();
  assert.ok(target && target.y >= 57, "Hash target must remain below the header");
  await assertNoNextIssues(page, identifiedConsoleErrors);
  await context.close();
}

async function verifyFilterStaging() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const { page, identifiedConsoleErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: /Browse current season/i }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
  await page.getByRole("button", { name: /^Filters/ }).click();
  const checkbox = page.getByRole("checkbox", { name: "Assistant Professor" });
  await checkbox.focus();
  const urlBefore = page.url();
  await checkbox.click();
  assert.equal(page.url(), urlBefore);
  assert.equal(await checkbox.evaluate((element) => document.activeElement === element), true);
  await captureScreenshot(page, "mobile-filters.png", identifiedConsoleErrors);
  await page.getByRole("searchbox", { name: "Search jobs" }).fill("zzzz-unmatched");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("q") === "zzzz-unmatched"),
    page.getByRole("button", { name: "Show results" }).click(),
  ]);
  assert.equal(new URL(page.url()).searchParams.has("page"), false);
  const status = page.getByRole("status");
  await status.waitFor({ state: "visible" });
  assert.equal((await status.textContent())?.trim(), "No openings match your filters.");
  const clearFilters = page.getByRole("link", { name: "Clear all filters" });
  assert.equal(await clearFilters.getAttribute("href"), seasonHref);
  await captureScreenshot(page, "mobile-empty-results.png", identifiedConsoleErrors);
  await context.close();
}

async function createVerifiedPage(context) {
  const page = await context.newPage();
  const identifiedConsoleErrors = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      identifiedConsoleErrorPatterns.some((pattern) => pattern.test(message.text()))
    ) {
      identifiedConsoleErrors.push(message.text());
    }
  });
  return { page, identifiedConsoleErrors };
}

async function captureScreenshot(page, fileName, identifiedConsoleErrors) {
  await assertNoNextIssues(page, identifiedConsoleErrors);
  await page.screenshot({
    path: path.join(outputDir, fileName),
    animations: "disabled",
    caret: "initial",
  });
  await assertNoNextIssues(page, identifiedConsoleErrors);
}

async function assertNoNextIssues(page, identifiedConsoleErrors) {
  assert.deepEqual(
    identifiedConsoleErrors,
    [],
    `React/Next runtime errors must be absent:\n${identifiedConsoleErrors.join("\n")}`,
  );
  const visibleIssueBadges = page.locator(
    'nextjs-portal [data-next-badge][data-error="true"]:visible',
  );
  const issueCounts = await visibleIssueBadges.locator("[data-issues-count]").allTextContents();
  assert.equal(
    await visibleIssueBadges.count(),
    0,
    `Next dev overlay issues must be absent: ${issueCounts.join(", ")}`,
  );
}

async function visit(page, pathname) {
  await page.goto(new URL(pathname, appUrl).toString(), { waitUntil: "networkidle" });
  await settle(page);
}

async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  });
}
