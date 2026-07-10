"use client";

import Link from "next/link";
import { BriefcaseBusiness, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";

import { signOutAction } from "@/app/actions/auth";
import { ActiveLink } from "@/components/active-link";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import type { PublicUser } from "@/lib/db/types";

export function MobileSiteMenu({
  currentJobsHref,
  currentJobsLabel,
  user,
}: {
  currentJobsHref: string;
  currentJobsLabel: string;
  user?: PublicUser;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  return (
    <div className="sm:hidden">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="sm:hidden"
        aria-expanded={open}
        aria-controls="mobile-site-menu"
        aria-label="Open menu"
        onClick={() => setOpen(true)}
      >
        <Menu className="h-4 w-4" />
        Menu
      </Button>

      {open ? (
        <div className="fixed inset-0 z-50 sm:hidden">
          <button
            type="button"
            aria-label="Close menu backdrop"
            className="absolute inset-0 bg-foreground/20"
            onClick={() => setOpen(false)}
          />
          <aside
            id="mobile-site-menu"
            role="dialog"
            aria-modal="true"
            aria-label="Site menu"
            className="absolute right-0 top-0 flex h-full w-[min(20rem,calc(100vw-2rem))] flex-col border-l bg-background shadow-xl sm:hidden"
          >
            <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4">
              <Link href="/" className="flex items-center gap-2 text-sm font-semibold" onClick={() => setOpen(false)}>
                <BriefcaseBusiness className="h-4 w-4 text-primary" />
                IS Jobs
              </Link>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <nav aria-label="Mobile" className="grid gap-1 p-3">
              <MobileNavLink href={currentJobsHref} onNavigate={() => setOpen(false)}>
                {currentJobsLabel}
              </MobileNavLink>
              <MobileNavLink href="/seasons" exact onNavigate={() => setOpen(false)}>
                Past Seasons
              </MobileNavLink>
              {user ? (
                <MobileNavLink href="/dashboard" onNavigate={() => setOpen(false)}>
                  Dashboard
                </MobileNavLink>
              ) : (
                <Button asChild variant="outline" className="mt-2 w-full justify-start">
                  <Link href="/sign-in" onClick={() => setOpen(false)}>
                    Sign in
                  </Link>
                </Button>
              )}
            </nav>

            <div className="mt-auto grid gap-3 border-t p-3">
              {user ? (
                <div className="rounded-md border bg-card px-3 py-2">
                  <div className="truncate text-sm font-semibold">{user.name}</div>
                  <div className="truncate text-xs text-muted-foreground">{user.email}</div>
                  <form action={signOutAction} className="mt-3">
                    <Button variant="outline" size="sm" type="submit" className="w-full">
                      Sign out
                    </Button>
                  </form>
                </div>
              ) : null}
              <div className="flex items-center justify-between rounded-md border px-3 py-2">
                <span className="text-sm font-medium">Theme</span>
                <ThemeToggle />
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  );
}

function MobileNavLink({
  href,
  children,
  exact,
  onNavigate,
}: {
  href: string;
  children: React.ReactNode;
  exact?: boolean;
  onNavigate: () => void;
}) {
  return (
    <ActiveLink
      href={href}
      exact={exact}
      className="flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground"
      activeClassName="bg-accent text-foreground"
      onClick={onNavigate}
    >
      {children}
    </ActiveLink>
  );
}
