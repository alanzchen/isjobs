export type WebMcpToolAnnotations = {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
};

export type WebMcpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: WebMcpToolAnnotations;
  execute: (input: unknown) => unknown | Promise<unknown>;
};

export type WebMcpRegisterToolOptions = {
  signal?: AbortSignal;
};

export type WebMcpModelContext = {
  registerTool: (
    tool: WebMcpTool,
    options?: WebMcpRegisterToolOptions,
  ) => void | Promise<void>;
};

type WebMcpDocument = Document & {
  readonly modelContext?: WebMcpModelContext;
};

type RegistrationErrorHandler = (
  phase: "register",
  toolName: string,
  error: unknown,
) => void;

type RegisteredToolSlot = {
  controller?: AbortController;
  metadataSignature: string;
  owners: Map<symbol, WebMcpTool>;
  proxy: WebMcpTool;
  registered: boolean;
};

const operationQueues = new WeakMap<WebMcpModelContext, Promise<void>>();
const registeredToolSlots = new WeakMap<
  WebMcpModelContext,
  Map<string, RegisteredToolSlot>
>();

export const webMcpReadOnlyAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const satisfies WebMcpToolAnnotations;

export const webMcpNavigationAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const satisfies WebMcpToolAnnotations;

export const webMcpIdempotentWriteAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const satisfies WebMcpToolAnnotations;

export const webMcpWriteAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const satisfies WebMcpToolAnnotations;

export function getWebMcpModelContext(): WebMcpModelContext | undefined {
  if (typeof document === "undefined") {
    return undefined;
  }

  const context = (document as WebMcpDocument).modelContext;
  return typeof context?.registerTool === "function" ? context : undefined;
}

/**
 * Register one page's site tools and return a cleanup callback.
 *
 * Registration uses the WebMCP abort-signal lifecycle. A stable proxy per tool
 * name also keeps client-side navigation safe in implementations that ignore
 * the signal: the proxy always delegates to the newest mounted page handler
 * and fails closed whenever no matching page is mounted.
 */
export function registerWebMcpTools(
  context: WebMcpModelContext,
  tools: readonly WebMcpTool[],
  onError: RegistrationErrorHandler = reportRegistrationError,
): () => void {
  const owner = Symbol("WebMCP page tool owner");
  const ownedSlots: RegisteredToolSlot[] = [];
  const names = new Set<string>();

  for (const tool of tools) {
    if (names.has(tool.name)) {
      onError("register", tool.name, new Error("Tool names must be unique on a page."));
      continue;
    }
    names.add(tool.name);

    const slot = getRegisteredToolSlot(context, tool);
    const metadataSignature = getToolMetadataSignature(tool);
    if (slot.metadataSignature !== metadataSignature) {
      onError(
        "register",
        tool.name,
        new Error("A page tried to change metadata for an existing site tool."),
      );
      continue;
    }

    slot.owners.set(owner, tool);
    ownedSlots.push(slot);
    enqueueContextOperation(context, () => ensureToolRegistered(context, slot, onError));
  }

  return () => {
    for (const slot of ownedSlots) {
      slot.owners.delete(owner);
      if (slot.owners.size === 0) {
        slot.registered = false;
        slot.controller?.abort();
        slot.controller = undefined;
      }
    }
  };
}

export function requireWebMcpObject(
  input: unknown,
  allowedKeys: readonly string[],
  { allowEmpty = true }: { allowEmpty?: boolean } = {},
): Record<string, unknown> {
  if (input === undefined && allowEmpty) {
    return {};
  }
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("Tool input must be an object.");
  }

  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (!allowEmpty && keys.length === 0) {
    throw new Error("Provide at least one field to update.");
  }

  const allowed = new Set(allowedKeys);
  const unsupported = keys.find((key) => !allowed.has(key));
  if (unsupported) {
    throw new Error(`Unsupported input field: ${unsupported}.`);
  }
  return record;
}

function enqueueContextOperation(
  context: WebMcpModelContext,
  operation: () => void | Promise<void>,
): void {
  const previous = operationQueues.get(context) ?? Promise.resolve();
  const current = previous
    .catch(() => undefined)
    .then(operation)
    .catch(() => undefined);
  operationQueues.set(context, current);
  void current.finally(() => {
    if (operationQueues.get(context) === current) {
      operationQueues.delete(context);
    }
  });
}

function getRegisteredToolSlot(
  context: WebMcpModelContext,
  tool: WebMcpTool,
): RegisteredToolSlot {
  let slots = registeredToolSlots.get(context);
  if (!slots) {
    slots = new Map();
    registeredToolSlots.set(context, slots);
  }

  const existing = slots.get(tool.name);
  if (existing) {
    return existing;
  }

  const slot = {
    metadataSignature: getToolMetadataSignature(tool),
    owners: new Map<symbol, WebMcpTool>(),
    proxy: undefined as unknown as WebMcpTool,
    registered: false,
  } satisfies RegisteredToolSlot;
  slot.proxy = {
    ...tool,
    execute: (input) => {
      const activeTool = getNewestToolOwner(slot);
      if (!activeTool) {
        throw new Error("This site tool is no longer available on the current page.");
      }
      return activeTool.execute(input);
    },
  };
  slots.set(tool.name, slot);
  return slot;
}

async function ensureToolRegistered(
  context: WebMcpModelContext,
  slot: RegisteredToolSlot,
  onError: RegistrationErrorHandler,
): Promise<void> {
  if (slot.registered || slot.owners.size === 0) {
    return;
  }

  const controller = new AbortController();
  slot.controller = controller;
  try {
    await context.registerTool(slot.proxy, { signal: controller.signal });
    if (!controller.signal.aborted && slot.owners.size > 0) {
      slot.registered = true;
    }
  } catch (error) {
    if (controller.signal.aborted) {
      return;
    }
    if (isDuplicateRegistrationError(error) && slot.owners.size > 0) {
      // Some early implementations ignore the signal. Their original proxy is
      // still registered, and now delegates to the newest mounted owner.
      slot.controller = undefined;
      slot.registered = true;
      return;
    }
    onError("register", slot.proxy.name, error);
  }
}

function getNewestToolOwner(slot: RegisteredToolSlot): WebMcpTool | undefined {
  let newest: WebMcpTool | undefined;
  for (const tool of slot.owners.values()) {
    newest = tool;
  }
  return newest;
}

function getToolMetadataSignature(tool: WebMcpTool): string {
  return JSON.stringify({
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: tool.annotations,
  });
}

function isDuplicateRegistrationError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "InvalidStateError";
}

function reportRegistrationError(
  phase: "register",
  toolName: string,
  error: unknown,
): void {
  console.error(`Unable to ${phase} WebMCP tool ${toolName}.`, {
    errorName: error instanceof Error ? error.name : typeof error,
  });
}
