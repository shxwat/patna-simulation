import { layScans } from './scan-pixels.js';

self.onmessage = async ({ data }) => {
  try {
    const layers = await layScans(data);
    self.postMessage(layers, [layers.colour.buffer, layers.normal.buffer]);
  } catch (error) { self.postMessage({ error: String(error) }); }
};
self.postMessage('here');
