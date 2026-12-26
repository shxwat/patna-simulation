// The way into the game: the camera hangs over the city, falls towards the player and ends as the ordinary view behind
// them. The world runs all the while. Any key, click or button shortens the rest of the way to about a second.
import * as THREE from 'three';

const HIGH = 235, BACK = 330;      // metres over and behind the player where it begins
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
const smooth = THREE.MathUtils.smoothstep;

// { frame(dt): after the game has placed the camera, release(): before it does so again, skip(), done }
export function createArrival({ camera, subject, seconds = 7, onEnd, card }) {
  const own = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: camera.fov, far: camera.far }, at = new THREE.Vector3(), away = new THREE.Vector3(), look = new THREE.Object3D();
  const from = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), aim = new THREE.Vector3();
  let t = 0, skipped = false, held = false, slow = 0;
  const A = {
    done: false, seconds,
    get progress() { return Math.min(1, t / seconds); },
    skip() { if (!skipped && t < seconds - .5) skipped = true; },
    release() { if (!held) return; held = false; camera.position.copy(own.p); camera.quaternion.copy(own.q); camera.fov = own.fov; camera.far = own.far; camera.updateProjectionMatrix(); },
    frame(dt) {
      if (A.done) return;
      // a device that cannot hold the wide view goes straight to the drive
      if (dt > .054 && t < 2.5 && ++slow > 14) A.skip();
      const tick = Math.min(dt, .05);
      t += tick + (skipped ? (seconds - t) * (1 - Math.exp(-tick * 5)) : 0);   // fast at first, soft at the end
      if (t >= seconds) { A.done = true; onEnd?.(); return; }
      own.p.copy(camera.position); own.q.copy(camera.quaternion); own.fov = camera.fov; own.far = camera.far; held = true;
      const s = subject(), u = ease(THREE.MathUtils.clamp((t - .35) / (seconds - .35), 0, 1));
      at.set(s.x, s.y + 1.2, s.z);
      away.copy(own.p).sub(at); const near = Math.max(1, away.length()); away.divideScalar(near);
      // behind the player, a little to the side, so that the road lies slanted in the picture
      const yaw = Math.atan2(away.x, away.z) + (.62 - .035 * t) * (1 - u), far = Math.hypot(HIGH, BACK), pitch = THREE.MathUtils.lerp(Math.atan2(HIGH, BACK), Math.asin(THREE.MathUtils.clamp(away.y, -1, 1)), smooth(u, .35, 1));
      // the distance shrinks by the same share in every moment: that reads as one steady fall
      const d = far * (near / far) ** u;
      from.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(at);
      // first the horizon, then the player, at last exactly the view of the game
      aim.copy(at).addScaledVector(away.setY(0).normalize(), -260 * (1 - smooth(u, 0, .55)));
      look.position.copy(from); look.up.copy(up); look.lookAt(aim); look.rotateY(Math.PI);
      camera.position.copy(from).lerp(own.p, smooth(u, .86, 1));
      camera.quaternion.copy(look.quaternion).slerp(own.q, smooth(u, .72, 1));
      camera.fov = THREE.MathUtils.lerp(44, own.fov, smooth(u, .5, 1));
      if (camera.position.y > 45) camera.far = 6200;
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      if (card) card.dataset.on = String(t > 1 && t < seconds - 1.1 && !skipped);
    },
  };
  return A;
}
