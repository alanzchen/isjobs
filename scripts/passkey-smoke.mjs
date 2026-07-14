import { randomUUID } from "node:crypto";

import { chromium } from "playwright-core";
import postgres from "postgres";

import { assertSafePasskeySmokeConfig } from "./lib/database-safety.mjs";

const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
const browserExecutablePath = process.env.BROWSER_EXECUTABLE_PATH || "";
const databaseUrl = process.env.DATABASE_URL || "";
assertSafePasskeySmokeConfig({ appUrl, browserExecutablePath, databaseUrl });

const displayName = `Passkey Smoke ${randomUUID()}`;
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
  await page.getByLabel("Name").fill(displayName);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Create passkey" }).click(),
  ]);

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign out" }).click(),
  ]);
  await page.goto(`${appUrl}/sign-in`, { waitUntil: "networkidle" });
  if ((await page.getByLabel(/email|password/i).count()) !== 0) {
    throw new Error("Passkey sign-in unexpectedly rendered an email or password field");
  }
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/dashboard", { waitUntil: "networkidle" }),
    page.getByRole("button", { name: "Sign in with a passkey" }).click(),
  ]);

  console.log("Passkey browser smoke passed");
} finally {
  await browser.close();
  await sql`delete from users where name = ${displayName}`;
  await sql.end();
}
