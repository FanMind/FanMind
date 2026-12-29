import { renderSettingsAccountPage } from "../accountPages";

export { generateAccountMetadata as generateMetadata } from "../accountMetadata";

export default async function PackageSettingsPage({ searchParams }: { searchParams?: Promise<{ lang?: string | string[]; capacity_change?: string; capacity_cancel?: string; cancel_error?: string; cancel_saved?: string }> }) {
  return renderSettingsAccountPage("package",await searchParams);
}
