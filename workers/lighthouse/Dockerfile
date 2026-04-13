FROM node:20-slim

WORKDIR /app

RUN apt-get update && \
	apt-get install -y --no-install-recommends chromium ca-certificates && \
	rm -rf /var/lib/apt/lists/*

RUN npm install -g lighthouse

ENV CHROME_PATH=/usr/bin/chromium

COPY runner.js /app/runner.js

CMD ["node", "/app/runner.js"]
