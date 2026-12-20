'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const eng = require('../image-engine.js');

test('MARKET_PRESETS includes SmartStore 1000x1000, 860px & Coupang 780px', () => {
  const ssThumb = eng.getPresetById('smartstore_thumb');
  assert.equal(ssThumb.width, 1000);
  assert.equal(ssThumb.height, 1000);

  const ssDetail = eng.getPresetById('smartstore_detail');
  assert.equal(ssDetail.width, 860);

  const cpDetail = eng.getPresetById('coupang_detail');
  assert.equal(cpDetail.width, 780);
});

test('computeResizePlan contain preserves aspect ratio and centers padding', () => {
  const plan = eng.computeResizePlan(2000, 1000, 1000, 1000, 'contain');
  assert.equal(plan.canvasW, 1000);
  assert.equal(plan.canvasH, 1000);
  assert.equal(plan.dw, 1000);
  assert.equal(plan.dh, 500);
  assert.equal(plan.dx, 0);
  assert.equal(plan.dy, 250);
});

test('computeResizePlan cover crops center symmetrically', () => {
  const plan = eng.computeResizePlan(2000, 1000, 1000, 1000, 'cover');
  assert.equal(plan.canvasW, 1000);
  assert.equal(plan.canvasH, 1000);
  assert.equal(plan.sx, 500);
  assert.equal(plan.sy, 0);
  assert.equal(plan.sw, 1000);
  assert.equal(plan.sh, 1000);
});

test('computeResizePlan fit-width calculates proportional height', () => {
  const plan = eng.computeResizePlan(1720, 4000, 860, 0, 'fit-width');
  assert.equal(plan.canvasW, 860);
  assert.equal(plan.canvasH, 2000);
});

test('computeVerticalSlices splits long detail page cleanly by maxHeight', () => {
  const slices = eng.computeVerticalSlices(7500, { mode: 'maxHeight', maxHeight: 3000 });
  assert.equal(slices.length, 3);
  assert.equal(slices[0].y, 0);
  assert.equal(slices[0].height, 2500);
  assert.equal(slices[2].y + slices[2].height, 7500);
});

test('computeVerticalSlices smartSnap avoids high-energy text rows and snaps to whitespace', () => {
  // Nominal cut at y=2000; make y=2000 high energy (text) and y=2025 pure white (energy=0)
  const slices = eng.computeVerticalSlices(4000, {
    mode: 'count',
    count: 2,
    smartSnap: true,
    snapWindow: 50,
    rowEnergyFn: (y) => (y === 2025 ? 0 : 120)
  });
  assert.equal(slices.length, 2);
  assert.equal(slices[0].height, 2025);
  assert.equal(slices[0].snapped, true);
  assert.equal(slices[1].y, 2025);
  assert.equal(slices[1].height, 1975);
});

test('computeRowEnergy returns 0 for pure white row and >0 for textured row', () => {
  const w = 100;
  const white = new Uint8Array(w * 2 * 4).fill(255);
  assert.equal(eng.computeRowEnergy(white, w, 0), 0);

  // Row 1 alternating black/white pixels
  for (let x = 0; x < w; x++) {
    const v = x % 2 === 0 ? 0 : 255;
    const i = (w + x) * 4;
    white[i] = v;
    white[i + 1] = v;
    white[i + 2] = v;
  }
  assert.ok(eng.computeRowEnergy(white, w, 1) > 100);
});

test('inspectImageBinary detects JPEG EXIF + GPS tag 0x8825 accurately', () => {
  // Minimal synthetic JPEG with APP1 Exif\0\0 + GPS tag 0x8825
  const jpegWithGps = new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe1, 0x00, 0x10, // APP1, length 16
    0x45, 0x78, 0x69, 0x66, 0x00, 0x00, // Exif\0\0
    0x4d, 0x4d, 0x00, 0x2a, 0x88, 0x25, 0x00, 0x00,
    0xff, 0xd9 // EOI
  ]);
  const info = eng.inspectImageBinary(jpegWithGps);
  assert.equal(info.format, 'JPEG');
  assert.equal(info.hasExif, true);
  assert.equal(info.hasGpsTag, true);

  // Clean PNG
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]);
  const pngInfo = eng.inspectImageBinary(png);
  assert.equal(pngInfo.format, 'PNG');
  assert.equal(pngInfo.hasExif, false);
});

test('auditMarketplaceCompliance flags non-square thumbnail, >4000px SmartStore fold & GIF on Coupang', () => {
  const badThumb = eng.auditMarketplaceCompliance({
    role: 'thumbnail',
    width: 1200,
    height: 800,
    byteLength: 500000,
    format: 'JPEG',
    hasExif: true,
    hasGpsTag: true
  });
  assert.equal(badThumb.status, 'FAIL');
  assert.equal(badThumb.smartstoreReady, false);

  const okThumb = eng.auditMarketplaceCompliance({
    role: 'thumbnail',
    width: 1000,
    height: 1000,
    byteLength: 350000,
    format: 'JPEG',
    hasExif: false,
    hasGpsTag: false
  });
  assert.equal(okThumb.status, 'PASS');
  assert.equal(okThumb.smartstoreReady, true);
  assert.equal(okThumb.coupangReady, true);

  const gifDetail = eng.auditMarketplaceCompliance({
    role: 'detail',
    width: 860,
    height: 4500,
    byteLength: 2000000,
    format: 'GIF',
    hasExif: false
  });
  assert.equal(gifDetail.status, 'WARN');
  assert.equal(gifDetail.coupangReady, false);
});

test('buildZipArchive builds valid PKZIP STORE archive with UTF-8 Korean filenames', () => {
  const payload1 = new TextEncoder().encode('hello-detail-01');
  const payload2 = new Uint8Array([1, 2, 3, 4, 5]);
  const zip = eng.buildZipArchive([
    { name: '상세페이지_01.txt', data: payload1 },
    { name: 'thumb_02.bin', data: payload2 }
  ]);
  // PK\x03\x04 local header signature
  assert.equal(zip[0], 0x50);
  assert.equal(zip[1], 0x4b);
  assert.equal(zip[2], 0x03);
  assert.equal(zip[3], 0x04);
  // End of central directory signature PK\x05\x06 at tail - 22
  const eocdPos = zip.length - 22;
  assert.equal(zip[eocdPos], 0x50);
  assert.equal(zip[eocdPos + 1], 0x4b);
  assert.equal(zip[eocdPos + 2], 0x05);
  assert.equal(zip[eocdPos + 3], 0x06);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint16(eocdPos + 10, true), 2); // 2 entries
});
