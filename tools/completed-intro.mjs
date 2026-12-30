// World-only browser checks start from an existing post-chapter save.
import { fresh, saveKey } from '../src/gameplay/career-save.js';

export async function seedCompletedIntro(context, freePose, once = false) {
  const save = { ...fresh(), chapter: 1, act1Complete: true, records: { arrival: { wins: 1, time: 300, grade: 'S' } }, freePose };
  await context.addInitScript(([key, json, once]) => {
    if (once && localStorage.getItem('seeded')) return;
    localStorage.setItem(key, json);
    if (once) localStorage.setItem('seeded', '1');
  }, [saveKey, JSON.stringify(save), once]);
}
