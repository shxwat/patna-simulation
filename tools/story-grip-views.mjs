import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const images = await page.evaluate(async () => {
    const T = await import('three');
    const { loadCast, spawnBody } = await import('/src/story/cast.js');
    const { Actor } = await import('/src/story/actors.js');
    const { makeProp } = await import('/src/story/props.js');
    await loadCast(['raghu', 'girl']);
    const r = new T.WebGLRenderer({ antialias: true }),
      c = new T.PerspectiveCamera(28, 1.5, 0.01, 10);
    r.setSize(480, 320);
    const shots = [];
    for (const name of ['paanipuriPlate', 'lift', 'roll', 'phone', 'chaiCup']) {
      const scene = new T.Scene();
      scene.background = new T.Color(0x889099);
      const light = new T.DirectionalLight(0xffeee0, 2);
      light.position.set(-3, 5, 4);
      scene.add(light, new T.HemisphereLight(0xffffff, 0xffeadf, 1.8));
      const body = spawnBody('raghu', scene),
        a = new Actor({ scene, groundAt: () => 0, task: (fn) => new Promise(fn), makeProp }, 'raghu', body);
      a.place([0, 0, 0]);
      const bag = ['lift', 'roll'].includes(name);
      let p;
      if (bag) {
        p = a.attach('suitcase', 'RightHand', { mount: name });
        a.attach('duffel', 'Spine2', { mount: 'shoulder' });
        a.moveTo([[0, 3]], { speed: name === 'lift' ? 0.65 : 1.4 });
      } else {
        body.play(name === 'phone' ? 'sitIdle' : 'idle', { fade: 0 });
        p = makeProp(name);
        body.attach(p);
        const girl = spawnBody('girl');
        girl.group.position.set(-0.16, 0, 0.7);
        girl.group.rotation.y = Math.PI;
        body.recipient = girl;
      }
      for (let i = 0; i < 68; i++)
        if (bag) a.update(1 / 60);
        else {
          body.update(1 / 60);
          body.recipient.update(1 / 60);
        }
      scene.updateMatrixWorld(true);
      const target = p.localToWorld(new T.Vector3(0, 0, bag ? p.userData.gripZ : 0));
      for (const off of [
        [0, 0.12, 0.83],
        [-0.6, 0.12, 0.25],
        [0.01, 0.65, 0.34],
      ]) {
        c.position.copy(target).add(new T.Vector3(...off));
        c.lookAt(target);
        r.render(scene, c);
        shots.push(r.domElement.toDataURL('image/jpeg', 0.95).split(',')[1]);
      }
    }
    return shots;
  });
  if (errors.length) throw Error(errors.join('\n'));
  fs.mkdirSync(process.argv[2], { recursive: true });
  images.forEach((data, i) =>
    fs.writeFileSync(process.argv[2] + '/' + String(i).padStart(2, '0') + '.jpg', Buffer.from(data, 'base64'))
  );
} finally {
  await browser.close();
}
