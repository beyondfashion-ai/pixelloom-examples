# Pixelloom image-to-video workflow for n8n

This importable workflow demonstrates an image-to-video render using n8n core nodes and the Pixelloom API. It fetches an image from a URL, creates an upload slot, sends the image bytes to the returned S3 URL, creates a render, polls for its result, and downloads the MP4.

## Before you run it

**Ask before running: each run costs credits.** A Pixelloom render costs 10 credits. Uploads require a completed credit purchase, and direct credit purchases are PayPal only. The workflow does not purchase credits or retry a failed render as a new paid request.

Pixelloom generates silent 124-frame video at 24 fps, about 5.17 seconds long, at 1344×768 landscape or 768×1344 portrait. People in input images are unsupported. Use a PNG, JPEG, or WebP image no larger than 20 MiB.

## Import and configure

1. Import `pixelloom-image-to-video.json` into n8n.
2. Create an n8n **Header Auth** credential named **Pixelloom X-Api-Key**, with header name `X-Api-Key` and your Pixelloom API key as its value. Attach that credential to the four Pixelloom HTTP Request nodes: Create upload slot, Create render, Get render status, and Get short-lived download URL. The S3 upload and MP4 download must not use this credential.
3. Edit **Set workflow inputs**. Replace `source_image_url` with an image URL that n8n can fetch. Set `content_type` to the actual image MIME type. Choose a mode, prompt, and orientation. The included prompt is a plain English example following the Pixelloom H3 prompt rules; adjust it to match your image.
4. For `i2v`, the template uploads one image and uses its `upload_id` as `first_frame`. To use `flf2v`, extend the workflow to upload a second image and set `last_frame`. For `t2v`, no image upload is needed; build a separate path that skips the upload nodes.
5. Review the 10-credit cost, prompt, image, and destination before manually running the workflow.

The template generates one 128-bit `Idempotency-Key` per workflow execution with the core Crypto node (32 hex characters, valid Base64url). Its value is reused by the Create render node during that execution. A new manual execution creates a new key and can create another paid render.

## Workflow behavior

- `POST /uploads` sends the image MIME type and exact binary byte count, measured from the binary buffer. Its returned `Content-Type`, `Content-Length`, and `If-None-Match: *` values are applied to the S3 PUT. The API key is not sent to S3.
- The render request uses only supported fields. There is no webhook; the workflow polls the render status.
- Polling waits for the `poll_after_s` value returned when the render is created (15 seconds by default, the status endpoint does not repeat it) and stops after the configured `max_polls` limit (120 by default). A limit result includes the render ID so you can resume status checks separately.
- Failed, rejected, payment-failed, and cancelled renders return their status, error, and refund fields. No new render is submitted automatically.
- After success, the workflow requests the download URL and fetches the MP4 immediately. The URL expires after 120 seconds.

The workflow uses only n8n core nodes. The Code nodes read the image buffer length, re-attach the image binary before the S3 upload, and keep a polling counter. Retry On Fail is left off on purpose. n8n treats any response with a non-null `error` field as a failure, and Pixelloom status responses always contain an `error` object, so enabling it would repeat every call. A 429 therefore stops the run. Check the render ID and resume manually. No API key or other secret is stored in the workflow JSON.

## Validate the template

Run the static validator from this directory:

```sh
node validate.mjs
```

It only reads the workflow JSON. It does not run the workflow or call Pixelloom.
