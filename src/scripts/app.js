// Browser glue for every tool page. Images are read from the device, processed in memory (heavy
// encoding happens in a Web Worker) and offered back as downloads. Nothing is sent anywhere.
import { loadImage, render, encode, hasAlpha, isImageFile } from '../lib/browser/engine.js';
import { targetSize, coverCrop, clampRect } from '../lib/sizing.js';
import { fitToSize } from '../lib/fit.js';
import { buildIco, MANIFEST, FAVICON_HTML } from '../lib/ico.js';
import { stripMetadata, sniff } from '../lib/metadata.js';
import { FORMATS, outName, uniqueNames, formatBytes, baseName } from '../lib/names.js';
import { UserError } from '../lib/errors.js';

const root = document.querySelector('[data-tool]');
if (root) init(root);

function init(root) {
  const cfg = JSON.parse(root.dataset.config);
  const $ = (s) => root.querySelector(s);
  const input = $('#file'), drop = $('[data-drop]'), list = $('[data-files]'), panel = $('[data-panel]');
  const form = $('[data-opts]'), runBtn = $('[data-run]'), statusEl = $('[data-status]'), results = $('[data-results]');
  const announcer = $('[data-announce]');
  let items = [], urls = [], busy = false, seq = 0;
  const crop = cfg.op === 'crop' ? cropper(root) : null;

  const announce = (msg) => { announcer.textContent = ''; setTimeout(() => { announcer.textContent = msg; }, 150); };
  const setStatus = (msg, kind = '') => { statusEl.textContent = msg; statusEl.dataset.kind = kind; };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const track = (u) => { urls.push(u); return u; };

  // ---- choosing images ------------------------------------------------------
  function addFiles(fileList) {
    const all = [...fileList];
    const good = all.filter(isImageFile);
    if (!good.length) { setStatus('Those are not images this tool can use.', 'error'); return; }
    const fresh = good.map((file) => ({ id: ++seq, file, thumb: track(URL.createObjectURL(file)) }));
    items = cfg.multiple ? items.concat(fresh) : fresh.slice(0, 1);
    const skipped = all.length - good.length;
    setStatus(skipped ? `${skipped} file${skipped > 1 ? 's were' : ' was'} skipped because ${skipped > 1 ? 'they are' : 'it is'} not an image.` : '');
    clearResults();
    render_();
    announce(`${items.length} image${items.length === 1 ? '' : 's'} chosen.`);
    if (crop && items[0]) crop.load(items[0].file).catch((e) => setStatus(e.message, 'error'));
  }
  input.addEventListener('change', () => { if (input.files?.length) addFiles(input.files); input.value = ''; });
  let depth = 0;
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  document.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; drop.classList.add('is-over'); });
  document.addEventListener('dragleave', (e) => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) drop.classList.remove('is-over'); });
  document.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  document.addEventListener('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; drop.classList.remove('is-over'); addFiles(e.dataTransfer.files); });
  document.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length && !e.target.closest?.('input, textarea')) { e.preventDefault(); addFiles(files); }
  });

  function render_() {
    list.hidden = !items.length;
    panel.hidden = !items.length;
    const many = items.length > 1;
    list.innerHTML = items.map((it, i) => `
      <li data-id="${it.id}">
        <img class="file-thumb" src="${it.thumb}" alt="" loading="lazy" decoding="async">
        <span class="file-name"><b>${esc(it.file.name)}</b><small>${formatBytes(it.file.size)}</small></span>
        <span class="file-acts">
          ${many ? `<button type="button" class="icon-btn" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="Move ${esc(it.file.name)} up">↑</button>
          <button type="button" class="icon-btn" data-act="down" ${i === items.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(it.file.name)} down">↓</button>` : ''}
          <button type="button" class="icon-btn" data-act="remove" aria-label="Remove ${esc(it.file.name)}">✕</button>
        </span>
      </li>`).join('') + (cfg.multiple ? `<li class="add-more"><label for="file" class="btn ghost">+ Add more</label></li>` : '');
    list.querySelectorAll('.file-thumb').forEach((im) => im.addEventListener('error', () => { im.classList.add('no-thumb'); }, { once: true }));
    if (crop && !items.length) crop.hide();
  }
  list.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const i = items.findIndex((it) => String(it.id) === btn.closest('li').dataset.id);
    const name = items[i].file.name, act = btn.dataset.act;
    clearResults();
    if (act === 'remove') { items.splice(i, 1); render_(); announce(`${name} removed.`); (list.querySelector('[data-act]') || input).focus(); return; }
    const j = act === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    render_();
    announce(`${name} moved to position ${j + 1} of ${items.length}.`);
    const again = list.querySelector(`li[data-id="${items[j].id}"] [data-act="${act}"]`);
    (again && !again.disabled ? again : list.querySelector(`li[data-id="${items[j].id}"] [data-act]`))?.focus();
  });
  $('[data-clear]').addEventListener('click', () => { items = []; render_(); clearResults(); setStatus(''); input.focus(); });

  // ---- options ----------------------------------------------------------------
  function readOptions() {
    const o = {};
    if (!form) return o;
    for (const el of form.elements) {
      if (!el.name || el.closest('[hidden]')) continue;
      if (el.type === 'checkbox') o[el.name] = el.checked;
      else if (el.type === 'number' || el.type === 'range') o[el.name] = el.value === '' ? null : Number(el.value);
      else o[el.name] = el.value;
    }
    return o;
  }
  function applyWhen() {
    if (!form) return;
    const v = {};
    for (const el of form.elements) if (el.name) v[el.name] = el.type === 'checkbox' ? String(el.checked) : el.value;
    form.querySelectorAll('[data-when]').forEach((f) => {
      const rule = JSON.parse(f.dataset.when);
      f.hidden = !Object.entries(rule).every(([k, val]) => (Array.isArray(val) ? val.includes(v[k]) : v[k] === val));
    });
    form.querySelectorAll('[data-out]').forEach((out) => { out.textContent = form.querySelector('#' + out.dataset.out).value; });
    if (crop) crop.setAspect(Number(v.aspect) || 0);
  }
  form?.addEventListener('input', applyWhen);
  form?.addEventListener('submit', (e) => { e.preventDefault(); runBtn.click(); });
  applyWhen();

  // ---- results ------------------------------------------------------------------
  function clearResults() { results.hidden = true; results.innerHTML = ''; }
  async function showResults(res) {
    clearResults();
    const names = uniqueNames(res.outputs.map((o) => o.name));
    res.outputs.forEach((o, i) => { o.name = names[i]; o.url = track(URL.createObjectURL(o.blob)); });
    const rows = res.outputs.map((o) => {
      const change = o.before ? Math.round((1 - o.blob.size / o.before) * 100) : null;
      const delta = change === null ? '' : change > 0 ? `<em class="good">${change}% smaller</em>` : change < 0 ? `<em class="bad">${-change}% larger</em>` : '<em>same size</em>';
      const thumb = o.blob.type.startsWith('image/') && !/icon|ico/.test(o.blob.type) ? `<img src="${o.url}" alt="" loading="lazy">` : `<span class="file-ext">${esc(o.name.split('.').pop().toUpperCase())}</span>`;
      return `<li><a class="dl" href="${o.url}" download="${esc(o.name)}">${thumb}<span class="dl-name"><b>${esc(o.name)}</b><small>${o.before ? `${formatBytes(o.before)} → ` : ''}${formatBytes(o.blob.size)}${o.dims ? ` · ${o.dims}` : ''} ${delta}</small></span><span class="dl-go" aria-hidden="true">↓</span></a></li>`;
    }).join('');
    const total = res.outputs.reduce((s, o) => s + o.blob.size, 0), before = res.outputs.reduce((s, o) => s + (o.before || 0), 0);
    const summary = res.outputs.length > 1 && before ? ` In total ${formatBytes(before)} → ${formatBytes(total)}.` : '';
    results.innerHTML = `
      <h2 class="results-title">Done. ${res.outputs.length === 1 ? 'Your file is ready.' : `${res.outputs.length} files are ready.`}${summary}</h2>
      ${res.notes?.length ? `<ul class="notes">${res.notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      ${res.outputs.length > 1 ? `<p><button type="button" class="btn primary big" data-zip>Download all as ZIP</button></p>` : ''}
      <ul class="dl-list">${rows}</ul>
      ${res.preview ? `<div class="preview">${res.preview.map((p, i) => `<div class="preview-head"><b>${esc(p.label)}</b><button type="button" class="btn ghost" data-copy="${i}">Copy</button></div><textarea readonly rows="${p.rows || 4}" aria-label="${esc(p.label)}">${esc(p.text)}</textarea>`).join('')}</div>` : ''}
      <p class="again">Images are saved without metadata such as GPS location. <a href="/">See all image tools</a>.</p>`;
    results.hidden = false;
    results.querySelector('[data-zip]')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true; btn.textContent = 'Zipping…';
      const { zipSync } = await import('fflate');
      const files = {};
      for (const o of res.outputs) files[o.name] = [new Uint8Array(await o.blob.arrayBuffer()), { level: 0 }];
      const a = document.createElement('a');
      a.href = track(URL.createObjectURL(new Blob([zipSync(files)], { type: 'application/zip' })));
      a.download = `${res.zipName || cfg.slug}.zip`;
      a.click();
      btn.disabled = false; btn.textContent = 'Download all as ZIP';
    });
    results.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const ta = b.parentElement.nextElementSibling;
      try { await navigator.clipboard.writeText(ta.value); b.textContent = 'Copied'; } catch { ta.select(); }
    }));
    results.querySelector('.dl, [data-zip]')?.focus();
    if (res.outputs.length === 1 && !res.noAutoDownload) results.querySelector('.dl').click();
  }

  // ---- running --------------------------------------------------------------------
  runBtn.addEventListener('click', async () => {
    if (busy || !items.length) return;
    busy = true; runBtn.disabled = true; root.classList.add('is-busy');
    clearResults();
    setStatus('Working on it. This happens on your device, so big photos can take a moment…', 'busy');
    try {
      const res = await JOBS[cfg.op](items, readOptions(), (m) => setStatus(m, 'busy'), { crop });
      setStatus('');
      await showResults(res);
      announce('Done. Your download is ready.');
    } catch (e) {
      const expected = e instanceof UserError;
      if (!expected) console.error(e);
      const msg = expected ? e.message : `Something went wrong: ${e?.message || e}. If it keeps happening, please report it on GitHub.`;
      setStatus(msg, 'error'); announce(msg);
    } finally {
      busy = false; runBtn.disabled = false; root.classList.remove('is-busy');
    }
  });
}

// ---- the jobs -----------------------------------------------------------------------
const SAME = { jpeg: 'jpeg', png: 'png', webp: 'webp', avif: 'avif', heic: 'jpeg', gif: 'png', bmp: 'png' };
const resolveFormat = (img, f) => (!f || f === 'same' ? SAME[img.kind] || 'png' : f);
const blobOf = (bytes, fmt) => new Blob([bytes], { type: FORMATS[fmt]?.mime || 'application/octet-stream' });
const dims = (d) => `${d.width} × ${d.height}`;

async function eachImage(items, progress, fn) {
  const outputs = [], notes = [];
  for (let i = 0; i < items.length; i++) {
    const label = items.length > 1 ? `${items[i].file.name} (${i + 1} of ${items.length})` : items[i].file.name;
    progress(`Reading ${label}…`);
    const img = await loadImage(items[i].file);
    try {
      const r = await fn(img, (m) => progress(`${m} ${label}…`));
      outputs.push(r.output); if (r.note) notes.push(r.note);
    } finally { img.bitmap.close?.(); }
  }
  return { outputs, notes };
}

const targetLabel = (kb) => (kb >= 1024 ? `${+(kb / 1024).toFixed(2)} MB` : `${+kb} KB`);

/**
 * Encodes, honouring a target size when one is given: the highest quality that fits, and if quality
 * alone cannot get there, a smaller image (never below 200 px on the longest side). PNG has no quality
 * setting, so only its size is reduced. An original that already fits is returned with its metadata removed.
 */
async function encodeTo(data, fmt, o, step, img) {
  const targetBytes = o.targetKb ? Math.round(Number(o.targetKb) * 1024) : null;
  if (!targetBytes) { step('Encoding'); return { bytes: await encode(data, fmt, o) }; }
  step('Fitting under the target size:');
  const kb = targetLabel(o.targetKb);
  const untouched = img && img.kind === fmt && data.width === img.width && data.height === img.height;
  const stripped = untouched ? stripMetadata(img.bytes) : null;
  const minScale = Math.min(1, 200 / Math.max(data.width, data.height));
  let bitmap = null;
  const r = await fitToSize(async (scale, q) => {
    let d = data;
    if (scale < 1) {
      bitmap ??= await createImageBitmap(data);
      d = render({ bitmap, width: data.width, height: data.height }, { width: data.width * scale, height: data.height * scale, background: bg(fmt, o) });
    }
    const bytes = await encode(d, fmt, q == null ? o : { ...o, quality: q });
    return { size: bytes.length, bytes, width: d.width, height: d.height };
  }, targetBytes, { quality: fmt === 'png' ? null : [40, 92], lowestQuality: 10, minScale, originalSize: stripped ? stripped.bytes.length : null });
  bitmap?.close?.();
  if (r.keepOriginal) return { bytes: stripped.bytes, kept: true, note: `${img.name} is already ${formatBytes(stripped.bytes.length)}, under ${kb}, so only its metadata was removed.` };
  const size = `${r.result.width} × ${r.result.height}`;
  const note = r.fits
    ? `${img?.name ? `${img.name}: ` : ''}target ${kb} → got ${formatBytes(r.result.size)}${r.resized ? `, resized to ${size} to fit` : ''}.`
    : `Could not get ${img?.name || 'the image'} under ${kb}. Smallest possible: ${formatBytes(r.result.size)} at ${size}. Try a larger target${fmt === 'png' ? ' or save as JPG or WebP, which compress photos far better' : ''}.`;
  return { bytes: r.result.bytes, note, dims: size };
}

async function saveAs(img, data, fmt, o, step, suffix, opts = {}) {
  const r = await encodeTo(data, fmt, o, step, img);
  let bytes = r.bytes, note = r.note || null;
  // Never hand back a bigger file of the same format and size than the original.
  if (!r.kept && !o.targetKb && opts.keepIfLarger && SAME[img.kind] === fmt && img.kind === fmt && data.width === img.width && data.height === img.height && bytes.length >= img.size) {
    bytes = img.bytes; note = `${img.name} is already well compressed, so it was left as it is.`;
  }
  return { output: { name: outName(img.name, fmt, suffix), blob: blobOf(bytes, fmt), before: img.size, dims: r.dims || dims(data) }, note };
}

const bg = (fmt, o) => (fmt === 'jpeg' ? o.background || '#ffffff' : null);

const JOBS = {
  compress: (items, o, progress) => eachImage(items, progress, async (img, step) => {
    const fmt = resolveFormat(img, o.format);
    const size = o.maxSide ? targetSize(img, { mode: 'max', maxSide: o.maxSide }) : img;
    step('Resizing');
    const data = render(img, { width: size.width, height: size.height, background: bg(fmt, o) });
    return saveAs(img, data, fmt, o, step, 'compressed', { keepIfLarger: true });
  }),

  convert: (items, o, progress) => eachImage(items, progress, async (img, step) => {
    const fmt = resolveFormat(img, o.format);
    const size = o.maxSide ? targetSize(img, { mode: 'max', maxSide: o.maxSide }) : img;
    const data = render(img, { width: size.width, height: size.height, background: bg(fmt, o) });
    const r = await saveAs(img, data, fmt, o, step, '');
    if (fmt === 'jpeg' && !r.note && hasAlpha(render(img, { width: Math.min(img.width, 256), height: Math.max(1, Math.round(Math.min(img.width, 256) * img.height / img.width)) }))) {
      r.note = `${img.name} had transparent areas; they were filled with ${o.background || '#ffffff'}.`;
    }
    return r;
  }),

  resize: (items, o, progress) => eachImage(items, progress, async (img, step) => {
    const fmt = resolveFormat(img, o.format);
    const t = targetSize(img, o);
    step('Resizing');
    const data = render(img, { crop: t.crop, width: t.width, height: t.height, background: bg(fmt, o) });
    const r = await saveAs(img, data, fmt, o, step, `${t.width}x${t.height}`);
    if (t.upscaled && o.mode === 'preset') r.note = `${img.name} is smaller than ${t.width} × ${t.height}, so it was enlarged and may look soft.`;
    else if (!o.allowUpscale && o.mode !== 'preset' && t.width === img.width && t.height === img.height && (o.width > img.width || o.height > img.height || o.maxSide > Math.max(img.width, img.height) || o.percent > 100)) r.note = `${img.name} was not enlarged. Tick "Allow making images larger" to enlarge it.`;
    return r;
  }),

  crop: async (items, o, progress, { crop }) => {
    const rect = crop.rect();
    if (!rect) throw new UserError('Choose an image to crop first.');
    return eachImage(items.slice(0, 1), progress, async (img, step) => {
      const fmt = resolveFormat(img, o.format);
      const data = render(img, { crop: rect, width: rect.width, height: rect.height, background: bg(fmt, o) });
      return saveAs(img, data, fmt, o, step, 'cropped');
    });
  },

  rotate: (items, o, progress) => eachImage(items, progress, async (img, step) => {
    const fmt = resolveFormat(img, o.format);
    const data = render(img, { rotate: Number(o.rotate) || 0, flipH: o.flipH, flipV: o.flipV, background: bg(fmt, o) });
    return saveAs(img, data, fmt, o, step, Number(o.rotate) ? `rotated-${o.rotate}` : 'flipped');
  }),

  favicon: async (items, o, progress) => {
    progress('Reading the image…');
    const img = await loadImage(items[0].file);
    const square = (size, fill) => {
      const c = new OffscreenCanvas(size, size), ctx = c.getContext('2d');
      if (fill) { ctx.fillStyle = fill; ctx.fillRect(0, 0, size, size); }
      ctx.imageSmoothingQuality = 'high';
      const pad = Math.round((size * (Number(o.padding) || 0)) / 100);
      const box = size - 2 * pad;
      if (o.fit === 'cover') {
        const r = coverCrop(img, 1);
        const d = render(img, { crop: r, width: box, height: box });
        // drawImage (not putImageData) so transparent pixels blend onto the background.
        const t = new OffscreenCanvas(box, box); t.getContext('2d').putImageData(d, 0, 0);
        ctx.drawImage(t, pad, pad);
      } else {
        const k = Math.min(box / img.width, box / img.height);
        const w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
        const d = render(img, { width: w, height: h });
        const t = new OffscreenCanvas(w, h); t.getContext('2d').putImageData(d, 0, 0);
        ctx.drawImage(t, Math.round((size - w) / 2), Math.round((size - h) / 2));
      }
      return ctx.getImageData(0, 0, size, size);
    };
    const fill = o.transparent ? null : o.background || '#ffffff';
    const png = async (size, f = fill) => { progress(`Making the ${size} × ${size} icon…`); return encode(square(size, f), 'png', { level: 2 }); };
    const p16 = await png(16), p32 = await png(32), p48 = await png(48);
    const outputs = [
      { name: 'favicon.ico', blob: new Blob([buildIco([{ size: 16, bytes: p16 }, { size: 32, bytes: p32 }, { size: 48, bytes: p48 }])], { type: 'image/x-icon' }) },
      { name: 'favicon-16x16.png', blob: blobOf(p16, 'png') },
      { name: 'favicon-32x32.png', blob: blobOf(p32, 'png') },
      // iOS shows transparent touch icons on black, so the Apple icon always gets a background.
      { name: 'apple-touch-icon.png', blob: blobOf(await png(180, fill || o.background || '#ffffff'), 'png') },
      { name: 'android-chrome-192x192.png', blob: blobOf(await png(192), 'png') },
      { name: 'android-chrome-512x512.png', blob: blobOf(await png(512), 'png') },
      { name: 'site.webmanifest', blob: new Blob([MANIFEST(o.siteName || 'My site')], { type: 'application/manifest+json' }) },
    ];
    img.bitmap.close?.();
    const notes = [];
    if (Math.min(img.width, img.height) < 512) notes.push(`The image is ${img.width} × ${img.height}; icons above that size will look soft. A 512 × 512 or larger source works best.`);
    return { outputs, notes, zipName: 'favicons', noAutoDownload: true, preview: [{ label: 'HTML for your <head>', text: FAVICON_HTML, rows: 5 }] };
  },

  base64: async (items) => {
    const file = items[0].file;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = FORMATS[sniff(bytes)]?.mime || file.type || 'application/octet-stream';
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const url = `data:${mime};base64,${btoa(s)}`;
    const notes = [`${formatBytes(bytes.length)} image → ${formatBytes(url.length)} of text.`];
    if (bytes.length > 100 * 1024) notes.push('This image is over 100 KB. Base64 suits small icons and logos; for photos, a normal image file loads faster.');
    return {
      outputs: [{ name: `${baseName(file.name)}-base64.txt`, blob: new Blob([url], { type: 'text/plain' }) }], notes, noAutoDownload: true,
      preview: [
        { label: 'Data URL', text: url, rows: 4 },
        { label: 'HTML', text: `<img src="${url}" alt="">`, rows: 3 },
        { label: 'CSS', text: `background-image: url("${url}");`, rows: 3 },
      ],
    };
  },

  removeExif: async (items, o, progress) => {
    const outputs = [], notes = [];
    let gps = 0;
    for (let i = 0; i < items.length; i++) {
      const f = items[i].file;
      progress(`Cleaning ${f.name}…`);
      const bytes = new Uint8Array(await f.arrayBuffer());
      const r = stripMetadata(bytes);
      if (r) {
        const fmt = r.kind;
        if (r.hadGps) gps++;
        outputs.push({ name: outName(f.name, fmt, 'clean'), blob: blobOf(r.bytes, fmt), before: f.size });
        if (!r.removedBytes) notes.push(`${f.name} had no metadata to remove.`);
      } else {
        const img = await loadImage(f);
        const fmt = img.kind === 'heic' || img.kind === 'avif' ? 'jpeg' : 'png';
        const data = render(img, { background: fmt === 'jpeg' ? '#ffffff' : null });
        img.bitmap.close?.();
        outputs.push({ name: outName(f.name, fmt, 'clean'), blob: blobOf(await encode(data, fmt, { quality: 92 }), fmt), before: f.size, dims: dims(data) });
        notes.push(`${f.name} can't be cleaned in place, so it was saved as a new ${FORMATS[fmt].label} without metadata.`);
      }
    }
    notes.unshift(gps ? `GPS location found and removed from ${gps} photo${gps > 1 ? 's' : ''}.` : 'No GPS location was found in these photos.');
    return { outputs, notes, zipName: 'clean-photos' };
  },
};

// ---- the crop editor ----------------------------------------------------------------
function cropper(root) {
  const box = root.querySelector('[data-crop-box]'), stage = root.querySelector('[data-stage]');
  const pic = root.querySelector('[data-crop-img]'), wrap = root.querySelector('[data-cropper]'), sizeEl = root.querySelector('[data-crop-size]');
  let img = null, rect = null, aspect = 0, previewUrl = null;
  const place = () => {
    if (!img || !rect) return;
    Object.assign(box.style, { left: `${(rect.x / img.width) * 100}%`, top: `${(rect.y / img.height) * 100}%`, width: `${(rect.width / img.width) * 100}%`, height: `${(rect.height / img.height) * 100}%` });
    sizeEl.textContent = `Crop: ${rect.width} × ${rect.height} px from ${img.width} × ${img.height}`;
  };
  const reset = () => {
    const base = aspect ? coverCrop(img, aspect) : { x: 0, y: 0, width: img.width, height: img.height };
    const k = 0.9;
    rect = clampRect({ x: base.x + (base.width * (1 - k)) / 2, y: base.y + (base.height * (1 - k)) / 2, width: base.width * k, height: base.height * k }, img, aspect);
    place();
  };
  let drag = null;
  box.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !img) return;
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, handle: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, start: { ...rect } };
    document.documentElement.classList.add('is-cropping');
  });
  box.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const k = img.width / stage.getBoundingClientRect().width;
    const dx = (e.clientX - drag.x) * k, dy = (e.clientY - drag.y) * k, s = drag.start;
    let r = { ...s };
    if (drag.handle === 'move') { r.x = s.x + dx; r.y = s.y + dy; }
    else {
      const west = drag.handle.includes('w'), north = drag.handle.includes('n');
      let w = s.width + (west ? -dx : dx), h = s.height + (north ? -dy : dy);
      if (aspect) { if (Math.abs(dx) > Math.abs(dy)) h = w / aspect; else w = h * aspect; }
      w = Math.max(8, w); h = Math.max(8, h);
      r = { x: west ? s.x + s.width - w : s.x, y: north ? s.y + s.height - h : s.y, width: w, height: h };
      if (r.x < 0) { r.width += r.x; r.x = 0; if (aspect) r.height = r.width / aspect; }
      if (r.y < 0) { r.height += r.y; r.y = 0; if (aspect) r.width = r.height * aspect; }
    }
    rect = clampRect(r, img, aspect);
    place();
  });
  const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; document.documentElement.classList.remove('is-cropping'); } };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
  box.addEventListener('keydown', (e) => {
    if (!img || !/^Arrow/.test(e.key)) return;
    e.preventDefault();
    const step = Math.max(1, Math.round((e.altKey ? 0.1 : 0.01) * Math.max(img.width, img.height)));
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    let r = { ...rect };
    if (e.shiftKey) {
      r.width += dx; r.height += dy;
      if (aspect) { if (dx) r.height = r.width / aspect; else r.width = r.height * aspect; }
      r.width = Math.max(8, r.width); r.height = Math.max(8, r.height);
    } else { r.x += dx; r.y += dy; }
    rect = clampRect(r, img, aspect);
    place();
  });
  return {
    async load(file) {
      const loaded = await loadImage(file);
      img = { width: loaded.width, height: loaded.height };
      // Preview from the decoded image, so HEIC works and orientation matches the result exactly.
      const k = Math.min(1, 1600 / Math.max(img.width, img.height));
      const d = render(loaded, { width: Math.round(img.width * k), height: Math.round(img.height * k) });
      loaded.bitmap.close?.();
      const c = new OffscreenCanvas(d.width, d.height); c.getContext('2d').putImageData(d, 0, 0);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 }));
      pic.src = previewUrl;
      wrap.hidden = false;
      reset();
    },
    setAspect(a) { if (a === aspect) return; aspect = a; if (img) reset(); },
    rect: () => rect,
    hide() { wrap.hidden = true; img = null; rect = null; },
  };
}
