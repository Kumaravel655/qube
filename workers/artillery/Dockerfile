FROM node:20-alpine

WORKDIR /app

RUN npm install -g artillery

COPY runner.sh /app/runner.sh
COPY parse_artillery.js /app/parse_artillery.js

RUN chmod +x /app/runner.sh

CMD ["/app/runner.sh"]
