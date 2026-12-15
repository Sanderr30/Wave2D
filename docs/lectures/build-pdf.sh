#!/bin/sh
# Requires Pandoc and the project's pinned KaTeX and Chromium.
# npm --prefix web ci && (cd web && npx playwright install chromium)
set -eu
cd "$(dirname "$0")"
exec node pdf/render.mjs
