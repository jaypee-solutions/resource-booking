#!/usr/bin/env bash
# Run from the repository root with the locked frontend dependencies and Chromium installed.
set -euo pipefail
engine=${1:-podman}
image=resource-booking:smoke
scratch=$(mktemp -d)
prefix=booking-${scratch##*.}
app=$prefix-app
boundary=$prefix-boundary
origin=https://127.0.0.1:8414
runtime=(uv run --no-project --offline --python /opt/python/bin/python python)

cleanup() {
    "$engine" rm -fv "$app" "$boundary" >/dev/null 2>&1 || true
    "$engine" volume rm "$prefix-cert" "$prefix-live" "$prefix-recovered" >/dev/null 2>&1 || true
    rm -f "$scratch/issuer.pem"
    rmdir "$scratch"
}
trap cleanup EXIT

build_args=(-f Containerfile --target app-run -t "$image")
if [[ $# -ge 2 ]]; then
    [[ $2 =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo 'Expected X.Y.Z' >&2; exit 2; }
    build_args+=(--build-arg "VERSION=$2"
        --label "org.opencontainers.image.version=$2"
        --label "org.opencontainers.image.revision=$(git rev-parse HEAD)"
        --label "org.opencontainers.image.source=https://github.com/jaypee-solutions/resource-booking")
fi
"$engine" build "${build_args[@]}" .
for volume in cert live recovered; do
    "$engine" volume create "$prefix-$volume" >/dev/null
done
# Only the disposable proxy is published. The unmodified app talks to the issuer and mail sink
# on shared loopback. Its trust store contains the public certificate, never the signing key.
"$engine" create --name "$boundary" -p 127.0.0.1:8414:8414 -v "$prefix-cert:/data" \
    "$image" "${runtime[@]}" /tmp/boundary.py >/dev/null
"$engine" cp backend/scripts/acceptance_boundary.py "$boundary:/tmp/boundary.py"
"$engine" start "$boundary" >/dev/null
if ! "$engine" exec "$boundary" sh -c 'for i in 1 2 3 4 5 6 7 8 9 10; do
    if test -s /data/issuer.pem; then cat /data/issuer.pem; exit 0; fi; sleep 1; done; exit 1' >"$scratch/issuer.pem"; then
    "$engine" logs "$boundary" >&2
    exit 1
fi
probe() {
    curl --silent --show-error --fail --retry 8 --retry-delay 1 --retry-all-errors --max-time 5 \
        --cacert "$scratch/issuer.pem" "$origin/$1" >/dev/null
}
probe .well-known/openid-configuration

start() {
    "$engine" run -d --name "$app" --network "container:$boundary" -v "$prefix-cert:/trust:ro" \
        -e REQUESTS_CA_BUNDLE=/trust/issuer.pem -e RESOURCE_BOOKING_HOST=127.0.0.1 "$@" "$image" >/dev/null
    probe healthz || { "$engine" logs "$app" >&2; exit 1; }
    "$engine" exec "$app" sh -c 'test "$(id -u)" != 0 && ! command -v node'
}
stop() {
    "$engine" stop "$app" >/dev/null
    "$engine" rm -v "$app" >/dev/null
}
journey() (
    cd frontend
    BASE_URL=$origin npx --yes "$(node -p 'require("./package.json").packageManager')" exec playwright test \
        --config packaged.config.ts "$@"
)
identity=(-e 'RESOURCE_BOOKING_POCKET_ID={"issuer":"https://127.0.0.1:8414","origin":"https://127.0.0.1:8414","client_id":"acceptance","client_secret":"simulation-only","admin_group":"operators"}')
smtp=(-e 'RESOURCE_BOOKING_SMTP={"host":"127.0.0.1","port":2525,"security":"none","senders":["office@example.org"]}')

start
journey packaged.spec.ts
stop
start "${identity[@]}"
journey identity.spec.ts pkce.spec.ts operations.spec.ts resources.spec.ts
stop
start -e 'RESOURCE_BOOKING_POCKET_ID={"issuer":"https://127.0.0.1:8414","origin":"https://127.0.0.1:8414","client_id":"acceptance-public","token_endpoint_auth_method":"none","admin_group":"operators"}'
journey identity.spec.ts pkce.spec.ts
stop
start "${identity[@]}"
journey concurrency.spec.ts
stop

start "${identity[@]}" "${smtp[@]}" -v "$prefix-live:/data"
journey failures.spec.ts --grep-invert '@erase|@recovered'
"$engine" exec "$app" "${runtime[@]}" -m resource_booking.backup backup /data /data/snapshot
stop
start "${identity[@]}" -v "$prefix-live:/data"
journey failures.spec.ts --grep @erase
stop

# Restore the pre-erasure snapshot with the post-erasure ledger into a fresh volume.
"$engine" run --rm -v "$prefix-live:/source:ro" -v "$prefix-recovered:/data" "$image" \
    "${runtime[@]}" -m resource_booking.backup restore /source/snapshot /data/restored \
    --ledger /source/privacy/ledger.json
start "${identity[@]}" "${smtp[@]}" -v "$prefix-recovered:/data" -e RESOURCE_BOOKING_DATA_DIR=/data/restored
journey failures.spec.ts --grep @recovered
stop
