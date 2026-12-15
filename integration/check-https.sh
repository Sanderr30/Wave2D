#!/bin/sh
# Disposable local Caddy test, public students and an isolated presenter.
set -eu
cd "$(dirname "$0")/.."
umask 077
dir=$(mktemp -d)
project=wave2d-tls-$(basename "$dir" | tr -cd '[:alnum:]' | tr '[:upper:]' '[:lower:]')
export WAVE2D_DOMAIN=localhost WAVE2D_DEMO_BIND=127.0.0.1
export WAVE2D_HTTP_PORT=18086 WAVE2D_HTTPS_PORT=18446
export WAVE2D_AI_PROVIDER=off WAVE2D_AI_KEY='' WAVE2D_IDENTITY_KEY='' WAVE2D_ADMIN_ISU=''
export WAVE2D_PORT=18085 WAVE2D_PUBLIC_URL="https://localhost:$WAVE2D_HTTPS_PORT/"
export CLASSROOM_ALLOWED_ORIGINS='' COMPOSE_ENV_FILES=/dev/null
# Check the expanded config with a leftover LAN bind *before* starting anything.
compose_demo() {
  docker compose -p "$project" --env-file /dev/null -f compose.yaml -f compose.demo.yaml -f compose.local.yaml "$@"
}
clean_up() {
  compose_demo down --volumes --rmi local
  rm -f "$dir/ca.crt" "$dir/caddy" "$dir/classroom"
  rmdir "$dir"
}
trap clean_up EXIT
trap 'exit 1' HUP INT TERM
WAVE2D_BIND=0.0.0.0 compose_demo config --format json | node -e '
  const {services} = JSON.parse(require("node:fs").readFileSync(0, "utf8"))
  for (const [name,service] of Object.entries(services)) {
    const ports = service.ports ?? []
    if (name === "https") {
      if (ports.length !== 2 || !ports.every(p => p.host_ip === "127.0.0.1"))
        throw Error("Unexpected public Caddy binding")
    } else if (name === "wave2d") {
      if(ports.length!==1 || ports[0].host_ip!=="127.0.0.1"||ports[0].target!==81)
        throw Error("Presenter port must remain local")
    } else if (ports.length) throw Error("Unexpected published service port for " + name)
  }
'
export WAVE2D_BIND=127.0.0.1
compose_demo up -d --wait --wait-timeout 180 --build
compose_demo exec -T https caddy version | grep -E '^v[0-9.]+\+wave2d'
if [ -n "${WAVE2D_GOVULNCHECK:-}" ]; then
  # Include the Go toolchain and dependencies actually used by each image.
  compose_demo cp https:/usr/bin/caddy "$dir/caddy"
  compose_demo cp classroom:/usr/local/bin/classroom "$dir/classroom"
  "$WAVE2D_GOVULNCHECK" -mode binary -scan module "$dir/caddy"
  "$WAVE2D_GOVULNCHECK" -mode binary -scan module "$dir/classroom"
fi
# Wait for the first issuance, then copy only the public certificate.
i=0
until compose_demo exec -T https test -s /data/caddy/pki/authorities/local/root.crt; do
  i=$((i + 1))
  [ "$i" -lt 30 ] || exit 1
  sleep 1
done
compose_demo cp https:/data/caddy/pki/authorities/local/root.crt "$dir/ca.crt"
export NODE_EXTRA_CA_CERTS="$dir/ca.crt"
node --dns-result-order=ipv4first integration/smoke.mjs "https://localhost:$WAVE2D_HTTPS_PORT/"
(cd web && node --dns-result-order=ipv4first --import tsx scripts/check-https.ts)
# Verify all 250 seats through the published host port in batches, including
# Desktop TCP forwarding. Do not retry failed votes or disable TLS validation.
for tickets in 0 1; do
  WAVE2D_TEST_HTTPS=1 WAVE2D_TEST_PORT="$WAVE2D_HTTPS_PORT" WAVE2D_TEST_HOST_PORT="$WAVE2D_PORT" \
    WAVE2D_TEST_TICKETS="$tickets" WAVE2D_TEST_BATCH=25 WAVE2D_TEST_DOCKER_TLS=0 \
    node --dns-result-order=ipv4first integration/classroom-check.mjs
done
# Run a simultaneous 250-client burst through the same Caddy instance on the
# Compose network, outside the Desktop TCP proxy.
# Port 81 is loopback in the web namespace. Students still go through Caddy
# on port 443, with the temporary CA trusted in this process only.
class_test() {
  docker run --rm --network "container:$(compose_demo ps -q wave2d)" \
    --user "$(id -u):$(id -g)" --read-only --cap-drop=ALL --security-opt=no-new-privileges \
    -v "$dir/ca.crt:/tmp/ca.crt:ro" \
    -v "$PWD/integration/classroom-check.mjs:/tmp/classroom-check.mjs:ro" \
    -e WAVE2D_TEST_HTTPS=1 -e WAVE2D_TEST_PORT=443 -e WAVE2D_TEST_HOST_PORT=81 \
    -e WAVE2D_TEST_DOCKER_TLS=1 -e WAVE2D_TEST_BATCH=250 -e NODE_EXTRA_CA_CERTS=/tmp/ca.crt \
    -e WAVE2D_TEST_TICKETS="$1" node:24-alpine node /tmp/classroom-check.mjs
}
class_test 0
class_test 1
