import { redirect } from "next/navigation";

export default function LegacyApplicationsPage() {
  redirect("/dashboard/tracker");
}
