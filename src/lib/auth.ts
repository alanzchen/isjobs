import { randomBytes } from "node:crypto";

import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";

import {
  createSession,
  deleteSession,
  findUserBySessionTokenHash,
  userHasSeasonModeratorGrant,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { canManageUsers, canModerateJobs, safeReturnTo } from "@/lib/domain";
import { hashToken } from "@/lib/token-crypto";

const sessionCookieName = "isjobs_session";
const sessionMaxAgeSeconds = 60 * 60 * 24 * 30;

async function getCurrentUserForRequest(): Promise<PublicUser | undefined> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) {
    return undefined;
  }
  return findUserBySessionTokenHash(hashToken(token));
}

export const getCurrentUser = cache(getCurrentUserForRequest);

export async function requireUser(): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("You must sign in to continue");
  }
  return user;
}

export async function requirePageUser(returnTo = "/dashboard"): Promise<PublicUser> {
  const user = await getCurrentUser();
  if (!user) {
    const destination = safeReturnTo(returnTo);
    redirect(`/sign-in?returnTo=${encodeURIComponent(destination)}`);
  }
  return user;
}

export async function requireModerator(): Promise<PublicUser> {
  const user = await requireUser();
  if (!canModerateJobs(user.role) && !(await userHasSeasonModeratorGrant(user.id))) {
    throw new Error("You do not have permission to moderate jobs");
  }
  return user;
}

export async function requirePageModerator(returnTo = "/moderation/jobs"): Promise<PublicUser> {
  const user = await requirePageUser(returnTo);
  if (!canModerateJobs(user.role) && !(await userHasSeasonModeratorGrant(user.id))) {
    notFound();
  }
  return user;
}

export async function requireAdmin(): Promise<PublicUser> {
  const user = await requireUser();
  if (!canManageUsers(user.role)) {
    throw new Error("You do not have permission to manage user accounts");
  }
  return user;
}

export async function requirePageAdmin(returnTo = "/admin/users"): Promise<PublicUser> {
  const user = await requirePageUser(returnTo);
  if (!canManageUsers(user.role)) {
    notFound();
  }
  return user;
}

export async function signOut(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) {
    await deleteSession(hashToken(token));
  }
  cookieStore.delete(sessionCookieName);
}

export async function issueSession(
  userId: string,
  expectedAuthGeneration?: number,
): Promise<boolean> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionMaxAgeSeconds * 1000);
  const created = await createSession({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
    expectedAuthGeneration,
  });
  if (!created) {
    return false;
  }
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionMaxAgeSeconds,
  });
  return true;
}
