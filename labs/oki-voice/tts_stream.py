"""Потоковый TTS с отменой: синтез по предложениям в отдельном потоке, выдача кадрами по 20 мс.
cancel() выставляет флаг и чистит очередь: выдача звука прекращается на следующем кадре,
а недоговорённое предложение досинтезируется в фоне и выбрасывается (модель не умеет прерываться внутри вызова).
"""
import queue, threading, time
import numpy as np
from common import split_sentences

FRAME_MS = 20

class TTSStream:
    def __init__(self, tts, text, out_sr=None):
        self.tts, self.sr = tts, tts.sr
        self.sentences = split_sentences(text)
        self.q: "queue.Queue" = queue.Queue()
        self.cancelled = threading.Event()
        self.t_start = time.perf_counter()
        self.t_first_audio = None
        self.synth_busy_until = None
        self.worker = threading.Thread(target=self._run, daemon=True); self.worker.start()
    def _run(self):
        for s in self.sentences:
            if self.cancelled.is_set():
                break
            y = self.tts.synth(s)
            if self.cancelled.is_set():
                break
            if self.t_first_audio is None:
                self.t_first_audio = time.perf_counter()
            n = int(self.sr * FRAME_MS / 1000)
            for i in range(0, len(y), n):
                self.q.put(y[i:i + n])
        self.synth_busy_until = time.perf_counter()
        self.q.put(None)
    def frames(self):
        """Генератор кадров float32; останавливается сразу после cancel()."""
        while not self.cancelled.is_set():
            try:
                f = self.q.get(timeout=0.005)
            except queue.Empty:
                continue
            if f is None or self.cancelled.is_set():
                return
            yield f
    def cancel(self):
        self.cancelled.set()
        try:
            while True:
                self.q.get_nowait()
        except queue.Empty:
            pass
