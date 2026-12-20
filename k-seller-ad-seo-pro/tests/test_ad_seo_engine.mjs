import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../ad-seo-engine.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('1. Market presets contain 5 Korean e-commerce channels', () => {
  const keys = Object.keys(engine.MARKET_PRESETS);
  assert.equal(keys.length, 5);
  assert.equal(engine.MARKET_PRESETS.smartstore.feeRatePct, 5.85);
  assert.equal(engine.MARKET_PRESETS.coupang_wing.feeRatePct, 11.88);
});

test('2. Break-even ROAS & Max CPC calculation (General taxpayer, SmartStore)', () => {
  const res = engine.calcBreakEvenRoas({
    sellingPrice: 39900,
    cogs: 14000,
    feeRatePct: 5.85,
    shippingCost: 3000,
    packagingCost: 500,
    returnRatePct: 2.0,
    targetMarginPct: 15.0,
    cvrPct: 3.0,
    taxType: 'general'
  });
  assert.equal(res.isViable, true);
  assert.equal(res.adVatMultiplier, 1.0);
  assert.ok(res.preAdProfit > 15000 && res.preAdProfit < 20000, `Unexpected preAdProfit: ${res.preAdProfit}`);
  assert.ok(res.breakEvenRoasPct > 190 && res.breakEvenRoasPct < 260, `Unexpected BE ROAS: ${res.breakEvenRoasPct}`);
  assert.equal(res.targetFeasible, true);
  assert.ok(res.targetRoasPct > res.breakEvenRoasPct);
  assert.ok(res.maxCpc > res.targetCpc && res.targetCpc > 0);
  assert.ok(res.matrix.length >= 5);
});

test('3. Simplified taxpayer adds 10% unrecoverable ad VAT multiplier (1.1x)', () => {
  const gen = engine.calcBreakEvenRoas({
    sellingPrice: 30000, cogs: 12000, feeRatePct: 5.85, shippingCost: 3000,
    packagingCost: 500, returnRatePct: 0, targetMarginPct: 10, cvrPct: 3, taxType: 'general'
  });
  const simp = engine.calcBreakEvenRoas({
    sellingPrice: 30000, cogs: 12000, feeRatePct: 5.85, shippingCost: 3000,
    packagingCost: 500, returnRatePct: 0, targetMarginPct: 10, cvrPct: 3, taxType: 'simplified', simplifiedVaRatePct: 15
  });
  assert.equal(gen.adVatMultiplier, 1.0);
  assert.equal(simp.adVatMultiplier, 1.1);
  // Simplified has lower product VAT payable (1.5% of sales), so preAdProfit is higher
  assert.ok(simp.vatPayable < gen.vatPayable);
});

test('4. Non-viable product (COGS > selling price) handles Infinity cleanly', () => {
  const res = engine.calcBreakEvenRoas({
    sellingPrice: 10000, cogs: 12000, feeRatePct: 10, shippingCost: 3000,
    packagingCost: 500, returnRatePct: 0, targetMarginPct: 15, cvrPct: 3, taxType: 'general'
  });
  assert.equal(res.isViable, false);
  assert.equal(res.breakEvenRoasPct, null);
  assert.equal(res.maxCpc, 0);
});

test('5. RFC-4180 CSV & TSV parsing with quotes, commas, and Korean currency', () => {
  const csv = '키워드,노출수,클릭수,광고비,전환수,전환매출\n"무선, 청소기",1000,50,"15,000원",2,"79,800원"';
  const rows = engine.parseDelimitedText(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[1][0], '무선, 청소기');
  const diag = engine.analyzeAdCsv(csv, { breakEvenRoasPct: 300, targetRoasPct: 500, minClicksForStop: 15 });
  assert.equal(diag.ok, true);
  assert.equal(diag.items.length, 1);
  assert.equal(diag.items[0].spend, 15000);
  assert.equal(diag.items[0].rev, 79800);
  assert.equal(diag.items[0].action, 'SCALE_UP');
});

test('6. Sample Ad CSV bulk diagnostics identifies STOP_LOSS, SCALE_UP, LOW_DATA & wasted spend', () => {
  const diag = engine.analyzeAdCsv(engine.SAMPLE_AD_CSV, {
    breakEvenRoasPct: 350,
    targetRoasPct: 550,
    minClicksForStop: 15
  });
  assert.equal(diag.ok, true);
  assert.equal(diag.summary.rowCount, 10);
  assert.ok(diag.summary.counts.STOP_LOSS >= 4, `Expected >=4 STOP_LOSS, got ${diag.summary.counts.STOP_LOSS}`);
  assert.ok(diag.summary.counts.SCALE_UP >= 2, `Expected >=2 SCALE_UP, got ${diag.summary.counts.SCALE_UP}`);
  assert.equal(diag.summary.counts.LOW_DATA, 1);
  assert.ok(diag.summary.wastedSpend > 80000);
  assert.ok(diag.stopLossKeywords.includes('청소기 추천'));
  const exported = engine.exportDiagnosisCsv(diag.items);
  assert.ok(exported.startsWith('\uFEFF키워드/캠페인,판정'));
});

test('7. SEO Title Auditor catches duplicates, prohibited words, special chars, and cleans title', () => {
  const bad = '★초특가★ 무선 청소기 강력흡입 무선 청소기 1위 무료배송 명품스타일!!!';
  const audit = engine.auditProductTitle(bad, 'smartstore');
  assert.ok(audit.score < 50, `Expected low score, got ${audit.score}`);
  assert.ok(audit.duplicates.some(d => d.word === '무선'));
  assert.ok(audit.duplicates.some(d => d.word === '청소기'));
  assert.ok(audit.prohibited.some(p => p.word === '1위'));
  assert.ok(audit.prohibited.some(p => p.word === '무료배송'));
  assert.ok(audit.prohibited.some(p => p.word === '명품스타일'));
  assert.ok(audit.specialChars.includes('★'));
  assert.ok(!audit.cleanedTitle.includes('★'));
  assert.ok(!audit.cleanedTitle.includes('무료배송'));
  assert.ok(audit.cleanedTitle.includes('무선') && audit.cleanedTitle.includes('청소기'));
});

test('8. Clean SEO title scores 95+ (Grade S)', () => {
  const good = '에어라이트 원룸 경량 무선 핸디 진공청소기 헤파필터 C타입충전';
  const audit = engine.auditProductTitle(good, 'smartstore');
  assert.equal(audit.score, 100);
  assert.equal(audit.grade, 'S');
  assert.equal(audit.duplicates.length, 0);
  assert.equal(audit.prohibited.length, 0);
  assert.equal(audit.mobilePreview.length, 25);
});

test('9. Keyword combinator generates deduplicated candidates', () => {
  const cands = engine.generateTitleCandidates('에어라이트', '무선청소기', '경량, 강력흡입', '원룸, 차량용');
  assert.equal(cands.length, 4);
  assert.equal(cands[0], '에어라이트 원룸 경량 무선청소기');
});

test('10. Promo & Bundle simulator calculates 9 scenarios & required volume lift', () => {
  const sim = engine.simulatePromoBundles({
    sellingPrice: 39900,
    cogs: 14000,
    feeRatePct: 5.85,
    shippingCost: 3000,
    packagingCost: 500,
    giftCost: 1500,
    taxType: 'general'
  });
  assert.equal(sim.scenarios.length, 9);
  assert.equal(sim.scenarios[0].requiredVolumeLiftPct, 0);
  // 10% coupon has lower profit per order => positive volume lift required
  assert.ok(sim.scenarios[2].requiredVolumeLiftPct > 0);
  // 2-unit bundle saves shipping => higher per-order profit than single unit
  const bundle2 = sim.scenarios.find(s => s.label.includes('2개 묶음'));
  assert.ok(bundle2.netProfit > sim.baseNetProfit);
});

test('11. Static security & privacy gate (0 innerHTML, 0 eval, 0 fetch, 0 external CDN)', () => {
  const dir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1')), '..');
  const files = ['ad-seo-engine.js', 'app.js', 'index.html'].filter(f => fs.existsSync(path.join(dir, f)));
  for (const f of files) {
    const content = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(content), false, `innerHTML found in ${f}`);
    assert.equal(/\beval\s*\(/.test(content), false, `eval found in ${f}`);
    assert.equal(/\bfetch\s*\(/.test(content), false, `fetch found in ${f}`);
    assert.equal(/https?:\/\/(cdn\.|unpkg\.|cdnjs\.|fonts\.googleapis)/.test(content), false, `External CDN found in ${f}`);
  }
});

console.log(`\nALL TESTS COMPLETED: ${passed}/11 PASS`);
