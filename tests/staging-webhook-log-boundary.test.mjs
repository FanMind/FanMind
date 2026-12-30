import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const workflowPath = ".github/workflows/enable-staging-webhook-log-boundary.yml";
const insertPath = "scripts/operations/insert-staging-nginx-webhook-locations.awk";
const quietPath = "scripts/operations/quiet-staging-nginx-http-redirect.awk";
const verifierPath = "scripts/operations/verify-staging-nginx-whatsapp-boundary.awk";
const nginxPath = "ops/nginx/fanmind-staging.http.conf";
const certificate = "/etc/letsencrypt/live/staging.fanmind.ch/fullchain.pem";
const certificateKey = "/etc/letsencrypt/live/staging.fanmind.ch/privkey.pem";

const read = async (path) => (await readFile(path, "utf8")).replace(/\r\n/gu, "\n");

const rootLocation = `    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
`;

// Shape written by "certbot --nginx --redirect" over the first versioned vHost.
const certbot = `server {
    server_name staging.fanmind.ch;

    client_max_body_size 2m;

${rootLocation}
    listen [::]:443 ssl ipv6only=on; # managed by Certbot
    listen 443 ssl; # managed by Certbot
    ssl_certificate ${certificate}; # managed by Certbot
    ssl_certificate_key ${certificateKey}; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem; # managed by Certbot

}
server {
    if ($host = staging.fanmind.ch) {
        return 301 https://$host$request_uri;
    } # managed by Certbot


    listen 80;
    listen [::]:80;
    server_name staging.fanmind.ch;
    return 404; # managed by Certbot


}
`;

function awk(args, input) {
  return spawnSync("awk", args, { input, encoding: "utf8" });
}
const insert = (input, source = nginxPath) => awk(["-v", `blocks_from=${source}`, "-f", insertPath], input);
const quiet = (input) => awk(["-f", quietPath], input).stdout.replace(/\r\n/gu, "\n");
const verdict = (input) => awk([
  "-v", `expected_certificate=${certificate}`,
  "-v", `expected_certificate_key=${certificateKey}`,
  "-f", verifierPath,
], input).stdout.trim();

async function reviewedBlocks() {
  const nginx = await read(nginxPath);
  return nginx.slice(
    nginx.indexOf("    location = /api/webhooks/whatsapp {"),
    nginx.indexOf("    location / {"),
  );
}

async function installed() {
  return quiet(insert(certbot).stdout.replace(/\r\n/gu, "\n"));
}

test("webhook blocks go unchanged before location / of the Certbot TLS server", async () => {
  const blocks = await reviewedBlocks();
  assert.equal(verdict(certbot), "invalid");
  const result = insert(certbot);
  assert.equal(result.status, 0, result.stderr);
  const output = result.stdout.replace(/\r\n/gu, "\n");
  assert.equal(output, certbot.replace("    location / {", () => `${blocks}    location / {`));
  const candidate = quiet(output);
  assert.equal(verdict(candidate), "valid");
  assert.equal(
    candidate,
    output.replace("server {\n    if (", () => "server {\n    access_log off;\n    error_log /dev/null crit;\n    if ("),
  );
});

test("already valid and partially present webhook locations are never edited", async () => {
  const valid = await installed();
  assert.equal(verdict(valid), "valid");
  const blocks = await reviewedBlocks();
  const whatsapp = blocks.slice(0, blocks.indexOf("    location = /api/webhooks/meta {"));
  for (const [label, configuration] of [
    ["already valid", valid],
    ["only whatsapp", certbot.replace("    location / {", () => `${whatsapp}    location / {`)],
    ["foreign webhook location", certbot.replace("    location / {", () => "    location /api/webhooks/ {\n    }\n    location / {")],
    ["webhook location on port 80", certbot.replace("    listen 80;", () => `    listen 80;\n${whatsapp}`)],
  ]) {
    const result = insert(configuration);
    assert.equal(result.status, 1, label);
    assert.equal(result.stdout, "", label);
    assert.match(result.stderr, /webhook directives are already present/u, label);
  }
});

test("unexpected structure produces no candidate", () => {
  const tlsServer = certbot.slice(0, certbot.indexOf("server {\n    if"));
  for (const [label, configuration] of [
    ["empty file", ""],
    ["no TLS server", certbot.replace("    listen 443 ssl; # managed by Certbot\n", "")],
    ["two TLS servers", certbot + tlsServer],
    ["two TLS listens", certbot.replace("    listen 443 ssl;", "    listen 443 ssl;\n    listen 443 ssl;")],
    ["no location /", certbot.replace("    location / {", "    location /app {")],
    ["two location /", certbot.replace(rootLocation, rootLocation + rootLocation)],
    ["text outside server", `map $host $name {\n    default x;\n}\n${certbot}`],
    ["unclosed server", certbot.slice(0, certbot.lastIndexOf("}"))],
    ["extra brace", `${certbot}}\n`],
    ["split server declaration", certbot.replace("server {", "server\n{")],
  ]) {
    const result = insert(configuration);
    assert.equal(result.status, 1, label);
    assert.equal(result.stdout, "", label);
  }
  assert.equal(insert(certbot, "package.json").status, 1, "blocks source without the three locations");
});

test("webhook log boundary workflow is manual, main-, commit- and staging-bound", async () => {
  const workflow = await read(workflowPath);
  const tls = await read(".github/workflows/enable-staging-tls.yml");
  const trigger = workflow.slice(workflow.indexOf("\non:\n"), workflow.indexOf("\nconcurrency:"));
  assert.deepEqual(trigger.match(/^ {2}\S+/gmu), ["  workflow_dispatch:"]);
  for (const binding of [
    "github.ref == 'refs/heads/main'",
    "inputs.confirmation == 'enable-fanmind-staging-webhook-log-boundary'",
    "inputs.reviewed_commit == github.sha",
    "github.actor_id == '270165082'",
    "environment: staging",
    "runs-on: [self-hosted, fanmind-prod, exoscale, linux, x64]",
    '"fanmind-prod-01-exoscale"',
    '"https://staging.fanmind.ch"',
    "permissions:\n  contents: read\n",
    "group: fanmind-staging-tls\n  cancel-in-progress: false",
    "persist-credentials: false",
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
  ]) assert.ok(workflow.includes(binding), binding);
  assert.ok(tls.includes("group: fanmind-staging-tls"));
  assert.equal(workflow.match(/uses:/gu).length, 1);
  assert.doesNotMatch(workflow, /certbot|systemctl (?:restart|stop|start)\b|pm2|secrets\.|permissions:\s*write/u);
  // The only nginx file that is ever a write target is the Staging vHost and its backup.
  const writes = workflow.split("\n").map((line) => line.trim())
    .filter((line) => /sudo (?:install|cp|mv|tee|rm|ln|sed|truncate)\b/u.test(line));
  assert.deepEqual(writes, [
    'sudo cp -p "$CONFIG" "$BACKUP"',
    'if sudo cp -p "$BACKUP" "$CONFIG" && sudo nginx -t && sudo systemctl reload nginx; then',
    'sudo install -o root -g root -m 0644 "$CANDIDATE" "$CONFIG"',
  ]);
  assert.match(workflow, /CONFIG="\/etc\/nginx\/sites-available\/fanmind-staging"\n/u);
  assert.match(workflow, /BACKUP="\$CONFIG\.before-webhook-blocks\.run-\$\{GITHUB_RUN_ID\}-\$\{GITHUB_RUN_ATTEMPT\}"/u);
});

// Runs the reviewed step script itself. Host commands are replaced by shell
// functions; the nginx paths point into a fresh temporary directory.
async function runInstallStep({ configuration, env = {}, existingBackup = false }) {
  const workflow = await read(workflowPath);
  const marker = "      - name: Install webhook locations with automatic rollback\n        shell: bash\n        run: |\n";
  assert.ok(workflow.includes(marker));
  const root = (await mkdtemp(join(tmpdir(), "fanmind-webhook-boundary-"))).replaceAll("\\", "/");
  const config = `${root}/fanmind-staging`;
  const backup = `${config}.before-webhook-blocks.run-7-1`;
  const script = workflow.slice(workflow.indexOf(marker) + marker.length)
    .replace(/^ {10}/gmu, "")
    .replace('CONFIG="/etc/nginx/sites-available/fanmind-staging"', () => `CONFIG="${config}"`)
    .replace('LOG_DIR="/var/log/nginx"', () => `LOG_DIR="${root}"`);
  assert.ok(script.includes(`CONFIG="${config}"`) && script.includes(`LOG_DIR="${root}"`));
  assert.doesNotMatch(script, /sites-available/u);
  const stubs = `
sudo() { "$@"; }
sleep() { :; }
readlink() { echo "${config}"; }
changed() { grep -q '/api/webhooks' "${config}"; }
nginx() {
  if [ "\${FAIL_NGINX_BEFORE:-}" = 1 ]; then return 1; fi
  if [ "\${FAIL_NGINX_AFTER:-}" = 1 ] && changed; then return 1; fi
}
systemctl() {
  echo "$*" >> "${root}/systemctl.trace"
  if [ "\${FAIL_RELOAD:-}" = 1 ] && [ "$1" = reload ] && changed; then return 1; fi
}
install() { cp "\${@: -2:1}" "\${@: -1}"; }
curl() {
  local url="\${@: -1}"
  case "$url" in
    https://fanmind.ch/*) if [ "\${FAIL_PRODUCTION_AFTER:-}" = 1 ] && changed; then return 22; fi ;;
    */api/version) if [ "\${FAIL_STAGING_AFTER:-}" = 1 ] && changed; then return 22; fi ;;
  esac
  case "$url" in
    *fm_boundary_control=*) echo "$url" >> "${root}/access.log" ;;
    *fm_boundary_probe=*) if [ "\${LEAK:-}" = 1 ] || ! changed; then echo "$url" >> "${root}/access.log"; fi ;;
  esac
}
`;
  await writeFile(config, configuration);
  await writeFile(`${root}/access.log`, "GET /old?hub.verify_token=synthetic-never-printed\n");
  if (existingBackup) await writeFile(backup, "earlier backup\n");
  const result = spawnSync("bash", ["-c", `${stubs}\n${script}`], {
    env: { ...process.env, RUNNER_TEMP: root, GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1", ...env },
    encoding: "utf8",
    timeout: 60_000,
  });
  const files = await readdir(root);
  return {
    status: result.status,
    output: `${result.stdout}${result.stderr}`,
    configuration: await readFile(config, "utf8"),
    backup: files.includes("fanmind-staging.before-webhook-blocks.run-7-1") ? await readFile(backup, "utf8") : null,
    reloads: files.includes("systemctl.trace")
      ? (await read(`${root}/systemctl.trace`)).split("\n").filter((line) => line === "reload nginx").length
      : 0,
  };
}

test("install step writes the verified candidate, keeps a backup and reloads once", async () => {
  const run = await runInstallStep({ configuration: certbot });
  assert.equal(run.status, 0, run.output);
  assert.equal(run.configuration.replace(/\r\n/gu, "\n"), await installed());
  assert.equal(run.backup, certbot);
  assert.equal(run.reloads, 1);
  assert.match(run.output, /WEBHOOK_PROBE_LOG_HITS=0/u);
  assert.match(run.output, /OLD_VERIFY_TOKEN_LOG_LINES=1\b/u);
  assert.doesNotMatch(run.output, /synthetic-never-printed/u);
});

test("an already valid file ends successfully without any change", async () => {
  const valid = await installed();
  const run = await runInstallStep({ configuration: valid });
  assert.equal(run.status, 0, run.output);
  assert.match(run.output, /STAGING_WEBHOOK_LOG_BOUNDARY=already-valid/u);
  assert.equal(run.configuration, valid);
  assert.equal(run.backup, null);
  assert.equal(run.reloads, 0);
});

test("preflight failures change nothing", async () => {
  const partial = certbot.replace("    location / {", () => "    location = /api/webhooks/whatsapp {\n    }\n    location / {");
  for (const [label, options] of [
    ["broken nginx before", { configuration: certbot, env: { FAIL_NGINX_BEFORE: "1" } }],
    ["partial blocks", { configuration: partial }],
    ["no TLS server", { configuration: certbot.replace("    listen 443 ssl; # managed by Certbot\n", "") }],
    ["candidate rejected", { configuration: certbot.replace("server_name staging.fanmind.ch;", "server_name other.example;") }],
    ["existing backup", { configuration: certbot, existingBackup: true }],
  ]) {
    const run = await runInstallStep(options);
    assert.notEqual(run.status, 0, `${label}: ${run.output}`);
    assert.equal(run.configuration, options.configuration, label);
    assert.equal(run.backup, options.existingBackup ? "earlier backup\n" : null, label);
    assert.equal(run.reloads, 0, label);
  }
});

test("every failure after the install restores the backup and ends red", async () => {
  for (const [failure, reloads] of [
    ["FAIL_NGINX_AFTER", 1],
    ["FAIL_RELOAD", 2],
    ["FAIL_PRODUCTION_AFTER", 2],
    ["FAIL_STAGING_AFTER", 2],
    ["LEAK", 2],
  ]) {
    const run = await runInstallStep({ configuration: certbot, env: { [failure]: "1" } });
    assert.notEqual(run.status, 0, `${failure}: ${run.output}`);
    assert.equal(run.configuration, certbot, failure);
    assert.match(run.output, /STAGING_NGINX_ROLLBACK=complete/u, failure);
    assert.equal(run.reloads, reloads, failure);
    assert.doesNotMatch(run.output, /STAGING_WEBHOOK_LOG_BOUNDARY=installed/u, failure);
  }
});
