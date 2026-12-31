#!/usr/bin/env node
// Text transformation for the fanmind.ch nginx site file. Reads stdin and never
// touches the host. Failures print a fixed reason code, never file content.
//   locate    stdin: `nginx -T` output; prints the one file declaring fanmind.ch
//   candidate stdin: site file; prints it with the webhook boundary added
//   state     stdin: site file; prints already-valid or missing
//   matches A stdin: live file; succeeds when it equals candidate(file A)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HOST = "fanmind.ch";
const OWN_NAMES = new Set([HOST, `www.${HOST}`]);
const BEGIN = "# BEGIN fanmind-webhook-log-boundary";
const END = "# END fanmind-webhook-log-boundary";
const MANAGED = /^[ \t]*# BEGIN fanmind-webhook-log-boundary\r?\n(?:(?![ \t]*# BEGIN ).*\r?\n)*?[ \t]*# END fanmind-webhook-log-boundary\r?\n/gmu;
const LOCATIONS = [
  "location = /api/webhooks/whatsapp {",
  "location = /api/webhooks/meta {",
  "location ~* ^/api/webhooks/(whatsapp|meta)(/|$) {",
];
const ROUTES = ["/api/webhooks/whatsapp", "/api/webhooks/meta"];
const SILENT = ["access_log off;", "error_log /dev/null crit;"];
const CERTBOT_INCLUDE = "/etc/letsencrypt/options-ssl-nginx.conf";
const PROXY_INCLUDES = new Set(["proxy_params", "/etc/nginx/proxy_params"]);

export class BoundaryError extends Error {}
const fail = (code) => { throw new BoundaryError(code); };

// Minimal nginx grammar: words, quoted words, comments, ";", "{" and "}".
export function parse(text) {
  const root = { words: [], children: [] };
  const stack = [root];
  let words = [];
  let start = -1;
  let at = 0;
  const take = (word, from) => { if (!words.length) start = from; words.push(word); };
  while (at < text.length) {
    const character = text[at];
    if (/\s/u.test(character)) { at += 1; continue; }
    if (character === "#") {
      while (at < text.length && text[at] !== "\n") at += 1;
      continue;
    }
    if (character === ";") {
      if (!words.length) fail("unparsable");
      stack.at(-1).children.push({ words, start, end: at + 1 });
      words = [];
      at += 1;
      continue;
    }
    if (character === "{") {
      if (!words.length) fail("unparsable");
      const node = { words, start, open: at, children: [] };
      stack.at(-1).children.push(node);
      stack.push(node);
      words = [];
      at += 1;
      continue;
    }
    if (character === "}") {
      if (words.length || stack.length === 1) fail("unparsable");
      const node = stack.pop();
      node.close = at;
      node.end = at + 1;
      at += 1;
      continue;
    }
    const from = at;
    if (character === '"' || character === "'") {
      at += 1;
      while (at < text.length && text[at] !== character) at += text[at] === "\\" ? 2 : 1;
      if (at >= text.length) fail("unparsable");
      at += 1;
      take(text.slice(from + 1, at - 1), from);
      continue;
    }
    while (at < text.length && !/[\s;{}]/u.test(text[at])) {
      if (text[at] === "\\") at += 2;
      else if (text[at] === "$" && text[at + 1] === "{") {
        const closing = text.indexOf("}", at);
        if (closing < 0) fail("unparsable");
        at = closing + 1;
      } else at += 1;
    }
    take(text.slice(from, at), from);
  }
  if (words.length || stack.length !== 1) fail("unparsable");
  return root.children;
}

const walk = (nodes) => nodes.flatMap((node) => [node, ...walk(node.children ?? [])]);
const directives = (node, name) => node.children.filter((child) => child.words[0] === name);
const statement = (node) => `${node.words.join(" ")}${node.children ? " {" : ";"}`;
const serverNames = (server) => directives(server, "server_name").flatMap((child) => child.words.slice(1));
const listens = (server, port) => {
  const all = directives(server, "listen");
  if (!all.length) return port === 80;
  return all.some(({ words }) => words[1] === String(port) || words[1]?.endsWith(`:${port}`));
};

// The file named by `nginx -T` that declares fanmind.ch. Exactly one is allowed.
export function locateSiteFile(dump) {
  const parts = dump.replace(/\r\n/gu, "\n").split(/^# configuration file (.+):$/mu);
  const found = new Set();
  for (let index = 1; index < parts.length; index += 2) {
    if (!/(?<![\w.-])(?:www\.)?fanmind\.ch(?![\w.-])/u.test(parts[index + 1])) continue;
    const declares = walk(parse(parts[index + 1])).some((node) =>
      node.words[0] === "server_name" && node.words.slice(1).some((name) => OWN_NAMES.has(name)));
    if (declares) found.add(parts[index]);
  }
  if (found.size !== 1) fail("site_file_not_unique");
  const [path] = found;
  if (!/^\/etc\/nginx\/sites-(?:enabled|available)\/[A-Za-z0-9._-]+$/u.test(path) || /staging/iu.test(path)) {
    fail("site_file_unexpected");
  }
  return path;
}

// Whole lines only, so that nothing else on a line is ever moved or dropped.
function lineStart(text, position) {
  const from = text.lastIndexOf("\n", position - 1) + 1;
  if (!/^[ \t]*$/u.test(text.slice(from, position))) fail("unsupported_line_layout");
  return from;
}
function lineEnd(text, position) {
  const next = text.indexOf("\n", position);
  if (next < 0 || !/^[ \t]*(?:#.*)?\r?$/u.test(text.slice(position, next))) fail("unsupported_line_layout");
  return next + 1;
}

// Every location must leave all webhook paths to the three inserted blocks.
function checkOtherLocation(node) {
  const [, first, second] = node.words;
  if (node.words.join(" ").includes("api/webhooks")) fail("foreign_webhook_location");
  if (first === "=" || first === "~" || first === "~*" || first?.startsWith("@")) return;
  const path = first === "^~" ? second : first;
  if (path === "/") { if (first === "^~") fail("foreign_webhook_location"); return; }
  if (ROUTES.some((route) => route.startsWith(path))) fail("foreign_webhook_location");
}

function checkTarget(server) {
  for (const child of server.children) {
    const [name] = child.words;
    if (name === "include" && child.words[1] !== CERTBOT_INCLUDE) fail("unreviewed_include");
    // A redirect for the www name only never handles a fanmind.ch request.
    const wwwOnly = child.words.join(" ") === `if ($host = www.${HOST})` &&
      child.children?.every((inner) => inner.words[0] === "return");
    if (["rewrite", "return", "try_files", "error_page", "mirror", "auth_request", "post_action"].includes(name) ||
        (name === "if" && !wwwOnly) ||
        (name === "proxy_intercept_errors" && child.words[1] !== "off")) fail("server_request_flow");
  }
  if (walk(server.children).some((node) => node.words[0] === "proxy_intercept_errors" && node.words[1] !== "off")) {
    fail("server_request_flow");
  }
}

// Copies the body of the site's own "location /" (same upstream and headers)
// and only replaces its log directives.
function webhookBlocks(text, rootLocation, newline) {
  const allowed = (node) => !node.children &&
    !["rewrite", "return", "try_files", "error_page", "mirror", "auth_request", "post_action"].includes(node.words[0]) &&
    (node.words[0] !== "include" || PROXY_INCLUDES.has(node.words[1]));
  if (!rootLocation.children.every(allowed)) fail("root_location_unsupported");
  const proxies = directives(rootLocation, "proxy_pass");
  if (proxies.length !== 1 || !/^http:\/\/[A-Za-z0-9_.-]+(?::\d+)?$/u.test(proxies[0].words[1] ?? "")) {
    fail("root_location_unsupported");
  }
  // 3001 is the Staging application on the same host.
  if (proxies[0].words[1].endsWith(":3001")) fail("staging_upstream");
  const from = lineEnd(text, rootLocation.open + 1);
  let body = text.slice(from, lineStart(text, rootLocation.close));
  for (const node of rootLocation.children.filter(({ words }) => /^(?:access|error)_log$/u.test(words[0])).reverse()) {
    const first = lineStart(text, node.start);
    body = body.slice(0, first - from) + body.slice(lineEnd(text, node.end) - from);
  }
  const indent = /^[ \t]*/u.exec(text.slice(lineStart(text, rootLocation.start)))[0];
  return LOCATIONS.map((header) => [
    `${indent}${header}`,
    ...SILENT.map((line) => `${indent}    ${line}`),
    `${body}${indent}}`,
    "",
  ].join(newline)).join("");
}

// Expects a file without managed markers.
function addBoundary(text) {
  if (/fanmind-webhook-log-boundary/u.test(text)) fail("foreign_marker");
  if (/staging\.fanmind\.ch|fanmind-staging/u.test(text)) fail("staging_file");
  const top = parse(text);
  if (top.some((node) => !["server", "upstream", "map"].includes(node.words[0]))) fail("unexpected_top_level");
  const servers = top.filter((node) => node.words[0] === "server" && node.children);
  // Only this site may live in the file: no other server block is ever edited.
  if (!servers.length || servers.some((server) => !serverNames(server).length ||
      serverNames(server).some((name) => !OWN_NAMES.has(name)))) fail("foreign_server_name");
  const targets = servers.filter((server) => listens(server, 443) && serverNames(server).includes(HOST));
  if (targets.length !== 1) fail("tls_server_not_unique");
  const [target] = targets;
  checkTarget(target);
  if (!servers.some((server) => listens(server, 80) && serverNames(server).includes(HOST))) {
    fail("http_server_missing");
  }

  const newline = text.includes("\r\n") ? "\r\n" : "\n";
  const locations = directives(target, "location");
  const roots = locations.filter((node) => node.words.length === 2 && node.words[1] === "/" && node.children);
  if (roots.length !== 1) fail("root_location_not_unique");
  locations.filter((node) => node !== roots[0]).forEach(checkOtherLocation);
  const managed = (indent, content) => `${indent}${BEGIN}${newline}${content}${indent}${END}${newline}`;
  // The first matching regex wins, so the reviewed one goes before any other.
  const anchor = locations.find((node) => node === roots[0] || node.words[1] === "~" || node.words[1] === "~*");
  const insertions = [{
    at: lineStart(text, anchor.start),
    text: managed("    ", webhookBlocks(text, roots[0], newline)),
  }];

  for (const server of servers.filter((entry) => entry !== target)) {
    const all = walk(server.children);
    if (all.some((node) => /_pass$/u.test(node.words[0]))) fail("second_proxying_server");
    if (listens(server, 443)) continue;
    // nginx redirects before it selects a location: the whole server is silent.
    const logs = all.filter((node) => /^(?:access|error)_log$/u.test(node.words[0]));
    if (all.some((node) => node.words[0] === "include")) fail("unreviewed_include");
    if (logs.length) {
      const own = logs.map(statement).sort().join("");
      if (own !== [...SILENT].sort().join("") || !logs.every((node) => server.children.includes(node))) {
        fail("http_server_has_logs");
      }
      continue;
    }
    insertions.push({
      at: lineEnd(text, server.open + 1),
      text: managed("    ", SILENT.map((line) => `    ${line}${newline}`).join("")),
    });
  }

  return insertions.sort((a, b) => b.at - a.at)
    .reduce((result, entry) => result.slice(0, entry.at) + entry.text + result.slice(entry.at), text);
}

export function candidate(text) {
  if (/fanmind-webhook-log-boundary/u.test(text)) fail("already_managed");
  return addBoundary(text);
}

// "already-valid" only when the managed parts are exactly what would be added now.
export function boundaryState(text) {
  const stripped = text.replace(MANAGED, "");
  const expected = addBoundary(stripped);
  if (stripped === text) return "missing";
  if (expected !== text) fail("managed_blocks_changed");
  return "already-valid";
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [mode, file] = process.argv.slice(2);
    const input = readFileSync(0, "utf8");
    if (mode === "locate") process.stdout.write(`${locateSiteFile(input)}\n`);
    else if (mode === "candidate") process.stdout.write(candidate(input));
    else if (mode === "state") process.stdout.write(`${boundaryState(input)}\n`);
    else if (mode === "matches" && file) {
      if (candidate(readFileSync(file, "utf8")) !== input) fail("live_file_differs");
    } else fail("usage");
  } catch (error) {
    console.error(`NGINX_BOUNDARY_REASON=${error instanceof BoundaryError ? error.message : "operation_failed"}`);
    process.exitCode = 1;
  }
}
