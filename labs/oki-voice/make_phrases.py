"""Синтезирует тестовые фразы Silero (16 кГц моно wav) в logs/../phrases/."""
import os, sys, numpy as np, soundfile as sf
from common import PHRASES, SileroTTS, resample, HERE
out = os.path.join(HERE, "phrases"); os.makedirs(out, exist_ok=True)
speakers = ["ru_igor", "ru_ekaterina"]
for sp in speakers:
    t = SileroTTS(speaker=sp)
    for i, p in enumerate(PHRASES):
        y = resample(t.synth(p), 24000, 16000)
        # 0,3 с тишины до и 0 после (тишину после добавляет стенд в реальном времени)
        y = np.concatenate([np.zeros(4800, np.float32), y])
        sf.write(os.path.join(out, f"{sp}_{i}.wav"), y, 16000, subtype="PCM_16")
print("ok", len(speakers) * len(PHRASES))
