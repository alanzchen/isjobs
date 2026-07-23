import { cn, formatDate } from "@/lib/utils";

export function JobDeadline({
  deadline,
  isPriority,
  fallback = "Rolling",
  explainPriority = false,
  className,
}: {
  deadline: string;
  isPriority: boolean;
  fallback?: string;
  explainPriority?: boolean;
  className?: string;
}) {
  if (!deadline) {
    return <span className={className}>{fallback}</span>;
  }

  return (
    <span className={cn("inline-flex min-w-0 flex-col", className)}>
      <time dateTime={deadline}>{formatDate(deadline.slice(0, 10))}</time>
      {isPriority ? (
        <span className="text-xs font-medium leading-5 text-primary">
          {explainPriority ? "Priority · applications may stay open" : "Priority"}
        </span>
      ) : null}
    </span>
  );
}
