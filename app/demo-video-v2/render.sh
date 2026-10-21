#!/bin/sh
# Renders the v2 narrated client demo video: demo/Promotion Governance - Kissflow demo v2.mp4 (1920x1080 H.264 + AAC).
# Then share.swift makes demo/Promotion Governance - Kissflow demo v2 (share).mp4 (1280x720, under 28 MB).
# 1. narrate.mjs voices narration.json with Gemini TTS (only lines that changed). 2. record.spec.ts walks the storyboard
# on demo data at the design instant, following the narration. 3. encode.swift makes the video, mix.mjs the soundtrack,
# mux.swift joins them. Needs the Gemini key in the project .env (sent in a header, never printed); no Kissflow calls.
# About 8 minutes.  Run from app/: sh demo-video-v2/render.sh
set -e
cd "$(dirname "$0")/.."
node demo-video-v2/narrate.mjs
npx playwright test -c demo-video-v2/pw.config.ts
# The Command Line Tools ship a duplicate SwiftBridging module map; an overlay hides it for these builds only.
TMP="$(mktemp -d)"
: > "$TMP/empty.modulemap"
printf "{ 'version': 0, 'roots': [ { 'name': '/Library/Developer/CommandLineTools/usr/include/swift', 'type': 'directory', 'contents': [ { 'name': 'bridging.modulemap', 'type': 'file', 'external-contents': '%s/empty.modulemap' } ] } ] }\n" "$TMP" > "$TMP/overlay.yaml"
for tool in encode mux share; do swiftc -O -vfsoverlay "$TMP/overlay.yaml" -Xcc -ivfsoverlay -Xcc "$TMP/overlay.yaml" "demo-video-v2/$tool.swift" -o "$TMP/$tool"; done
"$TMP/encode" demo-video-v2/out/manifest.tsv demo-video-v2/out/video.mp4
node demo-video-v2/mix.mjs
"$TMP/mux" demo-video-v2/out/video.mp4 demo-video-v2/out/soundtrack.m4a demo-video-v2/out/promotion-governance-demo-v2.mp4
mkdir -p ../demo
cp demo-video-v2/out/promotion-governance-demo-v2.mp4 "../demo/Promotion Governance - Kissflow demo v2.mp4"
echo "Saved: demo/Promotion Governance - Kissflow demo v2.mp4"
# The smaller share copy: 1280x720 at a low bitrate, same content (under 28 MB).
"$TMP/share" "../demo/Promotion Governance - Kissflow demo v2.mp4" "../demo/Promotion Governance - Kissflow demo v2 (share).mp4"
"$TMP/share" --info "../demo/Promotion Governance - Kissflow demo v2.mp4"
"$TMP/share" --info "../demo/Promotion Governance - Kissflow demo v2 (share).mp4"
