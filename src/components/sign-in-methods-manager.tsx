"use client";

import { startRegistration } from "@simplewebauthn/browser";
import { useActionState, useState, type ComponentProps } from "react";
import { useFormStatus } from "react-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  initialPasswordAuthActionState,
  type PasswordAuthActionState,
} from "@/lib/auth-validation";

type PasswordCredentialAction = (
  state: PasswordAuthActionState,
  formData: FormData,
) => Promise<PasswordAuthActionState>;

export function SignInMethodsManager({
  hasPasskey,
  passwordUsername,
  passwordAction,
}: {
  hasPasskey: boolean;
  passwordUsername: string | null;
  passwordAction: PasswordCredentialAction;
}) {
  const [passwordState, passwordFormAction] = useActionState(
    passwordAction,
    initialPasswordAuthActionState,
  );
  const [passkeyPending, setPasskeyPending] = useState(false);
  const [passkeyMessage, setPasskeyMessage] = useState("");

  async function addPasskey() {
    if (passkeyPending) {
      return;
    }
    setPasskeyMessage("");
    setPasskeyPending(true);
    try {
      const optionsResult = await postJson<{
        options: Parameters<typeof startRegistration>[0]["optionsJSON"];
      }>("/api/auth/passkey/add/options", {});
      const credential = await startRegistration({ optionsJSON: optionsResult.options });
      const verification = await postJson<{ redirectTo: string }>(
        "/api/auth/passkey/add/verify",
        credential,
      );
      window.location.assign(verification.redirectTo);
    } catch (error) {
      setPasskeyMessage(passkeyAdditionErrorMessage(error));
    } finally {
      setPasskeyPending(false);
    }
  }

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        Every connected method signs in to this same account and opens the same private tracker.
      </p>

      <section className="rounded-md border bg-card p-4 sm:p-5" aria-labelledby="passkey-heading">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="passkey-heading" className="font-semibold">
              Passkey
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Sign in with your device’s secure screen lock, fingerprint, or face recognition.
            </p>
          </div>
          <Badge variant={hasPasskey ? "success" : "neutral"}>
            {hasPasskey ? "Connected" : "Not connected"}
          </Badge>
        </div>

        {passkeyMessage ? (
          <div
            role="alert"
            className="mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            {passkeyMessage}
          </div>
        ) : null}

        {!hasPasskey ? (
          <Button
            type="button"
            className="mt-4"
            onClick={addPasskey}
            disabled={passkeyPending}
            aria-disabled={passkeyPending}
          >
            {passkeyPending ? "Add passkey…" : "Add passkey"}
          </Button>
        ) : null}
      </section>

      <section className="rounded-md border bg-card p-4 sm:p-5" aria-labelledby="password-heading">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="password-heading" className="font-semibold">
              Username and password
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Use a unique username and a long password saved in a password manager.
            </p>
          </div>
          <Badge variant={passwordUsername ? "success" : "neutral"}>
            {passwordUsername ? "Connected" : "Not connected"}
          </Badge>
        </div>

        {passwordUsername ? (
          <p className="mt-4 text-sm">
            Username: <span className="font-medium">{passwordUsername}</span>
          </p>
        ) : (
          <form action={passwordFormAction} className="mt-4 grid max-w-xl gap-4">
            {passwordState.message ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {passwordState.message}
              </div>
            ) : null}

            <CredentialField
              id="credential-username"
              name="username"
              label="Username"
              description="Use 3–32 letters, numbers, periods, hyphens, or underscores; start and end with a letter or number."
              error={passwordState.fieldErrors.username}
              defaultValue={passwordState.values.username}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]"
              required
            />
            <CredentialField
              id="credential-password"
              name="password"
              label="Password"
              description="Use 15–128 characters. A long passphrase works well."
              error={passwordState.fieldErrors.password}
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              required
            />
            <CredentialField
              id="credential-confirm-password"
              name="confirmPassword"
              label="Confirm password"
              error={passwordState.fieldErrors.confirmPassword}
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              required
            />
            <PasswordCredentialSubmitButton />
            <p className="text-xs text-muted-foreground">
              There is no email-based password recovery.
            </p>
          </form>
        )}
      </section>
    </div>
  );
}

function CredentialField({
  id,
  label,
  description,
  error,
  ...inputProps
}: ComponentProps<typeof Input> & {
  id: string;
  label: string;
  description?: string;
  error?: string;
}) {
  const descriptionId = description ? `${id}-description` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [descriptionId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        {...inputProps}
        id={id}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
      />
      {description ? (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function PasswordCredentialSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-fit" disabled={pending} aria-disabled={pending}>
      {pending ? "Add username and password…" : "Add username and password"}
    </Button>
  );
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = (await response.json()) as { message?: string } & T;
  if (!response.ok) {
    throw new Error(result.message || "The passkey request could not be completed.");
  }
  return result;
}

function passkeyAdditionErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Passkey setup was canceled. You can try again.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Unable to add a passkey. Please try again.";
}
