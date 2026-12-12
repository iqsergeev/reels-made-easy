"""Новые файлы v2 + варианты на чисто русской модели Silero (v5_ru). Через ту же цепочку TTSStream, что в server.py."""
import os, sys, subprocess, json
import numpy as np, soundfile as sf
sys.path.insert(0, "/workspace/oki-voice-lab-wt/labs/oki-voice")
from common import SileroTTS, split_sentences
import llm
from tts_stream import TTSStream
OUT = "/workspace/oki-voice-compare/"
TEXT = llm.clean("Привет. Я OKI, голосовой ассистент xReels. Хук такой: «Я просыпаюсь в 5 утра и за 10 минут меняю весь день. Хочешь знать как?»")
def render(name, **kw):
    t = SileroTTS(**kw); print(name, t.name, t.style, "speakers ok")
    y = np.concatenate([f for f in TTSStream(t, TEXT).frames()])
    sf.write(OUT + name + ".wav", y, t.sr, subtype="PCM_16")
    subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", OUT + name + ".wav", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "64k", OUT + name + ".mp3"], check=True)
render("proto_v2", model="v5_ru.pt", speaker="aidar", style="legacy")
render("igor_ref_v2", model="v5_cis_base_nostress.pt", speaker="ru_igor", style="igor")
render("proto_aligned_v2", model="v5_cis_base_nostress.pt", speaker="ru_igor", style="igor")
for sp in ("aidar", "eugene"):
    render("alt_" + sp, model="v5_ru.pt", speaker=sp, style="igor")
render("alt_v4_eugene", model="v4_ru.pt", speaker="eugene", style="igor")
