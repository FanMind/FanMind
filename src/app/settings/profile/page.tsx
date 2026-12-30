import { renderSettingsAccountPage } from "../accountPages";

export { generateAccountMetadata as generateMetadata } from "../accountMetadata";

export default async function ProfileSettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ lang?: string | string[]; preferences_error?: string }>;
}) {
  return renderSettingsAccountPage("profile", await searchParams);
}
