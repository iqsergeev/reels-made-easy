import json, os, re, subprocess, sys, tempfile, time, urllib.request
BASE = "http://127.0.0.1:8090"; TOK = open("/run/oki-voice-token").read().strip()
H = {"Authorization": "Bearer " + TOK}
def post(path, data, ctype):
    r = urllib.request.Request(BASE + path, data=data, headers={**H, "Content-Type": ctype}); return urllib.request.urlopen(r, timeout=120).read()
PHR = [
 ("ru_marat", "Оки, расскажи, как собрать ролик за пару минут"),
 ("ru_ekaterina", "Привет, Оки! Давай придумаем хук для нового рилса"),
 ("ru_marat", "Подключи автопостинг и выложи видео в xReels завтра в десять утра"),
 ("ru_igor", "Какие идеи для рилсов лучше всего заходят в этой нише"),
 ("ru_albina", "Оки, покажи мне календарь публикаций на эту неделю"),
 ("ru_eduard", "Сделай заголовок покороче и добавь музыку поспокойнее"),
 ("ru_alexandr", "Да"),
 ("ru_ekaterina", "Нет, остановись, это не то, что я просил"),
]
def norm(t):
    t = t.lower().replace("ё", "е"); t = re.sub(r"[^а-яa-z0-9 ]+", " ", t); return t.split()
def wer(ref, hyp):
    r, h = norm(ref), norm(hyp); d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        p = d[:]; d[0] = i
        for j in range(1, len(h) + 1):
            d[j] = min(p[j] + 1, d[j - 1] + 1, p[j - 1] + (r[i - 1] != h[j - 1]))
    return d[len(h)], len(r)
def ff(args, data):
    return subprocess.run(["ffmpeg", "-nostdin", "-loglevel", "error", "-i", "pipe:0"] + args + ["pipe:1"], input=data, capture_output=True).stdout
# variants emulate a browser: opus/webm 48k mono 32 kbit
VAR = {
 "clean": "-af adelay=300|300,apad=pad_dur=0.5",
 "clip150": "-af adelay=300|300,atrim=start=0.45,asetpts=PTS-STARTPTS",
 "quiet": "-af adelay=300|300,apad=pad_dur=0.5,volume=-22dB",
 "noisy": "-af adelay=300|300,apad=pad_dur=0.5,volume=-10dB,aeval=val(0)+0.01*(random(0)-0.5):c=same",
 "cut_tail": "-af adelay=300|300,areverse,atrim=start=0.25,areverse",
}
audio = []
for spk, text in PHR:
    mp3 = post("/tts", json.dumps({"text": text, "speaker": spk}).encode(), "application/json")
    audio.append((text, mp3))
modes = sys.argv[1:] or ["none", "pad", "norm", "full"]
res = {}
for vname, vargs in VAR.items():
    webms = []
    for text, mp3 in audio:
        webms.append((text, ff(vargs.split() + ["-ar", "48000", "-ac", "1", "-c:a", "libopus", "-b:a", "32k", "-f", "webm"], mp3)))
    for m in modes:
        errs = tot = 0; outs = []
        for text, wb in webms:
            hyp = json.loads(post("/stt?pre=" + m, wb, "audio/webm") or b"{}").get("text", "") if True else ""
            e, n = wer(text, hyp); errs += e; tot += n; outs.append(hyp)
        res[(vname, m)] = (errs, tot)
        print(f"{vname:9s} pre={m:5s} WER {errs}/{tot} = {100*errs/tot:.1f}%", flush=True)
        if os.environ.get("SHOW") and m == modes[-1]:
            for (t, _), o in zip(webms, outs): print("   ref:", t, "\n   hyp:", o)
print("TOTAL by mode:")
for m in modes:
    e = sum(res[(v, m)][0] for v in VAR); n = sum(res[(v, m)][1] for v in VAR); print(f"  pre={m:5s} {e}/{n} = {100*e/n:.1f}%")
