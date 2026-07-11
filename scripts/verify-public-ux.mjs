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
  const page = await context.newPage();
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
  await page.screenshot({ path: path.join(outputDir, "mobile-season.png"), animations: "disabled" });
  await context.close();
}

async function verifyDesktopNavigationAndHistory() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await visit(page, "/");
  await page.evaluate(() => window.scrollTo(0, 240));
  const previousScrollY = await page.evaluate(() => window.scrollY);
  const viewAll = page.getByRole("link", { name: "View all" });
  const seasonHref = await viewAll.getAttribute("href");
  assert.ok(seasonHref);
  await Promise.all([page.waitForURL((url) => url.pathname === seasonHref), viewAll.click()]);
  await settle(page);
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.screenshot({ path: path.join(outputDir, "desktop-season.png"), animations: "disabled" });
  await page.goBack({ waitUntil: "networkidle" });
  await settle(page);
  assert.ok(Math.abs((await page.evaluate(() => window.scrollY)) - previousScrollY) <= 1);
  await context.close();
}

async function verifyHashNavigation() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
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
  await context.close();
}

async function verifyFilterStaging() {
  const context = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const page = await context.newPage();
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
  await page.screenshot({ path: path.join(outputDir, "mobile-filters.png"), animations: "disabled" });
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
  await page.screenshot({
    path: path.join(outputDir, "mobile-empty-results.png"),
    animations: "disabled",
  });
  await context.close();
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
