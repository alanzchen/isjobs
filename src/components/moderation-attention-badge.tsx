import { cn } from "@/lib/utils";

export function ModerationAttentionBadge({
  className,
  count,
}: {
  className?: string;
  count: number;
}) {
  if (count < 1) return null;

  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-semibold leading-none tabular-nums text-destructive-foreground",
        className,
      )}
    >
      {count}
    </span>
  );
}

export function moderationAttentionLabel(
  label: string,
  count: number,
): string {
  if (count < 1) return label;
  return `${label}, ${count} ${count === 1 ? "item" : "items"} requiring attention`;
}
