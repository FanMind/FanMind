# Inserts the three reviewed webhook locations into the existing Staging TLS
# virtual host. The blocks are copied byte for byte from the versioned HTTP
# configuration and placed directly before "location / {" of the single server
# that has "listen 443 ssl". Anything unexpected exits non-zero without output:
# webhook directives already present, several or no TLS servers, several or no
# root locations, text outside server blocks, or unbalanced braces.
#
# Usage: awk -v blocks_from=ops/nginx/fanmind-staging.http.conf -f <this> CURRENT

function fail(reason) {
  if (failure == "") failure = reason
  exit 1
}

BEGIN {
  if (blocks_from == "") fail("missing blocks_from")
  while ((getline source < blocks_from) > 0) {
    sub(/\r$/, "", source)
    if (source == "    location = /api/webhooks/whatsapp {") copying = 1
    if (copying && source == "    location / {") {
      complete = 1
      break
    }
    if (copying) {
      block[++block_lines] = source
      if (source == "    location = /api/webhooks/whatsapp {" ||
          source == "    location = /api/webhooks/meta {" ||
          source == "    location ~* ^/api/webhooks/(whatsapp|meta)(/|$) {") {
        reviewed_locations += 1
      }
    }
  }
  if (!complete || reviewed_locations != 3) fail("reviewed webhook blocks not found")
}

{
  lines[NR] = $0
  code = $0
  sub(/\r$/, "", code)
  sub(/#.*/, "", code)

  if (index(code, "/api/webhooks") > 0) fail("webhook directives are already present")

  if (depth == 0) {
    if (code ~ /^[[:space:]]*$/) next
    if (code !~ /^[[:space:]]*server[[:space:]]*\{[[:space:]]*$/) fail("unexpected text outside server blocks")
    servers += 1
  }
  if (depth == 1) {
    if (code ~ /^[[:space:]]*listen[[:space:]]+443[[:space:]]+ssl[[:space:]]*;[[:space:]]*$/) tls_listens[servers] += 1
    if (code ~ /^[[:space:]]*location[[:space:]]+\/[[:space:]]*\{[[:space:]]*$/) {
      roots[servers] += 1
      root_line[servers] = NR
    }
  }
  depth += gsub(/\{/, "{", code) - gsub(/\}/, "}", code)
  if (depth < 0) fail("unbalanced braces")
}

END {
  if (failure == "" && depth != 0) failure = "unbalanced braces"
  if (failure == "") {
    for (server = 1; server <= servers; server += 1) {
      if (tls_listens[server] > 0) {
        tls_servers += 1
        target = server
      }
    }
    if (tls_servers != 1 || tls_listens[target] != 1) failure = "expected exactly one server with listen 443 ssl"
    else if (roots[target] != 1) failure = "expected exactly one location / in the TLS server"
  }
  if (failure != "") {
    print "insert-staging-nginx-webhook-locations: " failure > "/dev/stderr"
    exit 1
  }
  for (position = 1; position <= NR; position += 1) {
    if (position == root_line[target]) {
      ending = (lines[position] ~ /\r$/) ? "\r" : ""
      for (entry = 1; entry <= block_lines; entry += 1) print block[entry] ending
    }
    print lines[position]
  }
}
