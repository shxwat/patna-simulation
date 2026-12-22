// Exercise the actual browser decoder, including a skip while a take is still loading.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  await page.mouse.click(5, 5);
  const report = await page.evaluate(async () => {
    const { takes, voiceFor } = await import('/src/story/voices.js');
    const { createStoryAudio } = await import('/src/story/audio.js');
    const ctx = new AudioContext();
    await ctx.resume();
    const audio = createStoryAudio({ on: true, ctx, master: ctx.createGain() });
    const check = (condition, message) => {
      if (!condition) throw new Error(message);
    };
    const ids = new Set();
    let sum = 0;
    for (const [id, who, text, duration] of takes) {
      check(voiceFor(who, text)?.id === id && !ids.has(id), id);
      ids.add(id);
      const data = await fetch('/assets/audio/story/' + id + '.ogg').then((r) => r.arrayBuffer());
      const b = await ctx.decodeAudioData(data);
      check(
        Math.abs(b.duration - duration) < 0.12 &&
          b.duration > 0.42 &&
          b.getChannelData(0).some((x) => Math.abs(x) > 0.1),
        id + ' ' + b.duration + ' ' + duration + ' ' + b.getChannelData(0).some((x) => Math.abs(x) > 0.1)
      );
      sum += b.duration;
    }
    const skipped = new AbortController();
    const late = audio.voice(takes[1][0], skipped.signal, () => {
      throw Error('late voice after skip');
    });
    skipped.abort();
    await late;
    check(!audio.stats.voices, 'stale voice');
    const next = new AbortController();
    let started = false;
    await audio.voice(takes[0][0], next.signal, (track) => {
      started = track.rate > 0 && track.pcm.length > 0;
      setTimeout(() => next.abort(), 60);
    });
    check(started && !audio.stats.voices, 'voice did not start and cleanly stop');
    // The original subtitle timeout would abort a late-starting recording.
    const { createStoryUI } = await import('/src/story/ui.js');
    const ui = createStoryUI();
    const shown = ui.say({ voice: true, text: 'Raghu', duration: .1 });
    shown.voiceStarted(.5);
    await new Promise(resolve => setTimeout(resolve, 180));
    check(ui.speaking, 'subtitle cut off the delayed voice');
    ui.advance();
    await shown;
    check(!ui.speaking, 'skip during a delayed line');
    ui.destroy();
    audio.dispose();
    await ctx.close();
    return [ids.size, Math.round(sum)];
  });
  assert.equal(report[0], 71);
  assert.deepEqual(errors, []);
  console.log(
    'PASS Hindi dialogue',
    report[0],
    'lines,',
    report[1],
    'seconds. Abort during fetch and playback passed.'
  );
} finally {
  await browser.close();
}
