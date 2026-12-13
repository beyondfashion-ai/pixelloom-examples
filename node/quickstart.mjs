import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.PIXELLOOM_BASE_URL ?? "https://pixelloom.dev";
const KEY = process.env.PIXELLOOM_API_KEY;
if (!KEY) throw new Error("Set PIXELLOOM_API_KEY");
const MODE = process.env.PIXELLOOM_MODE ?? "i2v";
const DEFAULT_PROMPTS = {
  t2v: "### Segment 1\npictures: none\nA small paper boat floats on a quiet stream. [at 1s] It turns gently toward the center. [at 4s] It drifts out of frame.",
  i2v: "### Segment 1\npictures: <Picture 1>\n<Picture 1> is the first frame: a small paper boat near the left bank, pointing downstream, holding nothing; close camera distance. [at 1s] It begins drifting toward the center. [at 4s] It turns gently downstream.",
  flf2v: "### Segment 1\npictures: <Picture 1>, <Picture 2>\n<Picture 1> is the first frame and <Picture 2> is the last frame. A small paper boat glides continuously from the left bank toward the right bank with no cuts. [at 4s] It reaches the final pose shown in <Picture 2> by about 5.17 seconds.",
};
const PROMPT = process.env.PIXELLOOM_PROMPT ?? DEFAULT_PROMPTS[MODE] ?? "";
const ORIENTATION = process.env.PIXELLOOM_ORIENTATION ?? "landscape";
const TERMINAL = new Set(["succeeded", "payment_failed", "failed", "rejected", "cancelled"]);

async function api(endpoint, options = {}) {
  const headers = { "X-Api-Key": KEY, ...options.headers };
  while (true) {
    const response = await fetch(BASE + endpoint, { ...options, headers });
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After")) || 15;
      await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      continue;
    }
    if (!response.ok) {
      let code = "unknown";
      try { code = (await response.json())?.error?.code ?? code; } catch {}
      const conflict = response.status === 409 && code === "idempotency_conflict"
        ? "; do not resubmit with a different Idempotency-Key" : "";
      throw new Error(`HTTP ${response.status} (error.code: ${code})${conflict}`);
    }
    return response.json();
  }
}

async function upload(file) {
  const contentType = ({ ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" })[path.extname(file).toLowerCase()];
  if (!contentType) throw new Error("Input must be PNG, JPEG, or WebP");
  const image = await readFile(file);
  const result = await api("/v1/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content_type: contentType, bytes: image.length }),
  });
  const put = await fetch(result.url, {
    method: "PUT",
    headers: { "Content-Type": contentType, "Content-Length": String(image.length), "If-None-Match": "*" },
    body: image,
  });
  if (!put.ok) throw new Error(`S3 upload failed (HTTP ${put.status})`);
  return result.upload_id;
}

const payload = { mode: MODE, prompt: PROMPT, orientation: ORIENTATION };
if (MODE === "i2v") payload.first_frame = await upload(process.env.PIXELLOOM_FIRST_IMAGE ?? "frame.png");
else if (MODE === "flf2v") {
  payload.first_frame = await upload(process.env.PIXELLOOM_FIRST_IMAGE ?? "first.png");
  payload.last_frame = await upload(process.env.PIXELLOOM_LAST_IMAGE ?? "last.png");
} else if (MODE !== "t2v") throw new Error("PIXELLOOM_MODE must be t2v, i2v, or flf2v");

// Generate one 192-bit base64url key; api() retries the same request with this key on 429.
const idempotencyKey = randomBytes(24).toString("base64url");
let render = await api("/v1/renders", {
  method: "POST",
  headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
  body: JSON.stringify(payload),
});
const renderId = render.id;
while (!TERMINAL.has(render.status)) {
  const seconds = Number(render.poll_after_s) || 15;
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
  render = await api(`/v1/renders/${encodeURIComponent(renderId)}`);
}

console.log(`Render ${renderId}: ${render.status}`);
if (render.status !== "succeeded") {
  throw new Error(`Render failed (error.code: ${render.error?.code ?? "unknown"})`);
}

const download = await api(`/v1/renders/${encodeURIComponent(renderId)}/download`);
if (process.env.PIXELLOOM_OUTPUT) {
  const video = await fetch(download.url);
  if (!video.ok) throw new Error(`MP4 download failed (HTTP ${video.status})`);
  await writeFile(process.env.PIXELLOOM_OUTPUT, Buffer.from(await video.arrayBuffer()));
  console.log(`Saved MP4 to ${process.env.PIXELLOOM_OUTPUT} (download URL lifetime: ${download.expires_in ?? 120}s).`);
} else {
  console.log(`Download URL (expires in ${download.expires_in ?? 120}s): ${download.url}`);
}
