import "server-only";

import { featureSwitches, type FeatureKey } from "@/lib/featureSwitches";
import { getSupabaseHeaders, getSupabaseRestUrl } from "@/lib/supabase/config";

/** Whether the database already has every table the feature needs. */
export async function isFeatureReady(key: FeatureKey): Promise<boolean> {
  const { tables } = featureSwitches[key];
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (tables.length && !serviceKey) return false;
  const found = await Promise.all(
    tables.map(async (table) => {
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
    }),
  );
  return found.every(Boolean);
}
