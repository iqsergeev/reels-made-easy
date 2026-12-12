#!/usr/bin/env bash
# Ставит окружение и качает маленькие модели (~600 МБ). Запуск: bash setup.sh
set -e
cd "$(dirname "$0")"
python3 -m venv .venv
.venv/bin/pip install -q -r requirements.txt
mkdir -p models && cd models
[ -f v5_cis_base_nostress.pt ] || curl -sSLO https://models.silero.ai/models/tts/ru/v5_cis_base_nostress.pt
[ -d vosk-model-small-ru-0.22 ] || { curl -sSLO https://alphacephei.com/vosk/models/vosk-model-small-ru-0.22.zip && unzip -q vosk-model-small-ru-0.22.zip; }
for f in ru_RU-denis-medium.onnx ru_RU-denis-medium.onnx.json; do [ -f $f ] || curl -sSLo $f https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/denis/medium/$f; done
for f in ggml-base.bin ggml-small-q5_1.bin; do [ -f $f ] || curl -sSLO https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$f; done
cd .. && .venv/bin/python make_phrases.py
echo "готово"
