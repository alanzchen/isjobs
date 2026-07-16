"use client";

import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import Link from "next/link";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { PasswordAuthActionState } from "@/lib/auth-validation";

type AuthMode = "sign-in" | "sign-up";
type AuthMethod = "passkey" | "password";
type PasswordAuthAction = (
  state: PasswordAuthActionState,
  formData: FormData,
) => Promise<PasswordAuthActionState>;
const initialPasswordAuthActionState: PasswordAuthActionState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: {},
};

export function AuthForm({
  mode,
  passwordAction,
  returnTo,
  initialPasswordState = initialPasswordAuthActionState,
}: {
  mode: AuthMode;
  passwordAction: PasswordAuthAction;
  returnTo: string;
  initialPasswordState?: PasswordAuthActionState;
}) {
  const [passwordState, passwordFormAction, passwordPending] = useActionState(
    passwordAction,
    initialPasswordState,
  );
  const [method, setMethod] = useState<AuthMethod>(
    initialPasswordState.status === "error" ? "password" : "passkey",
  );
  const [name, setName] = useState(initialPasswordState.values.name ?? "");
  const [passkeyMessage, setPasskeyMessage] = useState("");
  const [passkeyPending, setPasskeyPending] = useState(false);
  const methodWasSwitched = useRef(false);
  const passkeyButtonRef = useRef<HTMLButtonElement>(null);
  const isSignUp = mode === "sign-up";
  const encodedReturnTo = encodeURIComponent(returnTo);

  useEffect(() => {
    if (!methodWasSwitched.current) {
      return;
    }
    if (method === "password") {
      document.getElementById(isSignUp ? "password-name" : "username")?.focus();
    } else if (isSignUp) {
      document.getElementById("passkey-name")?.focus();
    } else {
      passkeyButtonRef.current?.focus();
    }
  }, [isSignUp, method]);

  async function handlePasskeySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (passkeyPending) {
      return;
    }
    const normalizedName = name.trim();
    if (isSignUp && (normalizedName.length < 2 || normalizedName.length > 100)) {
      setPasskeyMessage("Enter a display name between 2 and 100 characters.");
      return;
    }

    setPasskeyMessage("");
    setPasskeyPending(true);
    try {
      if (isSignUp) {
        await register(normalizedName, returnTo);
      } else {
        await authenticate(returnTo);
      }
    } catch (error) {
      setPasskeyMessage(passkeyErrorMessage(error, mode));
    } finally {
      setPasskeyPending(false);
    }
  }

  function switchMethod() {
    methodWasSwitched.current = true;
    setMethod((current) => (current === "passkey" ? "password" : "passkey"));
  }

  const passkeyButtonLabel = isSignUp ? "Create passkey" : "Sign in with a passkey";
  const methodSwitchLabel =
    method === "passkey" ? "Use username and password" : "Use a passkey instead";

  return (
    <div className="mt-6 grid gap-4">
      {method === "passkey" ? (
        <form onSubmit={handlePasskeySubmit} className="grid gap-4">
          <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">Passkey</p>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                Recommended
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Use your device’s secure sign-in without creating a password.
            </p>
          </div>

          {passkeyMessage ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {passkeyMessage}
            </div>
          ) : null}

          {isSignUp ? (
            <AuthField
              id="passkey-name"
              name="name"
              label="Display name"
              description="Used when your name is shown on credited submissions."
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
              disabled={passkeyPending}
            />
          ) : null}

          <Button
            ref={passkeyButtonRef}
            type="submit"
            className="w-full"
            disabled={passkeyPending}
            aria-disabled={passkeyPending}
          >
            {passkeyPending ? `${passkeyButtonLabel}…` : passkeyButtonLabel}
          </Button>
        </form>
      ) : (
        <form action={passwordFormAction} className="grid gap-4">
          <input type="hidden" name="returnTo" value={returnTo} />

          {passwordState.message ? (
            <div
              role="alert"
              className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {passwordState.message}
            </div>
          ) : null}

          {isSignUp ? (
            <AuthField
              id="password-name"
              name="name"
              label="Display name"
              description="Used when your name is shown on credited submissions."
              error={passwordState.fieldErrors.name}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              minLength={2}
              maxLength={100}
              required
              disabled={passwordPending}
            />
          ) : null}

          <AuthField
            id="username"
            name="username"
            label="Username"
            description={
              isSignUp
                ? "Use 3–32 letters, numbers, periods, hyphens, or underscores; start and end with a letter or number."
                : undefined
            }
            error={passwordState.fieldErrors.username}
            defaultValue={passwordState.values.username}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            minLength={3}
            maxLength={32}
            pattern="[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]"
            title="Start and end with a letter or number; use only letters, numbers, periods, hyphens, or underscores."
            required
            disabled={passwordPending}
          />

          <AuthField
            id="password"
            name="password"
            label="Password"
            description={isSignUp ? "Use 15–128 characters. A long passphrase works well." : undefined}
            error={passwordState.fieldErrors.password}
            type="password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            required
            disabled={passwordPending}
          />

          {isSignUp ? (
            <AuthField
              id="confirm-password"
              name="confirmPassword"
              label="Confirm password"
              error={passwordState.fieldErrors.confirmPassword}
              type="password"
              autoComplete="new-password"
              required
              disabled={passwordPending}
            />
          ) : null}

          <PasswordSubmitButton mode={mode} />
          <p className="text-xs leading-5 text-muted-foreground">
            {isSignUp
              ? "After signing in, you can change this password and manage up to 10 passkeys. Passkey changes require your current password or an existing passkey and sign out your other browser sessions. IS Jobs cannot recover a locked-out account by email."
              : "You can change your password and manage passkeys from Sign-in methods settings while signed in. Credential changes require fresh verification and sign out your other browser sessions. IS Jobs cannot recover a locked-out account by email."}
          </p>
        </form>
      )}

      <div className="flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        <span className="text-xs uppercase tracking-wide text-muted-foreground">or</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={switchMethod}
        disabled={passkeyPending || passwordPending}
      >
        {methodSwitchLabel}
      </Button>

      <p className="text-sm text-muted-foreground">
        {isSignUp ? "Already registered?" : "Need an account?"}{" "}
        <Link
          href={`${isSignUp ? "/sign-in" : "/sign-up"}?returnTo=${encodedReturnTo}`}
          className="rounded-sm text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {isSignUp ? "Sign in" : "Create account"}
        </Link>
      </p>
    </div>
  );
}

const AuthField = ({
  id,
  label,
  description,
  error,
  ...inputProps
}: {
  id: string;
  label: string;
  description?: string;
  error?: string;
} & ComponentProps<typeof Input>) => {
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
};

function PasswordSubmitButton({ mode }: { mode: AuthMode }) {
  const { pending } = useFormStatus();
  const label = mode === "sign-up" ? "Create account with password" : "Sign in with password";
  return (
    <Button type="submit" className="w-full" disabled={pending} aria-disabled={pending}>
      {pending ? `${label}…` : label}
    </Button>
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
