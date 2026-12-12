"""Проверка прототипа в настоящем браузере (Chrome через Playwright, поддельный микрофон из wav).
Три теста: вопрос, команда, перебивание. Звук колонок не захватывается: пишем WebSocket-кадры, состояния, запуск/остановку
AudioBufferSource в странице и лог клиента. Сервер должен быть запущен (server.py, порт 8787).
Запуск: .venv/bin/python browser_test.py
"""
import asyncio, json, os, sys, time, wave
import numpy as np
from playwright.async_api import async_playwright
from common import HERE, SileroTTS, resample

URL = os.environ.get("OKI_URL", "http://127.0.0.1:8787/")
WAVD = os.path.join(HERE, "phrases", "browser"); os.makedirs(WAVD, exist_ok=True)
SR = 48000
LEAD = 3.0

def write_wav(path, y):
    pcm = (np.clip(y, -1, 1) * 32767).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def build(tts, parts, total=float(os.environ.get("OKI_WAV_TOTAL", "60"))):
    """parts: [(смещение_от_начала_с, текст)] -> (путь не нужен, массив, [(начало_речи_с, конец_речи_с)])"""
    y = np.zeros(int(total * SR), np.float32); marks = []
    for off, text in parts:
        s = resample(tts.synth(text), 24000, SR)
        i = int(off * SR); y[i:i + len(s)] = s * 0.9; marks.append((off, off + len(s) / SR))
    return y, marks

INIT = """
(() => {
  window.__ev = []; const E = (o) => { o.t = Date.now(); window.__ev.push(o); };
  const NW = window.WebSocket;
  window.WebSocket = function (u, p) {
    const ws = new NW(u, p); let sent = 0;
    const os = ws.send.bind(ws);
    ws.send = (d) => { sent++; if (sent === 1) E({k: 'mic_first_send'});
      if (d instanceof ArrayBuffer) { const a = new Int16Array(d); let mx = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > mx) mx = v; }
        if (mx > 400) { const n = Date.now(); if (!window.__lastLoud || n - window.__lastLoud > 700) E({k: 'mic_speech_onset', amp: mx}); window.__lastLoud = n; } }
      return os(d); };
    ws.addEventListener('message', (e) => {
      if (typeof e.data === 'string') { const m = JSON.parse(e.data); E({k: 'ws', type: m.type, turn: m.turn, state: m.state, text: m.text, barge_in: m.barge_in, ts: m.t, t_detect: m.t_detect, m: (m.type === 'partial' ? undefined : m)}); }
      else { const dv = new DataView(e.data); E({k: 'audio_frame', turn: dv.getUint32(0, true), bytes: e.data.byteLength - 4}); }
    });
    return ws;
  };
  window.WebSocket.prototype = NW.prototype;
  const S = AudioBufferSourceNode.prototype, st = S.start, sp = S.stop;
  S.start = function (...a) { E({k: 'src_start', dur: this.buffer ? this.buffer.duration : 0}); return st.apply(this, a); };
  S.stop = function (...a) { E({k: 'src_stop'}); return sp.apply(this, a); };
})();
"""

async def run_test(pw, name, wav, expect_turns, max_s, llm_mode=False):
    browser = await pw.chromium.launch(executable_path="/usr/bin/google-chrome", headless=True, args=[
        "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-audio-capture={wav}",
        "--autoplay-policy=no-user-gesture-required", "--no-sandbox"])
    ctx = await browser.new_context(); await ctx.grant_permissions(["microphone"], origin=URL.rstrip("/"))
    page = await ctx.new_page(); await page.add_init_script(INIT)
    page.on("console", lambda m: print("  [console]", m.text[:200]) if m.type in ("error",) else None)
    await page.goto(URL); await page.click("#go")
    t0 = time.time(); 
    while time.time() - t0 < max_s:
        await asyncio.sleep(0.5)
        ev = await page.evaluate("window.__ev")
        if llm_mode:
            if sum(1 for e in ev if e["k"] == "ws" and e["type"] == "final") >= expect_turns and sum(1 for e in ev if e["k"] == "ws" and e["type"] == "spoken") >= expect_turns:
                await asyncio.sleep(1.0); break
            continue
        if sum(1 for e in ev if e["k"] == "ws" and e["type"] == "final") >= expect_turns and any(e["k"] == "src_start" and e["t"] > max(x["t"] for x in ev if x["k"] == "ws" and x["type"] == "final") for e in ev):
            await asyncio.sleep(1.5); break
    ev = await page.evaluate("window.__ev"); uilog = await page.evaluate("document.getElementById('log').textContent")
    states = await page.evaluate("document.getElementById('st').textContent")
    await browser.close()
    return ev, uilog, states

def analyse(ev, marks):
    on1 = next(e["t"] for e in ev if e["k"] == "mic_speech_onset")
    cap0 = on1 - marks[0][0] * 1000   # ноль = начало файла; начало первой речи найдено по амплитуде в странице
    rel = lambda t: round(t - cap0)
    ws = [e for e in ev if e["k"] == "ws"]
    finals = {e["turn"]: e for e in ws if e["type"] == "final"}
    out = {"events": []}
    for e in ev:
        d = {k: v for k, v in e.items() if v is not None and k not in ("ts",)}
        d["t_rel_ms"] = rel(e["t"]); d.pop("t"); out["events"].append(d)
    out["turns"] = {}
    for turn, f in finals.items():
        reply = next((e for e in ws if e["type"] == "reply" and e["turn"] == turn), None)
        first_audio = next((e for e in ev if e["k"] == "audio_frame" and e["turn"] == turn), None)
        play = next((e for e in ev if e["k"] == "src_start" and e["t"] >= (first_audio or {"t": 1e18})["t"]), None)
        vs = next((e for e in ws if e["type"] == "vad_start" and e["turn"] == turn), None)
        out["turns"][turn] = {"recognized": f["text"], "reply_text": (reply or {}).get("text", "")[:120],
            "vad_start_rel_ms": rel(vs["t"]) if vs else None,
            "stt_final_after_vad_end_ms": round(f["ts"] - 0) and None,
            "first_audio_frame_rel_ms": rel(first_audio["t"]) if first_audio else None,
            "play_start_rel_ms": rel(play["t"]) if play else None}
    return out, cap0

async def main():
    tts = SileroTTS(speaker="ru_igor")
    tests = {
        "test1_question": [(LEAD, "Что ты умеешь?")],
        "test2_command": [(LEAD, "Сделай карусель про утренние привычки.")],
        "test4_llm": [(LEAD, "Привет, кто ты?"), (None, "Придумай хук для рилса про утренние привычки."), (None, os.environ.get("OKI_BARGE4", "Стоп короче."))],
        "test3_barge": [(LEAD, "Расскажи подробно как ты умеешь помогать с рилс."), (None, os.environ.get("OKI_BARGE_TEXT", "Стоп, подожди."))],
    }
    results = {}
    async with async_playwright() as pw:
        only = os.environ.get("OKI_ONLY")
        for name, parts in tests.items():
            if only and name != only: continue
            # для перебивания вторая реплика ставится через GAP секунд после конца первой (ответ стартует ~1 с после конца, перебиваем на 1,5 с его звучания)
            GAP = float(os.environ.get("OKI_BARGE_GAP", "2.7"))
            if name == "test4_llm":
                g1, g2 = float(os.environ.get("OKI_GAP1", "13")), float(os.environ.get("OKI_GAP2", "3.0"))
                d1 = len(resample(tts.synth(parts[0][1]), 24000, SR)) / SR; off2 = parts[0][0] + d1 + g1
                d2 = len(resample(tts.synth(parts[1][1]), 24000, SR)) / SR; off3 = off2 + d2 + g2
                parts = [parts[0], (off2, parts[1][1]), (off3, parts[2][1])]
            elif parts[1:] if len(parts) > 1 else False:
                s1 = resample(tts.synth(parts[0][1]), 24000, SR); off2 = parts[0][0] + len(s1) / SR + GAP
                parts = [parts[0], (off2, parts[1][1])]
            y, marks = build(tts, parts); wav = os.path.join(WAVD, name + ".wav"); write_wav(wav, y)
            print(f"== {name}: речь {marks}", flush=True)
            ev, uilog, st = await run_test(pw, name, wav, len(parts), 90 if name == "test4_llm" else 30, name == "test4_llm")
            res, cap0 = analyse(ev, marks); res["wav_speech_marks_s"] = marks; res["ui_log"] = uilog.strip().split("\n")[::-1]; res["ui_state_last"] = st
            json.dump(res, open(os.path.join(HERE, "logs", f"browser-{name}" + os.environ.get("OKI_SUFFIX", "") + ".json"), "w"), ensure_ascii=False, indent=1)
            results[name] = (res, marks)
            for e in res["events"]:
                if e["k"] in ("ws", "mic_speech_onset", "src_stop") and e.get("type") not in ("state",) : print("  ", json.dumps(e, ensure_ascii=False)[:200])
            print("  audio_frame_count", sum(1 for e in res["events"] if e["k"] == "audio_frame"), flush=True)
            print("  turns", json.dumps(res["turns"], ensure_ascii=False), flush=True)
asyncio.run(main())
