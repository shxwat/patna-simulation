// What the start needs goes over the line in the order it is used: the map the city is built from, the models the builder
// puts into it, then the pictures of the ground. All at once they share the line, and the builder waits for the last of them.
// Nobody waits long: a file that stands still (index.html fetches it from the other host) must not hold up the next lot.
const within = (promise, ms) => Promise.race([promise, new Promise((go) => setTimeout(go, ms))]);
const pictures = new Set(), onLine = new Set();   // not ready yet; not even here yet
let packs = 0, quick = false;   // quick: the map's six megabytes took no time
const until = (set, coming) => { set.add(coming); const gone = () => set.delete(coming); coming.then(gone, gone); };
export const startOrder = {
  models: Promise.resolve(),     // set by main.js; a page without it asks for everything at once
  mapPart() {},                  // realmap/data.js: another file of the map is here
  mapIn() {},                    // all of them are
  modelsIn() {},                 // the vehicles are here; unpacking them takes the page a while longer
  pack(coming) { packs++; const gone = () => { if (!--packs) startOrder.modelsIn(); }; coming.then(gone, gone); return coming; },   // model-pack.js
  picture(ready, here = ready) { until(pictures, ready); until(onLine, here); return ready; },
};
export function mapFirst(map) {
  const asked = performance.now(), here = new Promise((go) => {
    let timer;
    startOrder.mapIn = () => { clearTimeout(timer); quick = performance.now() - asked < 2500; go(); };
    (startOrder.mapPart = () => { clearTimeout(timer); timer = setTimeout(go, 5000); })();
  });
  return Promise.race([here, map]).catch(() => {});
}
export function thenModels(ready) {
  const here = new Promise((go) => { startOrder.modelsIn = go; });
  startOrder.models = within(Promise.race([here, ready]).catch(() => {}), 45000);   // by then a file that stood still has come from the other host
}
// Nobody waits longer than `ms` for the next one to arrive.
async function emptied(set, ms = 15000) {
  while (set.size) if (!await within(Promise.race(set).then(() => true, () => true), ms)) return;
}
// The first look at the city shows its pictures: the last step of the start waits until they are ready. One that cannot be had
// leaves its surface plain, as ever.
export const picturesIn = () => emptied(pictures);
// When the people may have the line: behind the pictures, or beside them where there is room for both.
export const peopleNext = () => quick ? startOrder.models : emptied(onLine);
