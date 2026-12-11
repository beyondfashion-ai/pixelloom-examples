import json, os, urllib.request

BASE = os.environ.get("PIXELLOOM_BASE_URL", "https://pixelloom.dev")
KEY = os.environ["PIXELLOOM_API_KEY"]
MODE = os.environ.get("PIXELLOOM_MODE", "i2v")
PROMPT = os.environ.get("PIXELLOOM_PROMPT", "A paper boat crosses a quiet stream")
ORIENTATION = os.environ.get("PIXELLOOM_ORIENTATION", "landscape")


def request(url, data=None, headers=None, method=None):
    req = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    with urllib.request.urlopen(req) as response:
        result = response.read()
        return result if method == "PUT" else json.loads(result)


def upload(path):
    ext = os.path.splitext(path)[1].lower()
    content_type = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}[ext]
    with open(path, "rb") as image:
        content = image.read()
    result = request(BASE + "/v1/uploads", json.dumps({"content_type": content_type, "bytes": len(content)}).encode(), {"X-Api-Key": KEY, "Content-Type": "application/json"})
    request(result["url"], content, {"Content-Type": content_type, "Content-Length": str(len(content)), "If-None-Match": "*"}, "PUT")
    return result["upload_id"]


payload = {"mode": MODE, "prompt": PROMPT, "orientation": ORIENTATION}
if MODE == "i2v":
    payload["first_frame"] = upload(os.environ.get("PIXELLOOM_FIRST_IMAGE", "frame.png"))
elif MODE == "flf2v":
    payload["first_frame"] = upload(os.environ.get("PIXELLOOM_FIRST_IMAGE", "first.png"))
    payload["last_frame"] = upload(os.environ.get("PIXELLOOM_LAST_IMAGE", "last.png"))
elif MODE != "t2v":
    raise SystemExit("PIXELLOOM_MODE must be t2v, i2v, or flf2v")

render = request(BASE + "/v1/renders", json.dumps(payload).encode(), {"X-Api-Key": KEY, "Idempotency-Key": os.urandom(16).hex(), "Content-Type": "application/json"})
print(json.dumps({"id": render["id"], "status": render["status"], "mode": render["mode"]}))
