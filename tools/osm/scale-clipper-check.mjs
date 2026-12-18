import assert from 'node:assert/strict';
import lib from 'clipper-lib';
import {batchMinima} from './scale-clipper.mjs';
const paths=Array.from({length:500},(_,i)=>{
  const X=(i%25)*85, Y=Math.floor(i/25)*65;
  return [{X,Y},{X:X+80,Y},{X:X+94,Y:Y+75},{X:X-12,Y:Y+55}];
});
function result(){
  const shapes=[];
  for(const delta of [-4,9]) {
    const co=new lib.ClipperOffset(2,.12);
    co.AddPaths(paths,lib.JoinType.jtRound,lib.EndType.etClosedPolygon);
    const out=[];
    co.Execute(out,delta);
    shapes.push(out);
  }
  for(const op of Object.values(lib.ClipType)) {
    const c=new lib.Clipper(),out=[];
    c.AddPaths(paths.slice(0,255),lib.PolyType.ptSubject,true);
    c.AddPaths(paths.slice(245),lib.PolyType.ptClip,true);
    c.Execute(op,out,lib.PolyFillType.pftNonZero,lib.PolyFillType.pftNonZero);
    shapes.push(out);
  }
  return shapes;
}
const before=result();
batchMinima(lib);
assert.deepEqual(result(),before);
console.log('PASS: identical polygon offsets and boolean operations');
