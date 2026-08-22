import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { InformationPageContent } from "@/lib/site-content";

export function InformationPage({ content }: { content: InformationPageContent }) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8"
    >
      <header className="border-b pb-7 sm:pb-9">
        <p className="text-sm font-medium text-primary">{content.eyebrow}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-normal sm:text-5xl">
          {content.title}
        </h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
          {content.description}
        </p>
      </header>

      <div className="divide-y">
        {content.sections.map((section) => (
          <section key={section.title} className="py-7 sm:py-9">
            <h2 className="text-xl font-semibold sm:text-2xl">{section.title}</h2>
            <div className="mt-3 grid max-w-3xl gap-3 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
              {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </section>
        ))}
      </div>

      <nav aria-label={`${content.title} resources`} className="border-t pt-6">
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {content.links.map((link, index) => (
            <Button key={link.href} asChild variant={index === 0 ? "default" : "outline"}>
              {link.href.startsWith("/") ? (
                <Link href={link.href}>{link.label}</Link>
              ) : (
                <a href={link.href}>{link.label}</a>
              )}
            </Button>
          ))}
        </div>
      </nav>
    </main>
  );
}
