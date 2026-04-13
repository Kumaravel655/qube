FROM node:20-slim

WORKDIR /app

RUN npm install -g @playwright/test && npx playwright install --with-deps chromium

COPY runner.js /app/runner.js

CMD ["node", "/app/runner.js"]
