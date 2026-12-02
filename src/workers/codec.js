// Image encoders and the HEIC decoder, run off the main thread so the page stays responsive.
// Each codec is loaded the first time it is needed and comes from this site (no CDN).
// Messages: { id, op: 'encode', format, image: { data, width, height }, options } → { id, bytes }
//           { id, op: 'decodeHeic', bytes } → { id, image: { data, width, height } }
import { quantize } from '../lib/quantize.js';

const loaders = {
  jpeg: () => import('@jsquash/jpeg/encode.js'),
  webp: () => import('@jsquash/webp/encode.js'),
  avif: () => import('@jsquash/avif/encode.js'),
  png: () => import('@jsquash/oxipng/optimise.js'),
};
const loaded = {};
const codec = (f) => (loaded[f] ??= loaders[f]().then((m) => m.default));

async function encode(format, image, o = {}) {
  let img = new ImageData(new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.byteLength), image.width, image.height);
  const q = Math.max(1, Math.min(100, Math.round(Number(o.quality) || 80)));
  if (format === 'jpeg') return (await codec('jpeg'))(img, { quality: q });
  if (format === 'webp') return (await codec('webp'))(img, { quality: q, method: 4 });
  if (format === 'avif') return (await codec('avif'))(img, { quality: q, speed: Number(o.speed) || 6 });
  if (format === 'png') {
    if (o.reduceColors) {
      const r = quantize(img.data, img.width, img.height, { colors: Number(o.colors) || 256, dither: true });
      img = new ImageData(r.data, img.width, img.height);
    }
    return (await codec('png'))(img, { level: o.level ?? 2, optimiseAlpha: true });
  }
  throw new Error(`Unknown format ${format}`);
}

let heif;
async function decodeHeic(bytes) {
  // libheif (LGPL-3.0) is a separate file, downloaded only when a HEIC photo needs decoding.
  heif ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((m) => m.default());
  const lib = await heif;
  const decoder = new lib.HeifDecoder();
  const images = decoder.decode(new Uint8Array(bytes));
  if (!images || !images.length) throw new Error('This HEIC file could not be read.');
  const im = images[0];
  const width = im.get_width(), height = im.get_height();
  const data = new Uint8ClampedArray(width * height * 4);
  await new Promise((resolve, reject) => im.display({ data, width, height }, (r) => (r ? resolve() : reject(new Error('This HEIC file could not be decoded.')))));
  images.forEach((i) => i.free?.());
  return { data, width, height };
}

self.onmessage = async (e) => {
  const { id, op } = e.data;
  try {
    if (op === 'encode') {
      const out = new Uint8Array(await encode(e.data.format, e.data.image, e.data.options));
      self.postMessage({ id, bytes: out }, [out.buffer]);
    } else if (op === 'decodeHeic') {
      const image = await decodeHeic(e.data.bytes);
      self.postMessage({ id, image }, [image.data.buffer]);
    } else throw new Error(`Unknown job ${op}`);
  } catch (err) {
    self.postMessage({ id, error: String(err?.message || err) });
  }
};
