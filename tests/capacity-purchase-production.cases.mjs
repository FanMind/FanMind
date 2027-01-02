import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assertApplySource, assertProductionRequest } from "../scripts/operations/capacity-production-schema.mjs";
import { installProductionSchema } from "../scripts/operations/capacity-production-schema.mjs";
import { DEFINITION, PROOF, WORKFLOW, packageSha256 } from "../scripts/operations/capacity-purchase-production-schema.mjs";
import { assertProofRequest, provePurchases, purchaseKind } from "../scripts/operations/capacity-purchase-staging-proof.mjs";
import { FIRST_PAYMENT_EXPAND } from "../src/lib/capacitySandboxBilling.mjs";
import { REQUIRED_MAIN_CHECKS, REQUIRED_PR_CHECKS } from "../scripts/operations/production-release-preflight.mjs";

const sha = "a".repeat(40);
const request = {
  CAPACITY_ACTION: "verify", CONFIRMATION: "capacity-purchase-production-verify", PACKAGE_SHA256: packageSha256(),
  REVIEWED_COMMIT: sha, EXPECTED_LIVE: "b".repeat(40), GITHUB_SHA: sha, GITHUB_RUN_ID: "10", GITHUB_RUN_ATTEMPT: "1",
  GITHUB_REPOSITORY: "FanMind/FanMind", GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR_ID: "270165082",
  FANMIND_RUNTIME_ENVIRONMENT: "production", NEXT_PUBLIC_APP_URL: "https://fanmind.ch",
  NEXT_PUBLIC_SUPABASE_URL: "https://drqkpdvtbbrrdwmtrodz.supabase.co", FANMIND_ADMIN_EMAILS: "owner@example.invalid",
  FANMIND_BACKUP_DB_HOST: "aws-0-eu-west-3.pooler.supabase.com", FANMIND_BACKUP_DB_USER: "postgres.drqkpdvtbbrrdwmtrodz",
  FANMIND_BACKUP_DB_NAME: "postgres", FANMIND_BACKUP_PGPASSFILE: "/etc/fanmind-backup/pgpass",
};

test("the purchase stage accepts only its own confirmed production request with every switch off", () => {
  const ask = patch => assertProductionRequest({ ...request, ...patch }, DEFINITION);
  const apply = { CAPACITY_ACTION: "apply", CONFIRMATION: "capacity-purchase-production-apply" };
  assert.doesNotThrow(() => ask({}));
  assert.doesNotThrow(() => ask(apply));
  for (const patch of [{ CAPACITY_ACTION: "apply" }, { ...apply, CONFIRMATION: "capacity-schema-production-apply" }, { ...apply, GITHUB_RUN_ATTEMPT: "2" },
    { PACKAGE_SHA256: "c".repeat(64) }, { GITHUB_ACTOR_ID: "1" }, { FANMIND_RUNTIME_ENVIRONMENT: "staging" },
    { FANMIND_PRODUCTION_CAPACITY_CHECKOUT_READY: "true" }, { FANMIND_STRIPE_BILLING_EVENT_LEDGER_ENABLED: "true" },
  ]) assert.throws(() => ask(patch), JSON.stringify(patch));
  assert.throws(() => assertProductionRequest(request), "the credit installer refuses a purchase request");
});

test("an apply needs a recent restore drill and a paid test purchase for exactly this package", async () => {
  const now = Date.parse("2027-01-02T12:00:00Z");
  const head = "d".repeat(40);
  const repository = { full_name: "FanMind/FanMind" };
  const green = { repository, event: "workflow_dispatch", head_branch: "main", status: "completed", conclusion: "success", run_attempt: 1, run_started_at: "2026-12-20T12:00:00Z", updated_at: "2026-12-20T12:10:00Z", actor: { id: 270165082 } };
  const runs = {
    10: { head_sha: sha, path: WORKFLOW, event: "workflow_dispatch", run_attempt: 1, actor: { id: 270165082 }, check_suite_id: 99 },
    20: { ...green, id: 20, path: ".github/workflows/restore-drill-database.yml" },
    30: { ...green, id: 30, path: PROOF.workflow, display_title: `${PROOF.title} ${packageSha256()}` },
  };
  const ready = { ...request, RESTORE_RUN_ID: "20", PURCHASE_RUN_ID: "30" };
  const check = (patch = {}, e = ready) => assertApplySource(e, async path => {
    if (path.includes("/check-runs")) {
      const names = path.includes(head) ? REQUIRED_PR_CHECKS : REQUIRED_MAIN_CHECKS;
      return { total_count: names.length, check_runs: names.map((name, index) => ({ id: index + 1, name, status: "completed", conclusion: "success",
        app: { slug: "github-actions" }, check_suite: { id: 1 } })) };
    }
    if (path === "branches/main") return { protected: true, commit: { sha } };
    const id = path.match(/^actions\/runs\/(\d+)$/u)?.[1];
    if (id) return { ...runs[id], ...(patch[id] ?? {}) };
    assert.equal(path, `commits/${sha}/pulls?per_page=100`);
    return [{ merge_commit_sha: sha, merged_at: "2027-01-01T00:00:00Z", base: { ref: "main" }, head: { sha: head, repo: repository } }];
  }, now, DEFINITION);
  await assert.doesNotReject(check());
  await assert.rejects(check({}, { ...ready, RESTORE_RUN_ID: "" }), /restore_proof_missing/u);
  await assert.rejects(check({}, { ...ready, PURCHASE_RUN_ID: "" }), /purchase_proof_missing/u);
  for (const patch of [{ conclusion: "failure" }, { run_started_at: "2026-11-20T12:00:00Z", updated_at: "2027-01-02T11:00:00Z" }, { run_attempt: 2 }])
    await assert.rejects(check({ 20: patch }), /restore_proof_missing/u, JSON.stringify(patch));
  for (const patch of [{ conclusion: "failure" }, { conclusion: "skipped" }, { status: "in_progress" }, { run_started_at: "2026-11-20T12:00:00Z", updated_at: "2027-01-02T11:00:00Z" }, { run_started_at: undefined }, { run_started_at: "2027-01-03T12:00:00Z" }, { run_attempt: 2 }, { path: WORKFLOW }, { head_branch: "feature" },
    { display_title: `${PROOF.title} ${"c".repeat(64)}` }, { actor: { id: 1 } }, { event: "push" }])
    await assert.rejects(check({ 30: patch }), /purchase_proof_missing/u, JSON.stringify(patch));
});

const purchase = { workspace: "10000000-0000-4000-8000-000000000001", customer: "cus_Test", subscription: "sub_Test", price: "price_Test99" };
const now = 1_800_000_000;
const discount = { object: "discount", source: { type: "coupon", coupon: "FanMindStartpreis" } };
const regular = { object: "subscription", livemode: false, id: purchase.subscription, customer: purchase.customer, metadata: { workspace_id: purchase.workspace },
  status: "active", created: now - 60, discounts: [], items: { data: [{ quantity: 1, discounts: [], price: { id: purchase.price, unit_amount: 9900 } }] },
  latest_invoice: { object: "invoice", id: "in_Regular", livemode: false, status: "paid", billing_reason: "subscription_create", currency: "eur", total: 11880, amount_paid: 11880,
    total_excluding_tax: 9900, discounts: [], total_discount_amounts: [] } };
const started = { ...regular, discounts: [discount], latest_invoice: { ...regular.latest_invoice, id: "in_Start", total: 5988, amount_paid: 5988, total_excluding_tax: 4990,
  discounts: [discount], total_discount_amounts: [{ amount: 4910, discount }] } };

test("only real paid test purchases at exactly 99 and 49.90 EUR count as proof", async () => {
  const kind = (subscription, at = now) => purchaseKind(subscription, purchase, at);
  assert.equal(kind(regular), "regular");
  assert.equal(kind(started), "start_price");
  const invoice = patch => ({ ...regular, latest_invoice: { ...regular.latest_invoice, ...patch } });
  for (const wrong of [
    { ...regular, livemode: true }, { ...regular, status: "past_due" }, { ...regular, customer: "cus_Other" }, { ...regular, metadata: {} },
    { ...regular, discounts: undefined }, { ...regular, discounts: ["di_NotExpanded"] },
    { ...regular, items: { data: [{ ...regular.items.data[0], price: { id: "price_Other", unit_amount: 9900 } }] } },
    invoice({ livemode: true }), invoice({ id: undefined }),
    invoice({ status: "open" }), invoice({ amount_paid: 0, total: 0 }), invoice({ amount_paid: 100 }), invoice({ billing_reason: "subscription_cycle" }),
    invoice({ total_excluding_tax: 4990 }), invoice({ discounts: undefined }), invoice({ total_discount_amounts: [{ discount: "di_NotExpanded" }] }),
    { ...started, discounts: [{ ...discount, source: { type: "coupon", coupon: "Other" } }] }, { ...started, latest_invoice: { ...started.latest_invoice, total_excluding_tax: 5000 } },
    { ...started, discounts: [] },
  ]) assert.equal(kind(wrong), null);
  assert.equal(kind(regular, now + 31 * 86_400), null);

  const second = { ...purchase, subscription: "sub_Start" };
  const answers = { sub_Test: regular, sub_Start: { ...started, id: "sub_Start" } };
  const paid = { object: "charge", refunded: false, amount_refunded: 0, disputed: false };
  const prove = (rows, charges = {}) => provePurchases(typeof rows === "string" ? rows : JSON.stringify(rows),
    { readSubscription: async id => answers[id], readCharges: async id => charges[id] ?? [paid] }, now);
  assert.equal(await prove([purchase, second]), "PASS");
  await assert.rejects(prove([purchase]), /start_price_purchase_missing/u);
  await assert.rejects(prove([second]), /regular_purchase_missing/u);
  await assert.rejects(prove([]), /regular_purchase_missing/u);
  await assert.rejects(prove("BLOCK"), /schema_not_exact/u);
  await assert.rejects(prove(Array(51).fill(purchase)), /purchases_invalid/u);
  for (const charges of [[], [{ ...paid, refunded: true }], [{ ...paid, refunded: true, amount_refunded: 11880 }], [{ ...paid, amount_refunded: 1 }], [{ ...paid, disputed: true }], [undefined],
    [paid, { ...paid, disputed: true }]]) {
    await assert.rejects(prove([purchase, second], { in_Regular: charges }), /regular_purchase_missing/u, JSON.stringify(charges));
    await assert.rejects(prove([purchase, second], { in_Start: charges }), /start_price_purchase_missing/u, JSON.stringify(charges));
  }
});

test("a check without the credit tables names exactly that reason and never writes", () => {
  const run = (action, ...states) => installProductionSchema(action, { assertUnchanged() {}, query: (_, write) => { assert.ok(!write); return states.shift(); } }, DEFINITION);
  for (const action of ["verify", "apply"]) {
    assert.throws(() => run(action, "BLOCK", "ABSENT"), /^Error: credit_stage_missing$/u);
    for (const credit of ["BLOCK", "EXACT"]) assert.throws(() => run(action, "BLOCK", credit), /^Error: schema_partial_or_changed$/u);
  }
});

test("the Staging proof accepts only the Staging database and a Stripe test key", () => {
  const e = { GITHUB_REPOSITORY: "FanMind/FanMind", GITHUB_REF: "refs/heads/main", GITHUB_EVENT_NAME: "workflow_dispatch", GITHUB_ACTOR_ID: "270165082",
    GITHUB_SHA: sha, REVIEWED_COMMIT: sha, PACKAGE_SHA256: packageSha256(), CONFIRMATION: "capacity-purchase-staging-proof",
    NEXT_PUBLIC_SUPABASE_URL: "https://vshyhvgcmrlagvfnvomc.supabase.co", PGUSER: "postgres.vshyhvgcmrlagvfnvomc",
    PGHOST: "aws-0-eu-west-3.pooler.supabase.com", PASSWORD: "synthetic", STRIPE_SECRET_KEY: ["sk", "test", "synthetic"].join("_") };
  assert.doesNotThrow(() => assertProofRequest(e));
  for (const patch of [{ STRIPE_SECRET_KEY: ["sk", "live", "synthetic"].join("_") }, { STRIPE_SECRET_KEY: "" }, { PGUSER: "postgres.drqkpdvtbbrrdwmtrodz" },
    { NEXT_PUBLIC_SUPABASE_URL: "https://drqkpdvtbbrrdwmtrodz.supabase.co" }, { PACKAGE_SHA256: "c".repeat(64) }, { GITHUB_REF: "refs/heads/feature" }, { GITHUB_ACTOR_ID: "1" }, { PASSWORD: "" }])
    assert.throws(() => assertProofRequest({ ...e, ...patch }), /request_invalid/u);
});

test("both workflows are manual and owner-only, and the proof names its package", () => {
  const install = readFileSync(WORKFLOW, "utf8");
  const proof = readFileSync(PROOF.workflow, "utf8");
  for (const source of [install, proof]) {
    assert.match(source, /^on:\n {2}workflow_dispatch:/mu);
    assert.doesNotMatch(source, /pull_request|schedule:|\n {2}push:/u);
    assert.ok(source.includes("github.actor_id == '270165082'") && source.includes("github.ref == 'refs/heads/main'"));
  }
  assert.match(install, /default: verify/u);
  const check = install.slice(install.indexOf("  source-checks:"), install.indexOf("    runs-on:"));
  for (const gate of ["github.actor_id == '270165082'", "github.ref == 'refs/heads/main'", "inputs.reviewed_commit == github.sha"]) assert.ok(check.includes(gate), gate);
  for (const binding of ["environment: production", "group: fanmind-production-deploy", "needs.source-checks.result == 'success'",
    "RESTORE_RUN_ID: ${{ inputs.restore_run_id }}", "PURCHASE_RUN_ID: ${{ inputs.purchase_run_id }}"]) assert.ok(install.includes(binding), binding);
  assert.doesNotMatch(install, /capacity-schema-production|scripts\/operations\/capacity-production-schema/u);
  assert.doesNotMatch(install.split("\n  schema:")[1], /actions\/checkout|secrets\.|GITHUB_TOKEN/u);
  assert.ok(proof.includes(`run-name: ${PROOF.title} \${{ inputs.package_sha256 }}\n`));
  assert.match(proof, /environment: staging/u);
  assert.doesNotMatch(proof, /environment: production|self-hosted/u);
  assert.equal(FIRST_PAYMENT_EXPAND.length, 4);
});
