#!/usr/bin/env bash
#
# Deploy Lore Codex to a single host.
#
# This follows the documented production topology: one Express process serves both the API and the
# built Angular app from the same origin, behind an HTTPS reverse proxy.
#
# Prerequisites:
#   - Node.js and pnpm are installed.
#   - MongoDB is reachable through MONGODB_URI.
#   - server/.env contains the production values (see server/.env.example).
#   - A systemd service exists, by default named "lore-codex". See deploy/lore-codex.service.
#
# Usage:
#   ./deploy.sh
#   SERVICE_NAME=my-lore-codex ./deploy.sh
#   SKIP_TESTS=1 ./deploy.sh
#   SERVICE_NAME= ./deploy.sh          # build only; do not restart a service
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

SERVICE_NAME="${SERVICE_NAME-lore-codex}"
SKIP_TESTS="${SKIP_TESTS:-0}"

log() {
    printf '\n==> %s\n' "$*"
}

command -v node >/dev/null 2>&1 || {
    echo "node is required but was not found on PATH." >&2
    exit 1
}
command -v pnpm >/dev/null 2>&1 || {
    echo "pnpm is required but was not found on PATH." >&2
    exit 1
}

# Validate the values the server will actually load. dotenv reads server/.env from the server
# working directory, and real environment variables still win. No secret is printed.
log "Validating production environment"
(
    cd server
    node --input-type=module <<'NODE'
import 'dotenv/config';

const required = ['NODE_ENV', 'APP_ORIGIN', 'MONGODB_URI', 'SMTP_URL', 'STATIC_DIR'];
const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
    console.error(`Missing production environment variable(s): ${missing.join(', ')}`);
    process.exit(1);
}
if (process.env.NODE_ENV !== 'production') {
    console.error('NODE_ENV must be "production".');
    process.exit(1);
}
if (!process.env.APP_ORIGIN.startsWith('https://') && process.env.ALLOW_HTTP !== '1') {
    console.error('APP_ORIGIN must use https:// (set ALLOW_HTTP=1 only for a local HTTP test).');
    process.exit(1);
}
if (process.env.TRUST_PROXY !== '1' && process.env.TRUST_PROXY !== 'true') {
    console.warn(
        'Warning: TRUST_PROXY is not enabled. Set TRUST_PROXY=true when running behind a reverse proxy.'
    );
}
NODE
)

log "Installing dependencies"
# Force the development dependency set: the Angular CLI is needed for the build even when the
# surrounding shell has NODE_ENV=production.
NODE_ENV=development pnpm install --frozen-lockfile

if [[ "$SKIP_TESTS" != "1" ]]; then
    log "Running server tests"
    pnpm run server:test
else
    log "Skipping server tests (SKIP_TESTS=1)"
fi

log "Building the Angular app"
pnpm run build

log "Checking the built app"
(
    cd server
    node --input-type=module <<'NODE'
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const staticDir = resolve(process.env.STATIC_DIR);
if (!existsSync(join(staticDir, 'index.html'))) {
    console.error(`STATIC_DIR does not contain index.html: ${staticDir}`);
    process.exit(1);
}
console.log(`Static app: ${staticDir}`);
NODE
)

if [[ -n "$SERVICE_NAME" ]]; then
    command -v systemctl >/dev/null 2>&1 || {
        echo "systemctl was not found. Set SERVICE_NAME= to build without restarting a service." >&2
        exit 1
    }

    if [[ "$(id -u)" -eq 0 ]]; then
        SYSTEMCTL=(systemctl)
    else
        SYSTEMCTL=(sudo systemctl)
    fi

    log "Restarting $SERVICE_NAME"
    "${SYSTEMCTL[@]}" restart "$SERVICE_NAME"
    "${SYSTEMCTL[@]}" --no-pager --lines=20 status "$SERVICE_NAME" || true

    APP_ORIGIN="$(
        cd server
        node --input-type=module -e 'import "dotenv/config"; process.stdout.write(process.env.APP_ORIGIN ?? "")'
    )"

    if command -v curl >/dev/null 2>&1 && [[ -n "$APP_ORIGIN" ]]; then
        log "Checking $APP_ORIGIN/api/config"
        for attempt in {1..30}; do
            if curl -fsS "$APP_ORIGIN/api/config" >/dev/null; then
                break
            fi
            if [[ "$attempt" -eq 30 ]]; then
                echo "Health check failed: $APP_ORIGIN/api/config did not return 2xx." >&2
                exit 1
            fi
            sleep 1
        done
    else
        echo "Warning: curl or APP_ORIGIN is unavailable; skipping the health check." >&2
    fi
else
    log "Build complete. Start the server with:"
    echo "    cd server && NODE_ENV=production pnpm start"
fi

log "Deployment finished"
