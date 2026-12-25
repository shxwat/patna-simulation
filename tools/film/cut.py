# The cut: python3 tools/film/cut.py out.mp4 [--draft]   shots are placed on a 100 BPM grid (18 frames a beat)
import subprocess, sys, os, glob
F=os.environ.get('FILM_OUT') or os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','.captures','film'); FPS=30
# shot, seconds on screen, seconds into the take
CUT=[('boat',4.8,.1),('sunrise',3.6,.3),('golghar',3.6,0),                                                                   # 0      dawn
 ('train',2.4,.3),('station',1.8,.9),('haat',2.4,.2),('chowk',1.8,.3),('arcade',1.2,.3),('boring',2.4,.2),('setu',2.4,.3),('tyre',1.2,.3),   # 12     the city, morning to afternoon
 ('ghat',2.4,.3),('k_far',2.4,.1),(None,1.2,0),                                                                              # 27.6   last light on the steps, an empty road, lamps in the dust
 ('k_far',2.4,2.7),('k_beacon',1.2,.1),('k_over',1.8,.15),('k_front',2.4,0),('k_through',3.0,.3),('k_orbit',3.0,.4),('k_drone',3.0,.7),   # 33.6   the kafila
 ('k_stack',2.4,.4),('k_whip',1.2,.7),('k_wheel',1.2,.3),('k_setu',1.8,.8),('k_top',.6,.6),('k_blue',2.4,.3),('k_blueboss',1.2,.6),('k_bluetop',1.2,.3),('k_bluewide',2.4,.5),   # 50.4   the drums stop, then the bridge and the night
 ('dusk',4.8,.1),('g_in',1.8,0),('g_shut',1.2,0),('g_gas',1.8,.3),('g_out',2.4,.1),                                          # 64.8  night falls, the garage
 ('chauraha',2.4,.2),('c_wait',2.4,.1),('c_low',2.4,0),('c_air',1.8,.4),('c_side',1.2,.3),('c_flip',2.4,.2),('c_boom',3.0,0),   # 76.8  rain, the patrol, the chase
 ('t_far',2.4,.3),('t_edge',3.6,.1),('t_jump',1.5,.1),('t_fall',3.0,.1),('t_open',2.7,0),('glide',2.4,.7),('title',8.4,0),
 (None,1.5,0),('sting',3.0,.1),(None,.6,0)]   # 92.4    match cut, and after the name the fourth mistake;, the fire to the sun: the breath, the jump, the name
draft='--draft' in sys.argv; W,H=(1280,544) if draft else (2560,1088); FULL=720 if draft else 1440
total=sum(c[1] for c in CUT); inp=[]; fl=[]; lab=[]; i=0
if __name__=='__main__':
    for n,(s,d,o) in enumerate(CUT):
        k=round(d*FPS)
        if s is None: fl.append(f'color=black:s={W}x{H}:r={FPS},trim=end_frame={k},setsar=1,format=yuv444p[v{n}]')
        else:
            inp+=['-i',f'{F}/shots/{s}.mp4']; fl.append(f'[{i}:v]trim=start_frame={round(o*FPS)}:end_frame={round(o*FPS)+k},setpts=PTS-STARTPTS,scale={W}:{H},setsar=1,format=yuv444p{",fade=t=out:st=7.2:d=1.2" if s=="title" else ""}[v{n}]'); i+=1
        lab.append(f'[v{n}]')
    inp+=['-framerate',str(FPS),'-start_number','0','-i',f'{F}/titles/%05d.png']; ti=i; i+=1
    inp+=['-i',f'{F}/score.wav']; au=i
    # white flashes on the hits: two to four frames, gone before the eye settles
    hits=[(33.6,.55),(52.8,.5),(57.6,.35),(80.5,.22),(89.87,.5),(103.2,.55),(108.0,.6)]; fx='+'.join(f"between(t,{a:.3f},{a+.22:.3f})*{g}*(1-(t-{a:.3f})/.22)" for a,g in hits)
    g=';'.join(fl)+f";{''.join(lab)}concat=n={len(lab)}:v=1:a=0[c];[c]eq=contrast=1.05:saturation=1.07:brightness='0.42*({fx})':eval=frame,fade=t=in:st=0:d=1.1,pad={W}:{FULL}:0:(oh-ih)/2:black[p];[{ti}:v]scale={W}:{FULL},format=yuva444p[t];[p][t]overlay=0:0:eof_action=pass:format=yuv444,format=yuv420p[v];[{au}:a]volume=-1.2dB,aresample=192000,alimiter=limit=0.80:attack=2:release=60:level=false,aresample=48000[a]"
    enc=['-c:v','h264_videotoolbox','-b:v','14M'] if draft else ['-c:v','libx264','-preset','medium','-crf','19','-maxrate','24M','-bufsize','36M','-profile:v','high','-g','60']
    cmd=['ffmpeg','-v','error','-stats','-y',*inp,'-filter_complex',g,'-map','[v]','-map','[a]',*enc,'-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-c:a','aac','-b:a','320k','-t',f'{total}','-movflags','+faststart',sys.argv[1]]
    print(round(total,3)); subprocess.run(cmd,check=True)
