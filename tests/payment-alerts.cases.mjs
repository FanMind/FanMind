import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as alerts from "../src/lib/paymentAlerts.mjs";
import { withReversalCustomer } from "../src/lib/stripeReversalCustomer.mjs";

const details = { workspaceId: "11111111-1111-4111-8111-111111111111", invoiceId: "in_Synthetic", amountPaid: 5940, currency: "eur", livemode: true };

const reversal = { workspaceId: details.workspaceId, paymentId: "pi_Synthetic", dispute: true, amount: 9900, currency: "eur", livemode: true };

test("a refund or dispute finds its customer through the payment, or Stripe has to send it again", async () => {
  const event = { type: "charge.dispute.created", livemode: true, data: { object: { id: "du_1", charge: "ch_1", payment_intent: "pi_1" } } };
  const stripe = { paymentIntents: { retrieve: async (id) => ({ id, livemode: true, customer: { id: "cus_1" } }) }, charges: { retrieve: async (id) => ({ id, livemode: true, customer: "cus_2" }) } };
  assert.equal((await withReversalCustomer(event, stripe)).data.object.customer, "cus_1");
  assert.equal(event.data.object.customer, undefined);
  const refund = { type: "refund.created", livemode: true, data: { object: { id: "re_1", charge: "ch_1", payment_intent: null } } };
  assert.equal((await withReversalCustomer(refund, stripe)).data.object.customer, "cus_2");
  for (const same of [{ type: "invoice.paid", data: { object: { payment_intent: "pi_1" } } }, { type: "charge.refunded", data: { object: { customer: "cus_3" } } }]) {
    assert.equal(await withReversalCustomer(same, null), same);
  }
  await assert.rejects(withReversalCustomer({ ...event, livemode: false }, stripe), /mismatch/u);
  await assert.rejects(withReversalCustomer(event, { paymentIntents: { retrieve: async () => { throw new Error("down"); } } }), /down/u);
  const route = readFileSync("src/app/api/stripe/webhook/route.ts", "utf8");
  assert.ok(route.indexOf("await processStripeTopupEvent(event)") < route.indexOf("await withReversalCustomer(event"));
  assert.ok(route.indexOf("await withReversalCustomer(event") < route.indexOf("const object = event.data?.object ?? {};"));
  assert.match(route, /reportReversal: recordReversalAlert/u);
});

test("a reversal alert shows amount, kind and Stripe link and stays one per payment", () => {
  const row = alerts.buildReversalAlert(reversal);
  assert.equal(row.id, alerts.buildReversalAlert({ ...reversal, dispute: false, amount: 1 }).id);
  assert.notEqual(row.id, alerts.buildReversalAlert({ ...reversal, paymentId: "pi_Other" }).id);
  assert.doesNotMatch(`${row.title} ${row.message}`, /secret|token|apikey|api_key|password|bearer/iu);
  const view = alerts.readReversalAlert({ ...row, created_at: "y" });
  assert.match(view.amount, /99,00/u);
  assert.equal(view.dispute, true);
  assert.equal(view.stripeUrl, "https://dashboard.stripe.com/payments/pi_Synthetic");
  assert.equal(alerts.readReversalAlert({ ...row, technical_reference: "pi_/../x" }).stripeUrl, null);
});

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
  await exports.recordReversalAlert(reversal);
  assert.match(calls[1].init.headers.Prefer, /merge-duplicates/u);
  assert.equal(JSON.parse(calls[1].init.body).acknowledged_at, null, "a further refund opens the alert again");
  await exports.getOpenReversalAlerts();
  assert.match(calls.pop().url, /source=eq\.capacity_payment_reversal&acknowledged_at=is\.null/u);
  calls.pop();
  await exports.getOpenPaymentAlerts();
  assert.match(calls[1].url, /source=eq\.capacity_foreign_discount&acknowledged_at=is\.null/u);
  assert.equal(await exports.settlePaymentAlert("x", "admin"), false, "an unknown alert is not reported as settled");
  response = () => Response.json([{}]);
  assert.equal(await exports.settlePaymentAlert("x", "admin"), true);
  assert.equal(JSON.parse(calls.at(-1).init.body).acknowledged_by_user_id, "admin");
  const decision = { admin: { id: "admin" }, workspaceId: details.workspaceId, invoiceId: details.invoiceId, action: "allow_capacity_repurchase" };
  for (const [result, outcome, metadata] of [[undefined, "noop", { stage: "requested" }],
    [{ status: "released", success: true }, "success", { stage: "finished", status: "released" }],
    [{ status: "not_refunded", success: false }, "failure", { stage: "finished", status: "not_refunded" }]]) {
    await exports.recordPaymentAlertDecision({ ...decision, result });
    const entry = JSON.parse(calls.at(-1).init.body);
    assert.deepEqual([entry.outcome, entry.metadata], [outcome, metadata]);
  }
  response = () => new Response(null, { status: 500 });
  await assert.rejects(exports.recordForeignDiscountAlert(details), /payment_alert_not_stored/u);
});

test("only a platform admin settles an alert and the overview shows it", () => {
  assert.match(readFileSync("src/app/admin/billing/paymentAlertActions.ts", "utf8"), /await requirePlatformAdmin\(\);[^]*settlePaymentAlert\(/u);
  assert.match(readFileSync("src/app/admin/billing/page.tsx", "utf8"), /activeTab === "overview" \? <PaymentAlerts /u);
  assert.match(readFileSync("src/app/api/stripe/webhook/route.ts", "utf8"), /reportForeignDiscount: recordForeignDiscountAlert/u);
});

test("the log shows request and result, and a double click still reports the activated package", async () => {
  const load = ({ open = true, status = "activated", bound = true, logFails = () => false } = {}) => {
    const log = [], exports = {}, settled = [];
    let runs = 0;
    const row = { ...alerts.buildForeignDiscountAlert(details), created_at: "2027-01-02T00:00:00Z" };
    const modules = {
      "next/cache": { revalidatePath() {} },
      "next/navigation": { redirect(url) { throw new Error(url); } },
      "@/lib/admin": { requirePlatformAdmin: async () => ({ id: "admin" }) },
      "@/lib/capacityRepurchase.mjs": { allowCapacityRepurchase: async () => { runs += 1; return { status }; } },
      "@/lib/capacitySandboxBilling.mjs": { activateForeignDiscountPurchase: async () => { runs += 1; return { status }; }, resolveReversedPurchase: async () => { runs += 1; return { status }; } },
      "@/lib/capacitySandboxWorkspace": { capacitySandboxRpc: async () => ({ bound }) },
      "@/lib/operations": {
        getPaymentAlert: async (id, done = false) => done !== open ? row : null,
        getReversalAlert: async () => ({ ...alerts.buildReversalAlert(reversal), created_at: "2027-01-02T00:00:00Z" }),
        recordPaymentAlertDecision: async (entry) => { if (logFails(entry)) throw new Error("log"); log.push(entry.result ? `${entry.result.status}:${entry.result.success}` : "requested"); },
        settlePaymentAlert: async (id) => { settled.push(id); return true; },
      },
      "@/lib/paymentAlerts.mjs": alerts,
      "@/lib/stripeBillingWriteFreeze.mjs": { isStripeBillingWriteFrozen: () => false },
      "@/lib/stripeCapacityCheckout": { capacityChainLivemode: () => true, capacitySandboxCustomerChainEnabled: () => true },
      "@/lib/stripeClient": { getStripeClient: () => ({}) },
    };
    runInNewContext(ts.transpileModule(readFileSync("src/app/admin/billing/paymentAlertActions.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
      { exports, require: (name) => modules[name], console: { error() {} }, process: { env: {} } });
    const click = async (action) => {
      const data = new FormData();
      data.set("id", row.id);
      return exports[action](data).then(() => null, (error) => error.message.split("payment_alert=")[1]);
    };
    return { click, log, settled, runs: () => runs };
  };
  const cases = [["activated", "activated", true], ["already_active", "activated", true], ["payment_not_intact", "activation_not_intact", false], ["not_possible", "activation_failed", false]];
  for (const [status, shown, success] of cases) {
    const page = load({ status });
    assert.equal(await page.click("activatePaymentAlertAction"), shown);
    assert.deepEqual(page.log, ["requested", `${status}:${success}`]);
    assert.equal(page.settled.length, success ? 1 : 0);
    assert.ok(readFileSync("src/app/admin/billing/PaymentAlerts.tsx", "utf8").includes(`  ${shown}: "`));
  }
  const repurchase = load({ status: "not_refunded" });
  assert.equal(await repurchase.click("allowRepurchaseAction"), "repurchase_not_refunded");
  assert.deepEqual(repurchase.log, ["requested", "not_refunded:false"]);

  for (const [status, done] of [["resumed", true], ["ended", true], ["already_resolved", true], ["dispute_open", false], ["payment_reversed", false], ["not_possible", false]]) {
    const page = load({ status });
    assert.equal(await page.click("resolveReversalAction"), `reversal_${status}`);
    assert.deepEqual(page.log, ["requested", `${status}:${done}`]);
    assert.equal(page.settled.length, done ? 1 : 0, "an unresolved lock stays visible");
  }

  const late = load({ open: false });
  assert.equal(await late.click("activatePaymentAlertAction"), "activated");
  assert.equal(late.runs(), 0, "a settled alert activates nothing");
  assert.equal(await load({ open: false, bound: false }).click("activatePaymentAlertAction"), "activation_failed");
  const unlogged = load({ logFails: () => true });
  assert.equal(await unlogged.click("activatePaymentAlertAction"), "activation_failed");
  assert.equal(unlogged.runs(), 0, "no entry, no action");
  assert.equal(await load({ logFails: (entry) => entry.result }).click("activatePaymentAlertAction"), "activated");
});
