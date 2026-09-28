#!/bin/sh
# Re-records and renders the client demo video: demo/Promotion Governance - Kissflow demo.mp4 (1920x1080, H.264).
# Needs the dev server with the Gemini key (npm run dev) — the AI cards are live. Takes about 5 minutes.
#   sh demo-video/render.sh [speed]   (default speed 1.1, which lands the walk at about 2:58)
set -e
cd "$(dirname "$0")/.."
SPEED="${1:-1.1}"
npx playwright test -c demo-video/pw.config.ts
# The Command Line Tools ship a duplicate SwiftBridging module map; an overlay hides it for this build only.
OVL="$(mktemp -d)"
: > "$OVL/empty.modulemap"
printf "{ 'version': 0, 'roots': [ { 'name': '/Library/Developer/CommandLineTools/usr/include/swift', 'type': 'directory', 'contents': [ { 'name': 'bridging.modulemap', 'type': 'file', 'external-contents': '%s/empty.modulemap' } ] } ] }\n" "$OVL" > "$OVL/overlay.yaml"
swiftc -O -vfsoverlay "$OVL/overlay.yaml" -Xcc -ivfsoverlay -Xcc "$OVL/overlay.yaml" demo-video/encode.swift -o "$OVL/encode"
awk -F'\t' -v s="$SPEED" 'BEGIN{OFS="\t"} {printf "%.4f\t%s\n", $1/s, $2}' demo-video/out/manifest.tsv > demo-video/out/manifest-speed.tsv
"$OVL/encode" demo-video/out/manifest-speed.tsv demo-video/out/promotion-governance-demo.mp4
mkdir -p ../demo
cp demo-video/out/promotion-governance-demo.mp4 "../demo/Promotion Governance - Kissflow demo.mp4"
echo "Saved: demo/Promotion Governance - Kissflow demo.mp4"
