"""Сверка с утверждённым образцом igor (/workspace/oki-voice/samples, сделан 11.12 на v5_cis_base_nostress) и с живыми записями."""
import sys, subprocess, json
import numpy as np, soundfile as sf, parselmouth, torch
sys.path.insert(0, "/workspace/oki-voice-lab-wt/labs/oki-voice")
from common import SileroTTS, split_sentences, resample, tighten
from tts_stream import TTSStream
S = "/workspace/oki-voice/samples/"
def dec(p):
    out = subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", p, "-f", "f32le", "-ac", "1", "-ar", "24000", "pipe:1"], capture_output=True).stdout
    return np.frombuffer(out, np.float32)
def f0(y):
    p = parselmouth.Sound(y.astype(np.float64), 24000).to_pitch(time_step=0.01, pitch_floor=60, pitch_ceiling=400).selected_array["frequency"]; p = p[p > 0]
    return round(float(np.median(p)), 1), round(float(p.std()), 1)
from faster_whisper import WhisperModel
wh = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
def lang(y):
    l, p, allp = wh.detect_language(resample(y, 24000, 16000), language_detection_segments=1); d = dict(allp); return l, round(p, 3), {k: round(d.get(k, 0), 3) for k in ("ru", "uk", "hy")}
TEXT = "Привет! Я Оки, твой помощник в xReels. Расскажи, какой ролик хочешь снять, и мы сделаем его вместе!"
t = SileroTTS(style="igor"); mine = np.concatenate([f for f in TTSStream(t, TEXT).frames()])

def mfcc(y):
    m = parselmouth.Sound(y.astype(np.float64), 24000).to_mfcc(number_of_coefficients=13).to_array()[1:]
    return m.mean(axis=1)
def dist(a, b): return round(float(np.linalg.norm(mfcc(a) - mfcc(b))), 1)
files = {"утверждённый образец 1-igor.mp3": dec(S + "1-igor.mp3"), "cand2/w_ru_igor_rate110p_pitchhigh_tight.mp3": dec(S + "cand2/w_ru_igor_rate110p_pitchhigh_tight.mp3"),
         "live-default.mp3 (живая запись прода)": dec(S + "live-default.mp3"), "0-current.mp3 (прежний голос)": dec(S + "0-current.mp3"),
         "ru_igor без SSML (cand2/w_ru_igor.mp3)": dec(S + "cand2/w_ru_igor.mp3"), "МОЁ воспроизведение igor, тот же текст": mine}
ref = files["утверждённый образец 1-igor.mp3"]
for k, y in files.items():
    print(k, "| длит", round(len(y) / 24000, 2), "| F0 мед/std", f0(y), "| MFCC-расстояние до образца", dist(y, ref), "| язык", lang(y), flush=True)
sf.write("/workspace/oki-voice-compare/mine_sample_text.wav", mine, 24000)
