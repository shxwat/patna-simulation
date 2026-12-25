# The film's score and sound: every note is synthesised here, effects also use the game's own recordings.
# python3 tools/film/score.py out.wav
import sys, os
import numpy as np
from scipy import signal
from scipy.io import wavfile
# Bars were added to the first cut of 80.4 s. Every time below is written as if they were not there; now_() moves it:
#   five bars of city, two bars of dusk before the garage, one of rain before the chase, one breath before the roof
#   and six more bars of kafila (SH), which push everything after them back; the black after the name is CUTB shorter
SH=14.4; CUTB=1.5
INS=[(19.15,12.0),(38.34,SH),(38.35,4.8),(45.55,2.4),(58.65,2.4)]
def now_(t): return t+sum(d for a,d in INS if t>=a)
SR=48000; TAIL=6.6-CUTB; END=80.4+sum(d for _,d in INS)+TAIL; N=int(SR*END); rng=np.random.default_rng(11)
B=.6; BAR=2.4
ROOT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..')
bus={k:np.zeros((2,N+SR*8)) for k in('drum','bass','pad','lead','fx','amb')}
send={k:np.zeros((2,N+SR*8)) for k in('hall','room')}
def t_(d): return np.arange(int(d*SR))/SR
def lp(x,f,o=2): return signal.sosfilt(signal.butter(o,min(f,SR*.49),'low',fs=SR,output='sos'),x)
def hp(x,f,o=2): return signal.sosfilt(signal.butter(o,f,'high',fs=SR,output='sos'),x)
def bp(x,a,b,o=2): return signal.sosfilt(signal.butter(o,[a,min(b,SR*.49)],'band',fs=SR,output='sos'),x)
def noise(d): return rng.standard_normal(int(d*SR))
def fade(x,a=.005,r=.02):
    x=x.copy(); n=min(int(a*SR),len(x)); m=min(int(r*SR),len(x))
    if n: x[:n]*=np.linspace(0,1,n)
    if m: x[-m:]*=np.linspace(1,0,m)
    return x
EXTRA=False; RAW=False   # EXTRA: film times of the cut before the six bars; RAW: film times as they are now
def film(at): return at+(SH if at>=50.35 else 0)-(CUTB if at>=102.3 else 0)
def put(b,x,at,g=1,pan=0,hall=0,room=0):
    if RAW: pass
    elif not EXTRA: at=now_(at)
    else: at=film(at)
    i=int(at*SR); 
    if i<0: x=x[...,-i:]; i=0
    if x.ndim==1: x=np.stack([x*np.cos((pan+1)*np.pi/4),x*np.sin((pan+1)*np.pi/4)])*1.19
    n=min(x.shape[1],N+SR*8-i)
    if n<=0:return
    bus[b][:,i:i+n]+=x[:,:n]*g
    if hall: send['hall'][:,i:i+n]+=x[:,:n]*g*hall
    if room: send['room'][:,i:i+n]+=x[:,:n]*g*room
def hz(m): return 440*2**((m-69)/12)
def sat(x,k): return np.tanh(x*k)/np.tanh(k)
def varisaw(f,ph=0):  # band-limited enough: polyblep-free saw summed from harmonics is slow, so oversample softly
    p=np.cumsum(f)/SR+ph; return 2*(p%1)-1
# ---------- drums ----------
def dagga(v=1,f=62,bend=70,d=.55):
    t=t_(d); fr=f+bend*np.exp(-t*22)+18*np.exp(-((t-.09)/.05)**2); x=np.sin(2*np.pi*np.cumsum(fr)/SR)*np.exp(-t*6.5)
    return sat(x*1.5+lp(noise(d),900)*np.exp(-t*90)*1.2,1.6)*v
def tilli(v=1,f=430):
    d=.16;t=t_(d); x=sum(a*np.sin(2*np.pi*f*r*t+p)*np.exp(-t*q) for r,a,q,p in((1,.8,38,0),(1.59,.55,48,1),(2.14,.4,60,2),(2.92,.3,75,.4)))
    return (x+bp(noise(d),1800,7000)*np.exp(-t*85)*1.1)*v*.7
def taiko(v=1,f=48,d=1.6):
    t=t_(d); x=np.sin(2*np.pi*np.cumsum(f+60*np.exp(-t*26))/SR)*np.exp(-t*3.4)+.4*np.sin(2*np.pi*f*1.52*t)*np.exp(-t*7)
    return sat(x*1.7+lp(noise(d),1500)*np.exp(-t*45)*1.1,1.5)*v
def clap(v=1):
    d=.3;t=t_(d); e=sum(np.where(t>=o,np.exp(-(t-o)*(70 if o<.03 else 17)),0) for o in(0,.011,.023,.034)); return bp(noise(d),900,6500)*e*v*.6
def shaker(v=1): d=.07;t=t_(d); return hp(noise(d),6500)*np.sin(np.pi*t/d)**2*v*.35
def ghungroo(v=1):
    d=.22;t=t_(d); return sum(np.sin(2*np.pi*f*t+i)*np.exp(-t*24) for i,f in enumerate((4210,5130,6270,7440,8330)))*v*.09
def manjira(v=1): d=1.6;t=t_(d); return sum(a*np.sin(2*np.pi*f*t)*np.exp(-t*q) for f,a,q in((2610,.6,2.6),(2627,.6,2.8),(5440,.35,4),(7820,.2,6)))*v*.22
def impact(at,g=1,d=3.6):
    t=t_(d); x=np.sin(2*np.pi*np.cumsum(30+58*np.exp(-t*7))/SR)*np.exp(-t*1.35); x=sat(x*2.4,1.4)
    c=np.stack([lp(noise(d),2600)*np.exp(-t*5.5),lp(noise(d),2600)*np.exp(-t*5.5)])*.75
    put('fx',x,at,g*.95); put('fx',c,at,g*.55,hall=.9)
def riser(at,d,g=1,up=True):
    t=t_(d); u=t/d; n=noise(d); y=np.zeros_like(n); 
    for i,(a,b) in enumerate(((300,900),(900,2700),(2700,8000))): y+=bp(n,a,b)*np.clip(u*3-i,0,1)
    y*=u**2.6; tone=np.sin(2*np.pi*np.cumsum(110*2**(u*3))/SR)*u**3*.25
    put('fx',fade(y+tone,.01,.004),at,g*.5,hall=.35)
def revhit(at,g=1,d=1.4):
    t=t_(d); y=hp(noise(d),1200)*np.exp(-(d-t)*4.6); put('fx',fade(y,.01,.003),at-d,g*.4,hall=.2)
def whoosh(at,d=.8,g=1,p0=-.8,p1=.8):
    t=t_(d); e=np.sin(np.pi*t/d)**2.5; y=bp(noise(d),250,2400)*e; pan=np.linspace(p0,p1,len(t))
    put('fx',np.stack([y*np.cos((pan+1)*np.pi/4),y*np.sin((pan+1)*np.pi/4)]),at-d/2,g*.9,hall=.2)
def braam(at,m,d=2.2,g=1):
    t=t_(d); x=np.zeros((2,len(t)))
    for k,(o,a) in enumerate(((0,1),(-12,1),(7,.45),(12,.35))):
        for c in range(2):
            for q in range(3):
                f=hz(m+o)*(1+(q-1)*.0045+(c-.5)*.003)*(1+.018*np.exp(-t*9)); x[c]+=a*varisaw(f*np.ones_like(t),rng.random())
    x=sat(x*.35,2.2); cut=t; y=np.zeros_like(x)
    for c in range(2): y[c]=lp(x[c],420)*.9+lp(x[c],2400)*np.exp(-t*2.3)*.9
    e=np.minimum(1,t/.015)*np.exp(-t*.9)*np.minimum(1,(d-t)/.25); put('pad',y*e,at,g*.62,hall=.5)
# ---------- tuned ----------
def pluck(m,d=1.6,bright=.5,buzz=.5,bend=0):
    f=hz(m); n=int(SR/f); L=int(d*SR); x=np.zeros(L); b=rng.standard_normal(n); b=lp(b,1500+9000*bright,1); x[:n]=b-b.mean()
    a=np.zeros(n+2); a[0]=1; g=.9965 if f<200 else .994; a[n]=-g*.52; a[n+1]=-g*.48
    y=signal.lfilter([1],a,x); y=np.interp(np.arange(L)*f*(n+.48)/SR,np.arange(L),y,right=0); y=y/np.max(np.abs(y)+1e-9)   # the string's period is a whole number of samples: retune it
    if buzz: y=y*(1-buzz*.4)+buzz*hp(np.tanh(np.abs(y)*5)*np.sign(y)-y,700,1)*.35*np.exp(-t_(d)*1.4)
    if bend: 
        t=t_(d); w=np.cumsum(2**(bend*np.clip(t/.12,0,1)*np.exp(-np.maximum(0,t-.3)*4)/12)); y=np.interp(w,np.arange(L),y,right=0)
    return fade(y,.001,.08)
def reed(notes,g=.5,bright=1,body=(900,1500,3000),vib=5.6):   # shehnai: [(at,dur,midi)], slides into each note
    for i,(at,d,m) in enumerate(notes):
        t=t_(d+.06); prev=notes[i-1][2] if i and notes[i-1][0]+notes[i-1][1]>at-.05 else m-1.2
        p=m+(prev-m)*np.exp(-t*34)+.16*np.sin(2*np.pi*vib*t)*np.clip((t-.16)*4,0,1); f=hz(p)*np.ones_like(t)
        x=varisaw(f,rng.random())*.6+varisaw(f*1.0035,rng.random())*.5; x=sat(x,1.8)
        y=lp(x,1100)*.35+bp(x,body[0]*.8,body[0]*1.35)*.9+bp(x,body[1]*.85,body[1]*1.2)*.8+bp(x,body[2]*.8,body[2]*1.25)*.6*bright+bp(noise(len(t)/SR+.001)[:len(t)],2500,6000)*.03
        put('lead',fade(y,.018,.06),at,g,pan=.05,hall=.45,room=.3)
def flute(notes,g=.4):
    for i,(at,d,m) in enumerate(notes):
        t=t_(d+.25); prev=notes[i-1][2] if i and notes[i-1][0]+notes[i-1][1]>at-.08 else m-.8
        p=m+(prev-m)*np.exp(-t*15)+.22*np.sin(2*np.pi*4.9*t)*np.clip((t-.35)*2,0,1); ph=2*np.pi*np.cumsum(hz(p))/SR
        n=noise(len(t)/SR+.001)[:len(t)]; e=np.clip(t/.11,0,1)*np.clip((d+.25-t)/.28,0,1); e*=.85+.15*np.sin(2*np.pi*4.9*t-.8)
        x=np.sin(ph)+.32*np.sin(2*ph)+.12*np.sin(3*ph)+.05*np.sin(4*ph)+bp(n,hz(m)*1.6,hz(m)*5)*.10+bp(n,2500,7000)*.025
        put('lead',x*e,at,g,pan=-.12,hall=.9)
def pad(at,d,ms,g=.3,cut=900,a=.8,r=1.2,open_=0):
    t=t_(d+r); x=np.zeros((2,len(t)))
    for m in ms:
        for c in range(2):
            for q in range(3): x[c]+=varisaw(hz(m)*(1+(q-1)*.004+(c-.5)*.0025)*(1+.0012*np.sin(2*np.pi*(.3+.13*q)*t+m)),rng.random())
    e=np.clip(t/a,0,1)*np.clip((d+r-t)/r,0,1); x/=len(ms)*2
    y=np.stack([lp(x[c],cut)*(1-open_*np.clip(t/d,0,1))+lp(x[c],cut*3.4)*open_*np.clip(t/d,0,1) for c in range(2)])
    put('pad',y*e,at,g,hall=.5)
def choir(at,d,ms,g=.3):
    t=t_(d+1.2); x=np.zeros((2,len(t)))
    for m in ms:
        for c in range(2):
            for q in range(3):
                s=varisaw(hz(m)*(1+(q-1)*.006)*(1+.005*np.sin(2*np.pi*(5+.3*q)*t+q+c)),rng.random()); x[c]+=bp(s,560,860)*1.2+bp(s,980,1240)*.8+bp(s,2500,3100)*.25
    e=np.clip(t/.12,0,1)*np.clip((d+1.2-t)/1.2,0,1); put('pad',x*e/len(ms),at,g,hall=.8)
def low(at,d,m,g=.8,drive=3,slide=0):
    t=t_(d); f=hz(m)*2**(slide*np.exp(-t*18)/12); p=2*np.pi*np.cumsum(f*np.ones_like(t))/SR
    x=sat(np.sin(p)*1.2+.3*np.sin(2*p),drive)+.35*lp(varisaw(f*np.ones_like(t)),700)
    put('bass',fade(x*np.exp(-t*.9),.004,.05),at,g*.5)
def stab(at,m,d=.2,g=.4,cut=1700):   # short string section
    t=t_(d+.12); x=np.zeros((2,len(t)))
    for o in(0,12):
        for c in range(2):
            for q in range(4): x[c]+=varisaw(hz(m+o)*(1+(q-1.5)*.005)*np.ones_like(t),rng.random())*(.6 if o else 1)
    e=np.minimum(1,t/.008)*np.exp(-t*9); put('pad',np.stack([lp(x[0],cut),lp(x[1],cut)])*e*.3,at,g,room=.5,hall=.15)
# ---------- recordings from the game ----------
def rec(name,rate=1.0,trim=True):
    sr,x=wavfile.read(os.path.join(ROOT,'assets/audio',name)); x=x.astype(float); x=x.mean(1) if x.ndim>1 else x; x/=np.max(np.abs(x))+1e-9
    n=int(len(x)*SR/sr/rate); return np.interp(np.linspace(0,len(x)-1,n),np.arange(len(x)),x)
def engine(name,at,d,r0,r1,g=.4,pan0=0,pan1=0,env=None):
    x=rec(name); t=t_(d); r=np.linspace(r0,r1,len(t)) if np.isscalar(r0) else r0; w=np.cumsum(r)%(len(x)-1); y=np.interp(w,np.arange(len(x)),x)
    e=np.ones_like(t) if env is None else env(t/d); y=fade(sat(y,1.6)*e,.06,.12); pan=np.linspace(pan0,pan1,len(t))
    put('fx',np.stack([y*np.cos((pan+1)*np.pi/4),y*np.sin((pan+1)*np.pi/4)]),at,g,room=.25)
def pas(at,name='fortuner-diesel.wav',g=.7,s=1,d=1.5,r=1.5):   # a car going past, with its Doppler drop
    t=t_(d); u=(t-d/2)*22; v=1/np.sqrt(1+(u/3.2)**2); rr=r*(1-.11*np.tanh(u/4)); x=rec(name); y=np.interp(np.cumsum(rr)%(len(x)-1),np.arange(len(x)),x); y=sat(y,2)*v+bp(noise(d),200,3000)[:len(t)]*v**2*.35
    pan=s*np.tanh(u/5); put('fx',fade(np.stack([y*np.cos((pan+1)*np.pi/4),y*np.sin((pan+1)*np.pi/4)]),.02,.02) if False else np.stack([y*np.cos((pan+1)*np.pi/4),y*np.sin((pan+1)*np.pi/4)]),at-d/2,g,room=.2)
def siren(at,d,g=.12,near=None,pan=0,fast=False):
    t=t_(d); f=(900+420*signal.sawtooth(2*np.pi*(3.4 if fast else .42)*t,.5)); x=np.sin(2*np.pi*np.cumsum(f)/SR); x=bp(sat(x+.3*np.sin(4*np.pi*np.cumsum(f)/SR),2.4),500,3800); e=np.ones_like(t) if near is None else np.interp(t/d,*near); put('fx',fade(x*e,.15,.25),at,g,pan=pan,hall=.35,room=.2)
def screech(at,d=.9,g=.3,pan=0):
    t=t_(d); f=1050-260*t/d+60*np.sin(2*np.pi*23*t); x=varisaw(f)*.5+varisaw(f*1.51)*.3; y=bp(x+noise(d)[:len(t)]*.7,800,3600); put('fx',y*np.sin(np.pi*np.clip(t/d,0,1))**.6,at,g,pan=pan,room=.35)
def crash(at,g=1,big=1):
    d=1.8;t=t_(d); m=sum(np.sin(2*np.pi*f*t+f)*np.exp(-t*q) for f,q in((183,9),(311,11),(527,13),(842,15),(1370,19),(2210,24))); y=sat((noise(d)*np.exp(-t*13)*1.4+m*.5+lp(noise(d),500)*np.exp(-t*6)*2)*big,1.7); put('fx',y,at,g*.75,room=.6,hall=.3)
    for i in range(26): 
        a=at+.08+rng.random()**1.6*1.1; f=rng.uniform(2600,8200); q=t_(.14); put('fx',np.sin(2*np.pi*f*q)*np.exp(-q*38),a,g*.09*rng.random(),pan=rng.uniform(-.8,.8),room=.6)
def blast(at,g=1):
    d=4.5;t=t_(d); x=np.stack([lp(noise(d),260,3)*np.exp(-t*1.25)*5+lp(noise(d),3200)*np.exp(-t*8)*1.6 for _ in range(2)]); s=np.sin(2*np.pi*np.cumsum(24+70*np.exp(-t*9))/SR)*np.exp(-t*1.5)*1.5; put('fx',sat(x*.7+s,1.7),at,g*1.05,hall=.45)
def wind(at,d,g=.3,shape=None):
    t=t_(d); e=(.6+.4*np.sin(2*np.pi*.23*t+1)*np.sin(2*np.pi*.11*t)) if shape is None else np.interp(t/d,*shape); x=np.stack([bp(noise(d),180,900)*e+bp(noise(d),900,2600)*e**2*.35 for _ in range(2)]); put('amb',x*np.clip(t/.4,0,1)*np.clip((d-t)/.35,0,1),at,g)
def rain(at,d,g=.2):
    t=t_(d); x=np.stack([hp(noise(d),1400)*.4+bp(noise(d),350,1300)*.35 for _ in range(2)]); put('amb',x*np.clip(t/.1,0,1)*np.clip((d-t)/.1,0,1),at,g)
# =====================================================================  the score
D=50 # D3, in the Phrygian mode (raga Bhairavi's flat second); dia() moves a figure to another step of the scale
SC=[0,1,3,5,7,8,10]
def dia(m,n):
    k=lambda v:SC.index(v%12)+7*(v//12)
    i=k(m)+k(n); return SC[i%7]+12*(i//7)
# --- dawn 0-12: tanpura, water, flute
for i,at in enumerate(np.arange(.2,12.6,.6)): put('lead',pluck([D-5,D,D,D-12][i%4],2.6,.35,.9),at,.16+.05*(at>4.8),pan=(-.4,.2,.4,0)[i%4],hall=.4)
t=t_(12.6); w=np.stack([bp(noise(12.6),300,1400)*(.35+.65*np.sin(2*np.pi*.42*t+k)**4) for k in(0,.7)]); put('amb',w*np.clip(t/1.2,0,1)*np.interp(t,[0,4.6,5.4,12.6],[1,1,.35,.12]),0,.10)
for k in(1.7,3.9): q=t_(.5); put('fx',lp(noise(.5),900)*np.sin(np.pi*q/.5)**2,k,.22,hall=.5)
for _ in range(16): 
    a=rng.uniform(4.9,11.4); q=t_(.09); f=rng.uniform(3200,5200); put('amb',np.sin(2*np.pi*np.cumsum(f+900*np.sin(2*np.pi*22*q))/SR)*np.sin(np.pi*q/.09),a,.018,pan=rng.uniform(-.9,.9),hall=.5)
flute([(1.0,1.5,74),(2.5,.45,75),(2.95,1.5,74),(4.8,.9,77),(5.7,.6,75),(6.3,.6,74),(6.9,1.6,72),(8.6,.5,70),(9.1,.5,72),(9.6,2.0,74)],.17)
pad(0,4.8,[D-12,D-5,D],.16,500,2.5); pad(4.8,3.6,[D-14,D-2,D+2,D+5],.24,900,.8,open_=.5); pad(8.4,3.6,[D-12,D-5,D,D+3,D+7],.30,1100,.5,open_=.9)
impact(4.8,.35); impact(8.4,.5); [put('drum',taiko(1),a,.55,hall=.4) for a in(4.8,8.4,10.2,10.8,11.4)]; [put('drum',taiko(.8,60),a,.45,hall=.3) for a in(11.55,11.7,11.85)]; riser(10.2,1.8,.8)
# --- the city 12-20.4: dhol groove
def dhol(at,bars,lvl=1,kind=0,upto=16):
    for b in range(bars):
        T=at+b*BAR
        for q in range(upto):
            s=T+q*.15+(.012 if q%2 else 0)
            if kind==0: k={0,3,6,8,11,14}; h={1,2,4,5,7,9,10,12,13,15}; acc={4,12}
            elif kind==1: k={0,3,8,10,11}; h={2,4,6,7,12,14,15}; acc={4,12}
            else: k={0,2,3,6,8,10,11,14}; h=set(range(16)); acc={4,12}
            if q in k: put('drum',dagga(1),s,(.62 if q in(0,8) else .46)*lvl,pan=-.12,room=.22)
            if q in h: put('drum',tilli(1,rng.uniform(415,445)),s,(.42 if q in acc else .2+.07*rng.random())*lvl,pan=.22,room=.3)
            if q%2==0: put('drum',shaker(1),s,.25*lvl,pan=.4)
        for q in(1,3): 
            if q*4<upto: put('drum',clap(1),T+q*B,.30*lvl,room=.5)
def riff(at,bars,g=.5,form=0,m=0):
    # D  D  Eb D | F  Eb D C
    pat=[(0,0),(.3,0),(.45,12),(.75,1),(.9,0),(1.2,3),(1.5,1),(1.65,0),(1.95,-2),(2.1,0)] if not form else [(0,0),(.15,0),(.45,0),(.6,1),(.9,3),(1.2,5),(1.5,3),(1.8,1),(2.1,-2)]
    for b in range(bars):
        for o,n in pat: put('lead',pluck(D+dia(m,n),.9,.85,1,bend=(1 if n==3 else 0)),at+b*BAR+o,g*.42,pan=-.25,room=.35,hall=.12)
impact(12,.7); dhol(12,3,.9); riff(12,3,.7)
for b in range(3): 
    for o,n in((0,0),(.9,0),(1.2,3),(1.8,1)): low(12+b*BAR+o,.55,D-12+n,.55)
    put('drum',manjira(1),12+b*BAR,.3,pan=.5,hall=.3)
# the added bars of city, in film time: the groove opens and the shehnai answers itself until the sun is on the ghat steps
EXTRA=True
for b in range(4):
    T=19.2+b*BAR; m=[0,3,1,0][b]; n=16 if b<3 else 8; dhol(T,1,.95,b%2,n)   # the drums leave with the cut to the ghat
    if b<3: riff(T,1,.68,b%2,m)
    put('drum',manjira(1),T,.3,pan=.5,hall=.3)
    for o,k in((0,0),(.9,0),(1.2,3),(1.8,1)): 
        if b<3 or o<1.2: low(T+o,.55,D-12+dia(m,k),.6)
    pad(T,2.3,[D-12+m,D-5,D,D+3],.16+.02*b,1200,.1,.5)
    for q in(0,2): 
        if b<3 or q<2: put('drum',taiko(.9,50),T+q*B,.32+.04*b,hall=.25)
reed([(19.2+a,d,m) for a,d,m in((.3,.3,74),(.6,.3,75),(.9,.9,77),(2.4,.45,79),(2.85,.15,77),(3.0,.6,75),(3.6,.9,74),(5.1,.3,77),(5.4,.3,79),(5.7,1.2,81),(7.2,.3,79),(7.5,.3,77),(7.8,.55,75))],.21)
q=t_(1.7); put('fx',sum(np.sin(2*np.pi*f*q) for f in(311,370,466))*np.clip(q/.05,0,1)*np.clip((1.7-q)/.4,0,1),12.05,.085,pan=-.3,hall=.8)   # the engine's horn, then its wheels over the joints
rum=t_(2.5); put('fx',lp(noise(2.5),240)*np.interp(rum,[0,1.9,2.4,2.5],[.25,1,.9,0]),12.0,.75,pan=-.25,room=.3)
for k in np.arange(12.5,14.3,.36): [put('fx',bp(noise(.05),300,1600)*np.exp(-t_(.05)*80),k+o,.30+.12*(k-12.5),pan=-.4,room=.4) for o in(0,.09)]
for a,n,g,p in((16.9,'horn_auto.wav',.16,-.4),(19.0,'horn_bike.wav',.2,-.4),(22.0,'horn_auto_2.wav',.2,.5),(23.2,'horn_auto.wav',.2,-.5),(25.5,'horn_bike.wav',.16,.3)): put('fx',rec(n),a,g,pan=p,room=.3)
engine('single.wav',18.9,1.4,1.1,1.4,.22,.5,-.2); engine('fortuner-diesel.wav',20.4,1.2,1.0,1.3,.24,0,0); pas(24.75,'mechanical-diesel.wav',.55,-1,1.5,1.05); engine('petrol.wav',25.2,1.25,1.1,1.35,.24,-.2,.2); engine('fortuner-diesel.wav',26.5,1.1,.9,1.7,.36,0,0,lambda u:.3+.7*u)
for a in(14.4,21.6,24.0,26.4): whoosh(a,.45,.35,-.6,.6)
for k,a in enumerate(np.arange(24.3,26.2,.3)): whoosh(a,.2,.24,*((-.9,-.5) if k%2 else (.5,.9)))   # the bridge's steel going by, member after member
# the ghat: water, one flute, a low string; then the empty road
q=t_(4.4); put('amb',np.stack([bp(noise(4.4),300,1400)*(.35+.65*np.sin(2*np.pi*.42*q+k)**4) for k in(0,.7)])*np.clip(q/.3,0,1)*np.clip((4.4-q)/1.8,0,1),27.6,.12)
flute([(27.8,.7,77),(28.5,.35,75),(28.85,1.3,74)],.19); pad(27.6,2.6,[D-12,D-5,D+2,D+5],.20,800,.3,.8)
for i,a in enumerate((27.6,28.2,28.8,29.4)): put('lead',pluck([D,D-5,D,D-12][i],2.8,.35,.9),a,.17,pan=(-.3,.3,.1,0)[i],hall=.5)
low(30.0,2.6,D-24,.55,2); put('drum',taiko(1,40,1.6),30.0,.6,hall=.5); put('drum',taiko(1,40,1.6),31.2,.7,hall=.5); wind(30.0,2.4,.14); siren(30.3,2.1,.028,([0,1],[.1,1]),.1); pad(30.0,2.3,[D-12,D-11],.16,420,1.4,.2,1)
# dusk: the lens comes down into Boring Road; the city hums, a wreck rattles towards the garage
impact(50.4,.45); pad(50.4,4.6,[D-14,D-7,D-2,D+2,D+5],.27,1000,.9,.7,.6); choir(51.6,3.0,[D-2,D+5],.07)
for i,a in enumerate(np.arange(50.7,55.0,.6)): put('lead',pluck([D-2,D+5,D-2,D-14][i%4],2.8,.35,.8),a,.15,pan=(-.4,.3,.1,0)[i%4],hall=.55)
flute([(51.0,.9,77),(51.9,.45,79),(52.35,1.2,77),(53.6,.4,75),(54.0,1.1,74)],.17)
for a,n,g,p in((51.7,'horn_auto.wav',.05,-.6),(52.9,'horn_auto_2.wav',.06,.5),(53.9,'horn_bike.wav',.08,-.3)): put('fx',rec(n),a,g,pan=p,hall=.7)
whoosh(53.4,2.6,.5,-.3,.3); engine('mechanical-diesel.wav',52.8,2.45,.85,1.0,.30,0,.2,lambda u:.05+.95*u**2)
for k in(52.8,54.0,54.6): put('drum',lp(dagga(1,50,30),200),k,.6)
for k in np.arange(54.0,55.1,.23): put('fx',bp(noise(.05),700,3000)*np.exp(-t_(.05)*70),k,.05+.16*(k-54),pan=.2,room=.5)
# rain on the Chauraha: thunder, wet tyres, a pulse that will not settle
th=t_(3.4); put('fx',np.stack([lp(noise(3.4),190,3)*4 for _ in range(2)])*np.exp(-th*1.2)*(.7+.3*np.sin(2*np.pi*3.1*th)**2)*np.clip(th/.03,0,1),62.4,.62,hall=.5)
rain(62.4,4.85,.17); pad(62.4,2.4,[D-12,D-11,D-5],.20,520,.5,.2,.8)
for k in range(8): low(62.4+k*.3,.24,D-24+(1 if k in(3,7) else 0),.42+.03*k,3); put('drum',tilli(1,410),62.55+k*.3,.10+.02*k,pan=(-.4,.4)[k%2],room=.6)
for a,s in((63.3,1),(64.4,1)): pas(a,'petrol.wav',.30,-s,1.3,1.1)
# the patrol: the black car goes by, the beacons come on
pas(66.05,'fortuner-diesel.wav',.8,-1,1.3,1.8); put('fx',bp(noise(.04),900,4200)*np.exp(-t_(.04)*90),66.1,.8,room=.3); siren(66.15,1.15,.13,([0,.15,1],[.2,1,1]),.2,True); engine('mechanical-diesel.wav',66.4,.85,1.2,2.0,.36,.2,-.1)
# the breath: wind, one string, nothing else
wind(78.0,2.6,.20); put('lead',pluck(D-12,3.4,.3,.9),78.55,.30,hall=.7); flute([(79.2,1.0,74)],.10)
EXTRA=False
reed([(16.8,.3,74),(17.1,.3,75),(17.4,.6,77),(18.0,.3,75),(18.3,.3,74),(18.6,.6,72)],.20)
for q in range(8): put('drum',tilli(1),19.2+q*.15,.2+.05*q,pan=.2,room=.4); put('drum',taiko(.8,58),19.2+q*.15,.12+.05*q)
# --- 20.4-21.6: everything stops
whoosh(20.4,.7,.6); revhit(21.6,1.2,1.2); siren(20.5,1.3,.05,([0,1],[.2,1]))
for k in(20.4,21.0): put('drum',taiko(1,40,1.4),k,.8,hall=.5)
# --- KAFILA 21.6-38.4 (7 bars): half-time stomp, braams, shehnai
K0=21.6
impact(K0,1.05); 
for b in range(7):
    T=K0+b*BAR; m=[0,0,-2,1,0,3,0][b]
    braam(T,D-12+m,2.3,.85 if b%2==0 else .62)
    dhol(T,1,.95 if b else .55,1 if b<2 else 2)
    put('drum',taiko(1.1,46),T,.95,hall=.3); put('drum',taiko(1,46),T+1.2,.8,hall=.3); put('drum',clap(1.3),T+1.2,.5,room=.7); put('drum',taiko(.8,62),T+2.1,.5); put('drum',taiko(.8,62),T+2.25,.5)
    for o,n,d in((0,0,.55),(.6,0,.25),(.9,0,.3),(1.35,1,.2),(1.5,0,.45),(1.95,-2,.2),(2.1,0,.28)): low(T+o,d,D-24+dia(m,n),1.0,4,slide=5 if o==0 else 0)
    riff(T,1,.62,b%2,m)
    for q in range(16): stab(T+q*.15,D+dia(m,[0,0,0,1,0,0,3,1,0,0,0,1,5,3,1,0][q]),.1,.20+.012*b)
S=K0+BAR   # the kafila theme
theme=[(0,.6,74),(.6,.3,75),(.9,.3,77),(1.2,.9,79),(2.1,.3,77),(2.4,.45,75),(2.85,.15,77),(3.0,.6,75),(3.6,.9,74),(4.8,.6,74),(5.4,.3,77),(5.7,.3,79),(6.0,.9,81),(6.9,.3,82),(7.2,.45,81),(7.65,.15,79),(7.8,.6,77),(8.4,1.1,79),(9.6,.3,81),(9.9,.3,79),(10.2,.3,77),(10.5,.3,75),(10.8,1.5,77),(12.3,.3,75),(12.6,1.6,74)]
reed([(S+a,d,m) for a,d,m in theme],.30); reed([(S+a,d,m-12) for a,d,m in theme],.15,.6)
choir(K0+4*BAR,4.8,[D,D+7,D+12],.22); choir(K0+6*BAR,2.4,[D,D+7,D+12],.24)
engine('fortuner-diesel.wav',K0,2.5,.9,1.25,.30,0,0,lambda u:.15+.6*u); siren(K0,3.6,.075,([0,.7,1],[.3,1,1]))
for a,s,n in((25.6,-1,'mechanical-diesel.wav'),(25.95,1,'fortuner-diesel.wav'),(26.3,-1,'fortuner-diesel.wav'),(26.65,1,'mechanical-diesel.wav')): pas(a,n,.62,s,1.1,1.6)
put('fx',rec('horn_truck_musical.wav'),25.25,.34,pan=.3,room=.4,hall=.2)
engine('fortuner-diesel.wav',27.0,2.4,1.35,1.55,.34); engine('fortuner-diesel.wav',30.6,1.8,1.3,1.6,.42,.3,-.1); engine('mechanical-diesel.wav',32.4,3.6,1.3,1.1,.24,0,0,lambda u:1-.7*u); siren(32.4,5.6,.05,([0,.3,1],[1,.8,.3]))
for a in(24.0,25.2,27.0,29.4,30.6,32.4,36.0): whoosh(a,.5,.5,rng.choice([-1,1])*.8,0)
riser(36.0,2.4,.9)
# --- six more bars of kafila, 50.4-64.8 in film time: the drums stop for the long lens, then everything at once into the night
RAW=True
K1=50.4; put('drum',taiko(1.1,40,2.0),K1,.95,hall=.6); put('drum',taiko(1,40,1.8),K1+1.2,.8,hall=.6); low(K1,2.3,D-24,.8,3,slide=5); wind(K1,2.3,.16)
siren(K1,2.3,.085,([0,1],[.35,1]),.15); siren(K1+.6,1.7,.05,([0,1],[.1,1]),-.5,True); engine('fortuner-diesel.wav',K1,2.35,.8,1.9,.34,0,0,lambda u:.15+.85*u**2)
reed([(K1+.3,.9,74),(K1+1.2,.3,75),(K1+1.5,.85,77)],.26); riser(K1+.9,1.45,1.1); revhit(K1+BAR,1.2,1.4)
for q in range(8): put('drum',tilli(1),K1+1.8+q*.075,.16+.05*q,pan=.2,room=.4)
K2=K1+BAR
for b in range(5):
    T=K2+b*BAR; m=[0,3,1,0,3][b]; last=b==4
    if b in(0,2): impact(T,1.1)
    braam(T,D-12+m,2.3,.8 if b in(0,2,4) else .6); dhol(T,1,1.05,2,16)
    for q in range(8): put('drum',taiko(1,48),T+q*.3,(.95 if q in(0,4) else .5),hall=.25)
    for q in(1,3): put('drum',clap(1.4),T+q*B,.55,room=.7)
    for q in range(4): put('drum',taiko(.8,64),T+1.8+q*.15,.38+.06*q)
    if b>=2:
        for q in range(16): low(T+q*.15,.13,D-24+m+(12 if q%4==3 else 0),.72,4)
    else:
        for o,n,d in((0,0,.55),(.6,0,.25),(.9,0,.3),(1.35,1,.2),(1.5,0,.45),(1.95,-2,.2),(2.1,0,.28)): low(T+o,d,D-24+dia(m,n),1.0,4,slide=5 if o==0 else 0)
    riff(T,1,.66,b%2,m)
    for q in range(16): stab(T+q*.15,D+(12 if b>=2 else 0)+dia(m,[0,0,0,1,0,0,3,1,0,0,5,1,7,5,3,1][q]),.1,.26+.015*b,2400)
    choir(T,2.3,[D+m,D+7,D+12,D+15],.20+.02*b); pad(T,2.3,[D+m,D+7,D+12,D+15],.20,2200,.03,.4); put('drum',manjira(1),T,.35,pan=.5,hall=.4)
high=[(0,.6,81),(.6,.3,82),(.9,.3,84),(1.2,.9,86),(2.1,.3,84),(2.4,.45,82),(2.85,.15,84),(3.0,.6,82),(3.6,.9,81),(4.8,.45,81),(5.25,.15,82),(5.4,.6,84),(6.0,.9,86),(6.9,.3,87),(7.2,.6,86),(7.8,.3,84),(8.1,.3,82),(8.4,1.1,81),(9.6,.3,82),(9.9,.3,84),(10.2,1.7,86)]
reed([(K2+a,d,m) for a,d,m in high],.27); reed([(K2+a,d,m-12) for a,d,m in high],.27,.8)
for a,g,q,n in((53.35,.8,1,'fortuner-diesel.wav'),(53.75,.5,-1,'mechanical-diesel.wav')): pas(a,n,g,q,1.0,1.7)
engine('fortuner-diesel.wav',54.0,1.2,1.5,1.9,.42,-.3,-.1); [whoosh(k,.2,.28,*((-.9,-.5) if i%2 else (.5,.9))) for i,k in enumerate(np.arange(55.3,56.9,.3))]
engine('fortuner-diesel.wav',55.2,2.3,1.3,1.7,.32); siren(57.6,7.0,.085,([0,.2,.7,1],[1,.6,.8,.2]),.25,True); siren(57.6,6.6,.06,([0,1],[1,.3]),-.4); engine('fortuner-diesel.wav',60.0,1.2,1.4,1.9,.40)
for a in(52.8,54.0,55.2,57.0,57.6,60.0,61.2,62.4): whoosh(a,.5,.55,rng.choice([-1,1])*.8,0)
put('fx',rec('horn_truck_musical.wav'),56.1,.22,pan=-.3,room=.4,hall=.3)
RAW=False
# --- GARAGE 38.4-48: the beat goes behind a wall
impact(38.4,.7); engine('mechanical-diesel.wav',38.4,1.9,1.0,.72,.30,.4,0,lambda u:1-.5*u)
for k in np.arange(38.5,40.1,.21): q=t_(.05); put('fx',bp(noise(.05),700,3000)*np.exp(-q*70),k+rng.uniform(-.03,.03),.35*rng.random()+.1,pan=.3,room=.5)   # a rattling wreck
for b in range(2):
    T=38.4+b*BAR; 
    for o in(0,.9,1.2,2.1): x=dagga(1); put('drum',lp(x,240),T+o,.8)
    low(T,1.0,D-24,.6); low(T+1.2,.8,D-23,.6)
q=t_(1.15); put('fx',bp(noise(1.15),500,4200)*(.35+.65*(signal.sawtooth(2*np.pi*17*q)*.5+.5)),40.2,.26,room=.6)   # shutter
put('drum',taiko(1.1,44),41.35,1.0,hall=.5); crash(41.35,.32,.8)
q=t_(2.0); put('fx',np.stack([hp(noise(2.0),2600),hp(noise(2.0),2600)])*np.clip(q/.05,0,1)*np.clip((2-q)/.6,0,1),41.4,.17,hall=.3)       # spray
for i,n in enumerate((62,65,69,74,77,81,86,89,93,98)): put('lead',pluck(n,1.2,.9,.2),41.5+i*.15,.22,pan=np.sin(i),hall=.8)
riser(41.7,1.5,.8); q=t_(1.0); put('fx',bp(noise(1.0),500,4200)*(.35+.65*(signal.sawtooth(2*np.pi*20*q)*.5+.5)),43.2,.22,room=.6)
impact(43.2,.8); braam(43.2,D-12,2.2,.7); put('fx',rec('fortuner-diesel-start.wav'),43.25,.5,room=.3); engine('fortuner-diesel.wav',44.1,1.6,1.0,2.0,.46,0,.4,lambda u:.5+.5*u)
dhol(43.2,1,.6,1)
for i in range(9): a=45.7+i*.15; put('drum',taiko(1,52+i*2,.8),a,.45+.035*i,hall=.2); stab(a,D+[0,0,1,3,5,7,8,10,12][i],.2,.5+.03*i,2600);
braam(45.6,D-14,2.3,.6); [put('drum',tilli(1),47.1+i*.075,.18+.03*i,room=.3) for i in range(12)]; riser(46.6,1.4,.8)
# --- CHASE 48-58.8
rain(48,10.8,.20); impact(48,.95); siren(48,7.8,.10,([0,.2,.5,1],[.6,1,.7,1]),-.2,False); siren(48.6,6.4,.05,None,.5,True)
for b in range(3):
    T=48+b*BAR; m=[0,1,3][b]; dhol(T,1,1.0,2); braam(T,D-12+m,1.8,.6)
    for q in range(8): put('drum',taiko(.9,50),T+q*.3,.42 if q%2 else .66)
    for q in(1,3): put('drum',clap(1.3),T+q*B,.45,room=.6)
    for q in range(16): stab(T+q*.15,D+12+dia(m,[0,1,0,3,0,1,0,5,0,1,0,7,5,3,1,0][q]),.09,.34,3000); low(T+q*.15,.13,D-24+m+(12 if q%4==3 else 0),.72,4)
for o,s in((48,0),(50.4,0)): engine('fortuner-diesel.wav',o,2.3,1.6,2.0,.32)
screech(49.3,.8,.20,-.3); screech(51.5,.7,.18,.4); crash(52.70,.66); screech(52.3,.6,.26); whoosh(53.4,.5,.6)
# the roll-over: time slows, the music drops out
crash(53.55,.95,1.3); low(53.6,2.0,D-26,.9,3,slide=12); t=t_(2.1); put('fx',bp(noise(2.1),120,700)*np.sin(np.pi*t/2.1),53.6,.5,hall=.4)
for k in(54.3,54.95,55.5): put('drum',taiko(.9,38,1.5),k,.6,hall=.5)
revhit(56.27,1.1,.75); blast(56.27,1.15); impact(56.27,.9); braam(56.3,D-14,2.6,.8); crash(56.4,.45)
q=t_(2.4); x=bp(noise(2.4),150,1400)*(.7+.3*np.sin(2*np.pi*9*q)); put('fx',x*np.exp(-q*.9),56.5,.4,hall=.3)
for i,a in enumerate((56.4,57.0,57.6,58.2)): put('drum',taiko(1.1,42,1.6),a,.8,hall=.4); choir(56.4,2.0,[D-2,D+5,D+10],.09)
# --- THE ROOF 58.8-67.2: wind, a heart, one flute
wind(58.7,3.8,.34); wind(62.3,4.95,.95,([0,.1,.35,.9,1],[.3,.45,1,1.25,.2]))
for k in(59.4,60.6,61.8): put('drum',lp(dagga(1,46,30),160),k,.85); put('drum',lp(dagga(1,42,25),140),k+.22,.6)
for i,a in enumerate((58.9,59.5,60.1,60.7,61.3)): put('lead',pluck([D-5,D,D,D-12][i%4],3,.3,.9),a,.17,hall=.6)
flute([(59.5,.8,74),(60.3,.4,77),(60.7,1.4,75)],.17)
whoosh(62.55,.9,1.0); low(62.6,2.6,D-26,.55,2,slide=14); pad(63.9,3.0,[D,D+7,D+12],.10,1500,2.4,.1,open_=1); riser(64.8,2.4,1.1); revhit(67.2,1.2,1.4)
for i in range(4): put('drum',lp(dagga(1,46,30),170),63.9+i*.6,.65)
# --- THE CANOPY 67.2-72, and the name
x=lp(noise(.5),1500)*np.exp(-t_(.5)*9); put('fx',x,67.15,1.0,room=.5); impact(67.2,1.1)
for b in range(2):
    T=67.2+b*BAR; m=[0,3][b]; dhol(T,1,1.0,2); braam(T,D-12+m,2.3,.55); choir(T,2.3,[D+m,D+7,D+12,D+15],.26)
    pad(T,2.3,[D+m,D+7,D+12,D+15,D+19],.36,2600,.03,.5)
    for q in range(4): put('drum',taiko(1.05,46),T+q*B,.75 if q%2==0 else .5,hall=.25)
    for q in(1,3): put('drum',clap(1.3),T+q*B,.5,room=.7)
    for o,n,d in((0,0,.55),(.6,0,.25),(.9,0,.3),(1.2,0,.55),(1.8,-2,.25),(2.1,0,.28)): low(T+o,d,D-24+dia(m,n),.95,3.5)
    riff(T,1,.6,1,m); put('drum',manjira(1),T,.4,pan=.5,hall=.4)
top=[(0,.6,81),(.6,.3,82),(.9,.3,84),(1.2,.9,86),(2.1,.3,84),(2.4,.45,82),(2.85,.15,84),(3.0,.6,82),(3.6,.6,81),(4.2,.3,79),(4.5,.3,77)]
reed([(67.2+a,d,m-0) for a,d,m in top],.25); reed([(67.2+a,d,m-12) for a,d,m in top],.24,.8)
wind(67.2,4.8,.12); riser(70.8,1.2,.7)
impact(72.0,1.25,5); braam(72.0,D-12,4.6,1.0); choir(72.0,3.4,[D,D+7,D+12,D+19],.30); pad(72.0,4.4,[D-12,D,D+7,D+12,D+16],.30,1700,.02,2.6); put('drum',taiko(1.3,40,2.6),72.0,1.1,hall=.6); put('drum',manjira(1),72.0,.5,hall=.6)
for k in(73.2,73.35,73.5,73.65): put('drum',dagga(1),k,.5,room=.3); put('drum',tilli(1),k,.25,room=.3)
put('drum',taiko(1.2,42,2.2),74.4,.95,hall=.5); impact(74.4,.5)
for i,a in enumerate((74.7,75.3,75.9,76.5,77.1)): put('lead',pluck([D+12,D+7,D,D-12,D][i],3.2,.4,.9),a,.17,pan=(-.3,.3,0,0,0)[i],hall=.6)
flute([(75.0,.7,74),(75.7,.35,75),(76.05,2.2,74)],.16)
# --- after the name: two beats of a heart on black, a starter motor, the lamps, a siren behind, cut (film time)
EXTRA=True
for a in(103.75,): put('drum',taiko(1.1,40,1.6),a,.8,hall=.5); put('fx',lp(noise(.3),500)*np.exp(-t_(.3)*18),a,.5)
put('fx',rec('fortuner-diesel-start.wav'),104.0,.75,room=.3); low(104.9,2.9,D-26,.6,2,slide=12)
impact(105.45,.95); siren(106.0,1.85,.13,([0,.3,1],[.3,.8,1]),.1,True); engine('fortuner-diesel.wav',105.5,2.3,.9,2.9,.6,0,.3,lambda u:.45+.55*u); riser(105.9,1.9,.9)
EXTRA=False
# ===================================================================== mix
def verb(x,d,tone,pre=.02,seed=0):
    r=np.random.default_rng(seed); n=int(d*SR); t=np.arange(n)/SR; out=[]
    for c in range(2):
        ir=r.standard_normal(n)*10**(-3*t/d); ir=lp(ir,tone)*.6+lp(ir,tone*.35)*.7; ir=hp(ir,140); ir/=np.sqrt(np.sum(ir**2)); ir=np.concatenate([np.zeros(int(pre*SR)),ir]); out.append(signal.fftconvolve(x[c],ir)[:x.shape[1]])
    return np.stack(out)
hall=verb(send['hall'],3.4,5200,.03,1)*.34; room=verb(send['room'],.8,6500,.008,2)*.30
duck=np.ones(N+SR*8)
from numpy import maximum
env=np.abs(bus['drum']).max(0); env=signal.lfilter([1-.9996],[1,-.9996],env); duck=1/(1+2.2*env)
music=bus['drum']*1.0+bus['bass']*duck*.95+(bus['pad']*.85+bus['lead'])*(.45+.55*duck)
mix=music+bus['fx']*.8+bus['amb']+hall*(.6+.4*duck)+room
# the breath before the kafila and the silence on the roof are real cuts, not fades
g=np.ones(mix.shape[1]); 
def gate(a,b,v):
    i,j=int(now_(a)*SR),int(now_(b)*SR); r=int(.012*SR); g[i:j]*=v; 
gate(66.95,67.19,.25); g[int(52.64*SR):int(52.79*SR)]*=.2
g=signal.filtfilt(*signal.butter(1,60,fs=SR),g); mix=mix*g
mix=np.stack([hp(c,26) for c in mix])[:,:N]
# balance: most people will hear this on a phone, so the weight sits in the drums' skin and not only below 80 Hz
def tilt(c):
    sub=lp(c,95); body=lp(c,420)-sub; mid=lp(c,2600)-lp(c,420); top=c-lp(c,2600); air=hp(c,6000)
    return sub*.36+body*.95+mid*2.05+top*2.3+air*.7
mix=np.stack([tilt(c) for c in mix])
pts=[(0,.42),(4.7,.42),(4.8,.62),(11.9,.7),(12,.92),(20.3,.95),(20.4,.7),(21.5,.8),(21.6,1.12),(38.3,1.12),(38.4,.82),(43.1,.8),(43.2,1.0),(47.9,1.02),(48,1.12),(53.5,1.12),(53.7,.85),(56.2,.7),(56.27,1.3),(58.6,.8),(58.8,.36),(62.4,.42),(66.9,.8),(67.2,1.2),(71.9,1.15),(72,1.25),(74,1.0),(80.4,.8)]
pts=sorted([(now_(a),v) for a,v in pts]+[(film(a),v) for a,v in[(27.55,.95),(27.7,.62),(31.1,.6),(50.5,.95),(50.9,.66),(55.1,.74),(61.0,1.2),(62.35,1.25),(62.5,.72),(64.8,.86),(77.95,.7),(78.15,.26),(80.3,.24)]]+[(50.45,.72),(52.6,.85),(52.8,1.22),(64.7,1.2)])
mix=mix*np.interp(np.arange(N)/SR,*zip(*pts))
mix/=np.percentile(np.abs(mix),99.7); 
mix=sat(mix*.72,1.2)
# slow levelling, then a look-ahead limiter
p=signal.fftconvolve((mix**2).mean(0),np.ones(int(.4*SR))/(.4*SR),'same'); r=np.sqrt(np.maximum(p,1e-9)); mix*=np.clip((.24/np.maximum(r,1e-4)),.5,1.35)**.18
from scipy.ndimage import maximum_filter1d, uniform_filter1d
pk=maximum_filter1d(np.abs(mix*1.02).max(0),int(.006*SR)); lim=np.minimum(1,.93/np.maximum(pk,1e-6)); lim=uniform_filter1d(maximum_filter1d(-lim,int(.004*SR))*-1,int(.004*SR)); mix=np.clip(mix*1.02*lim,-.95,.95)
LAST=film(107.98); mix[:,int(LAST*SR):]*=np.exp(-np.arange(N-int(LAST*SR))/SR*26)   # the last cut is a cut
wavfile.write(sys.argv[1],SR,(mix.T*32767).astype(np.int16)); print('peak',np.abs(mix).max(),'rms',np.sqrt((mix**2).mean()))
