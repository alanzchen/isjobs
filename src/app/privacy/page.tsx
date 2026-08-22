import type { Metadata } from "next";

import { InformationPage } from "@/components/information-page";
import { privacyPageContent } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "Privacy information",
  description: privacyPageContent.description,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return <InformationPage content={privacyPageContent} />;
}
