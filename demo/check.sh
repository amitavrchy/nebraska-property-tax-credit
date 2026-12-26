#!/usr/bin/env bash
# Checks a running demo: the page loads and every demo account opens. Usage: demo/check.sh http://localhost:8080
set -euo pipefail
url=${1:?address of the demo}
for _ in $(seq 90); do curl -fsS -o /dev/null "$url/ready" 2>/dev/null && break; sleep 2; done
curl -fsS "$url/ready" >/dev/null
curl -fsS "$url/" | grep -q '<div id="root"'
for role in HOMEOWNER CPA SYSTEM_ADMIN; do
  token=$(curl -fsS -X POST "$url/v1/demo" -H 'Content-Type: application/json' -d "{\"role\":\"$role\"}" | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')
  curl -fsS "$url/v1/auth/me" -H "Authorization: Bearer $token" | grep -q "\"$role\""
  echo "$role opens"
done
