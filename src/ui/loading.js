// The loading screen: a progress bar that only ever moves forward, and the failure panel.

// Returns progress(fraction, label): the bar fills to `fraction` (0..1) and shows `label` as the stage.
export function createLoadingBar() {
  const tip = document.getElementById('loadTip');
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch && tip) tip.textContent = 'Drag on the right to look around. Tap the camera button to change your view.';
  if (!touch && tip)
    fetch(new URL('../../assets/ui/loading/slides.json', import.meta.url))
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.tips?.length || !tip.isConnected) return;
        tip.textContent = data.tips[Math.floor(Math.random() * data.tips.length)];
      })
      .catch(() => {});
  const panel = document.getElementById('loading');
  const film = document.getElementById('loadFilm');
  // index.html starts the film before this module is there. It ends with the loading screen: at once when the menu or
  // an error takes over, and with the last frame left standing while the screen fades out over the game.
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
    const observer = new MutationObserver(() => {
      if (panel.dataset.failed || (panel.dataset.choosing && (cine.hidden || cine.dataset.mode !== 'gate'))) stop();
      else if (panel.dataset.leaving) {
        observer.disconnect();
        film.pause();
        setTimeout(stop, 1500);
      }
    });
    observer.observe(panel, { attributes: true });
    observer.observe(cine, { attributes: true });
    reduced.addEventListener('change', stop, { once: true });
    film.addEventListener('error', () => { if (film.error) stop(); });   // no error is left when the page has moved on to its other file
    if (film.error) stop();
  }
  const ui = { fill: document.getElementById('loadFill'), stage: document.getElementById('loadStage'), value: 0 };
  // note(text): a line about the connection in place of the stage, until note(null)
  let stage = ui.stage?.textContent, noted = null;
  const say = () => { const text = noted ?? stage; if (ui.stage?.isConnected && ui.stage.textContent !== text) ui.stage.textContent = text; };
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
