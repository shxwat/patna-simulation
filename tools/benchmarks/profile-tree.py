import json,sys
p=json.load(open(sys.argv[1])); root=sys.argv[2]; mn=float(sys.argv[3]); depth=int(sys.argv[4])
nodes={n['id']:n for n in p['nodes']}
selfms={}
for i,s in enumerate(p['samples']):
    d=p['timeDeltas'][i+1] if i+1<len(p['samples']) else 0
    selfms[s]=selfms.get(s,0)+d/1000
sys.setrecursionlimit(100000)
def lab(n): f=n['callFrame'];return f"{f['functionName'] or '(anon)'} {f['url'].split('/')[-1]}:{f['lineNumber']+1}"
def merge(ids):
    g={}
    for i in ids: g.setdefault(lab(nodes[i]),[]).append(i)
    return g
def tot(i,m={}):
    if i not in m: m[i]=selfms.get(i,0)+sum(tot(c) for c in nodes[i].get('children',[]))
    return m[i]
def show(ids,d):
    if d>depth:return
    g=merge([c for i in ids for c in nodes[i].get('children',[])])
    for l,x in sorted(g.items(),key=lambda kv:-sum(map(tot,kv[1]))):
        t=sum(map(tot,x))
        if t<mn:break
        print('  '*d+f"{t:6.0f} (self {sum(selfms.get(i,0) for i in x):.0f}) {l}"); show(x,d+1)
r=[i for i,n in nodes.items() if lab(n).startswith(root)]
print(root,sum(map(tot,r)),'self',sum(selfms.get(i,0) for i in r)); show(r,1)
