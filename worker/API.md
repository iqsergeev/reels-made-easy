# External render worker API

Base URL: `https://trygrowig.com/api/public/worker`

All operations are POST with `Authorization: Bearer <RENDER_WORKER_TOKEN>`.
Set the same shared token in Lovable Cloud and the VPS worker environment; never use the database service key on the VPS. Bodies and responses are JSON. These paths deliberately use `/api/public/` so external callers do not encounter the site's sign-in gate; the handlers enforce bearer authentication themselves.

1. `/claim`: no body required. Returns `{ "batch": null }` when there is no complete queued source manifest. Otherwise returns `batch: {id, user_id}` and `assets: [{sequence, file_name, download_url, hook_text}]`. Sources are ordered by creation time with IDs breaking ties; sequence starts at 1. Download links expire after 3600 seconds. Concurrent claims lock different queued rows. For a demo (unpaid) batch the response also includes optional `watermark_text` — the on-screen demo mark in the batch language. Paid batches omit this field; older workers ignore it.
2. `/upload-url`: body `{batch_id, sequence}`. Returns `{object_path, upload_url}` for `<user_id>/<batch_id>/reel-<sequence>.mp4`. PUT the video to that signed URL with `Content-Type: video/mp4`. Upload signing allows overwriting the same object; links use Storage's standard two-hour expiry.
3. `/complete`: body `{batch_id, outputs: [{sequence, object_path, hook_text}]}`. Upserts outputs by object_path and changes processing to ready in one transaction, returning `{ok: true}`. Every output must already exist in the ready bucket and match its batch and sequence; duplicates are rejected. Send at most 500 outputs, positive integer sequences up to 10000 and hooks up to 2000 characters.
4. `/fail`: body `{batch_id, error}`. Changes processing to failed and logs a sanitized error (longer text is truncated to 2000 characters, empty text becomes "Render failed"); returns `{ok: true}`. The worker itself sends a short summary (first line + stderr tail).

Errors: 401 missing/invalid/unconfigured token, 400 invalid JSON/payload/paths, 404 missing batch, 409 batch not processing, 413 excessive body, 500 storage/database failure. All replies are JSON with no-store caching. Calling complete/fail again on a terminal batch returns 409 rather than modifying the terminal state.

The site does not render videos. The VPS worker must poll claim, download sources, render MP4s, request upload URLs, PUT files, and call complete or fail. No claim timeout/requeue exists: a crashed worker leaves processing until explicitly failed; do not assume automatic retries. Signed URLs are short-lived credentials: do not log or share them.

Each claimed asset also carries `hook_text`: the hook the user approved on the preview screen (`reel_batch_assets.hook_text`, up to 140 chars), otherwise a first-frame phrase (max 60 chars, in the batch language) generated for the batch niche, or a niche preset if generation failed. `hook_text` is the on-video line only — it must not include a call to comment a code word. That call belongs in the post caption when publishing. If an approved hook still has a trailing comment-call sentence, the site strips it before sending the claim. Workers must fall back to their own preset if the field is missing (older API versions).

Each claimed asset also carries `kind`: `"image"` for photo sources (JPG, PNG, WebP; `reel_batch_assets.content_type` `image/*`, migration 0013) or `"video"`. For an image the worker builds a still reel: the frame is looped for 8 seconds (`-loop 1 -framerate 30 -t 8`), scaled/cropped to 1080x1920, a silent stereo AAC track is added (`anullsrc`), and the same overlay is drawn (ffmpeg 5.1 compatible). Workers that ignore `kind` also detect photos by their first bytes. A batch has 1 to 3 sources (enforced by the site, the `reel_batches_source_count_max3` check and the `reel_batch_assets_limit` trigger).

# Охватные ролики (reach templates)

These endpoints are also POST with the same `RENDER_WORKER_TOKEN`. They must not be called with the database service key. Do not log signed URLs or vision keys.

5. `/reach-claim-analysis`: no body. Returns `{ "template": null }` when there is no pending template with a `source_path`. Otherwise moves the row to `analyzing` and returns `template: {id, source_key, origin, source_path, download_url, manual_layers, hook_type, uploads: {tail, audio, preview}}`. Each `uploads.*` has `object_path` and `upload_url` (PUT, upsert) under `library/<id>/` or `<user_id>/<id>/` in the private `reach-templates` bucket. Download links expire after 3600 seconds.

6. `/reach-complete-analysis`: body `{template_id, status: "ready"|"needs_review"|"failed", cut_point_sec, cut_frame, duration_sec, fps, width, height, hook_type, hook_duration_sec, tail_path, audio_path, preview_path, error?, text_layers?}`. Object paths must stay inside the template folder. Replaces text layers and sets `analyzed_at` when status is not `failed`. Returns `{ok: true}`. 409 if the template is not `analyzing`.

Generation of an охватный ролик uses the existing `/claim`, `/upload-url` and `/complete` flow. A claimed batch with `kind=reach` also includes `batch.template_id` and `reach: {hook_type, cut_point_sec, cut_frame, tail_download_url, audio_download_url, text_layers}`. Each source asset may carry `backing_kind` (`talking_head` or `other`): if `hook_type` is `person`, the worker prefers a talking-head подложка. The original audio track is copied (`-c:a copy`). Instagram sources must not be imported into the product library.

If `REACH_VISION_URL` and `REACH_VISION_API_KEY` are unset, analysis uses `manual_layers` when present, otherwise stores no layers and status `needs_review`. Do not put those secrets in the repository or in logs.
