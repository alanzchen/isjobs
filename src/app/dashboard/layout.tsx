import { redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard-shell";
import { getCurrentUser } from "@/lib/auth";
import { userHasSeasonModeratorGrant } from "@/lib/db/queries";
import { canModerateJobs } from "@/lib/domain";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/sign-in?returnTo=/dashboard");
  }
  const showModeration =
    canModerateJobs(user.role) || (await userHasSeasonModeratorGrant(user.id));
  return (
    <DashboardShell user={user} showModeration={showModeration}>
      {children}
    </DashboardShell>
  );
}
