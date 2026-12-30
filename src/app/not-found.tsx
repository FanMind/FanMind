import type { Metadata } from "next";
import { NotFoundView } from "@/components/NotFoundView";
import { resolveWorkspaceLocale } from "@/lib/workspaceLocale";

export const metadata: Metadata = { title: "404" };

export default async function NotFound() {
  return <NotFoundView serverLanguage={await resolveWorkspaceLocale()} />;
}
