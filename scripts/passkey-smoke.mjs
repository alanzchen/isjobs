import { randomUUID } from "node:crypto";

import { chromium } from "playwright-core";
import postgres from "postgres";

import { assertSafePasskeySmokeConfig } from "./lib/database-safety.mjs";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const databaseUrl = process.env.DATABASE_URL || "";
assertSafePasskeySmokeConfig({ appUrl, browserExecutablePath, databaseUrl });

const displayName = `Passkey Smoke ${randomUUID()}`;
const passwordDisplayName = `Password Smoke ${randomUUID()}`;
const username = `smoke-${randomUUID().replaceAll("-", "").slice(0, 20)}`;
const password = `Smoke passphrase ${randomUUID()}`;
const sql = postgres(databaseUrl, { max: 1, prepare: false });
const browser = await chromium.launch({ executablePath: browserExecutablePath, headless: true });

try {
  const context = await browser.newContext();
  const page = await context.newPage();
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

  await page.goto(`${appUrl}/sign-up`, { waitUntil: "networkidle" });
  await page.getByLabel("Display name").fill(displayName);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Create passkey" }).click(),
  ]);

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign out" }).click(),
  ]);
  await page.goto(`${appUrl}/sign-in`, { waitUntil: "networkidle" });
  if ((await page.getByLabel("Password").count()) !== 0) {
    throw new Error("Passkey sign-in did not remain the default authentication method");
  }
  if ((await page.getByRole("button", { name: "Use username and password" }).count()) !== 1) {
    throw new Error("Username and password sign-in option is unavailable");
  }
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign in with a passkey" }).click(),
  ]);

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign out" }).click(),
  ]);
  await page.goto(`${appUrl}/sign-up?returnTo=%2Fjobs%3FauthSmoke%3D1`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("button", { name: "Use username and password" }).click();
  await page.getByLabel("Display name").fill(passwordDisplayName);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await Promise.all([
    page.waitForURL(
      (url) => url.pathname === "/jobs" && url.searchParams.get("authSmoke") === "1",
      { waitUntil: "networkidle" },
    ),
    page.getByRole("button", { name: "Create account with password" }).click(),
  ]);

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign out" }).click(),
  ]);
  await page.goto(`${appUrl}/sign-in?returnTo=%2Fdashboard%2Ftracker`, {
    waitUntil: "networkidle",
  });
  await page.getByRole("button", { name: "Use username and password" }).click();
  await page.getByLabel("Username").fill(username.toUpperCase());
  await page.getByLabel("Password").fill(password);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard/tracker", {
      waitUntil: "networkidle",
    }),
    page.getByRole("button", { name: "Sign in with password" }).click(),
  ]);

  console.log("Passkey and password browser smoke passed");
} finally {
  await browser.close();
  await sql`delete from users where name in (${displayName}, ${passwordDisplayName})`;
  await sql.end();
}
