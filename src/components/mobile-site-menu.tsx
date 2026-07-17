"use client";

import { Menu } from "lucide-react";
import { lazy, Suspense, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import type { PublicUser } from "@/lib/db/types";

let mobileSiteMenuDialogPromise:
  | Promise<typeof import("@/components/mobile-site-menu-dialog")>
  | undefined;

function loadMobileSiteMenuDialog() {
  mobileSiteMenuDialogPromise ??= import("@/components/mobile-site-menu-dialog");
  return mobileSiteMenuDialogPromise;
}

const LazyMobileSiteMenuDialog = lazy(() =>
  loadMobileSiteMenuDialog().then((module) => ({
    default: module.MobileSiteMenuDialog,
  })),
);

export type MobileSiteMenuProps = {
  currentJobsHref: string;
  currentJobsLabel: string;
  showModeration?: boolean;
  user?: PublicUser;
};

export function MobileSiteMenu(props: MobileSiteMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      queueMicrotask(() => triggerRef.current?.focus());
    }
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-11 sm:hidden"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "mobile-site-menu" : undefined}
        disabled={open}
        onClick={() => setOpen(true)}
        onFocus={() => void loadMobileSiteMenuDialog()}
        onPointerEnter={() => void loadMobileSiteMenuDialog()}
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
        Menu
      </Button>

      {open ? (
        <Suspense fallback={<MobileSiteMenuLoading />}>
          <LazyMobileSiteMenuDialog {...props} open onOpenChange={handleOpenChange} />
        </Suspense>
      ) : null}
    </>
  );
}

function MobileSiteMenuLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-4 top-16 z-50 rounded-md border bg-background px-3 py-2 text-sm shadow-md sm:hidden"
    >
      Opening menu…
    </div>
  );
}
