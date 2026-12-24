// Plots of the drive-in garages (spray-garage.js), shared with the planting so that no tree grows
// through a roof. Each one stands on the free plot closest to a workshop, or a street of workshops, that
// Patna really has (OpenStreetMap shop=car_repair / motorcycle_repair and local listings). Free means:
// level, beside a road, with no building, wall or carriageway inside. The names on the boards are invented.
// x, z = centre of the shed, yaw = the way the door faces. All locations share one city, so every
// garage exists in each of them.
export const SPRAY_LOTS = [
  { id: 'patliputra', name: 'Patliputra Colony', x: 253.13, z: -4423.34, yaw: -1.3031, board: ['राजू मोटर गैराज', 'PATLIPUTRA COLONY'], look: 0 },
  { id: 'ashiana', name: 'Ashiana-Digha Road', x: 199.84, z: -5094.39, yaw: 0.0868, board: ['चाणक्य ऑटो वर्क्स', 'ASHIANA-DIGHA ROAD'], look: 1 },
  { id: 'rajapur', name: 'Rajapur', x: 1042.91, z: -3513.95, yaw: -1.8145, board: ['मिथिला डेंटिंग पेंटिंग', 'RAJAPUR PUL'], look: 2 },
  { id: 'dujra', name: 'Buddha Colony', x: 350.23, z: -1567.36, yaw: -0.438, board: ['सम्राट मोटर वर्क्स', 'DUJRA · BUDDHA COLONY'], look: 3 },
  { id: 'boring', name: 'Boring Road', x: -537.91, z: -2484.82, yaw: 0.8549, board: ['पाटलिपुत्र बॉडी वर्क्स', 'BORING ROAD'], look: 1 },
  { id: 'exhibition', name: 'Exhibition Road', x: -1005, z: 411.67, yaw: 1.3745, board: ['अशोक मोटर वर्क्स', 'EXHIBITION ROAD'], look: 3 },
  { id: 'goriyatoli', name: 'Goriya Toli', x: -1346.8, z: -204.53, yaw: 2.9543, board: ['स्टेशन मोटर गैराज', 'GORIYA TOLI · PATNA JN'], look: 0 },
  { id: 'mithapur', name: 'Mithapur', x: -2138.41, z: -1071.32, yaw: 1.9493, board: ['मगध मोटर गैराज', 'MITHAPUR · KHAGAUL ROAD'], look: 2 },
  { id: 'bypass', name: 'New Bypass', x: -4021.57, z: -1862.9, yaw: 1.9496, board: ['शेरशाह ऑटो सर्विस', 'NEW BYPASS ROAD'], look: 1 },
  { id: 'bhootnath', name: 'Bhootnath Road', x: -2536.92, z: 3408.78, yaw: -1.6331, board: ['गंगा कार केयर', 'BHOOTNATH ROAD · KANKARBAGH'], look: 3 },
  { id: 'bahadurpur', name: 'Bahadurpur', x: -2259.96, z: 4055.47, yaw: 1.4354, board: ['छठी मइया मोटर्स', 'BAHADURPUR'], look: 2 },
];
export const SHED = { W: 5.6, D: 10 };

// The shed with `margin` metres around it, and the drive in front of the door.
export function onSprayLot(x, z, margin = 0) {
  for (const g of SPRAY_LOTS) {
    const dx = x - g.x, dz = z - g.z;
    if (Math.abs(dx) > 26 || Math.abs(dz) > 26) continue;
    const c = Math.cos(g.yaw), s = Math.sin(g.yaw), u = dx * c - dz * s, v = dx * s + dz * c;
    if (Math.abs(u) < SHED.W / 2 + margin && v > -SHED.D / 2 - margin && v < SHED.D / 2 + 7) return true;
  }
  return false;
}
