import { writeFile } from "node:fs/promises";

import {
  assertDisposableBuildDatabase,
  readDeploymentConfigs,
  routerConfigFile,
  runDeploymentCommand,
  runtimeConfigFile,
  validateDeploymentConfigs,
} from "./lib/cloudflare-deployment.mjs";

try {
  if (process.argv[2] === "prepare") {
    let runtime;
    let router;
    try {
      runtime = JSON.parse(process.env.CLOUDFLARE_RUNTIME_CONFIG_JSON ?? "");
      router = JSON.parse(process.env.CLOUDFLARE_ROUTER_CONFIG_JSON ?? "");
    } catch { throw new Error("Both Cloudflare configuration secrets must contain valid JSON"); }
    validateDeploymentConfigs(runtime, router);
    await writeFile(runtimeConfigFile, `${JSON.stringify(runtime, null, 2)}\n`, { mode: 0o600 });
    await writeFile(routerConfigFile, `${JSON.stringify(router, null, 2)}\n`, { mode: 0o600 });
    console.log("Private deployment configurations prepared.");
  } else if (process.argv[2] === "build") {
    assertDisposableBuildDatabase(process.env.DATABASE_URL);
    const { runtime, router, buildVariables } = await readDeploymentConfigs();
    const env = {
      ...process.env,
      ...buildVariables,
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: process.env.DATABASE_URL,
    };
    const options = { env, configs: [runtime, router] };
    runDeploymentCommand("Migrating the disposable build database", process.execPath, ["scripts/migrate.mjs"], options);
    runDeploymentCommand("Building the production Workers artifact", "npm", ["run", "build:worker", "--", "--config", runtimeConfigFile], options);
  } else {
    throw new Error("Use cloudflare-ci.mjs prepare or build");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
