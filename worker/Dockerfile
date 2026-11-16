FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
# onnxruntime-web (WebAssembly, CPU) для детектора лиц. В node нужны только ort.node.min.mjs и
# ort-wasm-simd-threaded.{mjs,wasm}; остальные сборки (WebGPU/WebGL/JSEP, ~130 МБ) удаляем.
RUN npm install --omit=dev --ignore-scripts --no-audit --no-fund \
  && find node_modules/onnxruntime-web/dist -type f \
    ! -name 'ort.node.min.mjs' ! -name 'ort-wasm-simd-threaded.mjs' ! -name 'ort-wasm-simd-threaded.wasm' -delete \
  && npm cache clean --force
COPY index.mjs overlay.mjs font-metrics.mjs failure.mjs contrast.mjs analysis.mjs cut-detect.mjs reach-render.mjs reach-vision.mjs reach-pipeline.mjs reach-segment.mjs sanitize-dashes.mjs face-detect.mjs face-placement.mjs ./
# YuNet (OpenCV Zoo, MIT), 227 КБ: детектор лиц для раскладки хука.
COPY models/face_detection_yunet_2023mar.onnx ./models/

ENV POLL_INTERVAL_MS=15000
CMD ["node", "index.mjs"]
