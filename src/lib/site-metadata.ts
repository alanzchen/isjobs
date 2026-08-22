import { getAppUrl } from "@/lib/app-url";

export function getSiteStructuredData(origin = getAppUrl()) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "IS Jobs",
        description:
          "A community-maintained database of academic Information Systems jobs with private application tracking and public developer interfaces.",
        url: origin,
        logo: `${origin}/opengraph-image`,
        founder: {
          "@type": "Person",
          name: "Zenan Chen",
        },
        contactPoint: {
          "@type": "ContactPoint",
          contactType: "community support",
          url: `${origin}/contact`,
          availableLanguage: "English",
        },
        sameAs: ["https://github.com/alanzchen/isjobs"],
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: "IS Jobs",
        alternateName: "Information Systems Jobs",
        description:
          "Search community-maintained academic Information Systems job postings and optionally track applications privately.",
        url: origin,
        publisher: { "@id": `${origin}/#organization` },
        inLanguage: "en",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${origin}/api/v1/jobs?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

export function serializeStructuredData(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
