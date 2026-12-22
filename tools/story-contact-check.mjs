// Check deformed vertices, not just joint centres, against the story props.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const metrics = await page.evaluate(async () => {
    const { loadCast, spawnBody } = await import('/src/story/cast.js');
    const { Actor } = await import('/src/story/actors.js');
    const { makeProp } = await import('/src/story/props.js');
    const { Vector3, Scene } = await import('three');
    await loadCast(['raghu', 'girl', 'mamaji']);
    const out = { phone: 0, paanipuriPlate: 0, wheel: 0, grip: 0, duffel: 0, minFace: Infinity };
    const v = new Vector3();
    function probe(body, prop, inside) {
      let count = 0;
      body.group.updateMatrixWorld(true);
      for (const m of body.avatar.meshes) {
        if (!m.isSkinnedMesh) continue;
        for (let j = 0; j < m.geometry.attributes.position.count; j++) {
          prop.worldToLocal(m.localToWorld(m.getVertexPosition(j, v)));
          if (inside(v)) count++;
        }
      }
      return count;
    }
    out.barDepth = out.barGap = out.plateGap = 0;
    function bar(body, prop) {
      let gap = Infinity;
      probe(body, prop, ({ x, y, z }) => {
        if (Math.abs(x) < .105) {
          const d = Math.hypot(y, z - prop.userData.gripZ);
          gap = Math.min(gap, d - .0105);
        }
        return false;
      });
      out.barDepth = Math.max(out.barDepth, -gap);
      out.barGap = Math.max(out.barGap, gap);
    }
    // Independent head-local measurement of Raghu's closed lip seam.
    const smoker = spawnBody('raghu'), cig = makeProp('cigarette');
    smoker.play('idle', { fade: 0 });
    smoker.attach(cig);
    const previous = new Vector3(), seam = new Vector3(.009, 0, .126);
    const pads = new Vector3(), middle = new Vector3(), contact = new Vector3();
    out.filterStep = out.lipError = out.gripSlip = out.shellGap = 0;
    out.neighbourClearance = Infinity;
    for (let i = 1; i <= 170; i++) {
      smoker.update(1 / 60);
      cig.getWorldPosition(v);
      if (i > 1) out.filterStep = Math.max(out.filterStep, v.distanceTo(previous));
      previous.copy(v);
      smoker.bones.RightHandIndex3.getWorldPosition(pads);
      pads.lerp(smoker.bones.RightHandMiddle3.getWorldPosition(middle), .5);
      cig.localToWorld(contact.set(0, 0, .034));
      out.gripSlip = Math.max(out.gripSlip, contact.distanceTo(pads));
      if (i >= 52 && i <= 120) {
        const head = smoker.bones.Head;
        head.worldToLocal(v).multiplyScalar(head.getWorldScale(new Vector3()).x);
        out.lipError = Math.max(out.lipError, v.distanceTo(seam));
      }
    }
    smoker.detach(cig);
    cig.userData.dispose();
    for (const name of ['phone', 'paanipuriPlate']) {
      const a = spawnBody('raghu'),
        girl = spawnBody('girl');
      girl.group.position.set(-0.16, 0, 0.7);
      girl.group.rotation.y = Math.PI;
      a.play(name === 'phone' ? 'sitIdle' : 'idle', { fade: 0 });
      const p = makeProp(name);
      a.attach(p);
      a.recipient = girl;
      for (let i = 1; i <= 195; i++) {
        if (i === 140 && name === 'phone') a.pose('lowerPhone', 1);
        a.update(1 / 60);
        girl.update(1 / 60);
        if (name === 'paanipuriPlate' && i <= 85) {
          const hand = a.bone('RightHand').getWorldPosition(v);
          out.pickupHeight = Math.max(out.pickupHeight ?? 0, p.worldToLocal(hand).y);
        }
        if (name === 'paanipuriPlate' && i >= 86 && i <= 152) {
          p.getObjectByName('filled puri').getWorldPosition(contact);
          for (const finger of ['Thumb', 'Index', 'Middle', 'Ring']) {
            a.bones['RightHand' + finger + '3'].getWorldPosition(pads);
            out.shellGap = Math.max(out.shellGap, pads.distanceTo(contact) - .024);
          }
          // Nearest spare puri under the outside fingers during pickup.
          for (const finger of ['Ring', 'Pinky']) {
            a.bones['RightHand' + finger + '3'].getWorldPosition(pads);
            p.worldToLocal(pads);
            const clearance = pads.distanceTo(middle.set(-.022, .016, .034)) - .023;
            out.neighbourClearance = Math.min(out.neighbourClearance, clearance);
          }
        }
        if (i % 3) continue;
        let gap = Infinity;
        out[name] += probe(a, p, ({ x, y, z }) => {
          if (name === 'phone') return Math.abs(x) < 0.036 && Math.abs(y) < 0.0775 && Math.abs(z) < 0.00425;
          const r = Math.hypot(x, z);
          if (r < .025 && y < 0) gap = Math.min(gap, -y - .0155);
          return r < 0.078 && Math.abs(y + 0.012 - 0.03 * ((r - 0.008) / 0.07) ** 2) < 0.003;
        });
        if (name === 'paanipuriPlate') out.plateGap = Math.max(out.plateGap, gap);
      }
    }
    const scene = new Scene();
    const story = { scene, groundAt: (x, z) => 0.04 * z, task: (fn) => new Promise(fn), makeProp };
    const a = new Actor(story, 'raghu', spawnBody('raghu', scene));
    a.place([0, 0, 0]);
    // The train has a 78 cm opening. Check the shell while it passes
    // through, then follow the grip as the case swings down onto the platform.
    const carried = a.attach('suitcase', 'RightHand', { mount: 'lift' });
    out.caseEdge = out.carryGrip = 0;
    a.moveTo([[0, .85], [0, 1.02], [0, 1.82]], { speed: .65, clip: 'walk' });
    for (let i = 0; i < 250; i++) {
      if (i === 190) carried.userData.lifting = false;
      a.update(1 / 60);
      if (i % 10 === 0) bar(a.body, carried);
      const [width] = carried.userData.size;
      if (i < 190) out.caseEdge = Math.max(out.caseEdge, Math.abs(carried.position.x) + width / 2);
      const grip = carried.localToWorld(v.set(0, 0, carried.userData.gripZ));
      out.carryGrip = Math.max(out.carryGrip,
        grip.distanceTo(a.body.bone('RightHandMiddle1').getWorldPosition(new Vector3())));
    }
    a.detach('suitcase');
    a.place([0, 0, 0]);
    const bag = a.attach('suitcase', 'RightHand', { mount: 'roll' });
    const duffel = a.attach('duffel', 'Spine2', { mount: 'shoulder' });
    a.moveTo(
      [
        [0, 3],
        [2, 3],
        [2, 6],
      ],
      { speed: 1.4 }
    );
    for (let i = 0; i < 420; i++) {
      a.update(1 / 60);
      if (i % 15 === 0) bar(a.body, bag);
      const axle = bag.localToWorld(v.set(0, -1.075, -0.09));
      out.wheel = Math.max(out.wheel, Math.abs(axle.y - 0.025 - story.groundAt(axle.x, axle.z)));
      const grip = bag.localToWorld(v.set(0, 0, -0.105));
      out.grip = Math.max(
        out.grip,
        grip.distanceTo(a.body.bone('RightHandMiddle1').getWorldPosition(new Vector3()))
      );
      if (i % 6 === 0)
        out.duffel += probe(
          a.body,
          duffel,
          ({ x, y, z }) => Math.hypot(Math.max(0, Math.abs(x) - 0.13), y + 0.22, z / 0.85) < 0.143 && y > -0.31
        );
    }
    a.detach('suitcase');
    a.detach('duffel');
    const m = new Actor(story, 'mamaji', spawnBody('mamaji', scene));
    // Measure actual shoe and head surfaces on the flat Digha courtyard.
    story.groundAt = () => 0;
    m.place([0, 0, .895], { yaw: Math.PI });
    a.place([0, 0, 0], { yaw: 0 });
    m.play('idle');
    m.pose('lookDown', .75);
    a.play('crouch');
    a.pose('pranam', 1);
    out.shoeGap = 0;
    out.headSpace = Infinity;
    function surface(actor, low, high) {
      const vertices = [];
      probe(actor.body, scene, point => {
        if (point.z > .53 && point.y >= low && point.y < high) vertices.push(point.clone());
        return false;
      });
      return vertices;
    }
    function closest(from, to) {
      let min = Infinity;
      for (const p of from) for (const q of to) min = Math.min(min, p.distanceToSquared(q));
      return Math.sqrt(min);
    }
    for (let i = 0; i < 130; i++) {
      a.update(1 / 60);
      m.update(1 / 60);
      if (i < 65 || i % 22) continue;
      const shoes = surface(m, 0, .15);
      const hands = surface(a, 0, .15);
      for (const sign of [-1, 1]) {
        const gap = closest(hands.filter(p => p.x * sign > 0), shoes);
        out.shoeGap = Math.max(out.shoeGap, gap);
      }
      const gap = closest(surface(a, .38, .83), surface(m, .38, .83));
      if (!Number.isFinite(gap)) throw Error('Missing pranam contact samples');
      out.headSpace = Math.min(out.headSpace, gap);
    }
    a.pose('pranam', 0);
    m.pose('lookDown', 0);
    a.play('idle');
    for (let i = 0; i < 90; i++) {
      a.update(1 / 60);
      m.update(1 / 60);
    }
    // Match the approach in chapter1.js. An idle pair placed chest-to-chest
    // would skip the head turn and opening of both arms before the step.
    for (const actor of [a, m]) actor.pose('hug', .65);
    for (let i = 0; i < 225; i++) {
      if (i === 23) a.moveTo([-.035, 0, .895 - .30], { speed: .62, keepFacing: true });
      if (i === 81) a.pose('hug', 1);
      if (i === 90) m.pose('hug', 1);
      a.update(1 / 60);
      m.update(1 / 60);
      const head = (actor) => actor.body.bone('Head').getWorldPosition(new Vector3());
      out.minFace = Math.min(out.minFace, head(a).distanceTo(head(m)));
    }
    return out;
  });
  console.log(metrics);
  assert.ok(metrics.lipError < .003, 'Filter must meet the lip seam');
  assert.ok(metrics.gripSlip < .002, 'Cigarette must stay between the pads throughout the lift and return');
  assert.ok(metrics.shellGap < .014, 'Keep the thumb and three fingertips on the rising puri');
  assert.ok(metrics.neighbourClearance > .01, 'Outer fingers must clear the spare puri');
  assert.ok(metrics.filterStep < .035, 'No jump from hand to face');
  assert.equal(metrics.phone, 0);
  assert.equal(metrics.paanipuriPlate, 0);
  assert.ok(metrics.plateGap < .003, 'Bowl base must stay supported by the palm');
  assert.ok(metrics.barGap < .003, 'Fingers must reach the trolley grip');
  assert.ok(metrics.barDepth < .001, 'Trolley grip must sit inside the curled fingers');
  assert.ok(metrics.pickupHeight < .2, 'Avoid a high windup before picking up the puri');
  assert.ok(metrics.caseEdge < .39);
  assert.ok(metrics.carryGrip < .055);
  assert.ok(metrics.wheel < 0.001);
  assert.ok(metrics.grip < 0.055);
  assert.equal(metrics.duffel, 0);
  assert.ok(metrics.shoeGap < .035, 'Both hands must reach the shoes');
  assert.ok(metrics.headSpace > .01, 'Forehead must clear knees');
  assert.ok(metrics.minFace > 0.24);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
