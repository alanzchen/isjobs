type Fetcher = {
  fetch(request: Request): Promise<Response>;
};

export type RuntimeEnvironment = {
  ISJOBS_RUNTIME: { getByName(name: string): Fetcher };
};

export type RequestLifetime = {
  waitUntil(task: Promise<unknown>): void;
};

export type ApplicationHandler = {
  fetch(request: Request, env: RuntimeEnvironment, ctx: RequestLifetime): Promise<Response>;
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

  fetch(request: Request): Promise<Response> {
    // DurableObjectState lives across requests. The database client keys its
    // socket reuse by execution context, so each invocation needs a fresh one.
    const context: RequestLifetime = {
      waitUntil: (task) => this.state.waitUntil(task),
    };
    return this.application.fetch(request, this.env, context);
  }
}
