"""Объективное сравнение wav: длительность, темп, F0 (parselmouth), паузы, громкость, GigaAM."""
import sys, re, json, subprocess
import numpy as np, soundfile as sf, parselmouth
sys.path.insert(0, "/workspace/oki-voice-lab-wt/labs/oki-voice")
SRC = "Привет. Я OKI, голосовой ассистент xReels. Хук такой: «Я просыпаюсь в 5 утра и за 10 минут меняю весь день. Хочешь знать как?»"

def syllables(text, expand=True):
    t = text.lower()
    if expand:
        t = t.replace("oki", "оки").replace("xreels", "икс рилс")
        t = t.replace("5", "пять").replace("10", "десять")
    return len(re.findall(r"[аеёиоуыэюя]", t))

def pauses(y, sr, thr_db=-40, min_s=0.08):
    win = int(0.01 * sr); n = len(y) // win
    e = np.sqrt(np.mean(y[: n * win].reshape(n, win) ** 2, axis=1))
    db = 20 * np.log10(e + 1e-9); sil = db < db.max() + thr_db
    out = []; i = 0
    while i < n:
        if sil[i]:
            j = i
            while j < n and sil[j]: j += 1
            if i > 0 and j < n and (j - i) * 0.01 >= min_s: out.append((round(i * 0.01, 2), round((j - i) * 0.01, 2)))
            i = j
        else: i += 1
    lead = 0; 
    while lead < n and sil[lead]: lead += 1
    tail = 0
    while tail < n and sil[n - 1 - tail]: tail += 1
    return out, lead * 0.01, tail * 0.01

def lufs(path):
    p = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", p); pk = re.findall(r"Peak:\s+(-?[\d.]+) dBFS", p)
    return (float(m[-1]) if m else None, float(pk[-1]) if pk else None)

import onnx_asr
asr = onnx_asr.load_model("gigaam-v3-e2e-rnnt")
res = {}
for name in sys.argv[1:]:
    path = f"/workspace/oki-voice-compare/{name}.wav"
    y, sr = sf.read(path, dtype="float32")
    dur = len(y) / sr
    snd = parselmouth.Sound(y.astype(np.float64), sr)
    pitch = snd.to_pitch(time_step=0.01, pitch_floor=60, pitch_ceiling=400)
    f0 = pitch.selected_array["frequency"]; f0 = f0[f0 > 0]
    pz, lead, tail = pauses(y, sr)
    speech = dur - sum(p[1] for p in pz) - lead - tail
    rms = float(np.sqrt(np.mean(y ** 2)))
    li, pk = lufs(path)
    sf.write(f"/tmp/{name}_16k.wav", np.interp(np.linspace(0, len(y) - 1, int(len(y) * 16000 / sr)), np.arange(len(y)), y).astype(np.float32), 16000)
    hyp = asr.recognize(f"/tmp/{name}_16k.wav")
    res[name] = dict(dur=round(dur, 2), sr=sr, speech_s=round(speech, 2), syl=syllables(SRC),
        syl_per_s_total=round(syllables(SRC) / dur, 2), syl_per_s_speech=round(syllables(SRC) / speech, 2),
        f0_mean=round(float(f0.mean()), 1), f0_median=round(float(np.median(f0)), 1), f0_std=round(float(f0.std()), 1),
        f0_p10=round(float(np.percentile(f0, 10)), 1), f0_p90=round(float(np.percentile(f0, 90)), 1),
        pauses=pz, lead=round(lead, 2), tail=round(tail, 2), rms_dbfs=round(20 * np.log10(rms), 1), lufs=li, peak_dbfs=pk, gigaam=hyp)
    print(name, json.dumps(res[name], ensure_ascii=False))
json.dump(res, open("/workspace/oki-voice-compare/metrics.json", "w"), ensure_ascii=False, indent=1)
