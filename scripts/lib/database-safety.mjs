const loopbackHosts = new Set(["127.0.0.1", "::1", "localhost"]);

export function assertSafeDatabaseSeed({ confirmation, databaseUrl }) {
  if (confirmation !== "ISJOBS_LOCAL_ONLY") {
    throw new Error("Set ALLOW_DESTRUCTIVE_SEED=ISJOBS_LOCAL_ONLY to confirm local destructive seeding");
  }
  return assertDisposableDatabase(databaseUrl, "Destructive seeding");
}

function assertDisposableDatabase(databaseUrl, operation) {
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
    throw new Error(`${operation} is restricted to loopback database hosts`);
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!databaseName.endsWith("_dev") && !databaseName.endsWith("_test")) {
    throw new Error(`${operation} requires a database name ending in _dev or _test`);
  }

  return { databaseName, hostname: url.hostname };
}

export function assertSafeScreenshotConfig({
  appUrl,
  browserExecutablePath,
  databaseUrl,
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
  if (!browserExecutablePath?.trim()) {
    throw new Error("A browser executable path is required");
  }
  assertDisposableDatabase(databaseUrl, "Screenshot capture");
  return { hostname: url.hostname };
}

export function assertSafePasskeySmokeConfig({
  appUrl,
  browserExecutablePath,
  databaseUrl,
}) {
  let url;
  try {
    url = new URL(appUrl);
  } catch {
    throw new Error("NEXT_PUBLIC_APP_URL must be a valid URL");
  }
  if (!loopbackHosts.has(url.hostname)) {
    throw new Error("Passkey smoke test is restricted to loopback application URLs");
  }
  if (!browserExecutablePath?.trim()) {
    throw new Error("A browser executable path is required");
  }
  assertDisposableDatabase(databaseUrl, "Passkey smoke test");
  return { hostname: url.hostname };
}
