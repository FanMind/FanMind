import { redirectWithQuery, type RedirectSearchParams } from "../redirectWithQuery";

export default async function BillingSettingsPage({ searchParams }: { searchParams?: RedirectSearchParams }) {
  await redirectWithQuery("/settings/invoices", searchParams);
}
