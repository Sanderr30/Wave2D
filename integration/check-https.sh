#!/bin/sh
# Disposable local Caddy test, never reuse the classroom or its editor key.
set -eu
cd "$(dirname "$0")/.."
umask 077
dir=$(mktemp -d)
project=wave2d-tls-$(basename "$dir" | tr -cd '[:alnum:]' | tr '[:upper:]' '[:lower:]')
export WAVE2D_DOMAIN=localhost WAVE2D_DEMO_BIND=127.0.0.1
export WAVE2D_HTTP_PORT=18086 WAVE2D_HTTPS_PORT=18446
export WAVE2D_AI_PROVIDER=off WAVE2D_AI_KEY='' WAVE2D_IDENTITY_KEY='' WAVE2D_EDITOR_KEY=''
export CLASSROOM_ALLOWED_ORIGINS='' COMPOSE_ENV_FILES=/dev/null
# Check the expanded config with a leftover LAN bind *before* starting anything.
compose_demo() {
  docker compose -p "$project" --env-file /dev/null -f compose.yaml -f compose.demo.yaml "$@"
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
# Pipe the temporary editor key directly to the test process.
compose_demo exec -T classroom cat /lectures/editor.key |
  (cd web && node --dns-result-order=ipv4first --import tsx scripts/check-https.ts)

# Send 250 simultaneous connections without passing through Docker Desktop's
# host port forwarder. Smoke and Playwright above still use the published ports.
class_test() {
  docker run --rm -i --network "container:$(compose_demo ps -q https)" \
    --user "$(id -u):$(id -g)" --read-only --cap-drop=ALL --security-opt=no-new-privileges \
    -v "$dir/ca.crt:/tmp/ca.crt:ro" \
    -v "$PWD/integration/classroom-check.mjs:/tmp/classroom-check.mjs:ro" \
    -e WAVE2D_TEST_HTTPS=1 -e WAVE2D_TEST_PORT=443 -e NODE_EXTRA_CA_CERTS=/tmp/ca.crt \
    node:24-alpine sh -ec '
      if [ "$1" = tickets ]; then
        WAVE2D_TEST_KEY="$(cat)"
        test -n "$WAVE2D_TEST_KEY"
        export WAVE2D_TEST_KEY
      fi
      exec node --dns-result-order=ipv4first /tmp/classroom-check.mjs
    ' sh "$1"
}
class_test open </dev/null
compose_demo exec -T classroom cat /lectures/editor.key | class_test tickets
