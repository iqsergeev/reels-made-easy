"""Сравнение TTS: время до первого звука, RTF и время от сигнала отмены до тишины."""
import json, os, random, sys, threading, time
import numpy as np
from common import make_tts, pct, HERE, split_sentences
from tts_stream import TTSStream, FRAME_MS

TEXT = ("Привет, я Оки, твой контент-ассистент. Сейчас расскажу, как сделать карусель за пять минут. "
        "Сначала выбираем тему и пишем сильный хук на первый слайд. Потом раскладываем мысль на пять коротких шагов. "
        "В конце добавляем призыв сохранить пост и подписаться. Если хочешь, я сразу соберу черновик.")
engines = sys.argv[1:] or ["silero", "piper"]
res = {}
for name in engines:
    tts = make_tts(name); tts.synth("Прогрев.")
    first, rtf, cancel_ms, waste_ms = [], [], [], []
    for run in range(6):
        # 1) полный синтез: RTF и время до первого звука
        t0 = time.perf_counter(); total_audio = 0.0; tf = None
        for s in split_sentences(TEXT):
            y = tts.synth(s); total_audio += len(y) / tts.sr
            if tf is None: tf = time.perf_counter()
        first.append((tf - t0) * 1000); rtf.append((time.perf_counter() - t0) / total_audio)
        # 2) воспроизведение в реальном времени и отмена посреди фразы
        st = TTSStream(tts, TEXT); cut_at = random.uniform(0.6, 3.0); t_cancel = None; last_frame = None; played = 0.0
        def killer():
            nonlocal_t = None
        t_play0 = None
        for f in st.frames():
            now = time.perf_counter()
            if t_play0 is None: t_play0 = now
            last_frame = now; played += len(f) / tts.sr
            if t_cancel is None and played >= cut_at:
                threading.Timer(0.007, st.cancel).start(); t_cancel = time.perf_counter() + 0.007
            time.sleep(FRAME_MS / 1000)
        t_silence = time.perf_counter()
        st.worker.join(10)
        cancel_ms.append((t_silence - t_cancel) * 1000)
        waste_ms.append(max(0.0, (st.synth_busy_until - t_cancel) * 1000))
    res[name] = dict(engine=tts.name, sr=tts.sr, first_audio_ms_med=pct(first, 50), first_audio_ms_p90=pct(first, 90),
                     rtf_med=pct(rtf, 50), cancel_to_silence_ms_med=pct(cancel_ms, 50), cancel_to_silence_ms_p90=pct(cancel_ms, 90),
                     synth_tail_after_cancel_ms_med=pct(waste_ms, 50), runs=6)
    print(json.dumps({name: res[name]}, ensure_ascii=False), flush=True)
json.dump(res, open(os.path.join(HERE, "logs", "bench_tts.json"), "w"), ensure_ascii=False, indent=1)
