FROM ghcr.io/zaproxy/zaproxy:stable

WORKDIR /app

COPY runner.sh /app/runner.sh

RUN chmod +x /app/runner.sh

CMD ["/app/runner.sh"]
