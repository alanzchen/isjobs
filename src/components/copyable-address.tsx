"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

export function CopyableAddress({ value, label }: { value: string; label: string }) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">("idle");

  async function copyAddress() {
    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(value);
      setCopyState("copied");
    } catch {
      setCopyState("error");
    }
  }

  return (
    <div>
      <div className="flex w-full items-center justify-between gap-3 rounded-md border bg-background py-1.5 pl-3 pr-1.5">
        <code className="min-w-0 select-all break-all text-sm text-foreground">{value}</code>
        <button
          type="button"
          onClick={copyAddress}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Copy ${label}: ${value}`}
        >
          {copyState === "copied" ? (
            <Check className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copyState === "copied" ? "Copied" : "Copy"}
        </button>
      </div>
      {copyState === "error" ? (
        <p role="alert" className="mt-2 text-xs leading-5 text-destructive">
          Copy is unavailable. Select the address and copy it manually.
        </p>
      ) : (
        <span className="sr-only" role="status" aria-live="polite">
          {copyState === "copied" ? `${label} copied to clipboard.` : ""}
        </span>
      )}
    </div>
  );
}
