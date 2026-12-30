import { packAtlas } from './atlas-pack.js';

self.onmessage = ({ data }) => {
  try {
    const packed = packAtlas(data);
    self.postMessage(packed, Object.values(packed).map((picture) => picture.data.buffer));
  } catch (error) { self.postMessage({ error: String(error) }); }
};
self.postMessage('here');
