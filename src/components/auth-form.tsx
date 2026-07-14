"use client";

import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AuthMode = "sign-in" | "sign-up";

export function AuthForm({
  mode,
  returnTo,
}: {
  mode: AuthMode;
  returnTo: string;
}) {
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const isSignUp = mode === "sign-up";
  const encodedReturnTo = encodeURIComponent(returnTo);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    const normalizedName = name.trim();
    if (isSignUp && (normalizedName.length < 2 || normalizedName.length > 100)) {
      setMessage("Enter a display name between 2 and 100 characters.");
      return;
    }

    setMessage("");
    setPending(true);
    try {
      if (isSignUp) {
        await register(normalizedName, returnTo);
      } else {
        await authenticate(returnTo);
      }
    } catch (error) {
      setMessage(passkeyErrorMessage(error, mode));
    } finally {
      setPending(false);
    }
  }

  const buttonLabel = isSignUp ? "Create passkey" : "Sign in with a passkey";

  return (
    <form onSubmit={handleSubmit} className="mt-6 grid gap-4">
      {message ? (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {message}
        </div>
      ) : null}

      {isSignUp ? (
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="name"
            minLength={2}
            maxLength={100}
            required
            disabled={pending}
          />
        </div>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending} aria-disabled={pending}>
        {pending ? `${buttonLabel}…` : buttonLabel}
      </Button>

      <p className="text-sm text-muted-foreground">
        {isSignUp ? "Already registered?" : "Need an account?"}{" "}
        <Link
          href={`${isSignUp ? "/sign-in" : "/sign-up"}?returnTo=${encodedReturnTo}`}
          className="text-primary hover:underline"
        >
          {isSignUp ? "Sign in" : "Create account"}
        </Link>
      </p>
    </form>
  );
}

async function register(name: string, returnTo: string): Promise<void> {
  const optionsResult = await postJson<{ options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(
    "/api/auth/passkey/register/options",
    { name, returnTo },
  );
  const credential = await startRegistration({ optionsJSON: optionsResult.options });
  const verification = await postJson<{ redirectTo: string }>(
    "/api/auth/passkey/register/verify",
    credential,
  );
  window.location.assign(verification.redirectTo);
}

async function authenticate(returnTo: string): Promise<void> {
  const optionsResult = await postJson<{ options: Parameters<typeof startAuthentication>[0]["optionsJSON"] }>(
    "/api/auth/passkey/authenticate/options",
    { returnTo },
  );
  const credential = await startAuthentication({ optionsJSON: optionsResult.options });
  const verification = await postJson<{ redirectTo: string }>(
    "/api/auth/passkey/authenticate/verify",
    credential,
  );
  window.location.assign(verification.redirectTo);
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

function passkeyErrorMessage(error: unknown, mode: AuthMode): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return mode === "sign-up"
      ? "Passkey setup was canceled. You can try again."
      : "Passkey sign-in was canceled. You can try again.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return mode === "sign-up"
    ? "Unable to create a passkey. Please try again."
    : "Unable to sign in with a passkey. Please try again.";
}
