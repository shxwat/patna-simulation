// "Travel there" on the city map: the way to a pin without driving it. The screen goes dark, the player comes out on
// the traffic lane nearest the pin with the vehicle they are in (or beside it on foot), the streets there load, and
// the clock moves on by the time the drive would have taken.
import { circleOBB } from '../core/collision.js';
import { streetWidth } from '../realmap/network.js';

const FADE = 380;          // ms
const NEAR = 60;           // m: closer than this there is nothing to travel
const LEVEL = 3;           // m: further up or down is another road
const PATIENCE = 25000;    // ms without the streets before the player is put back
const STATION = 1250;      // m from Patna Junction: its quarter is built from here on (junction-district.js)
const CELL = 24;           // samples between two looks at a lane while searching, 12 m
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Minutes a drive takes: slow through the lanes at both ends, quicker the longer the way.
export const driveMinutes = (metres) => Math.max(1, Math.round(metres / (7 + Math.min(12, metres / 1700)) / 60));

// Places on the traffic lanes around a pin, nearest first: { path, s, d }. A lane that is no use to this vehicle, is
// about to end or is turning a corner is left out. `level` keeps to the lanes at that height: a garage under a flyover
// is not reached from the deck.
export function lanesNear(paths, pin, { bike = false, wide = false, level } = {}, count = 40) {
  const found = [];
  for (const path of paths) {
    if (!path.nearest || path.n < 60 || path.autoStand || path.connector) continue;
    if ((path.bikesOnly && !bike) || (path.residential && wide)) continue;
    let best = Infinity, at = 0;
    for (let i = 0; i < path.n; i += CELL) {
      if (level !== undefined && Math.abs(path.y[i] - level) > LEVEL) continue;
      const d = (path.x[i] - pin.x) ** 2 + (path.z[i] - pin.z) ** 2;
      if (d < best) { best = d; at = i; }
    }
    if (best < Infinity) found.push({ path, i: at, d: Math.sqrt(best) });
  }
  found.sort((a, b) => a.d - b.d);
  const spots = [];
  for (const { path, i } of found.slice(0, 24)) {
    const s = path.nearest(pin.x, pin.z, i * path.spacing, CELL + 2), end = path.open === false ? -1 : 12;
    // Traffic marks a lane blind once a car finds no way on at its end. The rest of it is as good as ever: the whole of
    // Gandhi Setu was left out for the sake of its last few metres.
    const last = path.len - (path.blind ? 60 : Math.max(end, 0));
    // the place itself, then a little further along it each way
    for (const step of [0, 9, -9, 20, -20, 34, -34]) {
      const t = s + step;
      if (t < end || t > last || (path.straight && !path.straight(t))) continue;
      const p = path.sample(t, {});
      if (level !== undefined && Math.abs(p.y - level) > LEVEL) continue;
      spots.push({ path, s: t, d: Math.hypot(p.x - pin.x, p.z - pin.z) });
    }
  }
  return spots.sort((a, b) => a.d - b.d).slice(0, count);
}

// The mapped streets reach further into the town than the traffic does. Places on the left of the street, facing the
// way it runs: { p, d }, nearest first.
export function streetsNear(streets, pin, { wide = false } = {}, reach = 400, count = 24) {
  const spots = [];
  for (const street of streets || []) {
    const { pts, cls, ow } = street, w = streetWidth(street);
    if (street.br || cls > (wide ? 3 : 4) || w < (wide ? 7 : 4)) continue;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az, len = Math.hypot(dx, dz);
      if (len < 14) continue;
      const along = Math.max(6, Math.min(len - 6, ((pin.x - ax) * dx + (pin.z - az) * dz) / len));
      const x = ax + dx * along / len, z = az + dz * along / len, d = Math.hypot(x - pin.x, z - pin.z);
      if (d > reach) continue;
      const side = ow ? 0 : Math.min(1.85, w / 4);
      for (const way of ow ? [ow] : [1, -1]) {
        const yaw = Math.atan2(dx * way, dz * way);
        spots.push({ p: { x: x + Math.cos(yaw) * side, z: z - Math.sin(yaw) * side, yaw }, d });
      }
    }
  }
  return spots.sort((a, b) => a.d - b.d).slice(0, count);
}

// Game time that passes in custody.
const CUSTODY_MINUTES = 120;

// game: what main.js lends (world, traffic, crowd, police, hud, walker, camS, camera, env, remember, occupiedFor and
// live getters for car, mode and what stands in the way). Returns { busy, hold, refusal(pin), minutes(pin, metres), go(pin, metres), custody(station) }.
export function createFastTravel(game) {
  const { world, traffic, walker, hud, camS } = game;
  const shade = document.createElement('div');
  shade.id = 'travelShade';
  shade.setAttribute('role', 'status');
  shade.style.cssText = `position:fixed;inset:0;z-index:23;background:#05080b;color:#dbe4eb;opacity:0;visibility:hidden;display:grid;place-items:center;font:500 22px var(--disp);transition:opacity ${FADE}ms ease`;
  document.body.appendChild(shade);
  const T = { busy: false, hold: false, last: null };

  const actor = () => (game.mode === 'car' ? game.car : walker);
  // Beside a place, and not on the deck over it. Only a garage tells the height it stands at.
  const beside = (p, at, level) => Math.hypot(p.x - at.x, p.z - at.z) < NEAR && (level === undefined || Math.abs(p.y - level) < LEVEL);

  // Where a vehicle like the player's could come out near the pin, nearest first.
  function spotsFor(pin) {
    const { mode, car } = game;
    const shape = { bike: mode !== 'car' || car.type === 'bike', wide: mode === 'car' && (car.type === 'bus' || car.type === 'truck'), level: pin.level };
    const spots = lanesNear(traffic.paths, pin, shape), far = spots[0]?.d ?? Infinity;
    // A pin deep in a quarter without traffic: its own street is nearer than any lane.
    if (far > 50) spots.push(...streetsNear(world.streets, pin, shape).filter((spot) => spot.d < far - 25));
    return spots.sort((a, b) => a.d - b.d);
  }

  // One short line why not, or '' when the way is free.
  T.refusal = (pin) => {
    if (T.busy) return 'Already on the way';
    if (game.wanted) return 'Not while the police are after you';
    if (game.mission) return 'Not during a mission';
    if (game.down) return 'Not while you are hurt';
    if (game.airborne) return 'Not in the air';
    if (game.occupied) return 'Finish what you are doing first';
    if (game.mode === 'car' && game.wrecked) return 'This vehicle cannot be driven';
    const p = actor();
    if (beside(p, pin, pin.level)) return 'Too close to travel, go there on ' + (game.mode === 'car' ? 'wheels' : 'foot');
    const [road] = spotsFor(pin);
    if (!road) return 'No road near this pin';
    const at = road.p || road.path.sample(road.s, {});
    if (beside(p, at, pin.level)) return 'No road goes closer to this pin than where you are';
    return '';
  };
  T.minutes = (pin, metres) => driveMinutes(metres > 0 ? metres : Math.hypot(actor().x - pin.x, actor().z - pin.z) * 1.35);

  // Whether the vehicle fits here: on the surface of this lane, dry, off walls and posts.
  function clear(p, dims) {
    const radius = dims.W / 2 + .1, fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), reach = Math.max(0, dims.L / 2 - radius);
    return [-1, -.5, 0, .5, 1].every((k) => {
      const x = p.x + k * reach * fx, z = p.z + k * reach * fz;
      return world.waterDepth(x, z, p.y) < .3 && Math.abs(world.heightAt(x, z, p.y) - p.y) < .35 + Math.abs(k) * reach * .16 &&
        !world.bounds(x, z, radius, false, p.x, p.y) &&
        !world.near(z).some((o) => circleOBB(x, z, radius, o, {}, p.y, dims.H));
    });
  }

  function settleCar(car, p) {
    Object.assign(car, { x: p.x, z: p.z, yaw: p.yaw, vx: 0, vz: 0, spin: 0, speed: 0, vf: 0, steer: 0, steerAngle: 0, pedal: 0,
      reverseTime: 0, reversing: false, slope: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, aqua: 0, rigid: null, yawRate: 0 });
    car.y = world.heightAt(p.x, p.z, p.y);
    car.groundVisuals(world, true);
    car.render(0, traffic.lights ?? traffic.night);
    game.remember(car);
  }
  function settleWalker(p) {
    Object.assign(walker, { x: p.x, z: p.z, yaw: p.yaw, vx: 0, vz: 0, vy: 0, speed: 0, ground: true });
    walker.y = world.walkAt(p.x, p.z, p.y);
    walker.group.position.set(walker.x, walker.y, walker.z);
    walker.group.rotation.y = walker.yaw;
    game.remember(walker);
  }
  function look(yaw) {
    Object.assign(camS, { init: false, gh: undefined, yaw, uYaw: 0, uPitch: 0, idle: 9, cine: null });
  }

  // The nearest free place: the vehicle in the lane, a person on foot at its left edge.
  function place(spots, tried) {
    const onFoot = game.mode !== 'car', car = game.car, taken = onFoot ? null : game.occupiedFor(car);
    for (const spot of spots) {
      if (tried.has(spot)) continue;
      const { path } = spot;
      // Neighbourhood lanes are laid on the street as the player arrives (traffic.js does the same for its cars).
      if (path?.residential && !path.fitted && traffic.fitLane) { path.fitted = true; traffic.fitLane(path, 2); }
      const p = path ? path.sample(Math.min(spot.s, path.len), {}) : { ...spot.p, y: world.terrainAt(spot.p.x, spot.p.z) };
      p.y = world.heightAt(p.x, p.z, p.y + .3);
      if (!onFoot) {
        if (!clear(p, car.dims) || taken({ x: p.x, y: p.y, z: p.z, yaw: p.yaw })) continue;
        settleCar(car, p); look(p.yaw);
        return { spot, x: p.x, y: car.y, z: p.z, yaw: p.yaw };
      }
      // left of the lane, seen along the traffic: off the road if there is a footpath or a verge, else at its edge
      for (const side of [2.6, 3.4, 4.2, 5, 6, 7.2, -2.6, -1.8, -1.2]) {
        const atEdge = side < 0, off = Math.abs(side), q = { x: p.x + Math.cos(p.yaw) * off, z: p.z - Math.sin(p.yaw) * off, yaw: p.yaw };
        q.y = world.walkAt(q.x, q.z, p.y);
        if (!atEdge && world.pedestrianRoadAt?.(q.x, q.z, q.y)) continue;
        if (Math.abs(q.y - p.y) > .5 || world.waterDepth(q.x, q.z, q.y) > .3 || world.bounds(q.x, q.z, .4, true, q.x, q.y) ||
          world.near(q.z).some((o) => circleOBB(q.x, q.z, .4, o, {}, q.y, 1.8))) continue;
        settleWalker(q); look(p.yaw);
        return { spot, ...q };
      }
    }
    return null;
  }

  // Frames go on behind the dark screen while the world stands still: they are what brings the streets in.
  async function streets() {
    const tiles = world.streetTiles, chunks = world.chunks;
    // The station quarter brings its own flyovers and walls, all at once.
    const { x, z } = actor(), { cityTransform: { origin } } = await import('../locations/patna-junction/geo.js');
    if (world.prepareStationSpawn && Math.hypot(x - origin.x, z - origin.z) < STATION)
      await Promise.race([world.prepareStationSpawn().catch(() => {}), wait(PATIENCE)]);
    let since = performance.now(), last = since, good = 0;
    while (good < 4) {
      await wait(30);
      const now = performance.now();
      if (game.paused || now - last > 1000) since += now - last;   // a menu or a hidden tab holds the frames as well
      last = now;
      const at = actor(), ready = (!tiles || tiles.coreReady(game.camera.position, at)) && !chunks?.urgent &&
        Math.hypot(game.camera.position.x - at.x, game.camera.position.z - at.z) < 60;
      good = ready ? good + 1 : 0;
      if (now - Math.max(since, tiles?.lastArrival || 0) > PATIENCE) return false;
    }
    return true;
  }
  const shown = async (on) => {
    shade.style.visibility = 'visible';
    void shade.offsetWidth;   // the fade starts from what is on screen now
    shade.style.opacity = on ? 1 : 0;
    await wait(FADE + 40);
    if (!on) shade.style.visibility = 'hidden';
  };

  T.go = async (pin, metres) => {
    if (T.refusal(pin)) return false;
    const { mode, car } = game, from = { ...pick(actor()), look: camS.yaw }, minutes = T.minutes(pin, metres);
    T.busy = T.hold = true;
    shade.textContent = '';
    game.sync?.();
    let landed = null;
    try {
      await shown(true);
      shade.textContent = 'On the way…';
      const spots = spotsFor(pin), tried = new Set();
      for (let round = 0; round < 8 && !landed; round++) {
        const at = place(spots, tried);
        if (!at) break;
        if (!await streets()) { T.last = 'streets'; break; }
        // Walls and posts of a street arrive with it: look again now that it is here.
        const p = { x: at.x, y: at.y, z: at.z, yaw: at.yaw };
        if (mode === 'car' && !clear({ ...p, y: world.heightAt(p.x, p.z, p.y) }, car.dims)) { tried.add(at.spot); continue; }
        if (mode === 'car') settleCar(car, p); else settleWalker(p);
        // Let the town fill in around the player for a moment, and make sure nobody ended up in the same place.
        T.hold = false;
        await wait(650);
        T.hold = true;
        if (mode === 'car' && (game.occupiedFor(car)(pick(car)) || Math.hypot(car.x - p.x, car.z - p.z) > 1.5)) { tried.add(at.spot); continue; }
        landed = at;
        await game.settle?.(4000);
      }
      if (landed) game.env.advance?.(minutes * 60000);
      else {
        if (mode === 'car') settleCar(car, from); else settleWalker(from);
        look(from.look);
        await streets();
      }
    } catch (error) {
      console.error('[travel]', error);
      landed = null;
      if (mode === 'car') settleCar(car, from); else settleWalker(from);
      look(from.look);
    }
    T.hold = false;
    await wait(120);
    shade.textContent = '';
    await shown(false);
    T.busy = false;
    game.sync?.();
    hud.toast(landed ? `${minutes} min later` : T.last === 'streets' ? 'The streets there did not load. You are back where you were.' : 'No free road there. You are back where you were.', 3);
    T.last = landed;
    return !!landed;
  };

  // After an arrest: dark, and out again at the gate of a police station, on foot. The vehicle stays where it was left.
  // The street outside is what loads behind the dark screen. Without it the player is let go where they were caught.
  T.custody = async (station) => {
    if (T.busy) return false;
    const from = { ...pick(walker), look: camS.yaw };
    let landed = false;
    T.busy = true;   // the arrest itself plays on under the falling dark
    shade.textContent = '';
    game.sync?.();
    // in the gateway, looking out to the street; the camera sees the station behind
    const [x, z] = station.at(.55, .25), out = { x, y: station.y, z, yaw: station.yaw };
    const stand = (p, yaw) => { game.free(p); settleWalker(p); look(yaw); };
    try {
      await shown(true);
      shade.textContent = station.name;
      T.hold = true;
      stand(out, station.yaw + Math.PI - .75);
      if (await streets()) {
        settleWalker(out);
        T.hold = false;
        await wait(650);
        T.hold = true;
        settleWalker(out); look(station.yaw + Math.PI - .75);
        await game.settle?.(4000);
        landed = true;
        game.env.advance?.(CUSTODY_MINUTES * 60000);
      }
    } catch (error) { console.error('[custody]', error); }
    if (!landed) { stand(from, from.look); await streets().catch(() => {}); }
    T.hold = false;
    await wait(120);
    shade.textContent = '';
    await shown(false);
    T.busy = false;
    game.sync?.();
    hud.toast(landed ? 'Released · ' + station.name : 'Released', 4);
    T.last = landed ? { ...out, station: station.id } : null;
    return landed;
  };
  return T;
}
const pick = ({ x, y, z, yaw }) => ({ x, y, z, yaw });
