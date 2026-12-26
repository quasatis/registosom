FROM python:3.12-slim-bookworm
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/capture
COPY workers/capture/requirements.txt /tmp/capture-requirements.txt
RUN pip install --no-cache-dir -r /tmp/capture-requirements.txt
COPY workers/capture /opt/capture
ENV PYTHONPATH=/opt/capture
CMD ["python", "-m", "capture.main"]
