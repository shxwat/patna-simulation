import * as THREE from 'three';
import { LIGHT } from './city-life.js';

// A few street lamps near the player are real lights. They reach one side of a body and nothing past the second or
// third pole, so people, carts and walls stood black on a lit pavement. Every lit material therefore also knows the
// nearest lamps as plain numbers: light thrown back by the road and the walls around a lamp, and for lamps without
// a real light a soft stand-in for its direct light. The numbers are shared by reference, so a lamp changing hands
// never touches a program, and with the lamps off nothing is added up. The loop has no way out in its middle: with a break,
// continue or return in it, Apple's compiler gives up on leaving out hidden pixels where programs are joined (shared-programs.js).
export const LAMP_POOLS = 12;
const pools = new Float32Array(LAMP_POOLS * 4);   // x, y, z, strength: flat, as it goes to every material
export const BOUNCE = .5, DIRECT = .6;

// Under a roof: a car's cabin gets only what comes in through the windows.
export const indoors = (material) => { (material.defines ||= {}).INDOORS = ''; return material; };

export function installLamplight() {
  for (const shader of Object.values(THREE.ShaderLib)) if (shader.uniforms?.pointLights) shader.uniforms.streetLamps = { value: pools };
  const chunks = THREE.ShaderChunk, ambient = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
  chunks.lights_pars_begin = `uniform vec4 streetLamps[${LAMP_POOLS}];
    vec3 lamplight(vec3 viewPosition, vec3 viewNormal) {
      float sum = 0.;
      if (streetLamps[0].w > 0.) {
        vec3 at = cameraPosition + (vec4(viewPosition, 0.) * viewMatrix).xyz, up = (vec4(viewNormal, 0.) * viewMatrix).xyz;
        for (int i = 0; i < ${LAMP_POOLS}; i++) {
          vec4 lamp = streetLamps[i];
          vec3 way = lamp.xyz - at;
          float far = dot(way, way);
          if (lamp.w > 0. && far <= 1600.) {
            float reach = 1. - far * far / 2560000.;
            sum += lamp.w * reach * reach * pow(max(far, 12.), -.7) * (.68 + (dot(up, way) > 0. ? .32 : .58) * dot(up, way) * inversesqrt(max(far, .01)));
          }
        }
      }
      #ifdef INDOORS
        sum *= .15;
      #endif
      return sum * vec3(1., .56, .27);
    }
` + chunks.lights_pars_begin;
  if (!chunks.lights_fragment_begin.includes(ambient)) throw new Error('lamplight: three.js light chunk changed');
  chunks.lights_fragment_begin = chunks.lights_fragment_begin.replace(ambient, ambient + '\n\tirradiance += lamplight( geometryPosition, geometryNormal );');
}

// The nearest lamps, each fading in and out of its place. `held(lamp)`: how much of it a real light already gives.
const slots = Array.from({ length: LAMP_POOLS }, () => ({ lamp: null, gain: 0 }));
// `glow` (0..1) is how much lamplit street there is around: the hemisphere light takes a share of it, for what the
// rows of lamps, windows and shop boards out of reach throw into the air of a street.
export const street = { glow: 0 };
const glowSky = new THREE.Color(.20, .135, .09), glowGround = new THREE.Color(.42, .26, .14);
export function addStreetGlow(hemi, night) {
  const k = street.glow * night / Math.max(.1, hemi.intensity);
  hemi.color.r += glowSky.r * k; hemi.color.g += glowSky.g * k; hemi.color.b += glowSky.b * k;
  hemi.groundColor.r += glowGround.r * k; hemi.groundColor.g += glowGround.g * k; hemi.groundColor.b += glowGround.b * k;
}
export function updateLamplight(near, level, dt, held, scale, fx, fz) {
  let around = 0;
  for (const p of near) around += Math.min(1.2, p[3]) * Math.max(0, 1 - Math.hypot(p[0] - fx, p[2] - fz) / 120) ** 2;
  street.glow += (level * Math.min(1, around * .7) - street.glow) * Math.min(1, dt * 1.5);
  for (const slot of slots) {
    const wanted = slot.lamp !== null && near.includes(slot.lamp);
    slot.gain = Math.max(0, Math.min(1, slot.gain + (wanted ? dt : -dt) * 2));
    if (!wanted && slot.gain === 0) slot.lamp = null;
  }
  for (const lamp of near) {
    if (slots.some((slot) => slot.lamp === lamp)) continue;
    const free = slots.find((slot) => slot.lamp === null);
    if (!free) break;
    free.lamp = lamp;
  }
  let n = 0;
  for (const { lamp, gain } of slots) {
    const strength = lamp ? gain * level * scale * lamp[3] * (lamp.stall ? LIGHT.open.value : 1) * (BOUNCE + DIRECT * (1 - held(lamp))) : 0;
    if (strength > .01) pools.set([lamp[0], lamp[1], lamp[2], strength], n++ * 4);
  }
  for (; n < LAMP_POOLS; n++) pools[n * 4 + 3] = 0;
}
