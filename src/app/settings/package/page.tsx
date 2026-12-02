import { renderSettingsAccountPage } from "../accountPages";

export default async function PackageSettingsPage({ searchParams }: { searchParams?: Promise<{ capacity_change?: string; capacity_cancel?: string; cancel_error?: string; cancel_saved?: string }> }) {
  return renderSettingsAccountPage("package",await searchParams);
}
