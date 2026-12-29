// Downloads on a bad connection. One dropped or refused request must not end a visit that needs hundreds of
// them, so a failed download is asked for again a few times, and while the device is offline the next attempt
// waits for the connection. asset-cache.js applies this to every three.js loader; plain fetch() callers wrap
// themselves in retryLoad(). No imports: the build tools read modules that depend on this one in Node.

const WAITS = [400, 1200, 3000];     // ms before the 2nd, 3rd and 4th attempt
const OFFLINE_WAIT = 30000;          // an offline device gets this long per attempt before the failure surfaces

export const offline = () => navigator.onLine === false;
// Resolves when the browser reports a connection, or after `limit` ms
export function connection(limit = OFFLINE_WAIT) {
  if (!offline()) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => { clearTimeout(timer); removeEventListener('online', done); resolve(); };
    const timer = setTimeout(done, limit);
    addEventListener('online', done);
  });
}

// watchDownloads(fn): fn(true) when a download starts waiting for another attempt, fn(false) once none is
const watchers = new Set();
let waiting = 0;
export function watchDownloads(fn) { watchers.add(fn); return () => watchers.delete(fn); }
async function pause(ms) {
  if (!waiting++) for (const fn of watchers) fn(true);
  await new Promise((resolve) => setTimeout(resolve, ms));
  await connection();
  if (!--waiting) for (const fn of watchers) fn(false);
}

// A definite answer (404 and the like) stays an error; no answer, a cut transfer or a busy server is tried again.
function passing(error) {
  const status = error?.response?.status;
  return error?.name !== 'AbortError' && (!status || status >= 500 || status === 408 || status === 429);
}

export async function retryLoad(task) {
  for (let i = 0; ; i++) {
    try { return await task(); }
    catch (error) { if (i === WAITS.length || !passing(error)) throw error; }
    await pause(WAITS[i]);
  }
}

// importOnline(load), where load calls import(): code loaded during play. Browsers remember a failed import for the rest of
// the visit, so it cannot simply be asked for again: make sure the server answers before the only attempt.
export async function importOnline(load) {
  await retryLoad(async () => {
    const response = await fetch(import.meta.url, { method: 'HEAD', cache: 'no-store' });
    if (response.status >= 500) throw Object.assign(new Error('Could not load ' + response.url), { response });
  });
  return load();
}

function patch(Loader, describe, near) {
  const load = Loader.prototype.load;
  Loader.prototype.load = function (url, onLoad, onProgress, onError) {
    if (/^(data|blob):/.test(url)) return load.call(this, url, onLoad, onProgress, onError);
    let tries = 0;
    const attempt = () => {
      const result = load.call(this, (!tries && near?.(url)) || url, onLoad, onProgress, (event) => {
        const error = describe(event, url);
        if (tries < WAITS.length && passing(error)) pause(WAITS[tries++]).then(attempt);
        else if (onError) onError(error); else console.error(error);
      });
      if (near && !tries) globalThis.__watchImage?.(result, url);
      return result;
    };
    return attempt();
  };
}
export function retryLoaders({ FileLoader, ImageLoader }) {
  patch(FileLoader, (error) => error);
  // An <img> reports only an Event; give callers (and the failure screen) an error that names the file.
  patch(ImageLoader, (event, url) => event instanceof Error ? event : new Error('Could not load image ' + url),
    (url) => globalThis.__near?.(url));   // index.html: the nearer server, once; fetch() knows it by itself
}

// Images read back through a canvas must be CORS-clean on either host.
export function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => {
      if (image.src === url) reject(new Error('Could not load image ' + url));
      else image.src = url;
    };
    image.src = globalThis.__near?.(url) || url;
    globalThis.__watchImage?.(image, url);
  });
}
