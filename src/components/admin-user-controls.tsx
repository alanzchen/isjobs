"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import {
  grantSeasonModeratorAction,
  reactivateAdminUserAction,
  revokeAdminUserSessionsAction,
  revokeSeasonModeratorAction,
  suspendAdminUserAction,
  updateAdminUserAction,
} from "@/app/actions/admin-users";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  initialAdminUserActionState,
  type AdminUserActionState,
} from "@/lib/admin-user-action-state";
import type { AdminUserRecord, SeasonRecord } from "@/lib/db/types";
import { userRoles } from "@/lib/domain-values";
import { titleize } from "@/lib/utils";

export function AdminUserProfileForm({ user }: { user: AdminUserRecord }) {
  const [state, formAction] = useActionState(updateAdminUserAction, initialAdminUserActionState);
  return (
    <form action={formAction} className="grid gap-4 rounded-md border bg-card p-4 sm:p-5">
      <input type="hidden" name="targetUserId" value={user.id} />
      <input type="hidden" name="expectedUpdatedAt" value={user.updatedAt} />
      <ActionFeedback state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="admin-display-name">Display name</Label>
          <Input
            id="admin-display-name"
            name="name"
            defaultValue={user.name}
            minLength={2}
            maxLength={100}
            required
            aria-invalid={Boolean(state.fieldErrors.name)}
            aria-describedby={state.fieldErrors.name ? "admin-display-name-error" : undefined}
          />
          {state.fieldErrors.name ? (
            <p id="admin-display-name-error" className="text-xs text-destructive">
              {state.fieldErrors.name}
            </p>
          ) : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="admin-user-role">Role</Label>
          <Select
            id="admin-user-role"
            name="role"
            defaultValue={user.role}
            aria-invalid={Boolean(state.fieldErrors.role)}
          >
            {userRoles.map((role) => (
              <option key={role} value={role}>
                {titleize(role)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      <SubmitButton label="Save account" pendingLabel="Saving…" />
    </form>
  );
}

export function AdminUserAccessControls({ user }: { user: AdminUserRecord }) {
  return (
    <div className="grid gap-3 rounded-md border bg-card p-4 sm:grid-cols-2 sm:p-5">
      <AccessForm
        action={user.suspendedAt ? reactivateAdminUserAction : suspendAdminUserAction}
        user={user}
        label={user.suspendedAt ? "Reactivate account" : "Suspend account"}
        description={
          user.suspendedAt
            ? "Allow this person to sign in again. Previously revoked sessions and tokens stay revoked."
            : "Block sign-in and revoke browser sessions, personal tokens, and OAuth grants."
        }
        destructive={!user.suspendedAt}
      />
      <AccessForm
        action={revokeAdminUserSessionsAction}
        user={user}
        label="Revoke browser sessions"
        description="Sign this account out on every browser without changing API or OAuth tokens."
      />
    </div>
  );
}

export function AdminSeasonModeratorControls({
  user,
  seasons,
}: {
  user: AdminUserRecord;
  seasons: SeasonRecord[];
}) {
  const grantedIds = new Set(user.seasonModeratorGrants.map((grant) => grant.seasonId));
  const available = seasons.filter((season) => !grantedIds.has(season.id));
  return (
    <div className="grid gap-4 rounded-md border bg-card p-4 sm:p-5">
      <div className="grid gap-2">
        {user.seasonModeratorGrants.map((grant) => (
          <SeasonGrantForm
            key={grant.seasonId}
            action={revokeSeasonModeratorAction}
            targetUserId={user.id}
            seasonId={grant.seasonId}
            label={grant.seasonName}
            submitLabel="Remove"
          />
        ))}
        {user.seasonModeratorGrants.length === 0 ? (
          <p className="text-sm text-muted-foreground">No season-specific moderator grants.</p>
        ) : null}
      </div>
      {available.length > 0 ? (
        <GrantSeasonForm targetUserId={user.id} seasons={available} />
      ) : null}
    </div>
  );
}

function AccessForm({
  action,
  user,
  label,
  description,
  destructive = false,
}: {
  action: (state: AdminUserActionState, formData: FormData) => Promise<AdminUserActionState>;
  user: AdminUserRecord;
  label: string;
  description: string;
  destructive?: boolean;
}) {
  const [state, formAction] = useActionState(action, initialAdminUserActionState);
  return (
    <form action={formAction} className="grid content-between gap-3 rounded-md border bg-background p-3">
      <input type="hidden" name="targetUserId" value={user.id} />
      <input type="hidden" name="expectedUpdatedAt" value={user.updatedAt} />
      <div>
        <h3 className="text-sm font-semibold">{label}</h3>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
      <ActionFeedback state={state} />
      <SubmitButton label={label} pendingLabel="Working…" destructive={destructive} />
    </form>
  );
}

function GrantSeasonForm({ targetUserId, seasons }: { targetUserId: string; seasons: SeasonRecord[] }) {
  const [state, formAction] = useActionState(grantSeasonModeratorAction, initialAdminUserActionState);
  return (
    <form action={formAction} className="grid gap-3 border-t pt-4 sm:grid-cols-[1fr_auto] sm:items-end">
      <input type="hidden" name="targetUserId" value={targetUserId} />
      <div className="grid gap-2">
        <Label htmlFor="grant-season">Add season grant</Label>
        <Select id="grant-season" name="seasonId" required defaultValue="">
          <option value="" disabled>Select a season</option>
          {seasons.map((season) => (
            <option key={season.id} value={season.id}>{season.name}</option>
          ))}
        </Select>
        <ActionFeedback state={state} />
      </div>
      <SubmitButton label="Grant access" pendingLabel="Granting…" />
    </form>
  );
}

function SeasonGrantForm({
  action,
  targetUserId,
  seasonId,
  label,
  submitLabel,
}: {
  action: (state: AdminUserActionState, formData: FormData) => Promise<AdminUserActionState>;
  targetUserId: string;
  seasonId: string;
  label: string;
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, initialAdminUserActionState);
  return (
    <form action={formAction} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-3">
      <input type="hidden" name="targetUserId" value={targetUserId} />
      <input type="hidden" name="seasonId" value={seasonId} />
      <div>
        <div className="text-sm font-medium">{label}</div>
        <ActionFeedback state={state} />
      </div>
      <SubmitButton label={submitLabel} pendingLabel="Removing…" variant="outline" />
    </form>
  );
}

function ActionFeedback({ state }: { state: AdminUserActionState }) {
  return state.message ? (
    <p
      role={state.status === "error" ? "alert" : "status"}
      className={state.status === "error" ? "text-xs text-destructive" : "text-xs text-emerald-700 dark:text-emerald-300"}
    >
      {state.message}
    </p>
  ) : null;
}

function SubmitButton({
  label,
  pendingLabel,
  destructive = false,
  variant,
}: {
  label: string;
  pendingLabel: string;
  destructive?: boolean;
  variant?: "outline";
}) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      className="w-fit"
      variant={destructive ? "destructive" : variant}
      disabled={pending}
      aria-disabled={pending}
    >
      {pending ? pendingLabel : label}
    </Button>
  );
}
