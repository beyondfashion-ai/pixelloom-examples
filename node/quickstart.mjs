import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

const BASE = process.env.PIXELLOOM_BASE_URL ?? "https://pixelloom.dev";
const KEY = process.env.PIXELLOOM_API_KEY;
if (!KEY) throw new Error("Set PIXELLOOM_API_KEY");
const MODE = process.env.PIXELLOOM_MODE ?? "i2v";
const PROMPT = process.env.PIXELLOOM_PROMPT ?? "A paper boat crosses a quiet stream";
const ORIENTATION = process.env.PIXELLOOM_ORIENTATION ?? "landscape";

async function api(endpoint, options = {}) {
  const response = await fetch(BASE + endpoint, { ...options, headers: { "X-Api-Key": KEY, ...options.headers } });
  if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
  return response.json();
}

async function upload(file) {
  const contentType = ({ ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" })[path.extname(file).toLowerCase()];
  if (!contentType) throw new Error("Input must be PNG, JPEG, or WebP");
  const image = await readFile(file);
  const result = await api("/v1/uploads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content_type: contentType, bytes: image.length }) });
  const put = await fetch(result.url, { method: "PUT", headers: { "Content-Type": contentType, "Content-Length": String(image.length), "If-None-Match": "*" }, body: image });
  if (!put.ok) throw new Error(`Upload HTTP ${put.status}`);
  return result.upload_id;
}

const payload = { mode: MODE, prompt: PROMPT, orientation: ORIENTATION };
if (MODE === "i2v") payload.first_frame = await upload(process.env.PIXELLOOM_FIRST_IMAGE ?? "frame.png");
else if (MODE === "flf2v") {
  payload.first_frame = await upload(process.env.PIXELLOOM_FIRST_IMAGE ?? "first.png");
  payload.last_frame = await upload(process.env.PIXELLOOM_LAST_IMAGE ?? "last.png");
} else if (MODE !== "t2v") throw new Error("PIXELLOOM_MODE must be t2v, i2v, or flf2v");
const render = await api("/v1/renders", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "") }, body: JSON.stringify(payload) });
console.log(JSON.stringify({ id: render.id, status: render.status, mode: render.mode }));
