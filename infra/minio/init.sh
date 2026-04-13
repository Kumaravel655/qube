#!/bin/sh
set -e

until mc alias set local http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD"; do
  echo "Waiting for MinIO to become ready..."
  sleep 2
done

mc mb --ignore-existing local/qube-artifacts
echo "Bucket local/qube-artifacts is ready."
