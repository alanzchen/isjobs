"use client";

import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { useRouter } from "next/navigation";
import {
  useActionState,
  useState,
  type ComponentProps,
  type FormEvent,
} from "react";
import { useFormStatus } from "react-dom";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  initialPasswordAuthActionState,
  type PasswordAuthActionState,
} from "@/lib/auth-validation";
import type { PasskeyCredentialSummary } from "@/lib/db/types";

type PasswordResetAction = (
  state: PasswordAuthActionState,
  formData: FormData,
) => Promise<PasswordAuthActionState>;

type PasskeyFeedback = {
  tone: "error" | "success";
  message: string;
};

type PasswordAdditionFieldErrors = Partial<
  Record<"username" | "password" | "confirmPassword", string>
>;

type PasswordAdditionError = {
  message: string;
  fieldErrors: PasswordAdditionFieldErrors;
};

class JsonRequestError extends Error {
  constructor(
    message: string,
    readonly fieldErrors: PasswordAdditionFieldErrors = {},
  ) {
    super(message);
    this.name = "JsonRequestError";
  }
}

const maximumPasskeys = 10;
const passwordAddedDestination =
  "/dashboard/settings?added=password#sign-in-methods";

export function SignInMethodsManager({
  passkeys: initialPasskeys,
  passwordUsername,
  resetPasswordAction,
}: {
  passkeys: PasskeyCredentialSummary[];
  passwordUsername: string | null;
  resetPasswordAction: PasswordResetAction;
}) {
  const router = useRouter();
  const [resetPasswordState, resetPasswordFormAction] = useActionState(
    resetPasswordAction,
    initialPasswordAuthActionState,
  );
  const [passkeys, setPasskeys] = useState(initialPasskeys);
  const [passkeyName, setPasskeyName] = useState("");
  const [passkeyCurrentPassword, setPasskeyCurrentPassword] = useState("");
  const [passkeyPending, setPasskeyPending] = useState(false);
  const [confirmingPasskeyId, setConfirmingPasskeyId] = useState<string | null>(null);
  const [revokingPasskeyId, setRevokingPasskeyId] = useState<string | null>(null);
  const [passkeyFeedback, setPasskeyFeedback] = useState<PasskeyFeedback | null>(null);
  const [passwordAdditionUsername, setPasswordAdditionUsername] = useState("");
  const [passwordAdditionPassword, setPasswordAdditionPassword] = useState("");
  const [passwordAdditionConfirmation, setPasswordAdditionConfirmation] = useState("");
  const [passwordAdditionPending, setPasswordAdditionPending] = useState(false);
  const [passwordAdditionError, setPasswordAdditionError] =
    useState<PasswordAdditionError | null>(null);
  const canRevokePasskey = Boolean(passwordUsername) || passkeys.length > 1;
  const passkeyLimitReached = passkeys.length >= maximumPasskeys;
  const passkeyMutationPending = passkeyPending || Boolean(revokingPasskeyId);
  const credentialMutationPending = passkeyMutationPending || passwordAdditionPending;

  async function passkeyManagementProof(): Promise<
    | { currentPassword: string }
    | { response: Awaited<ReturnType<typeof startAuthentication>> }
  > {
    if (passwordUsername) {
      if (!passkeyCurrentPassword) {
        document.getElementById("passkey-current-password")?.focus();
        throw new Error("Enter your current password to change your passkeys.");
      }
      return { currentPassword: passkeyCurrentPassword };
    }

    const optionsResult = await postJson<{
      options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
    }>("/api/auth/passkey/manage/options", {});
    const response = await startAuthentication({ optionsJSON: optionsResult.options });
    return { response };
  }

  async function addPasswordCredential(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (credentialMutationPending) {
      return;
    }

    setPasswordAdditionError(null);
    setPasswordAdditionPending(true);
    try {
      const optionsResult = await postJson<{
        options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
      }>(
        "/api/auth/passkey/manage/options",
        {},
        "Unable to verify your existing passkey. Please try again.",
      );
      const response = await startAuthentication({ optionsJSON: optionsResult.options });
      const result = await postJson<{ added: true; redirectTo: string }>(
        "/api/auth/passkey/password/add",
        {
          username: passwordAdditionUsername,
          password: passwordAdditionPassword,
          confirmPassword: passwordAdditionConfirmation,
          response,
        },
        "Unable to add a username and password. Please try again.",
      );
      const destination =
        result.redirectTo === passwordAddedDestination
          ? result.redirectTo
          : passwordAddedDestination;
      router.replace(destination);
      router.refresh();
    } catch (error) {
      setPasswordAdditionError(passwordAdditionErrorState(error));
    } finally {
      setPasswordAdditionPassword("");
      setPasswordAdditionConfirmation("");
      setPasswordAdditionPending(false);
    }
  }

  async function addPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (credentialMutationPending || passkeyLimitReached) {
      return;
    }
    const name = passkeyName.trim();
    const nameLength = [...name].length;
    if (nameLength < 1 || nameLength > 80) {
      setPasskeyFeedback({
        tone: "error",
        message: "Enter a passkey name of at most 80 characters.",
      });
      return;
    }

    setPasskeyFeedback(null);
    setPasskeyPending(true);
    try {
      const proof = await passkeyManagementProof();
      const optionsResult = await postJson<{
        options: Parameters<typeof startRegistration>[0]["optionsJSON"];
      }>("/api/auth/passkey/add/options", { name, ...proof });
      const response = await startRegistration({ optionsJSON: optionsResult.options });
      const verification = await postJson<{ redirectTo: string }>(
        "/api/auth/passkey/add/verify",
        { name, response },
      );
      window.location.assign(verification.redirectTo);
    } catch (error) {
      setPasskeyFeedback({ tone: "error", message: passkeyAdditionErrorMessage(error) });
    } finally {
      setPasskeyCurrentPassword("");
      setPasskeyPending(false);
    }
  }

  async function revokePasskey(passkey: PasskeyCredentialSummary) {
    if (credentialMutationPending || !canRevokePasskey) {
      return;
    }
    setPasskeyFeedback(null);
    setRevokingPasskeyId(passkey.id);
    try {
      const proof = await passkeyManagementProof();
      await postJson<{ revoked: true }>("/api/auth/passkey/revoke", {
        credentialId: passkey.id,
        ...proof,
      });

      setPasskeys((current) => current.filter((candidate) => candidate.id !== passkey.id));
      setConfirmingPasskeyId(null);
      setPasskeyFeedback({
        tone: "success",
        message: `“${passkey.name}” was revoked. Your other browser sessions were signed out; this browser stays signed in.`,
      });
      router.refresh();
    } catch (error) {
      setPasskeyFeedback({
        tone: "error",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Unable to revoke this passkey. Please try again.",
      });
    } finally {
      setPasskeyCurrentPassword("");
      setRevokingPasskeyId(null);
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
            <h3 id="passkey-heading" className="font-semibold">
              Passkeys
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Add a passkey for each device or password manager you want to use.
            </p>
          </div>
          <Badge variant={passkeys.length ? "success" : "neutral"}>
            {passkeys.length === 1 ? "1 connected" : `${passkeys.length} connected`}
          </Badge>
        </div>

        {passkeyFeedback ? (
          <div
            role={passkeyFeedback.tone === "error" ? "alert" : "status"}
            aria-live="polite"
            className={
              passkeyFeedback.tone === "error"
                ? "mt-4 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                : "mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-100"
            }
          >
            {passkeyFeedback.message}
          </div>
        ) : null}

        {passwordUsername ? (
          <div className="mt-4 grid max-w-xl gap-2 rounded-md border bg-muted/30 p-3">
            <Label htmlFor="passkey-current-password">Current password for passkey changes</Label>
            <Input
              id="passkey-current-password"
              type="password"
              value={passkeyCurrentPassword}
              onChange={(event) => setPasskeyCurrentPassword(event.target.value)}
              autoComplete="current-password"
              disabled={credentialMutationPending}
              aria-required="true"
              aria-describedby="passkey-current-password-description"
            />
            <p
              id="passkey-current-password-description"
              className="text-xs leading-5 text-muted-foreground"
            >
              Enter your current password before adding or revoking a passkey. It is cleared after
              every attempt.
            </p>
          </div>
        ) : (
          <p className="mt-4 text-xs leading-5 text-muted-foreground">
            Your browser will ask you to verify with an existing passkey before adding or revoking
            one.
          </p>
        )}
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          A successful passkey change signs out your other browser sessions while keeping this
          browser signed in.
        </p>

        {passkeys.length ? (
          <ul className="mt-4 divide-y rounded-md border" aria-label="Connected passkeys">
            {passkeys.map((passkey) => (
              <PasskeyItem
                key={passkey.id}
                passkey={passkey}
                canRevoke={canRevokePasskey}
                onlyPasskey={passkeys.length === 1}
                confirming={confirmingPasskeyId === passkey.id}
                revoking={revokingPasskeyId === passkey.id}
                mutationPending={credentialMutationPending}
                onConfirm={() => setConfirmingPasskeyId(passkey.id)}
                onCancel={() => setConfirmingPasskeyId(null)}
                onRevoke={() => revokePasskey(passkey)}
              />
            ))}
          </ul>
        ) : (
          <div className="mt-4 rounded-md border border-dashed px-4 py-6 text-center">
            <p className="text-sm font-medium">No passkeys connected</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add one below to sign in with your device or password manager.
            </p>
          </div>
        )}

        <form
          onSubmit={addPasskey}
          className="mt-5 grid max-w-xl gap-3"
          aria-busy={passkeyPending}
        >
          <div className="grid gap-2">
            <Label htmlFor="new-passkey-name">Passkey name</Label>
            <Input
              id="new-passkey-name"
              name="name"
              value={passkeyName}
              onChange={(event) => setPasskeyName(event.target.value)}
              placeholder="Personal laptop"
              autoComplete="off"
              minLength={1}
              required
              disabled={credentialMutationPending || passkeyLimitReached}
              aria-describedby={
                passkeyLimitReached
                  ? "new-passkey-name-description passkey-limit-description"
                  : "new-passkey-name-description"
              }
            />
            <p id="new-passkey-name-description" className="text-xs text-muted-foreground">
              Use a name that will help you recognize this device or password manager later.
            </p>
            {passkeyLimitReached ? (
              <p
                id="passkey-limit-description"
                className="text-xs font-medium text-amber-700 dark:text-amber-300"
              >
                You can connect up to 10 passkeys. Revoke one before adding another.
              </p>
            ) : null}
          </div>
          <Button
            type="submit"
            className="w-fit"
            disabled={credentialMutationPending || passkeyLimitReached}
            aria-disabled={credentialMutationPending || passkeyLimitReached}
          >
            {passkeyLimitReached
              ? "Passkey limit reached"
              : passkeyPending
                ? "Add passkey…"
                : "Add passkey"}
          </Button>
        </form>
      </section>

      <section className="rounded-md border bg-card p-4 sm:p-5" aria-labelledby="password-heading">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="password-heading" className="font-semibold">
              Username and password
            </h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Use a unique username and a long password saved in a password manager.
            </p>
          </div>
          <Badge variant={passwordUsername ? "success" : "neutral"}>
            {passwordUsername ? "Connected" : "Not connected"}
          </Badge>
        </div>

        {passwordUsername ? (
          <form action={resetPasswordFormAction} className="mt-4 grid max-w-xl gap-4">
            <p className="text-sm">
              Username: <span className="font-medium">{passwordUsername}</span>
            </p>
            {resetPasswordState.message ? (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {resetPasswordState.message}
              </div>
            ) : null}
            <CredentialField
              id="current-password"
              name="currentPassword"
              label="Current password"
              error={resetPasswordState.fieldErrors.currentPassword}
              type="password"
              autoComplete="current-password"
              required
            />
            <CredentialField
              id="new-password"
              name="password"
              label="New password"
              description="Use 15–128 characters. A long passphrase works well."
              error={resetPasswordState.fieldErrors.password}
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              required
            />
            <CredentialField
              id="confirm-new-password"
              name="confirmPassword"
              label="Confirm new password"
              error={resetPasswordState.fieldErrors.confirmPassword}
              type="password"
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              required
            />
            <PasswordCredentialSubmitButton label="Change password" pendingLabel="Changing password…" />
            <p className="text-xs text-muted-foreground">
              Changing your password signs out your other browser sessions. There is no
              email-based recovery if you lose every way to sign in.
            </p>
          </form>
        ) : (
          <form
            onSubmit={addPasswordCredential}
            className="mt-4 grid max-w-xl gap-4"
            aria-busy={passwordAdditionPending}
          >
            {passwordAdditionError ? (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {passwordAdditionError.message}
              </div>
            ) : null}

            <CredentialField
              id="credential-username"
              name="username"
              label="Username"
              description="Use 3–32 letters, numbers, periods, hyphens, or underscores; start and end with a letter or number."
              error={passwordAdditionError?.fieldErrors.username}
              value={passwordAdditionUsername}
              onChange={(event) => setPasswordAdditionUsername(event.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9][A-Za-z0-9._-]*[A-Za-z0-9]"
              disabled={credentialMutationPending}
              required
            />
            <CredentialField
              id="credential-password"
              name="password"
              label="Password"
              description="Use 15–128 characters. A long passphrase works well."
              error={passwordAdditionError?.fieldErrors.password}
              type="password"
              value={passwordAdditionPassword}
              onChange={(event) => setPasswordAdditionPassword(event.target.value)}
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              disabled={credentialMutationPending}
              required
            />
            <CredentialField
              id="credential-confirm-password"
              name="confirmPassword"
              label="Confirm password"
              error={passwordAdditionError?.fieldErrors.confirmPassword}
              type="password"
              value={passwordAdditionConfirmation}
              onChange={(event) => setPasswordAdditionConfirmation(event.target.value)}
              autoComplete="new-password"
              minLength={15}
              maxLength={128}
              disabled={credentialMutationPending}
              required
            />
            <Button
              type="submit"
              className="w-fit"
              disabled={credentialMutationPending}
              aria-disabled={credentialMutationPending}
            >
              {passwordAdditionPending
                ? "Adding username and password…"
                : "Add username and password"}
            </Button>
            <p className="text-xs text-muted-foreground">
              Your browser will ask you to verify with an existing passkey. Adding a password
              signs out your other browser sessions while keeping this browser signed in. There
              is no email-based recovery if you lose every way to sign in.
            </p>
          </form>
        )}
      </section>
    </div>
  );
}

function PasskeyItem({
  passkey,
  canRevoke,
  onlyPasskey,
  confirming,
  revoking,
  mutationPending,
  onConfirm,
  onCancel,
  onRevoke,
}: {
  passkey: PasskeyCredentialSummary;
  canRevoke: boolean;
  onlyPasskey: boolean;
  confirming: boolean;
  revoking: boolean;
  mutationPending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onRevoke: () => void;
}) {
  return (
    <li className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="break-words font-medium">{passkey.name}</h4>
          <Badge variant="neutral">
            {passkey.deviceType === "multiDevice" ? "Multi-device" : "Device-bound"}
          </Badge>
          <Badge variant={passkey.backedUp ? "success" : "neutral"}>
            {passkey.backedUp ? "Backed up" : "Not backed up"}
          </Badge>
        </div>
        <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          <PasskeyMetadata label="Created" value={passkey.createdAt} />
          <PasskeyMetadata label="Last used" value={passkey.lastUsedAt} empty="Never" />
        </dl>
        {!canRevoke ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Add another passkey or a password before revoking this one.
          </p>
        ) : null}
      </div>

      {confirming ? (
        <div
          className="rounded-md border border-destructive/30 bg-destructive/5 p-3"
          role="group"
          aria-label={`Confirm revoking ${passkey.name}`}
        >
          <p className="text-sm font-medium">Revoke “{passkey.name}”?</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {onlyPasskey
              ? "Your username and password will be your only remaining sign-in method."
              : "This passkey will stop working immediately."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onCancel}
              disabled={revoking}
              autoFocus
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={onRevoke}
              disabled={mutationPending}
              aria-label={`Confirm revoke ${passkey.name}`}
            >
              {revoking ? "Revoking…" : "Revoke passkey"}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full text-destructive hover:text-destructive lg:w-auto"
          onClick={onConfirm}
          disabled={!canRevoke || mutationPending}
          aria-label={`Revoke ${passkey.name}`}
        >
          Revoke
        </Button>
      )}
    </li>
  );
}

function PasskeyMetadata({
  label,
  value,
  empty = "Unknown",
}: {
  label: string;
  value: string | null;
  empty?: string;
}) {
  return (
    <div className="flex gap-1">
      <dt>{label}:</dt>
      <dd>
        {value ? <time dateTime={value}>{formatTimestamp(value)}</time> : empty}
      </dd>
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

function PasswordCredentialSubmitButton({
  label,
  pendingLabel,
}: {
  label: string;
  pendingLabel: string;
}) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" className="w-fit" disabled={pending} aria-disabled={pending}>
      {pending ? pendingLabel : label}
    </Button>
  );
}

async function postJson<T>(
  url: string,
  body: unknown,
  fallbackMessage = "The passkey request could not be completed.",
): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new JsonRequestError(fallbackMessage);
  }
  if (!response.ok) {
    throw new JsonRequestError(
      serverErrorMessage(result) ?? fallbackMessage,
      passwordAdditionFieldErrors(result),
    );
  }
  if (!isRecord(result)) {
    throw new JsonRequestError(fallbackMessage);
  }
  return result as T;
}

function passkeyAdditionErrorMessage(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return "Passkey verification or setup was canceled. You can try again.";
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Unable to add a passkey. Please try again.";
}

function passwordAdditionErrorState(error: unknown): PasswordAdditionError {
  if (error instanceof DOMException && error.name === "NotAllowedError") {
    return {
      message: "Passkey verification was canceled. Your password was not added.",
      fieldErrors: {},
    };
  }
  if (error instanceof JsonRequestError) {
    return { message: error.message, fieldErrors: error.fieldErrors };
  }
  return {
    message: "Unable to add a username and password. Please try again.",
    fieldErrors: {},
  };
}

function serverErrorMessage(value: unknown): string | null {
  return isRecord(value) && typeof value.message === "string" && value.message
    ? value.message
    : null;
}

function passwordAdditionFieldErrors(value: unknown): PasswordAdditionFieldErrors {
  if (!isRecord(value) || !isRecord(value.fieldErrors)) {
    return {};
  }
  const fieldErrors: PasswordAdditionFieldErrors = {};
  for (const field of ["username", "password", "confirmPassword"] as const) {
    const message = value.fieldErrors[field];
    if (typeof message === "string" && message) {
      fieldErrors[field] = message;
    }
  }
  return fieldErrors;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}
