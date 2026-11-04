type Fetcher = {
  fetch(request: Request): Promise<Response>;
};

export type RuntimeEnvironment = {
  ISJOBS_RUNTIME: { getByName(name: string): Fetcher };
  ASSETS?: Fetcher;
};

export type RequestLifetime = {
  waitUntil(task: Promise<unknown>): void;
};

export type ApplicationRequestContext = RequestLifetime & {
  onRequestCleanup(task: () => Promise<void>): void;
};

export type ApplicationHandler = {
  fetch(request: Request, env: RuntimeEnvironment, ctx: ApplicationRequestContext): Promise<Response>;
};

/** Keep the edge entrypoint inside the Workers Free CPU budget. */
export function routeToApplication(request: Request, env: RuntimeEnvironment): Promise<Response> {
  return env.ISJOBS_RUNTIME.getByName("application").fetch(request);
}

/** Run the existing app under the Durable Object CPU budget. */
export class ApplicationRuntime {
  constructor(
    private readonly state: RequestLifetime,
    private readonly env: RuntimeEnvironment,
    private readonly application: ApplicationHandler,
  ) {}

  async fetch(request: Request): Promise<Response> {
    // DurableObjectState lives across requests. The database client keys its
    // socket reuse by execution context, so each invocation needs a fresh one.
    const pending = new Set<Promise<unknown>>();
    const cleanup: Array<() => Promise<void>> = [];
    let cleaningUp = false;
    const context: ApplicationRequestContext = {
      waitUntil: (task) => {
        pending.add(task);
        void task.then(() => pending.delete(task), () => pending.delete(task));
        this.state.waitUntil(task);
      },
      onRequestCleanup: (task) => {
        if (cleaningUp) throw new Error("Request cleanup has already started");
        cleanup.push(task);
      },
    };
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      // Register with the Durable Object state, not context.waitUntil: cleanup
      // must not wait for itself. Tasks may enqueue more tasks while settling.
      this.state.waitUntil((async () => {
        while (pending.size) await Promise.allSettled([...pending]);
        cleaningUp = true;
        const results = await Promise.allSettled(cleanup.map((task) => Promise.resolve().then(task)));
        const failure = results.find((result) => result.status === "rejected");
        if (failure?.status === "rejected") throw failure.reason;
      })());
    };

    try {
      const response = await this.fetchResponse(request, context);
      if (!response.body) {
        finish();
        return response;
      }
      // A Next response can keep rendering after fetch resolves. Keep sockets
      // until its stream settles, and propagate client cancellation upstream.
      const reader = response.body.getReader();
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const chunk = await reader.read();
            if (chunk.done) {
              controller.close();
              finish();
            } else {
              controller.enqueue(chunk.value);
            }
          } catch (error) {
            controller.error(error);
            finish();
          }
        },
        async cancel(reason) {
          try {
            await reader.cancel(reason);
          } finally {
            finish();
          }
        },
      });
      return new Response(body, response);
    } catch (error) {
      finish();
      throw error;
    }
  }

  private async fetchResponse(request: Request, context: ApplicationRequestContext): Promise<Response> {
    // The runtime deploys before the router. During that gap, fresh HTML can
    // reference a hashed asset absent from the router's older asset manifest.
    // Its miss reaches this object, whose ASSETS binding matches the new app.
    if (
      this.env.ASSETS
      && (request.method === "GET" || request.method === "HEAD")
      && new URL(request.url).pathname.startsWith("/_next/static/")
    ) {
      const asset = await this.env.ASSETS.fetch(request);
      if (asset.status !== 404) return asset;
      await asset.body?.cancel();
    }
    return this.application.fetch(request, this.env, context);
  }
}
