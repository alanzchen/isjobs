export default function Loading() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto min-h-[calc(100dvh-3.75rem)] w-full max-w-7xl px-4 py-8 sm:px-6"
    >
      <div role="status" aria-live="polite" className="grid gap-4">
        <span className="text-sm font-medium text-muted-foreground">Loading IS Jobs…</span>
        <div aria-hidden="true" className="grid animate-pulse gap-3 motion-reduce:animate-none">
          <div className="h-8 w-2/5 rounded bg-muted" />
          <div className="h-4 w-3/5 rounded bg-muted" />
          <div className="mt-3 h-36 rounded-md border bg-muted/50" />
        </div>
      </div>
    </main>
  );
}
