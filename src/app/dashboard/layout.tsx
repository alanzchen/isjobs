import { Suspense } from "react";

import { DashboardShell } from "@/components/dashboard-shell";
import { requirePageUser } from "@/lib/auth";
import { userHasSeasonModeratorGrant } from "@/lib/db/queries";
import { canModerateJobs } from "@/lib/domain";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <AuthenticatedDashboardLayout>{children}</AuthenticatedDashboardLayout>
    </Suspense>
  );
}

async function AuthenticatedDashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageUser("/dashboard");
  const showModeration =
    canModerateJobs(user.role) || (await userHasSeasonModeratorGrant(user.id));
  return (
    <DashboardShell user={user} showModeration={showModeration}>
      {children}
    </DashboardShell>
  );
}

function DashboardFallback() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-7xl px-4 py-6 text-sm text-muted-foreground sm:px-6"
    >
      Loading your dashboard…
    </main>
  );
}
