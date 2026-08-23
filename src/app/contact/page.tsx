import type { Metadata } from "next";

import { InformationPage } from "@/components/information-page";
import { contactPageContent } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "Contact IS Jobs",
  description: contactPageContent.description,
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return <InformationPage content={contactPageContent} />;
}
