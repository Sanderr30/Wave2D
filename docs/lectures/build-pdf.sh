#!/bin/zsh
# Render the lecture markdown files to PDF.
# Requirements: pandoc, Google Chrome. Math is rendered by KaTeX from the CDN.
set -e
cd "$(dirname "$0")"
BASE="$(pwd)"
CSS="$BASE/pdf/style.css"

build() {
  local IN="$1" OUT="$2" TITLE="$3" MODE="$4"
  local TMP
  TMP=$(mktemp -d)
  local THIS_CSS="$TMP/style.css"
  cp "$CSS" "$THIS_CSS"
  if [ "$MODE" = "portrait" ]; then
    cat >> "$THIS_CSS" <<'CSS'
@page { size: A4 portrait; margin: 18mm 16mm; }
body { font-size: 10.5pt; }
table { font-size: 9pt; }
CSS
  fi
  pandoc "$IN" -f markdown+pipe_tables+tex_math_dollars+raw_html -t html5 -s \
    --katex -c "$THIS_CSS" --metadata title="$TITLE" --metadata lang=ru \
    -o "$TMP/doc.html"
  # drop pandoc's <colgroup> so the CSS column widths apply
  python3 - "$TMP/doc.html" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p).read()
open(p, 'w').write(re.sub(r'<colgroup>.*?</colgroup>\s*', '', s, flags=re.S))
PY
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu \
    --no-sandbox --no-pdf-header-footer --virtual-time-budget=20000 \
    --print-to-pdf="$OUT" "file://$TMP/doc.html" >/dev/null 2>&1
  rm -rf "$TMP"
  pdfinfo "$OUT" | grep -E 'Pages|Page size'
}

build "$BASE/interactive-lecture-plans.md" "$BASE/interactive-lecture-plans.pdf" "Interactive Lecture Plans" landscape
build "$BASE/01-polarization.md" "$BASE/01-polarization.pdf" "Lecture 1 — Polarization" portrait

build "$BASE/02-atomic-structure.md" "$BASE/02-atomic-structure.pdf" "Atomic Structure and Quantum Numbers" portrait
