// Makes the samples of synth.js away from the page. A context is only asked for its rate and for empty buffers there.
import { ambienceSamples } from './synth.js';

self.onmessage = ({ data: rate }) => {
  const channels = [];
  const context = { sampleRate: rate, createBuffer: (count, length, sampleRate) => {
    const data = Array.from({ length: count }, () => new Float32Array(length));
    channels.push(...data.map((d) => d.buffer));
    return { data, length, sampleRate, duration: length / sampleRate, getChannelData: (i) => data[i] };
  } };
  const strip = (it) => it.data ? { data: it.data, sampleRate: it.sampleRate } : Array.isArray(it) ? it.map(strip) : Object.fromEntries(Object.entries(it).map(([k, v]) => [k, strip(v)]));
  const samples = strip(ambienceSamples(context));
  self.postMessage(samples, channels);
};
self.postMessage('here');
