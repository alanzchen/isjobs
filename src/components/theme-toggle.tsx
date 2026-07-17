"use client";

import { ChevronRight, Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme-provider";

export function ThemeToggle({ showCurrentTheme = false }: { showCurrentTheme?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(subscribeToHydration, getClientSnapshot, getServerSnapshot);

  const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
  const label = mounted ? `Switch to ${nextTheme} theme` : "Change color theme";

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={showCurrentTheme ? "min-w-20 justify-between px-2" : undefined}
      aria-label={label}
      disabled={!mounted}
      onClick={() => setTheme(nextTheme)}
    >
      {showCurrentTheme ? (
        <>
          <span>{mounted ? (resolvedTheme === "dark" ? "Dark" : "Light") : "Theme"}</span>
          <ChevronRight aria-hidden="true" className="h-4 w-4" />
        </>
      ) : (
        <>
          <Sun aria-hidden="true" className="h-4 w-4 dark:hidden" />
          <Moon aria-hidden="true" className="hidden h-4 w-4 dark:block" />
        </>
      )}
    </Button>
  );
}

function subscribeToHydration() {
  return () => undefined;
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}
