# Certbot --redirect creates its own port 80 server without any log settings.
# Its server level redirect runs before location matching, so the whole plain
# HTTP server must be silent or hub.verify_token reaches the nginx logs.
# Adds both directives to every server block without a 443 listener and leaves
# a block with existing log directives untouched for the boundary verifier.

function flush_server(    position) {
  for (position = 1; position <= count; position += 1) {
    print block[position]
    if (position == 1 && !tls && !logs) {
      print "    access_log off;" ending
      print "    error_log /dev/null crit;" ending
    }
  }
  count = 0
}

{
  code = $0
  sub(/#.*/, "", code)
  if (depth == 0 && code ~ /^[[:space:]]*server[[:space:]]*\{[[:space:]]*$/) {
    in_server = 1
    tls = 0
    logs = 0
    ending = ($0 ~ /\r$/) ? "\r" : ""
  }
  if (!in_server) {
    print
    next
  }
  block[++count] = $0
  if (code ~ /^[[:space:]]*listen[[:space:]]+([^;[:space:]]*:)?443([[:space:]]|;)/) tls = 1
  if (code ~ /^[[:space:]]*(access_log|error_log)[[:space:]]/) logs = 1
  depth += gsub(/\{/, "{", code) - gsub(/\}/, "}", code)
  if (depth == 0) {
    flush_server()
    in_server = 0
  }
}

END {
  flush_server()
}
