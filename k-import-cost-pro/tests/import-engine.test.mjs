import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const E = require('../import-engine.js');

test('1. Business import CIF, tariff, VAT 10%, and general taxpayer VAT recovery', () => {
  const r = E.calcBusinessImport({
    unitPriceForeign: 50,
    quantity: 100,
    fxRate: 200,
    inlandForeign: 100,
    paymentFeePct: 3,
    intlFreightKrw: 100000,
    agencyFeeKrw: 20000,
    customsBrokerageKrw: 33000,
    domesticLogisticsKrw: 17000,
    kcCertCostKrw: 0,
    baseTariffPct: 10,
    ftaTariffPct: 0,
    useFtaCo: false,
    coFeeKrw: 45000,
    taxpayerType: 'general',
    targetMarginPct: 25
  });

  // goods = 50*100*200 = 1,000,000; inland = 20,000; freight = 100,000 => CIF = 1,120,000
  assert.equal(r.goodsKrw, 1000000);
  assert.equal(r.cifKrw, 1120000);
  assert.equal(r.appliedTariffKrw, 112000);
  // import VAT = (1,120,000 + 112,000) * 10% = 123,200
  assert.equal(r.importVatKrw, 123200);
  assert.equal(r.recoverableVatKrw, 123200);
  assert.equal(r.totalEffectiveCostKrw, r.totalCashOutKrw - r.importVatKrw);
  assert.equal(r.channelPricing.length, 3);
  assert.ok(r.channelPricing[0].recommendedPriceKrw > r.unitEffectiveCostKrw);
});

test('2. Korea-China FTA C/O break-even recommends FTA when tariff saving > C/O fee', () => {
  const r = E.calcBusinessImport({
    unitPriceForeign: 35,
    quantity: 200,
    fxRate: 200,
    inlandForeign: 0,
    intlFreightKrw: 100000,
    baseTariffPct: 13,
    ftaTariffPct: 0,
    useFtaCo: true,
    coFeeKrw: 45000,
    taxpayerType: 'general',
    targetMarginPct: 25
  });

  // CIF = 1,500,000; base tariff 13% = 195,000; C/O = 45,000 => net benefit = 150,000
  assert.equal(r.ftaTariffSavingKrw, 195000);
  assert.equal(r.ftaNetBenefitKrw, 150000);
  assert.equal(r.ftaRecommended, true);
  assert.equal(r.appliedTariffKrw, 0);
});

test('3. Korea-China FTA C/O warns against C/O on small orders when C/O fee > tariff saving', () => {
  const r = E.calcBusinessImport({
    unitPriceForeign: 10,
    quantity: 10,
    fxRate: 200,
    inlandForeign: 0,
    intlFreightKrw: 30000,
    baseTariffPct: 8,
    ftaTariffPct: 0,
    useFtaCo: false,
    coFeeKrw: 45000,
    taxpayerType: 'general',
    targetMarginPct: 25
  });
  // CIF = 50,000; base tariff = 4,000 < 45,000
  assert.equal(r.ftaRecommended, false);
  assert.ok(r.ftaNetBenefitKrw < 0);
});

test('4. Simplified taxpayer does not deduct import VAT from effective landed cost', () => {
  const r = E.calcBusinessImport({
    unitPriceForeign: 30,
    quantity: 100,
    fxRate: 200,
    intlFreightKrw: 80000,
    baseTariffPct: 8,
    useFtaCo: false,
    taxpayerType: 'simplified',
    targetMarginPct: 20
  });
  assert.equal(r.recoverableVatKrw, 0);
  assert.equal(r.totalEffectiveCostKrw, r.totalCashOutKrw);
});

test('5. Sea CBM vs Air volumetric weight (div 6000) & container fill percentages', () => {
  const r = E.calcFreight({
    lengthCm: 60,
    widthCm: 40,
    heightCm: 50,
    weightKg: 12,
    boxes: 10,
    cbmRateKrw: 110000,
    minCbm: 0.5,
    airRatePerKgKrw: 8500
  });
  // 1 box = 0.12 CBM, 10 boxes = 1.2 CBM => sea = 132,000
  // 1 box vol weight = 120,000 / 6000 = 20kg > 12kg actual => 10 boxes = 200kg => air = 1,700,000
  assert.ok(Math.abs(r.totalCbm - 1.2) < 1e-9);
  assert.equal(r.seaCostKrw, 132000);
  assert.equal(r.volumetricDominant, true);
  assert.equal(r.billedAirKg, 200);
  assert.equal(r.airCostKrw, 1700000);
  assert.equal(r.recommendedMode, 'sea');
  assert.ok(r.container20ftPct > 4 && r.container20ftPct < 5);
});

test('6. Minimum billed CBM is enforced for small sea shipments', () => {
  const r = E.calcFreight({
    lengthCm: 30,
    widthCm: 30,
    heightCm: 30,
    weightKg: 2,
    boxes: 1,
    cbmRateKrw: 100000,
    minCbm: 0.5,
    airRatePerKgKrw: 8000
  });
  assert.equal(r.billedCbm, 0.5);
  assert.equal(r.seaCostKrw, 50000);
  assert.equal(r.recommendedMode, 'air');
});

test('7. Personal direct import: US $200 duty-free vs US excluded item $150 taxable', () => {
  const freeUs = E.calcPersonalDirectImport({
    origin: 'US',
    isExcludedItem: false,
    itemUsd: 190,
    intlFreightUsd: 20,
    fxUsdKrw: 1400,
    tariffRatePct: 8
  });
  assert.equal(freeUs.thresholdUsd, 200);
  assert.equal(freeUs.isDutyFree, true);
  assert.equal(freeUs.totalTaxKrw, 0);

  const excludedUs = E.calcPersonalDirectImport({
    origin: 'US',
    isExcludedItem: true,
    itemUsd: 190,
    intlFreightUsd: 20,
    fxUsdKrw: 1400,
    tariffRatePct: 8
  });
  assert.equal(excludedUs.thresholdUsd, 150);
  assert.equal(excludedUs.isDutyFree, false);
  // Full CIF = (190 + 20) * 1400 = 294,000
  assert.equal(excludedUs.taxableCifKrw, 294000);
  assert.equal(excludedUs.tariffKrw, Math.round(294000 * 0.08));
  assert.equal(excludedUs.vatKrw, Math.round((294000 + excludedUs.tariffKrw) * 0.10));
});

test('8. Personal direct import: Non-US $150 threshold boundary', () => {
  const atLimit = E.calcPersonalDirectImport({
    origin: 'OTHER',
    isExcludedItem: false,
    itemUsd: 150,
    intlFreightUsd: 15,
    fxUsdKrw: 1430,
    tariffRatePct: 13
  });
  assert.equal(atLimit.isDutyFree, true);
  assert.equal(atLimit.totalTaxKrw, 0);

  const overLimit = E.calcPersonalDirectImport({
    origin: 'OTHER',
    isExcludedItem: false,
    itemUsd: 151,
    intlFreightUsd: 15,
    fxUsdKrw: 1430,
    tariffRatePct: 13
  });
  assert.equal(overLimit.isDutyFree, false);
  assert.ok(overLimit.totalTaxKrw > 50000);
});

test('9. Multi-SKU allocation conserves shared freight and supports CBM vs value weighting', () => {
  const skus = [
    { name: 'Item A', qty: 100, unitForeign: 10, cbm: 0.25, tariffPct: 8 },
    { name: 'Item B', qty: 50, unitForeign: 60, cbm: 0.75, tariffPct: 0 }
  ];
  const byCbm = E.allocateMultiSku({
    skus,
    fxRate: 200,
    sharedIntlFreightKrw: 200000,
    sharedCustomsKrw: 40000,
    sharedDomesticKrw: 20000,
    method: 'cbm',
    targetMarginPct: 25
  });
  assert.equal(byCbm.rows[0].allocFreightKrw, 50000);
  assert.equal(byCbm.rows[1].allocFreightKrw, 150000);
  assert.equal(byCbm.totals.freightKrw, 200000);

  const byVal = E.allocateMultiSku({
    skus,
    fxRate: 200,
    sharedIntlFreightKrw: 200000,
    sharedCustomsKrw: 40000,
    sharedDomesticKrw: 20000,
    method: 'value',
    targetMarginPct: 25
  });
  // Goods A = 200,000 (25%), Goods B = 600,000 (75%)
  assert.equal(byVal.rows[0].allocFreightKrw, 50000);
  assert.equal(byVal.rows[1].allocFreightKrw, 150000);
});

test('10. UTF-8 BOM CSV generation properly escapes commas and quotes', () => {
  const res = E.allocateMultiSku({
    skus: [{ name: '실리콘, "고급" 매트', qty: 10, unitForeign: 20, cbm: 0.1, tariffPct: 8 }],
    fxRate: 200,
    sharedIntlFreightKrw: 20000,
    sharedCustomsKrw: 33000,
    sharedDomesticKrw: 5000,
    method: 'cbm',
    targetMarginPct: 25
  });
  const csv = E.buildMultiSkuCsv(res);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"실리콘, ""고급"" 매트"'));
});

test('11. Static security gate: zero innerHTML, eval, fetch, or external CDN in app code', () => {
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const file of ['index.html', 'app.js', 'import-engine.js']) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.equal(/\.innerHTML\s*=/.test(content), false, `${file} must not use innerHTML`);
    assert.equal(/\beval\s*\(/.test(content), false, `${file} must not use eval`);
    assert.equal(/\bfetch\s*\(/.test(content), false, `${file} must not use fetch`);
    assert.equal(/https?:\/\/cdn\./i.test(content), false, `${file} must not load external CDN`);
  }
});
