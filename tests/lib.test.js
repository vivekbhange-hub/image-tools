import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mmToPx, targetSize, coverCrop, clampRect, rotatedSize, PRESETS } from '../src/lib/sizing.js';
import { searchQuality } from '../src/lib/target.js';
import { buildIco, readIco } from '../src/lib/ico.js';
import { sniff, readJpegExif, stripJpeg, stripPng, stripWebp } from '../src/lib/metadata.js';
import { outName, uniqueNames, baseName } from '../src/lib/names.js';
import { quantize } from '../src/lib/quantize.js';

const seg = (marker, body) => [0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff, ...body];
// IFD0 with orientation (6) and a GPS pointer, big-endian TIFF.
const exifBody = (orientation = 6) => [0x45, 0x78, 0x69, 0x66, 0, 0,
  0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8,
  0, 2,
  0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0,
  0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0x26,
  0, 0, 0, 0];
const IMAGE_PART = [...seg(0xdb, [0, ...Array(64).fill(1)]), 0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0x56, 0xff, 0xd9];
const makeJpeg = (o = 6) => Uint8Array.from([0xff, 0xd8, ...seg(0xe0, [0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]), ...seg(0xe1, exifBody(o)), ...seg(0xed, [1, 2, 3]), ...seg(0xfe, [0x68, 0x69]), ...IMAGE_PART]);

test('mm at DPI to pixels, and the passport preset', () => {
  assert.equal(mmToPx(35, 300), 413);
  assert.equal(mmToPx(45, 300), 531);
  assert.deepEqual([PRESETS['passport-35x45'].width, PRESETS['passport-35x45'].height], [413, 531]);
  assert.equal(mmToPx(25.4, 96), 96);
});

test('resize: px with one side keeps the aspect ratio; no upscaling unless asked', () => {
  assert.deepEqual(pick(targetSize({ width: 4000, height: 3000 }, { mode: 'px', width: 1000 })), [1000, 750]);
  assert.deepEqual(pick(targetSize({ width: 4000, height: 3000 }, { mode: 'px', height: 300 })), [400, 300]);
  assert.deepEqual(pick(targetSize({ width: 800, height: 600 }, { mode: 'px', width: 1600 })), [800, 600], 'not upscaled');
  assert.deepEqual(pick(targetSize({ width: 800, height: 600 }, { mode: 'px', width: 1600, allowUpscale: true })), [1600, 1200]);
  assert.deepEqual(pick(targetSize({ width: 4000, height: 3000 }, { mode: 'percent', percent: 25 })), [1000, 750]);
  assert.deepEqual(pick(targetSize({ width: 3000, height: 4000 }, { mode: 'max', maxSide: 2000 })), [1500, 2000]);
});

test('presets crop to fill the exact size', () => {
  const r = targetSize({ width: 4000, height: 3000 }, { mode: 'preset', preset: 'youtube-thumbnail' });
  assert.deepEqual(pick(r), [1280, 720]);
  assert.deepEqual(r.crop, { x: 0, y: 375, width: 4000, height: 2250 });
  assert.deepEqual(coverCrop({ width: 1000, height: 1000 }, 4 / 5), { x: 100, y: 0, width: 800, height: 1000 });
});

test('crop rectangles stay inside the image and keep their aspect', () => {
  assert.deepEqual(clampRect({ x: -20, y: 50, width: 500, height: 900 }, { width: 400, height: 300 }), { x: 0, y: 0, width: 400, height: 300 });
  assert.deepEqual(clampRect({ x: 300, y: 0, width: 200, height: 200 }, { width: 400, height: 300 }, 1), { x: 200, y: 0, width: 200, height: 200 });
  assert.deepEqual(rotatedSize({ width: 4, height: 3 }, 90), { width: 3, height: 4 });
  assert.deepEqual(rotatedSize({ width: 4, height: 3 }, 180), { width: 4, height: 3 });
});

test('target size search picks the highest quality that fits', async () => {
  const sizeAt = (q) => q * 1000; // size grows with quality
  assert.deepEqual(await searchQuality(sizeAt, 40_500), { quality: 40, size: 40_000, fits: true });
  assert.equal((await searchQuality(sizeAt, 1_000_000)).quality, 95);
  assert.equal((await searchQuality(sizeAt, 100)).fits, false);
});

test('ICO writer: valid header, directory and PNG payloads', () => {
  const png = (n) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, ...Array(n).fill(7)]);
  const ico = buildIco([{ size: 16, bytes: png(10) }, { size: 32, bytes: png(20) }, { size: 256, bytes: png(30) }]);
  const dir = readIco(ico);
  assert.deepEqual(dir.map((d) => d.width), [16, 32, 256]);
  assert.equal(dir[0].offset, 6 + 16 * 3);
  assert.equal(dir[2].offset + dir[2].size, ico.length);
  assert.deepEqual([...ico.subarray(dir[1].offset, dir[1].offset + 4)], [0x89, 0x50, 0x4e, 0x47]);
  assert.equal(dir[0].bpp, 32);
});

test('JPEG metadata stripping removes EXIF/GPS, IPTC and comments but keeps the image bytes', () => {
  const jpg = makeJpeg(6);
  assert.equal(sniff(jpg), 'jpeg');
  assert.deepEqual(readJpegExif(jpg), { orientation: 6, gps: true, exif: true });
  const { bytes, hadGps, keptOrientation } = stripJpeg(jpg);
  assert.ok(hadGps);
  assert.ok(keptOrientation, 'orientation is written back so the photo stays upright');
  const after = readJpegExif(bytes);
  assert.equal(after.gps, false);
  assert.equal(after.orientation, 6);
  const tail = (b) => Array.from(b.subarray(b.length - IMAGE_PART.length));
  assert.deepEqual(tail(bytes), IMAGE_PART, 'quantisation tables and scan data unchanged');
  assert.ok(!Buffer.from(bytes).includes(Buffer.from([0xff, 0xed])), 'IPTC gone');
  const upright = stripJpeg(makeJpeg(1));
  assert.equal(upright.keptOrientation, false);
  assert.equal(readJpegExif(upright.bytes).exif, false);
});

test('PNG and WebP metadata stripping', () => {
  const chunk = (type, data) => [0, 0, 0, data.length, ...Buffer.from(type), ...data, 1, 2, 3, 4];
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', Array(13).fill(0)), ...chunk('tEXt', [65, 0, 66]), ...chunk('IDAT', [9, 9]), ...chunk('IEND', [])]);
  const p = stripPng(png);
  assert.ok(!Buffer.from(p.bytes).includes(Buffer.from('tEXt')));
  assert.ok(Buffer.from(p.bytes).includes(Buffer.from('IDAT')));
  const ch = (type, data) => { const d = data.length % 2 ? [...data, 0] : data; return [...Buffer.from(type), data.length, 0, 0, 0, ...d]; };
  const body = [...ch('VP8X', [0x0c, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...ch('VP8 ', [1, 2, 3, 4]), ...ch('EXIF', [5, 5, 5]), ...ch('XMP ', [6, 6])];
  const webp = Uint8Array.from([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP'), ...body]);
  new DataView(webp.buffer).setUint32(4, webp.length - 8, true);
  const w = stripWebp(webp);
  assert.equal(sniff(w.bytes), 'webp');
  assert.ok(!Buffer.from(w.bytes).includes(Buffer.from('EXIF')));
  assert.equal(new DataView(w.bytes.buffer).getUint32(4, true), w.bytes.length - 8);
  assert.equal(w.bytes[20] & 0x0c, 0, 'EXIF and XMP flags cleared');
});

test('file names', () => {
  assert.equal(outName('Holiday Photo.HEIC', 'jpeg'), 'Holiday Photo.jpg');
  assert.equal(outName('a.png', 'webp', 'compressed'), 'a-compressed.webp');
  assert.equal(baseName('bad:/name?.jpg'), 'bad-name-');
  assert.deepEqual(uniqueNames(['a.jpg', 'a.jpg', 'b.jpg', 'A.jpg']), ['a.jpg', 'a-2.jpg', 'b.jpg', 'A-3.jpg']);
});

test('colour reduction keeps at most N colours', () => {
  const w = 64, h = 64, data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { data[i * 4] = (i * 7) % 256; data[i * 4 + 1] = (i * 13) % 256; data[i * 4 + 2] = (i * 29) % 256; data[i * 4 + 3] = 255; }
  const r = quantize(data, w, h, { colors: 16, dither: false });
  const distinct = new Set(); for (let i = 0; i < w * h; i++) distinct.add(r.data.slice(i * 4, i * 4 + 4).join());
  assert.ok(distinct.size <= 16, `${distinct.size} colours`);
});

const pick = (r) => [r.width, r.height];
