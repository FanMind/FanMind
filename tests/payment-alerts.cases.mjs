import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as alerts from "../src/lib/paymentAlerts.mjs";

const details = { workspaceId: "11111111-1111-4111-8111-111111111111", invoiceId: "in_Synthetic", amountPaid: 5940, currency: "eur", livemode: true };

test("one invoice gives one alert with amount and Stripe link, without the customer's name", () => {
  const row = alerts.buildForeignDiscountAlert(details);
  assert.match(row.id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/u);
  assert.equal(row.id, alerts.buildForeignDiscountAlert({ ...details, amountPaid: 1 }).id);
  assert.notEqual(row.id, alerts.buildForeignDiscountAlert({ ...details, invoiceId: "in_Other" }).id);
  // The table refuses these words.
  assert.doesNotMatch(`${row.title} ${row.message}`, /secret|token|apikey|api_key|password|bearer/iu);
  const view = alerts.readForeignDiscountAlert({ ...row, created_at: "2027-01-02T00:00:00Z" });
  assert.equal(view.workspaceId, details.workspaceId);
  assert.match(view.amount, /59,40/u);
  assert.equal(view.canActivate, true);
  assert.equal(alerts.readForeignDiscountAlert({ ...row, metadata: { ...row.metadata, amount_paid: 0 } }).canActivate, false, "no payment, no package");
  assert.equal(view.stripeUrl, "https://dashboard.stripe.com/invoices/in_Synthetic");
  assert.equal(alerts.readForeignDiscountAlert({ ...row, metadata: { ...row.metadata, livemode: false } }).stripeUrl, "https://dashboard.stripe.com/test/invoices/in_Synthetic");
  assert.deepEqual(alerts.readForeignDiscountAlert({ id: "x", created_at: "y", technical_reference: "in_/../x", metadata: null }),
    { id: "x", createdAt: "y", workspaceId: null, invoiceId: null, amount: null, canActivate: false, stripeUrl: null });
  assert.throws(() => alerts.buildForeignDiscountAlert({ ...details, invoiceId: undefined }));
});

test("alerts are stored once, a failed write is reported, and they stay open until settled", async () => {
  const calls = [];
  let response = () => Response.json([]);
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync("src/lib/operations.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    exports, AbortSignal, process: { env: { SUPABASE_SERVICE_ROLE_KEY: "synthetic" } },
    require: (name) => name.endsWith("paymentAlerts.mjs") ? alerts : { getSupabaseHeaders: () => ({}), getSupabaseRestUrl: (table) => table },
    fetch: async (url, init) => { calls.push({ url, init }); return response(); },
  });
  await exports.recordForeignDiscountAlert(details);
  assert.equal(calls[0].url, "admin_notifications?on_conflict=id");
  assert.match(calls[0].init.headers.Prefer, /ignore-duplicates/u);
  await exports.getOpenPaymentAlerts();
  assert.match(calls[1].url, /source=eq\.capacity_foreign_discount&acknowledged_at=is\.null/u);
  assert.equal(await exports.settlePaymentAlert("x", "admin"), false, "an unknown alert is not reported as settled");
  response = () => Response.json([{}]);
  assert.equal(await exports.settlePaymentAlert("x", "admin"), true);
  assert.equal(JSON.parse(calls.at(-1).init.body).acknowledged_by_user_id, "admin");
  response = () => new Response(null, { status: 500 });
  await assert.rejects(exports.recordForeignDiscountAlert(details), /payment_alert_not_stored/u);
});

test("only a platform admin settles an alert and the overview shows it", () => {
  assert.match(readFileSync("src/app/admin/billing/paymentAlertActions.ts", "utf8"), /await requirePlatformAdmin\(\);[^]*settlePaymentAlert\(/u);
  assert.match(readFileSync("src/app/admin/billing/page.tsx", "utf8"), /activeTab === "overview" \? <PaymentAlerts /u);
  assert.match(readFileSync("src/app/api/stripe/webhook/route.ts", "utf8"), /reportForeignDiscount: recordForeignDiscountAlert/u);
});
