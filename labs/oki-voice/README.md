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

Переменные: OKI_STT (gigaam|vosk|fw-base|...), OKI_TTS (engine|silero|piper; engine = OKI_TTS_ENGINE, см. ниже), OKI_END_SILENCE_MS (400), OKI_START_WINDOWS/OKI_BARGE_WINDOWS (3), OKI_PORT (8787), OKI_LAB_THREADS (4).

## Диалог с Grok

Ключ xAI берётся только из переменной окружения OKI_XAI_API_KEY (в файлы не пишется, не коммитится): `OKI_XAI_API_KEY=... .venv/bin/python server.py`. Модель OKI_LLM_MODEL (по умолчанию grok-4.20-0309-non-reasoning как в проде). Без ключа или с OKI_LLM=stub работает прежняя заглушка. Проверка в браузере: `OKI_ONLY=test4_llm .venv/bin/python browser_test.py` и `python3 analyze_llm.py`.

## Движок синтеза (OKI_TTS_ENGINE)

Голос OKI задаётся одной настройкой **OKI_TTS_ENGINE**: `qwen3` (по умолчанию) | `yandex` | `xai` | `silero`. Код - tts_engines.py, сервер берёт движок при OKI_TTS=engine (по умолчанию); OKI_TTS=silero|piper работают как раньше (бенчмарки).

| Значение | Что это | Нужно | Лицензия, цена |
|---|---|---|---|
| qwen3 | локальный клон голоса из ролика-знакомства, Qwen3-TTS-12Hz-0.6B-Base на CPU | `pip install -r requirements-qwen3.txt`, образец refs/oki_ref_10s.wav + refs/oki_ref_text.txt лежат в ветке | Apache-2.0, 0 |
| yandex | Yandex SpeechKit API v3 utteranceSynthesis, сырой PCM 24 кГц | ключ только в окружении: YANDEX_SPEECHKIT_API_KEY | платно, около 0,16 ₽ за запрос до 250 символов |
| xai | xAI TTS (POST /v1/tts, PCM 24 кГц) | ключ только в окружении: OKI_XAI_API_KEY | $15 за 1 млн символов |
| silero | Silero как раньше | OKI_TTS_MODEL, OKI_TTS_SPEAKER | бесплатно |

Настройки: qwen3 - OKI_QWEN_REF_WAV, OKI_QWEN_REF_TEXT_FILE (или OKI_QWEN_REF_TEXT), OKI_QWEN_MODEL, OKI_QWEN_THREADS, OKI_QWEN_CACHE (кэш готовых фраз, 64); yandex - OKI_YANDEX_VOICE (masha), OKI_YANDEX_ROLE (friendly), OKI_YANDEX_MODEL (пусто = общая модель, livetts = LiveTTS), OKI_YANDEX_RETRIES (3: на 403 из-за раскатки прав запрос повторяется); xai - OKI_XAI_VOICE (ursa).

**Запасные.** Если выбранный движок недоступен (нет образца, пакета или ключа) или упал на фразе, работает цепочка qwen3 -> yandex -> silero (для остальных: yandex -> silero). Упавший движок на 30 с уходит в паузу. В лог (логгер oki.tts, stderr) пишется строка `tts engine=qwen3 synth chars=... audio_s=... synth_ms=...` с тем, кто реально озвучил; в приветствие сервера (hello.tts) уходит имя активного движка. Секреты в лог, на диск и в ответы не попадают.

**Стриминг.** Текст режется на предложения; первое предложение, если оно длиннее 40 символов (qwen3), режется ещё раз по запятой, и первый кусок уходит в звук сразу.

**Скорость qwen3 на CPU (8 ядер, замер в qwen3_check.py).** Синтез идёт примерно в 3 раза медленнее реального времени, поэтому до первого звука короткая фраза занимает несколько секунд. Для живого диалога нужна видеокарта или заранее синтезированные частые фразы (кэш); пока это прототип.

Проверки без сети и моделей: `python -m unittest discover -s tests -v`. Живая проверка: `OKI_TTS_ENGINE=qwen3 python qwen3_check.py out.mp3` (время до первого звука, WER по GigaAM, в логе виден движок).

