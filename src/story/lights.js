// Lamps of the film sets and the scenes. Every lit shader of the city is written for a fixed number of lights: one more, and
// the graphics card translates all of them again (12 seconds of a frozen picture at the police station). So a stage lamp is
// only a place, a colour and a strength, and the city lends one of its own lights to each while the story plays.
import * as THREE from 'three';

const lamps = new Set();

export class StageLight extends THREE.Object3D {
  constructor(color = 0xffffff, intensity = 1, distance = 0, decay = 2) {
    super();
    Object.assign(this, { color: new THREE.Color(color), intensity, distance, decay, hung: false });
    lamps.add(this);
  }
}

// lend(): the city's lights, those it misses least first
export function stageLights(scene, lend) {
  const taken = new Map(), lit = [];
  const release = (light) => {
    const was = taken.get(light); if (!was) return;
    light.position.copy(was.position); light.color.copy(was.color);
    light.intensity = was.intensity; light.distance = was.distance; light.decay = was.decay;
    light.userData.stage = false; taken.delete(light);
  };
  return {
    update() {
      lit.length = 0;
      for (const lamp of lamps) {
        let top = lamp, seen = true;
        for (; top.parent; top = top.parent) seen &&= top.visible;
        if (top === scene) { lamp.hung = true; if (seen && lamp.visible && lamp.intensity > 0) lit.push(lamp); }
        else if (lamp.hung) lamps.delete(lamp);   // its set was struck
      }
      const pool = lit.length || taken.size ? lend() : lit;
      if (lit.length > pool.length) lit.sort((a, b) => b.intensity - a.intensity);
      pool.forEach((light, i) => {
        const lamp = lit[i];
        if (!lamp) { release(light); return; }
        if (!taken.has(light)) taken.set(light, { position: light.position.clone(), color: light.color.clone(), intensity: light.intensity, distance: light.distance, decay: light.decay });
        light.userData.stage = true;
        lamp.getWorldPosition(light.position); light.color.copy(lamp.color);
        light.intensity = lamp.intensity; light.distance = lamp.distance; light.decay = lamp.decay;
      });
    },
    release() { for (const light of [...taken.keys()]) release(light); },
  };
}
