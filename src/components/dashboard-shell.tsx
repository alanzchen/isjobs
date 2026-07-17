import { FilePlus2 } from "lucide-react";

import { ActiveLink } from "@/components/active-link";
import { getDashboardNavigationItems } from "@/components/dashboard-navigation";
import { Badge } from "@/components/ui/badge";
import type { PublicUser } from "@/lib/db/types";
import { titleize } from "@/lib/utils";

export function DashboardShell({
  user,
  showModeration = false,
  children,
}: {
  user: PublicUser;
  showModeration?: boolean;
  children: React.ReactNode;
}) {
  const navigationItems = getDashboardNavigationItems(user, showModeration);

  return (
    <div className="grid min-h-[calc(100dvh-3.5rem)] w-full gap-4 px-4 py-4 sm:px-6 sm:py-5 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-6 lg:py-6">
      <aside className="hidden min-w-0 rounded-md border bg-card p-2 sm:block lg:sticky lg:top-4 lg:h-fit lg:p-3">
        <div className="hidden min-w-0 border-b pb-3 lg:block">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{user.name}</div>
          </div>
          <Badge variant="neutral" className="mt-2 shrink-0">
            {titleize(user.role)}
          </Badge>
        </div>
        <nav aria-label="Dashboard" className="flex min-w-0 items-center gap-2 lg:mt-3 lg:grid lg:gap-4">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto lg:grid lg:grid-cols-1 lg:overflow-visible">
            {navigationItems.map((item) => (
              <ActiveLink
                key={item.href}
                href={item.href}
                exact={item.exact}
                className="flex min-h-10 shrink-0 items-center gap-2 rounded-md px-2 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                activeClassName="bg-accent text-foreground"
              >
                <item.icon aria-hidden="true" className="h-4 w-4" />
                {item.label}
              </ActiveLink>
            ))}
          </div>
          <div className="shrink-0 lg:grid lg:gap-2 lg:border-t lg:pt-3">
            <ActiveLink
              href="/dashboard/jobs/new"
              className="flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-primary/30 bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90"
              activeClassName="ring-2 ring-ring ring-offset-2 ring-offset-background"
            >
              <FilePlus2 aria-hidden="true" className="h-4 w-4" />
              Post a public job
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
