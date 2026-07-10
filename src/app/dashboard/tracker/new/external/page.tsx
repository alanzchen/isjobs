import { redirect } from "next/navigation";

export default function LegacyTrackExternalOpportunityPage() {
  redirect("/dashboard/jobs/new?private=true");
}
