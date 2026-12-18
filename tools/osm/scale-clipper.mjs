// Offline candidate builds only. clipper-lib 6 inserts each minimum into
// a sorted linked list, then inserts that already sorted list point by point
// into another one. Batch the first sort and append the initial scanlines.
// Preserve newest-first equal heights and the normal scanline update logic.
export function batchMinima(lib) {
  const proto=lib.Clipper.prototype;
  const reset=proto.Reset;
  proto.InsertLocalMinima=function(node) {
    node.Next=this.m_MinimaList;
    this.m_MinimaList=node;
  };
  proto.Reset=function() {
    const nodes=[];
    for(let n=this.m_MinimaList;n;n=n.Next) nodes.push(n);
    nodes.sort((a,b)=>b.Y-a.Y);
    this.m_MinimaList=nodes[0] ?? null;
    for(let i=0;i<nodes.length;i++) nodes[i].Next=nodes[i+1] ?? null;
    let tail=null;
    this.InsertScanbeam=function(Y) {
      if(tail && tail.Y===Y) return;
      const scan={Y,Next:null};
      if(tail) tail.Next=scan;
      else this.m_Scanbeam=scan;
      tail=scan;
    };
    try {reset.call(this);} finally {delete this.InsertScanbeam;}
  };
}
