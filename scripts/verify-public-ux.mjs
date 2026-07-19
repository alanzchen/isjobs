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
const allowedBrowserErrors = [
  {
    source: "console",
    message: "Failed to load resource: the server responded with a status of 404 (Not Found)",
    locationPathname: "/favicon.ico",
  },
];

try {
  await verifyMobileNavigation();
  await verifyDesktopNavigationAndHistory();
  await verifyHashNavigation();
  await verifyFilterStaging();
  await verifyNoJavaScriptFilters();
  console.log(`Public UX verification passed; screenshots saved in ${outputDir}`);
} finally {
  await browser.close();
}

async function verifyMobileNavigation() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const { page, browserErrors } = await createVerifiedPage(context);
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
  assert.ok(
    main && Math.abs(main.y - (header.y + header.height)) <= 1,
    "Mobile main content must begin at the measured header bottom",
  );
  await captureScreenshot(page, "mobile-season.png", browserErrors);
  await context.close();
}

async function verifyDesktopNavigationAndHistory() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 600 } });
  const { page, browserErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  await page.evaluate(() => window.scrollTo(0, 240));
  await page.waitForFunction(() => window.scrollY > 0);
  const previousScrollY = await page.evaluate(() => window.scrollY);
  assert.ok(previousScrollY > 0, "Desktop history verification requires a real source scroll position");
  const viewAll = page.getByRole("link", { name: "View all" });
  const seasonHref = await viewAll.getAttribute("href");
  assert.ok(seasonHref);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), viewAll.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.goBack({ waitUntil: "networkidle" });
  await settle(page);
  await page.waitForFunction(
    (expectedScrollY) => Math.abs(window.scrollY - expectedScrollY) <= 1,
    previousScrollY,
  );
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - previousScrollY) <= 1);
  await assertNoNextIssues(page, browserErrors);
  await context.close();
}

async function verifyHashNavigation() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const { page, browserErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: "View all" }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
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
  const desktopCaptureViewport = page.viewportSize();
  const desktopScreenshot = await captureScreenshot(page, "desktop-season.png", browserErrors);
  const desktopScreenshotDimensions = readPngDimensions(desktopScreenshot);
  const expectedDesktopCaptureDimensions = { width: 1440, height: 1000 };
  assert.deepEqual(
    {
      png: desktopScreenshotDimensions,
      viewport: desktopCaptureViewport,
    },
    {
      png: expectedDesktopCaptureDimensions,
      viewport: expectedDesktopCaptureDimensions,
    },
    "Desktop season viewport and PNG must both be 1440x1000",
  );
  console.log(
    `Desktop season capture verified: viewport ${desktopCaptureViewport?.width}x${desktopCaptureViewport?.height}; PNG ${desktopScreenshotDimensions.width}x${desktopScreenshotDimensions.height}`,
  );
  const jobHref = await page.locator('main a[href^="/jobs/"]').first().getAttribute("href");
  assert.ok(jobHref);
  await visit(page, jobHref);
  await Promise.all([
    page.waitForURL((url) => url.pathname === seasonHref && url.hash === "#maintainers"),
    page.getByRole("link", { name: /season maintainers/i }).click(),
  ]);
  await settle(page);
  const header = await page.locator("header").boundingBox();
  const target = await page.locator("#maintainers").boundingBox();
  assert.ok(header && target);
  assert.ok(
    target.y >= header.y + header.height - 1,
    "Hash target must remain below the current measured header bottom",
  );
  await assertNoNextIssues(page, browserErrors);
  await context.close();
}

async function verifyFilterStaging() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const { page, browserErrors } = await createVerifiedPage(context);
  await visit(page, "/");
  const seasonHref = await page.getByRole("link", { name: /Browse current season/i }).getAttribute("href");
  assert.ok(seasonHref);
  await visit(page, seasonHref);
  await page.getByRole("button", { name: "Tenure track" }).click();
  const tenureTrackPanel = page.locator("#job-filter-tenureTrack-panel");
  await tenureTrackPanel.waitFor({ state: "visible" });
  const tenureTrackPanelBounds = await tenureTrackPanel.evaluate((element) => {
    const rectangle = element.getBoundingClientRect();
    return {
      left: rectangle.left,
      right: rectangle.right,
      viewportWidth: window.innerWidth,
    };
  });
  assert.ok(
    tenureTrackPanelBounds.left >= 0 &&
      tenureTrackPanelBounds.right <= tenureTrackPanelBounds.viewportWidth,
    `Mobile tenure-track menu must remain inside the viewport; received ${tenureTrackPanelBounds.left}..${tenureTrackPanelBounds.right} within ${tenureTrackPanelBounds.viewportWidth}`,
  );
  await page.getByRole("button", { name: "Type" }).click();
  const checkbox = page.getByRole("checkbox", { name: "Assistant Professor" });
  await checkbox.focus();
  const urlBefore = page.url();
  await checkbox.click();
  assert.equal(page.url(), urlBefore);
  assert.equal(await checkbox.evaluate((element) => document.activeElement === element), true);
  await captureScreenshot(page, "mobile-filters.png", browserErrors);
  await page.getByRole("searchbox", { name: "Search jobs" }).fill("zzzz-unmatched");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("q") === "zzzz-unmatched"),
    page.getByRole("button", { name: "Show results" }).click(),
  ]);
  assert.equal(new URL(page.url()).searchParams.has("page"), false);
  const status = page.getByRole("status");
  await status.waitFor({ state: "visible" });
  assert.equal((await status.textContent())?.trim(), "No openings match your filters.");
  const clearFilters = page.getByRole("link", { name: "Clear all" });
  assert.equal(await clearFilters.getAttribute("href"), seasonHref);
  await captureScreenshot(page, "mobile-empty-results.png", browserErrors);
  await context.close();
}

async function verifyNoJavaScriptFilters() {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 900 },
  });
  const { page, browserErrors } = await createVerifiedPage(context);
  await page.goto(new URL("/", appUrl).toString(), { waitUntil: "networkidle" });
  const currentSeasonLink = page
    .getByRole("navigation", { name: "Desktop" })
    .locator('a[href^="/seasons/"]')
    .first();
  const seasonHref = await currentSeasonLink.getAttribute("href");
  assert.ok(seasonHref);
  await Promise.all([
    page.waitForURL((url) => url.pathname === seasonHref),
    currentSeasonLink.click(),
  ]);
  await page.waitForLoadState("networkidle");
  const search = page.getByRole("searchbox", { name: "Search jobs" });
  assert.equal(
    await search.isVisible(),
    true,
    "The server-rendered GET filter form must be visible without JavaScript",
  );
  assert.equal(
    await page.getByRole("checkbox", { name: "Assistant Professor" }).isVisible(),
    true,
    "Checkbox filters must remain visible without JavaScript",
  );
  await search.fill("Minnesota");
  await Promise.all([
    page.waitForURL((url) => url.searchParams.get("q") === "Minnesota"),
    page.getByRole("button", { name: "Show results" }).click(),
  ]);
  const filteredUrl = new URL(page.url());
  assert.equal(filteredUrl.searchParams.get("q"), "Minnesota");
  assert.equal(filteredUrl.searchParams.has("page"), false);
  const expectedStatus = "Showing 1–1 of 1 openings matching your filters.";
  const status = page.getByRole("status").filter({ hasText: expectedStatus });
  await status.waitFor({ state: "visible" });
  assert.equal((await status.textContent())?.trim(), expectedStatus);
  await assertNoNextIssues(page, browserErrors);
  await context.close();
}

async function createVerifiedPage(context) {
  const page = await context.newPage();
  const browserErrors = [];
  page.on("pageerror", (error) => {
    browserErrors.push({
      source: "pageerror",
      message: error.message,
      stack: error.stack ?? "",
      locationUrl: "",
    });
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      browserErrors.push({
        source: "console",
        message: message.text(),
        stack: "",
        locationUrl: message.location().url,
      });
    }
  });
  return { page, browserErrors };
}

async function captureScreenshot(page, fileName, browserErrors) {
  await assertNoNextIssues(page, browserErrors);
  const screenshot = await page.screenshot({
    path: path.join(outputDir, fileName),
    animations: "disabled",
    caret: "initial",
  });
  await assertNoNextIssues(page, browserErrors);
  return screenshot;
}

function readPngDimensions(screenshot) {
  return {
    width: screenshot.readUInt32BE(16),
    height: screenshot.readUInt32BE(20),
  };
}

async function assertNoNextIssues(page, browserErrors) {
  const unexpectedBrowserErrors = browserErrors.filter((error) => !isAllowedBrowserError(error));
  assert.deepEqual(
    unexpectedBrowserErrors,
    [],
    `Unexpected browser errors must be absent:\n${unexpectedBrowserErrors.map(formatBrowserError).join("\n")}`,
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

function isAllowedBrowserError(error) {
  return allowedBrowserErrors.some((allowedError) => {
    if (error.source !== allowedError.source || error.message !== allowedError.message) {
      return false;
    }
    try {
      const location = new URL(error.locationUrl);
      return (
        location.origin === appUrl.origin &&
        location.pathname === allowedError.locationPathname &&
        location.search === "" &&
        location.hash === ""
      );
    } catch {
      return false;
    }
  });
}

function formatBrowserError(error) {
  return [error.source, error.locationUrl, error.message, error.stack].filter(Boolean).join(" | ");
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
