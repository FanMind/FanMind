import { renderSettingsAccountPage } from "../accountPages";

export { generateAccountMetadata as generateMetadata } from "../accountMetadata";

export default async function InvoicesSettingsPage({ searchParams }: { searchParams?: Promise<{ lang?: string | string[] }> }) {
  return renderSettingsAccountPage("invoices", await searchParams);
}
