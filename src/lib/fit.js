// "Compress to 200 KB": find the best-looking output that fits under a target size.
// First the highest quality that fits at full size; if even a modest quality is too big, the image is
// made smaller step by step (dimensions scale with the square root of the size ratio) and the quality
// search runs again. Pure logic: encodeAt(scale, quality) is supplied by the caller and returns
// { size, ... } (anything else is passed back untouched), so it is tested in Node with a stub.
import { searchQuality } from './target.js';

/**
 * @param encodeAt (scale, quality|null) => Promise<{ size: number }>. quality is null for formats
 *   without a quality setting (PNG); then only the size is searched.
 * @param targetBytes the size to fit under.
 * @param opts.quality [min, max] quality range to search at each size, or null for PNG.
 * @param opts.lowestQuality last-resort quality at the smallest size before giving up.
 * @param opts.minScale smallest allowed scale (the caller keeps a sensible minimum side, e.g. 200 px).
 * @param opts.originalSize when the untouched original could be returned as-is (same format and size),
 *   pass its size: if it already fits, nothing is encoded.
 * @returns { result, scale, quality, fits, resized, keepOriginal }
 */
export async function fitToSize(encodeAt, targetBytes, { quality = [40, 92], lowestQuality = 10, minScale = 0.1, maxRounds = 6, originalSize = null } = {}) {
  if (originalSize != null && originalSize <= targetBytes) return { keepOriginal: true, fits: true, scale: 1, resized: false, size: originalSize };

  const cache = new Map();
  const at = async (scale, q) => {
    const key = `${scale}|${q}`;
    if (!cache.has(key)) cache.set(key, await encodeAt(scale, q));
    return cache.get(key);
  };
  let smallest = null;
  const consider = (r, scale, q) => { if (!smallest || r.size < smallest.result.size) smallest = { result: r, scale, quality: q }; };

  let scale = 1;
  for (let round = 0; round < maxRounds; round++) {
    if (quality) {
      const s = await searchQuality(async (q) => (await at(scale, q)).size, targetBytes, { min: quality[0], max: quality[1] });
      const r = await at(scale, s.quality);
      consider(r, scale, s.quality);
      if (s.fits) return { result: r, scale, quality: s.quality, fits: true, resized: scale < 1 };
    } else {
      const r = await at(scale, null);
      consider(r, scale, null);
      if (r.size <= targetBytes) return { result: r, scale, quality: null, fits: true, resized: scale < 1 };
    }
    if (scale <= minScale) break;
    // Area (and roughly bytes) scales with scale², so aim a little under the target.
    const size = smallest.result.size;
    let next = scale * Math.sqrt(targetBytes / size) * 0.92;
    if (next > scale * 0.95) next = scale * 0.85;
    scale = Math.max(minScale, next);
  }
  // Last resort: the lowest quality at the smallest size tried.
  if (quality && lowestQuality < quality[0]) {
    const r = await at(scale, lowestQuality);
    consider(r, scale, lowestQuality);
    if (r.size <= targetBytes) return { result: r, scale, quality: lowestQuality, fits: true, resized: scale < 1 };
  }
  return { ...smallest, fits: false, resized: smallest.scale < 1 };
}

/** "200", "200kb", "1.5 MB", "1mb" → bytes. Plain numbers are KB. Returns null for empty or invalid input. */
export function parseSize(value) {
  if (value === null || value === undefined) return null;
  const m = String(value).trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(kb|k|mb|m|b)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  const unit = m[2] || 'kb';
  return Math.round(unit.startsWith('m') ? n * 1024 * 1024 : unit === 'b' ? n : n * 1024);
}
