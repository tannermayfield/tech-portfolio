FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HOME=/opt/models
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng ffmpeg \
    && rm -rf /var/lib/apt/lists/* \
    && pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu torch==2.6.0 \
    && pip install --no-cache-dir kokoro==0.9.4 podcastfy==0.4.3 "spacy>=3.8,<3.9" \
    && pip install --no-cache-dir https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl \
    && python -c "from kokoro import KPipeline; p=KPipeline(lang_code='a',repo_id='hexgrad/Kokoro-82M',device='cpu'); list(p('Ready.',voice='af_heart')); list(p('Ready.',voice='am_michael'))" \
    && useradd --create-home renderer && chmod -R a+rX /opt/models

ENV HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2
WORKDIR /home/renderer
COPY server.py .
USER renderer
EXPOSE 8080
CMD ["python", "/home/renderer/server.py"]
