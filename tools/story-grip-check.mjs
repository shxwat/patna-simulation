// Inspect the actual skinned cast and props at close range without loading the city.
import { launch, openPage } from './headless.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const path = process.argv[2];
if (path) mkdirSync(path, { recursive: true });
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const { shots, stats } = await page.evaluate(async (capture) => {
    const T = await import('three'),
      { loadCast, spawnBody } = await import('/src/story/cast.js'),
      { makeProp } = await import('/src/story/props.js');
    await loadCast(['raghu', 'girl', 'mamaji']);
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(37, 1, 0.01, 10),
      r = capture ? new T.WebGLRenderer({ antialias: true }) : null;
    r?.setSize(360, 360);
    r?.setClearColor(0x999999);
    scene.add(new T.HemisphereLight(0xffffff, 0xffffff, 1.7));
    const sun = new T.DirectionalLight(0xffffff, 2);
    sun.position.set(3, 4, 5);
    scene.add(sun);
    const shots = {},
      stats = {};
    for (const [who, name] of [
      ['raghu', 'chaiCup'],
      ['mamaji', 'chaiCup'],
      ['raghu', 'phone'],
      ['girl', 'wave'],
      ['raghu', 'paanipuriPlate'],
      ['raghu', 'cigarette'],
    ]) {
      const a = spawnBody(who),
        g = spawnBody('girl'),
        p = name === 'wave' ? null : makeProp(name);
      scene.add(a.group);
      g.group.position.set(-0.16, 0, 0.7);
      g.group.rotation.y = Math.PI;
      g.group.updateMatrixWorld(true);
      a.play(name === 'phone' ? 'sitIdle' : 'idle', { fade: 0 });
      a.update(0.01);
      if (p) a.attach(p);
      else a.pose('wave', 1);
      a.recipient = g;
      if (name === 'chaiCup') a.sip(0.5);
      let worst = 0;
      for (let i = 1; i <= 210; i++) {
        a.update(1 / 60);
        g.update(1 / 60);
        a.group.updateMatrixWorld(true);
        if (name === 'chaiCup' && !(i % 5)) {
          const v = new T.Vector3();
          let n = 0;
          const names = {};
          for (const m of a.avatar.meshes)
            if (m.isSkinnedMesh)
              for (let j = 0; j < m.geometry.attributes.position.count; j++) {
                p.worldToLocal(m.localToWorld(m.getVertexPosition(j, v)));
                if (v.y > -0.029 && v.y < 0.03 && Math.hypot(v.x, v.z) < 0.027 + v.y * 0.19) {
                  n++;
                  const sk = m.geometry.getAttribute('skinIndex');
                  const bone = m.skeleton.bones[sk.getX(j)].name;
                  names[bone] = (names[bone] || 0) + 1;
                }
              }
          if (n > worst) stats[who + 'worst'] = [i, n, names];
          worst = Math.max(worst, n);
        }
        if (!capture || ![21, 83, 122].includes(i)) continue;
        const o = (
          name === 'paanipuriPlate' ? p.getObjectByName('filled puri') : p || a.bones.RightHandMiddle1
        ).getWorldPosition(new T.Vector3());
        cam.position.set(...(i === 83 ? [-0.35, 0.06, 0.22] : [0.16, 0.07, 0.38])).add(o);
        cam.lookAt(o);
        r.render(scene, cam);
        shots[who + '-' + name + '-' + i] = r.domElement.toDataURL('image/jpeg', 0.94).split(',')[1];
      }
      if (name === 'chaiCup') stats[who] = worst;
      scene.remove(a.group);
    }
    return { shots, stats };
  }, Boolean(path));
  console.log(stats);
  for (const who of ['raghu', 'mamaji']) assert.equal(stats[who], 0, who + ' fingers inside the cup');
  for (const [name, img] of Object.entries(shots))
    writeFileSync(path + '/' + name + '.jpg', Buffer.from(img, 'base64'));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
