"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { BriefcaseBusiness, Menu, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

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
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="sm:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
          Menu
        </Button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-foreground/20 sm:hidden" />
        <Dialog.Content
          id="mobile-site-menu"
          aria-describedby={undefined}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            closeButtonRef.current?.focus();
          }}
          className="fixed right-0 top-0 z-50 flex h-dvh w-[min(20rem,calc(100vw-2rem))] flex-col border-l bg-background shadow-xl sm:hidden"
        >
          <Dialog.Title className="sr-only">Site menu</Dialog.Title>
          <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4">
            <Link href="/" className="flex items-center gap-2 text-sm font-semibold" onClick={() => setOpen(false)}>
              <BriefcaseBusiness className="h-4 w-4 text-primary" />
              IS Jobs
            </Link>
            <Dialog.Close asChild>
              <Button ref={closeButtonRef} type="button" variant="ghost" size="sm" aria-label="Close menu">
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>

          <nav aria-label="Mobile" className="grid gap-1 p-3">
            <MobileNavLink href={currentJobsHref} onNavigate={() => setOpen(false)}>
              {currentJobsLabel}
            </MobileNavLink>
            <MobileNavLink href="/seasons" exact onNavigate={() => setOpen(false)}>
              Seasons
            </MobileNavLink>
            <MobileNavLink href="/docs" exact onNavigate={() => setOpen(false)}>
              Docs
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
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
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
