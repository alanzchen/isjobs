"use client";

import { Check, Clipboard, KeyRound, ShieldAlert, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

export const apiTokenScopes = [
  "jobs:read",
  "jobs:write",
  "jobs:suggest",
  "jobs:edit",
  "tracker:read",
  "tracker:write",
] as const;
export type ApiTokenScope = (typeof apiTokenScopes)[number];

export type ApiTokenSummary = {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  tokenKind?: "personal" | "oauth_access";
  oauthClientId?: string | null;
  resource?: string | null;
};

type Feedback = {
  tone: "error" | "success";
  message: string;
};

const scopeOptions: Array<{
  value: ApiTokenScope;
  label: string;
  description: string;
}> = [
  {
    value: "jobs:read",
    label: "Read jobs",
    description: "Search and read published jobs without write or private tracker access.",
  },
  {
    value: "jobs:write",
    label: "Submit jobs",
    description: "Create job submissions through the API and MCP tools.",
  },
  {
    value: "jobs:suggest",
    label: "Suggest job corrections",
    description:
      "Propose public metadata corrections for moderator review. This permission cannot edit or unpublish a job.",
  },
  {
    value: "jobs:edit",
    label: "Edit or unpublish jobs",
    description:
      "Edit or unpublish listings you submitted. Accounts with moderator authority can also manage listings within that authority.",
  },
  {
    value: "tracker:read",
    label: "Read tracker",
    description: "View your private tracker records and their history.",
  },
  {
    value: "tracker:write",
    label: "Manage tracker",
    description: "Create, update, and delete your private tracker records.",
  },
];

export function ApiTokenManager({ initialTokens }: { initialTokens: ApiTokenSummary[] }) {
  const router = useRouter();
  const [locallyRevoked, setLocallyRevoked] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<ApiTokenScope[]>([]);
  const [expiresInDays, setExpiresInDays] = useState(90);
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const tokens = initialTokens.map((token) =>
    locallyRevoked[token.id] && !token.revokedAt
      ? { ...token, revokedAt: locallyRevoked[token.id] }
      : token,
  );

  async function createToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (createdToken) {
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setFeedback({ tone: "error", message: "Enter a name for this token." });
      return;
    }
    if (scopes.length === 0) {
      setFeedback({ tone: "error", message: "Select at least one permission." });
      return;
    }

    setCreating(true);
    setFeedback(null);
    setCopied(false);
    try {
      const response = await fetch("/api/v1/tokens", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: trimmedName, scopes, expiresInDays }),
      });
      const payload = await readJson(response);
      if (!response.ok) {
        throw new Error(apiErrorMessage(payload, "Unable to create the API token."));
      }

      const token = plaintextToken(payload);
      router.refresh();
      if (!token) {
        throw new Error(
          "The token was created, but its secret was not returned. Revoke it before trying again.",
        );
      }

      setCreatedToken(token);
      setName("");
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "Unable to create the API token.",
      });
    } finally {
      setCreating(false);
    }
  }

  async function copyCreatedToken() {
    if (!createdToken) {
      return;
    }
    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(createdToken);
      setCopied(true);
    } catch {
      setCopied(false);
      setFeedback({
        tone: "error",
        message: "Copy is unavailable. Select the token and copy it manually.",
      });
    }
  }

  async function revokeToken(tokenId: string) {
    setRevokingId(tokenId);
    setFeedback(null);
    try {
      const response = await fetch(`/api/v1/tokens/${encodeURIComponent(tokenId)}`, {
        method: "DELETE",
        credentials: "same-origin",
        headers: { accept: "application/json" },
      });
      const payload = await readJson(response);
      if (!response.ok) {
        throw new Error(apiErrorMessage(payload, "Unable to revoke the API token."));
      }

      const revokedAt = new Date().toISOString();
      setLocallyRevoked((current) => ({ ...current, [tokenId]: revokedAt }));
      const selected = tokens.find((token) => token.id === tokenId);
      setFeedback({
        tone: "success",
        message: selected?.tokenKind === "oauth_access" ? "OAuth connection revoked." : "API token revoked.",
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        tone: "error",
        message: error instanceof Error ? error.message : "Unable to revoke the API token.",
      });
    } finally {
      setRevokingId(null);
    }
  }

  function toggleScope(scope: ApiTokenScope, checked: boolean) {
    setScopes((current) =>
      checked ? Array.from(new Set([...current, scope])) : current.filter((item) => item !== scope),
    );
  }

  function dismissCreatedToken() {
    setCreatedToken(null);
    setCopied(false);
    setFeedback(null);
  }

  return (
    <div className="grid gap-5">
      <section className="rounded-md border bg-card p-4 sm:p-5" aria-labelledby="create-token-heading">
        <div className="flex items-start gap-3">
          <div className="rounded-md bg-primary/10 p-2 text-primary" aria-hidden="true">
            <KeyRound className="h-4 w-4" />
          </div>
          <div>
            <h3 id="create-token-heading" className="font-semibold">
              Create API token
            </h3>
            <p id="create-token-description" className="mt-1 text-sm text-muted-foreground">
              Choose only the permissions your integration needs. You can revoke a token at any time.
            </p>
          </div>
        </div>

        {feedback ? (
          <div
            role={feedback.tone === "error" ? "alert" : "status"}
            aria-live="polite"
            className={
              feedback.tone === "error"
                ? "mt-4 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
                : "mt-4 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
            }
          >
            {feedback.message}
          </div>
        ) : null}

        {createdToken ? (
          <div
            className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/50"
            aria-labelledby="new-token-heading"
          >
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h4 id="new-token-heading" className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                  Save this token now
                </h4>
                <p className="mt-1 text-xs leading-5 text-amber-800 dark:text-amber-200">
                  This secret is shown only once. Store it securely; IS Jobs cannot show it again.
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                aria-label="New API token"
                value={createdToken}
                readOnly
                className="font-mono text-xs"
                onFocus={(event) => event.currentTarget.select()}
              />
              <Button type="button" variant="outline" onClick={copyCreatedToken}>
                {copied ? <Check className="h-4 w-4" /> : <Clipboard className="h-4 w-4" />}
                {copied ? "Copied" : "Copy token"}
              </Button>
              <Button type="button" variant="ghost" onClick={dismissCreatedToken}>
                I saved it
              </Button>
            </div>
            <span className="sr-only" role="status" aria-live="polite">
              {copied ? "Token copied to clipboard." : ""}
            </span>
          </div>
        ) : null}

        <form
          onSubmit={createToken}
          aria-describedby="create-token-description"
          aria-busy={creating}
          className="mt-5 grid gap-4"
        >
          <div className="grid gap-1.5">
            <Label htmlFor="api-token-name">Token name</Label>
            <Input
              id="api-token-name"
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Research assistant integration"
              maxLength={100}
              autoComplete="off"
              required
              disabled={creating || Boolean(createdToken)}
            />
            <p className="text-xs text-muted-foreground">Use a name that identifies the app or device.</p>
          </div>

          <fieldset className="grid gap-2" disabled={creating || Boolean(createdToken)}>
            <legend className="text-sm font-medium">Permissions</legend>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
              {scopeOptions.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-2 rounded-md border bg-background px-3 py-3"
                >
                  <input
                    type="checkbox"
                    name="scopes"
                    value={option.value}
                    checked={scopes.includes(option.value)}
                    onChange={(event) => toggleScope(option.value, event.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{option.label}</span>
                    <code className="text-xs text-primary">{option.value}</code>
                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                      {option.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor="api-token-expiry">Expires after</Label>
            <Select
              id="api-token-expiry"
              name="expiresInDays"
              value={expiresInDays}
              onChange={(event) => setExpiresInDays(Number(event.target.value))}
              disabled={creating || Boolean(createdToken)}
            >
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
              <option value={365}>365 days</option>
            </Select>
          </div>

          <div className="flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs leading-5 text-muted-foreground">
              Treat API tokens like passwords. Never commit one to source control.
            </p>
            <Button
              type="submit"
              className="w-full sm:w-auto"
              disabled={creating || Boolean(createdToken)}
              aria-disabled={creating || Boolean(createdToken)}
            >
              <KeyRound className="h-4 w-4" />
              {createdToken ? "Save token before continuing" : creating ? "Creating…" : "Create token"}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-md border bg-card" aria-labelledby="tokens-heading">
        <div className="border-b p-4 sm:p-5">
          <h3 id="tokens-heading" className="font-semibold">
            Tokens and OAuth connections
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Revoke personal tokens or an OAuth connection and its entire refresh-token family.
          </p>
        </div>

        {tokens.length ? (
          <ul className="divide-y" aria-label="API tokens">
            {tokens.map((token) => (
              <ApiTokenItem
                key={token.id}
                token={token}
                revoking={revokingId === token.id}
                onRevoke={() => revokeToken(token.id)}
              />
            ))}
          </ul>
        ) : (
          <div className="px-4 py-10 text-center sm:px-5">
            <KeyRound className="mx-auto h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <p className="mt-2 text-sm font-medium">No API access yet</p>
            <p className="mt-1 text-xs text-muted-foreground">Create a token or authorize an OAuth client.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ApiTokenItem({
  token,
  revoking,
  onRevoke,
}: {
  token: ApiTokenSummary;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const status = tokenStatus(token);
  return (
    <li className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-medium">{token.name}</h4>
          {token.tokenKind === "oauth_access" ? <Badge variant="neutral">OAuth connection</Badge> : null}
          <Badge variant={status === "Active" ? "success" : status === "Expired" ? "warning" : "neutral"}>
            {status}
          </Badge>
          <code className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            {displayPrefix(token.tokenPrefix)}
          </code>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Permissions">
          {token.scopes.map((scope) => (
            <Badge key={scope} variant="blue">
              {scope}
            </Badge>
          ))}
        </div>
        <dl className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2 xl:grid-cols-4">
          <TokenMetadata label="Created" value={token.createdAt} />
          <TokenMetadata label="Expires" value={token.expiresAt} empty="Never" />
          <TokenMetadata label="Last used" value={token.lastUsedAt} empty="Never" />
          <TokenMetadata label="Revoked" value={token.revokedAt} empty="Not revoked" />
        </dl>
      </div>
      {!token.revokedAt ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full text-destructive hover:text-destructive lg:w-auto"
          onClick={onRevoke}
          disabled={revoking}
          aria-label={`Revoke ${token.name}`}
        >
          <Trash2 className="h-4 w-4" />
          {revoking
            ? "Revoking…"
            : token.tokenKind === "oauth_access"
              ? "Revoke connection"
              : "Revoke"}
        </Button>
      ) : null}
    </li>
  );
}

function TokenMetadata({ label, value, empty = "Unknown" }: { label: string; value: string | null; empty?: string }) {
  return (
    <div>
      <dt className="font-semibold uppercase">{label}</dt>
      <dd className="mt-0.5">
        {value ? (
          <time dateTime={value}>{formatTimestamp(value)}</time>
        ) : (
          empty
        )}
      </dd>
    </div>
  );
}

function tokenStatus(token: ApiTokenSummary): "Active" | "Expired" | "Revoked" {
  if (token.revokedAt) {
    return "Revoked";
  }
  if (token.expiresAt && new Date(token.expiresAt).getTime() <= Date.now()) {
    return "Expired";
  }
  return "Active";
}

function displayPrefix(prefix: string): string {
  return prefix.endsWith("…") ? prefix : `${prefix}…`;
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
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
    timeZoneName: "short",
  }).format(date);
}

async function readJson(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return null;
  }
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function plaintextToken(payload: unknown): string | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  if (typeof payload.token === "string") {
    return payload.token;
  }
  return isRecord(payload.data) && typeof payload.data.token === "string"
    ? payload.data.token
    : undefined;
}

function apiErrorMessage(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) {
    return fallback;
  }
  if (typeof payload.message === "string") {
    return payload.message;
  }
  if (typeof payload.error === "string") {
    return payload.error;
  }
  if (isRecord(payload.error) && typeof payload.error.message === "string") {
    return payload.error.message;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
