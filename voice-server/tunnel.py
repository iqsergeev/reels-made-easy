#!/usr/bin/env python3
"""Туннель oki-voice: cloudflared quick tunnel + самообновление адреса на сайте (токеном сервера голоса, без service_role)."""
import json, os, re, subprocess, sys, threading, time, urllib.request, urllib.error

SITE = os.environ.get("OKI_SITE", "https://xreels.one") + "/api/public/oki-voice-url"
TOKEN = open("/etc/oki-voice/token").read().strip()
URL_RE = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")
state = {"url": None, "announced": 0.0}

def log(*a):
    print(time.strftime("%H:%M:%S"), *a, flush=True)

def get(url, timeout=10):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "oki-voice-tunnel"}), timeout=timeout) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0

def announce(url):
    req = urllib.request.Request(SITE, data=json.dumps({"url": url}).encode(), method="POST",
        headers={"Authorization": "Bearer " + TOKEN, "Content-Type": "application/json", "User-Agent": "oki-voice-tunnel"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return 0

def main():
    p = subprocess.Popen(["cloudflared", "tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:8090"],
                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    def reader():
        for line in p.stdout:
            m = URL_RE.search(line)
            if m and not state["url"]:
                state["url"] = m.group(0)
                log("tunnel url", state["url"])
                os.makedirs("/run/oki-voice", exist_ok=True)
                open("/run/oki-voice/url", "w").write(state["url"] + "\n")
            if " ERR " in line or "error" in line.lower():
                log("cloudflared:", line.strip()[:200])
    threading.Thread(target=reader, daemon=True).start()
    fails = 0
    while p.poll() is None:
        time.sleep(10)
        url = state["url"]
        if not url:
            continue
        ok = get(url + "/health") == 200
        fails = 0 if ok else fails + 1
        if fails >= 12:
            log("public health failing, restarting tunnel")
            p.terminate(); break
        if ok and (state["announced"] == 0 or time.time() - state["announced"] > 600):
            code = announce(url)
            log("announce ->", code)
            if code == 200:
                state["announced"] = time.time()
    p.wait(timeout=20)
    sys.exit(1)

main()
