#!/bin/bash
# The title's film from the take of title.js: 17 s on a path that closes after 16, the last second laid over the first,
# so that it runs for ever without a seam. No sound and no word in the picture.
cd "$(dirname "$0")/../.."; set -e; T=.captures/film/shots/living.mp4; D=.captures/film; O=assets/ui/loading
ffmpeg -v error -y -i $T -filter_complex "[0]split[a][b];[a]trim=0:1,setpts=PTS-STARTPTS[h];[b]trim=1:17,setpts=PTS-STARTPTS[m];[m][h]xfade=transition=fade:duration=1:offset=15,hqdn3d=2:1.6:4:4,format=yuv420p" -r 30 -c:v libx264 -preset fast -crf 9 $D/title-master.mp4
C="-an -movflags +faststart -pix_fmt yuv420p -g 60"
ffmpeg -v error -y -i $D/title-master.mp4 $C -c:v libx265 -preset medium -crf 24 -maxrate 4200k -bufsize 7000k -tag:v hvc1 -x265-params log-level=error $O/title-hevc.mp4 &
ffmpeg -v error -y -i $D/title-master.mp4 $C -c:v libx264 -preset slow -profile:v high -crf 23 -maxrate 5200k -bufsize 9000k $O/title.mp4 &
ffmpeg -v error -y -i $D/title-master.mp4 $C -c:v libx264 -preset slow -profile:v high -crf 26 -maxrate 1600k -bufsize 3000k -vf scale=1280:720:flags=lanczos $O/title-mobile.mp4 &
wait
# twelve times over from one copy of the pictures: no seam for the browser to seek over
for f in title-hevc title title-mobile; do node tools/film/repeat.mjs $O/$f.mp4 $D/$f-long.mp4 12; mv $D/$f-long.mp4 $O/$f.mp4; done
ffmpeg -v error -y -i $D/title-master.mp4 -frames:v 1 $D/first.png; python3 -I -c "from PIL import Image; Image.open('$D/first.png').convert('RGB').save('$O/title.webp', quality=84, method=6)"
ls -la $O/title*; ffprobe -v error -show_entries format=duration,bit_rate -of csv=p=0 $O/title.mp4
