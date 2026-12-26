FROM python:3.12-slim-bookworm
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/worker
COPY workers/processing/requirements.txt /tmp/worker-requirements.txt
COPY services/acr/requirements.txt /tmp/acr-requirements.txt
RUN pip install --no-cache-dir -r /tmp/worker-requirements.txt -r /tmp/acr-requirements.txt
COPY services/acr /opt/acr
COPY workers/processing /opt/worker
ENV PYTHONPATH=/opt/acr:/opt/worker
EXPOSE 8080
CMD ["python", "-m", "worker.main"]
