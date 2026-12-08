import os, urllib.request
os.makedirs("/models", exist_ok=True)
urllib.request.urlretrieve("https://models.silero.ai/models/tts/ru/v5_cis_base_nostress.pt", "/models/v5_cis_base_nostress.pt")
import onnx_asr
onnx_asr.load_model(os.environ.get("STT_MODEL", "gigaam-v3-e2e-rnnt"))
from silero_stress import load_accentor
load_accentor()
print("prefetch ok")
