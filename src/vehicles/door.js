import * as THREE from 'three';

const { clamp } = THREE.MathUtils;
const OPEN = 1.01;
const rotationAxis = new THREE.Vector3(0,1,0);
const normal = new THREE.Vector3();

// Low-detail cabins have a single lining box spanning both doors. Their
// side labels are reversed on some models, so use the actual hinge side.
// Shorten only the clone's transform. The shared traffic mesh stays intact.
export function fitDoorLinings(root, doors) {
  root.traverse(mesh => {
    if (!mesh.isMesh || !/_lining_wall_/.test(mesh.name)) return;
    const geometry = mesh.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const side = Math.sign(mesh.position.x + (min.x + max.x) * mesh.scale.x / 2);
    const door = doors.get(side);
    if (!door || mesh.parent !== door.pivot.parent) return;
    const rear = mesh.position.z + min.z * mesh.scale.z;
    const edge = door.pivot.position.z + door.latch.position.z;
    if (edge <= rear || edge >= mesh.position.z + max.z * mesh.scale.z) return;
    mesh.scale.z = (edge - rear) / (max.z - min.z);
    mesh.position.z = rear - min.z * mesh.scale.z;
    mesh.updateMatrix();
  });
}

export class VehicleDoor {
  constructor(pivot, outer, inner, latch, side) {
    this.pivot = pivot;
    this.outer = outer;
    this.inner = inner;
    this.latch = latch;
    this.side = side;
    this.rest = pivot.quaternion.clone();
    this.state = 'closed';
    this.angle = 0;
    this.speed = 0;
    this.owner = null;
    this.length = Math.abs(latch.position.z);
    this.openAngle = OPEN;   // a carjack flings the door wider (interactions.js)
  }

  request(owner, open) {
    if (this.owner && this.owner !== owner) return false;
    this.owner = owner;
    if (open ? this.state !== 'opening' && this.angle < this.openAngle : this.state !== 'closing' && this.angle > 0) {
      this.state = open ? 'opening' : 'closing';
      this.speed = 0;
    } else if (!open && this.angle === 0) this.state = 'closed';   // stopped before it moved: already shut, or whoever holds it waits for ever
    return true;
  }

  release(owner) {
    if (this.owner !== owner) return;
    this.owner = null;
    this.speed = 0;
    this.state = this.angle === 0 ? 'closed' : 'open';
  }

  grip(out, inside = false) {
    return (inside ? this.inner : this.outer).getWorldPosition(out);
  }

  outward(out) {
    this.pivot.getWorldQuaternion(this.worldRotation ||= new THREE.Quaternion());
    return out.set(this.side,0,0).applyQuaternion(this.worldRotation);
  }

  sample(angle, fraction, out) {
    const pivot = this.pivot;
    normal.copy(this.latch.position).multiplyScalar(fraction);
    normal.y = this.latch.position.y;
    normal.applyAxisAngle(rotationAxis, -this.side * angle).applyQuaternion(this.rest).add(pivot.position);
    return pivot.parent.localToWorld(out.copy(normal));
  }

  step(dt, clear) {
    if (this.state !== 'opening' && this.state !== 'closing') return true;
    const opening = this.state === 'opening', sign = opening ? 1 : -1;
    const goal = opening ? this.openAngle : 0;
    const remaining = Math.abs(goal - this.angle);
    const speed = Math.min(2.95, Math.sqrt(2 * 12 * remaining), this.speed + 11 * dt);
    const advance = Math.min(remaining, speed * dt);
    const candidate = advance >= remaining - .001 ? goal : clamp(this.angle + advance * sign, 0, this.openAngle);
    if (clear && !clear(candidate)) { this.speed = 0; return false; }
    this.angle = candidate;
    this.speed = speed;
    this.pivot.quaternion.copy(this.rest);
    this.pivot.rotateY(-this.side * candidate);
    if (candidate === goal) {
      this.speed = 0;
      this.state = opening ? 'open' : 'closed';
    }
    return true;
  }
}
