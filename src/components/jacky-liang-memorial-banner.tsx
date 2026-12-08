"use client";

import { useState } from "react";

export function JackyLiangMemorialBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <aside aria-labelledby="jacky-liang-memorial-title" className="border-b bg-muted/30">
      <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 py-4 text-sm sm:px-6">
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 id="jacky-liang-memorial-title" className="font-semibold">
            In memory of Jacky Liang
          </h2>
          <p className="max-w-3xl leading-relaxed">
            I’m Zenan Chen, the maintainer of ISJobs. I’m saddened by Jacky Liang’s death,
            and I want his family to know that I stand with them in their grief and in their
            call for justice. Jacky should have made it home safely.
          </p>
          <p className="leading-relaxed text-muted-foreground">
            I’m sharing this in my own name, not on behalf of ISJobs volunteers.
          </p>
          <a
            href="https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway"
            className="inline-block font-medium text-primary underline underline-offset-2"
          >
            Support Jacky’s family
          </a>
        </div>
        <button
          type="button"
          aria-label="Dismiss Jacky Liang memorial banner"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-xl leading-none hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => setDismissed(true)}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </aside>
  );
}
