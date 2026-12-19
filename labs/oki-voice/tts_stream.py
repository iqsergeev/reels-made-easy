"""Потоковый TTS с отменой: предложения можно добавлять по ходу (add), синтез идёт в отдельном потоке, кадры по 20 мс.
cancel() выставляет флаг и чистит очередь: выдача звука прекращается на следующем кадре,
а недоговорённое предложение досинтезируется в фоне и выбрасывается (модель не умеет прерываться внутри вызова).
Кадры в очереди: (индекс_предложения, массив); None - конец потока.
"""
import queue, threading, time
import numpy as np
from common import split_sentences

FRAME_MS = 20

class TTSStream:
    def __init__(self, tts, text=None):
        self.tts, self.sr = tts, tts.sr
        self.inq: "queue.Queue" = queue.Queue()
        self.q: "queue.Queue" = queue.Queue()
        self.cancelled = threading.Event()
        self.t_start = time.perf_counter()
        self.t_first_audio = None
        self.synth_busy_until = None
        self.count = 0
        self.durs = {}
        if text is not None:
            for s in split_sentences(text):
                self.add(s)
            self.close()
        self.worker = threading.Thread(target=self._run, daemon=True); self.worker.start()
    def add(self, sentence: str):
        i = self.count; self.count += 1
        self.inq.put((i, sentence)); return i
    def close(self):
        self.inq.put(None)
    def _run(self):
        n = int(self.sr * FRAME_MS / 1000)
        while not self.cancelled.is_set():
            try:
                item = self.inq.get(timeout=0.05)
            except queue.Empty:
                continue
            if item is None:
                break
            i, s = item
            y = self.tts.synth(s)
            if self.cancelled.is_set():
                break
            if self.t_first_audio is None:
                self.t_first_audio = time.perf_counter()
            self.durs[i] = len(y) / self.sr
            gap = getattr(self.tts, "gap_s", 0.0)
            if gap and i > 0:                                   # пауза между кусками как в проде (0,24 с)
                y = np.concatenate([np.zeros(int(self.sr * gap), np.float32), y])
            for k in range(0, len(y), n):
                self.q.put((i, y[k:k + n]))
        self.synth_busy_until = time.perf_counter()
        self.q.put(None)
    def frames(self):
        """Генератор (индекс, кадр); останавливается сразу после cancel()."""
        while not self.cancelled.is_set():
            try:
                f = self.q.get(timeout=0.005)
            except queue.Empty:
                continue
            if f is None or self.cancelled.is_set():
                return
            yield f[1]
    def cancel(self):
        self.cancelled.set()
        for qq in (self.q, self.inq):
            try:
                while True:
                    qq.get_nowait()
            except queue.Empty:
                pass
