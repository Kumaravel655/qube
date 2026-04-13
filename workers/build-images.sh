#!/bin/sh
set -eu

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

build() {
  stage="$1"
  echo "Building qube-${stage}-worker:latest"
  docker build -t "qube-${stage}-worker:latest" "${ROOT_DIR}/${stage}"
}

build playwright
build k6
build zap
build newman
build artillery
build lighthouse
build trivy
build semgrep

echo "All worker images built successfully."
