"""Общие функции лаборатории голоса OKI: модели, фразы, нормализация текста."""
import os, re, time, threading
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.environ.get("OKI_LAB_MODELS", os.path.join(HERE, "models"))
os.environ.setdefault("HF_HOME", os.path.join(MODELS, "hf"))
THREADS = int(os.environ.get("OKI_LAB_THREADS", "4"))
SR_IN = 16000

PHRASES = [
    "Сделай карусель про утренние привычки успешных людей.",
    "Сгенерируй короткое видео про кофе на рассвете.",
    "Покажи моё расписание публикаций на следующую неделю.",
    "Придумай пять хуков для рилса о продуктивности.",
    "Какая погода будет завтра в Москве?",
    "Добавь подложку с машиной и ночным городом.",
    "Напиши описание к посту про отношения и доверие.",
    "Останови озвучку и начни сначала.",
]

def norm(t: str) -> str:
    t = t.lower().replace("ё", "е")
    t = re.sub(r"[^\w\s]", " ", t)
    return re.sub(r"\s+", " ", t).strip()

def now_ms() -> float:
    return time.perf_counter() * 1000.0

def pct(xs, p):
    xs = sorted(xs)
    if not xs:
        return float("nan")
    k = (len(xs) - 1) * p / 100.0
    f = int(k); c = min(f + 1, len(xs) - 1)
    return xs[f] + (xs[c] - xs[f]) * (k - f)

def split_sentences(text: str):
    parts = [p.strip() for p in re.split(r"(?<=[.!?…])\s+|\n+", text) if p.strip()]
    out = []
    for p in parts:
        # длинные предложения режем по запятым, чтобы первый звук был раньше и отмена быстрее
        while len(p) > 120:
            cut = p.rfind(",", 0, 120)
            cut = cut + 1 if cut > 20 else p.rfind(" ", 0, 120)
            out.append(p[:cut].strip()); p = p[cut:].strip()
        if p:
            out.append(p)
    return out

# ---------------- TTS ----------------
_lock = threading.Lock()

# Настройки голоса igor из прода (voice-server/app.py, origin/main): темп 110%, высокий тон, сжатые паузы, латиница -> кириллица.
WORDS = {"oki": "Оки", "xreels": "Икс Рилс", "reels": "рилс", "reel": "рилс", "ok": "окей", "ai": "эй ай", "telegram": "телеграм", "instagram": "инстаграм", "tiktok": "тикток", "youtube": "ютуб"}
LAT = {"a": "а", "b": "б", "c": "к", "d": "д", "e": "е", "f": "ф", "g": "г", "h": "х", "i": "и", "j": "дж", "k": "к", "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "к", "r": "р", "s": "с", "t": "т", "u": "у", "v": "в", "w": "в", "x": "кс", "y": "й", "z": "з"}
PROSODY = {"ru_igor": {"rate": "110%", "pitch": "high"}}
PAUSE_MAX, PAUSE_TARGET, EDGE_KEEP = 0.35, 0.24, 0.03
# Числительные цифрами Silero не произносит (пропускает), поэтому раскрываем их словами. В проде этого нет.
ONES_M = ["", "один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"]
ONES_F = ["", "одна", "две", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"]
TEENS = ["десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"]
TENS = ["", "", "двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"]
HUNDREDS = ["", "сто", "двести", "триста", "четыреста", "пятьсот", "шестьсот", "семьсот", "восемьсот", "девятьсот"]
FEM_NOUNS = ("минут", "секунд", "недел", "тысяч", "штук", "част", "глав", "страниц")

def num_words(n: int, fem: bool = False) -> str:
    if n == 0:
        return "ноль"
    if n >= 1000:
        th, rest = divmod(n, 1000)
        w = (num_words(th, True) + " " + ("тысяча" if th % 10 == 1 and th % 100 != 11 else "тысячи" if th % 10 in (2, 3, 4) and th % 100 not in (12, 13, 14) else "тысяч")).strip()
        return (w + " " + num_words(rest, fem)).strip() if rest else w
    out = []
    h, rest = divmod(n, 100)
    if h:
        out.append(HUNDREDS[h])
    if 10 <= rest <= 19:
        out.append(TEENS[rest - 10])
    else:
        t, o = divmod(rest, 10)
        if t:
            out.append(TENS[t])
        if o:
            out.append((ONES_F if fem else ONES_M)[o])
    return " ".join(out)

def expand_numbers(text: str) -> str:
    def rep(m):
        n = int(m.group(1)); tail = text[m.end():m.end() + 12].lower().lstrip()
        return num_words(n, fem=tail.startswith(FEM_NOUNS))
    return re.sub(r"(?<![\w])(\d{1,4})(?![\w])", rep, text)

def russify(text: str) -> str:
    def word(m):
        w = m.group(0)
        hit = WORDS.get(w.lower())
        if hit:
            return hit
        if w.isupper() and len(w) <= 4:
            return " ".join(LAT.get(ch.lower(), "") for ch in w)
        return "".join(LAT.get(ch.lower(), "") for ch in w)
    return re.sub(r"[A-Za-z]+", word, text)

def tighten(y: "np.ndarray", sr: int) -> "np.ndarray":
    """Как tighten() прода: срезает тишину по краям до 0,03 с и сжимает внутренние паузы длиннее 0,35 с до 0,24 с."""
    win = int(0.01 * sr)
    n = len(y) // win
    if n < 3:
        return y
    e = np.sqrt(np.mean(y[: n * win].reshape(n, win) ** 2, axis=1))
    db = 20 * np.log10(e + 1e-9)
    silent = db < (db.max() - 40)
    keep = np.ones(len(y), dtype=bool)
    i = 0
    while i < n:
        if not silent[i]:
            i += 1; continue
        j = i
        while j < n and silent[j]:
            j += 1
        dur = (j - i) * 0.01
        if i == 0:
            keep[: int(max(0, dur - EDGE_KEEP) / 0.01) * win] = False
        elif j >= n:
            keep[(j - int(max(0, dur - EDGE_KEEP) / 0.01)) * win : n * win] = False
        elif dur > PAUSE_MAX:
            half = int(round((PAUSE_TARGET / 2) / 0.01))
            keep[(i + half) * win : (j - half) * win] = False
        i = j
    return y[keep]

class SileroTTS:
    """style="igor" (по умолчанию) - настройки прода для голоса; style="legacy" - как прототип до выравнивания.
    Модель и спикер: OKI_TTS_MODEL (по умолчанию v5_cis_base_nostress.pt, как в проде) и OKI_TTS_SPEAKER (ru_igor).
    Для v5_ru.pt / v4_ru.pt (только русские дикторы: aidar, eugene...) ударения ставит сама модель (put_accent)."""
    name = "silero-v5-cis"
    def __init__(self, speaker=None, sr=24000, stress=True, style=None, model=None):
        import torch
        torch.set_num_threads(THREADS)
        self.model_file = model or os.environ.get("OKI_TTS_MODEL", "v5_cis_base_nostress.pt")
        speaker = speaker or os.environ.get("OKI_TTS_SPEAKER", "ru_igor")
        imp = torch.package.PackageImporter(os.path.join(MODELS, self.model_file))
        self.m = imp.load_pickle("tts_models", "model"); self.m.to(torch.device("cpu"))
        if speaker not in list(self.m.speakers):
            raise ValueError(f"спикера {speaker} нет в {self.model_file}: {list(self.m.speakers)[:12]}...")
        self.native_ru = self.model_file in ("v5_ru.pt", "v4_ru.pt")
        self.speaker, self.sr = speaker, sr
        self.name = f"silero {self.model_file[:-3]} / {speaker}"
        self.style = style or os.environ.get("OKI_TTS_STYLE", "igor")
        self.gap_s = PAUSE_TARGET if self.style == "igor" else 0.0     # пауза между кусками, вставляется в tts_stream
        self.acc = None
        if stress and not self.native_ru:
            from silero_stress import load_accentor
            self.acc = load_accentor()
    def synth(self, text: str) -> np.ndarray:
        from xml.sax.saxutils import escape as xml_escape
        with _lock:
            igor = self.style == "igor"
            pro = ({"rate": "110%", "pitch": "high"} if self.native_ru else PROSODY.get(self.speaker)) if igor else None
            if igor:
                text = russify(expand_numbers(text) if os.environ.get("OKI_TTS_NUMBERS", "1") == "1" else text)
            if self.acc:
                try:
                    text = self.acc(text)
                except Exception:
                    pass
            kw = dict(speaker=self.speaker, sample_rate=self.sr)
            if self.native_ru:
                kw.update(put_accent=True, put_yo=True)
            audio = None
            if pro:
                try:
                    attrs = " ".join(f'{k}="{v}"' for k, v in pro.items())
                    audio = self.m.apply_tts(ssml_text=f"<speak><prosody {attrs}>{xml_escape(text)}</prosody></speak>", **kw)
                except Exception:
                    audio = None
            if audio is None:
                try:
                    audio = self.m.apply_tts(text=text, **kw)
                except Exception:
                    return np.zeros(0, np.float32)      # кусок без произносимых символов
        y = audio.clamp(-1, 1).numpy().astype(np.float32)
        return tighten(y, self.sr) if pro else y

class PiperTTS:
    name = "piper-ru_RU-denis-medium"
    def __init__(self, voice="ru_RU-denis-medium"):
        from piper import PiperVoice
        self.v = PiperVoice.load(os.path.join(MODELS, voice + ".onnx"))
        self.sr = self.v.config.sample_rate
        self.name = "piper-" + voice
    def synth(self, text: str) -> np.ndarray:
        parts = [c.audio_float_array for c in self.v.synthesize(text)]
        return np.concatenate(parts).astype(np.float32) if parts else np.zeros(0, np.float32)

def split_first(text: str, limit: int):
    """Режет первую фразу по запятой/пробелу не дальше limit символов, чтобы первый звук пришёл раньше (остаток идёт следующим куском)."""
    text = text.strip()
    if not limit or len(text) <= limit:
        return [text]
    cut = text.rfind(",", 0, limit)
    cut = cut + 1 if cut >= 12 else text.rfind(" ", 0, limit)
    if cut < 12:
        return [text]
    return [text[:cut].strip(), text[cut:].strip()]

def make_tts(name: str):
    """piper и silero - как раньше (бенчмарки); любое другое имя (по умолчанию "engine") - движок из OKI_TTS_ENGINE
    (qwen3 по умолчанию | yandex | xai | silero) с запасными, см. tts_engines.py."""
    if name.startswith("piper"):
        return PiperTTS()
    if name.startswith("silero"):
        return SileroTTS()
    from tts_engines import make_engine
    return make_engine()

def resample(y: np.ndarray, sr_from: int, sr_to: int) -> np.ndarray:
    if sr_from == sr_to:
        return y
    n = int(round(len(y) * sr_to / sr_from))
    return np.interp(np.linspace(0, len(y) - 1, n), np.arange(len(y)), y).astype(np.float32)

# ---------------- STT ----------------
class GigaAM:
    name = "gigaam-v3-e2e-rnnt (onnx-asr)"
    streaming = False
    def __init__(self):
        import onnx_asr, onnxruntime as ort
        so = ort.SessionOptions(); so.intra_op_num_threads = THREADS
        try:
            self.m = onnx_asr.load_model("gigaam-v3-e2e-rnnt", sess_options=so)
        except TypeError:
            self.m = onnx_asr.load_model("gigaam-v3-e2e-rnnt")
    def transcribe(self, pcm: np.ndarray) -> str:
        return self.m.recognize(pcm, sample_rate=SR_IN)

class FasterWhisper:
    streaming = False
    def __init__(self, size="base"):
        from faster_whisper import WhisperModel
        self.m = WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=THREADS)
        self.name = f"faster-whisper {size} int8"
    def transcribe(self, pcm: np.ndarray) -> str:
        segs, _ = self.m.transcribe(pcm, language="ru", beam_size=1, vad_filter=False, without_timestamps=True, condition_on_previous_text=False)
        return " ".join(s.text.strip() for s in segs)

class WhisperCpp:
    streaming = False
    def __init__(self, model="ggml-base.bin"):
        from pywhispercpp.model import Model
        self.m = Model(os.path.join(MODELS, model), n_threads=THREADS, print_progress=False, print_realtime=False, redirect_whispercpp_logs_to=None)
        self.name = f"whisper.cpp {model} (pywhispercpp)"
    def transcribe(self, pcm: np.ndarray) -> str:
        segs = self.m.transcribe(pcm, language="ru", no_context=True, single_segment=False)
        return " ".join(s.text.strip() for s in segs)

class VoskStream:
    name = "vosk-model-small-ru-0.22"
    streaming = True
    def __init__(self):
        import vosk
        vosk.SetLogLevel(-1)
        self.model = vosk.Model(os.path.join(MODELS, "vosk-model-small-ru-0.22"))
        self.vosk = vosk
        self.reset()
    def reset(self):
        self.rec = self.vosk.KaldiRecognizer(self.model, SR_IN)
        self.done = []
    def feed(self, pcm16: bytes) -> str:
        import json
        if self.rec.AcceptWaveform(pcm16):
            self.done.append(json.loads(self.rec.Result()).get("text", ""))
            return " ".join(self.done)
        return " ".join(self.done + [json.loads(self.rec.PartialResult()).get("partial", "")]).strip()
    def final(self) -> str:
        import json
        self.done.append(json.loads(self.rec.FinalResult()).get("text", ""))
        t = " ".join(x for x in self.done if x).strip(); self.reset(); return t
    def transcribe(self, pcm: np.ndarray) -> str:
        self.reset(); self.feed((pcm * 32767).astype(np.int16).tobytes()); return self.final()

def make_stt(name: str):
    if name == "gigaam": return GigaAM()
    if name.startswith("fw-"): return FasterWhisper(name[3:])
    if name.startswith("wcpp-"): return WhisperCpp({"base": "ggml-base.bin", "small": "ggml-small-q5_1.bin"}[name[5:]])
    if name == "vosk": return VoskStream()
    raise ValueError(name)
