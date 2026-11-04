// Preserve the generated exports without initializing Next.js in the router.
// @ts-expect-error OpenNext generates this JavaScript module during build:worker.
export { DOQueueHandler } from "../.open-next/.build/durable-objects/queue.js";
// @ts-expect-error OpenNext generates this JavaScript module during build:worker.
export { DOShardedTagCache } from "../.open-next/.build/durable-objects/sharded-tag-cache.js";
// @ts-expect-error OpenNext generates this JavaScript module during build:worker.
export { BucketCachePurge } from "../.open-next/.build/durable-objects/bucket-cache-purge.js";

import {
  ApplicationRuntime,
  routeToApplication,
  type ApplicationHandler,
  type RequestLifetime,
  type RuntimeEnvironment,
} from "./runtime";

const application: ApplicationHandler = {
  async fetch(request, env, context) {
    // Load the framework only inside the Durable Object's CPU budget.
    // @ts-expect-error OpenNext generates this JavaScript module during build:worker.
    const { default: handler } = await import("../.open-next/worker.js");
    return handler.fetch(request, env, context);
  },
};

export class AppRuntime extends ApplicationRuntime {
  constructor(state: RequestLifetime, env: RuntimeEnvironment) {
    super(state, env, application);
  }
}

const worker = { fetch: routeToApplication };
export default worker;
