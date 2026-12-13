#!/usr/bin/env bash
set -euo pipefail

BASE="${PIXELLOOM_BASE_URL:-https://pixelloom.dev}"
KEY="${PIXELLOOM_API_KEY:?Set PIXELLOOM_API_KEY}"
MODE="${PIXELLOOM_MODE:-i2v}"
DEFAULT_PROMPT=""
case "$MODE" in
  t2v) DEFAULT_PROMPT=$'### Segment 1\npictures: none\nA small paper boat floats on a quiet stream. [at 1s] It turns gently toward the center. [at 4s] It drifts out of frame.' ;;
  i2v) DEFAULT_PROMPT=$'### Segment 1\npictures: <Picture 1>\n<Picture 1> is the first frame: a small paper boat near the left bank, pointing downstream, holding nothing; close camera distance. [at 1s] It begins drifting toward the center. [at 4s] It turns gently downstream.' ;;
  flf2v) DEFAULT_PROMPT=$'### Segment 1\npictures: <Picture 1>, <Picture 2>\n<Picture 1> is the first frame and <Picture 2> is the last frame. A small paper boat glides continuously from the left bank toward the right bank with no cuts. [at 4s] It reaches the final pose shown in <Picture 2> by about 5.17 seconds.' ;;
esac
PROMPT="${PIXELLOOM_PROMPT:-$DEFAULT_PROMPT}"
ORIENTATION="${PIXELLOOM_ORIENTATION:-landscape}"

api() {
  local method="$1" path="$2" data="${3:-}" key="${4:-}" response status retry code
  while true; do
    local args=(-sS -X "$method" "$BASE$path" -H "X-Api-Key: $KEY" -H 'Content-Type: application/json' -w $'\n%{http_code}\n%header{retry-after}\n__PIXELLOOM_END__')
    [[ -n "$key" ]] && args+=(-H "Idempotency-Key: $key")
    [[ -n "$data" ]] && args+=(--data "$data")
    response=$(curl "${args[@]}") || { echo "Request failed; API key was not logged." >&2; return 1; }
    response="${response%$'\n'__PIXELLOOM_END__}"
    retry="${response##*$'\n'}"; response="${response%$'\n'*}"
    status="${response##*$'\n'}"; response="${response%$'\n'*}"
    [[ "$status" =~ ^[0-9]{3}$ ]] || { echo 'Could not read HTTP status from API response.' >&2; return 1; }
    if [[ "$status" == 429 ]]; then
      [[ "$retry" =~ ^[0-9]+$ ]] || retry=15
      sleep "$retry"
      continue
    fi
    if (( 10#$status < 200 || 10#$status >= 300 )); then
      code=$(json_value "$response" error.code 2>/dev/null || echo unknown)
      echo "HTTP $status (error.code: $code)" >&2
      [[ "$status" == 409 && "$code" == idempotency_conflict ]] && echo 'Do not resubmit with a different Idempotency-Key.' >&2
      return 1
    fi
    printf '%s' "$response"
    return 0
  done
}

json_value() {
  python3 -c 'import json,sys; value=json.loads(sys.argv[1]);
for part in sys.argv[2].split("."):
 value=value.get(part) if isinstance(value,dict) else None
print(value if value is not None else "unknown")' "$1" "$2"
}

upload() {
  local file="$1" type bytes result id url put_status
  case "$file" in *.png) type=image/png;; *.jpg|*.jpeg) type=image/jpeg;; *.webp) type=image/webp;; *) echo 'Input must be PNG, JPEG, or WebP' >&2; return 2;; esac
  bytes=$(wc -c < "$file" | tr -d ' ')
  result=$(api POST /v1/uploads "$(python3 -c 'import json,sys; print(json.dumps({"content_type":sys.argv[1],"bytes":int(sys.argv[2])},separators=(",",":")))' "$type" "$bytes")")
  id=$(json_value "$result" upload_id); url=$(json_value "$result" url)
  put_status=$(curl -sS -o /dev/null -w '%{http_code}' -X PUT "$url" -H "Content-Type: $type" -H "Content-Length: $bytes" -H 'If-None-Match: *' --data-binary "@$file") || { echo 'S3 upload failed.' >&2; return 1; }
  [[ "$put_status" == 200 ]] || { echo "S3 upload failed (HTTP $put_status)." >&2; return 1; }
  printf '%s' "$id"
}

case "$MODE" in
  t2v) payload=$(python3 -c 'import json,sys; print(json.dumps({"mode":"t2v","prompt":sys.argv[1],"orientation":sys.argv[2]},separators=(",",":")))' "$PROMPT" "$ORIENTATION") ;;
  i2v) first=$(upload "${PIXELLOOM_FIRST_IMAGE:-frame.png}"); payload=$(python3 -c 'import json,sys; print(json.dumps({"mode":"i2v","prompt":sys.argv[1],"first_frame":sys.argv[2],"orientation":sys.argv[3]},separators=(",",":")))' "$PROMPT" "$first" "$ORIENTATION") ;;
  flf2v) first=$(upload "${PIXELLOOM_FIRST_IMAGE:-first.png}"); last=$(upload "${PIXELLOOM_LAST_IMAGE:-last.png}"); payload=$(python3 -c 'import json,sys; print(json.dumps({"mode":"flf2v","prompt":sys.argv[1],"first_frame":sys.argv[2],"last_frame":sys.argv[3],"orientation":sys.argv[4]},separators=(",",":")))' "$PROMPT" "$first" "$last" "$ORIENTATION") ;;
  *) echo 'PIXELLOOM_MODE must be t2v, i2v, or flf2v' >&2; exit 2 ;;
esac

idempotency_key=$(openssl rand -base64 24 | tr '+/' '-_' | tr -d '=\n')
render=$(api POST /v1/renders "$payload" "$idempotency_key")
render_id=$(json_value "$render" id)
status=$(json_value "$render" status)
while [[ "$status" != succeeded && "$status" != payment_failed && "$status" != failed && "$status" != rejected && "$status" != cancelled ]]; do
  delay=$(json_value "$render" poll_after_s)
  [[ "$delay" == unknown ]] && delay=15
  [[ "$delay" =~ ^[0-9]+$ ]] || delay=15
  sleep "$delay"
  render=$(api GET "/v1/renders/$render_id")
  status=$(json_value "$render" status)
done
echo "Render $render_id: $status"
if [[ "$status" != succeeded ]]; then
  echo "Render failed (error.code: $(json_value "$render" error.code))" >&2
  exit 1
fi
download=$(api GET "/v1/renders/$render_id/download")
url=$(json_value "$download" url)
expires=$(json_value "$download" expires_in)
[[ "$expires" == unknown ]] && expires=120
if [[ -n "${PIXELLOOM_OUTPUT:-}" ]]; then
  curl -sS -L "$url" -o "$PIXELLOOM_OUTPUT"
  echo "Saved MP4 to $PIXELLOOM_OUTPUT (download URL lifetime: ${expires}s)."
else
  echo "Download URL (expires in ${expires}s): $url"
fi
