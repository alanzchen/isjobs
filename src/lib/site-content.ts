export type InformationPageContent = {
  eyebrow: string;
  title: string;
  description: string;
  sections: Array<{
    title: string;
    paragraphs: string[];
  }>;
  links: Array<{
    href: string;
    label: string;
  }>;
};

export const aboutPageContent: InformationPageContent = {
  eyebrow: "About the project",
  title: "About IS Jobs",
  description:
    "IS Jobs is a community-maintained database for academic Information Systems hiring, paired with private tools that help candidates organize their own searches.",
  sections: [
    {
      title: "A shared academic jobs resource",
      paragraphs: [
        "The public database brings openings from many institutions into one searchable place and organizes them by academic hiring season. Community members can submit missing jobs, and season maintainers can correct public records. Each listing points back to the employer’s original posting, which remains the authoritative source for deadlines, qualifications, and application instructions.",
        "IS Jobs is independent from the universities and employers represented in its listings. It does not recruit for them, accept applications on their behalf, or guarantee that a posting remains open. Candidates should always verify a listing with the institution before acting on it.",
      ],
    },
    {
      title: "Public information and private workflow",
      paragraphs: [
        "Anyone can browse the job database, read prior seasons, use the public REST API, and submit a public opening without an account. An optional account adds saved searches, contribution history, self-service API tokens, and a private application tracker. Tracker entries, notes, stages, and history do not appear in public listings.",
        "The project is currently owned and operated by Zenan Chen. Community maintainers help steward public season data, but their permissions do not include private accounts or trackers. The source code and public API contract are available for inspection so people and software agents can understand how the service works.",
      ],
    },
  ],
  links: [
    { href: "/jobs", label: "Browse public jobs" },
    { href: "/developers", label: "IS Jobs developer resources" },
    { href: "https://github.com/alanzchen/isjobs", label: "View the source code" },
  ],
};

export const contactPageContent: InformationPageContent = {
  eyebrow: "Contact and support",
  title: "Contact IS Jobs",
  description:
    "The right contact depends on whether you are correcting a job, reporting a software problem, or looking for help with an account.",
  sections: [
    {
      title: "Listing corrections and season questions",
      paragraphs: [
        "For an inaccurate, expired, or missing job, open the relevant season and use the maintainer information published there. Include the IS Jobs listing URL, the exact field that needs attention, and a link to the employer’s original posting. Season maintainers can review public job data, but they cannot access account details or private trackers.",
        "You can also submit an evidence-backed correction through the documented REST API or MCP server. Agent suggestions enter a private moderation queue and never change the public listing automatically.",
      ],
    },
    {
      title: "Software, access, and security questions",
      paragraphs: [
        "For reproducible bugs, accessibility problems, or developer-documentation issues, use the public GitHub repository. Do not place passwords, passkeys, API tokens, session cookies, private tracker data, or other sensitive information in a public issue. The repository is public, and everything posted there should be treated as public information.",
        "IS Jobs does not collect login email addresses and cannot send account-recovery messages. Keep at least one working sign-in method connected. If every sign-in method is lost, the service may not be able to recover the account. API and MCP setup instructions, authentication scopes, and machine-readable contracts are available in the developer guide.",
        "IS Jobs is an online community project rather than a company with a physical support office, telephone desk, or sales team. No postal address or phone-support number is published for the service.",
      ],
    },
  ],
  links: [
    { href: "/seasons", label: "Find a season maintainer" },
    { href: "https://github.com/alanzchen/isjobs/issues", label: "Report a public software issue" },
    { href: "/developers", label: "Read the developer guide" },
  ],
};

export const privacyPageContent: InformationPageContent = {
  eyebrow: "Privacy and security",
  title: "IS Jobs privacy information",
  description:
    "This page explains what IS Jobs makes public, what it keeps account-private, who operates the service, and the limits people should consider before storing personal information.",
  sections: [
    {
      title: "Public and account-private information",
      paragraphs: [
        "Public job listings, season information, and an attributed contributor display name are visible to anyone and through the public API. You may submit a job anonymously or use a pseudonymous account if you do not want a recognizable name attached to a contribution. Information deliberately published in a listing should be considered public.",
        "Account profiles, saved searches, API-token metadata, private tracker entries, application stages, notes, deadlines, and tracker history are intended to be visible only within the signed-in account. Passwords are stored through password-hashing helpers, API tokens are stored as hashes, and passkey authentication uses WebAuthn credential material rather than a reusable password.",
      ],
    },
    {
      title: "Operation, vendors, and administrative access",
      paragraphs: [
        "IS Jobs is currently owned and operated solely by Zenan Chen. Community season maintainers and moderators can manage authorized public job records, but the application does not give them access to account information or private trackers. As the database administrator, the owner remains technically capable of accessing stored database contents even though there is no administrative interface for casually browsing an individual tracker.",
        "The service relies on Supabase for its database, Cloudflare for application hosting and operational diagnostics, GitHub for public source code and development infrastructure, and open-source software packages. Those systems may process technical request information needed to operate, secure, and measure the service.",
      ],
    },
    {
      title: "Choices and security limits",
      paragraphs: [
        "You can browse and contribute public jobs without an account, use a pseudonym, keep public contributions and private tracking in separate accounts, or use the public API with a tracker stored somewhere else. Avoid placing information in IS Jobs that would be unacceptable to have exposed.",
        "No internet service can guarantee perfect security. IS Jobs and any vendor or software dependency could be compromised. The operator works to reduce that risk, but users should choose the amount and sensitivity of information they store accordingly. This privacy information was last updated on August 22, 2026.",
      ],
    },
  ],
  links: [
    { href: "/docs#privacy-security", label: "Read the detailed privacy and security guide" },
    { href: "/openapi.json", label: "Explore the public API contract" },
    { href: "/contact", label: "Contact and support options" },
  ],
};

export function informationPageTextLength(content: InformationPageContent): number {
  return [
    content.title,
    content.description,
    ...content.sections.flatMap((section) => [section.title, ...section.paragraphs]),
  ].join(" ").length;
}

export function informationPageMarkdown(content: InformationPageContent): string {
  const sections = content.sections.map((section) => [
    `## ${section.title}`,
    "",
    ...section.paragraphs.flatMap((paragraph) => [paragraph, ""]),
  ].join("\n")).join("\n");
  const links = content.links.map((link) => `- [${link.label}](${absoluteSiteUrl(link.href)})`).join("\n");

  return `# ${content.title}\n\n> ${content.description}\n\n${sections}## Related resources\n\n${links}\n`;
}

function absoluteSiteUrl(href: string): string {
  return href.startsWith("/") ? `https://isjobs.xyz${href}` : href;
}
