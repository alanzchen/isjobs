"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function JobUrlFields({
  applicationUrlError,
  defaultApplicationUrl,
  defaultApplicationUrlSameAsOriginal,
  defaultOriginalUrl,
  idPrefix = "",
  originalUrlError,
}: {
  applicationUrlError?: string;
  defaultApplicationUrl: string;
  defaultApplicationUrlSameAsOriginal: boolean;
  defaultOriginalUrl: string;
  idPrefix?: string;
  originalUrlError?: string;
}) {
  const [originalUrl, setOriginalUrl] = useState(defaultOriginalUrl);
  const [applicationUrl, setApplicationUrl] = useState(defaultApplicationUrl);
  const [sameAsOriginal, setSameAsOriginal] = useState(
    defaultApplicationUrlSameAsOriginal,
  );
  const id = (name: string) => (idPrefix ? `${idPrefix}-${name}` : name);
  const originalUrlId = id("url");
  const originalUrlErrorId = `${originalUrlId}-error`;
  const applicationUrlId = id("application-url");
  const applicationUrlErrorId = `${applicationUrlId}-error`;
  const applicationUrlGuidanceId = `${applicationUrlId}-guidance`;
  const sameAsOriginalId = id("application-url-same-as-original");
  const visibleApplicationUrl = sameAsOriginal ? originalUrl : applicationUrl;
  const showApplicationUrlError = !sameAsOriginal && Boolean(applicationUrlError);

  return (
    <fieldset className="grid gap-4">
      <legend className="sr-only">Job URLs</legend>

      <div className="grid gap-2">
        <Label htmlFor={originalUrlId}>
          Original post URL <span aria-hidden="true" className="text-destructive">*</span>
        </Label>
        <Input
          id={originalUrlId}
          name="url"
          type="url"
          inputMode="url"
          placeholder="https://..."
          value={originalUrl}
          onChange={(event) => setOriginalUrl(event.target.value)}
          pattern="https?://.*"
          title="Enter an HTTP or HTTPS URL"
          maxLength={2048}
          required
          aria-invalid={Boolean(originalUrlError)}
          aria-describedby={originalUrlError ? originalUrlErrorId : undefined}
        />
        <FieldError id={originalUrlErrorId} message={originalUrlError} />
      </div>

      <label
        htmlFor={sameAsOriginalId}
        className="flex cursor-pointer items-start gap-2 rounded-md border bg-muted/15 px-3 py-2.5 text-sm"
      >
        <input
          id={sameAsOriginalId}
          type="checkbox"
          name="applicationUrlSameAsOriginal"
          value="true"
          checked={sameAsOriginal}
          onChange={(event) => setSameAsOriginal(event.target.checked)}
          aria-controls={applicationUrlId}
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <span>Application URL is the same as the original post URL</span>
      </label>

      <div className="grid gap-2">
        <Label htmlFor={applicationUrlId}>Application URL (optional)</Label>
        <Input
          id={applicationUrlId}
          name="applicationUrl"
          type="url"
          inputMode="url"
          placeholder="https://..."
          value={visibleApplicationUrl}
          onChange={(event) => setApplicationUrl(event.target.value)}
          pattern="https?://.*"
          title="Enter an HTTP or HTTPS URL"
          maxLength={2048}
          disabled={sameAsOriginal}
          aria-invalid={showApplicationUrlError}
          aria-describedby={`${applicationUrlGuidanceId}${
            showApplicationUrlError ? ` ${applicationUrlErrorId}` : ""
          }`}
        />
        <p
          id={applicationUrlGuidanceId}
          aria-live="polite"
          className="text-xs leading-5 text-muted-foreground"
        >
          {sameAsOriginal
            ? "The original post URL will be used for applications."
            : "Link directly to the employer's application form, if available."}
        </p>
        {showApplicationUrlError ? (
          <FieldError id={applicationUrlErrorId} message={applicationUrlError} />
        ) : null}
      </div>
    </fieldset>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}
