#!/bin/sh
set -eu

cd "$(dirname "$0")"

if [ ! -x ./bin/wave2d ]; then
  printf '%s\n' 'Нужен исполняемый файл bin/wave2d. Команда сборки есть в DEFENSE.md.' >&2
  exit 1
fi

export WAVE2D_WEB_DIR="$PWD/web/dist"
export WAVE2D_SLIDES_DIR="${WAVE2D_SLIDES_DIR:-$PWD/.wave2d-lectures}"
export PORT="${PORT:-18173}"
# Only loopback requests can switch local roles. Never combine with a site login.
if [ -z "${WAVE2D_IDENTITY_KEY:-}" ]; then
  export WAVE2D_MOCK_ITMO="${WAVE2D_MOCK_ITMO:-1}"
fi
exec ./bin/wave2d
