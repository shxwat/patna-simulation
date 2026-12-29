// Lays the pictures of the surface scans into the layers of two texture arrays, and measures each layer's mean colour in
// linear light. Millions of numbers: scan-worker.js does it beside the page, the page itself only where that fails.
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

// files: three pictures (Blobs) per layer. ground: colour, normal, height; the mean is taken from every seventh pixel.
// houses: colour, normal, occlusion + roughness; the mean is taken from all.
export async function layScans({ kind, size, files, raw }) {
  const layers = files.length / 3, bytes = size * size * 4;
  const colour = new Uint8Array(bytes * layers), normal = new Uint8Array(bytes * layers), means = [];
  const LUT = new Float32Array(256).map((_, i) => lin(i));
  const canvas = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: size, height: size }) : new OffscreenCanvas(size, size);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  const read = async (file) => {
    const picture = await createImageBitmap(file, raw ? { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } : undefined);
    pen.clearRect(0, 0, size, size); pen.drawImage(picture, 0, 0, size, size); picture.close?.();
    return pen.getImageData(0, 0, size, size).data;
  };
  for (let l = 0; l < layers; l++) {
    const c = await read(files[l * 3]), n = await read(files[l * 3 + 1]), x = await read(files[l * 3 + 2]);
    const o = l * bytes, houses = kind === 'houses', step = houses ? 4 : 28;
    for (let i = 0; i < bytes; i += 4) {
      colour[o + i] = c[i]; colour[o + i + 1] = c[i + 1]; colour[o + i + 2] = c[i + 2]; colour[o + i + 3] = x[houses ? i + 1 : i];
      normal[o + i] = n[i]; normal[o + i + 1] = n[i + 1]; normal[o + i + 2] = n[i + 2]; normal[o + i + 3] = houses ? x[i] : 255;
    }
    let r = 0, g = 0, b = 0, count = 0;
    for (let i = 0; i < bytes; i += step) { r += LUT[c[i]]; g += LUT[c[i + 1]]; b += LUT[c[i + 2]]; count++; }
    means.push([r / count, g / count, b / count]);
  }
  return { colour, normal, means };
}

export function scanLayers(job) {
  return new Promise((resolve, reject) => {
    const here = () => layScans(job).then(resolve, reject);
    let worker;
    try { worker = new Worker(new URL('./scan-worker.js', import.meta.url), { type: 'module' }); } catch { here(); return; }
    worker.onmessage = ({ data }) => { worker.terminate(); if (data.error) here(); else resolve(data); };
    worker.onerror = (event) => { event.preventDefault?.(); worker.terminate(); here(); };
    worker.postMessage(job);
  });
}
