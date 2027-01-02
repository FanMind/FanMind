import Link from "next/link";
import { redirect } from "next/navigation";

import { adminCrmAccessLabel } from "@/lib/adminCrmAccessPolicy.mjs";
import { canPrepareCapacitySandboxWorkspace } from "@/lib/capacitySandboxWorkspace";
import { isFreeAccessCodesEnabled } from "@/lib/freeAccessCodePolicy.mjs";
import { releaseExpiredFreeWorkspace } from "@/lib/freeAccessCodes";
import { getPreActivationRedirect } from "@/lib/preActivation";
import { getSupabaseServerUser, type SupabaseServerUser } from "@/lib/supabase/server";
import { getUserAuthorizedWorkspaceDashboard } from "@/lib/workspaceAuthorization";

// Only while packages can really be bought; otherwise the switch would lead nowhere.
function canChoosePackage(user: SupabaseServerUser) {
  return isFreeAccessCodesEnabled() && canPrepareCapacitySandboxWorkspace(user);
}

async function choosePackage() {
  "use server";

  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/workspace/access-paused");
  // The database accepts only the caller's own expired free Workspace.
  const released = canChoosePackage(data.user) && await releaseExpiredFreeWorkspace(data.user.id).catch(() => false);
  redirect(released ? "/billing/start" : "/workspace/access-paused");
}

export default async function WorkspaceMemberAccessPausedPage() {
  const { data } = await getSupabaseServerUser();
  if (!data.user) redirect("/login?returnTo=/workspace/access-paused");

  const { workspace } = await getUserAuthorizedWorkspaceDashboard(data.user);
  if (!workspace) redirect("/workspace/setup");

  const target = getPreActivationRedirect(workspace, data.user.email);
  if (target !== "/workspace/access-paused") {
    redirect(target ?? "/dashboard");
  }

  const expired = workspace.role === "owner" && adminCrmAccessLabel(workspace) === "Befristet abgelaufen";

  return (
    <main
      style={{
        fontFamily: "var(--font-geist-sans)",
        margin: "0 auto",
        maxWidth: 720,
        padding: "64px 20px",
      }}
    >
      <p style={{ color: "#0369a1", fontWeight: 700 }}>Workspace-Zugang</p>
      <h1>Der CRM-Zugang ist derzeit pausiert.</h1>
      <p>
        Deine Workspace- und CRM-Daten bleiben erhalten. Nur der Workspace-Owner beziehungsweise ein Platform Admin kann den Zugang klären. Sobald ein Platform Admin
        den kostenlosen Zugang wieder freigibt oder verlängert, steht dir der
        CRM-Bereich automatisch wieder zur Verfügung.
      </p>
      {expired && canChoosePackage(data.user) ? (
        <form action={choosePackage}>
          <p>Dein kostenloser Zugang ist abgelaufen. Du kannst mit einem Paket weitermachen, deine Daten bleiben dabei erhalten.</p>
          <button type="submit">Paket auswählen</button>
        </form>
      ) : null}
      <p>
        <Link href="/logout" prefetch={false}>Abmelden</Link>
      </p>
    </main>
  );
}
