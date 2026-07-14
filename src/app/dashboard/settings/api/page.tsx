import type { Metadata } from "next";

import { ApiTokenManager } from "@/components/api-token-manager";
import { requirePageUser } from "@/lib/auth";
import { listApiTokensForUser } from "@/lib/db/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "API access",
  description: "Create tokens and revoke OAuth access for IS Jobs API and MCP integrations.",
};

export default async function ApiTokenSettingsPage() {
  const user = await requirePageUser("/dashboard/settings/api");
  const tokens = await listApiTokensForUser(user.id);

  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl">API access</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Create scoped credentials and manage OAuth connections for OpenAPI clients, scripts, and MCP integrations.
        </p>
      </div>
      <ApiTokenManager initialTokens={tokens} />
    </div>
  );
}
