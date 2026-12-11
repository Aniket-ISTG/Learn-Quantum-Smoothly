#!/usr/bin/env bash
# Slop check: fails if any file uses a removed token or a banned pattern.
# Usage: bash scripts/slop-check.sh <file-or-dir>...
export LC_ALL=C.UTF-8

if [ "$#" -eq 0 ]; then
  echo "usage: slop-check.sh <file-or-dir>..." >&2
  exit 2
fi

files=()
for arg in "$@"; do
  if [ -d "$arg" ]; then
    while IFS= read -r f; do files+=("$f"); done < <(find "$arg" \( -name '*.ts' -o -name '*.tsx' \) -type f | sort)
  elif [ -f "$arg" ]; then
    files+=("$arg")
  else
    echo "slop-check: not found: $arg" >&2
    exit 2
  fi
done

names=(
  "removed tokens"
  "removed utilities"
  "dark surfaces"
  "caps, tracking, italic"
  "heavy weights"
  "glow and gradient"
  "motion"
  "tiny text"
  "sparkle, violet, emoji"
  "old names"
  "exclamation in copy"
)
patterns=(
  '(?<![\w-])(?:bg|text|border|ring|outline|divide|fill|stroke|from|via|to|shadow|decoration|caret)-(?:bg|bg-raised|bg-sunken|fg|fg-muted|fg-faint|accent-2|success|danger|gate-(?:single|phase|multi|measure|display))(?![\w-])'
  '(?<![\w-])(?:surface-glass|glow-accent|shimmer|hero-reveal|bg-grid|text-label|text-caption|text-lead|text-h[1-4])(?![\w-])'
  '-\[#|(?<![\w-])bg-(?:black|(?:zinc|neutral|slate|gray|stone)-[7-9]\d\d)(?![\w-])'
  '(?<![\w-])(?:uppercase|italic|tracking-[\w\[\].-]+)(?![\w-])'
  '(?<![\w-])font-(?:semibold|bold|extrabold|black)(?![\w-])'
  'gradient|drop-shadow|shadow-\[0_0|backdrop-blur|blur-(?:sm|md|lg|xl)'
  'animate-(?:pulse|ping|bounce)|transition-all|hover:scale'
  'text-\[(?:[0-9]|10)px\]'
  'icon="sparkles"|name="sparkles"|icon: "sparkles"|tone="violet"|[\x{1F300}-\x{1FAFF}\x{2728}]'
  'Qubit Lab|Learn Quantum Smoothly'
  '(?<![-\w.])[A-Za-z]+!(?=["'"'"'\x60<]|\s)'
)

status=0
if [ "${#files[@]}" -gt 0 ]; then
  for i in "${!patterns[@]}"; do
    hits=$(grep -nP -H -- "${patterns[$i]}" "${files[@]}")
    if [ -n "$hits" ]; then
      echo "== ${names[$i]}"
      echo "$hits"
      status=1
    fi
  done
fi
exit $status
