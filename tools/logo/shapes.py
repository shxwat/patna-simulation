# PATNA hangs from its road like Hindi letters hang from their line. Units: letters 105 high, y down.
import json, math
def dome(cx, base, w, h):   # Golghar: a wide beehive with its flat crown, as a doorway open at the base
    pts=[]
    n=40
    for i in range(n+1):
        a=math.pi-math.pi*i/n; c=math.cos(a)
        pts.append((cx+w/2*math.copysign(abs(c)**.9,c), base-h*max(0,math.sin(a))**.86))
    left=[p for p in pts if p[0]<cx-3.6]; right=[p for p in pts if p[0]>cx+3.6]
    top=base-h
    return left+[(cx-3.6,top+.3),(cx-3.6,top-4.2),(cx+3.6,top-4.2),(cx+3.6,top+.3)]+right
def stair(cx, base, w, h):   # the stair that winds up its side
    f=lambda t:(cx-w*.5*.80+w*.62*t, base-h*(.06+.80*t**.82)); up=[];dn=[]
    for i in range(15):
        t=i/14; x,y=f(t); up.append((x-1.0,y-1.6)); dn.append((x+1.0,y+1.6))
    return up+dn[::-1]
T0,B=27,146
def P(x): return [[(x,T0),(x+72,T0),(x+87,T0+15),(x+87,T0+64),(x+72,T0+79),(x+33,T0+79),(x+33,B),(x,B)],[(x+33,T0+25),(x+55,T0+25),(x+55,T0+54),(x+33,T0+54)]]
AW=118
def A(x):
    d=dome(x+AW/2,B,52,45)
    return [[(x+27,T0),(x+AW-27,T0),(x+AW,B)]+d[::-1]+[(x,B)]]
def N(x): return [[(x,T0),(x+35,T0),(x+64,T0+66),(x+64,T0),(x+96,T0),(x+96,B),(x+61,B),(x+32,T0+54),(x+32,B),(x,B)]]
g=7
x=0; out={}
out['P']=P(x); x+=87+g-13
xa1=x; out['A1']=A(x); x+=AW+g+1
tx=x+17        # pier of the road
tl=x-0
x=tx+18+g+13
out['N']=N(x); x+=96+g-2
out['A2']=A(x); x+=AW
W=x
out['stair1']=[stair(xa1+AW/2,B,52,45)]; out['stair2']=[stair(W-AW/2,B,52,45)]
L,R=-30,W+30
# the road and its pier are one piece: the T of the name
h=9
road=[(L,0),(R+8,0),(R,20),(tx+18+h,20),(tx+18,20+h),(tx+18,B),(tx-18,B),(tx-18,20+h),(tx-18-h,20),(L-8,20)]
out['road']=[road]
# SIMULATION in the same hand: blocks with cut corners
def small(ch,w,H=33,s=9.6,c=5):
    m=H/2; q=s/2
    if ch=='I': return [[(0,0),(s,0),(s,H),(0,H)]],s
    if ch=='L': return [[(0,0),(s,0),(s,H-s*.9),(w-3,H-s*.9),(w-3,H),(0,H)]],w-3
    if ch=='T': return [[(0,0),(w,0),(w,s*.9),(w/2+q,s*.9),(w/2+q,H),(w/2-q,H),(w/2-q,s*.9),(0,s*.9)]],w
    if ch=='U': return [[(0,0),(s,0),(s,H-s*.9),(w-s,H-s*.9),(w-s,0),(w,0),(w,H-c),(w-c,H),(c,H),(0,H-c)]],w
    if ch=='O': return [[(c,0),(w-c,0),(w,c),(w,H-c),(w-c,H),(c,H),(0,H-c),(0,c)],[(s,s*.9),(w-s,s*.9),(w-s,H-s*.9),(s,H-s*.9)]],w
    if ch=='N': return [[(0,0),(s+1,0),(w-s,H*.52),(w-s,0),(w,0),(w,H),(w-s-1,H),(s,H*.48),(s,H),(0,H)]],w
    if ch=='M': W=w+8; return [[(0,0),(s+2,0),(W/2,H*.42),(W-s-2,0),(W,0),(W,H),(W-s,H),(W-s,H*.42),(W/2+2.4,H*.76),(W/2-2.4,H*.76),(s,H*.42),(s,H),(0,H)]],W
    if ch=='A': W=w+3; return [[(7,0),(W-7,0),(W,H),(W-s-.6,H),(W-s-1.9,H*.80),(s+1.9,H*.80),(s+.6,H),(0,H)],[(W/2-2.6,H*.27),(W/2+2.6,H*.27),(W/2+4.4,H*.57),(W/2-4.4,H*.57)]],W
    if ch=='S':
        k=s*.86; r=(H-3*k)/2
        return [[(c,0),(w,0),(w,k),(s,k),(s,k+r),(w-c,k+r),(w,k+r+c),(w,H-c),(w-c,H),(0,H),(0,H-k),(w-s,H-k),(w-s,H-k-r),(c,H-k-r),(0,H-k-r-c),(0,c)]],w
word='SIMULATION'; g_=[small(ch,28) for ch in word]; gap=(W-sum(w for _,w in g_))/(len(word)-1); sx=0; sm=[]
for polys,w in g_:
    sm.append([[(sx+a,B+15+b) for a,b in p] for p in polys]); sx+=w+gap
out['small']=[p for l in sm for p in l]
json.dump({'W':W,'shapes':out,'small':sm},open('shapes.json','w'))
def path(polys): return ' '.join('M'+'L'.join(f'{a:.2f} {b:.2f}' for a,b in p)+'Z' for p in polys)
print(W)
paths={k:path(v) for k,v in out.items()}
# lane dashes knocked out of the road
d=[]; n=9; span=(R-L); 
for i in range(n):
    cx=L+span*(i+.5)/n; d.append(f'M{cx-13:.1f} 8.2L{cx+14.5:.1f} 8.2L{cx+13:.1f} 11.8L{cx-14.5:.1f} 11.8Z')
paths['dash']=' '.join(d)
json.dump(paths,open('paths.json','w'))
