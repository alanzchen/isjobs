"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { Button } from "@/components/ui/button";
import { useSiteHeaderState } from "@/components/site-header-state";
import type { PublicUser } from "@/lib/db/types";

let mobileSiteMenuDialogPromise:
  | Promise<typeof import("@/components/mobile-site-menu-dialog")>
  | undefined;
let MobileSiteMenuDialogComponent:
  | typeof import("@/components/mobile-site-menu-dialog").MobileSiteMenuDialog
  | undefined;
let mobileSiteMenuDialogLoaded = false;
const mobileSiteMenuDialogListeners = new Set<() => void>();

function loadMobileSiteMenuDialog() {
  if (!mobileSiteMenuDialogPromise) {
    mobileSiteMenuDialogPromise = import("@/components/mobile-site-menu-dialog").then(
      (module) => {
        MobileSiteMenuDialogComponent = module.MobileSiteMenuDialog;
        mobileSiteMenuDialogLoaded = true;
        for (const listener of mobileSiteMenuDialogListeners) listener();
        return module;
      },
      (error: unknown) => {
        mobileSiteMenuDialogPromise = undefined;
        throw error;
      },
    );
  }
  return mobileSiteMenuDialogPromise;
}

function preloadMobileSiteMenuDialog() {
  void loadMobileSiteMenuDialog().catch(() => undefined);
}

const mobileViewportQuery = "(max-width: 767px)";
const mobileMenuPreloadTimeoutMs = 1_000;
const subscribeToMobileSiteMenuDialog = (listener: () => void) => {
  mobileSiteMenuDialogListeners.add(listener);
  return () => mobileSiteMenuDialogListeners.delete(listener);
};
const getMobileSiteMenuDialogSnapshot = () => mobileSiteMenuDialogLoaded;
const getServerMobileSiteMenuDialogSnapshot = () => false;

export type MobileSiteMenuProps = {
  currentJobsHref: string;
  currentJobsLabel: string;
  moderationAttentionCount?: number;
  showModeration?: boolean;
  user?: PublicUser;
};

export function MobileSiteMenu() {
  const props = useSiteHeaderState();
  const dialogReady = useSyncExternalStore(
    subscribeToMobileSiteMenuDialog,
    getMobileSiteMenuDialogSnapshot,
    getServerMobileSiteMenuDialogSnapshot,
  );
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const isMobileViewport =
      typeof window.matchMedia !== "function" || window.matchMedia(mobileViewportQuery).matches;

    if (!isMobileViewport) {
      return;
    }

    if (typeof window.requestIdleCallback === "function") {
      const idleCallbackId = window.requestIdleCallback(
        preloadMobileSiteMenuDialog,
        { timeout: mobileMenuPreloadTimeoutMs },
      );

      return () => window.cancelIdleCallback?.(idleCallbackId);
    }

    const timeoutId = window.setTimeout(preloadMobileSiteMenuDialog, 0);
    return () => window.clearTimeout(timeoutId);
  }, []);

  function handleOpenChange(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen) {
      queueMicrotask(() => triggerRef.current?.focus());
    }
  }

  if (!dialogReady) {
    return <MobileSiteMenuFallback onOpenChange={setOpen} />;
  }

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        size="sm"
        className="h-11 md:hidden"
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? "mobile-site-menu" : undefined}
        disabled={open}
        onClick={() => setOpen(true)}
        onFocus={preloadMobileSiteMenuDialog}
        onPointerDown={preloadMobileSiteMenuDialog}
        onPointerEnter={preloadMobileSiteMenuDialog}
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
        Menu
      </Button>

      {open && MobileSiteMenuDialogComponent ? (
        <MobileSiteMenuDialogComponent {...props} open onOpenChange={handleOpenChange} />
      ) : null}
    </>
  );
}

function MobileSiteMenuFallback({
  onOpenChange,
}: {
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <details
      className="relative md:hidden"
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
    >
      <summary
        className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-md border px-3 text-sm font-medium [&::-webkit-details-marker]:hidden"
        onFocus={preloadMobileSiteMenuDialog}
        onPointerDown={preloadMobileSiteMenuDialog}
        onPointerEnter={preloadMobileSiteMenuDialog}
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
        Menu
      </summary>
      <nav
        aria-label="Mobile public navigation"
        className="absolute right-0 top-12 z-50 grid min-w-40 gap-1 rounded-md border bg-background p-2 text-sm shadow-lg"
      >
        <Link href="/jobs" className="rounded-sm px-3 py-2 hover:bg-accent">Jobs</Link>
        <Link href="/universities" className="rounded-sm px-3 py-2 hover:bg-accent">Universities</Link>
        <Link href="/seasons" className="rounded-sm px-3 py-2 hover:bg-accent">Seasons</Link>
        <Link href="/docs" className="rounded-sm px-3 py-2 hover:bg-accent">Docs</Link>
        <Link href="/sign-in" className="rounded-sm px-3 py-2 hover:bg-accent">Sign in</Link>
      </nav>
    </details>
  );
}
