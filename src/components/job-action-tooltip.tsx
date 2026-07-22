import { cn } from "@/lib/utils";

export const jobActionControlClassName =
  "relative h-9 w-9 shrink-0 px-0 focus-visible:z-10";

export function JobActionTooltip({
  align = "center",
  id,
  label,
}: {
  align?: "center" | "right";
  id: string;
  label: string;
}) {
  return (
    <span
      id={id}
      role="tooltip"
      className={cn(
        "pointer-events-none invisible absolute bottom-full z-30 mb-2 whitespace-nowrap rounded-md bg-foreground px-2 py-1.5 text-xs font-medium leading-none text-background opacity-0 shadow-md transition-opacity group-hover/action:visible group-hover/action:opacity-100 group-focus-within/action:visible group-focus-within/action:opacity-100",
        align === "right" ? "right-0" : "left-1/2 -translate-x-1/2",
      )}
    >
      {label}
    </span>
  );
}
