import { randomUUID } from "node:crypto";

import { z } from "zod";

import { getAppUrl } from "@/lib/app-url";
import {
  exchangeOAuthAuthorizationCode,
  findOAuthClient,
  insertOAuthAuthorizationCode,
  insertOAuthClient,
  revokeApiTokenByHash,
  revokeOAuthRefreshTokenByHash,
  rotateOAuthRefreshToken,
} from "@/lib/db/queries";
import type { OAuthClientRecord } from "@/lib/db/types";
import { apiScopes, type ApiScope } from "@/lib/domain";
import {
  hashToken,
  makeOpaqueToken,
  pkceChallenge,
  tokenDisplayPrefix,
} from "@/lib/token-crypto";

const authorizationCodeLifetimeMs = 5 * 60 * 1000;
const accessTokenLifetimeSeconds = 60 * 60;
const refreshTokenLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const maximumOAuthBodyBytes = 64 * 1024;

const authorizationRequestSchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(16).max(200),
  redirect_uri: z.string().url().max(2048),
  code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  code_challenge_method: z.literal("S256"),
  scope: z.string().trim().min(1).max(200),
  state: z.string().max(1024).optional(),
  resource: z.string().url().max(2048),
});

export type ValidatedAuthorizationRequest = z.infer<typeof authorizationRequestSchema> & {
  scopes: ApiScope[];
  client: OAuthClientRecord;
};

export class OAuthError extends Error {
  constructor(
    public readonly code: string,
    description: string,
    public readonly status = 400,
  ) {
    super(description);
    this.name = "OAuthError";
  }
}

export async function validateAuthorizationRequest(
  input: Record<string, string | string[] | undefined>,
): Promise<ValidatedAuthorizationRequest> {
  const flat = flattenAuthorizationInput(input);
  if (flat.response_type && flat.response_type !== "code") {
    throw new OAuthError("unsupported_response_type", "Only the code response type is supported.");
  }
  const parsed = authorizationRequestSchema.safeParse(flat);
  if (!parsed.success) {
    throw new OAuthError("invalid_request", parsed.error.issues[0]?.message ?? "Invalid authorization request.");
  }

  const client = await findOAuthClient(parsed.data.client_id);
  if (!client) {
    throw new OAuthError("invalid_request", "Unknown OAuth client.");
  }
  if (!client.redirectUris.some((registered) => redirectUriMatches(parsed.data.redirect_uri, registered))) {
    throw new OAuthError("invalid_request", "The redirect URI is not registered for this client.");
  }
  const scopes = parseScopes(parsed.data.scope);
  validateResource(parsed.data.resource);
  return { ...parsed.data, scopes, client };
}

export async function authorizationErrorRedirect(
  input: Record<string, string | string[] | undefined>,
  error: OAuthError,
): Promise<string | undefined> {
  const clientId = singleAuthorizationValue(input.client_id);
  const redirectUri = singleAuthorizationValue(input.redirect_uri);
  if (!clientId || !redirectUri) {
    return undefined;
  }

  const client = await findOAuthClient(clientId);
  if (!client || !client.redirectUris.some((registered) => redirectUriMatches(redirectUri, registered))) {
    return undefined;
  }

  const stateValue = singleAuthorizationValue(input.state);
  const state = stateValue && stateValue.length <= 1024 ? stateValue : undefined;
  return authorizationRedirect(redirectUri, {
    error: error.code,
    error_description: error.message,
    ...(state ? { state } : {}),
  });
}

export async function approveAuthorizationRequest(
  userId: string,
  input: Record<string, string | string[] | undefined>,
): Promise<string> {
  const request = await validateAuthorizationRequest(input);
  const code = makeOpaqueToken("isj_code_");
  await insertOAuthAuthorizationCode({
    codeHash: hashToken(code),
    clientId: request.client_id,
    userId,
    redirectUri: request.redirect_uri,
    codeChallenge: request.code_challenge,
    scopes: request.scopes,
    resource: request.resource,
    expiresAt: new Date(Date.now() + authorizationCodeLifetimeMs),
  });
  return authorizationRedirect(request.redirect_uri, {
    code,
    ...(request.state ? { state: request.state } : {}),
  });
}

export async function denyAuthorizationRequest(
  input: Record<string, string | string[] | undefined>,
): Promise<string> {
  const request = await validateAuthorizationRequest(input);
  return authorizationRedirect(request.redirect_uri, {
    error: "access_denied",
    error_description: "The resource owner denied the request.",
    ...(request.state ? { state: request.state } : {}),
  });
}

export async function exchangeOAuthToken(form: URLSearchParams) {
  assertUniqueOAuthParameters(form);
  const grantType = form.get("grant_type");
  if (grantType === "authorization_code") {
    return exchangeAuthorizationCode(form);
  }
  if (grantType === "refresh_token") {
    return exchangeRefreshToken(form);
  }
  throw new OAuthError("unsupported_grant_type", "Supported grant types are authorization_code and refresh_token.");
}

export async function readOAuthFormRequest(request: Request): Promise<URLSearchParams> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/x-www-form-urlencoded")) {
    throw new OAuthError("invalid_request", "Content-Type must be application/x-www-form-urlencoded.");
  }
  const form = new URLSearchParams(await readBoundedOAuthBody(request));
  assertUniqueOAuthParameters(form);
  return form;
}

export async function readOAuthJsonRequest(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    throw new OAuthError("invalid_client_metadata", "Content-Type must be application/json.");
  }
  try {
    return JSON.parse(await readBoundedOAuthBody(request)) as unknown;
  } catch (error) {
    if (error instanceof OAuthError) {
      throw error;
    }
    throw new OAuthError("invalid_client_metadata", "The request body must contain valid JSON.");
  }
}

export function assertUniqueOAuthParameters(form: URLSearchParams): void {
  for (const name of new Set(form.keys())) {
    if (form.getAll(name).length > 1) {
      throw new OAuthError("invalid_request", `The ${name} parameter must not be repeated.`);
    }
  }
}

export async function registerOAuthClient(input: unknown): Promise<OAuthClientRecord> {
  const schema = z
    .object({
      client_name: z.string().trim().min(1).max(100).default("MCP client"),
      redirect_uris: z.array(z.string().max(2048)).min(1).max(10),
      grant_types: z
        .array(z.enum(["authorization_code", "refresh_token"]))
        .min(1)
        .default(["authorization_code", "refresh_token"]),
      response_types: z.array(z.literal("code")).min(1).default(["code"]),
      token_endpoint_auth_method: z.literal("none").default("none"),
      scope: z.string().trim().max(200).optional(),
    })
    .strip();
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new OAuthError("invalid_client_metadata", parsed.error.issues[0]?.message ?? "Invalid client metadata.");
  }
  for (const redirectUri of parsed.data.redirect_uris) {
    validateRedirectUri(redirectUri);
  }
  if (parsed.data.scope) {
    parseScopes(parsed.data.scope);
  }
  if (!parsed.data.grant_types.includes("authorization_code")) {
    throw new OAuthError("invalid_client_metadata", "authorization_code is required.");
  }
  return insertOAuthClient({
    clientId: `isj_client_${randomUUID().replaceAll("-", "")}`,
    clientName: parsed.data.client_name,
    redirectUris: [...new Set(parsed.data.redirect_uris)],
  });
}

export async function revokeOAuthToken(token: string, clientId: string): Promise<void> {
  const tokenHash = hashToken(token);
  if (token.startsWith("isj_refresh_")) {
    await revokeOAuthRefreshTokenByHash(tokenHash, clientId);
  } else {
    await revokeApiTokenByHash(tokenHash, clientId);
  }
}

function parseScopes(value: string): ApiScope[] {
  const requested = [...new Set(value.split(/\s+/).filter(Boolean))];
  if (!requested.length || requested.some((scope) => !apiScopes.includes(scope as ApiScope))) {
    throw new OAuthError("invalid_scope", `Scopes must be selected from: ${apiScopes.join(" ")}.`);
  }
  return requested as ApiScope[];
}

function validateResource(resource: string): void {
  const allowed = new Set([`${getAppUrl()}/mcp`, `${getAppUrl()}/api/v1`]);
  if (!allowed.has(resource)) {
    throw new OAuthError("invalid_target", "The requested resource is not supported.");
  }
}

function validateRedirectUri(value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OAuthError("invalid_redirect_uri", "Redirect URIs must be absolute URLs.");
  }
  if (url.hash || url.username || url.password) {
    throw new OAuthError("invalid_redirect_uri", "Redirect URIs cannot contain credentials or fragments.");
  }
  if (url.protocol === "https:") {
    return;
  }
  const loopback = new Set(["127.0.0.1", "[::1]", "::1", "localhost"]);
  if (url.protocol !== "http:" || !loopback.has(url.hostname)) {
    throw new OAuthError("invalid_redirect_uri", "Redirect URIs must use HTTPS, except for loopback clients.");
  }
}

function redirectUriMatches(requested: string, registered: string): boolean {
  if (requested === registered) {
    return true;
  }
  let requestedUrl: URL;
  let registeredUrl: URL;
  try {
    requestedUrl = new URL(requested);
    registeredUrl = new URL(registered);
  } catch {
    return false;
  }
  const loopback = new Set(["127.0.0.1", "[::1]", "localhost"]);
  return (
    loopback.has(requestedUrl.hostname) &&
    loopback.has(registeredUrl.hostname) &&
    requestedUrl.protocol === "http:" &&
    registeredUrl.protocol === "http:" &&
    requestedUrl.hostname === registeredUrl.hostname &&
    !requestedUrl.username &&
    !requestedUrl.password &&
    !requestedUrl.hash &&
    requestedUrl.pathname === registeredUrl.pathname &&
    requestedUrl.search === registeredUrl.search
  );
}

function flattenAuthorizationInput(
  input: Record<string, string | string[] | undefined>,
): Record<string, string | undefined> {
  const entries = Object.entries(input).map(([key, value]) => {
    if (Array.isArray(value)) {
      if (value.length !== 1) {
        throw new OAuthError("invalid_request", `The ${key} parameter must not be repeated.`);
      }
      return [key, value[0]] as const;
    }
    return [key, value] as const;
  });
  return Object.fromEntries(entries);
}

function singleAuthorizationValue(value: string | string[] | undefined): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  return Array.isArray(value) && value.length === 1 ? value[0] : undefined;
}

async function exchangeAuthorizationCode(form: URLSearchParams) {
  const code = requiredFormValue(form, "code");
  const clientId = requiredFormValue(form, "client_id");
  const redirectUri = form.get("redirect_uri")?.trim() || undefined;
  const verifier = requiredFormValue(form, "code_verifier");
  const requestedResource = form.get("resource")?.trim();
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
    throw new OAuthError("invalid_grant", "The PKCE code verifier is invalid.");
  }

  const client = await findOAuthClient(clientId);
  if (!client) {
    throw new OAuthError("invalid_client", "Unknown OAuth client.", 401);
  }

  const tokens = newTokenPair();
  const grant = await exchangeOAuthAuthorizationCode({
    codeHash: hashToken(code),
    clientId,
    clientName: client.clientName,
    redirectUri,
    codeChallenge: pkceChallenge(verifier),
    requestedResource: requestedResource || undefined,
    accessTokenHash: hashToken(tokens.accessToken),
    accessTokenPrefix: tokenDisplayPrefix(tokens.accessToken),
    accessExpiresAt: tokens.accessExpiresAt,
    refreshTokenHash: hashToken(tokens.refreshToken),
    refreshFamilyId: randomUUID(),
    refreshExpiresAt: tokens.refreshExpiresAt,
  });
  if (!grant) {
    throw new OAuthError("invalid_grant", "The authorization code is invalid or expired.");
  }
  return tokenResponse(tokens, grant.scopes, grant.resource);
}

async function exchangeRefreshToken(form: URLSearchParams) {
  const refreshToken = requiredFormValue(form, "refresh_token");
  const clientId = requiredFormValue(form, "client_id");
  const requestedScopes = form.get("scope") ? parseScopes(form.get("scope")!) : undefined;
  const requestedResource = form.get("resource")?.trim() || undefined;
  const tokens = newTokenPair();
  const current = await rotateOAuthRefreshToken({
    currentTokenHash: hashToken(refreshToken),
    clientId,
    requestedScopes,
    requestedResource,
    accessTokenHash: hashToken(tokens.accessToken),
    accessTokenPrefix: tokenDisplayPrefix(tokens.accessToken),
    accessExpiresAt: tokens.accessExpiresAt,
    refreshTokenHash: hashToken(tokens.refreshToken),
    refreshExpiresAt: tokens.refreshExpiresAt,
  });
  if (!current) {
    throw new OAuthError("invalid_grant", "The refresh token is invalid, expired, or already used.");
  }
  return tokenResponse(tokens, requestedScopes ?? current.scopes, current.resource);
}

function newTokenPair() {
  return {
    accessToken: makeOpaqueToken("isj_oauth_"),
    refreshToken: makeOpaqueToken("isj_refresh_"),
    accessExpiresAt: new Date(Date.now() + accessTokenLifetimeSeconds * 1000),
    refreshExpiresAt: new Date(Date.now() + refreshTokenLifetimeMs),
  };
}

function tokenResponse(
  tokens: ReturnType<typeof newTokenPair>,
  scopes: ApiScope[],
  resource: string,
) {
  return {
    access_token: tokens.accessToken,
    token_type: "Bearer",
    expires_in: accessTokenLifetimeSeconds,
    refresh_token: tokens.refreshToken,
    scope: scopes.join(" "),
    resource,
  };
}

function requiredFormValue(form: URLSearchParams, name: string): string {
  const value = form.get(name)?.trim();
  if (!value) {
    throw new OAuthError("invalid_request", `${name} is required.`);
  }
  return value;
}

function authorizationRedirect(redirectUri: string, values: Record<string, string>): string {
  const url = new URL(redirectUri);
  for (const [key, value] of Object.entries(values)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

async function readBoundedOAuthBody(request: Request): Promise<string> {
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(contentLength) && contentLength > maximumOAuthBodyBytes) {
    throw new OAuthError("invalid_request", "The OAuth request body is too large.", 413);
  }
  const text = await request.text();
  if (Buffer.byteLength(text, "utf8") > maximumOAuthBodyBytes) {
    throw new OAuthError("invalid_request", "The OAuth request body is too large.", 413);
  }
  return text;
}
