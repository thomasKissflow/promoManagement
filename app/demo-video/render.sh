#!/bin/sh
# Re-renders the narrated client demo video: demo/Promotion Governance - Kissflow demo.mp4 (1920x1080 H.264 + AAC).
# 1. narrate.mjs voices narration.json with Gemini TTS (only lines that changed). 2. record.spec.ts walks the story on
# demo data, following the narration. 3. encode.swift makes the video, mix.mjs the soundtrack, mux.swift joins them.
# Needs the dev server's Gemini key in .env. About 8 minutes.  Run from app/: sh demo-video/render.sh
set -e
cd "$(dirname "$0")/.."
node demo-video/narrate.mjs
npx playwright test -c demo-video/pw.config.ts
# The Command Line Tools ship a duplicate SwiftBridging module map; an overlay hides it for these builds only.
TMP="$(mktemp -d)"
: > "$TMP/empty.modulemap"
printf "{ 'version': 0, 'roots': [ { 'name': '/Library/Developer/CommandLineTools/usr/include/swift', 'type': 'directory', 'contents': [ { 'name': 'bridging.modulemap', 'type': 'file', 'external-contents': '%s/empty.modulemap' } ] } ] }\n" "$TMP" > "$TMP/overlay.yaml"
for tool in encode mux; do swiftc -O -vfsoverlay "$TMP/overlay.yaml" -Xcc -ivfsoverlay -Xcc "$TMP/overlay.yaml" "demo-video/$tool.swift" -o "$TMP/$tool"; done
"$TMP/encode" demo-video/out/manifest.tsv demo-video/out/video.mp4
node demo-video/mix.mjs
"$TMP/mux" demo-video/out/video.mp4 demo-video/out/soundtrack.m4a demo-video/out/promotion-governance-demo.mp4
mkdir -p ../demo
cp demo-video/out/promotion-governance-demo.mp4 "../demo/Promotion Governance - Kissflow demo.mp4"
echo "Saved: demo/Promotion Governance - Kissflow demo.mp4"
