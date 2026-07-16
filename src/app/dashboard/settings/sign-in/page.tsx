import { redirect } from "next/navigation";

export default function SignInMethodsSettingsPage() {
  redirect("/dashboard/settings#sign-in-methods");
}
