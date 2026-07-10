const loopbackHosts = new Set(["127.0.0.1", "::1", "localhost"]);

export function assertSafeDatabaseSeed({ confirmation, databaseUrl, seedPassword }) {
  if (confirmation !== "ISJOBS_LOCAL_ONLY") {
    throw new Error("Set ALLOW_DESTRUCTIVE_SEED=ISJOBS_LOCAL_ONLY to confirm local destructive seeding");
  }
  if (!seedPassword || Buffer.byteLength(seedPassword, "utf8") < 8) {
    throw new Error("SEED_PASSWORD must contain at least 8 UTF-8 bytes");
  }

  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL must be a valid Postgres URL");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres protocol");
  }
  if (!loopbackHosts.has(url.hostname)) {
    throw new Error("Destructive seeding is restricted to loopback database hosts");
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!databaseName.endsWith("_dev") && !databaseName.endsWith("_test")) {
    throw new Error("Destructive seeding requires a database name ending in _dev or _test");
  }

  return { databaseName, hostname: url.hostname };
}

export function assertSafeScreenshotConfig({
  appUrl,
  browserExecutablePath,
  memberEmail,
  moderatorEmail,
  password,
}) {
  let url;
  try {
    url = new URL(appUrl);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be a valid URL");
  }
  if (!loopbackHosts.has(url.hostname)) {
    throw new Error("Screenshot capture is restricted to loopback application URLs");
  }
  if (
    !browserExecutablePath?.trim() ||
    !memberEmail?.trim() ||
    !moderatorEmail?.trim() ||
    !password
  ) {
    throw new Error("Screenshot credentials and browser path are required");
  }
  return { hostname: url.hostname };
}
