// Size maths for resize, crop and presets. Pure functions, tested in Node.

/** Millimetres at a print resolution to pixels: 35 mm at 300 DPI is 413 px. */
export const mmToPx = (mm, dpi = 300) => Math.round((Number(mm) / 25.4) * Number(dpi));

/** Social and print presets. `fit: 'cover'` crops to fill the exact size. */
export const PRESETS = {
  'instagram-post': { label: 'Instagram post (1080 × 1350)', width: 1080, height: 1350 },
  'instagram-square': { label: 'Instagram square (1080 × 1080)', width: 1080, height: 1080 },
  'instagram-story': { label: 'Instagram story (1080 × 1920)', width: 1080, height: 1920 },
  'youtube-thumbnail': { label: 'YouTube thumbnail (1280 × 720)', width: 1280, height: 720 },
  'linkedin-banner': { label: 'LinkedIn banner (1584 × 396)', width: 1584, height: 396 },
  'x-header': { label: 'X header (1500 × 500)', width: 1500, height: 500 },
  'og-image': { label: 'Link preview image (1200 × 630)', width: 1200, height: 630 },
  'passport-35x45': { label: 'Passport photo 35 × 45 mm at 300 DPI', width: mmToPx(35), height: mmToPx(45) },
};

const clampInt = (n) => Math.max(1, Math.round(n));

/**
 * Works out the output size.
 * mode: 'px' (width and/or height; one alone keeps the aspect ratio), 'percent', 'max' (longest side),
 *       'preset' (exact size from PRESETS, filled by cropping).
 * Never makes an image larger than it is unless allowUpscale is true.
 * Returns { width, height, crop } where crop is the source rectangle to use (for presets), or null.
 */
export function targetSize(src, opts = {}) {
  const { width: sw, height: sh } = src;
  const mode = opts.mode || 'max';
  const up = !!opts.allowUpscale;
  let w = sw, h = sh, crop = null;
  if (mode === 'percent') {
    const k = Math.max(1, Number(opts.percent) || 100) / 100;
    w = sw * k; h = sh * k;
  } else if (mode === 'px') {
    const W = Number(opts.width) || 0, H = Number(opts.height) || 0;
    if (W && H) { w = W; h = H; }
    else if (W) { w = W; h = (sh * W) / sw; }
    else if (H) { h = H; w = (sw * H) / sh; }
  } else if (mode === 'max') {
    const M = Number(opts.maxSide) || Math.max(sw, sh);
    const k = M / Math.max(sw, sh);
    w = sw * k; h = sh * k;
  } else if (mode === 'preset') {
    const p = PRESETS[opts.preset];
    if (!p) throw new Error(`Unknown preset ${opts.preset}`);
    w = p.width; h = p.height;
    crop = coverCrop(src, p.width / p.height);
    // A preset is an exact size: it may need to grow small images.
    return { width: p.width, height: p.height, crop, upscaled: p.width > crop.width || p.height > crop.height };
  }
  if (!up && (w > sw || h > sh)) {
    const k = Math.min(sw / w, sh / h);
    w *= k; h *= k;
  }
  return { width: clampInt(w), height: clampInt(h), crop, upscaled: w > sw + 0.5 || h > sh + 0.5 };
}

/** The largest centred rectangle with the given aspect ratio (width / height). */
export function coverCrop({ width, height }, aspect) {
  let cw = width, ch = width / aspect;
  if (ch > height) { ch = height; cw = height * aspect; }
  cw = Math.round(cw); ch = Math.round(ch);
  return { x: Math.round((width - cw) / 2), y: Math.round((height - ch) / 2), width: cw, height: ch };
}

/** Keeps a crop rectangle inside the image and at least 1 px, optionally locked to an aspect ratio. */
export function clampRect(r, img, aspect = 0) {
  let { x, y, width, height } = r;
  width = Math.max(1, Math.min(width, img.width));
  height = Math.max(1, Math.min(height, img.height));
  if (aspect) {
    if (width / height > aspect) width = height * aspect; else height = width / aspect;
  }
  x = Math.min(Math.max(0, x), img.width - width);
  y = Math.min(Math.max(0, y), img.height - height);
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
}

/** Size after rotating by a multiple of 90 degrees. */
export const rotatedSize = ({ width, height }, deg) => (((deg % 180) + 180) % 180 === 90 ? { width: height, height: width } : { width, height });
