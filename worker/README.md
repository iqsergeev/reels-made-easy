# Сервер сборки Reels

Этот контейнер берёт ближайшую партию со статусом `queued`, делает из каждого исходника вертикальный MP4 1080×1920 с текстом на первом экране, кладёт файл в закрытый bucket `reel-ready-videos` и переводит партию в `ready`.

## Переменные сервера

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — секрет только для VPS, никогда не добавлять в GitHub или фронтенд.
- `POLL_INTERVAL_MS` — необязательно, по умолчанию 15000.

## Запуск на VPS

```bash
docker build -t reels-render-worker ./worker
docker run -d --restart unless-stopped --name reels-render-worker \
  -e SUPABASE_URL -e SUPABASE_SERVICE_ROLE_KEY \
  reels-render-worker
```

На сервере нужны Docker и исходящий HTTPS-доступ к Supabase. Минимально: 2 vCPU, 4 ГБ RAM и свободное место под размер одновременно обрабатываемого видео.
