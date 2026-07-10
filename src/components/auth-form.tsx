"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  initialAuthActionState,
  type AuthActionState,
} from "@/lib/auth-validation";

type AuthMode = "sign-in" | "sign-up";
type AuthAction = (state: AuthActionState, formData: FormData) => Promise<AuthActionState>;

export function AuthForm({
  mode,
  action,
  returnTo,
  initialState = initialAuthActionState,
}: {
  mode: AuthMode;
  action: AuthAction;
  returnTo: string;
  initialState?: AuthActionState;
}) {
  const [state, formAction] = useActionState(action, initialState);
  const isSignUp = mode === "sign-up";
  const encodedReturnTo = encodeURIComponent(returnTo);
  const passwordDescribedBy = [
    isSignUp ? "password-guidance" : "",
    state.fieldErrors.password ? "password-error" : "",
  ]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <form action={formAction} className="mt-6 grid gap-4">
      <input type="hidden" name="returnTo" value={returnTo} />

      {state.message ? (
        <div role="alert" aria-live="polite" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {state.message}
        </div>
      ) : null}

      {isSignUp ? (
        <AuthField
          id="name"
          label="Name"
          error={state.fieldErrors.name}
          defaultValue={state.values.name}
          autoComplete="name"
          minLength={2}
          maxLength={100}
        />
      ) : null}

      <AuthField
        id="email"
        label="Email"
        error={state.fieldErrors.email}
        defaultValue={state.values.email}
        type="email"
        autoComplete="email"
        maxLength={254}
      />

      <div className="grid gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={isSignUp ? "new-password" : "current-password"}
          minLength={8}
          maxLength={72}
          required
          aria-invalid={Boolean(state.fieldErrors.password)}
          aria-describedby={passwordDescribedBy}
        />
        {isSignUp ? (
          <p id="password-guidance" className="text-xs text-muted-foreground">
            Use 8 to 72 UTF-8 bytes. A long passphrase works well.
          </p>
        ) : null}
        <FieldError id="password-error" message={state.fieldErrors.password} />
      </div>

      <AuthSubmitButton mode={mode} />

      <div className="grid gap-2 text-sm text-muted-foreground">
        <p>
          {isSignUp ? "Already registered?" : "Need an account?"}{" "}
          <Link
            href={`${isSignUp ? "/sign-in" : "/sign-up"}?returnTo=${encodedReturnTo}`}
            className="text-primary hover:underline"
          >
            {isSignUp ? "Sign in" : "Sign up"}
          </Link>
        </p>
        {!isSignUp ? (
          <p>
            Need sign-in help?{" "}
            <Link href="/seasons" className="text-primary hover:underline">
              Contact a season maintainer
              <span className="sr-only"> for sign-in help</span>
            </Link>
          </p>
        ) : null}
      </div>
    </form>
  );
}

function AuthField({
  id,
  label,
  error,
  ...inputProps
}: {
  id: string;
  label: string;
  error?: string;
} & React.ComponentProps<typeof Input>) {
  const errorId = `${id}-error`;
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        {...inputProps}
        id={id}
        name={id}
        required
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      <FieldError id={errorId} message={error} />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  ) : null;
}

function AuthSubmitButton({ mode }: { mode: AuthMode }) {
  const { pending } = useFormStatus();
  const label = mode === "sign-up" ? "Create account" : "Sign in";
  return (
    <Button type="submit" className="w-full" disabled={pending} aria-disabled={pending}>
      {pending ? `${label}…` : label}
    </Button>
  );
}
