"""oki-voice: локальная озвучка (Silero v5_cis_base_nostress, MIT) и распознавание (GigaAM v3, MIT)."""
from xml.sax.saxutils import escape as xml_escape
import asyncio, hmac, os, re, subprocess, tempfile, time, threading
from collections import deque
import numpy as np
import torch
import lameenc
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse

torch.set_num_threads(int(os.environ.get("TORCH_THREADS", "2")))
SR = 24000
MAX_TEXT = 2000
MAX_AUDIO = 2_000_000
STT_MODEL = os.environ.get("STT_MODEL", "gigaam-v3-e2e-rnnt")

def _token() -> str:
    try:
        with open(os.environ.get("TOKEN_FILE", "/run/oki-voice-token")) as f:
            return f.read().strip()
    except OSError:
        return ""

TOKEN = _token()
imp = torch.package.PackageImporter("/models/v5_cis_base_nostress.pt")
tts = imp.load_pickle("tts_models", "model")
tts.to(torch.device("cpu"))
SPEAKERS = [s for s in getattr(tts, "speakers", []) if s.startswith("ru_")]
from silero_stress import load_accentor
accentor = load_accentor()
import onnx_asr
asr = onnx_asr.load_model(STT_MODEL)

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
sem = asyncio.Semaphore(2)
lock = threading.Lock()
hits: deque = deque()
RATE = int(os.environ.get("RATE_PER_MIN", "240"))
STATS = {"tts": 0, "stt": 0, "last_tts": None, "last_stt": None}

def check(request: Request):
    auth = request.headers.get("authorization", "")
    got = auth[7:].strip() if auth.lower().startswith("bearer ") else ""
    if not TOKEN or not got or not hmac.compare_digest(got, TOKEN):
        raise HTTPException(401, "unauthorized")
    now = time.time()
    while hits and now - hits[0] > 60:
        hits.popleft()
    if len(hits) >= RATE:
        raise HTTPException(429, "rate")
    hits.append(now)

async def acquire():
    try:
        await asyncio.wait_for(sem.acquire(), timeout=1.5)
    except asyncio.TimeoutError:
        raise HTTPException(503, "busy")

def sentences(text: str):
    parts = re.split(r"(?<=[.!?…])\s+|\n+", text)
    out, buf = [], ""
    for p in parts:
        p = p.strip()
        if not p:
            continue
        buf = f"{buf} {p}".strip()
        if len(buf) >= 40 or not out:
            out.append(buf); buf = ""
    if buf:
        out.append(buf)
    res = []
    for s in out:
        while len(s) > 800:
            cut = s.rfind(" ", 0, 800)
            cut = cut if cut > 0 else 800
            res.append(s[:cut]); s = s[cut:].strip()
        if s:
            res.append(s)
    return res

WORDS = {"oki": "Оки", "xreels": "Икс Рилс", "reels": "рилс", "reel": "рилс", "ok": "окей", "ai": "эй ай", "telegram": "телеграм", "instagram": "инстаграм", "tiktok": "тикток", "youtube": "ютуб"}
LAT = {"a": "а", "b": "б", "c": "к", "d": "д", "e": "е", "f": "ф", "g": "г", "h": "х", "i": "и", "j": "дж", "k": "к", "l": "л", "m": "м", "n": "н", "o": "о", "p": "п", "q": "к", "r": "р", "s": "с", "t": "т", "u": "у", "v": "в", "w": "в", "x": "кс", "y": "й", "z": "з"}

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

# Просодия по дикторам: утверждённый образец ru_igor - темп 110%, высокий тон (SSML <prosody>).
PROSODY = {"ru_igor": {"rate": "110%", "pitch": "high"}}
# Паузы между предложениями: внутренние длиннее 0,35 с сжимаем до 0,24 с, между кусками ставим ровно 0,24 с.
PAUSE_MAX, PAUSE_TARGET, EDGE_KEEP = 0.35, 0.24, 0.03

def tighten(y: "np.ndarray") -> "np.ndarray":
    """Срезает тишину по краям и сжимает долгие паузы внутри куска (как образец после tighten.py)."""
    win = int(0.01 * SR)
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
            i += 1
            continue
        j = i
        while j < n and silent[j]:
            j += 1
        dur = (j - i) * 0.01
        if i == 0:
            cut = int(max(0, dur - EDGE_KEEP) / 0.01)
            keep[: cut * win] = False
        elif j >= n:
            cut = int(max(0, dur - EDGE_KEEP) / 0.01)
            keep[(j - cut) * win : n * win] = False
        elif dur > PAUSE_MAX:
            half = int(round((PAUSE_TARGET / 2) / 0.01))
            keep[(i + half) * win : (j - half) * win] = False
        i = j
    return y[keep]

def synth(sentence: str, speaker: str) -> bytes:
    sentence = russify(sentence)
    pro = PROSODY.get(speaker)
    with lock:
        try:
            stressed = accentor(sentence)
        except Exception:
            stressed = sentence
        audio = None
        if pro:
            try:
                attrs = " ".join(f'{k}="{v}"' for k, v in pro.items())
                ssml = f"<speak><prosody {attrs}>{xml_escape(stressed)}</prosody></speak>"
                audio = tts.apply_tts(ssml_text=ssml, speaker=speaker, sample_rate=SR)
            except Exception:
                audio = None
        if audio is None:
            audio = tts.apply_tts(text=stressed, speaker=speaker, sample_rate=SR)
    y = audio.clamp(-1, 1).numpy()
    if pro:
        y = tighten(y)
    return (y * 32767).astype(np.int16).tobytes()

GAP_PCM = np.zeros(int(PAUSE_TARGET * SR), dtype=np.int16).tobytes()

def _warmup():
    """Первый запрос с SSML после запуска долгий (около 2,4 с): прогреваем сразу."""
    try:
        synth("Привет, я Оки.", "ru_igor")
    except Exception:
        pass

threading.Thread(target=_warmup, daemon=True).start()

@app.get("/health")
async def health():
    return {"ok": True, "tts": "silero-v5_cis_base_nostress", "stt": STT_MODEL, "speakers": len(SPEAKERS), "served": STATS}

@app.get("/speakers")
async def speakers(request: Request):
    check(request)
    return {"speakers": SPEAKERS}

@app.post("/tts")
async def tts_route(request: Request):
    check(request)
    try:
        body = await request.json()
    except Exception:
        raise HTTPException(400, "json")
    text = str(body.get("text") or "").strip()[:MAX_TEXT]
    speaker = str(body.get("speaker") or "ru_igor")
    if not text:
        raise HTTPException(400, "empty")
    if speaker not in SPEAKERS:
        speaker = "ru_igor" if "ru_igor" in SPEAKERS else SPEAKERS[0]
    await acquire()
    parts = sentences(text)
    STATS["tts"] += 1; STATS["last_tts"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    loop = asyncio.get_running_loop()
    try:
        first = await loop.run_in_executor(None, synth, parts[0], speaker)
    except Exception:
        sem.release()
        raise HTTPException(500, "tts")

    async def gen():
        enc = lameenc.Encoder()
        enc.set_bit_rate(64); enc.set_in_sample_rate(SR); enc.set_channels(1); enc.set_quality(5)
        try:
            yield bytes(enc.encode(first))
            for p in parts[1:]:
                pcm = await loop.run_in_executor(None, synth, p, speaker)
                if speaker in PROSODY:
                    yield bytes(enc.encode(GAP_PCM))
                yield bytes(enc.encode(pcm))
            yield bytes(enc.flush())
        finally:
            sem.release()
    return StreamingResponse(gen(), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})

# Предобработка перед распознаванием: фильтры ffmpeg (один проход, одна передискретизация до 16 кГц моно).
PRE_FILTERS = {
    "none": "",
    "pad": "adelay=400|400,apad=pad_dur=0.6",
    "norm": "highpass=f=70,dynaudnorm=f=200:g=11:p=0.9:m=15",
    "full": "highpass=f=70,dynaudnorm=f=200:g=11:p=0.9:m=15,adelay=400|400,apad=pad_dur=0.6",
}
PRE_DEFAULT = os.environ.get("STT_PRE", "full")

def decode16k(data: bytes, pre: str = "") -> str:
    fd, path = tempfile.mkstemp(suffix=".wav"); os.close(fd)
    af = PRE_FILTERS.get(pre or PRE_DEFAULT, PRE_FILTERS["full"])
    cmd = ["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", "pipe:0", "-vn", "-ac", "1"]
    if af:
        cmd += ["-af", af]
    cmd += ["-ar", "16000", "-t", "60", path]
    p = subprocess.run(cmd, input=data, capture_output=True, timeout=30)
    if p.returncode != 0:
        os.unlink(path); raise ValueError("decode")
    return path

def recognize(data: bytes, pre: str = "") -> str:
    path = decode16k(data, pre)
    try:
        r = asr.recognize(path)
        return r if isinstance(r, str) else str(r)
    finally:
        os.unlink(path)

@app.post("/stt")
async def stt_route(request: Request):
    check(request)
    ctype = request.headers.get("content-type", "")
    if ctype.startswith("multipart/"):
        form = await request.form()
        f = form.get("file")
        data = await f.read() if f is not None and hasattr(f, "read") else b""
    else:
        data = await request.body()
    if not data or len(data) > MAX_AUDIO:
        raise HTTPException(400, "audio")
    await acquire()
    try:
        text = await asyncio.get_running_loop().run_in_executor(None, recognize, data, request.query_params.get("pre", ""))
    except Exception:
        raise HTTPException(400, "audio")
    finally:
        sem.release()
    text = re.sub(r"\s+", " ", text).strip()
    STATS["stt"] += 1; STATS["last_stt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    if not text:
        return JSONResponse({"error": "empty"}, status_code=400)
    return {"text": text}
