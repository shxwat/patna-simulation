#!/bin/bash
# The loading slides (assets/ui/loading/slides) from the trailer's takes: one frame each, the subject cut out, both painted.
cd "$(dirname "$0")/../.."; set -e; S=.captures/film/shots; D=.captures/film/slides; O=assets/ui/loading/slides; mkdir -p $D/frame $D/mask $O
swiftc -O tools/film/cutout.swift -o $D/cutout
while read -r take at; do
  ffmpeg -v error -y -ss $at -i $S/$take.mp4 -frames:v 1 $D/frame/$take.png < /dev/null
  $D/cutout $D/frame/$take.png $D/mask/$take
done <<< "k_blueboss 1.3
c_side 1.28
t_jump 1.05
boat 4.0
taxi 1.36"
python3 tools/film/slides.py $D/frame $D/mask $O "$@"
