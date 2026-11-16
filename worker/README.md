# Сервер сборки Reels

Этот контейнер берёт ближайшую партию со статусом `queued` через защищённый HTTP-адрес сайта, делает из каждого исходника вертикальный MP4 1080×1920: хук по центру на весь ролик, в демо — водяной знак «Хитрые Reels · демо» внизу кадра, загружает готовый файл по одноразовой ссылке и переводит партию в `ready`.

Ключ `service_role` Supabase больше не нужен: сервер сборки входит по отдельному секретному ключу `RENDER_WORKER_TOKEN`, а главный ключ остаётся внутри сайта.

## Переменные сервера

- `WORKER_API_URL` — базовый адрес API, например `https://reels-made-easy.lovable.app/api/worker`
- `RENDER_WORKER_TOKEN` — секрет только для VPS, никогда не добавлять в GitHub или фронтенд.
- `POLL_INTERVAL_MS` — необязательно, по умолчанию 15000.

## Запуск на VPS

```bash
docker build -t reels-render-worker ./worker
docker run -d --restart unless-stopped --name reels-render-worker \
  -e WORKER_API_URL -e RENDER_WORKER_TOKEN \
  reels-render-worker
```

На сервере нужны Docker и исходящий HTTPS-доступ к сайту. Минимально: 2 vCPU, 4 ГБ RAM и свободное место под размер одновременно обрабатываемого видео.

## ffmpeg version

The image is built on Debian 12, which ships ffmpeg 5.1. Do not use drawtext options from 6.1+
(`text_align`, `y_align`, `boxw`/`boxh`, multi-value `boxborderw`): the filter fails to initialize and
every batch fails. The hook is drawn line by line (`overlay.mjs`) for that reason.

To run the filter test against a specific ffmpeg build:

```
REELS_TEST_FFMPEG=/path/to/ffmpeg-5.1 REELS_TEST_FONT=/path/to/NotoSans-Bold.ttf npx vitest run worker
```

## Text contrast and position

Before each render the worker measures background brightness where the text will sit (`analysis.mjs`):
5 frames across the clip (one for stills), scaled to the 1080×1920 frame and averaged down to 108×192 gray,
then the hook and watermark regions are cut out. `contrast.mjs` picks a style from the 10th/90th luma
percentiles: dark → white text on a dark box (the old look), light → near-black text on a white box,
busy/mixed → white text, denser box and thicker stroke. Box opacity grows until the worst-case WCAG
contrast is ≥ 4.5. Any analysis error falls back to the old look.

- `REELS_AUTO_CONTRAST=0` disables the analysis.
- `REELS_HOOK_POSITION=top` moves the hook to the top third (block centered at 22% of the height);
  the default is `center`. The analysis always measures the region actually used.

## Охватные ролики

The worker also polls `/reach-claim-analysis` and renders `kind=reach` batches from `/claim`. New modules: `cut-detect.mjs`, `reach-render.mjs`, `reach-vision.mjs`, `reach-pipeline.mjs`. Copy them into the image (see Dockerfile). Analysis and render still use ffmpeg 5.1 only. Do not deploy this worker to the VPS from this PR until the migration, the `reach-templates` bucket and a legal source of tails are in place.
