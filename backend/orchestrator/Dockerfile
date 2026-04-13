FROM python:3.12-slim

WORKDIR /app

RUN apt-get update \
	&& apt-get install -y --no-install-recommends git \
	&& rm -rf /var/lib/apt/lists/*

COPY orchestrator/requirements.txt /tmp/requirements.txt
RUN pip install --no-cache-dir -r /tmp/requirements.txt

COPY shared /app/shared
COPY github-svc /app/github-svc
COPY report-svc /app/report-svc
COPY orchestrator /app/orchestrator

WORKDIR /app/orchestrator

CMD ["celery", "-A", "celery_app.celery_app", "worker", "--loglevel=info", "--queues=git,runners,report"]
