#!/usr/bin/env bash
# Starts the database, the website and the API, with made-up data. If one of them stops, the container stops.
set -euo pipefail
export WEB_PORT=${PORT:-8080} API_ADDRESS=127.0.0.1:3000

# Settings are fixed here on purpose: this container must never hold real data, so it takes no real keys.
url=${PUBLIC_URL:-${RENDER_EXTERNAL_URL:-http://localhost:$WEB_PORT}}
settings=(
  PATH="$PATH" PORT=3000 DEMO=true PAYMENTS=simulated JOBS_ENABLED=true TRUST_PROXY=true
  # Sign-in cookies that need https would not work on http://localhost.
  NODE_ENV="$([[ $url == https://* ]] && echo production || echo development)"
  DATABASE_URL="postgresql://app@127.0.0.1:5432/demo?connection_limit=5"
  JWT_SECRET="$(openssl rand -base64 32)" DATA_KEY="$(openssl rand -base64 32)"
  PUBLIC_API_URL="$url" PUBLIC_WEB_URL="$url" FILE_DIR=/srv/demo/files
)
run() { env -i "${settings[@]}" "$@"; }

envsubst '$API_ADDRESS' < /demo/frontend.conf | sed "s/listen 80;/listen $WEB_PORT;/" > /srv/demo/site.conf

pg_ctl start -w -s -o "-c logging_collector=off"
run node seed/prisma/seed.js
nginx -c /demo/nginx.conf -g 'daemon off;' &
run node --max-old-space-size=220 dist/main.js &
# Some demo deadlines run in real time. The seed moves them along.
while sleep 12h; do run node seed/prisma/seed.js || true; done &

trap 'kill $(jobs -p) 2>/dev/null; pg_ctl stop -m fast -s; exit 0' TERM INT
wait -n || true
echo 'A part of the demo stopped' >&2
exit 1
