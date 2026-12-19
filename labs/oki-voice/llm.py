"""Grok (xAI) для голосового OKI: системный промпт, потоковый запрос, нарезка потока на предложения.
Ключ читается только из переменной окружения OKI_XAI_API_KEY, нигде не печатается и не пишется на диск.
Промпт адаптирован из src/lib/cabinet-help.server.ts (voiceGuideRu) под голос.
"""
import json, os, re
import httpx

ENDPOINT = os.environ.get("OKI_LLM_URL", "https://api.x.ai/v1/chat/completions")
MODEL = os.environ.get("OKI_LLM_MODEL", "grok-4.20-0309-non-reasoning")   # как OKI_XAI_DEFAULT_MODEL в проде
MAX_TOKENS = int(os.environ.get("OKI_LLM_MAX_TOKENS", "150"))
HISTORY_MAX = 12

SYSTEM_PROMPT = " ".join([
    "Ты OKI - контент-ассистент xReels, сервиса для коротких роликов (Reels).",
    "Ты умеешь работать с инструментами xReels: карусели, видео, сценарии, хуки. Но сейчас ты в голосовом прототипе и только разговариваешь:",
    "ничего не создаёшь и не запускаешь, и никогда не делай вид, что что-то создал. Если просят создать, честно скажи, что пока только говоришь, и предложи идею словами.",
    "Отвечай как вслух: 1-3 коротких предложения, на «ты», без markdown, списков, звёздочек и эмодзи, только короткий дефис «-», не длинное тире.",
    "Если человек просит остановиться, замолчать или говорит «стоп» - ответь одним коротким предложением, что слушаешь, и ничего больше не придумывай и не предлагай.",
    "Первое предложение - сразу ответ по делу, короткое (до 12 слов) и законченное: его озвучат первым. Не называй сторонние сервисы и модели.",
])

class LLMError(Exception):
    pass

def key() -> str:
    k = os.environ.get("OKI_XAI_API_KEY", "").strip()
    if not k:
        raise LLMError("нет OKI_XAI_API_KEY")
    return k

def have_key() -> bool:
    return bool(os.environ.get("OKI_XAI_API_KEY", "").strip())

async def stream_tokens(client: httpx.AsyncClient, history: list):
    """Асинхронный генератор токенов. Отмена задачи закрывает HTTP-поток (выход из async with)."""
    body = {"model": MODEL, "stream": True, "max_tokens": MAX_TOKENS, "temperature": 0.7,
            "messages": [{"role": "system", "content": SYSTEM_PROMPT}] + history}
    async with client.stream("POST", ENDPOINT, json=body, headers={"Authorization": "Bearer " + key(), "Accept": "text/event-stream"}) as r:
        if r.status_code != 200:
            await r.aread()
            raise LLMError(f"xAI HTTP {r.status_code}")
        async for line in r.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                return
            try:
                delta = json.loads(data)["choices"][0]["delta"].get("content") or ""
            except (KeyError, IndexError, ValueError):
                continue
            if delta:
                yield delta

_END = re.compile(r"[.!?…]+(?=\s|$)")

def clean(s: str) -> str:
    s = re.sub(r"[*_#`>]+", "", s).replace("—", "-").replace("–", "-")
    s = re.sub(r"\s+", " ", s).strip()
    return re.sub(r"^[-•]\s+", "", s)     # маркер списка в начале предложения не озвучиваем

class SentenceCutter:
    """Копит токены, отдаёт законченные предложения; длинный хвост без точки режет по запятой после ~140 знаков."""
    def __init__(self):
        self.buf = ""
    def feed(self, tok: str):
        self.buf += tok
        out = []
        while True:
            m = _END.search(self.buf)
            if m and m.end() < len(self.buf):          # после точки уже что-то пришло - предложение точно закончено
                out.append(self.buf[:m.end()]); self.buf = self.buf[m.end():]
                continue
            if len(self.buf) > 140:
                i = self.buf.rfind(",", 0, 140)
                if i > 30:
                    out.append(self.buf[:i + 1]); self.buf = self.buf[i + 1:]
                    continue
            break
        return [c for c in (clean(x) for x in out) if c]
    def flush(self):
        r = clean(self.buf); self.buf = ""
        return [r] if r else []
