// The people of the Digha Haat: somebody behind every open stall, customers in front of it who move on from stall to stall.
// The crowd's owner calls stream() a few times a second; everything else is asked for one person at a time.
import { rng } from '../core/geo.js';
import { person } from '../people/person.js';

// places in front of a stall, along it and towards the road from its middle
const PLACES = [[-.95, 1.38], [.05, 1.46], [1, 1.36]];

export function haatCrowd(W, spots, { low = false } = {}) {
  const R = rng(6217), rr = (a, b) => a + (b - a) * R(), active = new Map(), most = low ? 46 : 150;
  const at = (s, a, d) => ({ x: s.x + Math.cos(s.yaw) * a + s.nx * d, z: s.z - Math.sin(s.yaw) * a + s.nz * d });
  const clear = ({ x, z }) => { const y = W.terrainAt(x, z); return !W.containsBuilding?.(x, z, .3) && !W.bounds(x, z, .28, true, x, y); };
  const facing = (p, s) => Math.atan2(s.x - p.x, s.z - p.z);
  let next = 0, lastX = Infinity, lastZ = 0, arrival = 0, people = 0;

  const add = (crowd, t, focus, s, zone, spot, place, more) => {
    const yaw = zone === 'keeper' ? s.yaw + rr(-.2, .2) : facing(spot, s);
    const p = person({ districtLayout: layout, sidewalk: { stall: s, place, squats: zone === 'keeper' && R() < .3, tries: 0 }, home: spot, x: spot.x, z: spot.z, y: W.walkAt(spot.x, spot.z, W.terrainAt(spot.x, spot.z)), yaw, look: yaw,
      zone, ar: 'sidewalk', mode: 'stand', spd: 0, v: rr(1, 1.3), timer: rr(1, 9), hp: 3, path: [], busy: .96, ...more });
    crowd.initPerson(p);
    // nobody appears in the middle of the picture
    if ((t > arrival || Math.hypot(p.x - focus.x, p.z - focus.z) > 60) && crowd.shouldDefer?.(p)) { p.away = p.envSeen = true; crowd.away.push(p); } else crowd.people.push(p);
    crowd.envFresh = true; people++;
    return p;
  };
  const leave = (crowd, s) => {
    const mine = (p) => p.districtLayout === layout && p.sidewalk.stall === s;
    for (const list of ['people', 'away']) if (crowd[list].some(mine)) crowd[list] = crowd[list].filter((p) => !mine(p) || (people--, false));
    s.taken = null; active.delete(s);
  };
  const layout = {
    stream(crowd, focus, t) {
      if (t < next) return;
      next = t + .5;
      if (Math.hypot(focus.x - lastX, focus.z - lastZ) > 180) arrival = t + 3;
      lastX = focus.x; lastZ = focus.z;
      const far = (s) => Math.hypot(s.x - focus.x, s.z - focus.z);
      for (const s of active.keys()) if (!s.open || far(s) > 235) leave(crowd, s);
      const wanted = spots.filter((s) => s.open && !active.has(s) && far(s) < 200).sort((a, b) => far(a) - far(b));
      for (const s of wanted) {
        if (people >= most || crowd.people.length >= crowd.layout.capacity - 12) break;
        active.set(s, true); s.taken = [null, null, null];
        const spot = [at(s, rr(-.35, .35), -1.34), at(s, 1.95, -.35), at(s, -1.95, -.35)].find(clear);
        // he goes home when the stall is about to be packed up
        const keeper = spot && add(crowd, t, focus, s, 'keeper', spot, 0, { act: 'serve', keep: rr(.02, .22) });
        const many = R() < .2 ? 0 : low ? 1 : R() < .5 ? 1 : R() < .8 ? 2 : 3, first = Math.floor(R() * 3);
        for (let k = 0; k < many; k++) {
          const n = (first + k) % 3, place = at(s, PLACES[n][0] + rr(-.12, .12), PLACES[n][1] + rr(0, .14));
          if (clear(place)) s.taken[n] = add(crowd, t, focus, s, 'stall', place, n, { act: many > 1 ? 'talk' : 'idle2', keep: rr(0, .95), keeper });
        }
      }
    },
    areaOf: (p) => p,
    toRail() {},
    clamp() {},
    standY: (p) => W.walkAt(p.x, p.z, p.y),
    decide(p, { go, stand }) {
      const own = p.sidewalk, s = own.stall;
      // ran off, or was pushed aside
      if (Math.hypot(p.home.x - p.x, p.home.z - p.z) > .55 && ++own.tries < 4) { go([{ x: p.home.x, z: p.home.z }]); return true; }
      own.tries = 0;
      if (p.zone === 'keeper') {
        stand(4, 12, s.yaw + rr(-.35, .35));
        p.act = own.squats && R() < .85 ? 'crouch' : R() < .5 ? 'serve' : R() < .5 ? 'talkI' : 'idle2';
        return true;
      }
      if (R() < .16) {
        // on to another stall of the same row, along the kerb side of the others
        const i = spots.indexOf(s), to = spots[i + (R() < .5 ? -1 : 1) * (1 + Math.floor(R() * 3))];
        const n = to?.taken && to.nx * s.nx + to.nz * s.nz > .9 && Math.hypot(to.x - s.x, to.z - s.z) < 16 ? to.taken.indexOf(null) : -1;
        const place = n >= 0 && at(to, ...PLACES[n]);
        if (place && clear(place)) {
          if (s.taken) s.taken[own.place] = null;
          to.taken[n] = p; own.stall = to; own.place = n; p.home = place;
          go([at(s, 0, 2.02), at(to, PLACES[n][0], 2.02), place]);
          return true;
        }
      }
      stand(5, 16, facing(p, s) + rr(-.3, .3));
      const company = s.taken?.some((q) => q && q !== p && !q.away);
      const r = R();
      p.act = r < .24 ? 'crouch' : r < .62 ? 'talk' : company && r < .8 ? 'talkI' : 'idle2';
      return true;
    },
  };
  return layout;
}
