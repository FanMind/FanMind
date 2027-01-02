import "server-only";

import type { getAiCapacityAdminState } from "@/lib/aiCapacityAdmin";
import { CAPACITY_COMMERCIAL_TERMS_VERSION } from "@/lib/capacityBillingTarget.mjs";
import { INSTAGRAM_ALL_WORKSPACES, isInstagramWorkspaceAllowed, isMetaChannelEnabled } from "@/lib/channelAvailability.mjs";
import { isStripeBillingWriteFrozen } from "@/lib/stripeBillingWriteFreeze.mjs";
import { canSellCapacityPackage, capacityChainLivemode, capacitySandboxCustomerChainEnabled } from "@/lib/stripeCapacityCheckout";

export type ServerStatus = { name: string; text: string; state: "on" | "off" | "blocked" };

const own = "Nur für freigegebene eigene Konten.";

function instagramStatus(): Omit<ServerStatus, "name"> {
  const only = process.env.FANMIND_INSTAGRAM_WORKSPACE_ID;
  // The same check as for a real message: does it admit the named workspace?
  if (!isInstagramWorkspaceAllowed(process.env, only ?? "any")) {
    return { text: "Am Server eingeschaltet, aber noch für kein Konto freigegeben.", state: "blocked" };
  }
  return { text: only === undefined || only === INSTAGRAM_ALL_WORKSPACES ? "Für alle Kunden." : own, state: "on" };
}

/** Channels only show their state: their own checks decide, not this page. */
export function channelStatus(): ServerStatus[] {
  const off = { text: "Am Server ausgeschaltet.", state: "off" } as const;
  return [
    { name: "Instagram", ...(isMetaChannelEnabled(process.env, "instagram") ? instagramStatus() : off) },
    {
      name: "Facebook",
      ...(isMetaChannelEnabled(process.env, "facebook") ? { text: "Nachrichten der verbundenen Facebook-Seite.", state: "on" } as const : off),
    },
    {
      name: "WhatsApp",
      ...(process.env.FANMIND_WHATSAPP_ENABLED?.trim() === "true"
        ? { text: process.env.FANMIND_WHATSAPP_WORKSPACE_ID?.trim() ? own : "Für alle Kunden.", state: "on" } as const
        : off),
    },
  ];
}

/** Uses the checks of the checkout itself, so "An" means it can be bought. */
export function package99Status(
  { installed, policy }: Pick<Awaited<ReturnType<typeof getAiCapacityAdminState>>, "installed" | "policy">,
  taxReady: boolean,
): ServerStatus {
  const checkoutReady = capacitySandboxCustomerChainEnabled();
  const open = checkoutReady && installed && policy.globalCapacityEnabled && !policy.emergencySpendFreeze &&
    policy.packageSalesEnabled.capacity_99 && canSellCapacityPackage("capacity_99") &&
    !isStripeBillingWriteFrozen();
  const missing = [
    CAPACITY_COMMERCIAL_TERMS_VERSION === null ? "Zahlungsbedingungen" : null,
    taxReady ? null : "Steuer",
    installed ? null : "KI-Guthaben in der Datenbank",
    policy.packageSalesEnabled.capacity_99 ? null : "Freigabe des Pakets",
    policy.globalCapacityEnabled ? null : "Freigabe des KI-Guthabens",
    policy.emergencySpendFreeze ? "Ende des Not-Aus für KI" : null,
    checkoutReady ? null : "Freigabe der Zahlung am Server",
  ].filter(Boolean);
  const gaps = missing.length ? `Es fehlt noch: ${missing.join(", ")}.` : "";
  const name = "Paket 99 verkaufen";
  if (!open) return { name, text: gaps || "Zahlungen sind am Server angehalten.", state: "blocked" };
  const text = capacityChainLivemode() ? "Kunden können das Paket kaufen." : "Nur mit Testzahlungen.";
  return { name, text: [text, gaps].filter(Boolean).join(" "), state: "on" };
}
