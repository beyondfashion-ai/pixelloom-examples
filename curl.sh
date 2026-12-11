#!/usr/bin/env bash
set -euo pipefail
BASE="${PIXELLOOM_BASE_URL:-https://pixelloom.dev}"
KEY="${PIXELLOOM_API_KEY:?Set PIXELLOOM_API_KEY}"
MODE="${PIXELLOOM_MODE:-i2v}"
PROMPT="${PIXELLOOM_PROMPT:-A paper boat crosses a quiet stream}"
ORIENTATION="${PIXELLOOM_ORIENTATION:-landscape}"
upload() {
  local file="$1" type bytes data id url
  case "$file" in *.png) type=image/png;; *.jpg|*.jpeg) type=image/jpeg;; *.webp) type=image/webp;; *) echo "Input must be PNG, JPEG, or WebP" >&2; return 2;; esac
  bytes=$(wc -c < "$file" | tr -d ' ')
  data=$(curl -fsS -X POST "$BASE/v1/uploads" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" -d "{\"content_type\":\"$type\",\"bytes\":$bytes}")
  id=$(jq -r .upload_id <<<"$data"); url=$(jq -r .url <<<"$data")
  curl -fsS -X PUT "$url" -H "Content-Type: $type" -H "Content-Length: $bytes" -H "If-None-Match: *" --data-binary "@$file" >/dev/null
  printf '%s' "$id"
}
case "$MODE" in
  t2v) payload=$(jq -cn --arg p "$PROMPT" --arg o "$ORIENTATION" '{mode:"t2v",prompt:$p,orientation:$o}');;
  i2v) first=$(upload "${PIXELLOOM_FIRST_IMAGE:-frame.png}"); payload=$(jq -cn --arg p "$PROMPT" --arg f "$first" --arg o "$ORIENTATION" '{mode:"i2v",prompt:$p,first_frame:$f,orientation:$o}');;
  flf2v) first=$(upload "${PIXELLOOM_FIRST_IMAGE:-first.png}"); last=$(upload "${PIXELLOOM_LAST_IMAGE:-last.png}"); payload=$(jq -cn --arg p "$PROMPT" --arg f "$first" --arg l "$last" --arg o "$ORIENTATION" '{mode:"flf2v",prompt:$p,first_frame:$f,last_frame:$l,orientation:$o}');;
  *) echo "PIXELLOOM_MODE must be t2v, i2v, or flf2v" >&2; exit 2;;
esac
curl -fsS -X POST "$BASE/v1/renders" -H "X-Api-Key: $KEY" -H "Idempotency-Key: $(openssl rand -hex 16)" -H "Content-Type: application/json" -d "$payload"
printf '\n'
