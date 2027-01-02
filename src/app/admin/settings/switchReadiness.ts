import "server-only";

import { featureSwitches, type FeatureKey } from "@/lib/featureSwitches";
import { getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

const isSet = (name: string) => Boolean(process.env[name]?.trim());
const isTrue = (name: string) => process.env[name] === "true";

/** What the server itself must allow first. A switch here never overrides it. */
const serverBlocks: Partial<Record<FeatureKey, () => string | null>> = {
  aiReplies: () => (isSet("OPENAI_API_KEY") ? null : "Am Server fehlt der Zugang zur KI."),
  publicHelp: () =>
    isTrue("FANMIND_SUPPORT_CENTRE_ENABLED") && isSet("OPENAI_API_KEY") ? null : "Am Server noch nicht eingerichtet.",
  publicDemo: () => (isTrue("FANMIND_PUBLIC_DEMO_ENABLED") ? null : "Am Server ausgeschaltet."),
};

async function tableExists(table: string, serviceKey: string): Promise<boolean> {
  try {
    const url = new URL(getSupabaseRestUrl(table));
    url.searchParams.set("select", "id");
    url.searchParams.set("limit", "1");
    const response = await fetch(url, {
      method: "HEAD",
      headers: getSupabaseHeaders(serviceKey),
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Why a switch cannot be turned on right now, or null. Turning off never asks. */
export async function featureBlockedReason(key: FeatureKey): Promise<string | null> {
  const blocked = serverBlocks[key]?.() ?? null;
  if (blocked) return blocked;
  const tables: readonly string[] = featureSwitches[key].tables;
  if (!tables.length) return null;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const found = serviceKey ? await Promise.all(tables.map((table) => tableExists(table, serviceKey))) : [false];
  return found.every(Boolean) ? null : "In der Datenbank fehlt noch etwas dafür.";
}
