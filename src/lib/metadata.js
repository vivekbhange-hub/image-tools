// Removes metadata (EXIF, GPS, XMP, IPTC, comments) without re-encoding the image.
// JPEG: drops APP1 (EXIF/XMP), APP13 (IPTC) and COM segments; keeps APP0, the ICC colour profile (APP2)
// and Adobe (APP14), and copies the image data byte for byte. If the photo relied on an EXIF orientation
// tag to show the right way up, a tiny EXIF block holding only that tag is written back.
// PNG: drops tEXt, iTXt, zTXt, eXIf and tIME chunks. WebP: drops EXIF and XMP chunks and fixes the header.

export function sniff(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  const ascii = (o, n) => String.fromCharCode(...b.subarray(o, o + n));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') return 'webp';
  if (ascii(0, 3) === 'GIF') return 'gif';
  if (b[0] === 0x42 && b[1] === 0x4d) return 'bmp';
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4);
    if (/^avi[fs]$/.test(brand)) return 'avif';
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return 'heic';
  }
  return null;
}

// ---- JPEG ----------------------------------------------------------------
function jpegSegments(b) {
  if (sniff(b) !== 'jpeg') throw new Error('Not a JPEG');
  const segs = [];
  let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) throw new Error('Damaged JPEG');
    const marker = b[i + 1];
    if (marker === 0xff) { i++; continue; } // fill byte
    if (marker === 0xda || marker === 0xd9) { segs.push({ marker, start: i, end: b.length, rest: true }); break; }
    const len = (b[i + 2] << 8) | b[i + 3];
    segs.push({ marker, start: i, end: i + 2 + len });
    i += 2 + len;
  }
  return segs;
}

const isExif = (b, s) => s.marker === 0xe1 && b[s.start + 4] === 0x45 && b[s.start + 5] === 0x78 && b[s.start + 6] === 0x69 && b[s.start + 7] === 0x66;

/** Reads tag 0x0112 (orientation) and checks for a GPS block (tag 0x8825) in IFD0 of a JPEG's EXIF. */
export function readJpegExif(b) {
  const seg = jpegSegments(b).find((s) => isExif(b, s));
  if (!seg) return { orientation: 1, gps: false, exif: false };
  const t = seg.start + 10;
  const le = b[t] === 0x49;
  const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
  const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
  const ifd = t + u32(t + 4);
  let orientation = 1, gps = false;
  const n = ifd + 2 <= seg.end ? u16(ifd) : 0;
  for (let k = 0; k < n; k++) {
    const e = ifd + 2 + k * 12;
    if (e + 12 > seg.end) break;
    const tag = u16(e);
    if (tag === 0x0112) orientation = u16(e + 8);
    if (tag === 0x8825) gps = true;
  }
  return { orientation: orientation >= 1 && orientation <= 8 ? orientation : 1, gps, exif: true };
}

/** An EXIF APP1 segment holding only the orientation tag. */
function orientationApp1(o) {
  const tiff = [0x4d, 0x4d, 0x00, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, o, 0, 0, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return Uint8Array.from([0xff, 0xe1, len >> 8, len & 0xff, ...body]);
}

const DROP_JPEG = (b, s) => s.marker === 0xe1 || s.marker === 0xed || s.marker === 0xfe || (s.marker >= 0xe3 && s.marker <= 0xec) || s.marker === 0xef;

export function stripJpeg(b) {
  const { orientation, gps } = readJpegExif(b);
  const segs = jpegSegments(b);
  const kept = [Uint8Array.from([0xff, 0xd8])];
  let removed = 0, insertedOrientation = false;
  for (const s of segs) {
    if (!s.rest && DROP_JPEG(b, s)) { removed += s.end - s.start; continue; }
    if (!insertedOrientation && orientation !== 1 && s.marker !== 0xe0) {
      kept.push(orientationApp1(orientation));
      insertedOrientation = true;
    }
    kept.push(b.subarray(s.start, s.end));
  }
  return { bytes: concat(kept), removedBytes: removed, hadGps: gps, keptOrientation: insertedOrientation };
}

// ---- PNG -----------------------------------------------------------------
const PNG_DROP = new Set(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME']);
export function stripPng(b) {
  const parts = [b.subarray(0, 8)];
  let i = 8, removed = 0, hadGps = false;
  while (i + 12 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const end = i + 12 + len;
    if (PNG_DROP.has(type)) { removed += end - i; if (type === 'eXIf') hadGps = hasGpsTiff(b.subarray(i + 8, i + 8 + len)); }
    else parts.push(b.subarray(i, end));
    i = end;
    if (type === 'IEND') break;
  }
  return { bytes: concat(parts), removedBytes: removed, hadGps };
}

// ---- WebP ----------------------------------------------------------------
export function stripWebp(b) {
  const parts = [];
  let i = 12, removed = 0, vp8x = -1;
  while (i + 8 <= b.length) {
    const type = String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = i + 8 + len + (len & 1);
    if (type === 'EXIF' || type === 'XMP ') removed += end - i;
    else { if (type === 'VP8X') vp8x = parts.reduce((n, p) => n + p.length, 0); parts.push(b.slice(i, end)); }
    i = end;
  }
  const body = concat(parts);
  if (vp8x >= 0) body[vp8x + 8] &= ~(0x08 | 0x04); // clear EXIF and XMP flags
  const out = new Uint8Array(12 + body.length);
  out.set(b.subarray(0, 12));
  out.set(body, 12);
  new DataView(out.buffer).setUint32(4, out.length - 8, true);
  return { bytes: out, removedBytes: removed, hadGps: false };
}

function hasGpsTiff(t) {
  if (t.length < 8) return false;
  const le = t[0] === 0x49;
  const u16 = (o) => (le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o) => (le ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16) | (t[o + 3] << 24)) >>> 0 : ((t[o] << 24) | (t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]) >>> 0);
  const ifd = u32(4);
  const n = ifd + 2 <= t.length ? u16(ifd) : 0;
  for (let k = 0; k < n; k++) if (u16(ifd + 2 + k * 12) === 0x8825) return true;
  return false;
}

/** Strips metadata without re-encoding, or returns null if the format needs re-encoding instead. */
export function stripMetadata(b) {
  const kind = sniff(b);
  if (kind === 'jpeg') return { kind, ...stripJpeg(b) };
  if (kind === 'png') return { kind, ...stripPng(b) };
  if (kind === 'webp') return { kind, ...stripWebp(b) };
  return null;
}

function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
