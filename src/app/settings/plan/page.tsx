import { redirectWithQuery, type RedirectSearchParams } from "../redirectWithQuery";

export default async function PlanSettingsPage({ searchParams }: { searchParams?: RedirectSearchParams }) {
  await redirectWithQuery("/settings/package", searchParams);
}
