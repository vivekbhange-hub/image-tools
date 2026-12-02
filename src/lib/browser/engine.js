// Decoding, drawing and the codec worker. Browser only.
import { sniff } from '../metadata.js';
import { UserError } from '../errors.js';

// ---- the codec worker ------------------------------------------------------
let worker = null, seq = 0;
const pending = new Map();
function getWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('../../workers/codec.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const job = pending.get(e.data.id);
    if (!job) return;
    pending.delete(e.data.id);
    if (e.data.error) job.reject(new UserError(e.data.error)); else job.resolve(e.data);
  };
  worker.onerror = (e) => {
    for (const job of pending.values()) job.reject(new Error(`The image encoder stopped (${e.message || 'out of memory?'}). Try a smaller image.`));
    pending.clear();
    worker.terminate();
    worker = null;
  };
  return worker;
}
function call(msg, transfer = []) {
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, ...msg }, transfer);
  });
}

const MIME = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif', heic: 'image/heic', gif: 'image/gif', bmp: 'image/bmp' };
export const isImageFile = (f) => f.type.startsWith('image/') || /\.(heic|heif|avif|webp|jpe?g|png|gif|bmp)$/i.test(f.name);

/** Reads a file and decodes it, the right way up. HEIC falls back to libheif where the browser cannot. */
export async function loadImage(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes) || (/\.(heic|heif)$/i.test(file.name) ? 'heic' : null);
  let bitmap;
  try {
    bitmap = await createImageBitmap(new Blob([bytes], { type: MIME[kind] || file.type }), { imageOrientation: 'from-image' });
  } catch {
    if (kind !== 'heic') throw new UserError(`${file.name} is not an image this browser can open.`);
    const copy = bytes.slice();
    const { image } = await call({ op: 'decodeHeic', bytes: copy.buffer }, [copy.buffer]);
    bitmap = await createImageBitmap(new ImageData(image.data, image.width, image.height));
  }
  return { name: file.name, size: file.size, bytes, kind, bitmap, width: bitmap.width, height: bitmap.height };
}

const canvas = (w, h) => {
  const c = new OffscreenCanvas(w, h);
  return [c, c.getContext('2d', { willReadFrequently: false })];
};

/** Scales a source rectangle down in halving steps for a sharp, smooth result. */
function scaled(bitmap, crop, w, h) {
  let src = bitmap, sx = crop.x, sy = crop.y, sw = crop.width, sh = crop.height;
  while (sw / 2 >= w * 1.0001 && sh / 2 >= h * 1.0001) {
    const nw = Math.max(w, Math.round(sw / 2)), nh = Math.max(h, Math.round(sh / 2));
    const [c, ctx] = canvas(nw, nh);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, sx, sy, sw, sh, 0, 0, nw, nh);
    src = c; sx = 0; sy = 0; sw = nw; sh = nh;
  }
  const [c, ctx] = canvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}

/**
 * Draws the image: optional crop (source pixels), size (before rotation), rotation (0/90/180/270),
 * flips, and a background colour for formats without transparency. Returns ImageData.
 */
export function render(img, { crop = null, width, height, rotate = 0, flipH = false, flipV = false, background = null } = {}) {
  const c0 = crop || { x: 0, y: 0, width: img.width, height: img.height };
  const w = Math.max(1, Math.round(width || c0.width)), h = Math.max(1, Math.round(height || c0.height));
  if (w * h > 268e6) throw new UserError('That image is too large for this browser to work with. Try a smaller size.');
  const base = scaled(img.bitmap, c0, w, h);
  const r = ((Number(rotate) % 360) + 360) % 360;
  const swap = r === 90 || r === 270;
  const ow = swap ? h : w, oh = swap ? w : h;
  const [out, ctx] = canvas(ow, oh);
  if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, ow, oh); }
  ctx.translate(ow / 2, oh / 2);
  ctx.rotate((r * Math.PI) / 180);
  ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
  ctx.drawImage(base, -w / 2, -h / 2);
  return ctx.getImageData(0, 0, ow, oh);
}

/** Encodes ImageData in the worker. The pixels are copied, so the same ImageData can be encoded again. */
export async function encode(imageData, format, options = {}) {
  const data = new Uint8ClampedArray(imageData.data);
  const { bytes } = await call({ op: 'encode', format, image: { data, width: imageData.width, height: imageData.height }, options }, [data.buffer]);
  return bytes;
}

/** True when any pixel is not fully opaque (sampled, so it stays fast on large images). */
export function hasAlpha(imageData) {
  const d = imageData.data;
  const step = Math.max(4, Math.floor(d.length / 4 / 200000) * 4);
  for (let i = 3; i < d.length; i += step) if (d[i] < 255) return true;
  return false;
}
