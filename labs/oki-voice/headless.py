"""Безголовая проверка прототипа (на машине без микрофона).
Подаёт wav в реальном времени кадрами по 32 мс, затем тишину; когда ответ OKI отыграл ~1,2 с,
вставляет вторую реплику (перебивание) и проверяет, что звук первого ответа оборвался.
Виртуальный плеер: старт после 40 мс в буфере, проигрывает в реальном времени, по stop чистит буфер.
Запуск: .venv/bin/python headless.py --runs 8   (сервер должен работать)
"""
import argparse, asyncio, glob, json, os, struct, time
import numpy as np, soundfile as sf, websockets
from common import HERE, pct

ap = argparse.ArgumentParser(); ap.add_argument("--runs", type=int, default=8); ap.add_argument("--url", default="ws://127.0.0.1:8787/ws")
ap.add_argument("--barge-after", type=float, default=1.2)
args = ap.parse_args()
files = sorted(glob.glob(os.path.join(HERE, "phrases", "ru_igor_*.wav")))
LOGP = os.path.join(HERE, "logs", time.strftime("headless-%Y%m%d-%H%M%S.log"))
logf = open(LOGP, "w")
def ms(): return time.time() * 1000.0
def log(run, ev, **kw):
    line = f"{time.strftime('%H:%M:%S')}.{int(ms()) % 1000:03d} run={run} {ev} " + json.dumps(kw, ensure_ascii=False)
    print(line, flush=True); logf.write(line + "\n"); logf.flush()

def load(f):
    y, _ = sf.read(f, dtype="int16"); return y

async def one(run, a, b):
    m = {}
    async with websockets.connect(args.url, max_size=1 << 22) as ws:
        hello = json.loads(await ws.recv()); sr = hello["sr_out"]
        play = {"turn": None, "buf": 0.0, "start": None, "played": 0.0, "first_frame": None, "after_stop": 0, "stopped": set()}
        events = {}
        async def reader():
            while True:
                msg = await ws.recv()
                now = ms()
                if isinstance(msg, bytes):
                    tr = struct.unpack("<I", msg[:4])[0]
                    if tr in play["stopped"]:
                        play["after_stop"] += 1; continue
                    if play["turn"] != tr:
                        play.update(turn=tr, buf=0.0, start=None, played=0.0, first_frame=now)
                    play["buf"] += (len(msg) - 4) / 2 / sr
                    if play["start"] is None and play["buf"] >= 0.04:
                        play["start"] = now; events[(tr, "play_start")] = now
                        log(run, "play_start", turn=tr)
                else:
                    e = json.loads(msg); events[(e.get("turn"), e["type"])] = e
                    if e["type"] == "stop":
                        play["stopped"].add(e["turn"]); events[(e["turn"], "silence")] = now
                        log(run, "STOP -> плеер очищен, тишина", turn=e["turn"], played_s=round(played(now), 2))
                        play.update(turn=None, buf=0.0, start=None)
                    elif e["type"] in ("vad_start", "vad_end", "final", "tts_first", "partial"):
                        log(run, e["type"], turn=e.get("turn"), text=e.get("text", "")[:60], barge_in=e.get("barge_in"))
        def played(now):
            if play["start"] is None: return 0.0
            return min(play["buf"], (now - play["start"]) / 1000)
        rd = asyncio.create_task(reader())
        FR = 512
        async def speak(pcm, tag):
            t0 = time.perf_counter(); first_speech = None
            loud = np.nonzero(np.abs(pcm.astype(np.int32)) > 300)[0]
            on, off = (int(loud[0]), int(loud[-1])) if len(loud) else (4800, len(pcm))
            for i in range(0, len(pcm), FR):
                if i + FR > on and first_speech is None: first_speech = ms()
                if i <= off < i + FR: m[tag + "_speech_end"] = ms() + (off - i) / 16000 * 1000
                await ws.send(pcm[i:i + FR].tobytes())
                await asyncio.sleep(max(0, t0 + (i + FR) / 16000 - time.perf_counter()))
            m[tag + "_speech_start"] = first_speech
            log(run, f"{tag}: последний кадр реплики отправлен (конец речи по амплитуде был раньше на " + str(round(ms() - m[tag + "_speech_end"])) + " мс)")
        sil = np.zeros(FR, np.int16)
        async def silence_until(cond, timeout=15):
            t0 = time.perf_counter()
            while not cond() and time.perf_counter() - t0 < timeout:
                await ws.send(sil.tobytes()); await asyncio.sleep(FR / 16000)
        await silence_until(lambda: False, timeout=0.3)
        await speak(load(a), "A")
        await silence_until(lambda: play["start"] is not None and played(ms()) >= args.barge_after)
        log(run, "B: начинаю перебивать", played_s=round(played(ms()), 2))
        await speak(load(b), "B")
        await silence_until(lambda: (2, "play_start") in events, timeout=10)
        await silence_until(lambda: False, timeout=0.3)
        rd.cancel()
        e = events
        try:
            m.update(
                vad_end=e[(1, "final")]["t_vad_end"] - m["A_speech_end"],
                stt=e[(1, "final")]["t_stt"] - e[(1, "final")]["t_vad_end"],
                reply=e[(1, "reply")]["t_reply"] - e[(1, "final")]["t_stt"],
                tts_first=e[(1, "tts_first")]["t_tts_first"] - e[(1, "reply")]["t_reply"],
                play=e[(1, "play_start")] - e[(1, "tts_first")]["t_tts_first"],
                total=e[(1, "play_start")] - m["A_speech_end"],
                barge_detect=e[(1, "stop")]["t_detect"] - m["B_speech_start"],
                barge_silence=e[(1, "silence")] - m["B_speech_start"],
                frames_after_stop=play["after_stop"],
                turn2_total=e[(2, "play_start")] - m["B_speech_end"],
                text1=e[(1, "final")]["text"], text2=e[(2, "final")]["text"])
        except KeyError as k:
            log(run, "ОШИБКА: нет события", key=str(k))
            return None
        log(run, "итог", **{k: (round(v) if isinstance(v, float) else v) for k, v in m.items() if not k.startswith(("A_", "B_"))})
        return m

async def main():
    rows = []
    for r in range(args.runs):
        a, b = files[r % len(files)], files[(r + 3) % len(files)]
        x = await one(r, a, b)
        if x: rows.append(x)
        await asyncio.sleep(0.5)
    keys = ["vad_end", "stt", "reply", "tts_first", "play", "total", "barge_detect", "barge_silence", "turn2_total"]
    summ = {k: {"med": round(pct([r[k] for r in rows], 50)), "p90": round(pct([r[k] for r in rows], 90))} for k in keys}
    summ["runs_ok"] = len(rows); summ["frames_after_stop_total"] = sum(r["frames_after_stop"] for r in rows)
    log("all", "СВОДКА", **summ)
    json.dump(summ, open(os.path.join(HERE, "logs", "headless_summary.json"), "w"), ensure_ascii=False, indent=1)
    print("LOG", LOGP)

asyncio.run(main())
