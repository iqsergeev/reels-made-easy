"""Сравнение моделей и спикеров Silero по объективным признакам: список спикеров, WER по GigaAM, язык и вероятности по Whisper."""
import os, sys, re, json, time
import numpy as np, soundfile as sf, torch, jiwer
sys.path.insert(0, "/workspace/oki-voice-lab-wt/labs/oki-voice")
from common import resample, russify, expand_numbers
from silero_stress import load_accentor
torch.set_num_threads(4)
M = "/workspace/oki-voice-lab/models/"
OUT = "/workspace/oki-voice-compare/eval/"; os.makedirs(OUT, exist_ok=True)
acc = load_accentor()
def load(f):
    imp = torch.package.PackageImporter(M + f); m = imp.load_pickle("tts_models", "model"); m.to(torch.device("cpu")); return m
models = {}
for f in ["v5_cis_base_nostress.pt", "v5_cis_base.pt", "v5_ru.pt", "v4_ru.pt"]:
    models[f] = load(f); print(f, "speakers:", list(models[f].speakers))
SENT = ["Привет, я голосовой ассистент, помогу придумать идею для ролика.", "Сегодня хорошая погода, давай запишем короткое видео про утро.", "Не забывай сохранять черновик и проверять заголовок перед публикацией.", "Хочешь, я предложу ещё пять вариантов хука для твоего рилса?"]
FULL = "Привет. Я OKI, голосовой ассистент xReels. Хук такой: «Я просыпаюсь в 5 утра и за 10 минут меняю весь день. Хочешь знать как?»"
CANDS = [("v5_cis_base_nostress.pt", "ru_igor"), ("v5_cis_base_nostress.pt", "ru_eduard"), ("v5_cis_base_nostress.pt", "ru_marat"), ("v5_cis_base_nostress.pt", "ru_alexandr"), ("v5_cis_base_nostress.pt", "ru_bogdan"), ("v5_cis_base_nostress.pt", "ru_dmitriy"), ("v5_cis_base_nostress.pt", "ru_roman"), ("v5_cis_base_nostress.pt", "ukr_igor"),
         ("v5_cis_base.pt", "ru_igor"), ("v5_ru.pt", "eugene"), ("v5_ru.pt", "aidar"), ("v4_ru.pt", "eugene"), ("v4_ru.pt", "aidar")]
def synth(f, spk, text):
    m = models[f]
    kw = dict(text=text, speaker=spk, sample_rate=24000)
    if f in ("v5_ru.pt", "v4_ru.pt"):
        y = m.apply_tts(put_accent=True, put_yo=True, **kw)
    elif f == "v5_cis_base.pt":
        y = m.apply_tts(**kw)           # модель со своим расстановщиком ударений
    else:
        y = m.apply_tts(text=acc(text), speaker=spk, sample_rate=24000)
    return y.clamp(-1, 1).numpy().astype(np.float32)
import onnx_asr
asr = onnx_asr.load_model("gigaam-v3-e2e-rnnt")
from faster_whisper import WhisperModel
wh = WhisperModel("small", device="cpu", compute_type="int8", cpu_threads=4)
def norm(t):
    t = t.lower().replace("ё", "е"); t = re.sub(r"[^\w\s]", " ", t); return re.sub(r"\s+", " ", t).strip()
def langs(y16):
    seg = y16.astype(np.float32)
    lang, p, allp = wh.detect_language(seg, language_detection_segments=1)
    d = dict(allp); return lang, round(p, 3), {k: round(d.get(k, 0), 3) for k in ("ru", "uk", "hy", "be", "kk", "az", "tr")}
res = {}
for f, spk in CANDS:
    tag = f"{f[:-3]}__{spk}"
    try:
        ys = [synth(f, spk, s) for s in SENT]
    except Exception as e:
        print(tag, "FAIL", type(e).__name__, str(e)[:100]); continue
    refs, hyps, lg = [], [], []
    for s, y in zip(SENT, ys):
        y16 = resample(y, 24000, 16000); hyps.append(asr.recognize(y16, sample_rate=16000)); refs.append(s)
        lg.append(langs(y16))
    wer = jiwer.wer([norm(x) for x in refs], [norm(x) for x in hyps])
    ru = np.mean([l[2]["ru"] for l in lg]); hy = np.mean([l[2]["hy"] for l in lg]); uk = np.mean([l[2]["uk"] for l in lg])
    top = max(set(l[0] for l in lg), key=[l[0] for l in lg].count)
    res[tag] = dict(model=f, speaker=spk, wer=round(wer, 3), whisper_top=top, p_ru=round(float(ru), 3), p_uk=round(float(uk), 3), p_hy=round(float(hy), 3), sample_hyp=hyps[0])
    sf.write(OUT + tag + ".wav", np.concatenate(ys), 24000)
    print(tag, json.dumps({k: v for k, v in res[tag].items() if k not in ("model", "speaker")}, ensure_ascii=False), flush=True)
json.dump(res, open("/workspace/oki-voice-compare/eval_models.json", "w"), ensure_ascii=False, indent=1)
