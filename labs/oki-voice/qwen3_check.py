"""Живая проверка выбранного движка (по умолчанию qwen3): синтез фразы, время до первого звука через TTSStream, WER по GigaAM.
Запуск: OKI_TTS_ENGINE=qwen3 python qwen3_check.py [выходной.mp3]
Результат: mp3 + JSON с замерами в stdout. В логе (stderr) видно, какой движок реально озвучил: строки "tts engine=... synth ...".
"""
import json, os, re, subprocess, sys, time
import numpy as np, soundfile as sf
from common import norm
from tts_engines import make_engine, log
from tts_stream import TTSStream

PHRASE = "Привет, я OKI, твой напарник"
LONG = "Привет, я Оки, твой напарник по рилсам, помогу придумать идею для ролика. Потом соберу карусель и запущу рендер."
out_mp3 = sys.argv[1] if len(sys.argv) > 1 else "default_test.mp3"

t0 = time.perf_counter(); tts = make_engine(); t_load = time.perf_counter() - t0
t0 = time.perf_counter(); tts.synth("Прогрев."); t_warm = time.perf_counter() - t0

def stream_run(text):
    st = TTSStream(tts); t_start = time.perf_counter()
    from common import split_sentences
    for s in split_sentences(text): st.add(s)
    st.close()
    first, frames = None, []
    for f in st.frames():
        if first is None: first = time.perf_counter() - t_start
        frames.append(f)
    total = time.perf_counter() - t_start
    y = np.concatenate(frames) if frames else np.zeros(0, np.float32)
    return y, first, total

res = {"engine_requested": os.environ.get("OKI_TTS_ENGINE", "qwen3"), "engine_used": tts.last_engine, "name": tts.name, "load_s": round(t_load, 1), "warmup_s": round(t_warm, 2)}
y, first, total = stream_run(PHRASE)
res["engine_used"] = tts.last_engine
res["phrase"] = dict(text=PHRASE, audio_s=round(len(y) / tts.sr, 2), first_audio_s=round(first, 2), synth_total_s=round(total, 2), rtf=round(total / (len(y) / tts.sr), 2))
sf.write("/tmp/_oki_default.wav", y, tts.sr)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", "/tmp/_oki_default.wav", "-ac", "1", "-b:a", "128k", out_mp3], check=True)
y2, first2, total2 = stream_run(LONG)
res["long"] = dict(text=LONG, audio_s=round(len(y2) / tts.sr, 2), first_audio_s=round(first2, 2), synth_total_s=round(total2, 2), rtf=round(total2 / (len(y2) / tts.sr), 2))
sf.write("/tmp/_oki_long.wav", y2, tts.sr)

import onnx_asr, jiwer
asr = onnx_asr.load_model("gigaam-v3-e2e-rnnt")
def n2(t): return re.sub(r"\b(okey|оки|окей|окки|oki|оке)\b", "оки", norm(t))
for key, wav, text in (("phrase", "/tmp/_oki_default.wav", PHRASE), ("long", "/tmp/_oki_long.wav", LONG)):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", wav, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True).stdout
    hyp = asr.recognize(np.frombuffer(raw, dtype=np.float32).copy(), sample_rate=16000)
    res[key]["wer"] = round(jiwer.wer(n2(text), n2(hyp)), 3); res[key]["asr"] = hyp
print(json.dumps(res, ensure_ascii=False, indent=1))
