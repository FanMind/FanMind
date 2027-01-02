import assert from "node:assert/strict";
import * as crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as campaigns from "../src/lib/campaigns.mjs";
import * as contactDeletionScope from "../src/lib/contactDeletionScope.mjs";
import * as fanLists from "../src/app/fans/fanLists.mjs";
import * as filtering from "../src/app/fans/filtering.mjs";
import { campaignMemoryRest } from "./campaign-memory-rest.mjs";

const { personalize, parseAudience, selectAudience, unknownPlaceholders } = campaigns;

test("the text greets a known name and closes the gap for an unknown one", () => {
  assert.equal(personalize("Hallo {Vorname}, neues Video!", "Mia Muster"), "Hallo Mia, neues Video!");
  assert.equal(personalize("Hi {first name} / {NAME}", " Mia Muster "), "Hi Mia / Mia Muster");
  for (const unknown of ["Facebook Nutzer 12345", "Instagram Nutzer", "WhatsApp Kontakt", "Website-Besucher", "+43 660 1", "", null]) {
    assert.equal(personalize("Hallo {Vorname}, neues Video!\n\nBis bald", unknown), "Hallo, neues Video!\n\nBis bald", String(unknown));
  }
  // A name is text, not a pattern.
  assert.equal(personalize("{Vorname}", "$& Mia"), "$&");
  assert.deepEqual(unknownPlaceholders("{Vorname} {Vornahme} {name} {Vornahme}"), ["{Vornahme}"]);
});

test("only known lists and tags are an audience", () => {
  for (const good of ["all", "new", "quiet", "top", "tag:VIP"]) assert.equal(parseAudience(good), good);
  for (const bad of ["", "waiting", "tag:", "tag:  ", `tag:${"x".repeat(101)}`, null, ["all"]]) assert.equal(parseAudience(bad), "");
});

test("fans who want rest are left out through every channel entry", () => {
  const group = (key, ...contacts) => ({ key, contacts });
  const groups = [
    group("a", { id: "1", tags: ["VIP"] }),
    group("b", { id: "2", tags: ["vip "] }, { id: "3", status: "do_not_push" }),
    group("c", { id: "4", status: "paused", tags: null }),
    group("d", { id: "5" }),
  ];
  const pick = (audience, lists = {}) =>
    selectAudience({ groups, audience, lists, normalizeTag: filtering.normalizeFanTag });
  const keys = (result) => [result.fans.map(({ key }) => key).join(), result.resting];
  assert.deepEqual(keys(pick("all")), ["a,d", 2]);
  assert.deepEqual(keys(pick("tag:Vip")), ["a", 1]);
  assert.deepEqual(keys(pick("new", { new: new Set(["c", "d"]) })), ["d", 1]);
  assert.equal(pick("quiet"), null, "an unknown list is not an empty one");
});

const WORKSPACE = "workspace-1";
const fan = (id, values = {}) => ({
  id, workspace_id: WORKSPACE, display_name: id, handle: null, status: "active", tags: [], internal_notes: null, ...values,
});

async function load(path, deps, globals) {
  const { outputText } = ts.transpileModule(await readFile(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const loaded = { exports: {} };
  const require = (name) => {
    if (!Object.hasOwn(deps, name)) throw new Error(`unexpected import ${name}`);
    return deps[name];
  };
  vm.runInNewContext(outputText, { module: loaded, exports: loaded.exports, require, URL, URLSearchParams, Response, ...globals });
  return loaded.exports;
}

// The real actions and the real requests on rows in memory.
async function setup(tables, { on = true, fetchImpl } = {}) {
  const store = { workspace_campaigns: [], workspace_campaign_recipients: [], conversation_messages: [], ...tables };
  const rest = campaignMemoryRest(store);
  const methods = [];
  const fetch = async (url, options = {}) => {
    methods.push(options.method ?? "GET");
    return (await fetchImpl?.(new URL(url), options)) ?? rest(url, options);
  };
  const config = {
    getSupabaseHeaders: () => ({}),
    getSupabaseRestUrl: (table) => `https://synthetic.invalid/rest/v1/${table}`,
    SUPABASE_ACCESS_TOKEN_COOKIE: "token",
  };
  const session = { cookies: async () => ({ get: () => ({ value: "synthetic" }) }) };
  const fanIdentity = await load("src/lib/fanIdentity.ts", { "@/lib/contactDeletionScope.mjs": contactDeletionScope });
  const shared = { "next/headers": session, "@/lib/supabase/config": config, "@/lib/fanIdentity": fanIdentity };
  const rows = await load("src/lib/ownAnalyticsData.ts", {
    ...shared, "@/lib/contactPlatform": {}, "@/lib/ownAnalytics.mjs": {},
  }, { fetch });
  const data = await load("src/lib/campaignData.ts", {
    ...shared, "server-only": {}, "node:crypto": crypto, "@/app/fans/fanLists.mjs": fanLists,
    "@/app/fans/filtering.mjs": filtering, "@/lib/campaigns.mjs": campaigns,
    "@/lib/contactDeletionScope.mjs": contactDeletionScope, "@/lib/ownAnalyticsData": rows,
  }, { fetch });
  const stop = (target) => { throw Object.assign(new Error("stop"), { target }); };
  const actions = await load("src/app/campaigns/actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: stop, notFound: () => stop("404") },
    "@/lib/campaignData": data, "@/lib/campaigns.mjs": campaigns,
    "@/lib/freshAddress": { freshAddress: (path) => path },
    "@/lib/unfinishedFeatures": { showUnfinished: { campaigns: on } },
    "@/lib/workspaceAuthorization": { requireActiveAuthorizedWorkspace: async () => ({ workspace: { id: WORKSPACE } }) },
  });
  const run = async (name, values) => {
    const formData = new FormData();
    for (const [key, entry] of Object.entries(values)) formData.set(key, entry);
    return (await actions[name](formData).catch((error) => {
      if (error.target === undefined) throw error;
      return error;
    })).target;
  };
  const check = async (id) => {
    const campaign = await data.getCampaign(WORKSPACE, id);
    const audience = await data.getAudience(WORKSPACE, campaign.audience, await data.getCampaignFans(WORKSPACE));
    return data.releaseCheck(campaign, audience.fans);
  };
  return { store, run, check, data, methods };
}

const DRAFT = { name: "Februar", message: "Hallo {Vorname}", audience: "tag:VIP" };

test("a campaign is released only as it was checked, and every fan once", async () => {
  const contacts = [
    fan("mia", { tags: ["VIP"] }),
    fan("mia-fb", { tags: ["VIP"], internal_notes: contactDeletionScope.channelEntryNote("mia") }),
    fan("leo", { tags: ["VIP"] }),
    fan("nora", { tags: ["VIP"], status: "do_not_push" }),
    fan("old", { tags: ["VIP"], status: "archived" }),
    fan("tim"),
    fan("foreign", { tags: ["VIP"], workspace_id: "workspace-2" }),
  ];
  const { store, run, check } = await setup({ contacts });
  const created = await run("startCampaign", DRAFT);
  const [campaign] = store.workspace_campaigns;
  const id = campaign.id;
  const path = `/campaigns/${id}`;
  assert.equal(created, `${path}?notice=campaign_created`);

  const seen = await check(id);
  const release = (values) => run("approveCampaign", { campaign_id: id, check: seen, confirmed: "yes", ...values });
  assert.equal(await release({ confirmed: "" }), `${path}?notice=campaign_input_failed`);

  // Another fan, then another text: both ask for a new look.
  contacts[5].tags = ["VIP"];
  assert.equal(await release(), `${path}?notice=campaign_changed_failed`);
  contacts[5].tags = [];
  assert.equal(await run("saveCampaign", { campaign_id: id, ...DRAFT, message: "Hallo {Vornahme}" }), `${path}?notice=campaign_saved`);
  assert.equal(await release({ check: await check(id) }), `${path}?notice=campaign_input_failed`, "unknown placeholder");
  await run("saveCampaign", { campaign_id: id, ...DRAFT, lang: "en" });
  assert.equal(await release(), `${path}?notice=campaign_changed_failed`);
  assert.deepEqual([campaign.status, store.workspace_campaign_recipients.length], ["draft", 0]);

  assert.equal(await release({ check: await check(id) }), `${path}?notice=campaign_released`);
  assert.equal(campaign.status, "released");
  assert.deepEqual(store.workspace_campaign_recipients.map(({ contact_id: contact }) => contact).sort(), ["leo", "mia"]);

  assert.equal(await release({ check: await check(id) }), `${path}?notice=campaign_failed`, "not twice");
  assert.equal(await run("saveCampaign", { campaign_id: id, ...DRAFT, message: "x" }), `${path}?notice=campaign_failed`);
  assert.equal(campaign.message, DRAFT.message);

  const recipient = store.workspace_campaign_recipients[0];
  const mark = (status) => run("markRecipient", { campaign_id: id, recipient_id: recipient.id, status });
  assert.equal(await mark("done"), `${path}?notice=campaign_recipient_saved#campaign-fans`);
  assert.equal(recipient.status, "done");
  assert.equal(await mark("sent"), `${path}?notice=campaign_failed`);
  assert.equal(recipient.status, "done");

  const copied = await run("copyCampaign", { campaign_id: id });
  const copy = store.workspace_campaigns[1];
  assert.equal(copied, `/campaigns/${copy.id}?notice=campaign_copied`);
  assert.deepEqual([copy.name, copy.message, copy.audience, copy.status], ["Februar (Kopie)", DRAFT.message, DRAFT.audience, "draft"]);

  await run("closeCampaign", { campaign_id: id, closed: "true" });
  assert.equal(campaign.status, "closed");
  assert.equal(await run("removeCampaign", { campaign_id: id }), "/campaigns?notice=campaign_deleted");
  assert.equal(store.workspace_campaigns.length, 1);
});

test("a release that fails half way stays a draft and can be repeated", async () => {
  let failing = true;
  const { store, run, check } = await setup(
    { contacts: [fan("mia", { tags: ["VIP"] })] },
    {
      fetchImpl: async (url, { method, body }) =>
        failing && method === "PATCH" && body?.includes("released") ? new Response("", { status: 500 }) : undefined,
    },
  );
  await run("startCampaign", DRAFT);
  const { id } = store.workspace_campaigns[0];
  const release = async () => run("approveCampaign", { campaign_id: id, check: await check(id), confirmed: "yes" });
  assert.equal(await release(), `/campaigns/${id}?notice=campaign_failed`);
  assert.equal(store.workspace_campaigns[0].status, "draft");
  failing = false;
  assert.equal(await release(), `/campaigns/${id}?notice=campaign_released`);
  assert.equal(store.workspace_campaign_recipients.length, 1);
});

test("an error is never shown as an empty list", async () => {
  const { data } = await setup({ contacts: [] }, { fetchImpl: async () => new Response("", { status: 500 }) });
  assert.equal(await data.getCampaigns(WORKSPACE), null);
  assert.equal(await data.getCampaign(WORKSPACE, "x"), null);
  assert.equal(await data.getCampaignFans(WORKSPACE), null);
  const { data: working } = await setup({ contacts: [] });
  assert.equal(await working.getCampaign(WORKSPACE, "x"), undefined);
});

test("campaigns are switched off: no entry, no page, no write", async () => {
  const { run, methods } = await setup({ contacts: [] }, { on: false });
  for (const action of ["startCampaign", "saveCampaign", "approveCampaign", "markRecipient", "copyCampaign", "closeCampaign", "removeCampaign"]) {
    assert.equal(await run(action, DRAFT), "404");
  }
  assert.deepEqual(methods, []);
  const read = (path) => readFile(path, "utf8");
  assert.match(await read("src/lib/unfinishedFeatures.ts"), /\n {2}campaigns: false,/u);
  assert.match(await read("src/lib/workspaceNavigation.ts"), /showUnfinished\.campaigns\n\s+\? \[/u);
  for (const page of ["src/app/campaigns/page.tsx", "src/app/campaigns/[id]/page.tsx"]) {
    const source = await read(page);
    const gate = source.indexOf("if (!showUnfinished.campaigns) notFound();");
    assert.ok(gate > 0 && gate < source.indexOf("await loadCampaignContext("), page);
  }
});
