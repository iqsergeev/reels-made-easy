"""Движки синтеза голоса OKI для прототипа: переключатель OKI_TTS_ENGINE.

  qwen3  (по умолчанию) - локальный клон голоса ролика-знакомства на Qwen3-TTS 0.6B (Apache-2.0), CPU
  yandex - Yandex SpeechKit API v3 (utteranceSynthesis), ключ только из YANDEX_SPEECHKIT_API_KEY
  xai    - xAI TTS (POST /v1/tts), ключ только из OKI_XAI_API_KEY
  silero - Silero (модель и спикер: OKI_TTS_MODEL и OKI_TTS_SPEAKER, как раньше)

Если выбранный движок недоступен (нет весов, пакета, образца или ключа) или упал на фразе, работает цепочка запасных:
qwen3 -> yandex -> silero, остальные -> yandex -> silero (без повтора себя). Кто реально озвучил фразу, пишется в лог
строкой "tts engine=... synth ...". Секреты в лог и на диск не попадают.
Все движки отдают float32 моно с частотой 24 кГц (метод synth), как ждёт tts_stream.py.
"""
import base64, json, logging, os, sys, threading, time, urllib.error, urllib.request
import numpy as np
from common import HERE, russify, expand_numbers, tighten, resample, PAUSE_TARGET

ENGINES = ("qwen3", "yandex", "xai", "silero")
DEFAULT_ENGINE = "qwen3"
SR_OUT = 24000

log = logging.getLogger("oki.tts")
if not log.handlers:
    _h = logging.StreamHandler(sys.stderr)
    _h.setFormatter(logging.Formatter("%(asctime)s %(name)s %(message)s", "%H:%M:%S"))
    log.addHandler(_h); log.setLevel(logging.INFO); log.propagate = False

class TTSUnavailable(RuntimeError):
    """Движок нельзя запустить (нет модели, пакета, образца или ключа)."""

def _prep_text(text: str) -> str:
    return russify(expand_numbers(text)).strip()

# ---------------- qwen3: клон по образцу ----------------
class Qwen3TTS:
    """Qwen3-TTS-12Hz-0.6B-Base, клон голоса по образцу refs/oki_ref_10s.wav (10 с из ролика-знакомства) и его тексту.
    Настройки: OKI_QWEN_REF_WAV, OKI_QWEN_REF_TEXT_FILE (или OKI_QWEN_REF_TEXT), OKI_QWEN_MODEL, OKI_QWEN_THREADS.
    Прицел клона (voice_clone_prompt) считается один раз при загрузке, а не на каждую фразу."""
    key = "qwen3"
    sr = SR_OUT
    gap_s = 0.12
    first_chunk_chars = 40          # первая фраза режется по запятой, чтобы первый звук пришёл раньше
    def __init__(self):
        self.ref_wav = os.environ.get("OKI_QWEN_REF_WAV", os.path.join(HERE, "refs", "oki_ref_10s.wav"))
        txt = os.environ.get("OKI_QWEN_REF_TEXT")
        if not txt:
            tf = os.environ.get("OKI_QWEN_REF_TEXT_FILE", os.path.join(HERE, "refs", "oki_ref_text.txt"))
            if not os.path.exists(tf):
                raise TTSUnavailable(f"нет файла текста образца: {tf}")
            with open(tf, encoding="utf-8") as fh:
                txt = fh.read().strip()
        if not os.path.exists(self.ref_wav):
            raise TTSUnavailable(f"нет образца голоса: {self.ref_wav}")
        try:
            import torch
            from qwen_tts import Qwen3TTSModel
        except Exception as e:
            raise TTSUnavailable(f"пакет qwen-tts или torch не установлен ({type(e).__name__})")
        self.model_id = os.environ.get("OKI_QWEN_MODEL", "Qwen/Qwen3-TTS-12Hz-0.6B-Base")
        torch.set_num_threads(int(os.environ.get("OKI_QWEN_THREADS", str(min(8, os.cpu_count() or 4)))))
        t0 = time.perf_counter()
        try:
            self.m = Qwen3TTSModel.from_pretrained(self.model_id, device_map="cpu", dtype=torch.float32)
            self.prompt = self.m.create_voice_clone_prompt(ref_audio=self.ref_wav, ref_text=txt)
        except Exception as e:
            raise TTSUnavailable(f"не загрузилась модель {self.model_id} ({type(e).__name__}: {str(e)[:80]})")
        self.name = "qwen3-tts-0.6b clone"
        self._lock = threading.Lock()
        self._cache, self._cache_max = {}, int(os.environ.get("OKI_QWEN_CACHE", "64"))      # повторные фразы (приветствие и т.п.) отдаются сразу
        log.info("tts engine=qwen3 loaded model=%s ref=%s load_s=%.1f", self.model_id, os.path.basename(self.ref_wav), time.perf_counter() - t0)
    def synth(self, text: str) -> np.ndarray:
        text = _prep_text(text)
        if not any(ch.isalnum() for ch in text):
            return np.zeros(0, np.float32)
        if text in self._cache:
            log.info("tts engine=qwen3 cache hit chars=%d", len(text))
            return self._cache[text].copy()
        with self._lock:
            wavs, sr = self.m.generate_voice_clone(text=text, language="Russian", voice_clone_prompt=self.prompt)
        y = np.asarray(wavs[0], dtype=np.float32).reshape(-1)
        y = tighten(np.clip(resample(y, int(sr), SR_OUT), -1, 1), SR_OUT)
        if self._cache_max > 0:
            if len(self._cache) >= self._cache_max:
                self._cache.pop(next(iter(self._cache)))
            self._cache[text] = y.copy()
        return y

# ---------------- yandex: SpeechKit API v3 ----------------
class YandexTTS:
    """SpeechKit v3 utteranceSynthesis, сырой PCM 24 кГц. Голос и роль: OKI_YANDEX_VOICE (masha), OKI_YANDEX_ROLE (friendly).
    OKI_YANDEX_MODEL=livetts включает LiveTTS (поле model), по умолчанию общая модель. Иногда API отвечает 403 из-за раскатки прав,
    поэтому запрос повторяется до 3 раз (403, 429, 5xx). Ключ читается из окружения при каждом запросе и нигде не сохраняется."""
    key = "yandex"
    sr = SR_OUT
    gap_s = PAUSE_TARGET
    first_chunk_chars = 0
    URL = "https://tts.api.cloud.yandex.net/tts/v3/utteranceSynthesis"
    RETRY_CODES = (403, 429, 500, 502, 503, 504)
    def __init__(self, opener=None, sleep=time.sleep):
        if not os.environ.get("YANDEX_SPEECHKIT_API_KEY"):
            raise TTSUnavailable("не задан YANDEX_SPEECHKIT_API_KEY")
        self.voice = os.environ.get("OKI_YANDEX_VOICE", "masha")
        self.role = os.environ.get("OKI_YANDEX_ROLE", "friendly")
        self.model = os.environ.get("OKI_YANDEX_MODEL", "")
        self.retries = int(os.environ.get("OKI_YANDEX_RETRIES", "3"))
        self._open, self._sleep = opener or urllib.request.urlopen, sleep
        self.name = f"yandex speechkit v3 {self.voice}/{self.role}" + (f" ({self.model})" if self.model else "")
        log.info("tts engine=yandex ready voice=%s role=%s model=%s", self.voice, self.role, self.model or "general")
    def _body(self, text: str) -> bytes:
        hints = [{"voice": self.voice}] + ([{"role": self.role}] if self.role else [])
        b = {"text": text, "hints": hints, "outputAudioSpec": {"rawAudio": {"audioEncoding": "LINEAR16_PCM", "sampleRateHertz": SR_OUT}}}
        if self.model:
            b["model"] = self.model
        return json.dumps(b).encode()
    def synth(self, text: str) -> np.ndarray:
        text = text.strip()
        if not any(ch.isalnum() for ch in text):
            return np.zeros(0, np.float32)
        key = os.environ.get("YANDEX_SPEECHKIT_API_KEY")
        if not key:
            raise TTSUnavailable("не задан YANDEX_SPEECHKIT_API_KEY")
        last = None
        for attempt in range(1, self.retries + 1):
            req = urllib.request.Request(self.URL, self._body(text), {"Authorization": "Api-Key " + key, "Content-Type": "application/json"})
            try:
                pcm = b""
                with self._open(req, timeout=30) as resp:
                    for line in resp:
                        line = line.strip()
                        if not line:
                            continue
                        d = json.loads(line); d = d.get("result", d)
                        a = (d.get("audioChunk") or {}).get("data")
                        if a:
                            pcm += base64.b64decode(a)
                if not pcm:
                    raise RuntimeError("пустой ответ SpeechKit")
                return np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32) / 32768.0
            except urllib.error.HTTPError as e:
                last = f"HTTP {e.code}"
                if e.code not in self.RETRY_CODES or attempt == self.retries:
                    raise RuntimeError("SpeechKit: " + last)
                log.warning("tts engine=yandex %s, повтор %d/%d", last, attempt, self.retries - 1)
                self._sleep(0.4 * attempt)
            except (urllib.error.URLError, TimeoutError, OSError) as e:
                last = type(e).__name__
                if attempt == self.retries:
                    raise RuntimeError("SpeechKit: " + last)
                self._sleep(0.4 * attempt)
        raise RuntimeError("SpeechKit: " + str(last))

# ---------------- xai ----------------
class XaiTTS:
    """xAI POST /v1/tts, сырой PCM 24 кГц. Голос: OKI_XAI_VOICE (ursa). Ключ только из OKI_XAI_API_KEY."""
    key = "xai"
    sr = SR_OUT
    gap_s = 0.12
    first_chunk_chars = 0
    URL = "https://api.x.ai/v1/tts"
    def __init__(self, opener=None):
        if not os.environ.get("OKI_XAI_API_KEY"):
            raise TTSUnavailable("не задан OKI_XAI_API_KEY")
        self.voice = os.environ.get("OKI_XAI_VOICE", "ursa")
        self._open = opener or urllib.request.urlopen
        self.name = f"xai tts {self.voice}"
        log.info("tts engine=xai ready voice=%s", self.voice)
    def synth(self, text: str) -> np.ndarray:
        text = text.strip()
        if not any(ch.isalnum() for ch in text):
            return np.zeros(0, np.float32)
        body = json.dumps({"text": text, "voice_id": self.voice, "language": "ru", "output_format": {"codec": "pcm", "sample_rate": SR_OUT}}).encode()
        req = urllib.request.Request(self.URL, body, {"Authorization": "Bearer " + os.environ["OKI_XAI_API_KEY"], "Content-Type": "application/json"})
        try:
            with self._open(req, timeout=30) as resp:
                pcm = resp.read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"xAI TTS: HTTP {e.code}")
        if not pcm:
            raise RuntimeError("пустой ответ xAI TTS")
        return np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32) / 32768.0

# ---------------- silero ----------------
class SileroEngine:
    key = "silero"
    first_chunk_chars = 0
    def __init__(self):
        from common import SileroTTS
        try:
            self.t = SileroTTS()
        except Exception as e:
            raise TTSUnavailable(f"Silero не загрузился ({type(e).__name__})")
        self.sr, self.gap_s, self.name = self.t.sr, self.t.gap_s, self.t.name
        log.info("tts engine=silero ready %s", self.name)
    def synth(self, text):
        return self.t.synth(text)

FACTORIES = {"qwen3": Qwen3TTS, "yandex": YandexTTS, "xai": XaiTTS, "silero": SileroEngine}

# ---------------- цепочка с запасными ----------------
class EngineChain:
    """Основной движок + запасные. Запасные создаются лениво. Если основной упал на фразе, она озвучивается запасным,
    а основной на 30 с уходит в паузу, чтобы не ждать таймаутов на каждой фразе."""
    COOLDOWN_S = 30.0
    def __init__(self, order, factories=None, clock=time.monotonic):
        self.order, self.factories, self.clock = list(order), factories or FACTORIES, clock
        self.engines, self.down_until, self.failed_init = {}, {}, {}
        self.last_engine = None
        self.sr, self.gap_s = SR_OUT, 0.12
        self._lock = threading.Lock()
        self._get(self.order[0], must=False)
        first = self.active()
        if first is None:
            raise TTSUnavailable("ни один движок не запустился: " + "; ".join(f"{k}: {v}" for k, v in self.failed_init.items()))
        self._sync(first)
    def _get(self, key, must=True):
        if key in self.engines:
            return self.engines[key]
        if key in self.failed_init:
            return None
        try:
            self.engines[key] = self.factories[key]()
        except TTSUnavailable as e:
            self.failed_init[key] = str(e)
            log.warning("tts engine=%s недоступен: %s", key, e)
            return None
        return self.engines[key]
    def active(self):
        for k in self.order:
            if self.down_until.get(k, 0) > self.clock():
                continue
            e = self._get(k)
            if e is not None:
                return e
        return None
    def _sync(self, e):
        self.sr, self.gap_s = e.sr, getattr(e, "gap_s", 0.12)
        self.first_chunk_chars = getattr(e, "first_chunk_chars", 0)
        self.name = e.name + ("" if e.key == self.order[0] else f" (запасной вместо {self.order[0]})")
    def synth(self, text: str) -> np.ndarray:
        err = None
        for k in self.order:
            if self.down_until.get(k, 0) > self.clock():
                continue
            e = self._get(k)
            if e is None:
                continue
            t0 = time.perf_counter()
            try:
                y = e.synth(text)
            except Exception as ex:
                err = f"{type(ex).__name__}: {str(ex)[:100]}"
                self.down_until[k] = self.clock() + self.COOLDOWN_S
                log.error("tts engine=%s ошибка синтеза (%s), перехожу на запасной", k, err)
                continue
            y = np.asarray(y, dtype=np.float32)
            if e.sr != SR_OUT:
                y = resample(y, e.sr, SR_OUT)
            self.last_engine = k
            self._sync(e)
            log.info("tts engine=%s synth chars=%d audio_s=%.2f synth_ms=%.0f", k, len(text), len(y) / SR_OUT, (time.perf_counter() - t0) * 1000)
            return y
        raise RuntimeError("ни один движок не озвучил фразу" + (f" (последняя ошибка: {err})" if err else ""))

def chain_for(engine: str):
    if engine not in ENGINES:
        raise ValueError(f"OKI_TTS_ENGINE={engine!r}: допустимо {', '.join(ENGINES)}")
    return [engine] + [k for k in ("yandex", "silero") if k != engine]

def make_engine(engine=None, factories=None):
    """Движок по OKI_TTS_ENGINE (по умолчанию qwen3) с цепочкой запасных."""
    engine = (engine or os.environ.get("OKI_TTS_ENGINE", DEFAULT_ENGINE)).strip().lower()
    return EngineChain(chain_for(engine), factories)
