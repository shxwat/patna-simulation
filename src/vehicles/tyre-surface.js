// One tyre for every vehicle: tread blocks and drainage grooves, shoulder lugs, a ribbed sidewall with moulded
// lettering, and road dust. The source models bring anything from polished black plastic to light grey rubber.
//
// Drawn in the fragment shader from the place on the wheel, so it costs no texture and turns with the rubber.
// vWheel = (metres along the axle from the hub, y and z over the outer radius, axle part of the normal).
// The maker's name is invented.
import * as THREE from 'three';

const SURFACE = `
varying vec4 vWheel;
const int TYRE_TEXT[22] = int[22](0xE9E888,0x699F99,0xE44444,0x699F99,0x88888F,0xE4444E,0xE9E888,0x999996,0xE44444,0xE9EA99,0x699F99,
  0x69248F,0x4C444E,0xF8E196,0x122448,0xF12444,0xF8E196,0,0xE9EA99,0x4C444E,0xF8E196,0);
float tyreBit(int glyph, ivec2 p){ return p.x<0||p.x>3||p.y<0||p.y>5 ? 0. : float((glyph>>(23-p.y*4-p.x))&1); }
float tyreText(float turn, float up){
  // the name over the top of the wheel, the size across from it: capitals .078 r high
  float half_=mod(turn+1.5708,6.28318)<3.14159?0.:1.;
  float u=(mod(turn+1.5708,3.14159)-1.5708)/.076+5.5, v=(.893-up)/.078*6.;
  if(u<0.||u>=11.||v<-.5||v>6.5) return 0.;
  int glyph=TYRE_TEXT[int(u)+int(half_)*11];
  vec2 p=vec2(fract(u)*5.-.5,v)-.5, f=fract(p); ivec2 i=ivec2(floor(p));
  float a=mix(mix(tyreBit(glyph,i),tyreBit(glyph,i+ivec2(1,0)),f.x),mix(tyreBit(glyph,i+ivec2(0,1)),tyreBit(glyph,i+ivec2(1,1)),f.x),f.y);
  return smoothstep(.3,.62,a);
}
float tyreCut(float d, float w, float e){ return 1.-smoothstep(w-e,w+e,abs(d)); }
// x = height in metres, y = how deep in a groove, z = lettering
vec3 tyreRelief(vec4 w, float e){
  float r=length(w.yz), out_=w.w<0.?-1.:1., turn=atan(-out_*w.z,w.y), a=abs(w.x), side=smoothstep(.5,.78,abs(w.w));
  float spin=atan(w.z,w.y)/6.28318;
  float lug=abs(fract(spin*58.+(w.x>0.?.5:0.)+a*3.)-.5), rib=abs(fract(spin*76.+w.x*9.)-.5);
  float re=e*1.6;                                  // the same softness, as a share of one pitch (about 3 cm)
  float cut=max(tyreCut(a-.021,.0042,e),tyreCut(a-.056,.0046,e));
  float lateral=a>.056?1.-smoothstep(.13-re*14.,.13+re*14.,lug):a>.021?1.-smoothstep(.075-re*14.,.075+re*14.,rib):(1.-smoothstep(.03-re*14.,.03+re*14.,rib))*.6;
  float tread=max(cut,lateral);
  // round the shoulder the lugs run out over the wall
  float wall=smoothstep(.925,.95,r)*(1.-smoothstep(.13-re*14.,.13+re*14.,lug))*.8;
  float band=smoothstep(.0035+e,.0035-e,abs(r-.915))+smoothstep(.005+e,.005-e,abs(r-.735))*.9+smoothstep(.0025+e,.0025-e,abs(r-.785))*.6;
  float knurl=step(.918,r)*step(r,.94)*(.5+.5*sin(spin*6.28318*210.));
  float text=tyreText(turn,r)*side;
  float bulge=band*.0011+knurl*.0005+text*.0011;
  return vec3(mix(-tread*.0055,bulge-wall*.0042,side),mix(tread,wall,side),text);
}`;

const COLOUR = `
  float tyreR=length(vWheel.yz), tyreE=clamp(length(fwidth(vViewPosition))*.6,.0006,.02);
  float vTyre=TYRE_ZONE;
  float tyreNear=1.-smoothstep(.0035,.011,tyreE);
  vec3 tyreAt=vTyre>0.?tyreRelief(vWheel,min(tyreE,.004)):vec3(0.);
  if(vTyre>0.){
    float dust=.5+.5*sin(vWheel.y*7.+vWheel.x*31.)*sin(vWheel.z*6.+1.7);
    float side=smoothstep(.5,.78,abs(vWheel.w));
    vec3 rubber=min(diffuseColor.rgb,vec3(.018))*.6+vec3(.0050,.0052,.0055);
    // the tread is scuffed grey by the road, the wall keeps a film of pale dust, the grooves stay dark
    rubber+=mix(vec3(.0082,.0082,.0082),vec3(.0044,.0042,.0039)*(.35+dust),side);
    rubber*=1.-mix(.34,.72,tyreNear)*tyreAt.y*mix(.42,1.,tyreNear);
    rubber+=tyreAt.z*tyreNear*vec3(.012,.012,.012);
    diffuseColor.rgb=mix(diffuseColor.rgb,rubber,vTyre);
  }`;

const NORMAL = `#include <normal_fragment_maps>
  if(vTyre>.01&&tyreNear>.01){
    vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition), rx=cross(py,normal), ry=cross(normal,px);
    float det=dot(px,rx)*faceDirection;
    vec3 grad=sign(det)*(dFdx(tyreAt.x)*rx+dFdy(tyreAt.x)*ry);
    // a cut wall cannot be steeper than the light can show
    float most=abs(det)*1.3, size=length(grad); if(size>most) grad*=most/size;
    normal=normalize(abs(det)*normal-grad*vTyre*tyreNear);
  }`;

// zone: GLSL for how far this fragment is rubber (0 to 1); from: GLSL for vWheel, from the mesh's own attributes
export function tyreSurface(shader, attributes, from, zone) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${attributes}\nvarying vec4 vWheel;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvWheel = ${from};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${SURFACE}`)
    .replace('#include <color_fragment>', `#include <color_fragment>\n${COLOUR.replace('TYRE_ZONE', zone)}`)
    .replace('#include <normal_fragment_begin>', 'roughnessFactor = mix(roughnessFactor, .84, vTyre); metalnessFactor = mix(metalnessFactor, 0., vTyre);\n#include <normal_fragment_begin>')
    .replace('#include <normal_fragment_maps>', NORMAL);
}

const RUBBER = /tire|tyre|rubber|sidewall|tread/i, OTHER = /rim|brake|disc|chrome|chassis|alloy|cap|hub|steel|spoke|glass/i;
const geometries = new WeakMap(), materials = new WeakMap();

// A wheel mesh of a drivable car: `toWheel` takes its vertices to the wheel's own space (hub at 0, axle along x).
export function dressTyre(mesh, toWheel, radius) {
  const source = mesh.material, name = source.name || '';
  if (!source.isMeshStandardMaterial || source.transparent || !RUBBER.test(name) && OTHER.test(name)) return;
  const geometry = mesh.geometry, position = geometry.attributes.position;
  if (!position || !geometry.attributes.normal) return;
  const key = toWheel.elements.map((v) => v.toFixed(3)).join() + radius.toFixed(3);
  if (!geometries.has(geometry)) geometries.set(geometry, new Map());
  const made = geometries.get(geometry);
  if (!made.has(key)) {
    const at = new Float32Array(position.count * 4), p = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(toWheel);
    let most = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(toWheel);
      at[i * 4] = p.x; at[i * 4 + 1] = p.y / radius; at[i * 4 + 2] = p.z / radius;
      most = Math.max(most, Math.hypot(p.y, p.z) / radius);
      at[i * 4 + 3] = p.fromBufferAttribute(geometry.attributes.normal, i).applyMatrix3(turn).normalize().x;
    }
    // the attributes themselves are shared, only the place on the wheel is added
    let dressed = null;
    if (most > .7) {
      dressed = new THREE.BufferGeometry();
      for (const [id, attribute] of Object.entries(geometry.attributes)) dressed.setAttribute(id, attribute);
      dressed.setAttribute('wheelAt', new THREE.BufferAttribute(at, 4));
      dressed.setIndex(geometry.index);
      for (const g of geometry.groups) dressed.addGroup(g.start, g.count, g.materialIndex);
      dressed.morphAttributes = geometry.morphAttributes;
      dressed.boundingBox = geometry.boundingBox; dressed.boundingSphere = geometry.boundingSphere;
      dressed.name = geometry.name; dressed.userData = geometry.userData;
    }
    made.set(key, dressed);
  }
  const dressed = made.get(key);
  if (!dressed) return;
  if (!materials.has(source)) {
    const rubber = RUBBER.test(name), material = source.clone(), before = source.onBeforeCompile, beforeKey = source.customProgramCacheKey();
    material.onBeforeCompile = function (shader, renderer) {
      before.call(this, shader, renderer);
      // A material that is rubber through and through; or the dark ring round an alloy of whatever colour.
      tyreSurface(shader, 'attribute vec4 wheelAt;', 'wheelAt',
        rubber ? 'smoothstep(.5,.54,tyreR)' : 'smoothstep(.70,.735,tyreR)*(1.-smoothstep(.09,.2,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)))*(1.-smoothstep(.8,.84,tyreR)))');
    };
    material.customProgramCacheKey = () => beforeKey + (rubber ? '|tyre' : '|tyre-ring');
    materials.set(source, material);
  }
  mesh.geometry = dressed;
  mesh.material = materials.get(source);
}

// ---------- the tyres of the source models themselves ----------
// Fortuner and Scorpio N come with a tread band and a separate disc for the wall, and daylight between the two:
// [share of the radius where the rim ends]. They get one closed tyre over both.
const OPEN = { Fortuner: .75, Scorpio: .735 };
const RUBBER_BLACK = new THREE.MeshStandardMaterial({ name: 'tyre_rubber', color: 0x232424, roughness: .86, metalness: 0 });
const closed = new Map();
function closedTyre(rim) {
  if (!closed.has(rim)) {
    const half = [[rim - .03, .36], [rim + .005, .478], [rim + .05, .5], [.88, .492], [.945, .44], [.982, .345], [.999, .2], [1.003, .07]];
    const profile = [...half.map(([r, x]) => new THREE.Vector2(r, -x)), ...half.slice().reverse().map(([r, x]) => new THREE.Vector2(r, x))];
    closed.set(rim, new THREE.LatheGeometry(profile, 40).rotateZ(-Math.PI / 2));
  }
  return closed.get(rim);
}

// Eight of the Indian cars were exported with their tyres inside out: only the far inner wall was drawn.
function turnOut(mesh) {
  const g = mesh.geometry, position = g.attributes.position, normal = g.attributes.normal, index = g.index;
  if (!g.boundingBox) g.computeBoundingBox();
  const hub = g.boundingBox.getCenter(new THREE.Vector3()), [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3()), n = index ? index.count : position.count;
  let volume = 0;
  for (let i = 0; i < n; i += 3) {
    [a, b, c].forEach((p, k) => p.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).sub(hub));
    volume += a.dot(b.cross(c));
  }
  if (volume >= 0) return;
  const flipped = g.clone();
  if (index) for (let i = 0; i < n; i += 3) { const q = flipped.index.getX(i); flipped.index.setX(i, flipped.index.getX(i + 1)); flipped.index.setX(i + 1, q); }
  else flipped.setIndex(Array.from({ length: n }, (_, i) => i % 3 === 0 ? i + 1 : i % 3 === 1 ? i - 1 : i));
  if (normal) for (let i = 0; i < normal.count; i++) flipped.attributes.normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i));
  mesh.geometry = flipped;
}

// On a freshly loaded model, near and far version alike; partName gives a mesh its wheel ('wheel0' to 'wheel3').
export function mendTyres(node, id, partName) {
  node.updateMatrixWorld(true);
  const wheels = new Map(), alloys = new Map();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const key = partName(o, node);
    if (!/^wheel\d/.test(key)) return;
    if (o.material.name === 'tyre_rubber') turnOut(o);
    // the Innova's alloys are finished like its rubber
    if (id === 'Innova' && /shader59$/.test(o.material.name) && !o.material.userData.alloy) {
      if (!alloys.has(o.material)) alloys.set(o.material, Object.assign(o.material.clone(), { roughness: .32, metalness: .55, color: new THREE.Color(0x85888b) }));
      o.material = alloys.get(o.material);
    }
    if (OPEN[id]) (wheels.get(key) || wheels.set(key, new THREE.Box3()).get(key)).expandByObject(o, true);
  });
  const back = new THREE.Matrix4().copy(node.matrixWorld).invert();
  for (const [key, box] of wheels) {
    box.applyMatrix4(back);
    const size = box.getSize(new THREE.Vector3()), tyre = new THREE.Mesh(closedTyre(OPEN[id]), RUBBER_BLACK);
    tyre.name = key + '_tyre';
    box.getCenter(tyre.position);
    tyre.scale.set(size.x, size.y / 2, size.y / 2);
    node.add(tyre);
  }
}
