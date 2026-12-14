#!/bin/sh
set -eu

cd "$(dirname "$0")"

if [ ! -x ./bin/wave2d ]; then
  printf '%s\n' 'Нужен исполняемый файл bin/wave2d. Команда сборки есть в DEFENSE.md.' >&2
  exit 1
fi

export WAVE2D_WEB_DIR="$PWD/web/dist"
export PORT="${PORT:-18173}"
exec ./bin/wave2d
