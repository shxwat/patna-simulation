// Kurji - Digha road: everything that makes this one road look like itself. Outsides only.
// Each part stands alone: if one fails, the others and the city still load.
import { kurjiLandmarks } from './kurji-landmarks.js';
import { SHEET, landmarkMaterials } from './kurji-kit.js';
import { kurjiDivider } from './kurji-divider.js';
import { kurjiUnderpasses } from './kurji-underpass.js';
import { kurjiGates } from './kurji-gates.js';
import { kurjiCampus } from './kurji-campus.js';
import { kurjiSights } from './kurji-sights.js';
import { dighaAtal } from './digha-atal.js';
import { dighaHaat } from './digha-haat.js';
import { dighaRoad } from './digha-road.js';
import { kurjiChowk } from './kurji-chowk.js';
import { setuGolambar } from './setu-golambar.js';

export function kurjiDigha(scene, W, terrain, { low = false } = {}) {
  if (!W.underpass?.list.length) return {};   // the short map folds this road away
  SHEET.k = low ? .5 : 1; SHEET.anisotropy = low ? 2 : 8;
  const stats = {};
  const part = (name, build) => { try { stats[name] = build(); } catch (error) { stats[name] = null; console.warn('Kurji - Digha road: ' + name + ' left out', error); } };
  part('landmarks', () => kurjiLandmarks(scene, W, terrain));
  part('divider', () => kurjiDivider(scene, W, terrain, landmarkMaterials().solid));
  part('underpasses', () => kurjiUnderpasses(scene, W, terrain, landmarkMaterials().solid, { low }));
  part('campus', () => kurjiCampus(scene, W, terrain, landmarkMaterials().solid));
  part('sights', () => kurjiSights(scene, W, terrain, landmarkMaterials().solid));
  part('haat', () => dighaHaat(scene, W, terrain, { low }));
  part('atal', () => dighaAtal(scene, W, terrain, landmarkMaterials().solid, { low }));
  part('road', () => dighaRoad(scene, W, terrain, landmarkMaterials().solid, { low }));   // flood wall and shops, Gate 88 to 96
  part('chowk', () => kurjiChowk(scene, W, terrain, landmarkMaterials().solid, { low }));
  part('golambar', () => setuGolambar(scene, W, terrain, landmarkMaterials().solid, { low }));
  // last: it also clears the ground the others have taken
  part('gates', () => kurjiGates(scene, W, terrain, landmarkMaterials().solid));
  return stats;
}
