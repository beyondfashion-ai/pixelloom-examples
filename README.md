# Pixelloom API examples

Draft local examples for the Pixelloom video generation API. These use the same API fields documented at `/docs`: `content_type`, `bytes`, `upload_id`, `mode`, `prompt`, `first_frame`, `last_frame`, `orientation`, `id`, and `status`.

Set `PIXELLOOM_API_KEY` to a dashboard API key with credits. Python 3.10+, Node.js 18+, or curl/jq/openssl are required. Python and Node default to `i2v`; set `PIXELLOOM_MODE=t2v` for text only or `PIXELLOOM_MODE=flf2v` for two input frames. Provide `frame.png` for i2v, or `first.png` and `last.png` for flf2v. Override file paths with `PIXELLOOM_FIRST_IMAGE` and `PIXELLOOM_LAST_IMAGE`.

Each example creates one upload per input image, submits a render, and prints its ID and status. Poll `GET /v1/renders/{id}` until terminal status, then request `/v1/renders/{id}/download`. A render uses 10 credits and returns 124 silent frames at 24 fps (about 5.17 seconds), at 1344×768 landscape or 768×1344 portrait.

See `/docs/text-to-video`, `/docs/image-to-video`, `/docs/first-last-frame-to-video`, and `/docs/errors`. Examples do not start automatically or create renders until run.

## Run

```sh
export PIXELLOOM_API_KEY='YOUR_API_KEY'
./curl.sh
python3 python/quickstart.py
node node/quickstart.mjs
```

MIT licensed; see `LICENSE`.
