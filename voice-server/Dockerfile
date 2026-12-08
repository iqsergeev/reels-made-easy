FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir torch==2.5.1 --index-url https://download.pytorch.org/whl/cpu
RUN pip install --no-cache-dir fastapi==0.115.6 "uvicorn[standard]==0.32.1" python-multipart==0.0.20 "onnx-asr[cpu,hub]" silero-stress lameenc numpy
WORKDIR /app
ENV HF_HOME=/models/hf TORCH_HOME=/models/torch OMP_NUM_THREADS=2
COPY prefetch.py /app/
RUN python prefetch.py
COPY app.py /app/
EXPOSE 8090
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8090", "--workers", "1", "--no-access-log"]
