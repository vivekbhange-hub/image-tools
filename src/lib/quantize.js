// Colour reduction for "Compress PNG": median cut down to at most N colours (RGBA), with optional
// Floyd-Steinberg dithering. With 256 colours or fewer, oxipng then stores the PNG as a palette image,
// which is usually far smaller. Pure function on RGBA pixel data.

export function quantize(data, width, height, { colors = 256, dither = true } = {}) {
  const n = width * height;
  // Collect distinct colours (by 5-bit-per-channel bucket to keep it fast) with counts.
  const buckets = new Map();
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const key = ((data[o] >> 3) << 15) | ((data[o + 1] >> 3) << 10) | ((data[o + 2] >> 3) << 5) | (data[o + 3] >> 3);
    const b = buckets.get(key);
    if (b) { b.r += data[o]; b.g += data[o + 1]; b.b += data[o + 2]; b.a += data[o + 3]; b.n++; }
    else buckets.set(key, { r: data[o], g: data[o + 1], b: data[o + 2], a: data[o + 3], n: 1 });
  }
  let boxes = [[...buckets.values()].map((c) => ({ r: c.r / c.n, g: c.g / c.n, b: c.b / c.n, a: c.a / c.n, n: c.n }))];
  if (boxes[0].length <= colors) return { data: new Uint8ClampedArray(data), palette: boxes[0].length };
  while (boxes.length < colors) {
    // Split the box with the largest weighted range.
    let bi = -1, best = -1, ch = 'r';
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (const c of ['r', 'g', 'b', 'a']) {
        let lo = 255, hi = 0, w = 0;
        for (const p of box) { if (p[c] < lo) lo = p[c]; if (p[c] > hi) hi = p[c]; w += p.n; }
        const score = (hi - lo) * Math.log2(w + 1);
        if (score > best) { best = score; bi = i; ch = c; }
      }
    });
    if (bi < 0 || best <= 0) break;
    const box = boxes[bi].sort((x, y) => x[ch] - y[ch]);
    const total = box.reduce((s, p) => s + p.n, 0);
    let acc = 0, cut = 1;
    for (let k = 0; k < box.length; k++) { acc += box[k].n; if (acc >= total / 2) { cut = Math.min(box.length - 1, Math.max(1, k + 1)); break; } }
    boxes.splice(bi, 1, box.slice(0, cut), box.slice(cut));
  }
  const palette = boxes.map((box) => {
    const w = box.reduce((s, p) => s + p.n, 0);
    const avg = (c) => Math.round(box.reduce((s, p) => s + p[c] * p.n, 0) / w);
    return [avg('r'), avg('g'), avg('b'), avg('a')];
  });
  const cache = new Map();
  const nearest = (r, g, b, a) => {
    const key = ((r >> 2) << 18) | ((g >> 2) << 12) | ((b >> 2) << 6) | (a >> 2);
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    let bi = 0, bd = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i];
      const d = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2 + (p[3] - a) ** 2 * 2;
      if (d < bd) { bd = d; bi = i; }
    }
    cache.set(key, bi);
    return bi;
  };
  const out = new Uint8ClampedArray(data.length);
  const err = dither ? new Float32Array(n * 4) : null;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x, o = i * 4;
      const px = [0, 1, 2, 3].map((c) => Math.max(0, Math.min(255, data[o + c] + (err ? err[o + c] : 0))));
      const p = palette[nearest(px[0] | 0, px[1] | 0, px[2] | 0, px[3] | 0)];
      out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2]; out[o + 3] = p[3];
      if (err) {
        for (let c = 0; c < 4; c++) {
          const e = px[c] - p[c];
          if (x + 1 < width) err[o + 4 + c] += (e * 7) / 16;
          if (y + 1 < height) {
            if (x > 0) err[o + (width - 1) * 4 + c] += (e * 3) / 16;
            err[o + width * 4 + c] += (e * 5) / 16;
            if (x + 1 < width) err[o + (width + 1) * 4 + c] += e / 16;
          }
        }
      }
    }
  }
  return { data: out, palette: palette.length };
}
