// Writes a .ico file that holds PNG images (supported by every current browser and Windows Vista+).
// images: [{ size, bytes }] where bytes is a PNG and size is its width (= height), 1-256.

export function buildIco(images) {
  if (!images.length) throw new Error('No images for the icon.');
  const count = images.length;
  const headerSize = 6 + 16 * count;
  const total = headerSize + images.reduce((n, i) => n + i.bytes.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint16(0, 0, true); // reserved
  dv.setUint16(2, 1, true); // type: icon
  dv.setUint16(4, count, true);
  let offset = headerSize;
  images.forEach((img, i) => {
    const e = 6 + 16 * i;
    const s = img.size >= 256 ? 0 : img.size; // 0 means 256
    out[e] = s; out[e + 1] = s; out[e + 2] = 0; out[e + 3] = 0;
    dv.setUint16(e + 4, 1, true); // colour planes
    dv.setUint16(e + 6, 32, true); // bits per pixel
    dv.setUint32(e + 8, img.bytes.length, true);
    dv.setUint32(e + 12, offset, true);
    out.set(img.bytes, offset);
    offset += img.bytes.length;
  });
  return out;
}

/** Reads the directory of an .ico file (used by the tests). */
export function readIco(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint16(0, true) !== 0 || dv.getUint16(2, true) !== 1) throw new Error('Not an icon file');
  const n = dv.getUint16(4, true);
  return Array.from({ length: n }, (_, i) => {
    const e = 6 + 16 * i;
    return { width: bytes[e] || 256, height: bytes[e + 1] || 256, bpp: dv.getUint16(e + 6, true), size: dv.getUint32(e + 8, true), offset: dv.getUint32(e + 12, true) };
  });
}

export const MANIFEST = (name = 'My site') => JSON.stringify({
  name,
  short_name: name,
  icons: [
    { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
    { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
  ],
  theme_color: '#ffffff',
  background_color: '#ffffff',
  display: 'standalone',
}, null, 2);

export const FAVICON_HTML = `<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">`;
