"use client";

import Image from "next/image";
import { useState } from "react";

export function JackyLiangMemorialBanner() {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <aside aria-labelledby="jacky-liang-memorial-title" className="border-b bg-muted/30">
      <div className="mx-auto flex max-w-7xl items-start gap-3 px-4 py-4 text-sm sm:px-6">
        {/* Portrait shared by Jacky's family on the linked fundraiser. */}
        <Image
          src="/memorial/jacky-liang.webp"
          alt="Portrait of Jacky Liang"
          width={72}
          height={72}
          unoptimized
          className="size-12 shrink-0 rounded-sm border object-cover sm:size-[72px]"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <h2 id="jacky-liang-memorial-title" className="font-semibold">
            In memory of Jacky Liang
          </h2>
          <p className="max-w-3xl leading-relaxed">
            Jacky should have made it home safely. My heart goes out to his family.
            I stand with them as they grieve and seek justice for Jacky.
          </p>
          <p className="max-w-3xl leading-relaxed">
            If ISJobs has been helpful to you, please consider{" "}
            <a
              href="https://www.gofundme.com/f/help-liang-jiecais-family-after-the-brutal-brooklyn-subway"
              className="font-medium text-primary underline underline-offset-2"
            >
              donating to support Jacky’s family
            </a>
            .
          </p>
          <p className="leading-relaxed text-muted-foreground">Zenan Chen, ISJobs maintainer</p>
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
