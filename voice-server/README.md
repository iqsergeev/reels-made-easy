# Сервер голоса OKI (oki-voice)

Локальная озвучка и распознавание речи для OKI, без платных токенов.

- Озвучка: Silero `v5_cis_base_nostress` (MIT) + ударения `silero-stress` (MIT), поток mp3 64 кбит/с.
- Распознавание: GigaAM v3 `gigaam-v3-e2e-rnnt` через `onnx-asr` (MIT).
- `POST /tts` `{text, speaker}` -> audio/mpeg (поток по предложениям), `POST /stt` (multipart `file` или сырое тело) -> `{text}`, `GET /health`.
- Вход по `Authorization: Bearer <токен>`; токен лежит только в `/etc/oki-voice/token` (0600) и в Supabase Vault (`LOCAL_VOICE_TOKEN`).
- Не больше 2 запросов одновременно (иначе 503), лимит запросов в минуту, контейнер `--cpus 2 --memory 3g`, порт только 127.0.0.1:8090.

## Запуск на сервере

```bash
cd /opt/oki-voice && docker build -t oki-voice:latest .
cp oki-voice.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now oki-voice
```

Сайт берёт адрес и токен из `LOCAL_VOICE_URL` / `LOCAL_VOICE_TOKEN` (переменные или Vault, функция `oki_local_voice_config`).
Переключатель `OKI_VOICE_PROVIDER`: `auto` (по умолчанию: свой сервер, при ошибке или 3 с без ответа - облачный), `local`, `eleven`.
