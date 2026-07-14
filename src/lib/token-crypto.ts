import { createHash, randomBytes } from "node:crypto";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function makeOpaqueToken(prefix: "isj_pat_" | "isj_oauth_" | "isj_refresh_" | "isj_code_"): string {
  return `${prefix}${randomBytes(32).toString("base64url")}`;
}

export function tokenDisplayPrefix(token: string): string {
  return token.slice(0, 16);
}

export function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}
