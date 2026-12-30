// Known places of the city for the driving checks, on their own carriageway and at its height.
// World metres, north/east. The river checkpoints use the carriageway's own
// elevation so driving under a span cannot finish a race on top of it.
export function locations(world) {
  const points = {};
  function street(id, name, x, z) {
    points[id] = { name, x, z, y: world.heightAt(x, z) };
  }
  street('junction', 'Patna Junction', -1803, -228);
  street('fraser', 'Fraser Road', -782, -90);
  street('dak', 'Dak Bungalow', -1166, -2);
  street('boring', 'Boring Road', -464, -2537);
  street('canal', 'Boring Canal Road', -336, -1903);
  street('hospital', 'Aparajita Hospital · approach', -216, -1821);
  street('bailey', 'Bailey Road', -1048, -1429);
  street('west', 'Gandhi Maidan · West', -262, 166);
  street('maidan', 'Gandhi Maidan · South', -570, 681);
  street('east', 'Gandhi Maidan · East', -316, 843);
  street('market', 'Exhibition Road', -611, 408);
  for (const [id, name, s] of [
    ['digha', 'Digha · start', 800],
    ['river', 'Ganga Path', 1700],
    ['kurji', 'Kurji · riverfront', 2800],
    ['drive', 'Marine Drive', 4000],
    ['ghat', 'Bans Ghat · approach', 5500],
  ]) {
    points[id] = { name, ...world.spawn(new URLSearchParams({ s })) };
  }
  // Junction traffic joins the westbound carriageway. The race comes from
  // Digha on the other side of a continuous median. Keep the two stops on
  // their respective carriageways, including their own deck elevations.
  const westbound = world.cws[1];
  for (const id of ['drive', 'ghat']) {
    const p = points[id];
    const i = world.index.nearestOn(westbound, p.x, p.z);
    points[id + 'West'] = {
      name: p.name + ' · westbound',
      x: westbound.x[i] + westbound.nx[i] * 1.85,
      z: westbound.z[i] + westbound.nz[i] * 1.85,
      y: westbound.elevation(i),
      yaw: Math.atan2(westbound.tx[i], westbound.tz[i]),
    };
  }
  return points;
}
