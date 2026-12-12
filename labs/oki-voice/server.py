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
from common import make_stt, make_tts, HERE, THREADS
from tts_stream import TTSStream

torch.set_num_threads(THREADS)
STT_NAME = os.environ.get("OKI_STT", "gigaam")
TTS_NAME = os.environ.get("OKI_TTS", "silero")
END_SIL_MS = int(os.environ.get("OKI_END_SILENCE_MS", "400"))
START_WIN = int(os.environ.get("OKI_START_WINDOWS", "3"))        # 3 окна по 32 мс подряд = начало речи
BARGE_WIN = int(os.environ.get("OKI_BARGE_WINDOWS", "3"))
PARTIAL_EVERY_MS = int(os.environ.get("OKI_PARTIAL_MS", "700"))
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
    await ws.send_text(json.dumps({"type": "hello", "sr_out": tts.sr, "stt": stt.name, "tts": tts.name}))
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

    async def barge_in(t_detect):
        nonlocal reply_task, stream
        if stream is not None:
            stream.cancel()
        if reply_task is not None and not reply_task.done():
            reply_task.cancel()
        await send({"type": "stop", "turn": turn, "t_detect": t_detect})
        stream, reply_task = None, None

    async def respond(my_turn, audio, t_vad_end):
        nonlocal stream
        await set_state("thinking")
        text = await loop.run_in_executor(None, stt.transcribe, audio)
        t_stt = ms()
        await send({"type": "final", "turn": my_turn, "text": text, "t_vad_end": t_vad_end, "t_stt": t_stt})
        reply = (f"Ты сказал: {text}. " if text.strip() else "") + LONG
        t_reply = ms()
        await send({"type": "reply", "turn": my_turn, "text": reply, "t_reply": t_reply})
        st = TTSStream(tts, reply); stream = st
        sent, t0, first = 0.0, None, True
        try:
            while True:
                f = await loop.run_in_executor(None, _next, st)
                if f is None:
                    break
                if first:
                    await send({"type": "tts_first", "turn": my_turn, "t_tts_first": ms()})
                    await set_state("speaking"); first = False; t0 = time.time()
                pcm = (np.clip(f, -1, 1) * 32767).astype(np.int16).tobytes()
                await ws.send_bytes(struct.pack("<I", my_turn) + pcm)
                sent += len(f) / tts.sr
                while sent - (time.time() - t0) > LEAD_S:
                    await asyncio.sleep(0.01)
                    if st.cancelled.is_set():
                        return
            await send({"type": "tts_done", "turn": my_turn})
            await asyncio.sleep(max(0.0, sent - (time.time() - t0)))
            if state["s"] == "speaking":
                await set_state("listening")
        except asyncio.CancelledError:
            st.cancel()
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
        if reply_task is not None:
            reply_task.cancel()

def _next(st):
    """Следующий кадр из потока синтеза или None, если поток закончен/отменён."""
    while not st.cancelled.is_set():
        try:
            f = st.q.get(timeout=0.02)
        except Exception:
            continue
        return None if f is None or st.cancelled.is_set() else f
    return None

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("OKI_PORT", "8787")), log_level="warning", ws_max_size=1 << 20)
