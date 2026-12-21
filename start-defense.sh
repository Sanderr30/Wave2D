#!/bin/sh
set -eu

cd "$(dirname "$0")"

# Rebuild a checkout after git pull. The offline kit has no source trees
# and runs without Go, Node or a package manager.
if [ -f web/package.json ]; then
  if [ ! -s web/dist/index.html ] || [ ! -s web/private/classroom-catalog.json ] ||
     [ -n "$(find web/src web/public web/private web/scripts web/index.html \
        web/package.json web/package-lock.json web/tsconfig.json web/vite.config.ts \
        -type f -newer web/dist/index.html -print -quit)" ]; then
    command -v npm >/dev/null 2>&1 || { echo 'Для сборки установите Node.js 24 с npm. См. README.md.' >&2; exit 1; }
    if [ ! -x web/node_modules/.bin/vite ] || [ ! -f web/node_modules/.package-lock.json ] ||
       [ web/package-lock.json -nt web/node_modules/.package-lock.json ]; then
      npm --prefix web ci
    fi
    npm --prefix web run build
  fi
fi

if [ -f api/go.mod ] && { [ ! -x bin/wave2d ] ||
   [ -n "$(find api -type f \( -name '*.go' -o -name go.mod -o -name go.sum \) -newer bin/wave2d -print -quit)" ]; }; then
  command -v go >/dev/null 2>&1 || { echo 'Для сборки установите Go 1.27.5 или новее. См. README.md.' >&2; exit 1; }
  printf '%s\n' 'Собираю сервер Wave2D…'
  mkdir -p bin
  go -C api build -trimpath -o ../bin/wave2d .
fi

if [ ! -x ./bin/wave2d ] || [ ! -s web/dist/index.html ] || [ ! -s web/private/classroom-catalog.json ]; then
  printf '%s\n' 'Нужны bin/wave2d, web/dist и web/private/classroom-catalog.json. Проверьте комплект или соберите проект из исходников.' >&2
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
