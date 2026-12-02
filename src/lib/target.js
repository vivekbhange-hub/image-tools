// "Compress to a target size": find the highest quality whose output fits under the target.
// encodeAt(quality) → Promise<number of bytes> (or { size }). Quality runs from min to max (0-100).

export async function searchQuality(encodeAt, targetBytes, { min = 5, max = 95, steps = 7 } = {}) {
  const sizeOf = async (q) => { const r = await encodeAt(q); return typeof r === 'number' ? r : r.size; };
  let lo = min, hi = max, best = null;
  // Fast path: the best quality already fits.
  const top = await sizeOf(hi);
  if (top <= targetBytes) return { quality: hi, size: top, fits: true };
  const bottom = await sizeOf(lo);
  if (bottom > targetBytes) return { quality: lo, size: bottom, fits: false };
  best = { quality: lo, size: bottom, fits: true };
  for (let i = 0; i < steps && hi - lo > 1; i++) {
    const mid = Math.round((lo + hi) / 2);
    const s = await sizeOf(mid);
    if (s <= targetBytes) { best = { quality: mid, size: s, fits: true }; lo = mid; } else hi = mid;
  }
  return best;
}
