import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";

// Listed in package.json (test:operations) so that the required CI runs it.
const read = async (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

function run(code, imports = {}) {
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  new Function("exports", "require", "process", outputText)(
    exports,
    (name) => {
      assert.ok(Object.hasOwn(imports, name), `Unexpected import: ${name}`);
      return imports[name];
    },
    { env: {} },
  );
  return exports;
}

const { showUnfinished } = run(await read("src/lib/unfinishedFeatures.ts"));
const facebookScopes = run(await read("src/lib/facebookScopes.ts"));
const instagramScopes = run(await read("src/lib/instagramScopes.ts"));

class Redirected extends Error {
  constructor(location) {
    super(location);
    this.location = location;
  }
}

async function start(platform, type, flags = showUnfinished, released = true) {
  const requested = [];
  const dependencies = {
    "next/navigation": { redirect: (location) => { throw new Redirected(location); } },
    "@/lib/unfinishedFeatures": { showUnfinished: flags },
    "@/lib/facebookScopes": facebookScopes,
    "@/lib/facebookIntegration": {
      createFacebookOAuthState: () => "state",
      getFacebookOAuthUrl: (_, scopes) => {
        requested.push(...scopes);
        return "https://provider.invalid/oauth";
      },
      isFacebookOAuthRuntimeReady: () => true,
    },
    "@/lib/instagramIntegration": {
      createInstagramOAuthState: () => "state",
      getInstagramOAuthScopes: (connectionType) =>
        instagramScopes[`${connectionType.toUpperCase()}_OAUTH_SCOPES`],
      getInstagramOAuthUrl: (_, scopes) => {
        requested.push(...scopes);
        return "https://provider.invalid/oauth";
      },
    },
    "@/lib/instagramUnifiedPolicy.mjs": { assertUnifiedOperator: () => {} },
    "@/lib/metaIntegrationPolicy.mjs": { canManageMetaConnections: () => true },
    "@/lib/channelAvailability.mjs": { isMetaChannelEnabled: () => released, isMetaChannelEnabledForWorkspace: () => released, isInstagramCommentsOffered: () => true, isFacebookCommentsOffered: () => true },
    "@/lib/supabase/server": { getSupabaseServerUser: async () => ({ data: { user: { id: "user-1" } } }) },
    "@/lib/demoMode": { areDemoConnectionsDisabled: () => false },
    "@/lib/workspaceAuthorization": {
      requireActiveAuthorizedWorkspace: async () => ({
        user: { id: "user-1" },
        workspace: { id: "workspace-1", role: "owner" },
      }),
    },
  };
  const route = run(await read(`src/app/api/integrations/${platform}/start/route.ts`), dependencies);
  try {
    const response = await route.GET(
      new Request(`https://fanmind.invalid/api/integrations/${platform}/start?type=${type}`),
    );
    return { location: response.headers.get("location"), requested };
  } catch (error) {
    if (!(error instanceof Redirected)) throw error;
    return { location: error.location, requested };
  }
}

test("a direct call of the start routes requests no insights permission while the switch is off", async () => {
  assert.equal(showUnfinished.insightsPermissions, false);
  for (const platform of ["facebook", "instagram"]) {
    const result = await start(platform, `${platform}_insights`);
    assert.equal(result.location, "/channels");
    assert.deepEqual(result.requested, []);
  }
});

test("messages and comments can still be connected and never include insights permissions", async () => {
  for (const platform of ["facebook", "instagram"]) {
    for (const type of [`${platform}_messages`, `${platform}_comments`]) {
      const result = await start(platform, type);
      assert.equal(result.location, "https://provider.invalid/oauth");
      assert.ok(result.requested.length);
      assert.doesNotMatch(result.requested.join(","), /read_insights|manage_insights/u);
    }
  }
});

test("the switch brings the insights authorization back", async () => {
  const flags = { ...showUnfinished, insightsPermissions: true };
  assert.ok((await start("facebook", "facebook_insights", flags)).requested.includes("read_insights"));
  assert.ok((await start("instagram", "instagram_insights", flags)).requested.includes("instagram_business_manage_insights"));
});

test("a switched off channel starts no authorization at the provider", async () => {
  for (const platform of ["facebook", "instagram"]) {
    const result = await start(platform, `${platform}_messages`, showUnfinished, false);
    assert.equal(result.location, `/channels?${platform}_error=channel_unavailable`);
    assert.deepEqual(result.requested, []);
  }
});
