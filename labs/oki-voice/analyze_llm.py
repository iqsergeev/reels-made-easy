"""Сводка по logs/browser-test4_llm_run*.json: живой диалог с Grok. Показывает реплики, озвученное и задержки по звеньям (мс, медиана / p90)."""
import glob, json, os, sys
from common import pct, HERE
runs = sorted(glob.glob(os.path.join(HERE, "logs", "browser-test4_llm_run*.json")))
M = {k: [] for k in ["vad_end -> финал STT", "финал -> первый токен Grok", "финал -> первое предложение", "первое предложение -> первый аудиочанк", "первый аудиочанк -> начало звука (страница)", "vad_end -> начало звука", "конец файла -> начало звука", "начало речи -> stop (перебивание)", "начало речи -> тишина в странице (src_stop)"]}
turn_rows = 0
for f in runs:
    d = json.load(open(f)); ev = d["events"]; ws = [e for e in ev if e["k"] == "ws"]
    print("==", os.path.basename(f))
    marks = d["wav_speech_marks_s"]
    onsets = [e for e in ev if e["k"] == "mic_speech_onset"]
    for turn in sorted({e["turn"] for e in ws if e["type"] == "final"}):
        g = lambda t: next((e for e in ws if e["type"] == t and e.get("turn") == turn), None)
        fin, ve, tok, sen, tf, sp = g("final"), g("vad_end"), g("llm_first_token"), g("sentence"), g("tts_first"), g("spoken")
        print(f"  [{turn}] STT: {fin['m']['text']!r}")
        print(f"      OKI (полностью): {sp['m']['full'] if sp else '-'}")
        print(f"      озвучено: {sp['m']['spoken'] if sp else '-'}  (прервано: {sp['m']['interrupted'] if sp else '?'})")
        if not (ve and tok and sen and tf): continue
        ps = next((e for e in ev if e["k"] == "src_start" and e["t_rel_ms"] >= tf["t_rel_ms"] - 1), None)
        M["vad_end -> финал STT"].append(fin["t_rel_ms"] - ve["t_rel_ms"])
        M["финал -> первый токен Grok"].append(tok["t_rel_ms"] - fin["t_rel_ms"])
        M["финал -> первое предложение"].append(sen["t_rel_ms"] - fin["t_rel_ms"])
        M["первое предложение -> первый аудиочанк"].append(tf["t_rel_ms"] - sen["t_rel_ms"])
        if ps:
            M["первый аудиочанк -> начало звука (страница)"].append(ps["t_rel_ms"] - tf["t_rel_ms"])
            M["vad_end -> начало звука"].append(ps["t_rel_ms"] - ve["t_rel_ms"])
            M["конец файла -> начало звука"].append(ps["t_rel_ms"] - marks[turn - 1][1] * 1000)
    for st in [e for e in ws if e["type"] == "stop"]:
        on = [e for e in onsets if e["t_rel_ms"] <= st["t_rel_ms"]][-1]
        ss = [e for e in ev if e["k"] == "src_stop" and e["t_rel_ms"] >= st["t_rel_ms"] - 5]
        after = [e for e in ev if e["k"] == "audio_frame" and e["turn"] == st["turn"] and e["t_rel_ms"] > st["t_rel_ms"]]
        sp = next((e for e in ws if e["type"] == "spoken" and e["turn"] == st["turn"]), None)
        if ss:
            M["начало речи -> stop (перебивание)"].append(st["t_rel_ms"] - on["t_rel_ms"])
            M["начало речи -> тишина в странице (src_stop)"].append(ss[0]["t_rel_ms"] - on["t_rel_ms"])
        print(f"  ОБРЫВ хода {st['turn']}: начало речи -> stop {st['t_rel_ms'] - on['t_rel_ms']} мс; кадров старого ответа после stop: {len(after)}; в историю ушло: {sp['m']['spoken'] if sp else '-'!r}")
print("\nЗадержки (n = число измерений):")
for k, v in M.items():
    if v: print(f"  {k}: мед {pct(v, 50):.0f} / p90 {pct(v, 90):.0f} мс (n={len(v)})")
