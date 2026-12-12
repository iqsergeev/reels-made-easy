"""Проверки движков синтеза с подставными провайдерами: без сети, без моделей, без платных вызовов.
Запуск: python -m unittest discover -s tests -v   (из labs/oki-voice)"""
import io, json, logging, os, sys, unittest, urllib.error, base64
from unittest import mock
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import tts_engines as te
from common import split_first
from tts_stream import TTSStream

SECRET = "AQVN-test-secret-do-not-leak"

class FakeEngine:
    sr = 24000; gap_s = 0.0; first_chunk_chars = 0
    def __init__(self, key, fail=False, sr=24000):
        self.key, self.fail, self.sr, self.name, self.calls = key, fail, sr, "fake-" + key, []
    def synth(self, text):
        self.calls.append(text)
        if self.fail:
            raise RuntimeError("boom")
        return np.full(int(self.sr * 0.1), 0.1, np.float32)

def factories(**kw):
    def mk(k):
        def f():
            if kw.get(k) == "unavailable":
                raise te.TTSUnavailable("нет")
            return FakeEngine(k, fail=(kw.get(k) == "fail"))
        return f
    return {k: mk(k) for k in te.ENGINES}

class Resp:
    def __init__(self, lines): self.lines = lines
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def __iter__(self): return iter(self.lines)

def yandex_lines(n=2400):
    pcm = (np.zeros(n, "<i2") + 1000).tobytes()
    return [(json.dumps({"result": {"audioChunk": {"data": base64.b64encode(pcm).decode()}}}) + "\n").encode()]

class EngineSelection(unittest.TestCase):
    def test_default_is_qwen3(self):
        with mock.patch.dict(os.environ, {}, clear=False):
            os.environ.pop("OKI_TTS_ENGINE", None)
            ch = te.make_engine(factories=factories())
        self.assertEqual(ch.order[0], "qwen3"); self.assertEqual(ch.active().key, "qwen3")
    def test_env_switch(self):
        for name in te.ENGINES:
            with mock.patch.dict(os.environ, {"OKI_TTS_ENGINE": name}):
                ch = te.make_engine(factories=factories())
            self.assertEqual(ch.order[0], name); self.assertEqual(ch.order.count(name), 1)
    def test_unknown_engine(self):
        with self.assertRaises(ValueError):
            te.make_engine("nope", factories=factories())
    def test_chain_order(self):
        self.assertEqual(te.chain_for("qwen3"), ["qwen3", "yandex", "silero"])
        self.assertEqual(te.chain_for("yandex"), ["yandex", "silero"])
        self.assertEqual(te.chain_for("xai"), ["xai", "yandex", "silero"])

class Fallback(unittest.TestCase):
    def test_qwen3_unavailable_falls_back_to_yandex(self):
        ch = te.make_engine("qwen3", factories=factories(qwen3="unavailable"))
        y = ch.synth("Привет"); self.assertGreater(len(y), 0)
        self.assertEqual(ch.last_engine, "yandex"); self.assertIn("запасной", ch.name)
    def test_runtime_failure_uses_next_and_cooldown(self):
        t = [0.0]
        f = factories(qwen3="fail")
        ch = te.EngineChain(te.chain_for("qwen3"), f, clock=lambda: t[0])
        ch.synth("раз"); self.assertEqual(ch.last_engine, "yandex")
        q = ch.engines["qwen3"]; n = len(q.calls)
        ch.synth("два"); self.assertEqual(len(q.calls), n)          # пауза 30 с: основной не дёргаем
        t[0] = 31.0; ch.synth("три"); self.assertEqual(len(q.calls), n + 1)
    def test_all_down(self):
        f = factories(qwen3="unavailable", yandex="unavailable", silero="unavailable")
        with self.assertRaises(te.TTSUnavailable):
            te.make_engine("qwen3", factories=f)
    def test_resample_other_rate(self):
        f = factories(); f["qwen3"] = lambda: FakeEngine("qwen3", sr=16000)
        ch = te.make_engine("qwen3", factories=f)
        self.assertEqual(len(ch.synth("x")), 2400)
    def test_log_names_engine(self):
        ch = te.make_engine("qwen3", factories=factories())
        with self.assertLogs("oki.tts", level="INFO") as cm:
            ch.synth("Привет, я OKI")
        self.assertTrue(any("engine=qwen3 synth" in m for m in cm.output), cm.output)

class Yandex(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, {"YANDEX_SPEECHKIT_API_KEY": SECRET}); self.env.start()
    def tearDown(self): self.env.stop()
    def test_no_key(self):
        with mock.patch.dict(os.environ, {"YANDEX_SPEECHKIT_API_KEY": ""}):
            with self.assertRaises(te.TTSUnavailable):
                te.YandexTTS()
    def test_request_shape_and_pcm(self):
        seen = {}
        def opener(req, timeout=0):
            seen["req"] = req; return Resp(yandex_lines())
        e = te.YandexTTS(opener=opener)
        y = e.synth("Привет")
        self.assertEqual(len(y), 2400); self.assertAlmostEqual(float(y[0]), 1000 / 32768, places=5)
        body = json.loads(seen["req"].data)
        self.assertEqual(body["hints"], [{"voice": "masha"}, {"role": "friendly"}])
        self.assertNotIn("model", body)
        self.assertEqual(body["outputAudioSpec"]["rawAudio"]["sampleRateHertz"], 24000)
        self.assertTrue(seen["req"].get_header("Authorization").startswith("Api-Key "))
    def test_livetts_model_and_voice_settings(self):
        seen = {}
        def opener(req, timeout=0):
            seen["b"] = json.loads(req.data); return Resp(yandex_lines())
        with mock.patch.dict(os.environ, {"OKI_YANDEX_MODEL": "livetts", "OKI_YANDEX_VOICE": "vasily", "OKI_YANDEX_ROLE": "support"}):
            te.YandexTTS(opener=opener).synth("Привет")
        self.assertEqual(seen["b"]["model"], "livetts"); self.assertEqual(seen["b"]["hints"], [{"voice": "vasily"}, {"role": "support"}])
    def test_retry_403_then_ok(self):
        calls = []
        def opener(req, timeout=0):
            calls.append(1)
            if len(calls) < 3:
                raise urllib.error.HTTPError("u", 403, "forbidden", {}, io.BytesIO(b"{}"))
            return Resp(yandex_lines())
        slept = []
        y = te.YandexTTS(opener=opener, sleep=slept.append).synth("Привет")
        self.assertEqual(len(calls), 3); self.assertEqual(len(slept), 2); self.assertGreater(len(y), 0)
    def test_403_forever_raises_without_key_in_message(self):
        def opener(req, timeout=0):
            raise urllib.error.HTTPError("u", 403, "forbidden", {}, io.BytesIO(b"{}"))
        with self.assertRaises(RuntimeError) as cm:
            te.YandexTTS(opener=opener, sleep=lambda s: None).synth("Привет")
        self.assertNotIn(SECRET, str(cm.exception))
    def test_no_retry_on_400(self):
        calls = []
        def opener(req, timeout=0):
            calls.append(1); raise urllib.error.HTTPError("u", 400, "bad", {}, io.BytesIO(b"{}"))
        with self.assertRaises(RuntimeError):
            te.YandexTTS(opener=opener, sleep=lambda s: None).synth("Привет")
        self.assertEqual(len(calls), 1)
    def test_key_never_logged(self):
        def opener(req, timeout=0):
            raise urllib.error.HTTPError("u", 403, "forbidden", {}, io.BytesIO(b"{}"))
        with self.assertLogs("oki.tts", level="DEBUG") as cm:
            te.log.warning("start")
            try: te.YandexTTS(opener=opener, sleep=lambda s: None).synth("Привет")
            except RuntimeError: pass
        self.assertNotIn(SECRET, "\n".join(cm.output))

class Xai(unittest.TestCase):
    def test_no_key(self):
        with mock.patch.dict(os.environ, {"OKI_XAI_API_KEY": ""}):
            with self.assertRaises(te.TTSUnavailable):
                te.XaiTTS()
    def test_pcm(self):
        seen = {}
        class R(Resp):
            def read(self): return (np.zeros(1200, "<i2") + 500).tobytes()
        def opener(req, timeout=0):
            seen["b"] = json.loads(req.data); return R([])
        with mock.patch.dict(os.environ, {"OKI_XAI_API_KEY": SECRET}):
            y = te.XaiTTS(opener=opener).synth("Привет")
        self.assertEqual(len(y), 1200); self.assertEqual(seen["b"]["output_format"], {"codec": "pcm", "sample_rate": 24000}); self.assertEqual(seen["b"]["language"], "ru")

class Qwen3Unavailable(unittest.TestCase):
    def test_missing_ref_wav(self):
        with mock.patch.dict(os.environ, {"OKI_QWEN_REF_WAV": "/nonexistent/ref.wav"}):
            with self.assertRaises(te.TTSUnavailable):
                te.Qwen3TTS()
    def test_missing_package(self):
        with mock.patch.dict(sys.modules, {"qwen_tts": None}):
            with self.assertRaises(te.TTSUnavailable):
                te.Qwen3TTS()
    def test_ref_files_in_repo(self):
        here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        self.assertTrue(os.path.getsize(os.path.join(here, "refs", "oki_ref_10s.wav")) > 100000)
        self.assertGreater(len(open(os.path.join(here, "refs", "oki_ref_text.txt"), encoding="utf-8").read()), 50)

class FirstChunk(unittest.TestCase):
    def test_split_first(self):
        t = "Привет, я Оки, твой напарник по рилсам, помогу придумать идею и собрать карусель"
        a = split_first(t, 40); self.assertEqual(len(a), 2); self.assertEqual(" ".join(a).replace(",", ""), t.replace(",", ""))
        self.assertTrue(len(a[0]) <= 40)
        self.assertEqual(split_first("Привет", 40), ["Привет"]); self.assertEqual(split_first(t, 0), [t])
    def test_stream_emits_first_part_before_second_done(self):
        import threading
        gate = threading.Event()
        class Slow(FakeEngine):
            first_chunk_chars = 20
            def synth(self, text):
                if len(self.calls) >= 1:
                    gate.wait(5)
                return super().synth(text)
        eng = Slow("qwen3")
        st = TTSStream(eng); st.add("Привет, я Оки, твой напарник по рилсам и каруселям."); st.close()
        got = next(st.frames())                      # первый кадр пришёл, пока второй кусок ещё "синтезируется"
        self.assertIsNotNone(got); self.assertEqual(len(eng.calls), 2) if gate.is_set() else self.assertGreaterEqual(len(eng.calls), 1)
        gate.set(); rest = list(st.frames())
        self.assertEqual(len(eng.calls), 2); self.assertGreater(len(rest), 0)

if __name__ == "__main__":
    unittest.main()
