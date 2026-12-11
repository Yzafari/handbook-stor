#!/bin/sh
# Runs inside the official nginx entrypoint before 20-envsubst-on-templates.sh.
#
# BACKEND_ORIGIN is the only value the container must have to start: nginx.conf
# proxies /api/ and /uploads/ to it. An empty or missing value would produce
# `proxy_pass ;` - an invalid config, so nginx would exit and the container would
# restart forever. This script guarantees a usable URL instead of guessing that
# the host panel sets one.
#
# Compose keeps its service name; a PaaS host overrides the variable with the
# API's public origin (for example https://api.example.com).
set -eu

if [ -z "${BACKEND_ORIGIN:-}" ]; then
  BACKEND_ORIGIN="http://backend:3000"
fi

# proxy_pass keeps the request prefix only without a trailing slash. A value
# copied with a slash would otherwise turn /api/ into a rewritten path.
BACKEND_ORIGIN="${BACKEND_ORIGIN%/}"

# A value of "/" strips down to nothing and would render `proxy_pass ;`.
# The variable is exported even when no proxy block in nginx.conf references
# it: an unused export is harmless, so the template may drop blocks freely.
if [ -z "$BACKEND_ORIGIN" ]; then
  BACKEND_ORIGIN="http://backend:3000"
fi

export BACKEND_ORIGIN
