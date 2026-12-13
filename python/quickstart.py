import json
import os
import secrets
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE = os.environ.get("PIXELLOOM_BASE_URL", "https://pixelloom.dev")
KEY = os.environ["PIXELLOOM_API_KEY"]
MODE = os.environ.get("PIXELLOOM_MODE", "i2v")
DEFAULT_PROMPTS = {
    "t2v": "### Segment 1\npictures: none\nA small paper boat floats on a quiet stream. [at 1s] It turns gently toward the center. [at 4s] It drifts out of frame.",
    "i2v": "### Segment 1\npictures: <Picture 1>\n<Picture 1> is the first frame: a small paper boat near the left bank, pointing downstream, holding nothing; close camera distance. [at 1s] It begins drifting toward the center. [at 4s] It turns gently downstream.",
    "flf2v": "### Segment 1\npictures: <Picture 1>, <Picture 2>\n<Picture 1> is the first frame and <Picture 2> is the last frame. A small paper boat glides continuously from the left bank toward the right bank with no cuts. [at 4s] It reaches the final pose shown in <Picture 2> by about 5.17 seconds.",
}
PROMPT = os.environ.get("PIXELLOOM_PROMPT", DEFAULT_PROMPTS.get(MODE, ""))
ORIENTATION = os.environ.get("PIXELLOOM_ORIENTATION", "landscape")
TERMINAL = {"succeeded", "payment_failed", "failed", "rejected", "cancelled"}


def request(url, data=None, headers=None, method=None, api_request=True, raw=False):
    request_headers = dict(headers or {})
    if api_request:
        request_headers["X-Api-Key"] = KEY
    req = urllib.request.Request(url, data=data, headers=request_headers, method=method)
    while True:
        try:
            with urllib.request.urlopen(req) as response:
                body = response.read()
                return body if method == "PUT" or raw else json.loads(body)
        except urllib.error.HTTPError as exc:
            body = exc.read()
            if exc.code == 429:
                try:
                    delay = max(1, int(exc.headers.get("Retry-After", "15")))
                except ValueError:
                    delay = 15
                time.sleep(delay)
                continue
            try:
                code = json.loads(body).get("error", {}).get("code", "unknown")
            except (json.JSONDecodeError, AttributeError):
                code = "unknown"
            message = f"HTTP {exc.code} (error.code: {code})"
            if exc.code == 409 and code == "idempotency_conflict":
                message += "; do not resubmit with a different Idempotency-Key"
            raise RuntimeError(message) from None


def upload(path):
    content_type = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".webp": "image/webp",
    }.get(Path(path).suffix.lower())
    if not content_type:
        raise ValueError("Input must be PNG, JPEG, or WebP")
    content = Path(path).read_bytes()
    result = request(
        BASE + "/v1/uploads",
        json.dumps({"content_type": content_type, "bytes": len(content)}).encode(),
        {"Content-Type": "application/json"},
        "POST",
    )
    request(
        result["url"],
        content,
        {
            "Content-Type": content_type,
            "Content-Length": str(len(content)),
            "If-None-Match": "*",
        },
        "PUT",
        api_request=False,
    )
    return result["upload_id"]


payload = {"mode": MODE, "prompt": PROMPT, "orientation": ORIENTATION}
if MODE == "i2v":
    payload["first_frame"] = upload(os.environ.get("PIXELLOOM_FIRST_IMAGE", "frame.png"))
elif MODE == "flf2v":
    payload["first_frame"] = upload(os.environ.get("PIXELLOOM_FIRST_IMAGE", "first.png"))
    payload["last_frame"] = upload(os.environ.get("PIXELLOOM_LAST_IMAGE", "last.png"))
elif MODE != "t2v":
    raise SystemExit("PIXELLOOM_MODE must be t2v, i2v, or flf2v")

# A 192-bit URL-safe key is created once and reused for every retry of this render.
idempotency_key = secrets.token_urlsafe(24)
render = request(
    BASE + "/v1/renders",
    json.dumps(payload).encode(),
    {"Content-Type": "application/json", "Idempotency-Key": idempotency_key},
    "POST",
)
render_id = render["id"]
status = render["status"]
while status not in TERMINAL:
    try:
        delay = max(1, int(render.get("poll_after_s", 15)))
    except (TypeError, ValueError):
        delay = 15
    time.sleep(delay)
    render = request(BASE + "/v1/renders/" + render_id)
    status = render["status"]

print(f"Render {render_id}: {status}")
if status != "succeeded":
    code = (render.get("error") or {}).get("code") or "unknown"
    raise SystemExit(f"Render failed (error.code: {code})")

download = request(BASE + "/v1/renders/" + render_id + "/download")
url = download["url"]
expires_in = download.get("expires_in", 120)
output = os.environ.get("PIXELLOOM_OUTPUT")
if output:
    video = request(url, api_request=False, raw=True)
    Path(output).write_bytes(video)
    print(f"Saved MP4 to {output} (download URL lifetime: {expires_in}s).")
else:
    print(f"Download URL (expires in {expires_in}s): {url}")
