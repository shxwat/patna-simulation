// The loading screen: the film behind the title, the tips under the slides (index.html), a progress bar that only ever
// moves forward, and the failure panel.

// Returns progress(fraction, label): the bar fills to `fraction` (0..1). `label` names the stage for screen readers and the
// checks; the player sees the figure and the tip, no list of chores (loading.css).
export function createLoadingBar() {
  const tip = document.getElementById('loadTip');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (tip)
    fetch(new URL('../../assets/ui/loading/slides.json', import.meta.url))
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const tips = data?.[touch ? 'touchTips' : 'tips'];
        if (!tips?.length) return;
        let at = Math.floor(Math.random() * tips.length);
        const next = () => { if (!tip.isConnected) clearInterval(turn); else tip.textContent = tips[at++ % tips.length]; };
        const turn = setInterval(next, 7000);   // as long as a slide stands
        next();
      })
      .catch(() => {});
  const panel = document.getElementById('loading');
  const film = document.getElementById('loadFilm');
  // index.html starts the film before this module is there. It runs behind the title and ends when Play brings the
  // slides, when the opening cinematic begins, or with an error.
  if (film?.hasAttribute('src')) {
    const cine = document.getElementById('cinematic');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const stop = () => {
      if (!film.hasAttribute('src')) return;
      observer.disconnect();
      reduced.removeEventListener('change', stop);
      film.pause();
      film.removeAttribute('src');
      film.load();
      film.remove();
    };
    const look = () => {
      if (panel.dataset.failed || (!cine.hidden && cine.dataset.mode !== 'gate')) stop();
      else if (panel.dataset.entering || panel.dataset.leaving) { observer.disconnect(); setTimeout(stop, 1200); }   // under the first slide
    };
    const observer = new MutationObserver(look);
    observer.observe(panel, { attributes: true });
    observer.observe(cine, { attributes: true });
    reduced.addEventListener('change', stop, { once: true });
    film.addEventListener('error', () => { if (film.error) stop(); });   // no error is left when the page has moved on to its other file
    if (film.error) stop(); else look();
  }
  const ui = { fill: document.getElementById('loadFill'), stage: document.getElementById('loadStage'), value: 0 };
  // note(text): a line about the connection, which does stand on the screen, until note(null)
  let stage = ui.stage?.textContent, noted = null;
  const say = () => { const text = noted ?? stage; ui.stage?.toggleAttribute('data-note', noted !== null); if (ui.stage?.isConnected && ui.stage.textContent !== text) ui.stage.textContent = text; };
  loadProgress.note = (text) => { noted = text; say(); };
  return loadProgress;
  function loadProgress(fraction, label) {
    if (!panel?.isConnected || !Number.isFinite(fraction) || fraction < ui.value) return;
    ui.value = Math.max(ui.value, Math.min(1, fraction));
    if (ui.fill?.isConnected) ui.fill.style.transform = `scaleX(${ui.value.toFixed(3)})`;
    const percent = document.getElementById('loadPercent');
    const shown = Math.floor(ui.value * 100);
    if (percent && percent.textContent !== shown + '%') {
      percent.textContent = shown + '%';
      ui.fill.parentElement.setAttribute('aria-valuenow', shown);
    }
    if (label) stage = label;
    say();
  }
}

// Startup could not finish. The page shell (index.html) shows the message: a download problem, an
// unsupported GPU, or a crash; without the shell, the loading panel offers a retry. Always rethrows.
export function startupFailed(error, kind) {
  if (window.__gpFatal) {
    window.__gpFatal(
      error,
      typeof kind === 'string'
        ? kind
        : /fetch|load|network|import|404|decod|missing|texture/i.test(String(error?.message ?? error))
          ? 'load'
          : 'crash',
    );
    throw error;
  }
  const loading = document.getElementById('loading');
  if (loading) {
    loading.dataset.failed = 'true';
    const panel = document.createElement('div');
    const message = document.createElement('p'),
      retry = document.createElement('button');
    message.textContent = 'Couldn\u2019t load Patna Simulation.';
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => location.reload(), { once: true });
    panel.append(message, retry);
    loading.replaceChildren(panel);
  }
  throw error;
}
