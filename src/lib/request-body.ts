export class RequestBodyTooLargeError extends Error {
  constructor() {
    super("The request body is too large.");
    this.name = "RequestBodyTooLargeError";
  }
}

/** Read at most the byte budget, including when Content-Length is absent or wrong. */
export async function readRequestBody(request: Request, maximumBytes: number): Promise<string> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maximumBytes) {
    const error = new RequestBodyTooLargeError();
    if (request.body) cancelBody(request.body, error);
    throw error;
  }
  if (!request.body) return "";

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let bytesRead = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytesRead += value.byteLength;
      if (bytesRead > maximumBytes) {
        const error = new RequestBodyTooLargeError();
        cancelBody(reader, error);
        throw error;
      }
      const part = decoder.decode(value, { stream: true });
      if (part) parts.push(part);
    }
    parts.push(decoder.decode());
    return parts.join("");
  } finally {
    reader.releaseLock();
  }
}

function cancelBody(body: { cancel(reason?: unknown): Promise<unknown> }, reason: Error): void {
  // A failed or stalled upstream cancellation must not delay the 413 response.
  try {
    void body.cancel(reason).catch(() => undefined);
  } catch {
    // Preserve the size-limit failure even if the source cannot be cancelled.
  }
}
