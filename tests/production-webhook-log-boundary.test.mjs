import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { boundaryState, candidate, locateSiteFile } from "../scripts/operations/production-nginx-webhook-boundary.mjs";
import { nginxWhatsappLogBoundary } from "../scripts/operations/channel-runtime-policy.mjs";

const workflowPath = ".github/workflows/enable-production-webhook-log-boundary.yml";
const toolPath = "scripts/operations/production-nginx-webhook-boundary.mjs";
const read = async (path) => (await readFile(path, "utf8")).replace(/\r\n/gu, "\n");

const rootLocation = `    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Connection "upgrade";
    }
`;
// Assumed Certbot shape; the real Production file is not versioned.
const site = `server {
    server_name fanmind.ch www.fanmind.ch;

    client_max_body_size 2m;

${rootLocation}
    listen [::]:443 ssl ipv6only=on; # managed by Certbot
    listen 443 ssl; # managed by Certbot
    ssl_certificate /etc/letsencrypt/live/fanmind.ch/fullchain.pem; # managed by Certbot
    include /etc/letsencrypt/options-ssl-nginx.conf; # managed by Certbot
}
server {
    if ($host = fanmind.ch) {
        return 301 https://$host$request_uri;
    } # managed by Certbot

    listen 80;
    listen [::]:80;
    server_name fanmind.ch www.fanmind.ch;
    return 404; # managed by Certbot
}
`;
const staging = site.replaceAll("www.fanmind.ch", "").replaceAll("fanmind.ch", "staging.fanmind.ch")
  .replace("127.0.0.1:3000", "127.0.0.1:3001");
const inTls = (addition) => site.replace("    location / {", () => `${addition}\n    location / {`);
const reason = (code) => ({ message: code });

test("candidate copies location / into the three webhook locations and silences port 80", () => {
  assert.equal(boundaryState(site), "missing");
  const result = candidate(site);
  for (const header of [
    "location = /api/webhooks/whatsapp {",
    "location = /api/webhooks/meta {",
    "location ~* ^/api/webhooks/(whatsapp|meta)(/|$) {",
  ]) {
    assert.ok(result.includes(`    ${header}
        access_log off;
        error_log /dev/null crit;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Connection "upgrade";
    }
`), header);
  }
  assert.match(result, /server \{\n {4}# BEGIN fanmind-webhook-log-boundary\n {4}access_log off;\n {4}error_log \/dev\/null crit;\n {4}# END/u);
  assert.equal(result.replace(/^ *# BEGIN fanmind[\s\S]*?# END fanmind-webhook-log-boundary\n/gmu, ""), site);
  assert.equal(boundaryState(result), "already-valid");
  assert.equal(nginxWhatsappLogBoundary(result, "fanmind.ch"), true);
  assert.equal(nginxWhatsappLogBoundary(site, "fanmind.ch"), false);
});

test("own log lines of location / are replaced and regex locations stay behind the webhook regex", () => {
  const result = candidate(inTls("    location ~* \\.(js|css)$ {\n        expires 1d;\n    }")
    .replace("        proxy_http_version 1.1;", "        access_log /var/log/nginx/own.log;\n        proxy_http_version 1.1;"));
  assert.ok(result.indexOf("^/api/webhooks/") < result.indexOf("\\.(js|css)$"));
  assert.equal(result.match(/own\.log/gu).length, 1);
});

test("Staging files and wrong targets are rejected", () => {
  for (const [label, text, code] of [
    ["Staging site file", staging, "staging_file"],
    ["versioned Staging vHost", null, "staging_file"],
    ["Staging mixed in", site + staging, "staging_file"],
    ["Staging upstream", site.replace("127.0.0.1:3000", "127.0.0.1:3001"), "staging_upstream"],
    ["other site in file", `${site}server {\n    listen 80;\n    server_name other.example;\n}\n`, "foreign_server_name"],
    ["extra name", site.replace("server_name fanmind.ch www.fanmind.ch;", "server_name fanmind.ch other.example;"), "foreign_server_name"],
    ["nameless default server", `${site}server {\n    listen 80 default_server;\n}\n`, "foreign_server_name"],
    ["no TLS server", site.replace("    listen 443 ssl; # managed by Certbot\n", "").replace("    listen [::]:443 ssl ipv6only=on; # managed by Certbot\n", ""), "tls_server_not_unique"],
    ["no port 80 server", site.slice(0, site.indexOf("server {\n    if")), "http_server_missing"],
    ["existing webhook location", inTls("    location /api/webhooks/ {\n    }"), "foreign_webhook_location"],
    ["prefix capturing webhooks", inTls("    location ^~ /api/ {\n    }"), "foreign_webhook_location"],
    ["server rewrite", inTls("    rewrite ^/a /b;"), "server_request_flow"],
    ["error page", inTls("    error_page 502 /502.html;"), "server_request_flow"],
    ["unknown include", inTls("    include /etc/nginx/other.conf;"), "unreviewed_include"],
    ["proxy_pass with path", site.replace("127.0.0.1:3000;", "127.0.0.1:3000/;"), "root_location_unsupported"],
    ["logged HTTP server", site.replace("    listen 80;", "    access_log /var/log/nginx/a.log;\n    listen 80;"), "http_server_has_logs"],
    ["unbalanced", `${site}}\n`, "unparsable"],
  ]) {
    assert.throws(() => candidate(text ?? "server {\n    server_name staging.fanmind.ch;\n}\n"), reason(code), label);
  }
  const edited = candidate(site).replace("        access_log off;\n", "");
  assert.throws(() => boundaryState(edited), reason("managed_blocks_changed"));
});

test("the site file is taken from the nginx dump and Staging is never selected", () => {
  const dump = (entries) => entries.map(([path, text]) => `# configuration file ${path}:\n${text}\n`).join("");
  const main = ["/etc/nginx/nginx.conf", "events {}\nhttp { include /etc/nginx/sites-enabled/*; }"];
  const stagingEntry = ["/etc/nginx/sites-enabled/fanmind-staging", staging];
  assert.equal(locateSiteFile(dump([main, stagingEntry, ["/etc/nginx/sites-enabled/fanmind", site]])), "/etc/nginx/sites-enabled/fanmind");
  assert.throws(() => locateSiteFile(dump([main, stagingEntry])), reason("site_file_not_unique"));
  assert.throws(() => locateSiteFile(dump([["/etc/nginx/sites-enabled/a", site], ["/etc/nginx/sites-enabled/b", site]])), reason("site_file_not_unique"));
  assert.throws(() => locateSiteFile(dump([["/etc/nginx/conf.d/fanmind.conf", site]])), reason("site_file_unexpected"));
  assert.throws(() => locateSiteFile(dump([["/etc/nginx/sites-enabled/fanmind-staging", site]])), reason("site_file_unexpected"));
});

test("workflow is manual, main-, commit-, Owner- and production-bound", async () => {
  const workflow = await read(workflowPath);
  const trigger = workflow.slice(workflow.indexOf("\non:\n"), workflow.indexOf("\nconcurrency:"));
  assert.deepEqual(trigger.match(/^ {2}\S+/gmu), ["  workflow_dispatch:"]);
  for (const binding of [
    "options: [inspect, apply, rollback]",
    "github.ref == 'refs/heads/main'",
    "github.actor_id == '270165082'",
    "github.triggering_actor == github.actor",
    "inputs.confirmation == format('{0}-fanmind-production-webhook-log-boundary', inputs.action)",
    "inputs.reviewed_commit == github.sha",
    "environment: production",
    "runs-on: [self-hosted, fanmind-prod, exoscale, linux, x64]",
    '"fanmind-prod-01-exoscale"',
    "permissions:\n  contents: read\n",
    "group: fanmind-production-deploy\n  cancel-in-progress: false",
    "persist-credentials: false",
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
  ]) assert.ok(workflow.includes(binding), binding);
  assert.equal(workflow.match(/uses:/gu).length, 1);
  assert.doesNotMatch(workflow, /certbot|systemctl (?:restart|stop|start)\b|pm2|secrets\.|permissions:\s*write|--show-error/u);
  const writes = workflow.split("\n").map((line) => line.trim())
    .filter((line) => /sudo (?:install|cp|mv|tee|rm|ln|sed|truncate)\b/u.test(line));
  // Besides the backup, the site file only changes by an atomic rename.
  assert.deepEqual(writes, [
    'sudo cp -p "$1" "$incoming" || return 1',
    'sudo cp -p "$CONFIG" "$incoming" || return 1',
    'sudo cp "$1" "$incoming" || return 1',
    'sudo mv -T "$incoming" "$CONFIG"',
    'sudo cp -p "$CONFIG" "$previous"',
  ]);
});

test("a waiting apply stops when main has moved on, a rollback does not ask", async () => {
  const workflow = await read(workflowPath);
  const start = workflow.indexOf("      - name: Stop an apply that main has overtaken\n");
  const step = workflow.slice(start, workflow.indexOf("\n      - name:", start + 10));
  assert.ok(start > workflow.indexOf("actions/checkout@") && start < workflow.indexOf("- name: Verify Production DNS target"));
  assert.match(step, /\n {8}if: inputs\.action == 'apply'\n/u);
  const script = step.slice(step.indexOf("run: |\n") + 7).replace(/^ {10}/gmu, "");
  const run = (git) => spawnSync("bash", ["-c", `git() { ${git}; }\n${script}`], { encoding: "utf8", env: { ...process.env, GITHUB_SHA: "a".repeat(40) } }).status;
  const main = (sha) => `printf '%s\\trefs/heads/main\\n' ${sha}`;
  assert.equal(run(main("a".repeat(40))), 0);
  assert.equal(run(main("b".repeat(40))), 1);
  assert.notEqual(run("return 2"), 0, "an unreadable main never counts as current");
});

// Runs the reviewed step script itself. Host commands are shell functions; the
// nginx paths point into a fresh temporary directory.
async function runStep({ action = "apply", configuration = site, env = {}, root }) {
  const workflow = await read(workflowPath);
  const marker = "      - name: Inspect, apply or roll back the Production webhook log boundary\n        shell: bash\n        run: |\n";
  assert.ok(workflow.includes(marker));
  const fresh = !root;
  root ??= (await mkdtemp(join(tmpdir(), "fanmind-production-webhook-"))).replaceAll("\\", "/");
  const config = `${root}/sites-available/fanmind`;
  if (fresh) {
    spawnSync("bash", ["-c", `mkdir -p "${root}/sites-available" "${root}/sites-enabled"`]);
    // Stands in for the symlink: the file holds the link target.
    await writeFile(`${root}/sites-enabled/fanmind`, config);
    await writeFile(config, configuration);
    await writeFile(`${root}/access.log`, "GET /old?hub.verify_token=synthetic-never-printed\n");
  }
  const tool = resolve(toolPath).replaceAll("\\", "/");
  const script = workflow.slice(workflow.indexOf(marker) + marker.length)
    .replace(/^ {10}/gmu, "")
    .replace('NGINX_DIR="/etc/nginx"', () => `NGINX_DIR="${root}"`)
    .replace('LOG_DIR="/var/log/nginx"', () => `LOG_DIR="${root}"`)
    .replace('NODE="/usr/bin/node"', () => `NODE="${process.execPath.replaceAll("\\", "/")}"`)
    .replace('TOOL="scripts/operations/production-nginx-webhook-boundary.mjs"', () => `TOOL="${tool}"`);
  assert.ok(script.includes(`NGINX_DIR="${root}"`) && script.includes(`LOG_DIR="${root}"`));
  const stubs = `
sudo() { "$@"; }
sleep() { :; }
readlink() {
  # nginx -T names /etc/nginx; the files live in the temporary directory.
  local path="$2"
  case "$path" in /etc/nginx/*) path="${root}\${path#/etc/nginx}" ;; esac
  case "$path" in
    */sites-enabled/*) if [ -f "$path" ]; then cat "$path"; else echo "$path"; fi ;;
    *) echo "$path" ;;
  esac
}
changed() { grep -q 'fanmind-webhook-log-boundary' "${config}"; }
cp() {
  if [ "\${RACE:-}" = 1 ] && [[ "\${@: -1}" == *.before-webhook-blocks.* ]]; then echo '# concurrent edit' >> "${config}"; fi
  command cp "$@"
}
nginx() {
  if [ "\${BROKEN_ELSEWHERE:-}" = 1 ]; then return 1; fi
  if [ "\${BROKEN:-}" = 1 ] && changed; then return 1; fi
  if [ "\$1" = -T ]; then
    printf '# configuration file /etc/nginx/sites-enabled/fanmind:\\n'
    cat "${config}"
    return 0
  fi
  if [ "\${FAIL_NGINX_BEFORE:-}" = 1 ]; then echo synthetic-never-printed >&2; return 1; fi
  if [ "\${FAIL_NGINX_AFTER:-}" = 1 ] && changed; then echo synthetic-never-printed >&2; return 1; fi
}
systemctl() {
  echo "$*" >> "${root}/systemctl.trace"
  if [ "\${RELOAD_BROKEN:-}" = 1 ] && [ "$1" = reload ]; then return 1; fi
  if [ "\${FAIL_RELOAD:-}" = 1 ] && [ "$1" = reload ] && changed; then return 1; fi
}
curl() {
  local url="\${@: -1}"
  if [ -n "\${HANG:-}" ] && changed; then
    bash -c 'kill -"$1" "$2"; sleep 8; : > "$3"' hang "$HANG" $$ "${root}/hang.done" >/dev/null 2>&1
  fi
  if [ "\${SITE_DOWN:-}" = 1 ]; then return 7; fi
  case "$url" in
    https://fanmind.ch/api/version) if [ "\${FAIL_PRODUCTION_AFTER:-}" = 1 ] && changed; then return 22; fi ;;
    https://staging.fanmind.ch/*) if [ "\${FAIL_STAGING_AFTER:-}" = 1 ] && changed; then return 22; fi ;;
  esac
  case "$url" in
    *fm_boundary_www=*) if [ "\${WWW_LOGGED:-}" = 1 ]; then echo "$url" >> "${root}/access.log"; fi ;;
    *fm_boundary_control=*) echo "$url" >> "${root}/access.log" ;;
    *fm_boundary_probe=*) if [ "\${LEAK:-}" = 1 ] || ! changed; then echo "$url" >> "${root}/access.log"; fi ;;
  esac
}
`;
  // A file, because the whole script exceeds the Windows argument limit of bash.
  await writeFile(`${root}/step.sh`, `${stubs}\n${script}`);
  // Output goes to a file, so that an orphaned command cannot keep a pipe open.
  const result = spawnSync("bash", ["-c", 'exec bash "$1" > "$2" 2>&1', "step", `${root}/step.sh`, `${root}/step.out`], {
    env: {
      ...process.env, ACTION: action, BACKUP_RUN: "", RUNNER_TEMP: root,
      GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1", ...env,
    },
    encoding: "utf8",
    timeout: 120_000,
  });
  const files = await readdir(`${root}/sites-available`);
  const trace = (await readdir(root)).includes("systemctl.trace") ? await read(`${root}/systemctl.trace`) : "";
  const output = await read(`${root}/step.out`);
  assert.doesNotMatch(output, /synthetic-never-printed|fmprobe|proxy_pass/u);
  return {
    root,
    hangPending: !(await readdir(root)).includes("hang.done"),
    status: result.status,
    output,
    files: files.sort(),
    configuration: await readFile(config, "utf8"),
    reloads: trace.split("\n").filter((line) => line === "reload nginx").length,
  };
}
const backupName = "fanmind.before-webhook-blocks.run-7-1";

test("inspect reports yes/no values and changes nothing", async () => {
  const run = await runStep({ action: "inspect" });
  assert.equal(run.status, 0, run.output);
  assert.match(run.output, /SITE_FILE_SUPPORTED=yes\nBOUNDARY_IN_FILE=no\nREQUEST_LOG_FOUND=yes\nWEBHOOK_QUERIES_LOGGED_NOW=yes\n/u);
  assert.equal(run.configuration, site);
  assert.deepEqual(run.files, ["fanmind"]);
  assert.equal(run.reloads, 0);
});

test("apply installs with a backup, proves the running nginx and rollback restores it", async () => {
  const applied = await runStep({});
  assert.equal(applied.status, 0, applied.output);
  assert.equal(applied.configuration.replace(/\r\n/gu, "\n"), candidate(site));
  assert.deepEqual(applied.files, ["fanmind", backupName]);
  assert.equal(applied.reloads, 1);
  assert.match(applied.output, /WEBHOOK_QUERIES_LOGGED_BEFORE=yes/u);
  assert.match(applied.output, /RUNNING_NGINX_USES_BOUNDARY=yes/u);

  const again = await runStep({ root: applied.root });
  assert.equal(again.status, 0, again.output);
  assert.match(again.output, /BOUNDARY_ALREADY_IN_FILE=yes/u);
  assert.equal(again.reloads, 1);

  const back = await runStep({ action: "rollback", root: applied.root, env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8" } });
  assert.equal(back.status, 0, back.output);
  assert.match(back.output, /ROLLBACK_COMPLETE=yes/u);
  assert.equal(back.configuration, site);
  assert.equal(back.reloads, 2);
});

test("rollback refuses a wrong backup name or a live file edited afterwards", async () => {
  const applied = await runStep({});
  const edited = `${applied.configuration}# later edit\n`;
  await writeFile(`${applied.root}/sites-available/fanmind`, edited);
  for (const backupRun of ["", "7-1/../x", "9-9", "7-1"]) {
    const run = await runStep({ action: "rollback", root: applied.root, env: { BACKUP_RUN: backupRun, GITHUB_RUN_ID: "8" } });
    assert.notEqual(run.status, 0, run.output);
    assert.equal(run.configuration, edited, backupRun);
    assert.equal(run.reloads, 1, backupRun);
  }
});

test("preflight failures change nothing", async () => {
  for (const [label, options] of [
    ["broken nginx before", { env: { FAIL_NGINX_BEFORE: "1" } }],
    ["Staging file", { configuration: staging }],
    ["other site", { configuration: site.replaceAll("www.fanmind.ch", "other.example") }],
    ["unsupported shape", { configuration: inTls("    rewrite ^/a /b;") }],
  ]) {
    const run = await runStep(options);
    assert.notEqual(run.status, 0, `${label}: ${run.output}`);
    assert.equal(run.configuration, options.configuration ?? site, label);
    assert.deepEqual(run.files, ["fanmind"], label);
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
    const run = await runStep({ env: { [failure]: "1" } });
    assert.notEqual(run.status, 0, `${failure}: ${run.output}`);
    assert.equal(run.configuration, site, failure);
    assert.match(run.output, /NGINX_RESTORED=yes/u, failure);
    assert.equal(run.reloads, reloads, failure);
    assert.doesNotMatch(run.output, /NGINX_CHANGED=yes/u, failure);
  }
});

test("rollback works while the configuration is invalid and ends green once nginx and the site are fine", async () => {
  const applied = await runStep({});
  const back = await runStep({ action: "rollback", root: applied.root, env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8", BROKEN: "1" } });
  assert.equal(back.status, 0, back.output);
  assert.equal(back.configuration, site);
  assert.equal(back.reloads, 2);
  assert.match(back.output, /ROLLBACK_COMPLETE=yes/u);
  assert.doesNotMatch(back.output, /Restoring the previous|NGINX_BOUNDARY_REASON/u);
});

test("rollback keeps the restored file but ends red while the disturbance remains", async () => {
  for (const [label, env, line] of [
    ["site down", { SITE_DOWN: "1" }, /PRODUCTION_AFTER_OK=no/u],
    ["reload fails", { BROKEN: "1", RELOAD_BROKEN: "1" }, /NGINX_RELOADED=no/u],
  ]) {
    const applied = await runStep({});
    const back = await runStep({ action: "rollback", root: applied.root, env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8", ...env } });
    assert.notEqual(back.status, 0, `${label}: ${back.output}`);
    assert.match(back.output, line, label);
    assert.match(back.output, /The file was restored and stays/u, label);
    assert.doesNotMatch(back.output, /ROLLBACK_COMPLETE|Restoring the previous/u, label);
    assert.equal(back.configuration, site, label);
  }
});

test("the enabled link is found by its target and must be the only one", async () => {
  for (const [label, links, succeeds] of [
    ["other link name", ["fanmind.conf"], true],
    ["two links", ["fanmind", "fanmind.conf"], false],
    ["no link", [], false],
  ]) {
    const applied = await runStep({});
    const enabled = `${applied.root}/sites-enabled`;
    // An unrelated target takes the place of the removed link.
    await writeFile(`${enabled}/fanmind`, links.includes("fanmind") ? `${applied.root}/sites-available/fanmind` : "/elsewhere");
    if (links.includes("fanmind.conf")) await writeFile(`${enabled}/fanmind.conf`, `${applied.root}/sites-available/fanmind`);
    const back = await runStep({ action: "rollback", root: applied.root, env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8", BROKEN: "1" } });
    assert.equal(back.status === 0, succeeds, `${label}: ${back.output}`);
    assert.equal(back.configuration, succeeds ? site : applied.configuration, label);
    if (!succeeds) assert.match(back.output, /Not exactly one enabled link/u, label);
  }
});

test("rollback without a readable configuration needs exactly one backup of that run", async () => {
  const applied = await runStep({});
  await writeFile(`${applied.root}/sites-available/other.before-webhook-blocks.run-7-1`, site);
  const back = await runStep({
    action: "rollback", root: applied.root,
    env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8", BROKEN: "1" },
  });
  assert.notEqual(back.status, 0, back.output);
  assert.match(back.output, /No single backup of that run exists/u);
  assert.equal(back.configuration, applied.configuration);
});

test("apply and inspect still stop when something is already broken", async () => {
  for (const env of [{ FAIL_NGINX_BEFORE: "1" }, { SITE_DOWN: "1" }]) {
    const run = await runStep({ env });
    assert.notEqual(run.status, 0, run.output);
    assert.equal(run.configuration, site);
    assert.equal(run.reloads, 0);
  }
});

test("a signal during a hanging request restores before the request ends", async () => {
  for (const signal of ["INT", "TERM"]) {
    const run = await runStep({ env: { HANG: signal } });
    assert.notEqual(run.status, 0, run.output);
    assert.match(run.output, /NGINX_RESTORED=yes/u, signal);
    assert.ok(run.hangPending, signal);
    assert.equal(run.configuration, site, signal);
  }
});

test("an edit between candidate and backup stops apply without overwriting it", async () => {
  const run = await runStep({ env: { RACE: "1" } });
  assert.notEqual(run.status, 0, run.output);
  assert.match(run.output, /changed during the run/u);
  assert.equal(run.configuration, `${site}# concurrent edit\n`);
  assert.equal(run.reloads, 0);
});

test("rollback keeps the restored file when the configuration stays invalid elsewhere", async () => {
  const applied = await runStep({});
  const back = await runStep({
    action: "rollback", root: applied.root,
    env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8", BROKEN_ELSEWHERE: "1" },
  });
  assert.notEqual(back.status, 0, back.output);
  assert.match(back.output, /NGINX_CONFIG_VALID_AFTER=no/u);
  assert.equal(back.configuration, site);
  assert.equal(back.reloads, 1);
});

test("a still logging www HTTPS server is reported without stopping", async () => {
  for (const [env, answer] of [[{ WWW_LOGGED: "1" }, "yes"], [{}, "no"]]) {
    const applied = await runStep({ env });
    assert.equal(applied.status, 0, applied.output);
    assert.match(applied.output, new RegExp(`WWW_HTTPS_STILL_LOGGED=${answer}`, "u"));
    for (const action of ["apply", "inspect"]) {
      const run = await runStep({ action, env, root: applied.root });
      assert.equal(run.status, 0, run.output);
      assert.match(run.output, new RegExp(`WWW_HTTPS_STILL_LOGGED=${answer}`, "u"), action);
    }
  }
});

test("apply and rollback keep the mode of the site file", { skip: process.platform === "win32" }, async () => {
  const first = await runStep({ action: "inspect" });
  const config = `${first.root}/sites-available/fanmind`;
  await chmod(config, 0o640);
  const applied = await runStep({ root: first.root });
  assert.equal(applied.status, 0, applied.output);
  assert.equal((await stat(config)).mode & 0o777, 0o640);
  const back = await runStep({ action: "rollback", root: first.root, env: { BACKUP_RUN: "7-1", GITHUB_RUN_ID: "8" } });
  assert.equal(back.status, 0, back.output);
  assert.equal((await stat(config)).mode & 0o777, 0o640);
});
