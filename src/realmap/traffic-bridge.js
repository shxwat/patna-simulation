import { OpenLane, fitLane, openStretches, polyPoints, raiseLane } from './lanes.js';
// Use the mapped carriageways and bridge decks as traffic paths in the real-map world.
import { rng } from '../core/geo.js';
import { localStreetTraffic, trimCovered } from './bailey-road.js';

export function adoptTraffic(traffic, world) {
  const R = rng(4242);
  // Street and through-route lanes are drawn from map vertices. Put them on the road surface first, and leave out
  // what runs inside an embankment: nobody can see that traffic, and it drove out through the slope.
  const fit = (lane, stride) => fitLane(lane, world.heightAt, world.driveSurfaceAt, stride);
  const onSurface = lanes => world.driveSurfaceAt ? lanes.flatMap(lane => {
    const buried = lane.y ? fit(lane) : [];
    return lane.open ? openStretches(lane, buried) : [lane];
  }) : lanes;
  if (world.driveSurfaceAt) traffic.fitLane = (lane, stride) => {
    fit(lane, stride);
    if (world.stationHome) raiseLane(lane, world.heightAt, world.driveSurfaceAt);
  };
  traffic.wallAt = world.audioBlockedAt;
  traffic.surfaceAt = world.driveSurfaceAt;
  if (world.streetCls && world.trafficSurfaceAt) {
    const ground = (x, z, y) => Math.abs(y - world.terrainAt(x, z)) < .6;
    const asphalt = (x, z, y, margin) => world.streetCls(x, z, margin) >= 0 || world.trafficSurfaceAt(x, z, y, margin);
    // How far past the edge of the carriageway a point at street level lies (m, 0 on the road, at most 1).
    traffic.kerbOver = (x, z, y) => {
      if (!ground(x, z, y) || asphalt(x, z, y, 0)) return 0;
      for (const r of [.1, .2, .35, .5, .7]) if (asphalt(x, z, y, r)) return r;
      return 1;
    };
    // Metres of road to one side (left 1, right -1) of a lane's line: to the kerb on a street, to the barrier on a deck.
    traffic.roomBeside = (x, z, y, yaw, side, most) => {
      const road = ground(x, z, y) ? asphalt : world.trafficSurfaceAt;
      if (!road(x, z, y, 0)) return null;
      const dx = Math.cos(yaw) * side, dz = -Math.sin(yaw) * side, on = d => road(x + dx * d, z + dz * d, y, 0);
      let d = 0;
      while (d < most && on(d + .4)) d += .4;
      if (d < most) for (const step of [.2, .1]) if (on(d + step)) d += step;
      return Math.min(d, most);
    };
  }
  const mainPaths = world.lanePaths;
  const routes = (world.bridgeRoutes || []).map(route => onSurface([route]).sort((a, b) => b.len - a.len)[0] || route);
  if (!mainPaths?.length || !traffic.paths) return;
  const nMain = mainPaths.length;
  const compactLanes = traffic.paths.filter(path => !path.open).length;
  traffic.paths.length = 0;
  traffic.paths.push(...mainPaths, ...routes);

  const wanted = routes.map(route => Math.max(3, Math.round(route.len / (/^jp\b/.test(route.name || '') ? 110 : 320))));
  const pool = traffic.vehicles.filter(v => !v.parked && v.lane >= compactLanes);
  const mainVehicles = traffic.vehicles.filter(v => !v.parked && v.lane < compactLanes);
  const total = wanted.reduce((sum, count) => sum + count, 0);
  while (pool.length < Math.min(total, traffic.vehicles.length * 0.3) && mainVehicles.length) pool.push(mainVehicles.pop());
  const share = Math.min(1, pool.length / Math.max(1, total));
  let k = 0;
  routes.forEach((route, i) => {
    for (let j = 0; j < Math.max(2, Math.floor(wanted[i] * share)) && k < pool.length; j++) pool[k++].lane = nMain + i;
  });
  for (const v of [...mainVehicles, ...pool.slice(k)]) {
    v.lane = v.lane % compactLanes + (R() < 0.5 ? 0 : nMain / 2);
  }

  for (const v of traffic.vehicles) {
    if (v.parked) continue;
    if (v.active) traffic.unindex(v);
    v.active = false; v.plan = null; v.lat = 0; v.sig = 0; v.change = 1;
    v.s = R() * traffic.paths[v.lane].len;
  }
  const bailey = onSurface(world.baileyRoad?.routes ?? []), city = onSurface(world.cityStreetActivity?.routes ?? []);
  const { lanes: local, trimmed } = trimCovered([...bailey, ...city],
    traffic.paths.concat(bailey, city.filter(lane => !lane.general)));
  traffic.stats.trimmedLocal = trimmed;
  const firstLocal = traffic.paths.length;
  traffic.paths.push(...local);
  // Preserve all existing traffic lane IDs and allocations. Link decks are
  // directed transit lanes, not additional spawn locations.
  const seen=new Set();
  for(const link of world.bridges?.links || []) {
    if(link.foot || !link.y || !link.s || link.s.at(-1)<10 ||
       link.embankment && /^Atal Path/i.test(link.n || '')) continue;
    const key=link.id+':'+link.p[0]+':'+link.p.at(-1);
    if(seen.has(key)) continue;
    seen.add(key);
    const len=link.s.at(-1);
    for(const reverse of link.ow ? [link.ow===-1] : [false,true]) {
      const points=polyPoints(link,reverse?len:0,reverse?0:len,link.ow?0:Math.min(1.45,link.hw*.45));
      const lane=new OpenLane(points,link.n || 'Link '+link.id,false);
      lane.localSpeed=8; lane.connector=true;
      lane.mainJoins=link.joins.filter(j=>j[1]==='main').map(([i])=>link.p[i]);
      traffic.paths.push(lane);
    }
  }
  traffic.byLane = traffic.paths.map(() => []);
  traffic.stats.zones = 0;
  traffic.buildZones();

  traffic.laneWindow = 500;   // two mapped lanes side by side can differ this much in length
  // same as Traffic.changeLane with a search window wide enough for two mapped lanes of slightly different length
  traffic.changeLane = function (v, nl, ds) {
    const path = this.paths[v.lane], np = this.paths[nl];
    const aheadX = v.x + Math.sin(v.pyaw) * ds, aheadZ = v.z + Math.cos(v.pyaw) * ds;
    const anchor = np.nearest(aheadX, aheadZ, v.s * np.len / path.len, 500);
    const at = np.sample(anchor, this._laneSample ||= {});
    const remainder = (aheadX - at.x) * Math.sin(at.yaw) + (aheadZ - at.z) * Math.cos(at.yaw);
    const ns = np.wrap(anchor + remainder);
    const q = np.sample(ns, this._laneQ ||= {});
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    v.lat = (aheadX - q.x) * c - (aheadZ - q.z) * s - v.latOff;
    v.change = 0;
    v.lane = nl; v.s = ns;
  };

  if (world.driveSurfaceAt) traffic.raiseLanes = stationDecks(traffic, world);
  for (const v of traffic.vehicles) if (!v.parked) traffic.tryRespawn(v, null, []);
  // the carriageway lanes keep their traffic within sight of the player; side routes stay spread out
  traffic.bubble = { lanes: nMain, reach: 1500, away: 330, near: 330, s: [] };
  if (local.length && traffic.vehicles.length) traffic.local = localStreetTraffic(traffic, world, local, firstLocal);
  traffic.routeStats = routes.map((r, i) => ({ name: r.name, km: +(r.len / 1000).toFixed(2), vehicles: traffic.vehicles.filter((v) => v.lane === nMain + i).length }));
}

// The station's own flyovers are loaded when the player comes near. Put the lanes that run up them on their decks then:
// a few samples a tick, or all at once while the scene is still dark.
function stationDecks(traffic, world) {
  let todo = null, changed = false;
  return (atOnce) => {
    if (!world.stationHome || (todo && !todo.length)) return;
    todo ||= traffic.paths.filter(p => p.y && p.open && !p.mainline && !p.connector);
    let work = atOnce ? Infinity : 700;
    while (todo.length && work > 0) {
      const path = todo.pop();
      let under = false;
      for (let i = 0; i < path.n && !under; i += 8, work--) {
        const over = world.heightAt(path.x[i], path.z[i], path.y[i] + 1.5) - path.y[i];
        under = over > .06 && over < 3;
      }
      if (!under) continue;
      work -= path.n * 2;
      const length = path.len, raised = raiseLane(path, world.heightAt, world.driveSurfaceAt);
      if (!raised.length && path.len > length - 1) continue;
      changed = true; path.raised = raised; path.room = null;
      const up = s => raised.some(([a, b]) => s >= a * path.spacing && s <= b * path.spacing && Math.abs(path.sample(s, {}).y - world.terrainAt(path.sample(s, {}).x, path.sample(s, {}).z)) > .6);
      // Stop lines and crossings on the street below have nothing to do with the deck.
      const lights = traffic.signals?.approaches;
      for (const stop of path.signals || []) if (up(stop.s) && lights?.includes(stop)) lights.splice(lights.indexOf(stop), 1);
      if (path.signals) path.signals = path.signals.filter(stop => !up(stop.s));
    }
    if (todo.length || !changed) return;
    const level = (path, s) => path.sample(s, {}).y;
    for (let i = 0; i < traffic.zones.length; i++) traffic.zones[i] = traffic.zones[i].filter(z =>
      z.sI < traffic.paths[z.i].len && z.sJ < traffic.paths[z.j].len && Math.abs(level(traffic.paths[z.i], z.sI) - level(traffic.paths[z.j], z.sJ)) < 2);
    traffic.living?.dispatch.nav.rebuild();
    // Nobody keeps a corner that was measured on the street below, or a place on a lane that now ends earlier.
    for (const v of traffic.vehicles) {
      if (v.parked || v.wreck || v.turnProgress) continue;
      if (v.active && v.s > traffic.paths[v.lane].len - 2) traffic.hide(v);
      v.onward = v.onwardFrom = null;
      if (v.mind) v.mind.route = null;
    }
  };
}
