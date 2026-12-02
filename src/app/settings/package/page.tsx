import { renderSettingsAccountPage } from "../accountPages";

export default async function PackageSettingsPage({ searchParams }: { searchParams?: Promise<{ capacity_change?: string }> }) {
  return renderSettingsAccountPage("package",await searchParams);
}
