import { redirect } from "next/navigation";

export type RedirectSearchParams = Promise<Record<string, string | string[] | undefined>>;

// Das Ziel ist immer ein fester interner Pfad; Query-Werte werden nur kodiert angehängt.
export async function redirectWithQuery(path: "/settings/invoices" | "/settings/package", searchParams?: RedirectSearchParams): Promise<never> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries((await searchParams) ?? {})) {
    for (const entry of [value].flat()) {
      if (entry !== undefined) query.append(key, entry);
    }
  }
  redirect(query.size ? `${path}?${query}` : path);
}
