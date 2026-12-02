import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fitToSize, parseSize } from '../src/lib/fit.js';

// A stand-in encoder: size grows with quality and with area (scale²), like a real JPEG.
const stub = (fullAtQ100) => {
  const calls = [];
  const encodeAt = async (scale, q) => { calls.push([scale, q]); return { size: Math.round(fullAtQ100 * (q ?? 100) / 100 * scale * scale), scale, q }; };
  return { encodeAt, calls };
};

test('fits by quality alone when it can', async () => {
  const { encodeAt } = stub(400_000);
  const r = await fitToSize(encodeAt, 200 * 1024);
  assert.equal(r.fits, true);
  assert.equal(r.resized, false);
  assert.ok(r.result.size <= 200 * 1024);
  assert.ok(r.quality >= 40 && r.quality <= 92);
});

test('resizes down when even a modest quality is too big, and says so', async () => {
  const { encodeAt } = stub(3_000_000);
  const r = await fitToSize(encodeAt, 50 * 1024);
  assert.equal(r.fits, true);
  assert.equal(r.resized, true);
  assert.ok(r.scale < 1);
  assert.ok(r.result.size <= 50 * 1024, `${r.result.size}`);
});

test('already under the target: keep the original, encode nothing', async () => {
  const { encodeAt, calls } = stub(400_000);
  const r = await fitToSize(encodeAt, 200 * 1024, { originalSize: 150 * 1024 });
  assert.equal(r.keepOriginal, true);
  assert.equal(calls.length, 0);
});

test('cannot reach the target: returns the smallest attempt with fits=false', async () => {
  // A floor that never shrinks below 100 KB, whatever the settings (like a PDF of fonts).
  const encodeAt = async (scale, q) => ({ size: 100_000 + Math.round(10_000 * (q ?? 100) / 100 * scale) });
  const r = await fitToSize(encodeAt, 20 * 1024, { minScale: 0.2 });
  assert.equal(r.fits, false);
  assert.ok(r.result.size >= 100_000);
  assert.ok(r.result.size <= 100_000 + 10_000);
});

test('formats without quality (PNG) search size only', async () => {
  const encodeAt = async (scale, q) => { assert.equal(q, null); return { size: Math.round(1_000_000 * scale * scale) }; };
  const r = await fitToSize(encodeAt, 100 * 1024, { quality: null });
  assert.equal(r.fits, true);
  assert.ok(r.result.size <= 100 * 1024);
});

test('sizes people type', () => {
  assert.equal(parseSize('200'), 204800);
  assert.equal(parseSize('200 KB'), 204800);
  assert.equal(parseSize('1mb'), 1048576);
  assert.equal(parseSize('1.5 MB'), 1572864);
  assert.equal(parseSize(''), null);
  assert.equal(parseSize('abc'), null);
  assert.equal(parseSize(0), null);
});
