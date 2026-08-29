"use client";

import * as Dialog from "@radix-ui/react-dialog";
import {
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  FilePlus2,
  FileText,
  Layers3,
  LogOut,
  Moon,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef } from "react";

import { signOutAction } from "@/app/actions/auth";
import { ActiveLink } from "@/components/active-link";
import { getDashboardNavigationItems } from "@/components/dashboard-navigation";
import type { MobileSiteMenuProps } from "@/components/mobile-site-menu";
import {
  ModerationAttentionBadge,
  moderationAttentionLabel,
} from "@/components/moderation-attention-badge";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { titleize } from "@/lib/utils";

type MobileSiteMenuDialogProps = MobileSiteMenuProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function MobileSiteMenuDialog({
  currentJobsHref,
  currentJobsLabel,
  moderationAttentionCount = 0,
  onOpenChange,
  open,
  showModeration = false,
  user,
}: MobileSiteMenuDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const workspaceItems = user ? getDashboardNavigationItems(user, showModeration) : [];

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-background/75 md:hidden" />
        <Dialog.Content
          id="mobile-site-menu"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButtonRef.current?.focus();
          }}
          className="fixed right-0 top-0 z-50 flex h-dvh w-[min(20rem,calc(100vw-2rem))] flex-col overflow-y-auto border-l bg-background shadow-xl md:hidden"
        >
          <Dialog.Title className="sr-only">Site menu</Dialog.Title>
          <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4">
            <Link
              href="/"
              className="flex items-center gap-2 text-sm font-semibold"
              onClick={() => onOpenChange(false)}
            >
              <BriefcaseBusiness aria-hidden="true" className="h-4 w-4 text-primary" />
              IS Jobs
            </Link>
            <Dialog.Close asChild>
              <Button
                ref={closeButtonRef}
                type="button"
                variant="ghost"
                size="sm"
                className="h-11 w-11 px-0"
                aria-label="Close menu"
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </Button>
            </Dialog.Close>
          </div>

          {user ? (
            <>
              <div className="flex min-w-0 items-center gap-3 border-b px-4 py-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                  <UserRound aria-hidden="true" className="h-6 w-6" />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{user.name}</div>
                  <div className="mt-0.5 text-sm text-muted-foreground">{titleize(user.role)}</div>
                </div>
              </div>

              <nav aria-label="Workspace" className="grid gap-1 border-b p-3">
                <div className="px-3 pb-1 text-xs font-medium text-muted-foreground">Workspace</div>
                {workspaceItems.map((item) => (
                  <MobileNavLink
                    key={item.href}
                    href={item.href}
                    exact={item.exact}
                    icon={item.icon}
                    attentionCount={
                      item.href === "/moderation/jobs"
                        ? moderationAttentionCount
                        : 0
                    }
                    onNavigate={() => onOpenChange(false)}
                  >
                    {item.label}
                  </MobileNavLink>
                ))}
                <Button asChild className="mt-2 min-h-11 w-full">
                  <Link href="/dashboard/jobs/new" onClick={() => onOpenChange(false)}>
                    <FilePlus2 aria-hidden="true" className="h-4 w-4" />
                    Post a public job
                  </Link>
                </Button>
              </nav>
            </>
          ) : null}

          <nav aria-label="Site" className="grid gap-1 border-b p-3">
            <div className="px-3 pb-1 text-xs font-medium text-muted-foreground">Site</div>
            <MobileNavLink
              href={currentJobsHref}
              icon={CalendarDays}
              onNavigate={() => onOpenChange(false)}
            >
              {currentJobsLabel}
            </MobileNavLink>
            <MobileNavLink
              href="/universities"
              icon={Building2}
              onNavigate={() => onOpenChange(false)}
            >
              Universities
            </MobileNavLink>
            <MobileNavLink
              href="/seasons"
              exact
              icon={Layers3}
              onNavigate={() => onOpenChange(false)}
            >
              Seasons
            </MobileNavLink>
            <MobileNavLink
              href="/docs"
              exact
              icon={FileText}
              onNavigate={() => onOpenChange(false)}
            >
              Docs
            </MobileNavLink>
            {!user ? (
              <Button asChild variant="outline" className="mt-2 min-h-11 w-full justify-start">
                <Link href="/sign-in" onClick={() => onOpenChange(false)}>
                  Sign in
                </Link>
              </Button>
            ) : null}
          </nav>

          <div className="mt-auto grid gap-1 p-3">
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-md px-3">
              <span className="flex items-center gap-3 text-sm font-medium">
                <Moon aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                Theme
              </span>
              <span className="[&>button]:h-11">
                <ThemeToggle showCurrentTheme />
              </span>
            </div>
            {user ? (
              <form action={signOutAction}>
                <Button variant="ghost" type="submit" className="h-11 w-full justify-start px-3">
                  <LogOut aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
                  Sign out
                </Button>
              </form>
            ) : null}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MobileNavLink({
  href,
  children,
  exact,
  icon: Icon,
  attentionCount = 0,
  onNavigate,
}: {
  href: string;
  children: React.ReactNode;
  exact?: boolean;
  icon?: LucideIcon;
  attentionCount?: number;
  onNavigate: () => void;
}) {
  const label = typeof children === "string" ? children : "";
  return (
    <ActiveLink
      href={href}
      ariaLabel={
        label ? moderationAttentionLabel(label, attentionCount) : undefined
      }
      exact={exact}
      className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
      activeClassName="bg-accent text-foreground"
      onClick={onNavigate}
    >
      {Icon ? <Icon aria-hidden="true" className="h-4 w-4 shrink-0" /> : null}
      {children}
      <ModerationAttentionBadge count={attentionCount} className="ml-auto" />
    </ActiveLink>
  );
}
