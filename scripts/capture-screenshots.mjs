import { mkdir } from "node:fs/promises";
import path from "node:path";

import { chromium } from "playwright-core";
import postgres from "postgres";

import { assertSafeScreenshotConfig } from "./lib/database-safety.mjs";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const databaseUrl = process.env.DATABASE_URL || "";
const screenshotDir = path.resolve(
  process.env.SCREENSHOT_OUTPUT_DIR || path.join("tmp", "screenshots"),
);
const desktopViewport = { width: 1440, height: 1100 };
const mobileTrackerViewport = { width: 390, height: 844 };
const screenshotOptions = {
  animations: "disabled",
  caret: "hide",
};

assertSafeScreenshotConfig({ appUrl, browserExecutablePath, databaseUrl });
await mkdir(screenshotDir, { recursive: true });

const sql = postgres(databaseUrl, { max: 1, prepare: false });
const [jobRow] = await sql`
  select id, slug, season_id
  from jobs
  where status = 'published'
  order by created_at asc
  limit 1
`;
if (!jobRow) {
  await sql.end();
  throw new Error("Screenshot fixtures are missing; seed the local development database first");
}
const [secondJobRow] = await sql`
  select id, slug, season_id
  from jobs
  where status = 'published'
    and season_id = ${jobRow.season_id}
    and id <> ${jobRow.id}
  order by created_at asc
  limit 1
`;
if (!secondJobRow) {
  await sql.end();
  throw new Error("Screenshot fixtures need two published jobs in the populated season");
}

const browser = await chromium.launch({
  executablePath: browserExecutablePath,
  headless: true,
});

try {
  const publicContext = await browser.newContext({ viewport: desktopViewport });
  const publicPage = await publicContext.newPage();

  await capture(publicPage, `${appUrl}/`, "01-home");
  await capture(publicPage, `${appUrl}/jobs`, "02-jobs");
  await capture(publicPage, `${appUrl}/jobs/${jobRow.slug}`, "03-job-detail");
  await capture(publicPage, `${appUrl}/sign-in`, "04-sign-in");
  await capture(publicPage, `${appUrl}/sign-up`, "05-sign-up");

  const memberContext = await browser.newContext({ viewport: desktopViewport });
  const memberPage = await memberContext.newPage();
  await addVirtualPasskeyAuthenticator(memberContext, memberPage);
  await register(memberPage, "Screenshot Member");
  const [member] = await sql`
    select id
    from users
    where name = 'Screenshot Member'
    order by created_at desc
    limit 1
  `;
  if (!member) {
    throw new Error("Screenshot member registration did not create a user");
  }
  const [application] = await sql`
    insert into applications (
      user_id,
      job_id,
      season_id,
      status,
      priority,
      deadline,
      notes
    )
    values (
      ${member.id},
      ${jobRow.id},
      ${jobRow.season_id},
      'interview',
      'high',
      '2026-10-01',
      'Campus visit prep in progress.'
    )
    returning id
  `;
  await sql`
    insert into application_events (application_id, user_id, event_type, body)
    values (${application.id}, ${member.id}, 'created', 'Screenshot fixture application')
  `;
  const [secondApplication] = await sql`
    insert into applications (
      user_id,
      job_id,
      season_id,
      status,
      priority,
      deadline,
      notes
    )
    values (
      ${member.id},
      ${secondJobRow.id},
      ${secondJobRow.season_id},
      'applied',
      'medium',
      '2026-11-01',
      'Materials submitted; references confirmed.'
    )
    returning id
  `;
  await sql`
    insert into application_events (application_id, user_id, event_type, body)
    values (${secondApplication.id}, ${member.id}, 'created', 'Second screenshot fixture application')
  `;
  const [populatedSeason] = await sql`
    select slug
    from seasons
    where id = ${jobRow.season_id}
  `;
  if (!populatedSeason) {
    throw new Error("Screenshot fixture job is missing its season");
  }
  const [emptySeason] = await sql`
    select seasons.slug
    from seasons
    where not exists (
      select 1
      from applications
      where applications.user_id = ${member.id}
        and applications.season_id = seasons.id
    )
    order by seasons.starts_on desc, seasons.slug desc
    limit 1
  `;
  if (!emptySeason) {
    throw new Error("Screenshot fixtures need an empty season for mobile tracker verification");
  }

  await capture(memberPage, `${appUrl}/dashboard`, "06-dashboard");
  await capture(memberPage, `${appUrl}/dashboard/tracker`, "07-dashboard-tracker");
  await capture(
    memberPage,
    `${appUrl}/dashboard/tracker/${application.id}`,
    "08-dashboard-application-detail",
  );
  await capture(memberPage, `${appUrl}/dashboard/jobs/new`, "09-dashboard-job-submit");
  await capture(memberPage, `${appUrl}/dashboard/submissions`, "10-dashboard-submissions");

  const moderatorContext = await browser.newContext({ viewport: desktopViewport });
  const moderatorPage = await moderatorContext.newPage();
  await addVirtualPasskeyAuthenticator(moderatorContext, moderatorPage);
  await register(moderatorPage, "Screenshot Moderator");
  const [moderator] = await sql`
    update users
    set role = 'moderator', updated_at = now()
    where id = (
      select id
      from users
      where name = 'Screenshot Moderator'
      order by created_at desc
      limit 1
    )
    returning id
  `;
  if (!moderator) {
    throw new Error("Screenshot moderator registration did not create a user");
  }
  await capture(moderatorPage, `${appUrl}/moderation/jobs`, "11-moderation-jobs");

  const mobileContext = await browser.newContext({ viewport: { width: 430, height: 932 } });
  const mobilePage = await mobileContext.newPage();
  await capture(mobilePage, `${appUrl}/`, "12-home-mobile");

  const memberMobileContext = await browser.newContext({
    viewport: mobileTrackerViewport,
    storageState: await memberContext.storageState(),
    reducedMotion: "reduce",
    colorScheme: "dark",
  });
  const memberMobilePage = await memberMobileContext.newPage();
  await capture(
    memberMobilePage,
    `${appUrl}/dashboard/tracker?season=${encodeURIComponent(populatedSeason.slug)}`,
    "13-dashboard-tracker-list-mobile",
    {
      fullPage: false,
      beforeScreenshot: selectTrackerListMode,
    },
  );
  await capture(
    memberMobilePage,
    `${appUrl}/dashboard/tracker?season=${encodeURIComponent(emptySeason.slug)}`,
    "14-dashboard-tracker-empty-mobile",
    { fullPage: false },
  );
  await capture(
    memberMobilePage,
    `${appUrl}/dashboard/tracker?season=${encodeURIComponent(populatedSeason.slug)}`,
    "15-dashboard-menu-open-mobile",
    {
      fullPage: false,
      beforeScreenshot: openMobileMenu,
    },
  );
} finally {
  await browser.close();
  await sql.end();
}

console.log(`Saved screenshots in ${screenshotDir}`);

async function addVirtualPasskeyAuthenticator(context, page) {
  const client = await context.newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
}

async function register(page, name) {
  await page.goto(`${appUrl}/sign-up`, { waitUntil: "networkidle" });
  await page.getByLabel("Display name").fill(name);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Create passkey" }).click(),
  ]);
}

async function capture(
  page,
  url,
  fileName,
  { fullPage = true, beforeScreenshot } = {},
) {
  await page.goto(url, { waitUntil: "networkidle" });
  await beforeScreenshot?.(page);
  await page.screenshot({
    ...screenshotOptions,
    path: path.join(screenshotDir, `${fileName}.png`),
    fullPage,
  });
}

async function selectTrackerListMode(page) {
  const listModeButton = page.getByRole("button", { name: /^(List|Table)$/ });
  await listModeButton.click();
}

async function openMobileMenu(page) {
  await selectTrackerListMode(page);
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("dialog", { name: "Site menu" }).waitFor();
}
