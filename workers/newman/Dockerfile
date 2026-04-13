FROM node:20-alpine

WORKDIR /app

RUN npm install -g newman

COPY runner.js /app/runner.js

CMD ["node", "/app/runner.js"]
