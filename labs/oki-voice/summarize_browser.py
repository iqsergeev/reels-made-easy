"""Сводка по logs/browser-*.json: события, обрыв, кадры старого ответа после stop."""
import json, sys, glob, os
HERE = os.path.dirname(os.path.abspath(__file__))
for f in sorted(glob.glob(os.path.join(HERE, "logs", "browser-test*.json"))):
    d = json.load(open(f)); ev = d["events"]; ws = [e for e in ev if e["k"] == "ws"]
    print("==", os.path.basename(f))
    for e in ws:
        if e["type"] in ("final", "tts_first", "vad_end", "vad_start", "stop"):
            print("   ", e["t_rel_ms"], e["type"], e.get("turn"), e.get("text") or "")
    for st in [e for e in ws if e["type"] == "stop"]:
        onset = [e for e in ev if e["k"] == "mic_speech_onset" and e["t_rel_ms"] <= st["t_rel_ms"]][-1]
        old = [e for e in ev if e["k"] == "audio_frame" and e["turn"] == st["turn"]]
        after = [e for e in old if e["t_rel_ms"] > st["t_rel_ms"]]
        ss = [e for e in ev if e["k"] == "src_stop" and e["t_rel_ms"] >= st["t_rel_ms"] - 5]
        print(f"  ОБРЫВ хода {st['turn']}: начало речи {onset['t_rel_ms']} -> stop {st['t_rel_ms']} (+{st['t_rel_ms'] - onset['t_rel_ms']} мс); src_stop {len(ss)} шт на {ss[0]['t_rel_ms'] if ss else '-'}; кадров старого хода после stop: {len(after)} из {len(old)}")
