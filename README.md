# Pixelloom API examples

Runnable curl, Python, and Node.js examples for the Pixelloom API at `https://pixelloom.dev/v1`. They upload images when needed, submit one render, poll its status, and fetch the result download URL.

## Before you start

- Set `PIXELLOOM_API_KEY` to an API key from your dashboard. The scripts send it only in the `X-Api-Key` header and never print it.
- Uploads require a completed credit purchase. Direct credit purchases are PayPal-only.
- Each render costs 10 credits. Output is a silent MP4, 124 frames at 24 fps (about 5.17 seconds), in 1344×768 landscape or 768×1344 portrait.
- People in input images are unsupported. Use images without people for `i2v` or `flf2v`.
- Download URLs expire after 120 seconds. Set `PIXELLOOM_OUTPUT` to save the MP4 immediately; otherwise the script prints the URL and expiry.
- Python 3.10+, Node.js 18+, or curl 7.83+ with openssl and Python 3 are required.

Python and Node default to `i2v`. Set `PIXELLOOM_MODE=t2v` for text-only rendering or `PIXELLOOM_MODE=flf2v` for first and last frames. The sample prompts describe a paper boat; provide matching boat images or set `PIXELLOOM_PROMPT` to describe your own images. For image modes, provide `frame.png`, or `first.png` and `last.png`; override these paths with `PIXELLOOM_FIRST_IMAGE` and `PIXELLOOM_LAST_IMAGE`.

The render request uses an `Idempotency-Key` for that logical render. A `409 idempotency_conflict` is reported and never retried with a new key. On `429`, examples honor `Retry-After` before retrying with the same request/key. API errors include their `error.code` in the message.

## Run

```sh
export PIXELLOOM_API_KEY='YOUR_API_KEY'
./curl.sh
python3 python/quickstart.py
node node/quickstart.mjs
```

For the live quickstart and mode-specific prompt guidance, see [API docs](https://pixelloom.dev/docs), [text-to-video](https://pixelloom.dev/docs/text-to-video), [image-to-video](https://pixelloom.dev/docs/image-to-video), [first/last-frame video](https://pixelloom.dev/docs/first-last-frame-to-video), [API errors](https://pixelloom.dev/docs/errors), and [pricing](https://pixelloom.dev/pricing). Prompts must follow the relevant mode guide; input people are unsupported.

MIT licensed; see `LICENSE`.
