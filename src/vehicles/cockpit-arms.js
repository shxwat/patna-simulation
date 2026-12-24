import * as THREE from 'three';

const boneName = (bone) => bone.name.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, '');
const headBone = /^(?:Neck\d*|Head.*|LeftEye|RightEye)$/;

// The base of the neck, and a measure of its width, in the pose the skin was bound in.
function neckBase(mesh) {
  const { bones, boneInverses } = mesh.skeleton;
  const [neck, left, right] = ['Neck', 'LeftArm', 'RightArm'].map((name) => bones.findIndex((bone) => boneName(bone) === name));
  if (Math.min(neck, left, right) < 0) return null;
  const joint = (i) => new THREE.Vector3().setFromMatrixPosition(boneInverses[i].clone().invert());
  return { neck, centre: joint(neck), radius: joint(left).distanceTo(joint(right)) * .22 };
}
// The driver from the collar down: what is left when he looks at himself. The throat in the open collar goes with the
// neck, or a strip of skin would lie across his chest.
function headless(mesh) {
  const source = mesh.geometry;
  const { skinIndex, skinWeight } = source.attributes;
  if (!skinIndex || !skinWeight) return null;
  const isHead = mesh.skeleton.bones.map(bone => headBone.test(boneName(bone)));
  const part = new Uint8Array(skinIndex.count), base = neckBase(mesh), p = new THREE.Vector3();
  for (let i = 0; i < part.length; i++) {
    let weight = 0;
    for (let slot = 0; slot < 4; slot++) if (isHead[skinIndex.getComponent(i, slot)]) weight += skinWeight.getComponent(i, slot);
    part[i] = weight < .5;
    if (!base) continue;
    p.fromBufferAttribute(source.attributes.position, i).applyMatrix4(mesh.bindMatrix).sub(base.centre).divideScalar(base.radius);
    if (p.z > 0 && p.y > -1.3 && Math.abs(p.x) < 1.05) part[i] = 0;
  }

  const index = source.index;
  const count = index?.count ?? part.length;
  const keep = [];
  for (let i = 0; i < count; i += 3) {
    const a = index ? index.getX(i) : i;
    const b = index ? index.getX(i + 1) : i + 1;
    const c = index ? index.getX(i + 2) : i + 2;
    if (part[a] && part[b] && part[c]) keep.push(a,b,c);
  }
  if (!keep.length) return null;
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(keep);
  hemSkin(geometry, mesh);
  return geometry;
}
// The skin is cut in pieces for its texture and their edges do not meet exactly: dark cracks ran round the wrists, this
// close to the eye. Each open edge of the arms gets a hem, two millimetres wide, that lies just under its neighbour.
const HEM = .0022, UNDER = .0011;
function hemSkin(geometry, { skeleton, bindMatrix }) {
  const { position, skinIndex, skinWeight } = geometry.attributes, index = geometry.index.array, n = position.count, edges = new Map();
  const arm = skeleton.bones.map((bone) => /^(?:Left|Right)(?:ForeArm|Hand)/.test(boneName(bone)));
  const onArm = (i) => [0, 1, 2, 3].reduce((sum, slot) => sum + (arm[skinIndex.getComponent(i, slot)] ? skinWeight.getComponent(i, slot) : 0), 0) > .5;
  for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = index[i + k], b = index[i + (k + 1) % 3], key = Math.min(a, b) * n + Math.max(a, b);
    edges.set(key, edges.has(key) ? null : [a, b, index[i + (k + 2) % 3]]);
  }
  const open = [...edges.values()].filter((edge) => edge && onArm(edge[0]) && onArm(edge[1]));
  if (!open.length) return;
  const source = [], place = [], triangles = Array.from(index), scale = 1 / bindMatrix.getMaxScaleOnAxis();
  const [a, b, c, along, out, normal] = Array.from({ length: 6 }, () => new THREE.Vector3());
  for (const [i, j, k] of open) {
    a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, j); c.fromBufferAttribute(position, k);
    along.subVectors(b, a).normalize(); normal.crossVectors(along, c.sub(a)).normalize(); out.crossVectors(along, normal);
    out.multiplyScalar(HEM * scale).addScaledVector(normal, -UNDER * scale);
    const at = n + source.length;
    source.push(i, j); place.push(...a.add(out).toArray(), ...b.add(out).toArray());
    triangles.push(i, at, at + 1, i, at + 1, j);
  }
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const size = attribute.itemSize, values = new attribute.array.constructor((n + source.length) * size);
    for (let i = 0; i < n + source.length; i++) for (let k = 0; k < size; k++) values[i * size + k] = attribute.array[(i < n ? i : source[i - n]) * size + k];
    if (name === 'position') values.set(place, n * size);
    geometry.setAttribute(name, new THREE.BufferAttribute(values, size, attribute.normalized));
  }
  geometry.setIndex(triangles);
}

// Closes the collar, where the neck was: a shallow dome in the cloth of the chest, carried by the neck.
function collar(mesh) {
  const { position, uv, uv1, skinIndex, skinWeight, tangent } = mesh.geometry.attributes, { bones } = mesh.skeleton, base = neckBase(mesh);
  if (!base) return null;
  const { neck, centre, radius } = base, p = new THREE.Vector3(), toMesh = mesh.bindMatrix.clone().invert();
  let chest = -1, front = -Infinity;
  for (let i = 0; i < position.count; i++) {
    let share = 0;
    for (let slot = 0; slot < 4; slot++) if (/^Spine2$/.test(boneName(bones[skinIndex.getComponent(i, slot)]))) share += skinWeight.getComponent(i, slot);
    if (share < .8) continue;
    p.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    if (p.z > front) { front = p.z; chest = i; }
  }
  if (chest < 0) return null;
  const geometry = new THREE.SphereGeometry(radius, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.5, .16, 1.5);
  geometry.translate(centre.x, centre.y - radius * 1.05, centre.z + radius * .6).applyMatrix4(toMesh);
  const n = geometry.attributes.position.count, fill = (size, values) => new THREE.Float32BufferAttribute(Array.from({ length: n }, () => values).flat(), size);
  geometry.setAttribute('uv', fill(2, [uv.getX(chest), uv.getY(chest)]));
  if (uv1) geometry.setAttribute('uv1', fill(2, [uv1.getX(chest), uv1.getY(chest)]));
  if (tangent) geometry.setAttribute('tangent', fill(4, [1, 0, 0, 1]));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(Array.from({ length: n }, () => [neck, 0, 0, 0]).flat(), 4));
  geometry.setAttribute('skinWeight', fill(4, [1, 0, 0, 0]));
  return geometry;
}

// The seated driver leans to the wheel, so his shoulders are level with the lens and just ahead of it. Seen from his own
// eyes they belong a hand's breadth lower and further back. This skeleton follows the driver's, sets the upper body back
// under the lens and bends the arms again, with the hands left where they hold the wheel.
const DROP = .28, BACK = .1, SINK = .08;   // and the lap that much, clear of the rim of a low wheel
const yields = { Spine: .25, Spine1: .55, Spine2: .85 };   // how far each part of the back goes along
const at = (matrix, target) => target.setFromMatrixPosition(matrix);
const v = Array.from({ length: 13 }, () => new THREE.Vector3());
const turn = new THREE.Quaternion(), about = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
class CockpitSkeleton extends THREE.Skeleton {
  constructor(source, root, camera) {
    super(source.bones.map(() => new THREE.Bone()), source.boneInverses);
    this.source = source; this.root = root; this.camera = camera;
    const names = source.bones.map(boneName), find = (name) => names.indexOf(name);
    const within = (bone, top) => { for (let b = bone; b?.isBone; b = b.parent) if (b === top) return true; return false; };
    this.share = names.map((name) => yields[name] ?? 0);
    source.bones.forEach((bone, i) => { if (!yields[names[i]] && within(bone, source.bones[find('Spine2')])) this.share[i] = 1; });
    this.lap = names.map((name) => +/^(?:Hips|(?:Left|Right)(?:UpLeg|Leg|Foot|Toe.*))$/.test(name));
    this.arms = ['Left', 'Right'].map((side) => {
      const [upper, lower, hand] = ['Arm', 'ForeArm', 'Hand'].map((part) => find(side + part));
      if (upper < 0 || lower < 0 || hand < 0) return null;
      const chain = [[], [], []];
      source.bones.forEach((bone, i) => {
        const part = within(bone, source.bones[hand]) ? 2 : within(bone, source.bones[lower]) ? 1 : within(bone, source.bones[upper]) ? 0 : -1;
        if (part >= 0) chain[part].push(i);
      });
      return { upper, lower, hand, chain };
    });
  }
  swing(list, from, to, pivot, moved) {
    turn.setFromUnitVectors(from.normalize(), to.normalize());
    about.compose(moved, turn, one).multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    for (const i of list) this.bones[i].matrixWorld.multiplyMatrices(about, this.source.bones[i].matrixWorld);
  }
  update() {
    const { bones } = this.source, [left, right] = this.arms || [];
    if (left && right) {
      const [shift, up, ahead, s, e, w, s2, e2, a, b, c, d, across] = v;
      this.root.matrixWorld.extractBasis(across, up, ahead); across.normalize(); up.normalize(); ahead.normalize();
      shift.copy(this.camera.position).addScaledVector(up, -DROP).addScaledVector(ahead, -BACK)
        .sub(at(bones[left.upper].matrixWorld, a).add(at(bones[right.upper].matrixWorld, b)).multiplyScalar(.5));
      const down = Math.min(0, shift.dot(up)), back = Math.min(0, shift.dot(ahead));
      shift.set(0, 0, 0).addScaledVector(up, down).addScaledVector(ahead, back);
      // no further back than the arms are long: in a hard turn he leans to the wheel, but stays below the lens
      for (const { upper, lower, hand } of [left, right]) {
        at(bones[upper].matrixWorld, s); at(bones[lower].matrixWorld, e); at(bones[hand].matrixWorld, w);
        const reach = (s.distanceTo(e) + e.distanceTo(w)) * 1.06;
        for (let i = 0; i < 8 && s2.copy(s).add(shift).distanceTo(w) > reach; i++) shift.addScaledVector(ahead, .025);
      }
      bones.forEach((bone, i) => {
        const own = this.bones[i].matrixWorld.copy(bone.matrixWorld), share = this.share[i], lap = this.lap[i] * SINK;
        own.elements[12] += shift.x * share - up.x * lap;
        own.elements[13] += shift.y * share - up.y * lap;
        own.elements[14] += shift.z * share - up.z * lap;
      });
      for (const { upper, lower, hand, chain } of [left, right]) {
        at(bones[upper].matrixWorld, s); at(bones[lower].matrixWorld, e); at(bones[hand].matrixWorld, w);
        const long = s.distanceTo(e), fore = e.distanceTo(w);
        s2.copy(s).add(shift);
        const line = c.copy(w).sub(s2), span = line.length(); line.divideScalar(span);
        const along = THREE.MathUtils.clamp((long * long - fore * fore + span * span) / (2 * span), -long, long);
        // the elbow keeps to its side, but hangs, and stays clear of the door in a narrow car; over wide bars it points out
        const side = upper === left.upper ? 1 : -1, wide = THREE.MathUtils.smoothstep(line.dot(across) * side * span, .04, .16);
        const bend = d.copy(e).sub(s2).normalize().addScaledVector(up, -.6).addScaledVector(across, side * (wide * 1.1 - .6)); bend.addScaledVector(line, -bend.dot(line)).normalize();
        e2.copy(s2).addScaledVector(line, along).addScaledVector(bend, Math.sqrt(Math.max(0, long * long - along * along)));
        this.swing(chain[0], a.copy(e).sub(s), b.copy(e2).sub(s2), s, s2);
        this.swing(chain[1], a.copy(w).sub(e), b.copy(w).sub(e2), e, e2);
        for (const i of chain[2]) this.bones[i].matrixWorld.copy(bones[i].matrixWorld);
      }
    } else bones.forEach((bone, i) => this.bones[i].matrixWorld.copy(bone.matrixWorld));
    super.update();
  }
}

// This view uses the same skeleton and wheel IK as the third-person driver.
// Head and neck are left out, which keeps them out of the camera.
export class CockpitArms {
  constructor(avatar, camera) {
    this.group = new THREE.Group();
    this.group.name = 'Cockpit driver arms';
    this.group.userData.noReflect = true;
    this.parts = [];
    const skeletons = new Map();
    for (const source of avatar.meshes) {
      if (!source.isSkinnedMesh) continue;
      const body = headless(source);
      if (!body) continue;
      if (!skeletons.has(source.skeleton)) skeletons.set(source.skeleton, new CockpitSkeleton(source.skeleton, avatar.root, camera));
      for (const geometry of [body, this.collared ? null : collar(source)]) {
        if (!geometry) continue;
        this.collared = geometry !== body;
        const mesh = new THREE.SkinnedMesh(geometry, source.material);
        mesh.bindMode = source.bindMode;
        mesh.bind(skeletons.get(source.skeleton), source.bindMatrix);
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        this.parts.push({ source, mesh });
      }
    }
    avatar.root.parent.add(this.group);
  }

  show(visible) {
    this.group.visible = visible;
    if (!visible) return;
    for (const { source, mesh } of this.parts) {
      source.updateWorldMatrix(true, false);
      mesh.matrix.copy(source.matrixWorld);
      mesh.matrixWorldNeedsUpdate = true;
    }
  }
}
