import { lyingAt } from './vehicles/fallen-bike.js';
import { fitAmbulance } from './vehicles/ambulance.js';
import { engineFire } from './render/engine-fire.js';
import { ablaze, leak, burst, engineState, inRepairBay, recordImpact, wear } from './gameplay/vehicle-condition.js';
import { issuePlate, vehiclePlate } from './vehicles/registration.js';
import { createCameraRig, angleDelta as ad } from './render/camera-rig.js';
import { frameBudget } from './core/frame-budget.js';
import { updatePoles, poleAt } from './world/streetlight-impact.js';
import { PhysicsEvents } from './physics/events.js';
import { repair, syncDents, flushDents, readyDents, handDents } from './vehicles/damage.js';
import { createCareer } from './ui/career.js';
import { account } from './ui/account.js';
import { fullscreen } from './ui/fullscreen.js';
import { isUnifiedCity, shortCity } from './locations/geography.js';
import { storyMode } from './story/enabled.js';
import { atStation, storyAhead } from './story/ahead.js';
import * as THREE from 'three';
import * as C from './core/config.js';
import { buildDiara } from './world/compact/diara.js';
import { FADE_MATS, ROAD_LAMPS, ROAD_LAMP_LEVEL, Streamer } from './realmap/batch.js';
import { buildWorld } from './world/compact/world.js';
import { LAMP_POOLS, addStreetGlow, installLamplight, updateLamplight } from './env/lamplight.js';
import { makeSky, loadSkyLighting, skyReflection, installAtmosphericDepth, bakeDayEnvironment, SUN_DAY, FOG_SUN_DIR } from './env/sky.js';
import { ENV } from './env/env.js';
import { createEnvCore, PATNA_LIGHTING, aerialDensity } from './env/core.js';
import { createEnvPanel } from './env/panel.js';
import { shoeContacts, streetContacts } from './render/scene-detail.js';
import { createWeather } from './env/weather.js';
import { TileBounds } from './render/tile-bounds.js';
import { DetailCull } from './render/detail-cull.js';
import { screenEffects } from './render/screen-effects.js';
import { createSlim } from './render/slim.js';
import { sharedPrograms } from './render/shared-programs.js';
import { byShader } from './render/draw-order.js';
import { skipIdleLights } from './render/light-work.js';
import { settings, saveSettings, autoQuality, laptopMode, canSave, hasCoarsePointer, isIOS } from './core/settings.js';
import { createMenu } from './ui/menu.js';
import { createTouch } from './ui/touch.js';
import { viewportPoint, viewportSize } from './core/game-viewport.js';
import { riderAvatar } from './vehicles/two-up.js';
import { Traffic } from './vehicles/traffic.js';
import { createOfficerEyes } from './pedestrians/officer-face.js';
import { animatePortrait } from './pedestrians/portraits.js';
import { Crowd } from './people/crowd.js';
import { LifeFX } from './world/drive-life.js';
import { PlayerVehicle, Walker, RECOVERY_SECONDS } from './gameplay/player.js';
import { CarReflections } from './render/car-reflections.js';
import { boxesOverlap, circleOBB, sameLevel, vehicleBox, separatePedestrian } from './core/collision.js';
import { TYPES } from './vehicles/vehicles.js';
import { CHUNK_SIZE } from './stream/api.js';   // sim14: vehicles left behind are filed per chunk
import { PUNCH_CONTACT, PUNCH_LENGTH } from './people/people.js';
import { HUD } from './ui/hud.js';
import { Vitals } from './ui/gauges.js';
import { impactEffects } from './render/impact.js';
import { citySignals } from './realmap/signals.js';
import { CHECK_SPEED } from './realmap/checkpoints.js';
import { Arrest } from './gameplay/arrest.js';
import { LivingWorld } from './sim/living-world.js';
import { attachInspector } from './sim/inspector.js';
import { Police } from './gameplay/police.js';
import { Z_BLACK } from './vehicles/scorpio-s11.js';
const MY_CAR = 'Fortuner';

import { overturned, supportsInteraction, VehicleInteractions, AI_TAKE_SPEED, EXIT_SPEED } from './gameplay/interactions.js';
import { createInspector } from './gameplay/inspection.js';
import { Sound } from './audio/index.js';
import { createFullMap } from './ui/fullmap.js';
import { createFastTravel } from './ui/fast-travel.js';
import { createSourceOverlay } from './ui/source-overlay.js';
import { loadAll, loadHi, loadRoadBarriers, loadRoadFonts, glassMarksAlpha, A, VARIANTS, bikeRider, streamPedestrians, releaseCast } from './core/assets.js';
import { createCityLife, LIGHT } from './env/city-life.js';
import { clothOf, dressedMaterial } from './pedestrians/clothes.js';
import { remember, blendIn, blendOut } from './core/interp.js';
import { chooseLocation, loadLocation, COMPACT } from './locations/index.js';
import { buildPlayerHome } from './gameplay/player-home.js';
import { sprayGarages } from './gameplay/spray-garage.js';
import { biscomaunTower, fallDamage } from './gameplay/tower.js';
import { createLocationPicker } from './ui/location-picker.js';
import { vehicleName, vehicleType } from './vehicles/catalog.js';
import { specFor } from './vehicles/vehicle-specs.js';
import { massOf, shove } from './vehicles/vehicle-contact.js';
import { createLoadingBar, startupFailed } from './ui/loading.js';
import { theme } from './ui/opening.js';
import { createArrival } from './render/arrival.js';
import { mapFirst, picturesIn, thenModels } from './core/start-order.js';
import { importOnline, offline, retryLoad, watchDownloads } from './core/net.js';
import { sunTransmittance } from './env/sunlight.js';
import { ChunkManager } from './stream/chunks.js';
import { StateStore } from './stream/state.js';
import { ColdStore } from './stream/cold.js';

const Q = new URLSearchParams(location.search);
const requestedCar = (Q.has('capture') || Q.get('start') === 'drive' ? Q.get('car') : null) ?? MY_CAR;
// The location for this visit (src/locations/): ?loc=<id>, else the title-screen choice saved last time,
// else Marine Drive (the compact 3 km world on iPhone/iPad). ?map=compact still opens the compact world.
const unified = isUnifiedCity(Q);
let career;
// story mode (src/story/): loaded on first use; owns the camera and input during its cutscenes
let story = null;
const selected = chooseLocation(Q, settings.location, !unified && isIOS);
// The connected city starts in one place: Marine Drive, unless the URL names another (?loc=, for testing).
const spawnId = unified ? chooseLocation(Q, null).id : selected.id;
// Boring Road is another start within the connected city and owns its spawn; Patna Junction keeps
// the connected-city station overlay, while legacy mode loads its standalone location module.
const LOC = unified && spawnId !== 'boring-road' ? chooseLocation(new URLSearchParams('loc=marine-drive')) : selected;
const REAL = LOC !== COMPACT;
const rememberSpawn = id => { settings.location = id; saveSettings(); };
const showTitle = unified && !Q.has('capture') && !Q.has('autostart') && !Q.has('story');
if (!unified) createLocationPicker({ current: selected, query: Q, remember: rememberSpawn });

let arrival = null;   // the camera on its way down from the sky, see arrive()
installAtmosphericDepth();
installLamplight();
skipIdleLights();
const canvas = document.getElementById('c');
// the preset: named in the URL for this visit, else the saved choice, else one that suits the device
const mobile = hasCoarsePointer() || Q.get('mobile') === '1';
const automaticQuality = Q.get('mobile') === '1' ? 'low' : autoQuality();
const preferredQuality = () => settings.quality !== 'auto' ? settings.quality : automaticQuality;
const profile = Q.get('q') ?? preferredQuality();
const qualityName = ['low', 'balanced', 'performance', 'ultra'].includes(profile) ? profile : 'high';
let lookGain = settings.sensitivity, bloomGain = settings.bloom;
// Device hints are conservative startup defaults. Browsers that omit them
// still get the frame-time governor. Explicit High / Ultra stay untouched.
const laptop = laptopMode();
// `fast` is Balanced for a 120 Hz screen: the same city and traffic, lighter shapes nearer to the player and a resolution that gives way
const fast = profile === 'performance', balanced = fast || profile === 'balanced';
const limited = (balanced || profile === 'low') && laptop;
const quality = { limited, fast, balanced, high: !balanced && profile !== 'low', low: profile === 'low', ultra: profile === 'ultra' };
const requestedTraffic = Number(Q.get('traffic') ?? (REAL ? (quality.low || limited ? LOC.traffic?.perLaneLow ?? 44 : LOC.traffic?.perLane ?? 76) : quality.low ? 38 : 62));
const perLane = Number.isFinite(requestedTraffic) ? Math.max(0, Math.min(144, Math.round(requestedTraffic))) : 58;
const loadProgress = createLoadingBar();
const FILES = 0.55;   // share of the bar given to downloads
const connectionNote = (waiting) => loadProgress.note(!waiting ? null : offline() ? 'You’re offline. Waiting for a connection' : 'Connection trouble. Trying again');
const endConnectionNote = watchDownloads(connectionNote);
// boot timeline (ms since navigation) for the load budgets in tools/: window.__boot
const boot = window.__boot = {};
const bootMark = (name) => { boot[name] = Math.round(performance.now()); };
let arrived = 0;
THREE.DefaultLoadingManager.onProgress = (url, loaded, total) => loadProgress(arrived = FILES * loaded / Math.max(total, 90), 'Loading ' + LOC.name);
// The post pass applies FXAA. Laptop mode avoids a second multisampled HDR buffer.
const usePost = Q.get('fx') !== '0' && (!quality.low || Q.get('fx') === '1');
if (usePost) glassMarksAlpha();
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !usePost, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('capture') });
} catch (error) {
  startupFailed(error, 'webgl');
}
// Safari and Chrome on a Mac forget a pipeline after 96 others (shared-programs.js); other systems keep them all.
const shared = /Mac|iPhone|iPad/.test(navigator.platform) && !/Firefox/.test(navigator.userAgent) && Q.get('shared') !== '0' ? sharedPrograms(renderer) : null;
const slim = createSlim(renderer, fast);
// The GPU can drop the context (driver reset, sleep, too many tabs). The game pauses and says so; if the
// browser restores the context three.js rebuilds its GPU state and play continues.
let contextLost = false, signalLost, lost = new Promise(resolve => { signalLost = resolve; });
canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault(); contextLost = true; window.__gpNotice?.('lost');
  signalLost(); lost = new Promise(resolve => { signalLost = resolve; });
});
canvas.addEventListener('webglcontextrestored', () => { contextLost = false; window.__gpNotice?.(null); renderer.shadowMap.needsUpdate = true; });
// A pixel budget keeps the same preset usable across laptop and external displays.
let { width: viewWidth, height: viewHeight } = viewportSize();
function pixelLimit() {
  const pixels = quality.ultra ? 11000000 : quality.low ? (mobile ? 750000 : 1050000) : quality.high ? 4500000 : limited ? 1900000 : 3400000;
  return Math.min(devicePixelRatio, quality.ultra || quality.high ? 2 : quality.low ? 1 : 1.65,
    Math.sqrt(pixels / (viewWidth * viewHeight)));
}
// Ultra keeps the canvas (HUD, grade, FXAA, grain) at the full display resolution but draws the world into
// a target of about ULTRA_PIXELS and sharpens it on the way up; the governor below moves that between
// ULTRA_FLOOR and the full canvas, so a Retina laptop holds its refresh rate instead of shading 6 MP of
// multisampled HDR every frame.
const ULTRA_PIXELS = 3.2e6, ULTRA_FLOOR = 2.0e6;
// Leave the final presentation at canvas resolution, including the HUD.
const scenePixelRatio = (pixels) => Math.min(pixelLimit(), Math.sqrt(pixels / (viewWidth * viewHeight)));
// renderScale is the pixel ratio the world is drawn at. With post-processing the canvas stays at the
// limit and only the scene target shrinks; without it the canvas itself is resized.
let renderScale = quality.ultra && usePost ? scenePixelRatio(ULTRA_PIXELS)
  : quality.balanced && usePost ? scenePixelRatio(limited || fast ? 1250000 : 2200000) : pixelLimit();
function applyRenderScale(resized) {
  const cap = pixelLimit();
  if (!post) renderer.setPixelRatio(renderScale);
  else { if (resized) renderer.setPixelRatio(cap); post.setScale(renderScale / cap); }
}
renderer.setPixelRatio(usePost ? pixelLimit() : renderScale);
renderer.setSize(viewWidth, viewHeight, false);
// rx-light: AgX keeps highlights neutral (no ACES orange/saturation push); exposure is set per time of day
renderer.toneMapping = THREE.AgXToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const refreshOrder = byShader(renderer);

// The city root is identity. Three walks hidden subtrees too, including
// inactive vehicles and districts still waiting for their first upload.
// They rejoin the normal traversal on the very frame they become visible.
// Keep explicit full updates for setup, transforms and capture tools.
class CityScene extends THREE.Scene {
  constructor() {
    super();
    this.matrixAutoUpdate = false;
  }
  onBeforeRender(renderer, scene, camera) {
    this.tileBounds?.begin(renderer, camera);
    this.detailCull?.begin(renderer, scene, camera);
  }
  onAfterRender() {
    this.regroup();
    this.tileBounds?.end();
    this.detailCull?.end();
  }
  // Most of the city is out of sight and hidden, five thousand pieces in all. The renderer goes through the list
  // for the picture and again for the shadows: for one render it is handed those that are left.
  sift() {
    if (this.everything) return;   // a render within a render
    const all = this.everything = this.children, seen = this.seen ||= [];
    seen.length = 0;
    for (let i = 0; i < all.length; i++) if (all[i].visible) seen.push(all[i]);
    this.sifted = seen.length; this.children = seen;
  }
  regroup() {
    const all = this.everything;
    if (!all) return;
    for (let i = this.sifted; i < this.seen.length; i++) all.push(this.seen[i]);   // put in while it was being drawn
    this.children = all; this.everything = null;
  }
  // Last of all that decide what is seen this time. Others hook in later, so it looks again before each picture.
  siftLast() {
    if (this.onBeforeRender === this.lastHook) return;
    const before = this.onBeforeRender, last = (...given) => { before.apply(this, given); if (this.lastHook === last) this.sift(); };
    this.onBeforeRender = this.lastHook = last;
  }
  updateMatrixWorld(force) {
    if (force || this.parent || this.matrixAutoUpdate || this.matrixWorldNeedsUpdate)
      return super.updateMatrixWorld(force);
    const children = this.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      // most of the city: a single piece that stays where it is
      if (!child.matrixAutoUpdate && !child.matrixWorldNeedsUpdate && !child.children.length) continue;
      if (!child.visible || child.userData.restingPose) continue;
      child.updateMatrixWorld(false);
      // Pool poses change on simulation ticks, not on every display refresh.
      if (child.userData.poolPose) child.userData.restingPose = true;
    }
  }
}
const scene = new CityScene();
const camera = new THREE.PerspectiveCamera(56, viewWidth / viewHeight, 0.38, 6200);

// ---------- sky, env, lights ----------
async function loadMapSource(entry) {
  const [location, survey] = await Promise.all([loadLocation(entry).then((it) => { it.ahead?.(); return it; }), entry.preloadData && retryLoad(entry.preloadData)]);
  return { location, data: await location.loadData(survey) };
}
await window.__nearAsked;   // which server is nearer (index.html)
// The code alone took two seconds: the line is the narrow place, and what goes over it first costs nothing. The title's
// film first then; on a fast line the map does not wait for it.
if (performance.now() > 2000) await window.__filmAhead;
const mapSource = REAL ? loadMapSource(LOC) : null, skyLighting = retryLoad(loadSkyLighting), mapHere = mapFirst(mapSource);
// small, and the builder comes to them before the vehicles are here
const barriers = REAL ? loadRoadBarriers() : null, fonts = loadRoadFonts();
for (const early of [skyLighting, barriers]) early?.catch(() => {});   // reported by whoever waits for them
await window.__filmAhead;   // the title's film
// The city goes up while the vehicles and people are still on the line; its builder waits for them where it needs them.
let filesIn = false;
const assets = mapHere.then(() => loadAll(renderer, quality, requestedCar, REAL)).then(() => { filesIn = true; });
thenModels(assets);
// Until this mark index.html watches every download for a standstill: only with the last one in is the start past it.
Promise.all([assets, mapSource]).then(() => bootMark('downloaded'), () => {});   // whoever waits for a failed one reports it
const [{ sky, uniforms: skyU }, lighting, realmap] = await Promise.all([
  makeSky(), skyLighting, mapSource,
]).catch(startupFailed);
if (!realmap?.location.buildsAhead) await assets.catch(startupFailed);
bootMark('mapped');
scene.add(sky);
// rx-light: the day IBL is baked from the visible sky and a sunlit dusty ground
let reflectionsFor;
function bakeSkyLighting() {
  lighting.day = bakeDayEnvironment(renderer, sky, skyU, new THREE.Color(0.34, 0.30, 0.25));
  reflectionsFor = skyReflection(renderer, lighting);
}
bakeSkyLighting();
// the bake lives only on the GPU: without it everything in shade is black after a restore
canvas.addEventListener('webglcontextrestored', bakeSkyLighting);

const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); scene.add(hemi);
let shadowAt = 0;
const sun = new THREE.DirectionalLight(0xffffff, 1);
sun.castShadow = true;
// rx-light: one camera-following sun shadow, pushed ahead of the view (most of the box is in
// front of the camera) and snapped to its own texel grid so edges don't crawl. ~5-7 cm texels.
const shadowSize = quality.ultra || quality.high ? 2048 : quality.low ? 768 : limited ? 1024 : 1536;
let shadowHalf = quality.ultra ? 68 : quality.high ? 62 : quality.low ? 30 : 50;
let shadowTexel = 2 * shadowHalf / shadowSize;
sun.shadow.mapSize.set(shadowSize, shadowSize);
Object.assign(sun.shadow.camera, { left: -shadowHalf, right: shadowHalf, top: shadowHalf, bottom: -shadowHalf, near: 1, far: 520 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.025;
scene.add(sun, sun.target);
if (REAL) {
  scene.tileBounds = new TileBounds(sun);
  scene.detailCull = new DetailCull(scene.tileBounds, fast);
  scene.detailCull.thin.slim = slim;
}
scene.fog = new THREE.FogExp2(0x0b1018, 0.002);

loadProgress(filesIn ? FILES : arrived, 'Building the road');
const world = REAL ? await realmap.location.build(scene, { quality, data: realmap.data, sky: skyU, query: Q, assets, barriers, fonts,
  progress: (label, phase) => loadProgress(filesIn ? FILES + (1 - FILES) * .92 * phase / 6 : arrived, label) }).catch(startupFailed) : buildWorld(scene, quality, skyU);
bootMark('built');
releaseCast();   // where the world has not done it
if (REAL) world.location = realmap.location;
// streaming: GPU residency + predictive preload of the streamed tiles, chunk events and persistent entity
// state (src/stream/). It switches itself on only when the streamed tiles outgrow the memory budget (decided
// once they are adopted, below): today's Patna world (~225 MB) fits, and measured, uploading everything at
// the loading screen (the old behaviour) gives fewer hitches on teleports than streaming does.
// ?stream=1 forces it on, ?stream=0 off; ?streamMB=<n> sets the budget (to try it on this world); ?cold=0 keeps released tiles' arrays uncompressed.
let streaming = false;
const chunks = world.chunks = new ChunkManager({ renderer, scene, budgetMB: +Q.get('streamMB') || (quality.low ? 400 : quality.ultra ? 1400 : 900) });
world.state = new StateStore();
// a location may ask for a wider sun shadow (Patna Junction: the 237 m station frontage over the forecourt)
if (world.shadowHalf > shadowHalf) { shadowHalf = world.shadowHalf; shadowTexel = 2 * shadowHalf / shadowSize; Object.assign(sun.shadow.camera, { left: -shadowHalf, right: shadowHalf, top: shadowHalf, bottom: -shadowHalf }); sun.shadow.camera.updateProjectionMatrix(); }
const weather = createWeather(scene,quality);
// Balanced adds six-sample contact shading at half resolution when there
// is headroom. The depth-aware upsample keeps thin silhouettes intact.
const aoMode = Q.get('ao') === '0' ? false : Q.get('ao') === '1' ? 'half' : Q.get('ao') === 'full' ? 'full' : quality.low ? false : 'half';
// On dense displays the scene already resolves above CSS resolution.
// Keep the final FXAA pass and avoid a second multisampled HDR buffer.
const defaultSamples = limited || (quality.balanced && pixelLimit() > 1.2) ? 0 : 2;
const samples = Q.get('samples') === '0' ? 0 : Number(Q.get('samples')) || defaultSamples;
const post = usePost ? screenEffects(renderer,!REAL,quality.ultra || Q.get('fx') === '1',{
  ao: aoMode, samples, balanced: quality.balanced,
  aoSamples: quality.balanced && aoMode === 'half' ? 6 : undefined,
}) : null;
if (post && renderScale < pixelLimit()) post.setScale(renderScale / pixelLimit());
if (!REAL) buildDiara(scene, world);
// real lights borrowed from the nearest street lamps (fixed count, so no shader recompiles)
const LAMP_N = quality.ultra ? 5 : quality.low ? 1 : quality.high ? 3 : 2, lampLights = [];
// rx-light: ~3000 K street LED, warm but not sodium-orange
for (let i = 0; i < LAMP_N; i++) { const l = new THREE.PointLight(0xffc183, 0, 34, 1.4); scene.add(l); lampLights.push(l); }
// Each light keeps its lamp for as long as that lamp is among the nearest, and fades out before it is
// handed to another lamp, so pools of light never jump from one pole to the next.
const lampSlots = lampLights.map(() => ({ lamp: null, gain: 0 })), nearLamps = [], nearLampD = [];
const LAMP_SEEN = quality.low ? 6 : LAMP_POOLS, seenLamps = [];
const heldByLight = (lamp) => { for (const slot of lampSlots) if (slot.lamp === lamp) return slot.gain; return 0; };
function updateLampLights(fx, fz, dt) {
  ROAD_LAMP_LEVEL.value = lampN;
  nearLamps.length = nearLampD.length = 0;
  if (lampN >= 0.05) for (const p of world.lampPos) {
    if (!p[3]) continue;
    const dz = p[2] - fz; if (dz > 120 || dz < -120) continue;
    const dx = p[0] - fx; if (dx > 120 || dx < -120) continue;
    if (p.stall && LIGHT.open.value <= .02) continue;   // shut for the night
    // A bulb under a canopy wins only close by: it must not take the place of the street lamp above it.
    const s = Math.min(1, p[3]), d = (dx * dx + dz * dz) / (s * s);
    let i = nearLampD.length;
    if (i === LAMP_SEEN) { if (d >= nearLampD[i - 1]) continue; i--; }
    while (i > 0 && nearLampD[i - 1] > d) { nearLampD[i] = nearLampD[i - 1]; nearLamps[i] = nearLamps[i - 1]; i--; }
    nearLampD[i] = d; nearLamps[i] = p;
  }
  seenLamps.length = 0; seenLamps.push(...nearLamps);
  if (nearLamps.length > LAMP_N) nearLamps.length = LAMP_N;   // the first few are real lights
  for (const slot of lampSlots) {
    const wanted = slot.lamp !== null && nearLamps.includes(slot.lamp);
    slot.gain = Math.max(0, Math.min(1, slot.gain + (wanted ? dt : -dt) * 3.2));
    if (!wanted && slot.gain === 0) slot.lamp = null;
  }
  if (lampLights[LAMP_N - 1].userData.fire) lampSlots[LAMP_N - 1].gain = 0;   // lent to the fire (fireLight)
  for (const lamp of nearLamps) {
    if (lampSlots.some(slot => slot.lamp === lamp)) continue;
    const free = lampSlots.find(slot => slot.lamp === null);
    if (free) {
      free.lamp = lamp;
      free.surface = lamp[4] ?? world.heightAt(lamp[0], lamp[2], lamp[1] - 8);
    }
  }
  for (let i = 0; i < LAMP_N; i++) {
    const l = lampLights[i], slot = lampSlots[i], p = slot.lamp;
    const pool = ROAD_LAMPS.value[i];
    if (l.userData.stage) { slot.gain = pool.w = 0; continue; }   // lent to a story scene (src/story/lights.js)
    if (!p) { l.intensity = 0; pool.w = 0; continue; }
    l.position.set(p[0], p[1], p[2]);
    l.intensity = slot.gain * lampN * 55 * p[3] * (p.stall ? LIGHT.open.value : 1) * Math.min(1, Math.max(0, 1.4 - Math.hypot(p[0] - fx, p[2] - fz) / 80));
    pool.set(p[0], slot.surface, p[2], l.intensity * .009);
  }
  updateLamplight(seenLamps, lampN >= .05 ? lampN : 0, dt, heldByLight, 55, fx, fz);
}
const traffic = new Traffic(scene, perLane, quality, world.parked, REAL);
traffic.driveSurfaceAt = world.driveSurfaceAt;
// One record of contacts per game. The Living World listens through physics.mind.
traffic.physics = new PhysicsEvents();
// a car knocked off its line slides until it meets a kerb, a parapet or a building: the push out of it, or true at a standing mast
traffic.wreckHits = (x, z, v) => world.bounds?.(x, z, v.dims.W / 2, false, undefined, v.y) || poleAt(world, x, z, v, traffic.physics);
// Programs are keyed by where they draw: with post-processing the world goes into a linear HDR target, so
// compiling against the canvas (sRGB + tone mapping) would build variants that are never used and leave
// the real ones to compile on first sight. Compile against a target of the same kind instead.
const sceneTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: post ? samples : 0 });
function compileForScene(object, into = scene) {
  const previous = renderer.getRenderTarget();
  renderer.setRenderTarget(post ? sceneTarget : null);
  // three polls for programs that a lost context never finishes; warming up is optional, so stop waiting
  try { return Promise.race([translated(renderer.compile(object, camera, into)), lost]); } finally { renderer.setRenderTarget(previous); }
}
// renderer.compileAsync() waits like this too, but trips over materials that a restored context has forgotten.
async function translated(materials) {
  for (;;) {
    for (const material of materials) if (renderer.properties.get(material).currentProgram?.isReady() !== false) materials.delete(material);
    if (!materials.size) return;
    await new Promise((done) => setTimeout(done, 10));
  }
}
// The graphics card translates programs by itself while the city around them is still being made, so they are asked for as
// early as the lights are known. Stand-ins go to the compiler: three.js shares programs by what is in them, and the real
// materials stay untouched until prewarm() below, whatever is still done to them on the way.
const standIns = new Map();
// A copy made like the original, property by property. An object with the material as its prototype, or one put together in
// any other way, has a shape of its own in the browser's eyes, and the renderer reads all materials slower from then on.
function copyOf(material) {
  const copy = new material.constructor();
  for (const key of Object.keys(material)) copy[key] = key === '_listeners' ? undefined : material[key];
  return copy;
}
function compileAhead() {
  const standIn = (material) => {
    if (!standIns.has(material)) standIns.set(material, copyOf(material));
    return standIns.get(material);
  };
  // the lamp in the player's home and the player's headlights come later (player-home.js, player.js); every lit program counts them
  const lights = [new THREE.PointLight(), new THREE.SpotLight()];
  const worn = [], { environment } = scene, target = renderer.getRenderTarget();
  scene.traverse((o) => {
    if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    worn.push([o, o.material]);
    o.material = Array.isArray(o.material) ? o.material.map(standIn) : standIn(o.material);
  });
  try {
    scene.add(...lights);
    scene.environment ||= lighting.day;   // every sky has the same shape
    renderer.setRenderTarget(post ? sceneTarget : null);
    renderer.compile(scene, camera);
  } finally {
    renderer.setRenderTarget(target); scene.environment = environment; scene.remove(...lights);
    for (const [o, material] of worn) o.material = material;
  }
}
// the location hands traffic its lanes and builds its crowd (src/locations/<id>/index.js attach); a
// location without attach() gets the shared ones: its lane paths and src/realmap/life.js
async function attachLocation() {
  const location = realmap.location;
  const own = location.attach ? await location.attach({ scene, world, traffic, quality }) : null;
  if (own?.crowd) return own;
  if (!location.attach) (await import('./realmap/traffic-bridge.js')).adoptTraffic(traffic, world);
  // the shared roadside crowd walks a dual carriageway's verges; a place without one brings its own crowd
  if (!(world.cws?.length >= 2)) throw new Error(`location ${location.id}: attach() must return { crowd, life } when the world has no carriageways`);
  return (await import('./realmap/life.js')).realLife(scene, world, quality, traffic.paths);
}
const warming = Q.get('warm') === '1' || (!isIOS && Q.get('warm') !== '0');
if (warming) compileAhead();
if (world.streetTiles) { const at = world.spawn(Q); world.streetTiles.prefetch(at.x, at.z); }
const realLife = REAL ? await attachLocation().catch(startupFailed) : null;
// Long barrier runs are fixed. Their boxes fit the sun's shadow far better than the spheres three tests.
if (REAL) for (const mesh of scene.children) if (mesh.isInstancedMesh && mesh.name.startsWith('Jersey barriers')) scene.tileBounds.add(mesh);
chunks.adopt(Streamer.instances);
if (world.streetTiles) world.streetTiles.prewarm = mesh => chunks.prewarmMesh(mesh);
if (world.houses) world.houses.prewarm = mesh => chunks.prewarmMesh(mesh);
streaming = !!world.streetTiles || Q.get('stream') === '1' || (Q.get('stream') !== '0' && chunks.total > chunks.budget);
if (streaming && Q.get('cold') !== '0') chunks.cold = new ColdStore();
bootMark('attached');
const crowd = REAL ? realLife.crowd : new Crowd(scene, world.stallSpots, world, quality);
if (crowd.layout) crowd.layout.traffic = traffic;
const life = REAL ? realLife.life : new LifeFX(scene, world, quality);
for (const jeep of life.jeeps || []) traffic.units.add(jeep);
const updateShoes = REAL ? shoeContacts(scene) : null;
const updateContacts = REAL ? null : streetContacts(scene,world,quality);
traffic.cam = camera; traffic.people = () => crowd.people;
traffic.chunks = world.chunks ?? null;   // sim14: streaming LOD tiers for the traffic simulation rate (when the world streams)
// Upload streamed textures smoothly across presentation frames while the instanced car stays visible.
traffic.warmModel = async (model) => {
  const maps = new Set();
  model.traverse(object => {
    if (!object.isMesh) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const texture of Object.values(material)) if (texture?.isTexture) maps.add(texture);
    }
  });
  await compileForScene(model, scene);
  await new Promise(resolve => requestAnimationFrame(resolve));
  let smallCount = 0;
  for (const texture of maps) {
    renderer.initTexture(texture);
    const w = texture.image?.width || 0;
    if (w >= 256 || ++smallCount >= 2) {
      smallCount = 0;
      await new Promise(resolve => requestAnimationFrame(resolve));
    }
  }
};
const hud = new HUD();
hud.place = unified ? 'Patna, Bihar' : REAL ? LOC.hudLine || `${LOC.subtitle} · Patna` : 'J.P. Ganga Path · Patna';
const police = new Police(scene, traffic, world);
if (unified) traffic.signals = citySignals(scene, traffic, world);
if (REAL) hud.minimap = (px, pz, heading, tr, pk) => world.drawMinimap(hud.mg, hud.mapSize, px, pz, heading, tr, pk);
const sound = new Sound(camera, world, quality);
const living = REAL && Q.get('living')!=='0' ? new LivingWorld(traffic,crowd,police,ENV,quality,sound) : null;
if (living && (Q.has('ai') || Q.has('debug'))) attachInspector(living,Q.has('ai'));

// env-life: lights, crowd presence / weather behaviour, traffic and grip follow ENV
const city = createCityLife({ world, traffic, crowd, weather, envtest: Q.has('envtest') });

// ---------- day / night: driven by the live environment (src/env/) ----------
// env-core: real IST clock + astronomy + Open-Meteo weather fill ENV; this section turns ENV into
// the rx-light rig (sun/moon light, sky dome, IBL crossfade, haze fog, exposure). T and Y are
// shortcuts into Custom mode; G opens the Environment panel.
const envCore = createEnvCore({ query: Q });
const envPanel = createEnvPanel(envCore, hud);
hud.onEnvButton = () => career?.scriptedSky || story?.active ? hud.toast('Mission time and weather are fixed') : envPanel.toggle();
window.__env = { ENV, core: envCore, panel: envPanel };
weather.onCycle = (preset) => { envCore.preset(preset); envPanel?.syncSliders(); };
let night = 0, gold = 0;
const cN = { hs: new THREE.Color(0x283854), hg: new THREE.Color(0x10131c), fog: new THREE.Color(0x070b14) };
// rx-light: day = crisp Indian afternoon sky with warm dusty horizon; fog matches horizon haze
const cD = { hs: new THREE.Color(PATNA_LIGHTING.skyFill), hg: new THREE.Color(PATNA_LIGHTING.groundBounce), fog: new THREE.Color().setRGB(.60, .63, .67) };
const cG = { hs: new THREE.Color(0xc8b29a), hg: new THREE.Color(0x745f4d), fog: new THREE.Color(0xdc9d6e), sun: new THREE.Color(0xff9a4e) };
const tmpC = new THREE.Color(), sunDir = new THREE.Vector3().copy(SUN_DAY);
const stormColor = new THREE.Color(0x747e84), winterColor = new THREE.Color(0xa6acae), stormFog = new THREE.Color(), tmpGlow = new THREE.Color();
// sodium and LED street light scattered back off a low cloud base or rain over Patna (linear)
const cityGlow = new THREE.Color().setRGB(.115, .062, .028);
const moonColor = new THREE.Color(0x9fb4d8), rainTint = new THREE.Color(), rainDay = new THREE.Color(.55, .64, .72), rainNight = new THREE.Color(.13, .155, .2);
const flashDir = new THREE.Vector3(), lightDir = new THREE.Vector3(.3, 1, .2).normalize();
let lampN = 0, lightingNight = -1, lightingGold = -1, lastFlash = 0;
canvas.addEventListener('webglcontextrestored', () => { lightingNight = lightingGold = -1; });
let nightShadows = true;
// rx-light: daylight balance (sun : sky ~ 4 : 1 on the ground, as on a dusty clear afternoon)
function lightOption(name, fallback) {
  const raw = Q.get(name), value = Number(raw);
  return raw !== null && raw.trim() && Number.isFinite(value) && value >= 0 ? value : fallback;
}
const debugCam = Q.has('debug');
const DAY = { sun: lightOption('sun', 7.6), env: lightOption('env', .50), exposure: lightOption('exp', PATNA_LIGHTING.dayExposure),
  fog: lightOption('fogd', .00058), haze: lightOption('haze', .68), fill: lightOption('fill', 1.75) };
const DEG = Math.PI / 180, smooth01 = THREE.MathUtils.smoothstep;
const BAKED_SUN_AZ = Math.atan2(SUN_DAY.z, SUN_DAY.x);
const trans = [0, 0, 0], trans40 = sunTransmittance(40.9 * DEG, .3, [0, 0, 0]);
const smoothstep = (a, b, x) => smooth01(x, a, b);
function applyNight(cinemaTime) {
  const sunAlt = ENV.sun.altitude, moonAlt = ENV.moon.altitude;
  // night: full below -9 deg (a little past civil dusk); gold: the low-sun grade below ~16 deg
  const n = 1 - smoothstep(-9 * DEG, -.5 * DEG, sunAlt);
  const g = (1 - smoothstep(2 * DEG, 16 * DEG, sunAlt)) * (1 - n);
  night = n; gold = g;
  const storm = Math.min(1, Math.max(ENV.rain * .95, ENV.storm, smoothstep(.6, 1, ENV.cloud) * .55));
  const winter = ENV.fog, flash = ENV.lightning;
  const cloudDim = smoothstep(.25, 1, ENV.cloud);                 // overcast: dimmer, softer sun
  lampN = ENV.lightsOn;
  world.setNight(lampN); world.sprayGarages?.setNight(lampN); world.tower?.setNight(lampN); traffic.night = Math.max(n, g * 0.24, ENV.storm * .5, ENV.fog * .5);
  skyU.uDay.value = 1 - n; skyU.uGold.value = Math.min(1, g / Math.max(.001, 1 - n));
  skyU.uSun.value.fromArray(ENV.sun.dir);
  skyU.uStorm.value = storm; skyU.uFlash.value = flash;
  skyU.uSkyRot.value = (ENV.sun.azimuth - BAKED_SUN_AZ) / (2 * Math.PI);
  // local sidereal angle turns the stars
  const d = ENV.time.date.getTime() / 864e5 - 10957.5;
  skyU.uNightRot.value = (((280.16 + 360.9856235 * d + 85.14) / 360) % 1 + 1) % 1;
  skyU.uMoon.value.fromArray(ENV.moon.dir);
  skyU.uMoonLit.value = ENV.moon.illumination; skyU.uMoonCos.value = 2 * ENV.moon.illumination - 1;
  skyU.uCloud.value = ENV.cloud;
  // the monsoon deck closes in with cloud cover and rain; the city's lights glow on its base after dark
  skyU.uDeck.value = Math.max(smoothstep(.5, .92, ENV.cloud) * (.55 + .45 * smoothstep(.02, .4, ENV.rain)), ENV.storm);
  skyU.uRain.value = ENV.rain;
  skyU.uCityGlow.value.copy(cityGlow).multiplyScalar(ENV.lightsOn * (1 - skyU.uDay.value * .85) * (.35 + .65 * skyU.uDeck.value));
  {
    // the cloud layer rides the wind (windDir is where it blows from)
    const now = performance.now() / 1000, dt = Math.min(.25, now - (applyNight.at ?? now)), to = (ENV.windDir + 180) * DEG;
    applyNight.at = now;
    const drift = .0016 + .0009 * Math.min(12, ENV.windSpeed || 0);
    if (cinemaTime !== undefined) skyU.uCloudDrift.value.set(-Math.cos(to) * drift * cinemaTime, -Math.sin(to) * drift * cinemaTime);
    else {
      skyU.uCloudDrift.value.x -= Math.cos(to) * drift * dt;
      skyU.uCloudDrift.value.y -= Math.sin(to) * drift * dt;
    }
  }
  const moonUp = smoothstep(-1 * DEG, 8 * DEG, moonAlt);
  // a city sky: Patna's lights wash out all but the brighter stars
  skyU.uStars.value = (1 - .45 * ENV.moon.illumination * moonUp) * (1 - .45 * ENV.haze) * (1 - .62 * ENV.lightsOn);
  if (flash > 0 && lastFlash === 0) { // each strike lights a different part of the cloud deck
    const a = cinemaTime === undefined ? Math.random() * Math.PI * 2 : 1.4;
    const height = cinemaTime === undefined ? .25 + Math.random() * .35 : .38;
    flashDir.set(Math.cos(a), height, Math.sin(a)).normalize();
    skyU.uFlashDir.value.copy(flashDir);
  }
  lastFlash = flash;
  world.setLight?.(n, g, skyU.uSun.value);
  world.setWetness?.(ENV.wetness);
  hemi.color.copy(cD.hs).lerp(cG.hs, g).lerp(cN.hs, n); hemi.groundColor.copy(cD.hg).lerp(cG.hg, g).lerp(cN.hg, n);
  // The baked sky IBL is the daylight fill; the hemisphere light only lifts dusk and night
  // (more under a bright moon) and overcast days (the light is all sky, no sun). By day it also carries what the
  // clear-sky IBL lacks: sunlight scattered by Patna's dust and off sunlit streets, which keeps shade warm and readable.
  hemi.intensity = ((DAY.fill * (1 - g) + g * .22 + cloudDim * .2) * (1 - n) + n * (.60 + .2 * ENV.moon.illumination * moonUp)) * (1-storm*.29) + storm*(1-n)*.55 + flash*.95;
  addStreetGlow(hemi, n);
  // the shadow light is the sun by day, the moon by night; they hand over near -1.5 deg where both are 0
  const sunVis = smoothstep(-1 * DEG, 4 * DEG, sunAlt);
  const moonI = (1 - smoothstep(-6 * DEG, -2 * DEG, sunAlt)) * moonUp * Math.pow(ENV.moon.illumination, 1.4) * .34;
  sunTransmittance(sunAlt, ENV.haze, trans);
  const sunGain = Math.min(1.25, Math.pow(trans[1] / trans40[1], .6));
  const atten = (1 - cloudDim * .82) * (1 - storm * .9) * (1 - winter * .6);
  // golden hour: the haze model alone leaves a low winter sun nearly dark and the scene grey; keep a warm
  // raking light down to the horizon (fades with cloud, rain and fog like the rest of the sun)
  const goldLift = g * sunVis * atten;
  const sunI = DAY.sun * Math.max(sunGain, .58 * goldLift) * sunVis * atten;
  const moonL = moonI * (1 - cloudDim * .85) * (1 - storm * .9) * (1 - winter * .5);
  if (sunAlt > -1.5 * DEG) {
    sunDir.fromArray(ENV.sun.dir); if (sunDir.y < .02) sunDir.y = .02;
    const peak = Math.max(trans[0], trans[1], trans[2], 1e-4);
    sun.color.setRGB(trans[0] / peak, trans[1] / peak, trans[2] / peak).lerp(tmpC.set(0xfff4e0), .52 * smoothstep(18 * DEG, 48 * DEG, sunAlt));
    sun.color.lerp(cG.sun, .82 * goldLift);
  } else {
    if (moonAlt > 0) sunDir.fromArray(ENV.moon.dir); else sunDir.copy(lightDir);
    if (sunDir.y < .05) sunDir.y = .05;
    sun.color.copy(moonColor);
  }
  sunDir.normalize();
  if (sunAlt > -1.5 * DEG) skyU.uCloudSun.value.copy(sun.color).multiplyScalar(.35 + .65 * sunVis * (1 - cloudDim * .5));
  // visible sun disc: transmittance colour, fades out below the horizon and behind cloud/fog
  const discVis = smoothstep(-1.2 * DEG, .3 * DEG, sunAlt) * (1 - cloudDim * .9) * (1 - winter * .85) * (1 - n);
  const discPeak = Math.max(trans[0], 1e-4), discGain = .6 + .9 * Math.min(1, trans[1] / trans40[1]);
  skyU.uSunDisc.value.setRGB(trans[0] / discPeak, trans[1] / discPeak, trans[2] / discPeak).multiplyScalar(discVis * discGain);
  sun.intensity = sunI + moonL + flash * 1.8;
  // castShadow stays constant (toggling it recompiles every lit shader); the low preset drops the night shadow pass instead
  nightShadows = !quality.low || n < 0.65; sun.shadow.intensity = nightShadows ? 1 : 0;
  // the haze glows toward whichever light is up
  const hx = sunAlt > -6 * DEG ? ENV.sun.dir : ENV.moon.dir, hl = Math.hypot(hx[0], hx[2]) || 1;
  FOG_SUN_DIR.x = hx[0] / hl; FOG_SUN_DIR.y = 0; FOG_SUN_DIR.z = hx[2] / hl;
  // rain air: grey by day; after dark it is lit only by the city, so it stays dark with a warm cast
  stormFog.copy(stormColor).multiplyScalar(1 - n * .86).add(tmpGlow.copy(cityGlow).multiplyScalar(n * lampN * .55));
  scene.fog.color.copy(tmpC.copy(cD.fog).lerp(cG.fog,g).lerp(cN.fog,n))
    .lerp(stormFog,storm*.62).lerp(winterColor,winter*(1-n*.75));
  // fog density from the visibility (Koschmieder: ~2% contrast at the visibility distance)
  scene.fog.density = aerialDensity(ENV.visibility, ENV.haze, g, n, storm, winter, DAY.fog / .00048);
  // Distant geometry is the dominant cost on the long open riverfront.
  // Keep the transition stable as pressure fluctuates. The far plane follows
  // the atmospheric extinction distance, well behind the visible skyline.
  if (limited) scene.fog.density = Math.max(.0023, scene.fog.density);
  skyU.uHaze.value.copy(scene.fog.color);
  skyU.uHazeAmount.value = THREE.MathUtils.lerp(DAY.haze*(.75+.5*ENV.haze)*(1-n*.6), .97, winter); skyU.uHazeFall.value = 7.5 + g*4.5*(1-winter) - winter*6.3;   // the golden-hour dust sits low: colour above it
  // IBL crossfade, quantised so the 384x512 blend only re-renders when the mix visibly changes
  const qn = Math.round(n * 128) / 128, qg = Math.round(g * 128) / 128;
  if (qn !== lightingNight || qg !== lightingGold) {
    scene.environment = reflectionsFor(qn,qg); lightingNight=qn; lightingGold=qg;
  }
  scene.environmentIntensity = THREE.MathUtils.lerp(THREE.MathUtils.lerp(DAY.env, .74, g), .62, n) * (1 + cloudDim * .35 * (1 - n)) * (1 - storm * .25);
  renderer.toneMappingExposure = THREE.MathUtils.lerp(THREE.MathUtils.lerp(DAY.exposure, PATNA_LIGHTING.duskExposure, g), PATNA_LIGHTING.nightExposure, n) * (1 + .18 * cloudDim * (1 - n));
  rainTint.copy(rainDay).lerp(rainNight, n).multiplyScalar(1 + lampN * .35 * n);
  // lights bleed further in the dark and through mist
  if (post) post.warmth = .85 * goldLift;
  if (post) post.bloom = (.26 + n * .42 + Math.min(.45, winter * .45 + ENV.haze * .10)) * bloomGain;
  if (post) post.threshold = THREE.MathUtils.lerp(1.14, .92, n);
}
envCore.updateEnv(1 / 60);
applyNight();
window.__env.apply = applyNight;

// ---------- player ----------
const parked = [];   // vehicles the player owns (driven one included)
let captureFocus = null;   // set only by the headless scenery camera

const startingCar = Object.hasOwn(A.veh, requestedCar) ? requestedCar : MY_CAR;
const carProbe = !quality.high || Q.get('probe') === '0' ? null : new CarReflections(renderer, quality.ultra ? 256 : 128);
function makeStartingCar(variant, service) {
  const type = vehicleType(variant)
    ?? Object.keys(VARIANTS).find(kind => VARIANTS[kind].includes(variant))
    ?? 'suv';
  const playerCar = new PlayerVehicle(scene, type, variant, { detailed: !quality.low, paint: service === 'police' || service === 'ambulance' ? new THREE.Color(0xe3e6e6) : variant === MY_CAR ? Z_BLACK : undefined });
  if (service === 'ambulance') fitAmbulance(playerCar);
  return playerCar;
}
let car = makeStartingCar(startingCar);
const defaultZ = Q.get('cam') === 'drone' ? -1374 : -892;
const requestedZ = Q.has('z') ? Number(Q.get('z')) : defaultZ;
car.x = C.LANE_X[1] + 3.1;   // parked on the paved shoulder, not blocking the kerb lane
car.z = Number.isFinite(requestedZ) ? requestedZ : defaultZ;
car.yaw = 0;
world.playerHome = buildPlayerHome(scene, world, LOC.id);
const garages = world.sprayGarages = REAL ? sprayGarages(scene, world) : null;
const shortcut = Q.get('start') === 'drive' || Q.has('at') || Q.has('s') || Q.has('z') || Q.get('cam') === 'drone';
const startHome = !shortcut && Q.get('start') === 'home' ? world.playerHome : null;
let spawnPose = REAL ? world.spawn(Q) : null;
const walker = new Walker(scene);
// Biscomaun Bhawan: the gate marker, terrace and parachute jump; it also owns every long fall on foot.
const tower = world.tower = REAL ? biscomaunTower(scene, world, {
  walker, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches || Q.get('motion') === '0',
  vehicles(x, z, out) { traffic.near(x, z, 9, out); for (const v of parked) out.push(v); for (const v of world.parked) if (Math.abs(v.x - x) < 9 && Math.abs(v.z - z) < 9) out.push(v); return out; },
  people: (x, z, y, r) => crowd.nearby(x, z, y, r),
  get audio() { return sound; },
  sound: (event, at, strength) => sound.play(event, at, strength),
  toast: (text, seconds) => hud.toast(text, seconds),
  hurt(amount) { hurt(amount); return wasted > 0; },
  // people below turn to the one in the air, and somebody standing there points
  gaze(who, ground) {
    for (const p of crowd.nearby(who.x, who.z, ground, 30)) {
      if (p.mode !== 'stand' || p.gesture?.kind || !crowd.canAct(p) || p.zone === 'keeper') continue;
      p.look = Math.atan2(who.x - p.x, who.z - p.z);
      crowd.street.gesture(p, 'point', 2.8);
      break;
    }
    crowd.hearHorn(who.x, ground, who.z, t, 34);
  },
  // whoever stands around greets the landing
  cheer: (who) => { for (let i = 0; i < 4; i++) crowd.reactEmote({ x: who.x, y: who.y, z: who.z, yaw: who.yaw + i * Math.PI / 2 }, 'cheer', t); },
}) : null;
const gestures = [
  ['greet', 'Namaste'], ['wave', 'Wave'], ['cheer', 'Cheer'],
  ['stretch', 'Stretch'], ['fold', 'Fold arms'], ['akimbo', 'Relaxed stance'],
];
let nextGesture = 0;
let mode = 'car';
async function placePlayer(id) {
  let landmark = null;
  let pose = spawnPose;
  if (unified && id === 'patna-junction') {
    await world.prepareStationSpawn().catch(startupFailed);
    const { cityTransform } = await import('./locations/patna-junction/geo.js');
    const { stationParkingPose, landmarkStart } = await import('./locations/patna-junction/forecourt.js');
    const parking = cityTransform.toCity(stationParkingPose.x, stationParkingPose.z);
    world.playerParking = { ...parking, y: world.terrainAt(parking.x, parking.z), yaw: stationParkingPose.yaw };
    const start = landmarkStart(Q.get('at'));
    if (start) landmark = { ...cityTransform.toCity(start.x, start.z), yaw: start.yaw };
  }
  // Preserve explicit driving and camera fixtures. Play starts outside entry range.
  const drivingFixture = shortcut || (Q.has('capture') && !Q.has('start') && id === 'marine-drive');
  const onFoot = !drivingFixture || Boolean(startHome || world.playerParking);
  mode = onFoot ? 'foot' : 'car';
  Object.assign(car, startHome?.parking || world.playerParking || pose);
  car.groundVisuals(world, true);
  car.setDriven(!onFoot);
  car.render(0, traffic.lights ?? traffic.night);
  if (onFoot) {
    // Walk straight down the driver's side, leaving room to open the door.
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
    const side = .65, behind = 5.6;
    Object.assign(walker, startHome?.foot || landmark || {
      x: car.x - behind * s - side * c, z: car.z - behind * c + side * s,
      y: car.y, yaw: car.yaw - Math.atan2(car.dims.W / 2 + .75 - side, behind),
    });
    walker.y = world.walkAt(walker.x, walker.z, walker.y);
    walker.group.position.set(walker.x, walker.y, walker.z);
    walker.group.rotation.y = walker.yaw;
  }
}
await placePlayer(spawnId);
parked.push(car);
const startOnFoot = mode === 'foot';
const sourceOverlay = createSourceOverlay(scene, world);
const fullmap = createFullMap({ real: REAL, police, living, world, scene, hud, getFocus: () => mode === 'car' ? car : walker, getPolice: () => police?.active ?? [],
  onPause: (p) => { syncPause(); clearInput(); touch.show(started && !p && !menu.open); } });
for (const v of traffic.vehicles) if (Math.hypot(v.x - car.x, v.z - car.z) < 30) traffic.hide(v);

// ---------- settings, pause menu, touch ----------
function applySettings(s) {
  motionAmount = reducedMotion ? 0 : THREE.MathUtils.clamp(Number(Q.get('shake') ?? s.shake) || 0, 0, 1);
  lookGain = s.sensitivity; bloomGain = s.bloom;
  if (post) { post.setAO(s.ao && aoMode ? aoMode : false); post.lens = s.grain ? 1 : 0; applyNight(); }
  sound.volume = s.volume;
  // the title screen's first click already unlocks audio, so turning it off there has to reach the mixer too
  if (s.sound !== sound.on && (started || sound.on)) sound.toggle(); else sound.wake();
  theme.level();
}
let fpsNow = 0;   // over the last second or so of play, for a feedback message
let redraw = false;   // the paused picture is drawn once more after a change of its settings
const menu = createMenu({ settings, save: saveSettings, apply: (s) => { applySettings(s); redraw = true; }, quality: qualityName, automaticQuality, laptop,
  actions: {
    // free roam has no garage: a vehicle is taken off the street
    canProgress: () => storyMode && !!career && !story?.active && !interactions.active && !wasted && !police?.detained,
    canReset: () => mode === 'car' && !garages?.busy && !interactions.active && !police?.detained && !wasted,
    map: () => fullmap.toggle(),
    progress: () => career.toggle(),
    status: () => ({ place: zoneName, vehicle: mode === 'car' ? vehicleName(car.variant) || carName(car.type) : 'On foot',
      time: hud.lastClock }),
    // what a feedback message says about the visit
    report: () => {
      const at = mode === 'car' ? car : walker, gl = renderer.getContext(), card = gl.getExtension('WEBGL_debug_renderer_info');
      return { place: started ? zoneName : 'Title', x: Math.round(at.x), z: Math.round(at.z), vehicle: mode === 'car' ? car.variant : 'on foot',
        fps: fpsNow, quality: qualityName, scale: +renderScale.toFixed(2), screen: innerWidth + ' x ' + innerHeight + ' @' + devicePixelRatio,
        graphics: String(card ? gl.getParameter(card.UNMASKED_RENDERER_WEBGL) : '').slice(0, 120), browser: navigator.userAgent.slice(0, 220), build: window.__build ?? 'local' };
    },
    reset: () => resetCar(), restart: () => location.reload(), exit: () => !!career?.keep(),
    // the saved choice applies after the reload; without storage (private mode, blocked cookies) the URL carries it
    reload: (chosePreset) => {
      const next = new URL(location.href);
      if (canSave()) {
        if (chosePreset || settings.quality !== 'auto') next.searchParams.delete('q');
        if (settings.laptop != null) next.searchParams.delete('laptop');
      } else {
        if (chosePreset || settings.quality !== 'auto') next.searchParams.set('q', preferredQuality());
        if (settings.laptop != null) next.searchParams.set('laptop', settings.laptop ? '1' : '0');
      }
      location.href = next.href;
    },
  },
  onToggle: (open) => {
    syncPause();
    clearInput();
    touch.show(started && !open && !fullmap.open);
    if (!started) {
      startEl.inert = open;
      if (!open) document.getElementById(document.getElementById('titleFeedback').dataset.open ? 'titleFeedback' : 'titleSettings')?.focus();
      if (!open) delete document.getElementById('titleFeedback').dataset.open;
    } else if (!open && !touch.state.active) {
      fullscreen.resume();
      // A pause action can open the garage in the same click. Leave its cursor free.
      queueMicrotask(() => { if (!career?.open && !menu.open && !fullmap.open) lockPointer(); });
      // A on the pad closed the menu: it is not a jump as well
      inputCache.jumpHeld = true;
    }
  } });
const touch = createTouch({
  enabled: mobile,
  press: (code) => { if (code === 'Pause') menu.toggle(); else if (started) pressAction(code); },
});
// silent while any screen holds the simulation, including a lost graphics context
const syncPause = () => sound.pause(contextLost || menu.open || fullmap.open || !!fullmap.travel?.busy || !!career?.open);
for (const type of ['webglcontextlost', 'webglcontextrestored']) canvas.addEventListener(type, () => { syncPause(); clearInput(); });
// leaving the game (Esc out of mouse look, another window) pauses it
document.addEventListener('pointerlockchange', () => {
  if (!career?.open && !story?.locksInput && !document.pointerLockElement && started && !fullmap.open && !envPanel.open && !Q.has('capture')) menu.toggle(true);
});

// ---------- input ----------
const keys = new Set();
const once = new Set();
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyF', 'KeyC', 'KeyV', 'KeyH', 'KeyX', 'KeyZ', 'KeyM']);
function pressAction(code) {
  // Browsers may require a fresh keyboard or touch gesture after suspension.
  if (code === 'KeyH' && !police.detained && started && mode === 'car' && !fullmap.open && settings.sound) {
    if (!sound.on) sound.toggle();
    else if (sound.ctx?.state !== 'running') sound.wake();
  }
  once.add(code);
}
addEventListener('keydown', (e) => {
  // a story cutscene takes the keyboard (Esc skips the scene); during its playable parts it only listens
  if (story?.active && !menu.open && !career?.open && story.key(e)) return;
  if (career?.open) {
    if (!e.repeat && e.code==='Escape') { e.preventDefault(); career.toggle(); }
    return;
  }
  if (menu.open) { if (e.code === 'Escape') { e.preventDefault(); menu.back(); } return; }
  if (e.code === 'Escape' && envPanel.open && !fullmap.open) { envPanel.toggle(false); return; }
  if (e.code === 'Escape' && started && !fullmap.open && !interactions.active && !Q.has('capture')) { menu.toggle(true); return; }
  if (!started && (e.code === 'Tab' || e.target.closest?.('#start select, #start button'))) return;
  // a browser or system shortcut, not a game key: macOS sends no keyup for a letter released under Cmd
  if (e.metaKey) return;
  if (e.code === 'Tab') { e.preventDefault(); document.getElementById('help').classList.toggle('hidden'); return; }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.code === 'F3') e.preventDefault();
  // Ctrl crouches and Alt jogs: keep them from saving the page, bookmarking it or opening the browser's menu
  if (started && (e.ctrlKey || e.altKey) && (/^(Control|Alt)/.test(e.code) || GAME_KEYS.has(e.code))) e.preventDefault();
  if (e.code === 'KeyN' && started && !e.repeat && !fullmap.open) {
    settings.sound = sound.toggle(); saveSettings(); hud.toast(settings.sound ? 'Sound on' : 'Sound off');
    return;
  }
  if (!e.repeat && !keys.has(e.code)) pressAction(e.code);
  keys.add(e.code);
});
// Ctrl+W (walk while crouching) closes the tab on Windows and Linux and cannot be prevented, only questioned
addEventListener('beforeunload', (e) => {
  if (!started || mode !== 'foot' || !k('ControlLeft', 'ControlRight')) return;
  clearInput();
  e.preventDefault();
});
addEventListener('keyup', (e) => { if (e.key === 'Meta') keys.clear(); else keys.delete(e.code); });
const clearInput = () => { keys.clear(); once.clear(); dragging = false; touch.reset(); };
addEventListener('blur',clearInput);
document.addEventListener('visibilitychange',() => { if (document.hidden) clearInput(); });
const k = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
// a pad keeps its slot when another is unplugged, so the only one connected may not be in slot 0
const gamepad = () => { for (const pad of navigator.getGamepads?.() ?? []) if (pad?.connected) return pad; return null; };

const camS = { mode: 0, yaw: startOnFoot ? walker.yaw : 0, uYaw: 0, uPitch: 0.0, idle: 9, zoom: 1, cine: null, pos: new THREE.Vector3(), init: false };
const reducedMotion = Q.get('motion') === '0' || matchMedia('(prefers-reduced-motion: reduce)').matches;
let motionAmount = reducedMotion ? 0 : THREE.MathUtils.clamp(Number(Q.get('shake') ?? settings.shake) || 0,0,1);
const MODES = ['Chase cam', 'Far chase', 'Hood cam', 'Drone (aerial)', 'Cinematic', 'First person'];
const exteriorOnlyCar = () => mode === 'car' && A.veh[car.variant].exteriorOnly === true;
let dragging = false, dragId = -1, lx = 0, ly = 0;
const lockPointer = () => { try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* the browser asks for a fresh click */ } };
canvas.addEventListener('pointerdown', (e) => {
  const p = viewportPoint(e);
  dragging = true; dragId = e.pointerId; lx = p.x; ly = p.y;
  if (e.pointerType === 'mouse' && started && !story?.locksInput && !document.pointerLockElement && !Q.has('capture')) lockPointer();
});
addEventListener('pointerup', (e) => { if (e.pointerId === dragId) dragging = false; });
addEventListener('pointercancel', (e) => { if (e.pointerId === dragId) dragging = false; });
canvas.addEventListener('mousedown', (e) => { if (e.button === 0 && document.pointerLockElement === canvas) once.add('Mouse0'); });
addEventListener('pointermove', (e) => {
  let dx = 0, dy = 0;
  if (document.pointerLockElement === canvas) { dx = e.movementX; dy = e.movementY; }
  else if (dragging && e.pointerId === dragId) {
    const p = viewportPoint(e);
    dx = p.x - lx; dy = p.y - ly; lx = p.x; ly = p.y;
  }
  else return;
  camS.uYaw -= dx * 0.0042 * lookGain; camS.uPitch = Math.max(-0.35, Math.min(0.9, camS.uPitch + dy * 0.003 * lookGain)); camS.idle = 0;
});
addEventListener('wheel', (e) => { camS.zoom = Math.max(0.6, Math.min(2.2, camS.zoom * (e.deltaY > 0 ? 1.08 : 0.93))); }, { passive: true });

// ---------- enter / exit ----------
// The vehicle F acts on: anything within 1.55 m of its body (your own cars, traffic, parked cars).
// Ranked by the gap to the body, then by how squarely the player faces it, with a small pull toward
// the driver's door, so a bike filtering past a car or two cars side by side resolve the same way
// every frame instead of flipping between near-equal candidates.
function enterScore(v) {
  const o = vehicleBox(v), dx = walker.x - v.x, dz = walker.z - v.z;
  const lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c;
  const gap = Math.hypot(Math.max(0, Math.abs(lx) - o.hw), Math.max(0, Math.abs(lz) - o.hl));
  if (gap >= 1.55) return Infinity;
  // facing: 0 looking straight at the nearest point of the body, 1 with it behind you
  const px = v.x + (THREE.MathUtils.clamp(lx, -o.hw, o.hw) * o.c + THREE.MathUtils.clamp(lz, -o.hl, o.hl) * o.s);
  const pz = v.z + (-THREE.MathUtils.clamp(lx, -o.hw, o.hw) * o.s + THREE.MathUtils.clamp(lz, -o.hl, o.hl) * o.c);
  const ax = px - walker.x, az = pz - walker.z, len = Math.hypot(ax, az);
  const facing = len < .05 ? 0 : (1 - (Math.sin(walker.yaw) * ax + Math.cos(walker.yaw) * az) / len) * .5;
  // the driver's door (right-hand side, seat row) is where you go in; bikes are mounted from either side
  const seatZ = v.driver?.position.z ?? v.seats?.[0]?.z ?? 0;
  const door = v.type === 'bike' ? 0 : Math.min(1, Math.abs(lz - seatZ) / Math.max(1, o.hl)) * .5 + (lx < 0 ? 0 : .5);
  return gap + facing * .45 + door * .12;
}
function nearestEnterable() {
  let best = null, bs = Infinity;
  const check = (kind, v) => {
    if (!supportsInteraction(v) || !sameLevel(walker.y, 1.6, v) || v.interaction || v.gone || (kind === 'ai' && v.speed > AI_TAKE_SPEED)) return;
    // One that burns is only named when nothing else stands within reach.
    const score = enterScore(v) + (ablaze(v, t) ? 10 : 0);
    if (score < bs) { bs = score; best = { kind, v }; }
  };
  for (const v of parked) check('own', v);
  for (const v of traffic.near(walker.x, walker.z, 9)) check('ai', v);
  for (const v of world.parked) if (v.parked && A.veh[v.variant] && TYPES[v.type]) check('parked', v);
  for (const v of world.parkedBikes || []) if (!v.gone && Math.abs(v.x - walker.x) < 3 && Math.abs(v.z - walker.z) < 3) {
    // On the promenade no vehicle can ride: those are locked. The ones left along a street never are.
    v.locked ??= !v.kerb && !!world.bounds?.(v.x, v.z, .4, false, v.x, v.y);
    check('parked', v);
  }
  return best;
}
// A vehicle that is taken over is drawn on its own, tyres and all, and not as one of the many in traffic: other programs. The
// card needs up to 0.7 s for those, and the picture stood still for it. They are asked for as the player comes near the first
// of a kind. The copies stay, so the programs do too.
const rehearsed = new Set();
let rehearseIn = 0;
function rehearse() {
  if (!warming || --rehearseIn > 0) return;
  rehearseIn = 20;
  let next = null, near = 7;
  const look = (v) => {
    const d = Math.hypot(v.x - walker.x, v.z - walker.z);
    if (d < near && !rehearsed.has(v.variant) && !v.gone && !v.locked && supportsInteraction(v) && A.veh[v.variant] && TYPES[v.type] && sameLevel(walker.y, 1.6, v)) { near = d; next = v; }
  };
  for (const v of traffic.near(walker.x, walker.z, 9)) if (v.speed <= AI_TAKE_SPEED) look(v);
  for (const v of world.parked) if (v.parked) look(v);
  for (const v of world.parkedBikes || []) look(v);
  if (!next) return;
  rehearsed.add(next.variant);
  const double = new PlayerVehicle(scene, next.type, next.variant, { plateId: vehiclePlate(next), paint: next.pcol, detailed: !quality.low });
  const copies = new Map(), meshes = [];
  double.group.traverse((o) => {
    if (!o.isMesh) return;
    const own = (material) => { if (!copies.has(material)) copies.set(material, copyOf(material)); return copies.get(material); };
    meshes.push(Object.create(o, { material: { value: Array.isArray(o.material) ? o.material.map(own) : own(o.material) } }));
  });
  compileForScene({ traverse: (see) => meshes.forEach(see), traverseVisible() {} }).then(() => {
    // what another material keeps alive as well needs no copy
    for (const copy of copies.values()) if (renderer.properties.get(copy).currentProgram?.usedTimes > 1) copy.dispose();
  });
  double.dispose();
}
// What the F prompt calls the vehicle: the model for cars, the kind for two- and three-wheelers.
const MODEL_NAMES = { Motorbike_02: 'scooter', Motorbike_03: 'motorbike', Auto: 'auto', Erick: 'e-rickshaw' };
const takeLabel = (n) => {
  const name = MODEL_NAMES[n.v.variant] || vehicleName(n.v.variant) || (n.v.type === 'bike' ? 'bike' : n.v.type === 'auto' ? 'auto' : n.v.variant);
  if (ablaze(n.v, t)) return name[0].toUpperCase() + name.slice(1) + ' on fire · Stay clear';
  if (overturned(n.v)) return 'Overturned ' + name;
  if (n.v.locked) return name[0].toUpperCase() + name.slice(1) + ' is locked';
  const hint = interactions.approachHint(n);
  if (hint) return hint;
  if (n.kind === 'own') return n.v.type === 'bike' ? 'F  Get on the ' + name : 'F  Get in the ' + name;
  return 'F  Take the ' + name;
};
// An empty parked car becomes a vehicle you can drive: the static copy (traffic batch on the compact
// map, a scenery row slot on the real map) and its collision box go, a PlayerVehicle takes its place.
function fitPoliceBar(pv) {
  const bar = world.policeBar; if (!bar) return;
  const mesh = new THREE.Mesh(bar.geometry, bar.material);   // shared with the jeeps still in their yards
  mesh.name = 'Police light bar'; mesh.castShadow = mesh.receiveShadow = true;
  pv.body.add(mesh); pv.policeBar = true;
}
function adoptParked(v) {
  v.gone = true;
  if (v.key) world.state?.set(v.key, { gone: true }, v);   // sim14: stays taken across chunk unload / reload
  for (const list of [world.parked, traffic.parking]) { const i = list.indexOf(v); if (i >= 0) list.splice(i, 1); }
  if (v.obb) {
    const k = world.obbs.indexOf(v.obb); if (k >= 0) world.obbs.splice(k, 1);
    for (const cell of world.grid.values()) { const i = cell.indexOf(v.obb); if (i >= 0) cell.splice(i, 1); }
  }
  if (v.loc) { v.loc.set(0, -1e6, 0); world.refreshScenery?.(); }
  const pv = new PlayerVehicle(scene, v.type, v.variant, { plateId: vehiclePlate(v), paint: v.pcol, detailed: !quality.low });
  Object.assign(pv, { x: v.x, z: v.z, y: v.y, yaw: v.yaw });
  pv.panelHits = v.panelHits; pv.crush = v.crush; pv.wear = v.wear; pv.condition = v.condition;
  if (v.dress) fitPoliceBar(pv);
  pv.taken = true;   // somebody else's car: stealing it is reported like a carjacking
  parked.push(pv);
  pv.render(0, traffic.night);
  trimParked(pv);
  return pv;
}
function trimParked(keep) {
  while (parked.length > 6) {
    const old = parked.find(v => v !== car && v !== keep && !v.interaction);
    if (!old) break;
    rememberVehicle(old);
    old.npc?.avatar.dispose(); old.dispose();
    parked.splice(parked.indexOf(old), 1);
  }
}

// sim14: a car the player drove and left somewhere is not thrown away when the pool of player vehicles is
// trimmed: its pose goes into the world's StateStore (filed under its chunk) and it is parked there again
// when the player comes back within VEH_RESTORE m, out of view, so it is where it was left.
const VEH_RESTORE = 140;
let vehSeq = 0, vehScan = 0;
function rememberVehicle(v) {
  if (!world.state || v.npc || !v.variant || v.wrecked) return;
  world.state.set('veh:' + (vehSeq++), { type: v.type, variant: v.variant, plateId: v.plateId, x: v.x, y: v.y, z: v.z, yaw: v.yaw, paint: v.paintColor?.getHex?.() ?? null, taken: !!v.taken, policeBar: !!v.policeBar, panelHits: v.panelHits, crush: v.crush, wear: v.wear, condition: v.condition }, v);
}
function restoreVehicles(focus) {
  if (!world.state || (vehScan -= 1) > 0) return;
  vehScan = 30;   // twice a second
  const cx = Math.floor(focus.x / CHUNK_SIZE), cz = Math.floor(focus.z / CHUNK_SIZE);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [key, s] of world.state.inChunk(cx + a, cz + b, 'veh:')) {
    if (parked.length >= 6 || Math.hypot(s.x - focus.x, s.z - focus.z) > VEH_RESTORE || !A.veh[s.variant] || !TYPES[s.type]) continue;
    const dx = s.x - camera.position.x, dz = s.z - camera.position.z, d = Math.hypot(dx, dz), f = camera.getWorldDirection(vehDir);
    if (d > 25 && (dx * f.x + dz * f.z) > d * 0.3) continue;   // in front of the camera: wait until it is not looked at
    world.state.delete(key);
    const pv = new PlayerVehicle(scene, s.type, s.variant, { plateId: s.plateId, paint: s.paint == null ? undefined : new THREE.Color(s.paint), detailed: !quality.low });
    Object.assign(pv, { x: s.x, y: s.y, z: s.z, yaw: s.yaw, taken: s.taken, panelHits: s.panelHits, crush: s.crush, wear: s.wear, condition: s.condition });
    if (s.policeBar) fitPoliceBar(pv);
    parked.push(pv); pv.render(0, traffic.night);
  }
}
const vehDir = new THREE.Vector3();
// The vehicle of the save. One in the air, on its side, on fire or burnt out is not worth coming back to.
function savedRide() {
  const engine = engineState(car, t);
  if (!car.variant || car.npc || car.fallen || (car.rigid?.airTime ?? 0) > .1 || Math.abs(car.roll) > .35 || Math.abs(car.pitch) > .4 ||
    engine === 'fire' || engine === 'disabled') return null;
  return { type: car.type, variant: car.variant, plateId: car.plateId, x: car.x, y: car.y, z: car.z, yaw: car.yaw,
    paint: car.paintColor?.getHex?.() ?? null, taken: !!car.taken, policeBar: !!car.policeBar, health: car.condition?.health ?? 100 };
}
// Back on the road in the place of the starting car. False when this build has no such vehicle.
function bringRide(s) {
  if (!A.veh[s.variant] || !TYPES[s.type]) return false;
  const old = car;
  if (s.variant !== old.variant || s.plateId !== old.plateId || s.paint !== (old.paintColor?.getHex?.() ?? null)) {
    car = new PlayerVehicle(scene, s.type, s.variant, { plateId: s.plateId, paint: s.paint == null ? undefined : new THREE.Color(s.paint), detailed: !quality.low });
    parked[parked.indexOf(old)] = car;
    old.dispose();
    if (s.policeBar) fitPoliceBar(car);
  }
  Object.assign(car, { x: s.x, y: world.heightAt(s.x, s.z, s.y), z: s.z, yaw: s.yaw, vx: 0, vz: 0, speed: 0, vf: 0, taken: s.taken });
  if (s.health < 100) car.condition = { health: s.health, burnUntil: 0 };
  for (const v of traffic.vehicles) if (Math.hypot(v.x - s.x, v.z - s.z) < 12) traffic.hide(v);
  remember(car); car.groundVisuals(world, true); car.render(0, traffic.lights ?? traffic.night);
  return true;
}

function promoteTraffic(v) {
  const pv = new PlayerVehicle(scene,v.type,v.variant,{plateId:vehiclePlate(v),paint:v.pcol,detailed:!quality.low});
  Object.assign(pv,{x:v.x,z:v.z,y:v.y,yaw:v.yaw});
  if (v.down) {   // still on its side, where it lies: it is picked up first
    const { across } = lyingAt(v.variant, v.roll);
    pv.x += Math.cos(v.yaw) * across; pv.z -= Math.sin(v.yaw) * across;
    pv.lean = v.roll; pv.tipped = v.roll / 1.06; pv.fallen = true;
  }
  pv.panelHits = v.panelHits; pv.crush = v.crush; pv.wear = v.wear; pv.condition = v.condition;
  if (traffic.details.has(v)) handDents(traffic.details.get(v), pv);
  parked.push(pv);
  pv.render(0,traffic.night);
  // Its driver is standing outside, looking at the damage: there is nobody to pull out.
  if (v.vacant) {
    v.jacked = true;
    pv.passengers = [];
    pv.taken = true;
    traffic.hide(v);
    v.jacked = false;
    v.plateId = issuePlate();
    trimParked(pv);
    return pv;
  }
  // the person who gets off is the one who was riding / driving: the bike's own rider (its modelled
  // rider, see bikeRider) or the car's seated driver, never a default stand-in
  const rider = v.type === 'bike' ? v.rider || bikeRider(v.variant) : null;
  const driver = v.seats?.[0] || { ...pv.driver.position, scale:pv.driver.scale.x, who:rider?.who ?? 1 };
  const avatar = riderAvatar(rider || driver);
  avatar.shadow(true);
  scene.add(avatar.root);
  if (v.pillion) traffic.crew.alight(v, pv, walker, (x, z) => interactions.pointClear(pv, x, z, .28, .25));
  pv.npc = { avatar, who:driver.who, helmet:rider?.helmet, palette:(rider || driver).palette, scale:driver.scale, position:new THREE.Vector3(driver.x,driver.y,driver.z) };
  poseOccupant(pv, 1/60);
  for (const mesh of pv.riderMeshes || []) mesh.visible = false;
  pv.passengers = (v.seats || []).slice(1).map(st => {
    const g = new THREE.Group();
    g.position.set(st.x,st.y,st.z); g.rotation.y = st.yaw || 0; g.scale.setScalar(st.scale); g.userData.who = st.who; g.userData.palette = st.palette;
    // The same person in the same clothes, as a full rig: from the seat to the exit animation and then to the
    // crowd. Ordinary traffic stays instanced.
    const avatar = riderAvatar(st);
    avatar.seatPose('car', 1, new THREE.Vector3());
    g.add(avatar.root);
    g.occupant = avatar;
    pv.body.add(g); return g;
  });
  traffic.hide(v);
  v.plateId = issuePlate(); // the replacement driver must not reuse the taken registration
  trimParked(pv);
  return pv;
}

const seatedHip = new THREE.Vector3();
function poseOccupant(v, dt) {
  const person = v.npc, a = person.avatar, model = a.root;
  v.body.localToWorld(seatedHip.copy(person.position));
  model.position.copy(seatedHip); model.rotation.set(0,v.yaw,0,'YXZ'); model.scale.setScalar(person.scale);
  a.move(0,dt);
  const job = v.interaction;
  const opening = job?.phase === 'open' ? .17 * THREE.MathUtils.smoothstep(job.elapsed,0,.22)
    : job?.phase === 'vacate' ? .17 * (1-THREE.MathUtils.smoothstep(job.elapsed,0,.48)) : 0;
  a.seatPose(v.type === 'bike' ? 'bike' : 'car',1,seatedHip,(v.fit?.pitch || 0)-opening,opening,-opening * 2);
  a.seatedGaze(a.gt,-opening*2);
  for (const seat of v.passengers || []) {
    const passenger = seat.occupant;
    if (!passenger) continue;
    const look = .13*Math.sin(a.gt*.85+passenger.seed) - opening;
    passenger.seatedGaze(a.gt,look);
    passenger.seatPose('car',1,null,.009*Math.sin(a.gt*1.65+passenger.seed),0,look);
  }
  interactions.drivingHands(v,a, 1 - opening * 3);
}

function completeInteraction(v, exiting) {
  if (exiting) {
    v.setDriven(false);
    mode = 'foot';
  } else {
    if (v.taken) { police?.report('vehicle',2); v.taken = false; }
    car = v; car.setDriven(true);
    mode = 'car';
  }
}

const interactions = new VehicleInteractions({
  world, walker, traffic, crowd, message: (message) => hud.toast(message),
  obstacles: (() => {
    const obsOut = [], obsNear = [];
    return (v, x, z) => {
      obsOut.length = 0;
      const pushIf = (q) => { if (q !== v && sameLevel(v.y, 1.6, q)) obsOut.push(q); };
      for (let i = 0; i < parked.length; i++) pushIf(parked[i]);
      const wp = world.parked;
      for (let i = 0; i < wp.length; i++) pushIf(wp[i]);
      const pa = police?.cars;
      if (pa) for (let i = 0; i < pa.length; i++) pushIf(pa[i]);
      const tn = traffic.near(x, z, 8, obsNear);
      for (let i = 0; i < tn.length; i++) pushIf(tn[i]);
      return obsOut;
    };
  })(),
  promote: promoteTraffic,
  adopt: adoptParked,
  seated: (v, dt) => poseOccupant(v, dt),
  complete: completeInteraction,
  release(v,pos,side,rider = null,thrown = false) {
    const npc = rider || v.npc;
    const heading = v.yaw - side * Math.PI * .5;
    crowd.leaveVehicle(npc, pos, heading, v.y, thrown || (v.type === 'bike' ? 'stumble' : false), { x:v.x, z:v.z, yaw:v.yaw });
    if (npc.palette) crowd.people[crowd.people.length - 1].palette = npc.palette;
    if (rider) return;
    v.npc = null; v.taken = true;
  },
  // a front passenger put out with the driver: the seated figure's own person as a full rig
  unseat(v, group) {
    const { who, palette } = group.userData;
    const avatar = group.occupant || riderAvatar({ who, palette });
    if (group.occupant) {
      scene.attach(avatar.root);
      group.occupant = null;
    } else {
      avatar.shadow(true);
      scene.add(avatar.root);
    }
    return { avatar, who, palette, scale: group.scale.x };
  },
  reseat(rider) { rider.avatar.root.removeFromParent(); rider.avatar.dispose(); },
  sound: (event,x,y,z) => sound.contact(event,{x,y,z}),
});
const inspector = createInspector(scene,renderer,walker,crowd,interactions,()=>car);
if (Q.has('inspect')) inspector.toggle(true);
function footSurface(pos) {
  if (REAL) {
    if (world.promenadeY?.(pos.x, pos.z) != null || world.river?.ghatAt?.(pos.x, pos.z) != null) return 'pavers';
    if (!world.offRoad?.(pos.x, pos.z)) return 'step';
    const land = world.landClassAt?.(pos.x, pos.z);
    return land === 3 || land === 4 ? 'grass' : 'sand';
  }
  if (Math.abs(pos.x) > C.SLOPE_R + 1) return 'sand';
  return Math.abs(pos.x) > 12.7 ? 'pavers' : 'step';
}
walker.onStep = (pos, _side, event) => {
  if (!sound.on) return;
  if (event) { sound.contact(event, pos); return; }
  const strength = .19 + .18 * Math.min(1, walker.speed / 5);
  sound.play(footSurface(pos), pos, strength);
};
crowd.pool.onStep = pos => {
  if (sound.on && mode === 'foot' && sound.ears?.distanceToSquared(pos) < 25) sound.play(footSurface(pos), pos, .08);
};
police.arrest = new Arrest(scene, interactions);
police.mend = (unit) => { if (unit.ownPaint) { unit.pcol.copy(unit.ownPaint); unit.ownPaint = null; } unchar(unit.model); repair(unit.model); };

// Whether anybody stands where a vehicle of this size would be put down. `leaving` is the car it replaces.
const occupiedFor = (vehicle, leaving = vehicle) => (p) => {
  const box = vehicleBox({ ...p, dims: vehicle.dims });
  box.hw += 0.25;
  box.hl += 0.5;
  const overlaps = (v) =>
    v !== vehicle && v !== leaving && v.dims && sameLevel(p.y, vehicle.dims.H, v) && boxesOverlap(box, vehicleBox(v));
  return (
    traffic.near(p.x, p.z, 20).some(overlaps) ||
    parked.some(overlaps) ||
    world.parked.some(overlaps) ||
    police?.cars.some(overlaps) ||
    crowd.people.some((person) => Math.abs(person.y - p.y) < 1.5 && circleOBB(person.x, person.z, 0.45, box))
  );
};
// A swap keeps the old car's place when the new one fits in it, and otherwise takes the nearest clear lane.
function placeSwap(next, old, here) {
  const { L, W: wide, H } = next.dims;
  if (here && L <= old.dims.L && wide <= old.dims.W && H <= old.dims.H) return true;
  if (!REAL) return true;
  const occupied = occupiedFor(next, old), radius = wide / 2 + 0.1, reach = Math.max(0, L / 2 - radius);
  const clear = here && !occupied(next) && [-1, -0.5, 0, 0.5, 1].every((k) => {
    const x = next.x + k * reach * Math.sin(next.yaw), z = next.z + k * reach * Math.cos(next.yaw);
    return !world.bounds(x, z, radius, false, x, next.y) &&
      !world.near(z).some((o) => circleOBB(x, z, radius, o, {}, next.y, H));
  });
  if (clear) return true;
  if (world.resetPose(next, occupied) === false) return false;
  Object.assign(next, { vx: 0, vz: 0, speed: 0, vf: 0 });
  return true;
}
function resetCar() {
  if (mode !== 'car' || garages?.busy || interactions.active || police?.detained || wasted) return;
  if (REAL) {
    if (world.resetPose(car, occupiedFor(car)) === false) return hud.toast('No clear lane nearby');
  } else {
    const side = car.x >= 0 ? 1 : -1;
    car.x = side * C.LANE_X[1];
    car.z = Math.max(-C.ROAD_END + 40, Math.min(C.ROAD_END - 40, car.z));
    car.yaw = side > 0 ? 0 : Math.PI;
  }
  Object.assign(car, {
    vx: 0,
    vz: 0,
    spin: 0,
    speed: 0,
    vf: 0,
    steer: 0,
    steerAngle: 0,
    pedal: 0,
    reverseTime: 0,
    reversing: false,
    slope: 0,
    pitch: 0,
    roll: 0,
    pitchV: 0,
    rollV: 0,
    aqua: 0,
  });
  // Righting a wreck is distinct from a full workshop repair.
  if (!car.condition) repair(car);
  else assistEngine();
  car.rigid = null;
  car.yawRate = 0;
  car.y = world.heightAt(car.x,car.z,car.y);
  car.groundVisuals(world,true);
  camS.init = false;
  hud.toast(car.condition ? 'Vehicle recovered · M → Auto repair' : 'Back on the road');
}

// ---------- loop ----------
const inputCache = { up: 0, down: 0, steer: 0, hand: false, mx: 0, mz: 0, run: false, jump: false };

const { updateCamera, updateSunShadow, hideArms } = createCameraRig({
  world, parked, traffic, camS, camera, interactions, walker, exteriorOnlyCar,
  inputCache, police, reducedMotion, Q, REAL, quality, scene, sky, sunDir,
  shadowHalf, shadowTexel, sun,
  state: {
    get mode() { return mode; },
    get car() { return car; },
    get career() { return career; },
    get t() { return t; },
    get motionAmount() { return motionAmount; },
  },
});
const sceneCars = [], solidCars = [], obstacles = [], walkerObstacles = [], threats = [], threatPool = [], threatNear = [], _walkerCars = [], _walkerNear = [], _hudParked = [];
let shadowCamX = 1e9, shadowCamZ = 1e9, shadowCamYaw = 0;
function walkerNearCars() {
  _walkerCars.length = 0;
  for (let i = 0; i < solidCars.length; i++) _walkerCars.push(solidCars[i]);
  const tn = traffic.near(walker.x, walker.z, 8, _walkerNear);
  for (let i = 0; i < tn.length; i++) _walkerCars.push(tn[i]);
  return _walkerCars;
}
let crashAt = -1, crashPeak = 0;
const fragments = impactEffects(scene, quality);
let started = false, t = 0, last = performance.now(), hornCd = 0, mapClock = 0;
let protectedUntil = 0;
let hp = 100, wasted = 0, flash = 0, punchCd = 0, punchAt = 0, punchSide = 1;
const plume = engineFire(scene, { low: quality.low, lights: { sun, hemi }, floorAt: (x, z, y) => (world.driveSurfaceAt ? world.driveSurfaceAt(x, z, y) : world.heightAt(x, z, y)) });
let lastHurt = -Infinity,
  serviceTarget = null,
  serviceTime = 0;
const hpWrap = document.createElement('div');
hpWrap.id = 'hpBar';
hpWrap.innerHTML = '<button type="button" hidden></button>';
document.getElementById('wanted').before(hpWrap);
const serviceButton = hpWrap.firstChild, vitals = new Vitals(hpWrap);
serviceButton.onclick = (e) => {
  e.stopPropagation();
  once.add('KeyK');
};
function hurt(amount) {
  if (wasted || t < protectedUntil || police.detained || !(amount > 0)) return;
  serviceTarget = null;
  hp = Math.max(0, hp - amount);
  lastHurt = t;
  flash = Math.max(flash, Math.min(0.42, 0.12 + amount * 0.009));
  if (hp > 0) return;
  wasted = RECOVERY_SECONDS;
  punchAt = 0;
  hud.toast('Unconscious', 3);
  for (const person of crowd.people)
    if (person.mode === 'fight') {
      person.mode = 'stand';
      person.timer = 4;
      person.angry = 0;
    }
}
// Caught by the police: let go again at the gate of the nearest station.
let custodyDue = false;
function toStation() {
  custodyDue = false;
  const near = (s) => Math.hypot(s.x - walker.x, s.z - walker.z);
  if (!wasted && !fullmap.travel.busy)
    fullmap.travel.custody(world.policeStations.reduce((a, b) => (near(b) < near(a) ? b : a)));
}
function repairCurrent() {
  unchar(car);
  repair(car);
  car.condition = null;
  car.impact = 0;
}
function assistEngine() {
  if (engineState(car, t) === 'disabled' && !car.condition.blown) car.condition = { health: 15, burnUntil: 0 };
}
// Reuse a crash already published by the traffic solver. A single-vehicle
// collision can request care too, but only from a reachable mapped road.
function requestMedic(v, hit) {
  if (!living) return;
  const events = living.events;
  let scene = events.closest(v, 12, 'crash');
  if (!scene) {
    const route = police.closestRoute(v);
    if (!route) return;
    const pose = route.path.sample(route.s, {});
    if (Math.hypot(pose.x - v.x, pose.z - v.z) > 12 || !police.canReach(pose, v)) return;
    scene = events.publish('crash', {
      x: v.x, y: v.y, z: v.z, lane: traffic.paths.indexOf(route.path), s: route.s,
    }, living.t, hit.closing, 'driver injury');
  }
  if (!scene || scene.phase === 'clearing') return;
  scene.medical = scene.reported = scene.playerInjured = true;
}
if (living) living.dispatch.treatPlayer = medic => {
  const patient = mode === 'car' ? car : walker;
  if (hp >= 100 || wasted || police.detained || Math.abs(patient.speed) > .6 ||
      Math.abs(patient.y - medic.y) > 1.8 || Math.hypot(patient.x - medic.x, patient.z - medic.z) > 4 ||
      (mode === 'car' && engineState(car, t) === 'fire')) return;
  hp = 100;
  hud.toast('Paramedic · First aid complete');
};
function damageParticipant(v, hit) {
  if (!v?.dims) return;
  const npc = v.active && traffic.vehicles[v.id] === v;
  const patrol = !npc && v.active && v.model && !v.medical && isPatrol(v);
  if (!npc && !patrol && !parked.includes(v)) return;
  const before = engineState(v, t);
  const injury = recordImpact(v, hit);
  const state = engineState(v, t);
  if ((npc || patrol) && state !== 'ok' && state !== 'disabled') traffic.smoking.add(v);
  if (v !== car || mode !== 'car') return;
  const beforeHP = hp;
  hurt(injury);
  if (beforeHP - hp >= 20 || (hp < 35 && hp < beforeHP)) requestMedic(v, hit);
  if (state !== before && !wasted)
    hud.toast(state === 'fire' ? 'Engine fire · Stop and exit with F' : 'Engine damaged · M → Auto repair', 3);
}
traffic.physics.on('impact', (hit) => {
  if (!started || captureFocus) return;
  damageParticipant(hit.a, hit);
  if (hit.b !== hit.a) damageParticipant(hit.b, hit);
});
function workshop(dt, request) {
  const bay = world.playerHome?.parking;
  const state = engineState(car, t);
  const patient = mode === 'foot' ? walker : car;
  const need = mode === 'car' && (car.condition || car.panelHits?.length || career?.needsRepair);
  const inside = (mode === 'car' || mode === 'foot') && inRepairBay(patient, bay);
  const allowed =
    inside &&
    !wasted &&
    !police.detained &&
    !interactions.active &&
    (patient !== car || (state !== 'fire' && (car.rigid?.up ?? 1) > 0.75)) &&
    patient.speed < 0.6 &&
    !inputCache.up && !inputCache.down &&
    (patient === car || (!inputCache.mx && !inputCache.mz)) &&
    !once.has('KeyF');
  if (!allowed || serviceTarget !== patient || (!need && hp >= 100)) serviceTarget = null;
  let message = '';
  if (allowed && (need || hp < 100)) {
    const price = need ? career?.workshopFee : 0;
    message = need ? 'K · Repair' + (price ? ' ₹' + price : '') : 'K · First aid';
    if (request && !serviceTarget) {
      serviceTarget = patient;
      serviceTime = 3;
    }
    if (serviceTarget) {
      serviceTime -= dt;
      message = 'Servicing · ' + Math.ceil(serviceTime) + 's';
      if (serviceTime <= 0) {
        serviceTarget = null;
        if (need && career && !career.workshop()) hud.toast('Repair needs ₹500 · Pause → Progress & Garage');
        else {
          if (need) repairCurrent();
          hp = 100;
          hud.toast(need ? 'Service complete · Ready to drive' : 'First aid complete');
        }
        message = '';
      }
    }
  } else if (state === 'disabled' && mode === 'car' && !inside && car.speed < .6 && !wasted && !police.detained && !interactions.active) {
    message = car.condition.blown ? '' : 'K · Emergency restart';
    if (request && message) {
      assistEngine();
      hud.toast('Limited power · M → Auto repair');
    }
  }
  const progress = serviceTarget ? Math.floor(100 * (1 - serviceTime / 3)) : 0;
  if (serviceButton.dataset.progress !== String(progress)) {
    serviceButton.dataset.progress = progress;
    serviceButton.style.setProperty('--progress', progress + '%');
  }
  if (serviceButton.hidden !== !message) serviceButton.hidden = !message;
  if (serviceButton._message !== message) {
    serviceButton._message = message;
    hud.keyed(serviceButton, touch.state.active ? message.replace(/^K · /, '') : message);
  }
}
// Drive-in garage: everything the car has been through is undone behind the shutter.
const garageJob = {
  ready: false,
  sound: (event, at) => sound.play(event, at, event === 'spray' ? 1.5 : 1.2),
  hint(place, text) {
    if (garageJob.hinted === place && t - garageJob.hintedAt < 25) return;
    garageJob.hinted = place; garageJob.hintedAt = t;
    hud.toast(place.name + ' garage · ' + text, 3);
  },
  renew(colour, pose) {
    repairCurrent();
    carProbe?.detach();
    if (colour) car.respray(colour);   // null: the car keeps the paint it came in with
    Object.assign(car, pose, { vx: 0, vz: 0, spin: 0, speed: 0, vf: 0, steer: 0, steerAngle: 0, rigid: null });
    car.groundVisuals(world, true);
    car.render(0, traffic.lights ?? traffic.night);
    hp = 100;
    // Nobody saw the car leave: a patrol already at the door is not fooled.
    if (police && !police.detained && !police.active.some((u) => Math.hypot(u.x - car.x, u.z - car.z) < 45)) police.clear();
  },
  done() { hud.toast('Good as new', 3); },
  left() { camS.yaw = mode === 'car' ? car.yaw : walker.yaw; camS.uYaw = camS.uPitch = 0; camS.init = false; },
};
function serveGarage(dt) {
  if (!garages) return;
  garageJob.ready = started && !wasted && !police?.detained && !interactions.active && !story?.active &&
    engineState(car, t) !== 'fire' && (car.rigid?.up ?? 1) > .8;
  garages.update(dt, mode === 'car' && !captureFocus ? car : null, garageJob);
  const seated = garages.busy || garages.inBay;
  touch.setDriveIn(seated);
  if (seated) once.delete('KeyF');
  if (!garages.busy) return;
  inputCache.up = inputCache.down = inputCache.steer = 0;
  inputCache.hand = true;
}
walker.onFall = (speed) => hurt(fallDamage(speed));
walker.onStruck = (v, speed) => {
  sound.crash(Math.min(6, speed * .45), v);
  camS.quake = Math.max(camS.quake || 0, Math.min(.8, speed * .05));
  crowd.panic(walker.x, walker.z, 9, walker, 'runover');
};
const towerInput = {
  free: false, wasted: false, use: false, jump: false, crouch: false, touch: false,
  resetCamera(yaw) { camS.init = false; camS.gh = undefined; camS.idle = 9; if (yaw !== undefined) { camS.yaw = yaw; camS.uYaw = camS.uPitch = 0; } },
};
function serveTower(dt) {
  if (!tower) return;
  towerInput.free = started && mode === 'foot' && !captureFocus && !interactions.active && !police?.detained && !story?.active;
  towerInput.wasted = wasted > 0;
  towerInput.use = once.has('KeyF'); towerInput.jump = once.has('Space');
  towerInput.crouch = inputCache.crouch; towerInput.touch = touch.state.active;
  const taken = tower.control(dt, towerInput);
  touch.setActions(tower.useLabel, tower.jumpLabel);
  if (taken) { once.delete('KeyF'); once.delete('KeyE'); once.delete('Mouse0'); }
  if (taken?.hold) { inputCache.mx = inputCache.mz = 0; inputCache.jump = false; }
}
const BLAST = 11;   // metres the blast is felt over
function explode(v, strength) {
  v.debrisTint = v.paintColor?.getHex?.() ?? v.pcol?.getHex?.();
  plume.burst(v, strength);
  // the wreck jumps and comes down again; the ground carries the shock to the camera
  if (v.rigid) { v.rigid.vy += 3.6 * strength; v.rigid.omega.x += (Math.random() - .5) * 1.7; v.rigid.omega.z += (Math.random() - .5) * 2.3; }
  { const at = mode === 'car' ? car : walker; camS.quake = Math.max(camS.quake || 0, strength * Math.max(0, 1 - Math.hypot(at.x - v.x, at.z - v.z) / 70) ** 1.6); }
  sound.play('blast', v, 1.4 * strength);
  char(v);
  const felt = (o) => Math.abs(o.y - v.y) > 3 ? 0 : Math.max(0, 1 - Math.hypot(o.x - v.x, o.z - v.z) / BLAST) * strength;
  const push = (o) => {
    const k = felt(o);
    if (o === v || !k || !o.dims) return;
    const dx = o.x - v.x, dz = o.z - v.z, d = Math.hypot(dx, dz) || 1;
    const j = k * Math.min(9500, massOf(o) * 9);   // a parked bike is light: thrown, not shot away
    shove(o, dx / d * j, dz / d * j);
    wear(o, k * 62 * specFor(o.type, o.variant).shell, t);
    o.harmed = v.harmed;
    if (o.active) traffic.smoking.add(o);
  };
  for (const o of traffic.near(v.x, v.z, BLAST, [])) push(o);
  for (const o of parked) push(o);
  // patrols keep to their lane: they take the heat, not the shove
  if (police) for (const o of police.cars) if (o !== v && felt(o)) { wear(o, felt(o) * 62 * specFor(o.type, o.variant).shell, t); traffic.smoking.add(o); }
  for (const p of crowd.people) if (felt(p) > .25) crowd.hit(p, v.x, v.z, 3);
  crowd.panic(v.x, v.z, 34, v);
  if (mode === 'foot' && v === car || t - (v.harmed ?? -1e9) < 60) police?.complaint('blast', v, 3);
  const focus = mode === 'car' ? car : walker;
  hurt(mode === 'car' && car === v ? 100 : felt(focus) * (mode === 'car' ? 45 : 110));
}
// Burnt out: the glass is gone, paint and trim end as bare scale, rust and ash, and the hollows glow for a while.
// A repair brings the finish back.
const EMBER = { value: 0 };
const SOOT = new THREE.MeshStandardMaterial({ name: 'Burnt shell', color: 0x16130f, roughness: .94, metalness: .1, side: THREE.DoubleSide });
SOOT.onBeforeCompile = (sh) => {
  sh.uniforms.uEmber = EMBER;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBurn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBurn = position;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 vBurn; uniform float uEmber;
    float bh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float bn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      return mix(mix(mix(bh(i), bh(i + vec3(1,0,0)), f.x), mix(bh(i + vec3(0,1,0)), bh(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(bh(i + vec3(0,0,1)), bh(i + vec3(1,0,1)), f.x), mix(bh(i + vec3(0,1,1)), bh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float burnA = bn(vBurn * 2.3) * .3 + bn(vBurn * 9.3) * .3 + bn(vBurn * 31.) * .4, burnB = bn(vBurn * 23.) * .55 + bn(vBurn * 61.) * .45;
      diffuseColor.rgb = mix(diffuseColor.rgb * (.45 + burnB), vec3(.044, .025, .016) * (.5 + burnB), smoothstep(.42, .78, burnA) * .75);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.135, .128, .12) * (.5 + burnB * .7), smoothstep(.56, .8, burnA * .5 + burnB * .5) * .6);`)
    // some cabin meshes carry empty normals
    .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      if (!(dot(normal, normal) > .5)) { normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); nonPerturbedNormal = normal; }`)
    .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1., .17, .02) * uEmber * smoothstep(.44, .26, burnA) * smoothstep(.45, .85, burnB) * .55;`);
};
{ const warm = new THREE.Mesh(new THREE.BoxGeometry(.01, .01, .01), SOOT); warm.visible = false; warm.receiveShadow = warm.castShadow = true; warm.userData.warmOnLoad = true; warm.name = 'Burnt shell warm-up'; scene.add(warm); }
const shellOf = (v) => v.group ? v : isPatrol(v) && v.model?.chassis ? v.model : null;
function char(v) {
  if (v.pcol) { v.ownPaint ??= v.pcol.clone(); v.pcol.setRGB(.012, .011, .01); }
  v = shellOf(v);
  if (!v || v.burnt) return;
  carProbe?.detach();
  v.burnt = [];
  v.chassis.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.isMeshBasicMaterial || o.name === 'Vehicle shadow silhouette') return;
    v.burnt.push([o, o.material, o.visible]);
    if (o.material.transparent && o.material.opacity < .95) o.visible = false;   // the panes blew out
    else o.material = SOOT;
  });
}
function unchar(v) {
  if (!v.burnt) return;
  carProbe?.detach();
  for (const [o, m, shown] of v.burnt) { o.material = m; o.visible = shown; }
  v.burnt = null;
}
function emitCondition(v, dt, focus) {
  const blast = captureFocus ? 0 : burst(v, t);
  if (blast) explode(v, blast);
  else if (v.condition.blown && shellOf(v) && !shellOf(v).burnt) char(v);
  // after the tank the shell burns itself out
  const c = v.condition, left = c?.blown && c.burnUntil ? 1 - (t - c.burnUntil) / 32 : 0;
  if (left > 0) c.embers = Math.min(1, left * 1.6);
  const state = left > 0 ? 'wreck' : engineState(v, t);
  if (state === 'ok' || state === 'disabled') return false;
  const d = Math.hypot(v.x - focus.x, v.z - focus.z);
  if (d < 120) plume.source(v, state, dt);
  if ((state === 'fire' || state === 'wreck' && c.embers > .5) && Math.abs(v.y - focus.y) < 2.2 && !captureFocus) {
    if (mode === 'car' && v === car) hurt(12 * dt);
    else if (mode === 'foot' && d < 3 + v.dims.L * .33) {
      const nose = v.type === 'bike' ? 0 : v.dims.L * .33;
      const heat = Math.hypot(v.x + Math.sin(v.yaw) * nose - focus.x, v.z + Math.cos(v.yaw) * nose - focus.z);
      if (heat < 2.7) hurt((2.7 - heat) * 6 * dt);
    }
  }
  return true;
}
function updateCondition(dt, focus) {
  for (const v of parked) if (v.rigid && leak(v, dt, t) && v === car && mode === 'car' && !v.rigid.told && engineState(v, t) !== 'ok') {
    v.rigid.told = true; hud.toast('Fuel is leaking · Get out before it burns');
  }
  for (const v of traffic.vehicles) if (v.rigid && v.active && leak(v, dt, t) && engineState(v, t) !== 'ok') traffic.smoking.add(v);
  for (const v of parked) if (v.condition) emitCondition(v, dt, focus);
  for (const v of traffic.smoking) {
    if (!v.active || !emitCondition(v, dt, focus)) traffic.smoking.delete(v);
  }
  plume.update(dt);
  EMBER.value += (Math.min(1, plume.flare.base * 1.4 + plume.flare.kick) - EMBER.value) * Math.min(1, dt * 1.5);
}
// One of the borrowed street lamps lights the scene for a fire, so no shader is ever recompiled for it.
function fireLight() {
  const l = lampLights[LAMP_N - 1], { flare } = plume;
  if (l.userData.stage) return;
  if (flare.power > 0) {
    ROAD_LAMPS.value[LAMP_N - 1].w = 0;
    l.position.set(flare.x, flare.y, flare.z); l.color.setRGB(1, .47, .16); l.distance = 60; l.intensity = flare.power * 130; l.userData.fire = true;
  } else if (l.userData.fire) { l.userData.fire = false; l.color.setHex(0xffc183); l.distance = 34; l.intensity = 0; }
}
const vign = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(150,0,0,.75) 100%)' });
document.body.appendChild(vign);
const envAudioState = { inCar: false, inside: false, speed: 0, vehicle: null, stalls: [], world, traffic, people: crowd.people, focus: null, scene };
const envAudio = (focus) => {
  envAudioState.inCar = mode === 'car'; envAudioState.speed = mode === 'car' ? car.speed : walker.speed;
  envAudioState.inside = mode === 'car' && camS.mode === 5 && car.type !== 'bike' && car.type !== 'auto';
  envAudioState.vehicle = mode === 'car' ? car : null;
  envAudioState.stalls = world.stallAudio?.length ? world.stallAudio : world.vendorSteam || envAudioState.stalls;
  envAudioState.people = crowd.people;
  envAudioState.focus = focus;
  return envAudioState;
};
// Keep the strongest player-caused patrol impact separately from the
// generic crash effect. A second wall contact can overwrite car.impactVehicle.
const isPatrol = unit => unit?.checkpointJeep || unit?.service === 'patrol' || unit?.service === 'player';
let struckPatrol = null, patrolClosing = 0, approachVX = 0, approachVZ = 0;
traffic.physics.on('impact', hit => {
  if (mode !== 'car' || captureFocus || police.detained || hit.closing < 1.2 || hit.closing <= patrolClosing) return;
  const first = hit.a === car;
  const unit = first ? hit.b : hit.b === car ? hit.a : null;
  if (!isPatrol(unit)) return;
  // The normal points from B towards A. A patrol rear-ending a stopped
  // player is not an offence, even when the impact is severe.
  const into = (approachVX * hit.normal.x + approachVZ * hit.normal.z) * (first ? -1 : 1);
  if (into < .65) return;
  struckPatrol = unit;
  patrolClosing = hit.closing;
});
let zoneX=Infinity,zoneZ=Infinity,zoneName;
function step(dt, draw = true, present = true) {
  const cpuStart = inspector.enabled ? performance.now() : 0;
  dt = Math.max(.001,dt);
  if (fullmap.step(once, keys)) return;   // pause map open: the sim waits
  if (menu.open || career?.open) return;
  if (fullmap.travel?.busy) once.clear();
  if (fullmap.travel?.hold) return;   // behind the dark screen the frames load the streets, the world waits
  t += dt;
  struckPatrol = null;
  patrolClosing = 0;
  approachVX = car.vx;
  approachVZ = car.vz;
  // during a story cutscene the player's keys do nothing; the city still runs on this tick
  const storyLock = !!story?.locksInput;
  if (storyLock) once.clear();
  traffic.physics.begin(t); traffic.physics.mind = traffic.living || null;
  if ((career?.scriptedSky || story?.active) && (once.has('KeyT') || once.has('KeyG') || once.has('KeyY'))) {
    once.delete('KeyT'); once.delete('KeyG'); once.delete('KeyY');
    hud.toast('Mission time and weather are fixed');
  }
  if (once.has('KeyT')) {
    // shortcut into Custom mode: afternoon -> today's sunset -> night (the sun sweeps there smoothly)
    const sunsetH = envCore.sunsetHour(), dayH = envCore.afternoonHour();
    const h = envCore.mode === 'custom' ? envCore.custom.hour : -1;
    const next = h >= 0 && Math.abs(h - dayH) < .3 ? [sunsetH, 'Sunset over the Ganga'] : h >= 0 && Math.abs(h - sunsetH) < .3 ? [21.67, 'Night drive'] : [dayH, 'Afternoon haze'];
    envCore.setCustom('hour', next[0]); envPanel.syncSliders(); hud.toast(next[1] + ' · Custom (G: back to Live)');
  }
  if (once.has('KeyG') && envPanel.toggle() && document.pointerLockElement) document.exitPointerLock();   // the panel needs the cursor
  if (once.has('KeyV')) {
    const closeView = exteriorOnlyCar() ? 2 : 5;
    camS.mode = camS.mode === closeView ? 0 : closeView;
    camS.init = false; hud.toast(MODES[camS.mode]);
  }
  if (once.has('KeyC')) {
    let nextView = (camS.mode + 1) % MODES.length;
    if (nextView === 2 && mode !== 'car') nextView = 3;   // there is no hood on foot
    camS.mode = nextView === 5 && exteriorOnlyCar() ? 0 : nextView;
    camS.cine = null; camS.init = false; hud.toast(MODES[camS.mode]);
  }
  if (once.has('KeyY')) hud.toast(weather.cycle());
  if (once.has('KeyP') && post && aoMode) { settings.ao = !post.ao; saveSettings(); hud.toast(post.setAO(settings.ao ? aoMode : false) ? 'Ambient occlusion on' : 'Ambient occlusion off'); }
  if (Q.has('debug') && once.has('F3')) inspector.toggle();
  // O: source-data overlay (OSM roads vs the world, building height provenance); I: the building ahead
  if (Q.has('debug') && once.has('KeyO')) sourceOverlay.toggle(mode === 'car' ? car : walker).then((on) => hud.toast(on ? 'Source overlay: white = OSM road matched, magenta = missing · outlines: green recorded, cyan 2.5D, amber estimated, red procedural' : 'Source overlay off'));
  if (Q.has('debug') && once.has('KeyI')) hud.toast(sourceOverlay.inspect(camera));
  if (once.has('KeyR')) resetCar();
  if (mode === 'car' && started) {   // turn indicators / hazards on the car being driven
    if (once.has('KeyQ')) car.signal && hud.toast(car.signal(1));
    if (once.has('KeyE')) car.signal && hud.toast(car.signal(-1));
    if (once.has('KeyX')) car.toggleHazard && hud.toast(car.toggleHazard());
  }
  if (!police.detained && mode === 'car' && once.has('KeyH') && hornCd <= 0) { sound.horn(car); crowd.hearHorn(car.x,car.y,car.z,t); hornCd = .45; }
  hornCd -= dt;
  envCore.updateEnv(dt);
  applyNight();
  weather.update(dt,t,camera,rainTint);
  envPanel.tick(dt);
  city.update(dt, { night, gold, lampN }, parked);

  inputCache.up = k('KeyW', 'ArrowUp'); inputCache.down = k('KeyS', 'ArrowDown');
  inputCache.steer = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight');
  inputCache.hand = !!k('Space'); inputCache.run = !!k('ShiftLeft', 'ShiftRight');
  inputCache.mx = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); inputCache.mz = inputCache.up - inputCache.down;
  inputCache.crouch = mode === 'foot' && Boolean(k('ControlLeft','ControlRight'));
  inputCache.jog = mode === 'foot' && Boolean(k('AltLeft','AltRight'));
  const pad = gamepad();
  if (pad && started) {
    const axis = n => Math.abs(n) > .18 ? n : 0;
    inputCache.steer ||= -axis(pad.axes[0]);
    if (!inputCache.up && !inputCache.down) {
      inputCache.up = pad.buttons[7]?.value || 0;
      inputCache.down = pad.buttons[6]?.value || 0;
    }
    if (!inputCache.mx && !inputCache.mz) { inputCache.mx = axis(pad.axes[0]); inputCache.mz = -axis(pad.axes[1]); }
    if (pad.buttons[2]?.pressed && !inputCache.interactHeld) once.add('KeyF');
    inputCache.interactHeld = pad.buttons[2]?.pressed;
    if (mode === 'foot' && pad.buttons[0]?.pressed && !inputCache.jumpHeld) once.add('Space');
    inputCache.jumpHeld = pad.buttons[0]?.pressed;
  } else inputCache.interactHeld = false;
  if (touch.state.active) {
    const thumb = touch.state;
    touch.setMode(mode);
    inputCache.steer ||= -thumb.x; inputCache.up ||= thumb.gas; inputCache.down ||= thumb.brake; inputCache.hand ||= thumb.hand;
    if (!inputCache.mx && !inputCache.mz) { inputCache.mx = thumb.x; inputCache.mz = -thumb.y; }
    inputCache.run ||= Math.hypot(thumb.x, thumb.y) > .94;
    inputCache.crouch ||= mode === 'foot' && thumb.crouch;
  }
  if (storyLock) {
    inputCache.up = inputCache.down = inputCache.steer = inputCache.mx = inputCache.mz = 0;
    inputCache.hand = inputCache.run = inputCache.crouch = inputCache.jog = false;
  }
  inputCache.jump = once.has('Space');
  inputCache.guarding = mode === 'foot' && (punchCd > 0 || k('KeyE'));
  inputCache.recovery = wasted;
  if (wasted) {
    inputCache.crouch = false;
    inputCache.steer = 0;
  }
  workshop(dt, once.has('KeyK'));
  serveGarage(dt);
  serveTower(dt);
  if (wasted || car.condition?.health===0 || career?.stalled) { inputCache.up=inputCache.down=0; inputCache.hand=true; }
  if (!started || police?.detained || fullmap.travel?.busy) { inputCache.up = inputCache.down = inputCache.steer = 0; inputCache.hand = false; }

  if (police?.detained || wasted || fullmap.travel?.busy) { inputCache.mx=inputCache.mz=0; inputCache.jump=false; once.delete('KeyF'); once.delete('KeyE'); once.delete('Mouse0'); }

  if (!started || mode !== 'foot' || story?.active || police.detained || wasted || interactions.active ||
      !walker.ground || walker.speed > .095 || walker.alert > 0 || inputCache.mx || inputCache.mz ||
      inputCache.crouch || inputCache.jump || inputCache.guarding || once.has('KeyE') || once.has('Mouse0') || once.has('KeyF')) {
    walker.gesture = null;
  } else if (once.size) {
    const pick = once.has('KeyZ') ? nextGesture : gestures.findIndex((_, i) => once.has('Digit' + (i + 1)));
    if (pick >= 0 && !walker.gesture) {
      const [kind, label] = gestures[pick];
      walker.gesture = { kind, elapsed: 0, duration: 3.2 };
      nextGesture = (pick + 1) % gestures.length;
      crowd.reactEmote(walker, kind, t);
      hud.toast(label);
    }
  }
  // fists: E / left click on foot
  if ((once.has('KeyE') || once.has('Mouse0')) && started && mode === 'foot' && punchCd <= 0 && !wasted && !interactions.active) {
    if (walker.av.punch(punchSide)) {
      punchSide = -punchSide; punchCd = PUNCH_LENGTH + 0.02; punchAt = PUNCH_CONTACT;
    }
  }
  punchCd -= dt;
  if (once.has('Escape') && interactions.active && !police.detained) interactions.cancel();
  if (story?.active) {
    story.input(once);
    if (story.blocksVehicles) once.delete('KeyF');   // story rides are given, not taken
  }
  const interactEdge=once.has('KeyF');
  const interactQuiet=t-(interactions.lastInput ?? -1)>.23;
  if (interactEdge) interactions.lastInput=t;
  if (interactEdge && interactQuiet && started && !interactions.active && !wasted) {
    if (mode === 'car') {
      if (car.rigid?.airTime > .1) hud.toast('Wait for the landing');
      else if (car.speed < EXIT_SPEED) interactions.start({kind:'own',v:car},true);
      else hud.toast('Slow down to get out');
    } else {
      const nearby = nearestEnterable();
      if (nearby && ablaze(nearby.v, t)) hud.toast('It is on fire · Stay clear');
      else if (nearby) {
        if (!quality.low && nearby.kind !== 'own') loadHi(nearby.v.variant);
        interactions.start(nearby);
      }
    }
  }
  once.clear();

  // AI first (uses last-frame player positions)
  sceneCars.length = solidCars.length = obstacles.length = 0;
  for (const v of parked) if (!captureFocus || v !== car) sceneCars.push(v);
  for (const v of world.parked) sceneCars.push(v);
  for (const k of life.drift) sceneCars.push(k.v);
  if (career?.escort) sceneCars.push(career.escort);
  for (const v of sceneCars) solidCars.push(v);
  if (police) for (const v of police.cars) solidCars.push(v);
  if (story?.active) for (const v of story.obstacles) solidCars.push(v);
  for (const v of solidCars) obstacles.push(v);
  if (mode === 'foot' && !storyLock) obstacles.push(walker);
  let focus = captureFocus || story?.focus || (mode === 'car' ? car : walker);
  let walkers = 0;
  for (const person of crowd.people) {
    if (Math.abs(person.z - focus.z) > 75 || Math.abs(person.x - focus.x) > 38) continue;
    // Crowd already verified this exact pose against the road and deck.
    // Crossing, pushed and newly streamed people still need a fresh query.
    if (REAL && person.x === person.safeX && person.z === person.safeZ && person.y === person.safeY) continue;
    if (REAL ? !world.pedestrianRoadAt(person.x, person.z, person.y) : Math.abs(person.x) > 13.4) continue;
    const o = walkerObstacles[walkers++] ||= { x: 0, y: 0, z: 0, r: 0.5, speed: 0 };
    o.x = person.x; o.y = person.y; o.z = person.z;
    obstacles.push(o);
  }
  living?.update(t,dt,focus,obstacles,solidCars,sceneCars);
  traffic.update(dt, obstacles, focus);
  restoreVehicles(focus);
  weather.splash(dt, { car, carActive: mode === 'car', walker, traffic, renderer });   // [wet] tyre spray
  for (const p of parked) p.update(dt, inputCache, world, traffic, solidCars, traffic.lights ?? traffic.night);
  for (const p of parked) syncDents(p);
  if (present) flushDents(camera.position);
  if (car.rigid && mode === 'car') {
    const lies = car.rigid.up < .5 && car.rigid.hullTouch ? car.rigid.up < -.4 ? 'roof' : 'side' : null;
    if (lies && car.rigid.warned !== lies) {
      hud.toast(lies === 'roof' ? 'On its roof · Get out, or rock it over left and right' : 'On its side · Rock it left and right to right it', 3.2);
      car.rigid.warned = lies;
    } else if (car.rigid.up > .8) car.rigid.warned = false;
  }
  // one crash per hit: a car scraping along a wall reports an impact every tick
  if (car.impact > 3 && (t - crashAt > .22 || car.impact > crashPeak * 1.6)) {
    sound.crash(car.impact, car.impactContact ? { ...car.impactContact, y: car.impactContact.y ?? car.y + .55 } : car);
    fragments.burst(car, ENV.wetness);
    crashAt = t; crashPeak = car.impact;
  } else if (car.impact < 1 && t - crashAt > .22) crashPeak = 0;   // the rest of the same hit may follow a tick later
  fragments.update(dt);
  updateCondition(dt,focus);
  updatePoles(world,dt);
  const driving = mode === 'car' && !captureFocus && !police.detained;
  if (traffic.signals?.crossing(driving ? car : null)) police.report('red');
  if (driving) {
    police.checkDriving(car, world.checkpoints, CHECK_SPEED);
    if (struckPatrol) {
      police.patrolImpact(struckPatrol, patrolClosing);
      // Ambient dispatch already submitted it as an obstacle this step.
      if (struckPatrol.playerChase) {
        const index = sceneCars.indexOf(struckPatrol);
        if (index >= 0) sceneCars.splice(index, 1);
      }
    } else if (car.impact > 10 && car.impactVehicle?.dims && !isPatrol(car.impactVehicle) && car.speed > 6) {
      police.report('collision');
    }
  } else police.approach = null;
  if (interactions.active && (wasted > 0 || hp <= 0)) interactions.cancel(true);
  const beforeMode = mode;
  const interacting = interactions.update(dt,mode,car,inputCache,camS.yaw + camS.uYaw,solidCars);
  // Entry/exit may have completed this tick. Police must target the new actor.
  if (mode !== beforeMode && !captureFocus) focus = mode === 'car' ? car : walker;
  traffic.crew.step(dt, crowd, world);
  for (const p of parked) if (p.npc && !(p.interaction?.phase === 'vacate' && p.interaction.npcStand)) poseOccupant(p,dt);
  if (mode === 'foot') {
    if (!police.detained && !interacting && !storyLock && beforeMode === 'foot' && !tower?.drive(dt, inputCache)) walker.update(dt, inputCache, camS.yaw + camS.uYaw, world, traffic, solidCars, crowd.nearby(walker.x, walker.z, walker.y, 1.6));
    tower?.after(dt);
    if (punchAt > 0) {
      punchAt -= dt;
      if (punchAt <= 0) {
        const hit = crowd.playerPunch(walker, walkerNearCars());
        if (hit) { police?.complaint('fight', walker); sound.crash(2); if (hit.mode === 'down') hud.toast('Knocked out'); }
      }
    }
  } else punchAt = 0;

  threats.length = 0;
  let threatCount = 0;
  const threat = (x, y, z, width, spd, vx, vz, player, dims, yaw) => {
    const o = threatPool[threatCount++] ||= {};
    o.x = x; o.y = y; o.z = z; o.width = width; o.fast = spd > 2; o.spd = spd; o.vx = vx; o.vz = vz; o.player = player; o.dims = dims; o.yaw = yaw;
    threats.push(o);
  };
  if (!captureFocus) threat(car.x, car.y, car.z, car.dims.W, Math.abs(car.speed), car.vx || 0, car.vz || 0, mode === 'car', car.dims, car.yaw);
  life.threats(threats);
  if (living) for (const u of living.dispatch.pool) if (u.active && u.speed>2)
    threat(u.x,u.y,u.z,u.dims.W,u.speed,Math.sin(u.yaw)*u.speed,Math.cos(u.yaw)*u.speed,false,u.dims,u.yaw);
  for (const v of traffic.near(focus.x, focus.z, 105, threatNear)) {
    if (!REAL && (Math.abs(v.x) <= 9 || Math.abs(v.y) >= 3)) continue;
    // only moving traffic can frighten anyone: parked and queued cars are not threats
    if (v.speed > 2) threat(v.x, v.y, v.z, v.dims.W, v.speed, Math.sin(v.yaw) * v.speed, Math.cos(v.yaw) * v.speed, false);
  }
  if (cameraInStep && !captureFocus) { updateCamera(dt); garages?.frame(camera); tower?.frame(camera, camS, dt, motionAmount, mode === 'foot'); }
  const ev = crowd.update(t, dt, threats, focus, mode === 'foot' && !storyLock && !police.detained && !wasted && !interactions.active ? walker : null, traffic, solidCars, camera, present);
  for (const e of ev) {
    if (e.type === 'hitPlayer') {
      hurt(e.dmg); sound.crash(2.4); flash = 0.35; walker.flinch = 1;
      const dx = walker.x - e.from.x, dz = walker.z - e.from.z, d = Math.hypot(dx, dz) || 1; walker.x += dx / d * 0.11; walker.z += dz / d * 0.11;
      separatePedestrian(walker, walkerNearCars(), walker.r);
    } else if (e.type === 'runover') { police?.report('pedestrian',2); hud.toast('Pedestrian down!', 1.5); sound.crash(2); }
  }
  if(wasted>0){
    wasted=Math.max(0,wasted-dt);
    walker.speed=0;
    if(!wasted){
      hp=100;
      // Recovery grants a short escape window without extinguishing a burning car.
      lastHurt = t;
      protectedUntil = t + 4;
      hud.toast(mode === 'car' && engineState(car, t) === 'fire' ? 'Fire · Press F to escape' : 'Recovered');
    }
  } else if(hp<50&&t-lastHurt>6&&focus.speed<.6)hp=Math.min(50,hp+dt*3);
  flash=Math.max(0,flash-dt);
  vitals.set(0, hp, wasted ? 'Recovering ' + Math.ceil(wasted) + 's' : '');
  vitals.show(1, mode === 'car');
  if(mode==='car'){
    const state=engineState(car,t);
    vitals.set(1,car.condition?.health??100,state==='fire'?'Engine fire':state==='disabled'?'Engine off':'');
  }
  hud.fade(vign, Math.min(0.85, flash * 2.4 + (wasted > 0 ? 0.6 : 0)));
  life.update(t, dt, lampN, focus, mode === 'car' ? car : null);
  if (life.lastSmash) {
    if (life.lastSmash>=1) police?.report('checkpoint');
    sound.crash(1 + life.lastSmash * 2); life.lastSmash = 0;
  }
  if (police) {
    const response=police.update(dt,focus,focus===car,sceneCars,camera);
    if (response==='detained') {
      walker.vx=walker.vz=walker.vy=walker.speed=walker.av.pt=punchAt=0;
      walker.ground=true;
      clearInput();
      const fine = career?.fine(police.peak * 200);
      hud.toast('City Police · '+police.reason+(fine ? ' · −₹'+fine : ''),3);
      custodyDue=!Q.has('capture') && !!world.policeStations?.length && !!fullmap.travel && !story?.active;
    } else if (response==='ticket') {
      const fine = career?.fine(250);
      hud.toast('Traffic stop complete · '+(fine ? '−₹'+fine : 'Warning issued'),3);
    } else if (response==='cleared') hud.toast('Police alert cleared');
    if (police.detained) police.arrest.update(dt,police,mode==='car');
    if (custodyDue && (!police.detained || police.releaseAt-police.time<1.5) && !interactions.active) toStation();
    const warning = police.approach ? (police.approach.name || 'Check post') + ' · ' +
      (police.level ? 'Pull over' : CHECK_SPEED + ' km/h') + ' · ' + police.approachDistance + ' m' : '';
    hud.wanted(police.level, police.status, police.progress, police.reason, warning, police.detail);
    sound.siren(career?.priority || police.nearest || living?.dispatch.siren,focus,camS.yaw,t);
  }
  if (story?.active) story.update(dt);
  if (started) career?.update(dt);
  world.update(t, dt);
  if (lampN > 0.05 || lampSlots.some(slot => slot.gain > 0)) updateLampLights(focus.x, focus.z, dt);
  fireLight();

  // HUD
  hud.tick(dt);
  // Zone labels describe neighbourhoods. Query again after movement rather
  // than scanning the city POIs sixty times per second at a traffic light.
  if(Math.hypot(focus.x-zoneX,focus.z-zoneZ)>5){
    zoneName=(world.zoneAt || C.zoneAt)(focus.z,focus.x);
    zoneX=focus.x;zoneZ=focus.z;
  }
  hud.zone(zoneName,dt);
  hud.speedo(mode === 'car');
  const storyPrompt = story?.active ? story.hudPrompt : null;
  if (storyPrompt != null) {
    if (mode === 'car') hud.speed(car.speed * 3.6, vehicleName(car.variant) || carName(car.type));
    hud.prompt(storyPrompt);
  } else if (mode === 'car') {
    hud.speed(car.speed * 3.6, vehicleName(car.variant) || carName(car.type));
    hud.prompt(police.detained || touch.state.active || interactions.active || garages?.busy ? '' : garages?.inBay ? (garages.framing ? 'W  Drive out' : 'Drive in slowly or back out') : car.blockedTime > .65 ? 'S  Back up · A/D  Turn' : car.speed < .9 && supportsInteraction(car) ? overturned(car) ? 'A/D  Rock · F  Climb out · R  Reset' : 'F  Get out' : '');
  } else {
    const n = tower?.prompt || tower?.airborne ? null : nearestEnterable();
    hud.prompt(tower?.prompt || (n && !police.detained && !interactions.active ? takeLabel(n) : ''));
    if (started && !police.detained && !interactions.active) rehearse();
  }
  vitals.update(dt);
  hud.instruments(dt, mode === 'car' ? car : null, mode === 'car' ? engineState(car, t) : 'ok', quality.low ? 30 : 14);
  mapClock -= dt;
  if (mapClock <= 0) {
    mapClock = quality.low ? 1 / 12 : limited && quality.budget ? 1 / 15 : 1 / 20;
    _hudParked.length = 0;
    for (let i = 0; i < parked.length; i++) if (parked[i] !== car || mode === 'foot') _hudParked.push(parked[i]);
    hud.minimap(focus.x, focus.z, mode === 'car' ? camS.yaw : camS.yaw + camS.uYaw, traffic, _hudParked, walker, police?.active);
    fullmap.hudTick(hud.mg, hud.mapSize, focus.x, focus.z, mode === 'car' ? camS.yaw : camS.yaw + camS.uYaw);
  }
  if (t >= shadowAt && nightShadows) {
    renderer.shadowMap.needsUpdate = true;
    shadowAt = t + ((quality.low || limited) && quality.budget ? 1/20 : 1/30) - .001;
  }
  if (inspector.enabled) inspector.update(performance.now()-cpuStart);
  if (draw) drawFrame(dt);
}
let presentedTime = 0, shadowDrawn = 0;
let shadowCar = null, shadowCarYaw = 0;
const shadowCarPosition = new THREE.Vector3();
// Headless checks step the camera with the simulation so they stay deterministic. In play the camera and
// every moving thing are posed per drawn frame, blended between the last two ticks (src/core/interp.js).
let cameraInStep = Q.has('capture');
const walkerShift = { x: 0, y: 0, z: 0, yaw: 0, on: false };
function blendSubjects(alpha) {
  const lights = traffic.lights ?? traffic.night;
  for (const p of parked) { if(p.panelHits) syncDents(p); blendIn(p, alpha); p.render(0, lights, alpha); }
  if (blendIn(walker, alpha)) {
    const now = walker._now, g = walker.group, d = walkerShift;
    d.x = walker.x - now.x; d.y = walker.y - now.y; d.z = walker.z - now.z; d.yaw = walker.yaw - now.yaw; d.on = true;
    g.position.x += d.x; g.position.y += d.y; g.position.z += d.z; g.rotation.y += d.yaw;
  }
}
function releaseSubjects() {
  for (const p of parked) blendOut(p);
  if (walkerShift.on) {
    const g = walker.group, d = walkerShift;
    g.position.x -= d.x; g.position.y -= d.y; g.position.z -= d.z; g.rotation.y -= d.yaw; d.on = false;
  }
  blendOut(walker);
}
let presenting = false;   // the picture itself is being drawn, not what is made ready for it
function drawFrame(dt = t - presentedTime, alpha = 1) {
  presenting = false;
  if (fullmap.open) return;
  if (story?.betweenShots) {
    presentedTime = t;
    return;
  }
  living?.present?.();
  presentedTime = t;
  const live = !cameraInStep;
  if (live) {
    blendSubjects(alpha);
    arrival?.release();
    // story actors and vehicles are posed every drawn frame; in a cutscene the story also places the camera
    if (!(story?.active && story.present(Math.max(.001, dt), alpha))) { updateCamera(Math.max(.001, dt)); garages?.frame(camera); tower?.frame(camera, camS, Math.max(.001, dt), motionAmount, mode === 'foot'); }
    if (arrival) { if (gamepad()?.buttons.some((b) => b.pressed)) arrival.skip(); arrival.frame(dt); sky.position.copy(camera.position); skyU.uRim.value = arrival ? smoothstep(20, 90, camera.position.y) : 0; }
    // Refresh shadows promptly when camera moves or orbits; throttle completely stationary ambient updates to ~30 Hz.
    const ms = performance.now();
    if (!quality.low && nightShadows) {
      const moved = (camera.position.x - shadowCamX) ** 2 + (camera.position.z - shadowCamZ) ** 2 > 0.04 || Math.abs(camS.yaw - shadowCamYaw) > 0.015;
      // Laptop mode has one ambient timer above. Still refresh immediately
      // for camera motion and interpolated motion of the player's car.
      if (moved ? ms - shadowDrawn > (fast ? 24 : 13.5) : !limited && ms - shadowDrawn > 32 * (1 + quality.budget)) {
        shadowCamX = camera.position.x; shadowCamZ = camera.position.z; shadowCamYaw = camS.yaw;
        renderer.shadowMap.needsUpdate = true; shadowDrawn = ms;
      }
    }
  }
  // Match the shadow caster to the interpolated car pose. A simulation-timed shadow
  // can otherwise stick to the road for several displayed frames, then jump ahead.
  const driverCar = !captureFocus && mode === 'car' ? car : null;
  if (driverCar && nightShadows && !renderer.shadowMap.needsUpdate) {
    const { position, rotation } = driverCar.group;
    const drift = position.distanceTo(shadowCarPosition) + Math.abs(ad(rotation.y, shadowCarYaw)) * driverCar.dims.L / 2;
    if (shadowCar !== driverCar || drift >= shadowTexel * (quality.low && quality.budget ? 1.5 : .5)) renderer.shadowMap.needsUpdate = true;
  }
  if (sound.on) sound.update(Math.max(0, dt), envAudio(story?.focus || (mode === 'car' ? car : walker)));
  traffic.writeMatrices(live ? alpha : 1);
  world.treeFocus(camera.position.x, camera.position.z);
  const sceneryFocus = captureFocus || story?.focus || (mode === 'foot' ? walker : car);
  world.updateScenery(camera, dt, sceneryFocus);
  sourceOverlay.update(sceneryFocus);
  if (streaming) {
    if (world.streetTiles) {
      world.streetTiles.focalPixels = renderer.domElement.height * camera.projectionMatrix.elements[5] * .5;
      world.streetTiles.pressure = quality.budget;
    }
    chunks.framePressure = quality.budget;
    chunks.update(camera, dt);
    world.streetTiles?.update(chunks.focus, sceneryFocus);
    streetNotice();
  }
  updateShoes?.(mode === 'foot' && !interactions.active && !police.detained && !wasted ? walker : null);
  updateContacts?.(camera, crowd.pool.active, mode === 'foot' ? walker : null);
  if (carProbe && driverCar && dt > 0) {
    carProbe.attach(car);
    carProbe.update(scene, dt, quality.budget);
  }
  // after a teleport into cold tiles: keep the last image for a few frames rather than draw a gap
  if (streaming && chunks.hold()) { if (live) releaseSubjects(); return; }
  if (debugCam) window.__camHold?.(camera);   // ?debug: tools pin the camera for screenshots
  const refreshShadow = renderer.shadowMap.needsUpdate;
  refreshOrder(performance.now());
  scene.siftLast();
  inspector.renderStart();
  presenting = true;
  if (post) post(scene,camera,weather.wetness,quality.budget);
  else renderer.render(scene,camera);
  if (story?.drawsCamera) story.afterRender(renderer.domElement);
  inspector.renderEnd();
  if (refreshShadow) {
    shadowCar = driverCar;
    if (driverCar) {
      shadowCarPosition.copy(driverCar.group.position);
      shadowCarYaw = driverCar.group.rotation.y;
    }
  }
  if (live) releaseSubjects();
}
// Streets that cannot be downloaded leave open ground ahead: say why, and say when they are back.
let streetNoticeAt = 0;
function streetNotice() {
  const tiles = world.streetTiles, now = performance.now();
  if (!tiles || !started || story?.locksInput) return;
  if (!tiles.outage) {
    if (streetNoticeAt) { streetNoticeAt = 0; hud.toast('Connection restored', 2.5); }
  } else if (now - tiles.outage > 4000 && now > streetNoticeAt) {
    streetNoticeAt = now + 20000;
    hud.toast(offline() ? 'You’re offline. New streets will appear when you reconnect.'
      : tiles.lastStatus === 404 ? 'Patna Simulation was updated. Reload the page to load new streets.'
      : 'New streets aren’t loading. Check your connection.', 6);
  }
}
const carName = (t) => ({ hatch: 'Hatchback', sedan: 'Sedan', suv: 'SUV', auto: 'Auto-rickshaw', bus: 'Bus', truck: 'Truck', bike: 'Motorbike' }[t]);

// React to sustained missed frames. A single streamed model cannot change the resolution.
let ownTime = 0, sampleStart = 0, sampleCount = 0, lateFrames = 0, healthyWindows = 0, lastChange = 0;
quality.budget = limited ? 1 : 0;
const tick = 1/60;
// The game keeps real time down to ten pictures a second: a slow frame is followed by as many ticks as it lasted. Three are
// always made. More only as far as they fit in CATCH_UP_MS at what a tick costs here, or a weak machine would do nothing
// but catch up. Past that the game runs slow.
const CATCH_UP = 6, CATCH_UP_MS = 30;
let accumulator = 0, tickCost = 4;
function advanceSimulation(dt) {
  const most = Math.max(3, Math.min(CATCH_UP, Math.floor(CATCH_UP_MS / tickCost)));
  accumulator = Math.min(accumulator + dt, tick * most);
  const ticks = Math.floor((accumulator + 1e-5) / tick), begun = performance.now();
  for (let i = 0; i < ticks; i++) {
    for (const p of parked) remember(p);
    remember(walker);
    step(tick, false, i === ticks - 1);
    accumulator = Math.max(0, accumulator - tick);
  }
  if (ticks) tickCost += (Math.min(20, (performance.now() - begun) / ticks) - tickCost) * .1;
  return Math.min(1, accumulator / tick);
}
// The display's own frame interval, from the median of recent frames snapped to a common refresh rate.
const recentFrames = new Float32Array(90), sortedFrames = new Float32Array(90);
let recentCount = 0, refresh = 1 / 60;
function measureRefresh(raw) {
  recentFrames[recentCount++ % 90] = raw;
  if (recentCount < 30 || recentCount % 30) return;
  const n = Math.min(recentCount, 90);
  sortedFrames.set(recentFrames); const view = sortedFrames.subarray(0, n).sort();
  const median = view[n >> 2];   // lower quartile: missed frames only ever make an interval longer
  let best = refresh, error = Infinity;
  for (const hz of [240, 165, 144, 120, 100, 90, 75, 72, 60, 50, 48, 30]) { const e = Math.abs(1 / hz - median); if (e < error) { error = e; best = 1 / hz; } }
  refresh = best;
}
// A picture that takes 10 ms on a 120 Hz screen is shown for 8 ms, then for 17, then for 8: that shakes, whatever the
// average says. So each picture is held for the same number of refreshes, never for longer than a 60th of a second.
// More of them are tried again only once this thread has time for it, less and less often when that fails.
const beat = { every: 1, uneven: 0, called: 0, since: 0, tried: -1e9, wait: 20000 };
function keepBeat(now) {
  const most = settings.even && !fast ? Math.max(1, Math.floor((1 / 60 + .0004) / refresh)) : 1, own = ownTime / sampleCount / 1000;
  const next = beat.every > most ? most
    : beat.uneven > sampleCount * .12 && beat.every < most ? beat.every + 1
    : beat.every > 1 && own < refresh * (beat.every - 1) * .62 && now - beat.since > beat.wait ? beat.every - 1 : beat.every;
  if (next > beat.every && now - beat.tried < 4000) beat.wait = Math.min(240000, beat.wait * 2);
  if (next < beat.every) beat.tried = now;
  if (next !== beat.every) { beat.every = next; beat.since = now; }
  beat.uneven = 0;
}
let padStart = false;
// An exception inside one frame must not stop the loop (a frozen picture with no message). A frame that
// keeps failing shows the crash screen instead of repeating the error sixty times a second.
let frameErrors = 0, frameErrorAt = 0;
function frame(now) {
  try { playFrame(now); frameErrors = Math.max(0, frameErrors - .02); }
  catch (error) {
    scene.detailCull?.end();
    scene.tileBounds?.end(); // render errors can bypass onAfterRender
    scene.regroup();
    if (frameErrors++ < 1 || performance.now() - frameErrorAt > 5000) console.error(error);
    frameErrorAt = performance.now();
    if (frameErrors > 8) { window.__gpFatal?.(error); return; }
    requestAnimationFrame(frame);
  }
}
function playFrame(now) {
  const between = (now - beat.called) / 1000; beat.called = now;
  if (between > 0 && between < .30 && !document.hidden) measureRefresh(between);
  if (beat.every > 1 && started && !menu.open && now - last < refresh * (beat.every - .5) * 1000) { requestAnimationFrame(frame); return; }
  const raw = Math.max(0, (now - last) / 1000); last = now;
  const start = !!gamepad()?.buttons[9]?.pressed;
  if (start && !padStart && !career?.open && started && !fullmap.open) menu.toggle();
  padStart = start;
  menu.pad(gamepad(), now);
  if (redraw) { redraw = false; if (menu.open && started && !contextLost) drawFrame(0); }
  // paused: the last frame stays on screen and nothing is simulated or drawn
  if (!started || raw === 0 || career?.open || menu.open || contextLost) { requestAnimationFrame(frame); return; }
  // Simulation stays fixed at 60 Hz, advanceSimulation interpolates
  // between ticks on faster displays.
  const dt = Math.min(.055, raw);
  if (raw < .30 && !document.hidden) {
    if (!sampleStart) sampleStart = now;
    sampleCount++;
    if (raw > refresh * (beat.every + .5)) beat.uneven++;
    if (raw > (fast ? Math.max(1/120, refresh) : !quality.high ? 1/60 : Math.max(1/60, refresh)) + .001) lateFrames++;
    // Pressure also spaces out reflection updates and reduces distant work.
    const windowMs = quality.low ? 750 : 1000;
    if (now - sampleStart >= windowMs && sampleCount >= 12) {
      const missed = lateFrames / sampleCount;
      fpsNow = Math.round(sampleCount * 1000 / (now - sampleStart));
      healthyWindows = missed < .035 ? healthyWindows + 1 : 0;
      const cap = pixelLimit();
      const floor = quality.ultra && post ? Math.min(cap, scenePixelRatio(ULTRA_FLOOR))
        : fast ? Math.min(cap, Math.max(.5 * cap, scenePixelRatio(700000)))
        : limited ? Math.min(cap, Math.max(.64 * cap, scenePixelRatio(580000)))
        : quality.balanced && post ? Math.min(cap, Math.max(.65 * cap, scenePixelRatio(780000)))
        : Math.min(cap, quality.low ? cap * .7 : post && quality.budget >= 1 ? .82 * Math.min(1,cap) : 1);
      let next = renderScale;
      const tolerance = quality.balanced ? .08 : .12;
      const cooldown = quality.low ? 700 : quality.balanced ? 950 : quality.ultra ? 1200 : 1250;
      // Fewer pixels only help while the card is what the picture waits for, not when this thread fills the frame by itself.
      const mine = ownTime / sampleCount, waits = !fast || mine < (now - sampleStart) / sampleCount * .85;
      if (missed > tolerance && waits && now - lastChange > cooldown) {
        quality.budget = Math.min(2, quality.budget + 1);
        // Balanced sheds extra contact shading and distant CPU work first.
        // Keep the native image unless another window misses the budget.
        if (!quality.balanced || quality.budget > 1)
          next = Math.max(floor, renderScale * (quality.balanced || quality.ultra ? .9 : .88));
      } else if (healthyWindows >= (quality.ultra ? 3 : 4) && now - lastChange > (quality.ultra ? 4000 : 8000)) {
        // Recover one cost at a time. Reallocating HDR buffers on the
        // same frame that AO and distant avatars return causes a hitch.
        if (quality.budget) {
          quality.budget--;
          lastChange = now;
        } else next = Math.min(cap, renderScale + (quality.ultra ? .06 : .125));
        healthyWindows = 0;
      }
      if (Math.abs(next - renderScale) > (quality.ultra ? .02 : .035)) {
        renderScale = next; applyRenderScale(false); lastChange = now;
      }
      keepBeat(now);
      sampleStart = now; sampleCount = lateFrames = ownTime = 0;
    }
  }
  if (!document.hidden) {
    const begun = performance.now(); frameBudget.begin();
    try { drawFrame(dt, advanceSimulation(Math.min(.1, raw))); }
    finally { frameBudget.end(); }
    ownTime += performance.now() - begun;
  }
  else accumulator = 0;
  if (!Q.has('capture')) requestAnimationFrame(frame);
}

// ---------- start screen ----------
const startEl = document.getElementById('start');
new ResizeObserver(() => {
  const { width, height } = viewportSize();
  if (width === 0 || height === 0 || (width === viewWidth && height === viewHeight)) return;
  if (touch.state.active) clearInput();
  viewWidth = width; viewHeight = height;
  renderScale = Math.min(renderScale, pixelLimit());
  applyRenderScale(true);
  renderer.setSize(width, height, false);
  camera.aspect = width / height; camera.updateProjectionMatrix();
}).observe(document.body);
// The title art and the loading screen dissolve into the running game instead of cutting to it.
function fadeAway(element, ms = 850) {
  if (!element || element.dataset.leaving) return;
  element.dataset.leaving = 'true';
  element.style.pointerEvents = 'none';
  element.style.transition = `opacity ${ms}ms cubic-bezier(.4,0,.2,1)`;
  requestAnimationFrame(() => { element.style.opacity = '0'; });
  setTimeout(() => element.remove(), ms + 50);
}
function begin(event) {
  if (started && startEl.classList.contains('hidden')) return;
  started = true; startEl.classList.add('hidden');
  touch.setMode(mode);
  touch.show(!story?.locksInput && !arrival);
  document.getElementById('hud').classList.toggle('hidden', !!story?.locksInput || !!arrival);
  // this runs inside the click or key press that starts the drive, which is when a browser lets audio begin
  if (event?.isTrusted && settings.sound && !sound.on && !Q.has('capture')) sound.toggle();
  if (!arrival) theme.end();
  if (!arrival) tellControls();
}
function tellControls() {
  if (!storySelected && !Q.has('capture') && !Q.has('autostart')) {
    const controls = mode === 'foot' ? 'WASD walk to the car · F get in · C camera · M map' : 'W/S drive · F get out · C camera · M map · Esc menu';
    const touchHelp = mode === 'foot' ? 'Walk to the car with the left stick · Tap Get in' : 'Hold wheel to drive · turn to steer · release to coast';
    hud.toast(touch.state.active ? touchHelp : controls, 4);
  }
}
startEl.addEventListener('click', event => { if (!showTitle && event.target.closest('.go, .place.here')) begin(event); });
if ((unified || Q.has('autostart')) && !Q.has('capture')) {
  // Audio may start after any user gesture. The Play click or Enter on the title screen already counts in
  // browsers with sticky activation, so sound starts with the drive. WebKit only resumes a context inside a
  // gesture, so every click or key press (keyboard-only players too) tries again until the context runs.
  const unlock = (event) => {
    if ((event && !event.isTrusted) || !settings.sound) return;   // sound off by choice: N turns it on
    if (!sound.on) sound.toggle(); else sound.wake();
    if (sound.ctx?.state === 'running') { removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); }
  };
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);
  if (navigator.userActivation?.hasBeenActive) unlock();
}

applySettings(settings);
addEventListener('keydown', (e) => { if (!showTitle && !started && boot.ready && !e.target.closest?.('#start button') && (e.code === 'Enter' || e.code === 'Space')) { begin(e); keys.clear(); once.clear(); } });


if (Q.get('cam')) camS.mode = Math.max(0, MODES.findIndex((m) => m.toLowerCase().startsWith(Q.get('cam'))));

// Compile shared programs once and let the district queue upload other geometry on approach.
const playing = new Promise(resolve => { warmCast.play = resolve; });   // the warm-up below is over
async function warmCast(list) {
  await playing;
  for (const tpl of list) {
    const worn = [];
    if (tpl.pedestrian && (tpl.checkpoint || tpl.portrait)) {
      const meshes = [];
      tpl.root.traverse(o => { if (o.isMesh && (!tpl.adults || o.userData.crowdDetail === 1)) meshes.push(o); });
      createOfficerEyes({ tpl, meshes });
    }
    if (tpl.clothes && tpl.palettes?.[0]) tpl.root.traverse((mesh) => {
      const cloth = mesh.isMesh && clothOf(tpl, mesh.material.name); if (!cloth) return;
      worn.push([mesh, mesh.material]); mesh.material = dressedMaterial(mesh.material, cloth, tpl.palettes[0]);
    });
    try { await traffic.warmModel(tpl.root); } catch { /* the first look at them does it then */ }
    for (const [mesh, material] of worn) mesh.material = material;
  }
}
// Everything a first frame needs goes to the graphics card in small helpings with a breath between them. In one go it
// froze the page for seconds, and Safari takes a card that is busy for that long away from the page.
const breath = () => new Promise(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(0); });
let since = 0, wait = 0;
// The question makes the card catch up. A card that other pages keep busy answers late, and every helping waits that long
// again: the next ones are then as long as the wait was, or a start of a hundred helpings would take minutes.
const pause = async () => {
  const asked = performance.now();
  renderer.getContext().getError(); await breath(); since = performance.now(); wait = Math.min(since - asked, 400);
  return contextLost;
};
// Time for the page between pieces of work that don't concern the card
const breathe = async () => { if (performance.now() - since > 14) { await breath(); since = performance.now(); } };
async function uploadTextures(progress) {
  const maps = new Set();
  scene.traverseVisible((o) => {
    if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    for (const material of [o.material].flat()) for (const texture of Object.values(material))
      if (texture?.isTexture && !texture.isRenderTargetTexture && !texture.isVideoTexture && texture.version > 0 && texture.image) maps.add(texture);
  });
  let done = 0;
  since = performance.now();
  for (const texture of maps) {
    renderer.initTexture(texture); done++;
    if (performance.now() - since > Math.max(progress ? 50 : 12, wait)) { progress?.(done / maps.size); if (await pause()) return; }
  }
}
// three.js asks the card for four reports on every program at its first use, and each question stops the page. Behind the
// loading screen one is enough, whether the program linked; the reports of one that did not are read as before.
async function briefly(work) {
  const { debug } = renderer, asks = debug.checkShaderErrors, gl = renderer.getContext();
  debug.checkShaderErrors = false;
  try { return await work(); } finally {
    debug.checkShaderErrors = asks;
    if (asks && !gl.isContextLost()) for (const { name, program } of renderer.info.programs) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS) !== false) continue;
      console.error('THREE.WebGLProgram: shader did not link', name, gl.getProgramInfoLog(program), ...gl.getAttachedShaders(program).map((part) => gl.getShaderInfoLog(part)));
    }
  }
}
async function uploadSlowly() {
  const things = [], masks = new Map();
  await uploadTextures((part) => loadProgress(.97 + .005 * part, 'Preparing the city'));
  if (contextLost) return;
  scene.traverseVisible((o) => { if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite)) things.push(o); });
  // Then the shapes, and the first use of every program: a few at a time, the others out of the camera's sight.
  const order = new Map(), rank = (o) => { const m = [o.material].flat()[0]; if (!order.has(m)) order.set(m, order.size); return order.get(m); };
  things.sort((a, b) => rank(a) - rank(b));
  for (const o of things) { masks.set(o, o.layers.mask); o.layers.mask = 0; }
  try {
    // A fixed number of helpings: every one walks the whole scene, so on a busy machine many small ones cost more than they spare.
    for (let i = 0, size = Math.ceil(things.length / 10); i < things.length; i += size) {
      const some = things.slice(i, i + size);
      for (const o of some) o.layers.mask = masks.get(o);
      renderer.setRenderTarget(sceneTarget);
      renderer.render(scene, camera);
      for (const o of some) o.layers.mask = 0;
      loadProgress(.975 + .005 * i / things.length, 'Preparing the city');
      if (await pause()) return;
    }
  } finally { for (const [o, mask] of masks) o.layers.mask = mask; }
}
// Who is not in the street yet, or far away, wears programs the card has translated but not finished. It does that when something
// is first drawn with them, and in play every one of those held up a picture for 20 to 400 ms. So one example of each is drawn
// behind the loading screen. `met` holds the programs that have been used.
const met = new Set();
function watchPrograms(on) {
  const gl = renderer.getContext();
  if (!on) { gl.useProgram = watchPrograms.use; met.clear(); return; }
  const use = watchPrograms.use = gl.useProgram;
  gl.useProgram = function (program) { met.add(program); use.call(this, program); };
}
async function meetPrograms() {
  const drawn = [], unmet = [], asked = new Set(), lent = [];
  const lend = (o, key, value) => { if (o[key] !== value) { lent.push([o, key, o[key]]); o[key] = value; } };
  scene.traverse((o) => {
    if (!o.material || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
    drawn.push([o, o.layers.mask]);
    for (const material of [o.material].flat()) {
      const key = material.uuid + (o.isInstancedMesh ? o.instanceColor ? 2 : 1 : 0);
      if (asked.has(key) || ![...renderer.properties.get(material).programs?.values() || []].some(({ program }) => !met.has(program))) continue;
      asked.add(key); unmet.push(drawn.at(-1)); break;
    }
  });
  const target = renderer.getRenderTarget();
  try {
    for (const [o] of drawn) o.layers.mask = 0;
    for (const [o] of unmet) {
      for (let at = o; at; at = at.parent) { lend(at, 'visible', true); if (at.isLOD) lend(at, 'autoUpdate', false); }
      lend(o, 'frustumCulled', false);
      if (o.isInstancedMesh && !o.count) lend(o, 'count', 1);
    }
    for (let i = 0, size = Math.ceil(unmet.length / 6); i < unmet.length; i += size) {
      const some = unmet.slice(i, i + size);
      for (const [o, mask] of some) o.layers.mask = mask;
      renderer.setRenderTarget(post ? sceneTarget : null);
      renderer.render(scene, camera);
      for (const [o] of some) o.layers.mask = 0;
      if (await pause()) return;
    }
  } finally {
    renderer.setRenderTarget(target);
    for (const [o, key, value] of lent.reverse()) o[key] = value;
    for (const [o, mask] of drawn) o.layers.mask = mask;
  }
}
// The renderer asks for some programs only when it draws: those of the shadows, and of the effects over the finished picture.
// This goes through a picture without drawing it and has them made ahead, for shared-programs.js to put together.
function askForPrograms() {
  const draw = renderer.renderBufferDirect, asked = new Map(), target = renderer.getRenderTarget(), { fog } = scene, hook = scene.onBeforeRender;
  // What is drawn only once and kept, such as the cards of distant people and the colours of the riders, is made for good.
  scene.onBeforeRender = (...given) => { const before = presenting; presenting = false; try { hook.apply(scene, given); } finally { presenting = before; } };
  renderer.renderBufferDirect = (eye, from, geometry, material, object, group) => {
    if (!presenting) return draw.call(renderer, eye, from, geometry, material, object, group);
    const shadow = material.isMeshDepthMaterial, into = renderer.getRenderTarget();
    if (from === scene) return;   // compileForScene() has these
    const kind = [material.uuid, material.version, material.side, material.map?.uuid, material.alphaTest, object.isInstancedMesh ? object.instanceColor ? 2 : 1 : 0, !!object.isSkinnedMesh, Object.keys(geometry.morphAttributes).length, !!geometry.attributes.color, !into].join();
    // the renderer lends its own shadow materials from object to object
    if (!asked.has(kind)) asked.set(kind, { material: shadow && !object.customDepthMaterial ? material.clone() : material, object, into, from: shadow ? scene : from });
  };
  try {
    renderer.shadowMap.needsUpdate = true;
    drawFrame(0);
  } finally { renderer.renderBufferDirect = draw; scene.onBeforeRender = hook; renderer.shadowMap.needsUpdate = true; }
  scene.fog = null;   // there is none in a shadow's picture
  try {
    for (const { material, object, into, from } of asked.values()) {
      const visit = (see) => see(Object.create(object, { material: { value: material } }));
      renderer.setRenderTarget(into);
      renderer.compile({ traverse: visit, traverseVisible() {} }, camera, from || scene);
    }
  } finally { scene.fog = fog; renderer.setRenderTarget(target); }
}
async function prewarm() {
  const shown = [], unculled = [];
  // the crowd's avatar templates (pooled clones share their materials) stand in front of the camera for
  // this one pass, so their skinned colour and shadow programs exist before the first person spawns
  const guests = new THREE.Group();
  // The detailed cast may finish streaming during compileForScene.
  // Restore only the rigs we actually borrowed for this warm-up.
  const rigs = (A.templates || A.people).slice();
  // Keep the gaze shader on the template so recycling the last nearby
  // avatar doesn't evict its program. Each clone still has its own gaze.
  for (const tpl of rigs) {
    if (!tpl.pedestrian || !(tpl.checkpoint || tpl.portrait)) continue;
    const meshes = [];
    tpl.root.traverse(o => {
      if (o.isMesh && (!tpl.adults || o.userData.crowdDetail === 1)) meshes.push(o);
    });
    createOfficerEyes({ tpl, meshes });
  }
  // The live crowd enables shadows by distance. Borrow one visible example
  // per adult depth variant for the existing off-screen shadow render.
  const depthSamples=new Map();
  for (const tpl of rigs) if (tpl.adults) tpl.root.traverseVisible(mesh=>{
    if (!mesh.isSkinnedMesh || mesh.castShadow) return;
    const name=mesh.material.name;
    // Three reuses a depth material for consecutive opaque outfits. Drawing
    // mapped trousers first binds the mapped program for both samples.
    if (name!=='NPC_Skin' && (name!=='NPC_Trousers' || mesh.material.map)) return;
    const key=[name, !!mesh.material.map, mesh.geometry.morphAttributes.position?.length || 0].join(':');
    if (!depthSamples.has(key)) depthSamples.set(key,mesh);
  });
  // People near the player wear dyed copies of these materials, with programs of their own.
  const undressed = [];
  for (const tpl of rigs) if (tpl.clothes && tpl.palettes?.[0]) tpl.root.traverse((mesh) => {
    const cloth = mesh.isMesh && clothOf(tpl, mesh.material.name); if (!cloth) return;
    undressed.push([mesh, mesh.material]); mesh.material = dressedMaterial(mesh.material, cloth, tpl.palettes[0]);
  });
  // The older rigs move their eyes and mouth only as a whole person, for one with another program: seen first when a rider is
  // knocked off his bike.
  for (const tpl of rigs) if (tpl.portrait && !tpl.pedestrian) {
    const meshes = [];
    tpl.root.traverse((mesh) => { if (mesh.isSkinnedMesh) meshes.push(mesh); });
    const worn = meshes.map((mesh) => mesh.material);
    animatePortrait({ tpl, meshes });
    meshes.forEach((mesh, i) => { if (mesh.material !== worn[i]) undressed.push([mesh, worn[i]]); });
  }
  const homes = rigs.map((p) => p.root.position.clone());
  rigs.forEach((p, i) => { p.root.position.set((i % 12 - 6) * 1.1, -1.5, -6 - Math.floor(i / 12) * 1.4); guests.add(p.root); });
  camera.add(guests); scene.add(camera);
  // streamed tiles: one per material is enough for its programs; the rest upload ahead of the camera
  const keepHidden = streaming ? chunks.representatives(camera.position) : null;
  scene.traverse((o) => {
    if (o.userData.districtProxy) return;
    // During streamed startup only representative tiles need an off-screen
    // upload. Other visible geometry follows the actual spawn camera frustum.
    // A compile alone leaves Three's first uniform and link-status reads
    // until the material is drawn. Include opt-in meshes in the 4px pass.
    const forceUpload = !keepHidden || keepHidden.has(o) || o.userData.warmOnLoad;
    if (forceUpload && !o.visible) { o.visible = true; shown.push(o); }
    if (forceUpload && o.frustumCulled && (o.isMesh || o.isPoints || o.isLine)) {
      o.frustumCulled = false; unculled.push(o);
    }
  });
  const previous = renderer.getRenderTarget();
  try {
    await fed;
    const compiled = compileForScene(scene);
    for (const mesh of depthSamples.values()) mesh.castShadow=true;
    if (shared && post) {
      if (world.houses?.examples) compileForScene(world.houses.examples);
      for (const [mesh, material] of undressed) compileForScene(Object.assign(new THREE.Group(), { traverse: (see) => see(Object.create(mesh, { material: { value: material } })), traverseVisible() {} }));
      askForPrograms();
    }
    await shared?.gather(breathe);
    await uploadTextures((part) => loadProgress(.97 + .005 * part, 'Preparing the city'));   // while the card translates
    await compiled;
    if (FADE_MATS.size) {
      const dummyGeo = new THREE.BufferGeometry();
      dummyGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3));
      const fadeGrp = new THREE.Group();
      for (const fm of FADE_MATS) fadeGrp.add(new THREE.Mesh(dummyGeo, fm));
      scene.add(fadeGrp);
      const faded = compileForScene(fadeGrp, scene);
      await shared?.gather(breathe);
      await faded;
      scene.remove(fadeGrp);
      dummyGeo.dispose();
    }
    renderer.setRenderTarget(sceneTarget);
    watchPrograms(true);
    await chunks.quietly(() => briefly(uploadSlowly));
    renderer.setRenderTarget(sceneTarget);
    renderer.shadowMap.needsUpdate = true;
    await chunks.quietly(() => renderer.render(scene, camera));
  } finally {
    renderer.setRenderTarget(previous);
    for (const mesh of depthSamples.values()) mesh.castShadow=false;
    for (const [mesh, material] of undressed) mesh.material = material;
    for (const o of shown) o.visible = false;
    for (const o of unculled) o.frustumCulled = true;
    rigs.forEach((p, i) => { guests.remove(p.root); p.root.position.copy(homes[i]); });
    camera.remove(guests); scene.remove(camera);
  }
}
// Waiting for the first streets and people, the page has time to hand over what is already here.
const fed = warming ? uploadTextures().catch(() => {}) : null;
updateCamera(.016);
world.treeFocus(camera.position.x, camera.position.z);
world.updateScenery(camera, 0);
async function prepareSpawnTiles() {
  if (!world.streetTiles) return;
  const actor = mode === 'car' ? car : walker;
  loadProgress(.96, 'Loading nearby streets');
  const waitStart = performance.now(), tiles = world.streetTiles;
  do {
    chunks.update(camera, 0);
    world.streetTiles.update(chunks.focus, actor);
    if (world.streetTiles.coreReady(camera.position, actor)) { connectionNote(false); return; }
    const elapsed = performance.now() - waitStart;
    if (elapsed > 3500) loadProgress(.96, 'Waiting for nearby streets');
    connectionNote(!!tiles.outage);
    // a slow link keeps going for as long as street data arrives
    if (performance.now() - Math.max(waitStart, tiles.lastArrival) > 90000) startupFailed(new Error('Spawn street tiles could not be loaded'), 'load');
    await new Promise(resolve => setTimeout(resolve, 12));
  } while (true);
}
await prepareSpawnTiles();
// The pedestrian cast downloads alongside the boot load. It joins the crowd under the loading screen, so its
// shaders compile in the warm-up below. On a slow link the drive starts after a short wait and the cast joins
// later, dressing only people not drawn up close.
{
  // Once the game runs, their shaders and textures are made ready a little at a time before anybody is seen in them. All
  // at once at first sight they held up the first seconds of play on a slow link.
  let late = false;
  if (storyMode && window.__playAsked === 'story') storyAhead();
  const castReady = streamPedestrians((list) => late ? warmCast(list) : null).then(async (added) => {
    if (added) for (const p of [...crowd.people]) if (!p.av) { crowd.dress(p); if (late) await new Promise(requestAnimationFrame); }
    bootMark('cast');
    return added;
  }).catch((error) => { console.warn('[pedestrians]', error); return 0; });
  loadProgress(.965, 'Bringing the streets to life');
  // Interactive starts can continue with the base cast, but people who come during the first minute bring their shaders
  // with them: a moment more behind the loading screen costs less than that stutter. Deterministic
  // captures still wait for the full roster when the network is slow.
  const wait = Q.has('capture') ? 8000 : 2500;
  living?.dispatch.prepare();
  await Promise.race([castReady, new Promise(resolve => setTimeout(() => { late = true; resolve(); }, wait))]);
}
await picturesIn();
await world.groundReady;   // however long it takes: without its pictures all the ground is a plain grey
if (warming) {
  loadProgress(.97, 'Preparing the city');
  const interrupted = lost.then(() => true);
  await prewarm().catch(async (error) => {
    // Losing the context mid-compile throws from inside three. The restored context compiles on first draw.
    const gone = renderer.getContext().isContextLost() ? await interrupted : await Promise.race([interrupted, false]);
    if (!gone) startupFailed(error);
  });
  if (carProbe) {
    carProbe.attach(car);
    for (let face = 0; face < 6; face++) {
      carProbe.update(scene, .1);
      await new Promise(requestAnimationFrame);
    }
  }
  drawFrame(0);
}
for (const material of standIns.values()) material.dispose();   // the real ones hold the programs now
standIns.clear();
warmCast.play();
bootMark('prewarmed');
if (Q.has('capture') || Q.has('debug')) {
  // deterministic stepping for headless checks (?debug exposes the same handles during normal play)
  window.__step = (dt, keysDown = [], draw = true, present = true) => { keys.clear(); keysDown.forEach((c) => keys.add(c)); frameBudget.begin(0, Infinity);
    try { step(dt,draw,present); } finally { frameBudget.end(); }
  };
  window.__advance = advanceSimulation;
  window.__press = (c) => once.add(c);
  window.__game = { scene, shared, slim, living, get career(){return career;}, get car() { return car; }, get mode() { return mode; }, traffic, walker, world, weather, camS, camera, renderer, crowd, life, police, get hp() { return hp; }, set hp(v) { hp = v; }, interactions, get jack() { return interactions.active; }, get parked() { return parked; }, fullmap,
    // rx-light: headless camera checks (move the camera, refresh the shadow box, render with post)
    city, ENV, sun, post, sound, get story() { return story; }, playStory: (id, options) => startStory(id, options), get pacing() { return { limited, halfRate: beat.every > 1, every: beat.every, refresh, renderScale, budget: quality.budget }; },
    setSceneryFocus(point) {
      if (!Q.has('capture')) return;
      if (point) hideArms();
      captureFocus = point ? { ...point, vx: 0, vz: 0, speed: 0 } : null;
      car.group.visible = !point;
      car.setDriven(!point && mode === 'car');
    },
    draw() {
      if (captureFocus) {
        sky.position.copy(camera.position);
        updateSunShadow(captureFocus.x, captureFocus.y, captureFocus.z);
      }
      renderer.shadowMap.needsUpdate = true;
      drawFrame();
    },
    // one display frame of `seconds` through the real play path (blended poses, camera per frame)
    frame(seconds) { cameraInStep = false; drawFrame(seconds, advanceSimulation(seconds)); cameraInStep = Q.has('capture'); } };
}
// Behind the loading screen or the travel shade: build the houses around the player with the whole frame, then draw the
// view to every side once. What three.js uploads and links at first sight would otherwise stop the first seconds of play.
// `play` steps and draws the frames itself; without it the running loop does.
async function settle(limit, play = false) {
  if (Q.has('capture') || !world.houses) return;
  const { houses } = world, until = performance.now() + limit, nextFrame = () => new Promise(requestAnimationFrame);
  const tickOnce = () => { step(1 / 60, false); drawFrame(1 / 60); };   // one picture for a tick, as in play
  houses.rush = play ? 70 : 24;   // while loading, only this draws: fewer pictures of the half-built street
  // What still comes brings programs of its own. They are put together before anything is drawn with them.
  const draw = renderer.renderBufferDirect, together = play && shared && post;
  if (together) renderer.renderBufferDirect = function (eye, from, geometry, material, ...more) { if (from !== scene && !material.isMeshDepthMaterial) draw.call(this, eye, from, geometry, material, ...more); };
  try {
    let quiet = 0;
    do {
      await nextFrame();
      const begun = performance.now();
      if (play) { tickOnce(); traffic.crew.tailor(20); }
      quiet = houses.missing > 190 && !chunks.urgent && performance.now() - begun < 30 ? quiet + 1 : 0;
    } while (quiet < 6 && performance.now() < until && !contextLost);
    // The motorbike riders of the streamed people: who is not made here is made in the first seconds of play. Most of it is
    // waiting for the card to hand back a picture, so nothing is drawn meanwhile.
    while (play && traffic.crew.tailoring && performance.now() < until && !contextLost) { traffic.crew.tailor(20); await new Promise(resolve => setTimeout(resolve, 4)); }
    if (together) {
      renderer.renderBufferDirect = draw;
      const compiled = compileForScene(scene);
      askForPrograms();
      await shared.gather(breathe, true);
      await compiled;
    }
    const eye = camera.clone(), target = renderer.getRenderTarget();
    eye.far = 700; eye.updateProjectionMatrix();
    for (let side = 1; side < 6 && !contextLost; side++) {
      await nextFrame();
      eye.position.copy(camera.position);
      eye.rotation.set(0, camS.yaw + side * Math.PI / 3, 0, 'YXZ'); eye.updateMatrixWorld();
      renderer.setRenderTarget(post ? sceneTarget : null);
      try { renderer.render(scene, eye); } finally { renderer.setRenderTarget(target); }
    }
    for (let i = 0; play && i < 4; i++) { await nextFrame(); tickOnce(); }
  } finally { houses.rush = 0; renderer.renderBufferDirect = draw; }
}
let storySelected = false;
// From the title into the drive: down from the sky to the player (src/render/arrival.js). ?debug does without, ?debug&arrive does not.
function arrive() {
  if (!showTitle || storySelected || reducedMotion || Q.has('capture') || (Q.has('debug') && !Q.has('arrive'))) return;
  const card = document.getElementById('arrive'), actor = () => mode === 'foot' ? walker : car, skip = () => arrival?.skip(), signs = ['keydown', 'pointerdown', 'wheel'];
  const [place, clock] = card.children;
  place.textContent = document.getElementById('zone').textContent || LOC.name;
  clock.textContent = 'Patna, ' + document.getElementById('clockTime').textContent;
  arrival = createArrival({ camera, subject: actor, card, onEnd() {
    arrival = null; card.dataset.on = 'false'; setTimeout(() => card.remove(), 900);
    for (const sign of signs) removeEventListener(sign, skip, true);
    document.getElementById('hud').classList.toggle('hidden', !!story?.locksInput);
    touch.show(!story?.locksInput && !menu.open && !fullmap.open);
    camS.idle = 9; tellControls();
  } });
  for (const sign of signs) addEventListener(sign, skip, true);
  theme.end(arrival.seconds);
}
async function runOpening() {
  if (!showTitle) return;
  const loading = document.getElementById('loading');
  loading.dataset.choosing = 'true';
  startEl.classList.remove('hidden');
  const modes = document.getElementById('modes');
  const storyButton = document.getElementById('playStory');
  const resumeButton = document.getElementById('playCity');
  const entry = career?.entry;
  const compatible = !!entry && typeof career.enterStory === 'function';
  storyButton.hidden = !compatible || !storyMode;
  const storyWords = () => {
    const { story, detail } = career.entry;
    storyButton.querySelector('strong').textContent = story;
    storyButton.querySelector('small').textContent = detail;
  };
  if (compatible) { storyWords(); account.onChange(storyWords); }
  resumeButton.querySelector('strong').textContent = compatible ? entry.title : 'Play';
  await account.ready;   // whose save it is
  account.words();
  document.getElementById('titleSettings').hidden = false;
  const feedbackButton = document.getElementById('titleFeedback');
  feedbackButton.hidden = !account.online;
  account.onChange(() => { feedbackButton.hidden = !account.online; });
  feedbackButton.addEventListener('click', () => { if (!menu.open) { feedbackButton.dataset.open = 'true'; menu.toggle(true, 'feedback'); } });
  modes.hidden = false;
  await new Promise(resolve => {
    function choose(event) {
      const button = event.target.closest('button');
      if (!button || button.hidden || menu.open) return;
      if (button.id === 'titleSettings') return menu.toggle(true, true);
      if (button !== storyButton && button !== resumeButton) return;
      modes.removeEventListener('click', choose);
      window.__playAsked = button === storyButton ? 'story' : true;   // a start that crashes is tried again the same way (index.html)
      storySelected = storyMode && compatible && button === storyButton;
      if (storySelected) storyAhead();
      if (compatible && !storySelected) career.continueWorld();
      if (settings.sound) { if (!sound.on) sound.toggle(); else sound.wake(); }
      resolve();
    }
    modes.addEventListener('click', choose);
    if (window.__playAsked) (window.__playAsked === 'story' && !storyButton.hidden ? storyButton : resumeButton).click();   // Play was pressed while the game was loading (index.html)
    else if (!modes.contains(document.activeElement) && !document.querySelector('dialog[open]')) resumeButton.focus({ preventScroll: true });
  }).then(async () => {
    startEl.classList.add('hidden');
    delete loading.dataset.choosing;
    bootMark('chosen');
    window.__showSlides?.();
    // Build Junction behind the title loader, before the train starts moving.
    // Leave free roam and the checkpoints elsewhere on their usual streaming path.
    if (storySelected && atStation(career.state.run?.scene) && world.prepareStationSpawn && world.streetTiles) {
      loadProgress(.978, 'Preparing Patna Junction');
      const { cityTransform } = await import('./locations/patna-junction/geo.js');
      world.streetTiles.setCinematicLookahead([cityTransform.origin]);
      let deadline;
      try {
        await Promise.race([world.prepareStationSpawn(), new Promise(resolve => { deadline = setTimeout(resolve, 5500); })]);
      } catch (error) { console.warn('[story station]', error); }
      finally { clearTimeout(deadline); }
    }
    if (storySelected) career.enterStory();
    const actor = mode === 'foot' ? walker : car;
    for (const vehicle of traffic.near(actor.x, actor.z, 30)) traffic.hide(vehicle);
    camS.init = false;
    camS.yaw = (mode === 'foot' ? walker : car).yaw;
    updateCamera(.016);
    chunks.update(camera, 0);
    world.updateScenery(camera, 0, actor);
    await prepareSpawnTiles();
    clearInput();
  });
}
// ---------- story mode ----------
// What the story runtime may touch in the game (src/story/index.js createStory). Control changes go through
// these so the player's car, walker, HUD and camera stay consistent with the rest of this file.
let storyHome = null, storyFov = null;
const storyHandles = {
  scene, camera, world, traffic, crowd, walker, sound, hud, post, envCore, weather, sky, renderer, quality, fullmap, touch, police, life, canvas,
  query: Q, reducedMotion,
  get car() { return car; }, get mode() { return mode; }, get t() { return t; },
  get night() { return traffic.lights ?? traffic.night; },
  applyNight: () => applyNight(),
  syncEnv: () => envPanel.syncSliders(),
  updateSunShadow: (x, y, z) => updateSunShadow(x, y, z),
  // real lights a story scene may borrow: the lamp in the player's home first, then the street lamps
  lendLights: () => [...scene.children.filter(o => o.isPointLight && o.name === 'Home ceiling light'), ...lampLights.toReversed()],
  compile: (object) => compileForScene(object),
  // cutscene on: input released, HUD and touch controls away, the walker hidden; off: back to play
  cutscene(on) {
    clearInput();
    if (on) {
      if (document.pointerLockElement) document.exitPointerLock();
      storyFov ??= camera.fov;
      walker.group.visible = false;
      if (interactions.active) interactions.cancel();
    } else {
      walker.group.visible = mode === 'foot';
      if (storyFov != null) { camera.fov = storyFov; camera.updateProjectionMatrix(); storyFov = null; }
      touch.setMode(mode);
    }
    document.getElementById('hud').classList.toggle('hidden', on || !started);
    touch.show(!on && started && !menu.open && !fullmap.open);
  },
  // the player on foot at a pose (null: where the walker is, or beside the car when driving)
  toFoot(pose) {
    if (mode === 'car') {
      car.setDriven(false);
      Object.assign(car, { vx: 0, vz: 0, speed: 0, vf: 0 });
      pose ??= { x: car.x - Math.cos(car.yaw) * (car.dims.W / 2 + .6), z: car.z + Math.sin(car.yaw) * (car.dims.W / 2 + .6), yaw: car.yaw };
    }
    mode = 'foot';
    if (pose) {
      walker.x = pose.x; walker.z = pose.z;
      walker.y = pose.y ?? world.walkAt(pose.x, pose.z, walker.y);
      if (pose.yaw != null) walker.yaw = pose.yaw;
    }
    walker.vx = walker.vz = walker.vy = walker.speed = 0; walker.ground = true;
    walker.group.position.set(walker.x, walker.y, walker.z); walker.group.rotation.set(0, walker.yaw, 0);
    remember(walker);
    walker.group.visible = !story?.locksInput;
    touch.setMode(mode);
    camS.init = false;
  },
  // the player rides a story vehicle (a PlayerVehicle the story built); the own car is kept for later
  toVehicle(v) {
    if (!parked.includes(v)) parked.push(v);
    if (mode === 'car' && car !== v) car.setDriven(false);
    if (car !== v) { storyHome ??= car; car = v; }
    mode = 'car';
    v.setDriven(true);
    remember(v);
    walker.group.visible = false;
    touch.setMode(mode);
    camS.init = false;
  },
  // a story vehicle leaves the player's control (the story keeps and disposes it)
  releaseVehicle(v) {
    const i = parked.indexOf(v);
    if (i >= 0) parked.splice(i, 1);
    if (car === v) {
      v.setDriven(false);
      car = storyHome && parked.includes(storyHome) ? storyHome : parked[0] ?? storyHome;
      storyHome = null;
      mode = 'foot';
    }
  },
  resetCamera(yaw) {
    camS.gh = undefined; // discard ground height from the previous district
    camS.init = false; camS.uYaw = 0; camS.uPitch = 0; camS.idle = 9; camS.cine = null;
    if (yaw != null) camS.yaw = yaw;
  },
};
let storyFailed = false;
const startStory = (id, options) => openStory(id, options).catch((error) => { storyFailed = true; throw error; });
async function openStory(id, options = {}) {
  if (shortCity(Q)) {
    // Restore the original world before the career loads its saved scene.
    const url = new URL(location.href);
    url.searchParams.delete('scale');
    url.searchParams.set('autostart', '1');
    url.searchParams.set('enterChapter', '1');
    location.replace(url);
    return;
  }
  if (offline()) hud.toast('You’re offline. The story starts when you reconnect.', 6);
  const runtime = await importOnline(() => import('./story/index.js'));
  story ??= runtime.createStory(storyHandles);
  const chapter = typeof id === 'string' ? await runtime.loadChapter(id) : id;
  return story.play(chapter, options);
}
if (unified) career=createCareer({
  world, scene, traffic, fullmap, hud, police, env:envCore, original:startingCar,
  cinema:!reducedMotion, sync:()=>envPanel.syncSliders(),
  get car(){return car;}, get driving(){return mode==='car';},
  // Where the save puts the player: on their feet or at the wheel, with the vehicle they last drove.
  safePose() {
    if (wasted || interactions.active || garages?.busy || police?.level || police?.detained || story?.active) return null;
    const ride = savedRide();
    if (mode === 'car') return ride && { x: car.x, y: car.y, z: car.z, yaw: car.yaw, driving: true, ride };
    if (!walker.ground || tower?.airborne) return null;
    const { x, y, z, yaw } = walker;
    return { x, y, z, yaw, ...(ride && { ride }) };
  },
  resumeAt(pose) {
    const back = pose.ride && bringRide(pose.ride);
    if (pose.driving && back) storyHandles.toVehicle(car);
    else storyHandles.toFoot({ x: pose.x, z: pose.z, yaw: pose.yaw, y: world.walkAt(pose.x, pose.z, pose.y) });
  },
  get nearCar(){return Math.abs(walker.y-car.y)<3 && Math.hypot(walker.x-car.x,walker.z-car.z)<7;},
  repair:repairCurrent,assist:assistEngine,burning:()=>engineState(car,t)==='fire',
  get down(){return wasted>0;}, get busy(){return interactions.active;},
  allowed:()=>started&&!menu.open&&!fullmap.open&&!envPanel.open&&!interactions.active&&!wasted&&!police?.detained&&!story?.active,
  // story mode: story.play('arrival', { onDone, onScene, resume }) starts a chapter (src/story/index.js)
  story:{ play:(id,options)=>startStory(id,options), get active(){return !!story?.active;}, get current(){return story;} },
  pause(open){
    clearInput(); syncPause(); touch.show(!open);
    if(open && document.pointerLockElement) document.exitPointerLock();
  },
  replace(id,pose,service){
    const old=car, next=makeStartingCar(id,service);
    // Away from the current car, the new one is brought to the player.
    const here=mode==='car' || this.nearCar;
    const {x,y,z,yaw}=pose||(here ? old : walker);
    Object.assign(next,{x,y,z,yaw});
    if (!pose && mode==='car') Object.assign(next,{vx:old.vx,vz:old.vz,speed:old.speed,vf:old.vf});
    if (!pose && !placeSwap(next,old,here)) { next.dispose(); return null; }
    car=next;
    if (pose) camS.yaw=yaw;
    if (pose) for (const v of traffic.vehicles) if(Math.hypot(v.x-x,v.z-z)<12) traffic.hide(v);
    parked[parked.indexOf(old)]=car;
    old.npc?.avatar.dispose(); old.dispose();
    mode='car';walker.group.visible=false;
    car.setDriven(true);car.groundVisuals(world,true);car.render(0,traffic.lights??traffic.night);
    touch.setMode(mode);camS.init=false;
    return car;
  },
});
if (REAL) fullmap.travel = createFastTravel({
  world, traffic, hud, walker, camS, camera, remember, occupiedFor, env: envCore,
  get car() { return car; }, get mode() { return mode; },
  get wanted() { return !!(police?.level || police?.detained); },
  get mission() { return !!(story?.active || career?.state?.run); },
  get down() { return wasted > 0; },
  get airborne() { return mode === 'car' ? (car.rigid?.airTime ?? 0) > .1 : !walker.ground || !!tower?.airborne; },
  get occupied() { return !!(interactions.active || garages?.busy); },
  get wrecked() { return car.condition?.health === 0 || engineState(car, t) === 'fire'; },
  get paused() { return menu.open || !!career?.open || contextLost || document.hidden; },
  sync() { syncPause(); clearInput(); },
  // out of the hands of the police, on their feet at this place
  free(pose) { police.releaseAt = 0; police.clear(); storyHandles.toFoot(pose); },
  settle,
});
await runOpening();
readyDents(car, renderer);   // a crash in the first second of play costs no more than a later one
if (!Q.has('capture')) {
  loadProgress(.985, mode === 'foot' ? 'Entering Patna' : 'Starting the engine');
  step(1 / 60, !(shared && post && world.houses));   // settle() draws once the last programs are put together
  await settle(6000, true);
  await shared?.gather(breathe, true);
  await chunks.quietly(() => briefly(meetPrograms));
  watchPrograms(false);
  await new Promise(resolve => requestAnimationFrame(resolve));
  last = performance.now();
  requestAnimationFrame(frame);
}
endConnectionNote();
loadProgress(1, 'Ready');
bootMark('ready');
arrive();
if (unified || Q.has('autostart') || Q.has('capture')) begin();
// ?story=arrival[&scene=<id>] plays a chapter straight after loading (testing without the career screen)
if (Q.has('enterChapter') && !shortCity(Q) && !Q.has('story') && !Q.has('capture')) {
  const url = new URL(location.href);
  url.searchParams.delete('enterChapter');
  history.replaceState(history.state, '', url);
  career?.enterStory();
}
if (Q.has('story') && !Q.has('capture')) startStory(Q.get('story') || 'arrival', { from: Q.get('scene') || undefined }).catch(error => console.error('[story]', error));
// A story goes on from its own first picture: the free roam it starts out of is never seen.
if (storySelected && !story?.begun) {
  const patience = performance.now() + 30000;
  loadProgress(.99, 'Opening the scene');
  while (!story?.begun && !storyFailed && performance.now() < patience) await new Promise(resolve => setTimeout(resolve, 30));
  await new Promise(requestAnimationFrame);
}
if (Q.has('capture')) document.getElementById('loading')?.remove();
else fadeAway(document.getElementById('loading'), 800);
