#!/usr/bin/env bash
# Prepares a local environment for docker compose.
set -euo pipefail

ENV_CREATED=false
cleanup() {
  if [ "$ENV_CREATED" = true ] && [ -f .env ]; then
    rm -f .env
    echo "Removed newly-created .env due to failure." >&2
  fi
}
trap cleanup EXIT

cd "$(dirname "$0")/.."

CERTS_DIR="${CERTS_DIR:-certs}"
# Everything the datacenter stack mounts out of certs/ (see deploy/generate-certs.sh).
REQUIRED_CERT_FILES=(
  root-ca.pem
  root-ca.key
  node.pem
  node-key.pem
  admin.pem
  admin-key.pem
  internal_users.yml
)

preflight_certs() {
  if [ ! -d "$CERTS_DIR" ]; then
    {
      echo "Preflight failed: $CERTS_DIR/ does not exist."
      echo "The stack mounts its TLS material and the OpenSearch admin hash from it, so"
      echo "containers would fail to start (and docker would create empty directories)."
      echo "Generate it first:"
      echo "  OPENSEARCH_ADMIN_PASS='<strong password>' ./deploy/generate-certs.sh"
    } >&2
    return 1
  fi

  local missing=() file
  for file in "${REQUIRED_CERT_FILES[@]}"; do
    [ -s "$CERTS_DIR/$file" ] || missing+=("$file")
  done
  if [ "${#missing[@]}" -gt 0 ]; then
    {
      echo "Preflight failed: $CERTS_DIR/ is incomplete, missing or empty: ${missing[*]}"
      echo "The directory is never patched in place; regenerate the whole PKI:"
      echo "  rm -rf $CERTS_DIR && OPENSEARCH_ADMIN_PASS='<strong password>' ./deploy/generate-certs.sh"
    } >&2
    return 1
  fi

  # A placeholder here means OpenSearch cannot create the admin user and every
  # authenticated request (backend, workers) would fail.
  if ! grep -Eq '^[[:space:]]*hash:[[:space:]]*"\$2[aby]\$' "$CERTS_DIR/internal_users.yml"; then
    {
      echo "Preflight failed: $CERTS_DIR/internal_users.yml has no bcrypt hash for the admin user."
      echo "Regenerate it from the password you want to use:"
      echo "  rm -rf $CERTS_DIR && OPENSEARCH_ADMIN_PASS='<strong password>' ./deploy/generate-certs.sh"
    } >&2
    return 1
  fi

  echo "Preflight OK: certificates and the OpenSearch admin hash found in $CERTS_DIR/ (git-ignored)."
}

if [ ! -f .env ]; then
  cp .env.example .env
  ENV_CREATED=true
  echo "Created .env from .env.example - fill in the secrets before starting."
  exit 1
fi

preflight_certs

echo "Validating docker-compose configuration..."
docker compose config --quiet

echo "Building images..."
docker compose build

echo "Setup completed. Start the stack with: docker compose up -d"
