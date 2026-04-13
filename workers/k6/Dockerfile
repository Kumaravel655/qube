FROM grafana/k6:0.49.0

USER root

RUN apk add --no-cache jq

WORKDIR /app

COPY runner.sh /app/runner.sh

RUN chmod +x /app/runner.sh

CMD ["/app/runner.sh"]
