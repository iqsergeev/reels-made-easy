import sys, json, numpy as np, soundfile as sf
sys.path.insert(0, "/workspace/oki-voice-lab-wt/labs/oki-voice")
from common import resample
from faster_whisper import WhisperModel
wh = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
for n in sys.argv[1:]:
    y, sr = sf.read(f"/workspace/oki-voice-compare/{n}.wav", dtype="float32")
    l, p, allp = wh.detect_language(resample(y, sr, 16000), language_detection_segments=1); d = dict(allp)
    print(n, "язык:", l, round(p, 3), {k: round(d.get(k, 0), 3) for k in ("ru", "uk", "hy", "be", "kk")})
