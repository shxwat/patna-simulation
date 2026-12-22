// Sample the actual story skeletons without loading the city or advancing the chapter.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const samples = await page.evaluate(async () => {
    const { loadCast, spawnBody, unloadCast } = await import('/src/story/cast.js');
    const { makeProp } = await import('/src/story/props.js');
    const { Vector3 } = await import('three');
    const ids = ['raghu', 'mamaji', 'girl', 'autoDriver'];
    await loadCast(ids);
    const results = [];
    for (const id of ids) {
      const actor = spawnBody(id);
      const at = (obj) => obj.getWorldPosition(new Vector3());
      const tick = (n) => {
        for (let i = 0; i < n; i++) actor.update(1 / 60);
        actor.group.updateMatrixWorld(true);
      };
      const first = actor.speak('mmm', 1);
      const second = actor.speak('aa...mmm', 1);
      first();
      tick(9);
      const open = actor.avatar.acting.x;
      tick(38);
      const closed = actor.avatar.acting.x;
      second();
      actor.pose('shock', 1);
      tick(25);
      const brow = actor.avatar.acting.z;
      actor.pose('shock', 0);
      const result = { id, open, closed, brow, material: actor.avatar.eyeMaterial.name };
      if (id === 'raghu' || id === 'mamaji') {
        actor.pose('prayer', 1);
        actor.pose('lookDown', 0.38);
        tick(90);
        const left = at(actor.bone('LeftHandMiddle3'));
        const right = at(actor.bone('RightHandMiddle3'));
        result.prayerGap = left.distanceTo(right);
        result.prayerHeight = Math.min(left.y, right.y) - at(actor.bone('Spine2')).y;
        actor.pose('prayer', 0);
        actor.pose('lookDown', 0);
        tick(60);
        const cup = makeProp('chaiCup');
        actor.attach(cup);
        actor.sip(0.25);
        tick(107);
        result.sip = at(cup).distanceTo(at(actor.bone('Head')));
        result.grip = at(cup).distanceTo(at(actor.bone('RightHandIndex3')));
        tick(100);
        result.rest = at(cup).distanceTo(at(actor.bone('Head')));
        actor.detach(cup);
        cup.userData.dispose();
        if (actor.handPose || cup.parent) throw Error('Stale cup pose');
      }
      if (id === 'raghu') {
        actor.play('sitIdle', { fade: 0 });
        const phone = makeProp('phone');
        actor.attach(phone);
        tick(80);
        const eye = at(actor.bone('Head'));
        result.screen = phone.getWorldDirection(new Vector3()).dot(eye.sub(at(phone)).normalize());
        result.phoneGrip = at(phone).distanceTo(at(actor.bone('RightHandIndex3')));
        actor.detach(phone);
        phone.userData.dispose();
        // A clamped nod at the station must not keep blending into the bow.
        actor.play('yes', { loop: false, fade: .2 });
        tick(360);
        actor.play('idle');
        tick(60);
        actor.play('crouch', { fade: .25 });
        actor.pose('pranam', 1);
        tick(70);
        // Mamaji faces Raghu 89.5 cm ahead. Aim for the top of each shoe.
        result.bow = Math.max(
          ...['Left', 'Right'].map((side, i) =>
            at(actor.bone(side + 'HandIndex3')).distanceTo(new Vector3(i ? -0.19 : 0.19, 0.08, 0.79))
          )
        );
        actor.pose('pranam', 0);
        actor.play('idle', { fade: 0 });
        actor.pose('hug', 1);
        tick(70);
        result.hug = at(actor.bone('Head')).x;
        // The partner's root is 3.5 cm off centre and 30 cm forward.
        const sides = ['Left', 'Right'];
        result.elbowSpace = Math.min(...sides.map(side => Math.abs(at(actor.bone(side + 'ForeArm')).x - .035)));
        result.back = Math.min(...sides.map(side => at(actor.bone(side + 'HandMiddle3')).z));
        result.wrap = Math.min(...['Left', 'Right'].map((side) => at(actor.bone(side + 'Hand')).z));
      }
      results.push(result);
      actor.dispose();
    }
    await unloadCast();
    return results;
  });
  console.table(samples);
  for (const s of samples) {
    assert.ok(s.open > 0.55 && s.closed < 0.05 && s.brow > 0.8, s.id);
    if (s.sip !== undefined) {
      assert.ok(s.prayerGap > 0.009 && s.prayerGap < 0.025 && s.prayerHeight > 0.1, s.id + ' prayer pose');
      assert.ok(s.sip < 0.23 && s.sip > 0.11 && s.grip < 0.09 && s.rest > 0.35, s.id);
    }
    if (s.screen !== undefined) {
      assert.ok(s.screen > 0.87 && s.phoneGrip < 0.08);
      assert.ok(s.bow < 0.075, 'Both fingertips should reach the shoes');
      assert.ok(s.elbowSpace > .24 && s.back > .38 && s.back < .5, 'Elbows outside shoulders, fingers behind the back');
      assert.ok(s.hug < -0.055 && s.wrap > 0.34, 'Head must lean aside as arms wrap behind partner');
    }
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
