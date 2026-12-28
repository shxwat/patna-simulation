import { MathUtils } from 'three';
import { A } from '../core/asset-registry.js';

// A two-wheeler of the traffic that was knocked over. It topples about its own middle, not about the line where the
// tyres stand, and rests on whatever sticks out furthest: handlebar and peg, or the panels of a scooter. The shape is
// measured once per model.
const STEP = Math.PI / 90, MIDDLE = .5, G = 9.81;   // the middle: how high the weight lies, metres
const shapes = new Map();

// For every lean how far the model has to be lifted to lie on the road, and at which lean it comes to rest.
export function lyingShape(variant) {
  if (shapes.has(variant)) return shapes.get(variant);
  const vd = A.veh[variant], cells = new Map();
  for (const { geo } of vd?.parts || []) {
    const { position: p } = geo.attributes;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), row = Math.round(y * 50), cell = cells.get(row);
      if (!cell) cells.set(row, [x, x, y, y]);
      else { if (x < cell[0]) { cell[0] = x; cell[2] = y; } if (x > cell[1]) { cell[1] = x; cell[3] = y; } }
    }
  }
  const under = (a) => {
    const s = Math.sin(a), c = Math.cos(a);
    let low = Infinity;
    for (const [x0, x1, y0, y1] of cells.values()) low = Math.min(low, x0 * s + y0 * c, x1 * s + y1 * c);
    return cells.size ? low : 0;
  };
  const upright = under(0), lifts = [], half = 60;   // two degrees a step, to 120 either way
  for (let i = -half; i <= half; i++) lifts.push(upright - under(i * STEP));
  const lift = (a) => {
    const at = MathUtils.clamp(a / STEP + half, 0, lifts.length - 1.001), i = Math.floor(at);
    return lifts[i] + (lifts[i + 1] - lifts[i]) * (at - i);
  };
  const height = (a) => lift(a) + MIDDLE * Math.cos(a), rest = {};
  for (const side of [-1, 1]) {
    let best = Infinity;
    for (let i = 20; i <= half; i++) { const h = height(side * i * STEP); if (h < best) { best = h; rest[side] = side * i * STEP; } }
  }
  const shape = { lift, height, rest };
  shapes.set(variant, shape);
  return shape;
}
// Where the model stands when its middle is at the vehicle's place: across the bike and up.
export function lyingAt(variant, lean, out = {}) {
  out.across = MIDDLE * Math.sin(lean); out.up = lyingShape(variant).lift(lean);
  return out;
}

// side: which way the roll goes. push: how fast it is thrown over, radians a second.
export function layDown(v, side, push) {
  v.down = { side, spin: side * push, up: v.dims, still: 0 };
  v.dims = { ...v.dims };   // the box follows the bike to the ground
}
export function standUp(v) {
  if (!v.down) return;
  v.dims = v.down.up; v.down = null; v.roll = 0;
}
function lowBox(v) {
  const { up } = v.down, flat = Math.min(1, Math.abs(Math.sin(v.roll)));
  v.dims.W = MathUtils.lerp(up.W, Math.min(1.05, up.H * .92), flat);
  v.dims.H = MathUtils.lerp(up.H, .62, flat);
}
// Picked up it turns about its tyres: they stay where they are on the road.
export function raise(v, roll) {
  const move = MIDDLE * (Math.sin(v.roll) - Math.sin(roll));
  v.x += Math.cos(v.yaw) * move; v.z -= Math.sin(v.yaw) * move;
  v.roll = roll; lowBox(v);
}
export function stepFallen(v, dt, surface) {
  const { down } = v, shape = lyingShape(v.variant), rest = shape.rest[down.side];
  if (down.still < .5) {
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 120), a = v.roll || 0; left -= h;
      // the weight finds its lowest place; the blow of landing on handlebar and peg takes the speed out of it
      const slope = (shape.height(a + .01) - shape.height(a - .01)) / .02;
      down.spin -= slope * G / .22 * h;
      if (Math.abs(a) > Math.abs(rest) - .12) down.spin *= Math.exp(-h * 16);
      v.roll = MathUtils.clamp(a + down.spin * h, -2, 2);
    }
    down.still = Math.abs(down.spin) < .05 && Math.abs(v.roll - rest) < .06 ? down.still + dt : 0;
    if (down.still >= .5) v.roll = MathUtils.lerp(v.roll, rest, .5);
    lowBox(v);
  }
  const y = surface?.(v.x, v.z, v.y);
  if (Math.abs(y - v.y) < .5) v.y += MathUtils.clamp(y - v.y, -4 * dt, 4 * dt);
}
