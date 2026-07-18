import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";

import {
  AdminSeasonModeratorControls,
  AdminUserAccessControls,
  AdminUserProfileForm,
} from "@/components/admin-user-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requirePageAdmin } from "@/lib/auth";
import { getAdminUserById, listSeasons } from "@/lib/db/queries";
import { uuidSchema } from "@/lib/domain";
import { titleize } from "@/lib/utils";

export const metadata: Metadata = { title: "Manage user account" };

export default async function AdminUserPage({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const [actor, { id }] = await Promise.all([
    requirePageAdmin("/admin/users"),
    params,
  ]);
  const parsedId = uuidSchema.safeParse(id);
  if (!parsedId.success) notFound();
  const [user, seasons] = await Promise.all([
    getAdminUserById(parsedId.data),
    listSeasons(),
  ]);
  if (!user) notFound();
  const isSelf = user.id === actor.id;

  return (
    <div className="grid gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2"><Link href="/admin/users">← All users</Link></Button>
          <h1 className="text-2xl font-semibold sm:text-3xl">{user.name}</h1>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{user.id}</p>
        </div>
        <div className="flex gap-2"><Badge variant="neutral">{titleize(user.role)}</Badge><Badge variant={user.suspendedAt ? "warning" : "success"}>{user.suspendedAt ? "Suspended" : "Active"}</Badge></div>
      </div>

      <section aria-labelledby="account-summary-heading" className="rounded-md border bg-card p-4 sm:p-5">
        <h2 id="account-summary-heading" className="font-semibold">Account summary</h2>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <Summary label="Sign-in methods" value={[user.hasPasskey ? "Passkey" : "", user.passwordUsername ? `Password (@${user.passwordUsername})` : ""].filter(Boolean).join(" + ") || "None"} />
          <Summary label="Created" value={formatTimestamp(user.createdAt)} />
          <Summary label="Last account update" value={formatTimestamp(user.updatedAt)} />
          <Summary label="Suspended" value={user.suspendedAt ? formatTimestamp(user.suspendedAt) : "No"} />
        </dl>
      </section>

      {isSelf ? (
        <section className="rounded-md border bg-card p-4 sm:p-5">
          <h2 className="font-semibold">Your administrator account</h2>
          <p className="mt-1 text-sm text-muted-foreground">Self role and access changes are disabled to prevent administrator lockout.</p>
          <Button asChild className="mt-3" variant="outline"><Link href="/dashboard/settings">Open account settings</Link></Button>
        </section>
      ) : (
        <>
          <section aria-labelledby="profile-role-heading" className="grid gap-3">
            <div><h2 id="profile-role-heading" className="text-xl font-semibold">Profile and role</h2><p className="mt-1 text-sm text-muted-foreground">Role changes take effect on the account’s next authorized request.</p></div>
            <AdminUserProfileForm key={user.updatedAt} user={user} />
          </section>
          <section aria-labelledby="access-heading" className="grid gap-3">
            <div><h2 id="access-heading" className="text-xl font-semibold">Account access</h2><p className="mt-1 text-sm text-muted-foreground">Suspension preserves credentials and private data while revoking active access.</p></div>
            <AdminUserAccessControls key={`${user.updatedAt}-${user.suspendedAt}`} user={user} />
          </section>
          <section aria-labelledby="season-grants-heading" className="grid gap-3">
            <div><h2 id="season-grants-heading" className="text-xl font-semibold">Season moderator grants</h2><p className="mt-1 text-sm text-muted-foreground">These grants authorize job management only within selected seasons. Global moderators and admins already cover every season.</p></div>
            <AdminSeasonModeratorControls key={user.seasonModeratorGrants.map((grant) => grant.seasonId).join("-")} user={user} seasons={seasons} />
          </section>
        </>
      )}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-xs font-semibold uppercase text-muted-foreground">{label}</dt><dd className="mt-1">{value}</dd></div>;
}

function formatTimestamp(value: string): string {
  return `${new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(value))} UTC`;
}
