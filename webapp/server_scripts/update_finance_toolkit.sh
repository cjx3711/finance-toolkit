#!/bin/bash
set -euo pipefail

# Swap in a freshly uploaded finance-toolkit image.
#
# Expects finance-toolkit.tar in the current directory (see `yarn docker:rsync`).
# The old splitwise-to-toshl container held this same port, so it is stopped
# too; its image is left on disk deliberately, as a rollback.

CONTAINER_NAME="finance-toolkit"
IMAGE_NAME="finance-toolkit"
LEGACY_CONTAINER="splitwise-to-toshl"
PORT=5544

for name in "$CONTAINER_NAME" "$LEGACY_CONTAINER"; do
    if docker ps -a --format '{{.Names}}' | grep -q "^${name}$"; then
        echo "Stopping and removing ${name}..."
        docker stop "$name" >/dev/null
        docker rm "$name" >/dev/null
    fi
done

echo "Loading new docker image..."
docker load -i "${IMAGE_NAME}.tar"

echo "Starting new container..."
docker run --name "$CONTAINER_NAME" -d -p ${PORT}:${PORT} "$IMAGE_NAME"

echo "Process completed."
