import { access } from "node:fs/promises";
import path from "node:path";

import {
  cacheTagTableSql,
  readDeploymentConfigs,
  removePublicBuildCache,
  routerConfigFile,
  runDeploymentCommand,
  runtimeConfigFile,
  verifyCloudflareDeployment,
} from "./lib/cloudflare-deployment.mjs";

try {
  const { runtime, router, origin } = await readDeploymentConfigs();
  try {
    await access(".dev.vars");
    throw new Error("Remove local .dev.vars from the production deployment workspace first");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await access(".open-next/worker.js");
  await access(".open-next/assets/BUILD_ID");
  const removed = await removePublicBuildCache(".open-next/cache");
  console.log(`Removed ${removed} cached public-data results from the build artifact.`);

  // Match the adapter's cache key format without its temporary remote Worker.
  const { getCacheAssets } = await import("../node_modules/@opennextjs/cloudflare/dist/cli/commands/populate-cache.js");
  const { computeCacheKey } = await import("../node_modules/@opennextjs/cloudflare/dist/api/overrides/internal.js");
  const assets = getCacheAssets({ outputDir: path.resolve(".open-next") });
  const bucket = runtime.r2_buckets.find((binding) => binding.binding === "NEXT_INC_CACHE_R2_BUCKET").bucket_name;
  const env = { ...process.env, OPEN_NEXT_DEPLOY: "true", WRANGLER_SEND_METRICS: "false" };
  delete env.DATABASE_URL;
  const options = { env, configs: [runtime, router] };
  function wrangler(label, args) {
    runDeploymentCommand(label, process.execPath, ["node_modules/wrangler/bin/wrangler.js", ...args], options);
  }

  // This is cache metadata only. Never run application migrations here.
  wrangler("Preparing the D1 cache-tag table", ["d1", "execute", "NEXT_TAG_CACHE_D1", "--remote", "--command", cacheTagTableSql, "--config", runtimeConfigFile]);
  for (const [index, asset] of assets.entries()) {
    const key = computeCacheKey(asset.key, {
      buildId: asset.buildId,
      cacheType: asset.isFetch ? "fetch" : "cache",
      prefix: runtime.vars?.NEXT_INC_CACHE_R2_PREFIX,
    });
    wrangler(`Uploading cache asset ${index + 1} of ${assets.length}`, ["r2", "object", "put", `${bucket}/${key}`, "--file", asset.fullPath, "--remote", "--config", runtimeConfigFile]);
  }
  wrangler("Publishing the application runtime", ["deploy", "--config", runtimeConfigFile]);
  wrangler("Publishing the edge router", ["deploy", "--config", routerConfigFile]);
  await verifyCloudflareDeployment(origin);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
