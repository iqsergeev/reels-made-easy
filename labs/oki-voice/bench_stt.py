"""Сравнение STT на одинаковых русских фразах.
Для пакетных движков (GigaAM, faster-whisper, whisper.cpp) задержка от конца речи до финала = время декода всей реплики.
Для Vosk аудио подаётся чанками по 30 мс, как с микрофона: финал = время FinalResult после последнего чанка,
первый промежуточный результат = аудиовремя от начала речи до первого непустого partial + время обработки.
"""
import glob, json, os, sys, time
import numpy as np, soundfile as sf, jiwer
from common import make_stt, norm, pct, PHRASES, HERE

engines = sys.argv[1:] or ["gigaam", "vosk", "fw-tiny", "fw-base", "fw-small", "wcpp-base", "wcpp-small"]
files = sorted(glob.glob(os.path.join(HERE, "phrases", "*.wav")))
res = {}
for name in engines:
    eng = make_stt(name)
    lat, rtf, first, refs, hyps, maxchunk = [], [], [], [], [], []
    w, _ = sf.read(files[0], dtype="float32"); eng.transcribe(w)  # прогрев
    for f in files:
        y, sr = sf.read(f, dtype="float32")
        ref = PHRASES[int(f.rsplit("_", 1)[1].split(".")[0])]
        speech = y[4800:]; dur = len(speech) / sr
        if getattr(eng, "streaming", False):
            eng.reset(); pcm = (y * 32767).astype(np.int16).tobytes(); step = 960  # 30 мс * 2 байта
            fp = None; t_proc = 0.0
            for i in range(0, len(pcm), step):
                t0 = time.perf_counter(); part = eng.feed(pcm[i:i + step]); dt = time.perf_counter() - t0
                maxchunk.append(dt * 1000); t_proc += dt
                audio_t = (i + step) / 2 / sr - 0.3
                if fp is None and part.strip():
                    fp = audio_t * 1000 + dt * 1000
            t0 = time.perf_counter(); hyp = eng.final(); l = (time.perf_counter() - t0) * 1000
            first.append(fp if fp is not None else float("nan")); rtf.append(t_proc / dur)
        else:
            t0 = time.perf_counter(); hyp = eng.transcribe(y); l = (time.perf_counter() - t0) * 1000
            rtf.append(l / 1000 / dur)
        lat.append(l); refs.append(norm(ref)); hyps.append(norm(hyp))
    wer = jiwer.wer(refs, hyps)
    res[name] = dict(engine=eng.name, final_ms_med=pct(lat, 50), final_ms_p90=pct(lat, 90), rtf_med=pct(rtf, 50),
                     first_partial_ms_med=pct(first, 50) if first else None, max_chunk_ms=max(maxchunk) if maxchunk else None,
                     wer=wer, samples=[[r, h] for r, h in zip(refs, hyps)][:4], n=len(files))
    print(json.dumps({name: {k: v for k, v in res[name].items() if k != "samples"}}, ensure_ascii=False), flush=True)
    del eng
out = os.path.join(HERE, "logs", "bench_stt.json")
old = json.load(open(out)) if os.path.exists(out) else {}
old.update(res); json.dump(old, open(out, "w"), ensure_ascii=False, indent=1)
