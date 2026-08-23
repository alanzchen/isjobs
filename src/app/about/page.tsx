import type { Metadata } from "next";

import { InformationPage } from "@/components/information-page";
import { aboutPageContent } from "@/lib/site-content";

export const metadata: Metadata = {
  title: "About IS Jobs",
  description: aboutPageContent.description,
  alternates: { canonical: "/about" },
};

export default function AboutPage() {
  return <InformationPage content={aboutPageContent} />;
}
