import * as THREE from 'three';
import { poseHand } from '../people/hand-pose.js';
import { face, offset, shot } from './act-one-kit.js';

// Fixed-tick release from the head and pocket. Keep the actual helmet, including
// its last world orientation. Measure its support as it rolls over on its side.
function release(ctx, actor, park) {
  const helmet = actor.props.get('helmet');
  const start = helmet.getWorldPosition(new THREE.Vector3());
  const q = helmet.getWorldQuaternion(new THREE.Quaternion());
  actor.detach('helmet');
  helmet.scale.setScalar(1);
  helmet.position.copy(start);
  helmet.quaternion.copy(q);
  const phone = ctx.prop('phone');
  phone.position.copy(offset(actor, -0.18, 0, 0.85));
  ctx.cleanup(() => {
    helmet.userData.dispose?.();
    phone.userData.dispose?.();
  });
  const tick = ctx.tick;
  const items = [
    {
      mesh: helmet,
      end: offset(park, -2.47, -0.89, 0.132),
      duration: 0.61,
      orientation: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, park.yaw, 1.57)),
    },
    {
      mesh: phone,
      end: offset(park, -2.65, -0.23, 0.009),
      duration: 0.43,
      orientation: new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0.35, park.yaw)),
    },
  ];
  for (const item of items) {
    ctx.stage.add(item.mesh);

    item.from = item.mesh.position.clone();
    item.q = item.mesh.quaternion.clone();
  }
  let elapsed = 0;
  ctx.tick = (dt, t) => {
    tick(dt, t);
    elapsed += dt;
    for (const { mesh, end, duration, orientation, from, q } of items) {
      const f = Math.min(1, elapsed / duration);
      const bounce = Math.min(1, Math.max(0, (elapsed - duration) / 0.21));
      mesh.position.lerpVectors(from, end, f);
      mesh.position.y += 4.905 * duration * duration * f * (1 - f) + 0.048 * Math.sin(Math.PI * bounce);
      mesh.quaternion.slerpQuaternions(q, orientation, Math.min(1, f * 0.85 + bounce * 0.15));
    }
    if (elapsed > 0.88) ctx.tick = tick;
  };
}

export async function roadsideAction(ctx, { r, men, park }) {
  const [first, second] = men;
  r.pose('shock', 0).pose('frown', 1);
  const mark = offset(park, -1.4, 0);
  await ctx.parallel(
    r.moveTo(mark, { face: first, speed: 1.25 }),
    first.moveTo(offset(mark, -0.44, 0.65), { face: r, speed: 1.8 }),
    second.moveTo(offset(mark, 0.5, 0.64), { face: r, speed: 1.55 }),
    shot(ctx, offset(park, -3.7, -1.1, 1.48), offset(mark, 0, 0.25, 1.33), 0.84, 35)
  );
  face(first, r);
  face(second, r);
  face(r, first);
  // The two different rigs reach their contact frames at 13 and 17 ticks.
  // Their weapons stay with the two men behind them, clear of the striking arms.
  ctx.afterPose = () => {
    for (const a of men) {
      const bones = a.body.bones;
      if (!bones) continue;
      poseHand(bones, 'Right', a.props.size ? 'bar' : 'fist', 0.93);
      if (!a.props.size) poseHand(bones, 'Left', 'fist', 0.94);
    }
  };
  first.play('jab', { loop: false, fade: 0.12 });
  await ctx.wait(13 / 60);
  ctx.cue('impact', { gain: 0.77 });
  r.lookAt(null).play('recoil', { loop: false, fade: 0.045 });
  await ctx.wait(0.35);
  first.play('idle', { fade: 0.26 });
  await ctx.parallel(
    r.face(second, { rate: 6 }),
    shot(ctx, offset(park, -3.2, 0.75, 1.6), offset(mark, 0, 0.24, 1.32), 0.33, 34)
  );
  second.play('cross', { loop: false, fade: 0.14 });
  await ctx.wait(17 / 60);
  ctx.cue('impact');
  r.play('fall', { loop: false, fade: 0.09, speed: 1.17 });
  release(ctx, r, park);
  await ctx.wait(0.43);
  second.play('idle', { fade: 0.26 });
  await shot(ctx, offset(park, -3.95, -1.75, 0.84), offset(mark, 0, 0, 0.59), 0.88, 31);
  await shot(ctx, offset(park, -3.45, -1.79, 0.4), offset(park, -2.32, -0.5, 0.11), 1.5, 46);
  ctx.afterPose = null;
}
