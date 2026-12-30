function without_comment(source,    position, character, quote, escaped, result) {
  quote = ""
  escaped = 0
  result = ""

  for (position = 1; position <= length(source); position += 1) {
    character = substr(source, position, 1)
    if (escaped) {
      result = result character
      escaped = 0
      continue
    }
    if (quote != "" && character == "\\") {
      result = result character
      escaped = 1
      continue
    }
    if (quote != "") {
      result = result character
      if (character == quote) {
        quote = ""
      }
      continue
    }
    if (character == "\\") {
      result = result character
      escaped = 1
      continue
    }
    if (character == "\"" || character == "'") {
      quote = character
      result = result character
      continue
    }
    if (character == "#") {
      break
    }
    result = result character
  }

  return result
}

function canonical(source,    normalized) {
  normalized = source
  sub(/^[[:space:]]+/, "", normalized)
  sub(/[[:space:]]+$/, "", normalized)
  gsub(/[[:space:]]+/, " ", normalized)
  return normalized
}

function brace_count(source, expected,    position, character, quote, escaped, count) {
  quote = ""
  escaped = 0
  count = 0

  for (position = 1; position <= length(source); position += 1) {
    character = substr(source, position, 1)
    if (escaped) {
      escaped = 0
      continue
    }
    if (quote != "" && character == "\\") {
      escaped = 1
      continue
    }
    if (quote != "") {
      if (character == quote) {
        quote = ""
      }
      continue
    }
    if (character == "\\") {
      escaped = 1
      continue
    }
    if (character == "\"" || character == "'") {
      quote = character
      continue
    }
    if (character == expected) {
      count += 1
    }
  }

  return count
}

function listen_first_argument(directive,    body, tokens) {
  body = directive
  sub(/^listen /, "", body)
  sub(/;$/, "", body)
  split(body, tokens, " ")
  return tokens[1]
}

function normalized_decimal_port(value,    normalized) {
  if (value !~ /^[0-9]+$/) {
    return ""
  }
  normalized = value
  sub(/^0+/, "", normalized)
  return normalized == "" ? "0" : normalized
}

function listen_port(directive,    argument, port) {
  argument = listen_first_argument(directive)
  if (argument ~ /^[0-9]+$/) {
    return normalized_decimal_port(argument)
  }
  if (argument ~ /:[0-9]+$/) {
    port = argument
    sub(/^.*:/, "", port)
    return normalized_decimal_port(port)
  }
  return ""
}

function listen_has_option(directive, option,    body, tokens, count, position) {
  body = directive
  sub(/^listen /, "", body)
  sub(/;$/, "", body)
  count = split(body, tokens, " ")
  for (position = 2; position <= count; position += 1) {
    if (tokens[position] == option) {
      return 1
    }
  }
  return 0
}

function is_ipv6_listen(directive,    argument) {
  argument = listen_first_argument(directive)
  return argument ~ /^\[[^]]+\]:[0-9]+$/
}

function is_complete_config_line(directive, opened, closed, semicolons) {
  if (directive == "}") {
    return 1
  }
  if (opened == 0 && closed == 0 && semicolons == 1 &&
      directive ~ /;$/ &&
      (directive !~ /^include / ||
       directive == "include /etc/letsencrypt/options-ssl-nginx.conf;")) {
    return 1
  }
  if (opened == 1 && closed == 0 && semicolons == 0 &&
      directive ~ /^(location|if) .* \{$/) {
    return 1
  }
  return 0
}

function reset_location() {
  location_access_directives = 0
  location_access_off = 0
  location_error_directives = 0
  location_error_sink = 0
  location_proxy_directives = 0
  location_exact_proxy = 0
  location_includes = 0
  location_nested_blocks = 0
  location_compound_directives = 0
  location_http_version = 0
  location_header_host = 0
  location_header_real_ip = 0
  location_header_forwarded_for = 0
  location_header_forwarded_proto = 0
  location_header_upgrade = 0
  location_header_connection = 0
  location_unknown_directives = 0
}

function finish_location() {
  if (location_access_directives == 1 && location_access_off == 1 &&
      location_error_directives == 1 && location_error_sink == 1 &&
      location_proxy_directives == 1 && location_exact_proxy == 1 &&
      location_includes == 0 && location_nested_blocks == 0 &&
      location_compound_directives == 0 && location_http_version == 1 &&
      location_header_host == 1 && location_header_real_ip == 1 &&
      location_header_forwarded_for == 1 &&
      location_header_forwarded_proto == 1 &&
      location_header_upgrade == 1 && location_header_connection == 1 &&
      location_unknown_directives == 0) {
    if (location_route == "meta") valid_meta_locations += 1
    else if (location_route == "variant") valid_variant_locations += 1
    else valid_whatsapp_locations += 1
  } else {
    count_invalid_location()
  }
  in_protected_location = 0
}

function count_invalid_location() {
  if (location_route == "meta") invalid_meta_locations += 1
  else if (location_route == "variant") invalid_variant_locations += 1
  else invalid_whatsapp_locations += 1
}

function reset_server() {
  server_443_listens = 0
  server_insecure_443_listens = 0
  server_ipv6_443_listens = 0
  server_noncanonical_non_ipv6_443_listens = 0
  exact_tls_listens = 0
  server_name_directives = 0
  exact_server_names = 0
  certificate_directives = 0
  exact_certificates = 0
  certificate_key_directives = 0
  exact_certificate_keys = 0
  whatsapp_locations = 0
  valid_whatsapp_locations = 0
  invalid_whatsapp_locations = 0
  meta_locations = 0
  valid_meta_locations = 0
  invalid_meta_locations = 0
  variant_locations = 0
  valid_variant_locations = 0
  invalid_variant_locations = 0
  foreign_matching_locations = 0
  server_request_flow_directives = 0
  server_port_80_listens = 0
  server_access_log_lines = 0
  server_access_log_off = 0
  server_error_log_lines = 0
  server_error_log_sink = 0
  server_include_lines = 0
  in_protected_location = 0
  reset_location()
}

function finish_server() {
  if (in_protected_location) {
    count_invalid_location()
    in_protected_location = 0
  }

  # A plain HTTP server redirects before any location is selected, so only a
  # silent server level keeps webhook query strings out of its logs.
  if (server_443_listens == 0) {
    if (server_access_log_lines == 1 && server_access_log_off == 1 &&
        server_error_log_lines == 1 && server_error_log_sink == 1 &&
        server_include_lines == 0) {
      if (server_port_80_listens > 0 && server_name_directives == 1 &&
          exact_server_names == 1) {
        quiet_http_servers += 1
      }
    } else {
      logged_http_servers += 1
    }
  }

  if (server_443_listens > 0) {
    port_443_servers += 1
    if (server_port_80_listens > 0) tls_servers_with_http += 1
    media_diagnostic = sprintf("tls_listens=%d,insecure=%d,ipv_six=%d,noncanonical=%d,names=%d,exact_names=%d,certificates=%d,exact_certificates=%d,keys=%d,exact_keys=%d,whatsapp=%d,valid_whatsapp=%d,invalid_whatsapp=%d,request_flow=%d,meta=%d,valid_meta=%d,invalid_meta=%d,variant=%d,valid_variant=%d,invalid_variant=%d,foreign_matching=%d", exact_tls_listens, server_insecure_443_listens, server_ipv6_443_listens, server_noncanonical_non_ipv6_443_listens, server_name_directives, exact_server_names, certificate_directives, exact_certificates, certificate_key_directives, exact_certificate_keys, whatsapp_locations, valid_whatsapp_locations, invalid_whatsapp_locations, server_request_flow_directives, meta_locations, valid_meta_locations, invalid_meta_locations, variant_locations, valid_variant_locations, invalid_variant_locations, foreign_matching_locations)
    if (exact_tls_listens == 1 && server_insecure_443_listens == 0 &&
        server_ipv6_443_listens <= 1 &&
        server_noncanonical_non_ipv6_443_listens == 0 &&
        server_name_directives == 1 && exact_server_names == 1 &&
        certificate_directives == 1 && exact_certificates == 1 &&
        certificate_key_directives == 1 && exact_certificate_keys == 1 &&
        ((whatsapp_locations == 1 && valid_whatsapp_locations == 1 &&
          invalid_whatsapp_locations == 0) ||
         (media_route_mode && whatsapp_locations == 0 &&
          valid_whatsapp_locations == 0 && invalid_whatsapp_locations == 0)) &&
        ((meta_locations == 1 && valid_meta_locations == 1 &&
          invalid_meta_locations == 0) ||
         (media_route_mode && meta_locations == 0 &&
          valid_meta_locations == 0 && invalid_meta_locations == 0)) &&
        ((variant_locations == 1 && valid_variant_locations == 1 &&
          invalid_variant_locations == 0) ||
         (media_route_mode && variant_locations == 0 &&
          whatsapp_locations == 0 && meta_locations == 0)) &&
        foreign_matching_locations == 0 &&
        server_request_flow_directives == 0) {
      valid_tls_servers += 1
      if (media_route_mode && whatsapp_locations == 0) media_tls_without_whatsapp += 1
      if (media_route_mode && meta_locations == 0) media_tls_without_meta += 1
      valid_tls_server_end = NR
    }
  }

  in_server = 0
  server_depth = 0
}

BEGIN {
  # The media-only controller preserves a genuinely absent WhatsApp or Meta route.
  # Default verification still requires both; a present/aliased route stays strict.
  media_route_mode = (output_mode == "media_end_line" || output_mode == "media_diagnostic")
  variant_location = "location ~* ^/api/webhooks/(whatsapp|meta)(/|$) {"
  if (expected_certificate == "" || expected_certificate_key == "") {
    fatal = 1
    exit
  }
}

{
  line = without_comment($0)
  if (line ~ /^[[:space:]]*$/) {
    next
  }
  normalized = canonical(line)

  if (!in_server) {
    if (normalized == "server {") {
      in_server = 1
      server_depth = 1
      reset_server()
    } else {
      malformed = 1
    }
    next
  }

  current_depth = server_depth
  opened = brace_count(line, "{")
  closed = brace_count(line, "}")
  semicolons = brace_count(line, ";")
  starts_protected_location = 0

  if (!is_complete_config_line(normalized, opened, closed, semicolons)) {
    malformed = 1
  }

  if (index(normalized, "/api/webhooks/whatsapp") > 0 &&
      normalized ~ /(^|[;}][[:space:]]*)location /) {
    global_whatsapp_path_locations += 1
  }
  if (index(normalized, "/api/webhooks/meta") > 0 &&
      normalized ~ /(^|[;}][[:space:]]*)location /) {
    global_meta_path_locations += 1
  }

  if (normalized ~ /^access_log /) server_access_log_lines += 1
  if (normalized ~ /^error_log /) server_error_log_lines += 1
  if (normalized ~ /^include /) server_include_lines += 1

  # nginx prefers the first matching regex location, and "^~" suppresses regex
  # matching. Any such location other than the reviewed one could capture a
  # webhook variant and log its query string.
  if (normalized ~ /(^|[;{}][[:space:]]*)location ["']?(~|\^~)/ &&
      normalized != variant_location) {
    foreign_matching_locations += 1
  }

  if (current_depth == 1) {
    if (normalized == "access_log off;") server_access_log_off += 1
    if (normalized == "error_log /dev/null crit;") server_error_log_sink += 1
    if (normalized ~ /^listen / && listen_port(normalized) == "80" &&
        !is_ipv6_listen(normalized)) {
      server_port_80_listens += 1
    }
    if (normalized ~ /^listen / &&
        (index(normalized, "\"") > 0 || index(normalized, "'") > 0 ||
         index(normalized, "\\") > 0)) {
      malformed = 1
    }
    if (normalized ~ /^listen / && listen_port(normalized) == "443") {
      server_443_listens += 1
      if (normalized == "listen 443 ssl;") {
        exact_tls_listens += 1
      } else if (is_ipv6_listen(normalized)) {
        server_ipv6_443_listens += 1
      } else {
        server_noncanonical_non_ipv6_443_listens += 1
      }
      if (!listen_has_option(normalized, "ssl")) {
        server_insecure_443_listens += 1
      }
    }
    if (normalized ~ /^(rewrite|try_files|error_page|return|proxy_intercept_errors|mirror|auth_request|post_action|recursive_error_pages|rewrite_by_|access_by_)/ ||
        normalized ~ /^if .* \{$/) {
      server_request_flow_directives += 1
    }
    if (normalized ~ /^server_name /) {
      server_name_directives += 1
      if (normalized == "server_name staging.fanmind.ch;") {
        exact_server_names += 1
      }
    }
    if (normalized ~ /^ssl_certificate /) {
      certificate_directives += 1
      if (normalized == "ssl_certificate " expected_certificate ";") {
        exact_certificates += 1
      }
    }
    if (normalized ~ /^ssl_certificate_key /) {
      certificate_key_directives += 1
      if (normalized == "ssl_certificate_key " expected_certificate_key ";") {
        exact_certificate_keys += 1
      }
    }
    if (normalized == "location = /api/webhooks/whatsapp {") {
      global_whatsapp_locations += 1
      whatsapp_locations += 1
      in_protected_location = 1
      location_route = "whatsapp"
      protected_location_depth = current_depth + 1
      starts_protected_location = 1
      reset_location()
    }
    if (normalized == variant_location) {
      global_variant_locations += 1
      variant_locations += 1
      in_protected_location = 1
      location_route = "variant"
      protected_location_depth = current_depth + 1
      starts_protected_location = 1
      reset_location()
    }
    if (normalized == "location = /api/webhooks/meta {") {
      global_meta_locations += 1
      meta_locations += 1
      in_protected_location = 1
      location_route = "meta"
      protected_location_depth = current_depth + 1
      starts_protected_location = 1
      reset_location()
    }
  }

  if (in_protected_location && current_depth == protected_location_depth) {
    known_location_directive = 0
    if (normalized == "}") {
      known_location_directive = 1
    }
    if (normalized ~ /^access_log /) {
      location_access_directives += 1
      if (normalized == "access_log off;") {
        location_access_off += 1
        known_location_directive = 1
      }
    }
    if (normalized ~ /^error_log /) {
      location_error_directives += 1
      if (normalized == "error_log /dev/null crit;") {
        location_error_sink += 1
        known_location_directive = 1
      }
    }
    if (normalized ~ /^proxy_pass /) {
      location_proxy_directives += 1
      if (normalized == "proxy_pass http://127.0.0.1:3001;") {
        location_exact_proxy += 1
        known_location_directive = 1
      }
    }
    if (normalized == "proxy_http_version 1.1;") {
      location_http_version += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header Host $host;") {
      location_header_host += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header X-Real-IP $remote_addr;") {
      location_header_real_ip += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;") {
      location_header_forwarded_for += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header X-Forwarded-Proto $scheme;") {
      location_header_forwarded_proto += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header Upgrade $http_upgrade;") {
      location_header_upgrade += 1
      known_location_directive = 1
    }
    if (normalized == "proxy_set_header Connection \"upgrade\";") {
      location_header_connection += 1
      known_location_directive = 1
    }
    if (normalized ~ /^include /) {
      location_includes += 1
    }
    if (!starts_protected_location && opened > 0) {
      location_nested_blocks += opened
    }
    if (semicolons > 1) {
      location_compound_directives += 1
    }
    if (!known_location_directive) {
      location_unknown_directives += 1
    }
  }

  server_depth += opened - closed

  if (in_protected_location && server_depth < protected_location_depth) {
    finish_location()
  }
  if (server_depth == 0) {
    finish_server()
  } else if (server_depth < 0) {
    malformed = 1
    finish_server()
  }
}

END {
  whatsapp_boundary_invalid = (global_whatsapp_locations != 1 || global_whatsapp_path_locations != 1)
  if (media_route_mode && global_whatsapp_locations == 0 && global_whatsapp_path_locations == 0) {
    whatsapp_boundary_invalid = 0
  }
  if (media_route_mode && media_tls_without_whatsapp > 0 &&
      (global_whatsapp_locations != 0 || global_whatsapp_path_locations != 0)) {
    whatsapp_boundary_invalid = 1
  }
  meta_boundary_invalid = (global_meta_locations != 1 || global_meta_path_locations != 1)
  if (media_route_mode && global_meta_locations == 0 && global_meta_path_locations == 0) {
    meta_boundary_invalid = 0
  }
  if (media_route_mode && media_tls_without_meta > 0 &&
      (global_meta_locations != 0 || global_meta_path_locations != 0)) {
    meta_boundary_invalid = 1
  }
  variant_boundary_invalid = (global_variant_locations != 1)
  if (media_route_mode && global_variant_locations == 0 &&
      global_whatsapp_path_locations == 0 && global_meta_path_locations == 0) {
    variant_boundary_invalid = 0
  }
  http_boundary_invalid = (logged_http_servers > 0 ||
    (quiet_http_servers == 0 && tls_servers_with_http == 0))
  if (media_route_mode && global_whatsapp_path_locations == 0 &&
      global_meta_path_locations == 0) {
    http_boundary_invalid = 0
  }
  if (output_mode == "media_diagnostic") {
    printf "fatal=%d,unclosed=%d,malformed=%d,tls_servers=%d,valid_tls_servers=%d,global_whatsapp=%d,global_whatsapp_paths=%d,global_meta=%d,global_meta_paths=%d,quiet_http=%d,logged_http=%d;%s\n", fatal, in_server, malformed, port_443_servers, valid_tls_servers, global_whatsapp_locations, global_whatsapp_path_locations, global_meta_locations, global_meta_path_locations, quiet_http_servers, logged_http_servers, media_diagnostic
  }
  if (fatal || in_server || malformed || port_443_servers != 1 ||
      valid_tls_servers != 1 || whatsapp_boundary_invalid ||
      meta_boundary_invalid || variant_boundary_invalid ||
      http_boundary_invalid) {
    print "invalid"
  } else {
    if (output_mode == "media_end_line") print valid_tls_server_end
    else print "valid"
  }
}
