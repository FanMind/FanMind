import type { Metadata } from "next";
import { getSupabaseServerUser } from "@/lib/supabase/server";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";

type AccountMetadataProps = {
  searchParams?: Promise<{ lang?: string | string[] }>;
};

/** German account pages keep the title of the root layout; only English replaces it. */
export async function generateAccountMetadata({ searchParams }: AccountMetadataProps): Promise<Metadata> {
  const { data } = await getSupabaseServerUser();
  const locale = await resolveWorkspaceLocale({ user: data.user, lang: (await searchParams)?.lang });
  return locale === "en" ? { title: { absolute: "FanMind – AI CRM for fan communication" } } : {};
}
