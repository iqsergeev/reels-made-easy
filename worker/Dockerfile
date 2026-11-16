FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY index.mjs overlay.mjs font-metrics.mjs failure.mjs contrast.mjs analysis.mjs cut-detect.mjs reach-render.mjs reach-vision.mjs reach-pipeline.mjs reach-segment.mjs sanitize-dashes.mjs ./

ENV POLL_INTERVAL_MS=15000
CMD ["node", "index.mjs"]
