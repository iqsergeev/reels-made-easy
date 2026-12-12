"""Прототип голосового OKI: WebSocket-сервер.
Микрофон (PCM16 16 кГц) -> Silero VAD -> STT (GigaAM, промежуточные результаты перезапуском) -> заглушка-ответ
-> потоковый TTS (по предложениям, кадры 20 мс) -> клиент. Если VAD ловит речь во время ответа - перебивание:
синтез отменяется, очередь чистится, клиенту уходит stop, начинается новая реплика.
Запуск: .venv/bin/python server.py  (http://127.0.0.1:8787)
"""
import asyncio, json, os, struct, time
import numpy as np, torch
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from common import make_stt, make_tts, HERE, THREADS, split_sentences
from tts_stream import TTSStream
import httpx
import llm
from llm import SentenceCutter, LLMError

torch.set_num_threads(THREADS)
STT_NAME = os.environ.get("OKI_STT", "gigaam")
TTS_NAME = os.environ.get("OKI_TTS", "engine")       # engine = OKI_TTS_ENGINE (qwen3 по умолчанию); silero|piper - прежние варианты
END_SIL_MS = int(os.environ.get("OKI_END_SILENCE_MS", "400"))
START_WIN = int(os.environ.get("OKI_START_WINDOWS", "3"))        # 3 окна по 32 мс подряд = начало речи
BARGE_WIN = int(os.environ.get("OKI_BARGE_WINDOWS", "3"))
PARTIAL_EVERY_MS = int(os.environ.get("OKI_PARTIAL_MS", "700"))
USE_LLM = os.environ.get("OKI_LLM", "grok") == "grok" and llm.have_key()
LEAD_S = 0.3   # сколько звука держим впереди у клиента (джиттер-буфер)
WIN = 512      # окно Silero VAD при 16 кГц = 32 мс

from silero_vad import load_silero_vad
vad = load_silero_vad(onnx=True)
stt = make_stt(STT_NAME)
tts = make_tts(TTS_NAME)
tts.synth("Прогрев."); stt.transcribe(np.zeros(16000, np.float32))
LONG = ("Отлично, принято. Сейчас я расскажу, как я буду работать с твоим запросом. Сначала я уточню тему и формат. "
        "Потом соберу черновик карусели из пяти слайдов с сильным хуком на первом. Затем предложу подложку и музыку. "
        "Если тебе что-то не понравится, просто перебей меня голосом, и я сразу замолчу. Это длинная заглушка, чтобы было что перебивать.")

def ms() -> float:
    return time.time() * 1000.0

app = FastAPI()

@app.get("/")
def index():
    return FileResponse(os.path.join(HERE, "client.html"))

@app.websocket("/ws")
async def ws_main(ws: WebSocket):
    await ws.accept()
    loop = asyncio.get_running_loop()
    await ws.send_text(json.dumps({"type": "hello", "sr_out": tts.sr, "stt": stt.name, "tts": tts.name, "llm": (llm.MODEL if USE_LLM else "заглушка")}))
    state = {"s": "listening"}
    turn = 0
    buf = np.zeros(0, np.float32)
    pre = []                 # предзапись 300 мс до начала речи
    speech: list = []
    in_speech, run_on, run_off = False, 0, 0
    reply_task = None
    stream = None
    last_partial = 0.0
    partial_busy = False

    async def send(obj):
        obj["t"] = ms()
        await ws.send_text(json.dumps(obj, ensure_ascii=False))

    async def set_state(s):
        state["s"] = s
        await send({"type": "state", "state": s})

    history = []            # история диалога в рамках сессии: только сказанное пользователем и реально озвученное OKI
    http = httpx.AsyncClient(timeout=httpx.Timeout(25.0, connect=8.0))
    ctx = {"st": None, "sched": [], "playhead": 0.0, "raw": "", "prod": None, "turn": 0, "done": True}

    def add_user(text):
        if history and history[-1]["role"] == "user":
            history[-1]["content"] += " " + text
        else:
            history.append({"role": "user", "content": text})
        del history[:-llm.HISTORY_MAX]

    def spoken_text(cut_t):
        """Что реально прозвучало к моменту cut_t: целые предложения + обрезок по слову у прерванного."""
        st, out = ctx["st"], []
        if st is None:
            return ""
        for i in range(st.count):
            dur = st.durs.get(i)
            if not dur:
                break
            played = sum(max(0.0, min(d, cut_t - t0)) for (j, t0, d) in ctx["sched"] if j == i)
            if played <= 0:
                break
            sent = ctx["sentences"][i]
            if played >= dur - 0.05:
                out.append(sent); continue
            k = int(len(sent) * played / dur)
            cut = sent[:k].rsplit(" ", 1)[0].strip() if " " in sent[:k] else ""
            if cut:
                out.append(cut + "...")
            break
        return " ".join(out)

    def commit(spoken):
        if spoken:
            history.append({"role": "assistant", "content": spoken})
            del history[:-llm.HISTORY_MAX]

    async def barge_in(t_detect):
        nonlocal reply_task, stream
        cut_t = time.time()
        my = ctx["turn"]
        if stream is not None:
            stream.cancel()
        if ctx["prod"] is not None and not ctx["prod"].done():
            ctx["prod"].cancel()          # закрывает HTTP-поток Grok
        if reply_task is not None and not reply_task.done():
            reply_task.cancel()
        await send({"type": "stop", "turn": turn, "t_detect": t_detect})
        if not ctx["done"]:
            sp = spoken_text(cut_t)
            commit(sp)
            ctx["done"] = True
            await send({"type": "spoken", "turn": my, "interrupted": True, "full": ctx["raw"].strip(), "spoken": sp, "history_len": len(history)})
        stream, reply_task = None, None

    async def respond(my_turn, audio, t_vad_end):
        nonlocal stream
        await set_state("thinking")
        text = await loop.run_in_executor(None, stt.transcribe, audio)
        t_stt = ms()
        await send({"type": "final", "turn": my_turn, "text": text, "t_vad_end": t_vad_end, "t_stt": t_stt})
        if not text.strip():
            await set_state("listening"); return
        add_user(text)
        st = TTSStream(tts); stream = st
        ctx.update(st=st, sched=[], playhead=0.0, raw="", turn=my_turn, done=False, sentences=[])

        async def emit(sent):
            i = st.add(sent); ctx["sentences"].append(sent)
            await send({"type": "sentence", "turn": my_turn, "idx": i, "text": sent})

        async def producer():
            cutter = SentenceCutter(); first = True
            await send({"type": "llm_request", "turn": my_turn, "history": [{"role": h["role"], "content": h["content"]} for h in history]})
            try:
                if USE_LLM:
                    async for tok in llm.stream_tokens(http, list(history)):
                        if first:
                            first = False; await send({"type": "llm_first_token", "turn": my_turn})
                        ctx["raw"] += tok
                        for s in cutter.feed(tok):
                            await emit(s)
                    for s in cutter.flush():
                        await emit(s)
                else:
                    ctx["raw"] = LONG
                    await send({"type": "reply", "turn": my_turn, "text": LONG, "t_reply": ms()})
                    for s in split_sentences(LONG):
                        await emit(s)
            except (LLMError, httpx.HTTPError) as e:
                await send({"type": "llm_error", "turn": my_turn, "error": type(e).__name__ + ": " + str(e)[:80]})
                if not ctx["sentences"]:
                    ctx["raw"] = "Не получилось ответить, попробуй ещё раз."; await emit(ctx["raw"])
            finally:
                st.close()
                await send({"type": "llm_done", "turn": my_turn, "chars": len(ctx["raw"])})

        prod = asyncio.create_task(producer()); ctx["prod"] = prod
        sent, first, play_end = 0.0, True, 0.0
        try:
            while True:
                fr = await loop.run_in_executor(None, _next, st)
                if fr is None:
                    break
                i, f = fr
                now = time.time()
                if first:
                    await send({"type": "tts_first", "turn": my_turn, "t_tts_first": ms()})
                    await set_state("speaking"); first = False; t0 = now
                    ctx["playhead"] = now + 0.04
                pcm = (np.clip(f, -1, 1) * 32767).astype(np.int16).tobytes()
                await ws.send_bytes(struct.pack("<I", my_turn) + pcm)
                d = len(f) / tts.sr
                ctx["playhead"] = max(ctx["playhead"], now)
                ctx["sched"].append((i, ctx["playhead"], d)); ctx["playhead"] += d
                while ctx["playhead"] - time.time() > LEAD_S:
                    await asyncio.sleep(0.01)
                    if st.cancelled.is_set():
                        return
            await send({"type": "tts_done", "turn": my_turn})
            await asyncio.sleep(max(0.0, ctx["playhead"] - time.time()))
            if not ctx["done"]:
                commit(" ".join(ctx["sentences"])); ctx["done"] = True
                await send({"type": "spoken", "turn": my_turn, "interrupted": False, "full": ctx["raw"].strip(), "spoken": " ".join(ctx["sentences"]), "history_len": len(history)})
            if state["s"] == "speaking":
                await set_state("listening")
        except asyncio.CancelledError:
            st.cancel(); prod.cancel()
            raise

    async def partial(audio, my_turn):
        nonlocal partial_busy
        partial_busy = True
        try:
            text = await loop.run_in_executor(None, stt.transcribe, audio)
            await send({"type": "partial", "turn": my_turn, "text": text})
        finally:
            partial_busy = False

    await set_state("listening")
    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break
            data = msg.get("bytes")
            if not data:
                continue
            buf = np.concatenate([buf, np.frombuffer(data, np.int16).astype(np.float32) / 32768.0])
            while len(buf) >= WIN:
                w, buf = buf[:WIN], buf[WIN:]
                p = float(vad(torch.from_numpy(w.copy()), 16000).item())
                speaking_now = state["s"] in ("speaking", "thinking")
                need = BARGE_WIN if speaking_now else START_WIN
                if not in_speech:
                    pre.append(w); pre = pre[-10:]
                    run_on = run_on + 1 if p >= 0.5 else 0
                    if run_on >= need:
                        in_speech, run_off = True, 0
                        t_detect = ms()
                        if speaking_now:
                            await barge_in(t_detect)
                        turn += 1
                        speech = list(pre); pre = []; last_partial = time.time()
                        await send({"type": "vad_start", "turn": turn, "barge_in": speaking_now})
                        await set_state("listening")
                else:
                    speech.append(w)
                    run_off = run_off + 1 if p < 0.35 else 0
                    if (time.time() - last_partial) * 1000 > PARTIAL_EVERY_MS and not partial_busy:
                        last_partial = time.time()
                        asyncio.create_task(partial(np.concatenate(speech), turn))
                    if run_off * 32 >= END_SIL_MS:
                        in_speech, run_on = False, 0
                        t_vad_end = ms()
                        await send({"type": "vad_end", "turn": turn})
                        audio = np.concatenate(speech); speech = []
                        reply_task = asyncio.create_task(respond(turn, audio, t_vad_end))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if stream is not None:
            stream.cancel()
        if ctx["prod"] is not None:
            ctx["prod"].cancel()
        if reply_task is not None:
            reply_task.cancel()
        await http.aclose()

def _next(st):
    """Следующий кадр из потока синтеза или None, если поток закончен/отменён."""
    while not st.cancelled.is_set():
        try:
            f = st.q.get(timeout=0.02)
        except Exception:
            continue
        return None if f is None or st.cancelled.is_set() else f   # (индекс предложения, кадр)
    return None

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("OKI_PORT", "8787")), log_level="warning", ws_max_size=1 << 20)
