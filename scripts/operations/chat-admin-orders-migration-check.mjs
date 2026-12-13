import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export const SQL_PATH = "supabase/controlled/20261213000000_chat_admin_orders.sql";
export const SQL_SHA256 = "7bd00e0b73534a8371f3673999ee49a0b0180dac407fb65b5fa1114cd967f364";

const source = await readFile(new URL(`../../${SQL_PATH}`, import.meta.url), "utf8");
const digest = createHash("sha256").update(source).digest("hex");
if (process.argv.length !== 2) throw new Error("chat_admin_orders_check_is_offline_only");
if (digest !== SQL_SHA256) throw new Error("chat_admin_orders_checksum_mismatch");
for (const required of [
  "CONTROLLED / UNAPPLIED",
  "create table if not exists public.chat_admin_orders",
  "create table if not exists public.chat_admin_settlements",
  "create table if not exists public.chat_admin_deliveries",
  "status in ('offen','bezahlt')",
  "price_minor bigint not null check (price_minor > 0)",
  "model_minor = (gross_minor * 30) / 100",
  "on delete restrict",
  "enable row level security",
  "is_current_chat_admin_workspace(workspace_id)",
  "commit;",
]) {
  if (!source.includes(required)) throw new Error(`chat_admin_orders_contract_missing:${required}`);
}
// Delete rule stays fail-closed: no DELETE grant and no cascade anywhere.
for (const forbidden of ["on delete cascade"]) {
  if (source.toLowerCase().includes(forbidden)) throw new Error(`chat_admin_orders_contract_forbidden:${forbidden}`);
}
for (const line of source.split("\n")) {
  if (/^\s*grant\b/iu.test(line) && /\bdelete\b/iu.test(line)) {
    throw new Error("chat_admin_orders_contract_forbidden:delete_grant");
  }
}
console.log(`CHAT_ADMIN_ORDERS_MIGRATION_CHECK=passed sha256=${digest}`);
