#!/bin/sh
# Starts PocketBase in Dockerfile.pocketbase. As root, it hands the data folder
# to the pocketbase user and runs itself again as that user. Then, when
# PB_ADMIN_EMAIL and PB_ADMIN_PASSWORD are set, it creates or updates that
# superuser, so a server can be set up from environment variables alone.
set -e

DATA_DIR=/pb/pb_data

if [ "$(id -u)" = "0" ]; then
  chown -R pocketbase:pocketbase "$DATA_DIR"
  exec su-exec pocketbase "$0" "$@"
fi

if [ -n "$PB_ADMIN_EMAIL" ] && [ -n "$PB_ADMIN_PASSWORD" ]; then
  /pb/pocketbase superuser upsert "$PB_ADMIN_EMAIL" "$PB_ADMIN_PASSWORD" --dir="$DATA_DIR" > /dev/null
  echo "PocketBase superuser ready: $PB_ADMIN_EMAIL"
fi

exec /pb/pocketbase "$@"
