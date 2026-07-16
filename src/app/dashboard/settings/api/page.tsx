import { redirect } from "next/navigation";

export default function ApiTokenSettingsPage() {
  redirect("/dashboard/settings#api-access");
}
