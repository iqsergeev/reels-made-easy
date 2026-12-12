# OKI voice lab - прототип потокового голоса с перебиванием

Отдельная лаборатория, в продакшн не входит: не попадает в tsc (tsconfig включает только src), vitest (src и worker) и сборку сайта. Сервис oki-voice и voice-server/ не тронуты.

## Запуск

```bash
cd labs/oki-voice
bash setup.sh                          # окружение + модели + тестовые фразы (один раз)
.venv/bin/python server.py & .venv/bin/python headless.py --runs 10   # прототип + проверка перебивания
```

Живой микрофон: запусти server.py и открой http://127.0.0.1:8787 в Chrome (getUserMedia работает на localhost без https). Индикатор: слушаю (зелёный), думаю (синий), говорю (красный); лог задержек под ним. Перебей OKI голосом - звук обрывается.

Бенчмарки: .venv/bin/python bench_stt.py и .venv/bin/python bench_tts.py (результаты в logs/*.json).

## Как устроено

- client.html - getUserMedia с echoCancellation/noiseSuppression, AudioWorklet режет в PCM16 16 кГц по 512 сэмплов, WebSocket; ответ играется через AudioContext, по stop все запланированные источники останавливаются.
- server.py - FastAPI WebSocket: Silero VAD (окна 32 мс; начало речи = 3 окна p>=0.5, конец = 400 мс тишины), GigaAM v3 (финал после VAD + промежуточные результаты перезапуском раз в 700 мс), заглушка-ответ (эхо + длинный текст), потоковый TTS.
- tts_stream.py - синтез по предложениям в отдельном потоке, кадры по 20 мс, флаг отмены + очистка очереди. Сервер держит у клиента не больше 300 мс звука впереди, поэтому после stop доигрывать нечего.
- Перебивание: если VAD ловит речь, пока OKI думает или говорит, - отмена синтеза, stop клиенту, новая реплика. Аудиокадры помечены номером реплики, устаревшие клиент выбрасывает.
- headless.py - для машины без микрофона: подаёт wav в реальном времени, вставляет вторую реплику через 1,2 с ответа, пишет лог с таймстемпами в logs/headless-*.log.

Переменные: OKI_STT (gigaam|vosk|fw-base|...), OKI_TTS (silero|piper), OKI_END_SILENCE_MS (400), OKI_START_WINDOWS/OKI_BARGE_WINDOWS (3), OKI_PORT (8787), OKI_LAB_THREADS (4).

## Диалог с Grok

Ключ xAI берётся только из переменной окружения OKI_XAI_API_KEY (в файлы не пишется, не коммитится): `OKI_XAI_API_KEY=... .venv/bin/python server.py`. Модель OKI_LLM_MODEL (по умолчанию grok-4.20-0309-non-reasoning как в проде). Без ключа или с OKI_LLM=stub работает прежняя заглушка. Проверка в браузере: `OKI_ONLY=test4_llm .venv/bin/python browser_test.py` и `python3 analyze_llm.py`.
