#!/bin/bash
# The eight takes of the loading film (loading.js) to one loop: the desktop and phone files, and the still, its first frame.
# Takes: FILM_SIZE=1600x900 FILM_OUT=.captures/film/loading node tools/film/studio.mjs, then F.shoot(name, { sub: 12 }) for each.
cd "$(dirname "$0")/../.."; set -e; D=.captures/film/loading; O=assets/ui/loading; : > $D/list.txt
for n in l_dawn l_golghar l_boring l_station l_setu l_haat l_dusk l_night; do echo "file 'shots/$n.mp4'" >> $D/list.txt; done
LOOK="eq=contrast=1.05:saturation=1.08,unsharp=5:5:.35"
ffmpeg -v error -y -f concat -safe 0 -i $D/list.txt -vf "$LOOK" -r 30 -c:v libx264 -preset slow -crf 12 -pix_fmt yuv420p -an $D/master.mp4
ffmpeg -v error -y -i $D/master.mp4 -c:v libx264 -preset veryslow -profile:v high -crf 27 -maxrate 1900k -bufsize 3800k -g 60 -pix_fmt yuv420p -an -movflags +faststart -vf scale=1600:900:flags=lanczos $O/city.mp4 &
ffmpeg -v error -y -i $D/master.mp4 -c:v libx264 -preset veryslow -profile:v main -crf 29 -maxrate 640k -bufsize 1280k -g 60 -pix_fmt yuv420p -an -movflags +faststart -vf scale=960:540:flags=lanczos $O/city-mobile.mp4 &
wait
ffmpeg -v error -y -i $O/city.mp4 -frames:v 1 $D/first.png; python3 -I -c "from PIL import Image; Image.open('$D/first.png').convert('RGB').save('$O/city.webp', quality=78, method=6)"
ls -la $O; ffprobe -v error -show_entries format=duration,bit_rate $O/city.mp4
