import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright-core";
import postgres from "postgres";

import { assertSafeScreenshotConfig } from "./lib/database-safety.mjs";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const memberEmail = process.env.SCREENSHOT_MEMBER_EMAIL || "";
const moderatorEmail = process.env.SCREENSHOT_MODERATOR_EMAIL || "";
const password = process.env.SCREENSHOT_PASSWORD || "";
const screenshotDir = path.resolve(process.env.SCREENSHOT_OUTPUT_DIR || path.join("tmp", "screenshots"));

assertSafeScreenshotConfig({
  appUrl,
  browserExecutablePath,
  memberEmail,
  moderatorEmail,
  password,
});
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required for authenticated screenshot capture");
}

await mkdir(screenshotDir, { recursive: true });

const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
const [jobRow] = await sql`select slug from jobs where status = 'published' order by created_at asc limit 1`;
const [applicationRow] = await sql`
  select applications.id
  from applications
  join users on users.id = applications.user_id
  where users.email = ${memberEmail}
  order by applications.created_at asc
  limit 1
`;
await sql.end();

if (!jobRow || !applicationRow) {
  throw new Error("Screenshot fixtures are missing; seed the local development database first");
}

const browser = await chromium.launch({
  executablePath: browserExecutablePath,
  headless: true,
});

try {
  const publicContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const publicPage = await publicContext.newPage();

  await capture(publicPage, `${appUrl}/`, "01-home");
  await capture(publicPage, `${appUrl}/jobs`, "02-jobs");
  await capture(publicPage, `${appUrl}/jobs/${jobRow.slug}`, "03-job-detail");
  await capture(publicPage, `${appUrl}/sign-in`, "04-sign-in");
  await capture(publicPage, `${appUrl}/sign-up`, "05-sign-up");

  const memberContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const memberPage = await memberContext.newPage();
  await signIn(memberPage, memberEmail, password);
  await capture(memberPage, `${appUrl}/dashboard`, "06-dashboard");
  await capture(memberPage, `${appUrl}/dashboard/tracker`, "07-dashboard-tracker");
  await capture(memberPage, `${appUrl}/dashboard/tracker/${applicationRow.id}`, "08-dashboard-application-detail");
  await capture(memberPage, `${appUrl}/dashboard/jobs/new`, "09-dashboard-job-submit");
  await capture(memberPage, `${appUrl}/dashboard/submissions`, "10-dashboard-submissions");

  const moderatorContext = await browser.newContext({ viewport: { width: 1440, height: 1100 } });
  const moderatorPage = await moderatorContext.newPage();
  await signIn(moderatorPage, moderatorEmail, password);
  await capture(moderatorPage, `${appUrl}/moderation/jobs`, "11-moderation-jobs");

  const mobileContext = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const mobilePage = await mobileContext.newPage();
  await capture(mobilePage, `${appUrl}/`, "12-home-mobile");
} finally {
  await browser.close();
}

console.log(`Saved screenshots in ${screenshotDir}`);

async function signIn(page, email, signInPassword) {
  await page.goto(`${appUrl}/sign-in`, { waitUntil: "networkidle" });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(signInPassword);
  await Promise.all([
    page.waitForURL(`${appUrl}/dashboard`, { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign in" }).click(),
  ]);
}

async function capture(page, url, fileName) {
  await page.goto(url, { waitUntil: "networkidle" });
  await page.screenshot({
    path: path.join(screenshotDir, `${fileName}.png`),
    fullPage: true,
  });
}
