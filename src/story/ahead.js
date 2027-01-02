// What the story's first picture waits for, asked for while the city is still being made ready: each file is then
// in the browser's cache by the time its own loader wants it. Only called once Story Mode is chosen.
import { importOnline } from '../core/net.js';
import { saveKey } from '../gameplay/career-save.js';

const ROOT = new URL('../../', import.meta.url).href;
// the station (src/locations/junction-district.js) and the people of the first scenes (cast.js, chapter1.js)
const OPENING = [
  ...['map.json', 'rail.json', 'models/landmarks.json', 'models/station.glb', 'models/station_lod1.glb',
    'models/mahavir-mandir.glb', 'models/mahavir-mandir_lod1.glb'].map((file) => 'assets/locations/patna-junction/' + file),
  ...['raghu', 'girl', 'mamaji', 'hawker', 'autoDriver', 'pickpocket'].map((name) => 'assets/models/story/' + name + '.glb'),
  'assets/models/crowd/teen.glb', 'assets/anims/story-motion.bin.gz', 'assets/anims/crowd-motion.bin.gz',
];
let asked = false;

export function storyAhead() {
  if (asked) return;
  asked = true;
  // A miss costs nothing: whoever needs the file asks again, with its own retries.
  const quiet = () => {};
  importOnline(() => import('./index.js')).then((runtime) => runtime.loadChapter('arrival')).catch(quiet);
  let scene = null;
  try { scene = JSON.parse(localStorage.getItem(saveKey))?.run?.scene; } catch { /* no save */ }
  if (scene) return;   // further on, other people and places come first
  for (const file of OPENING) fetch(ROOT + file, { priority: 'low' }).then((answer) => answer.arrayBuffer()).catch(quiet);
}
