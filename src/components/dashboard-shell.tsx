import {
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  ShieldCheck,
  TableProperties,
  UserRound,
  UsersRound,
} from "lucide-react";

import { ActiveLink } from "@/components/active-link";
import { Badge } from "@/components/ui/badge";
import { canModerateJobs } from "@/lib/domain";
import type { PublicUser } from "@/lib/db/types";

const viewItems = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/tracker", label: "Tracker", icon: ClipboardList },
  { href: "/dashboard/submissions", label: "Submissions", icon: TableProperties },
  { href: "/dashboard/settings", label: "Account", icon: UserRound },
];

export function DashboardShell({
  user,
  showModeration = false,
  children,
}: {
  user: PublicUser;
  showModeration?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="grid w-full gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 lg:py-6">
      <aside className="rounded-md border bg-card p-3 lg:sticky lg:top-4 lg:h-fit">
        <div className="flex min-w-0 items-start justify-between gap-3 border-b pb-3 lg:block">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{user.name}</div>
          </div>
          <Badge variant="neutral" className="shrink-0 lg:mt-2">
            {user.role.replaceAll("_", " ")}
          </Badge>
        </div>
        <nav aria-label="Dashboard" className="mt-3 grid gap-4">
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
            {viewItems.map((item) => (
              <ActiveLink
                key={item.href}
                href={item.href}
                exact={item.href === "/dashboard"}
                className="flex min-h-10 items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                activeClassName="bg-accent text-foreground"
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </ActiveLink>
            ))}
            {canModerateJobs(user.role) || showModeration ? (
              <ActiveLink
                href="/moderation/jobs"
                className="flex min-h-10 items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                activeClassName="bg-accent text-foreground"
              >
                <ShieldCheck className="h-4 w-4" />
                Moderation
              </ActiveLink>
            ) : null}
            {user.role === "admin" ? (
              <ActiveLink
                href="/admin/users"
                className="flex min-h-10 items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                activeClassName="bg-accent text-foreground"
              >
                <UsersRound className="h-4 w-4" />
                User admin
              </ActiveLink>
            ) : null}
          </div>
          <div className="grid gap-2 border-t pt-3">
            <ActiveLink
              href="/dashboard/jobs/new"
              className="flex min-h-10 items-center justify-center gap-2 rounded-md border border-primary/30 bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
              activeClassName="ring-2 ring-ring ring-offset-2 ring-offset-background"
            >
              <FilePlus2 className="h-4 w-4" />
              Submit job
            </ActiveLink>
          </div>
        </nav>
      </aside>
      <main id="main-content" className="min-w-0" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
