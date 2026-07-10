import { compare, hash } from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";

import {
  createSession,
  createUser,
  deleteSession,
  findUserByEmail,
  findUserBySessionTokenHash,
  userHasSeasonModeratorGrant,
} from "@/lib/db/queries";
import type { PublicUser } from "@/lib/db/types";
import { canModerateJobs, safeReturnTo } from "@/lib/domain";

const sessionCookieName = "isjobs_session";
const sessionMaxAgeSeconds = 60 * 60 * 24 * 30;
const dummyPasswordHash = "$2b$12$9VT8yylb5.FM9UoV4gunaeHwFXMnKcNd/ib8EFmiobmxDtBPwvtwO";

export async function getCurrentUser(): Promise<PublicUser | undefined> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (!token) {
    return undefined;
  }
  return findUserBySessionTokenHash(hashToken(token));
}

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

export async function registerWithPassword({
  name,
  email,
  password,
}: {
  name: string;
  email: string;
  password: string;
}): Promise<PublicUser> {
  const existing = await findUserByEmail(email);
  if (existing) {
    throw new Error("An account with that email already exists");
  }
  const user = await createUser({
    name: name.trim(),
    email: email.trim().toLowerCase(),
    passwordHash: await hash(password, 12),
  });
  await issueSession(user.id);
  return user;
}

export async function signInWithPassword(email: string, password: string): Promise<PublicUser> {
  const user = await findUserByEmail(email.trim().toLowerCase());
  const passwordMatches = await compare(password, user?.passwordHash ?? dummyPasswordHash);
  if (!user || !passwordMatches) {
    throw new Error("Invalid email or password");
  }
  await issueSession(user.id);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function signOut(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(sessionCookieName)?.value;
  if (token) {
    await deleteSession(hashToken(token));
  }
  cookieStore.delete(sessionCookieName);
}

async function issueSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + sessionMaxAgeSeconds * 1000);
  await createSession({
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });
  const cookieStore = await cookies();
  cookieStore.set(sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionMaxAgeSeconds,
  });
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
