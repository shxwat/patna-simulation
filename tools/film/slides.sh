#!/bin/bash
# The loading slides (assets/ui/loading/slides): slides.js shoots them in the film studio, this makes the files.
cd "$(dirname "$0")/../.."; set -e; S=.captures/slides; O=assets/ui/loading/slides; P=8941; mkdir -p $S/stills $S/shots
FILM_SIZE=${SIZE:-3840x2160} FILM_Q=ultra FILM_OUT=$S node tools/film/studio.mjs $P > $S/log 2>&1 &
until grep -q ready $S/log; do sleep 1; done
for s in ${@:-golghar dwar marine setu ganga kafila}; do { cat tools/film/slides.js; echo "return F.slide('$s')"; } | curl -sf http://127.0.0.1:$P/ --data-binary @-; done
curl -s http://127.0.0.1:$P/quit
python3 -I tools/film/slides.py $S/stills $O
