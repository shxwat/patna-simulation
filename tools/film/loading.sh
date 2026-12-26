#!/bin/bash
# The loading film: the strongest takes of the trailer (shots.js) cut to one loop, without a word in the picture.
# The takes are 2560x1088; the middle 1934x1088 of them is a full HD picture without any enlargement.
# loading.sh [cut|encode] : both without an argument. Best first: on a fast line only the opening is seen.
cd "$(dirname "$0")/../.."; set -e; S=.captures/film/shots; D=.captures/film/loading; O=assets/ui/loading; mkdir -p $D/cut
# take, first second, length, where the crop sits (0 left … 1 right)
CUTS="k_boss 0.35 1.90 .5
k_through 0.10 1.90 .5
k_orbit 1.00 2.50 .5
k_drone 0.25 2.10 .5
setu 1.10 1.70 .5
dusk 2.55 2.30 .5
sting 0.10 1.60 .5
c_side 0.05 1.45 .5
c_flip 0.30 2.60 .5
c_boom 0.60 2.40 .5
k_blueboss 0.40 1.60 .5
k_bluewide 0.15 2.10 .5
title 1.00 1.50 .5
sunrise 0.40 1.90 .5"
if [ "$1" != encode ]; then
  rm -f $D/cut/*.mp4; : > $D/list.txt; i=10
  while read -r n a t x; do
    ffmpeg -v error -y -ss $a -i $S/$n.mp4 -t $t -an -vf "crop=1934:1088:(iw-ow)*$x:0,scale=1920:1080:flags=lanczos,hqdn3d=2:1.6:5:5,eq=contrast=1.05:saturation=1.08,unsharp=5:5:.4" -r 30 -c:v libx264 -preset fast -crf 10 -pix_fmt yuv420p $D/cut/$i-$n.mp4 < /dev/null
    echo "file 'cut/$i-$n.mp4'" >> $D/list.txt; i=$((i + 1))
  done <<< "$CUTS"
  ffmpeg -v error -y -f concat -safe 0 -i $D/list.txt -c copy $D/master.mp4
fi
[ "$1" = cut ] && exit
# The film shares the line with the game itself, and the host takes no file over 25 MiB.
C="-an -movflags +faststart -pix_fmt yuv420p -g 90"
ffmpeg -v error -y -i $D/master.mp4 $C -c:v libx265 -preset medium -crf 23 -maxrate 4800k -bufsize 8000k -tag:v hvc1 -x265-params log-level=error $O/city-hevc.mp4 &
ffmpeg -v error -y -i $D/master.mp4 $C -c:v libx264 -preset slow -profile:v high -crf 22 -maxrate 6200k -bufsize 10000k $O/city.mp4 &
ffmpeg -v error -y -i $D/master.mp4 $C -c:v libx264 -preset slow -profile:v high -crf 25 -maxrate 1700k -bufsize 3000k -vf scale=1280:720:flags=lanczos $O/city-mobile.mp4 &
wait
ffmpeg -v error -y -i $D/master.mp4 -frames:v 1 $D/first.png; python3 -I -c "from PIL import Image; Image.open('$D/first.png').convert('RGB').save('$O/city.webp', quality=86, method=6)"
ls -la $O; for f in $O/*.mp4; do ffprobe -v error -show_entries format=duration,bit_rate -of csv=p=0 $f; done
