import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENCIES,
  compareRemittanceChannels,
  calculatePlatformSettlement,
  calculateExportZeroRatedVat,
  buildFxLedgerAndCsv,
} from '../engine.js';

test('compareRemittanceChannels (receive): Wise/digital FX beats branch SWIFT', () => {
  const res = compareRemittanceChannels({
    direction: 'receive',
    currency: 'USD',
    foreignAmount: 2000,
    baseRate: 1450,
    usdRate: 1450,
    annualCount: 12,
  });
  assert.equal(res.midMarketKrw, 2900000);
  assert.equal(res.results.length, 5);
  assert.ok(res.best.netKrw > res.worst.netKrw);
  assert.equal(res.worst.id, 'bank_branch_receive');
  assert.ok(res.bestVsWorstDiffKrw > 40000, 'Expected >40,000 KRW difference vs branch');
  assert.equal(res.annualSavingsKrw, res.bestVsWorstDiffKrw * 12);
});

test('compareRemittanceChannels (receive): under $100 waives Korean bank ₩10,000 receive fee', () => {
  const small = compareRemittanceChannels({
    direction: 'receive',
    currency: 'USD',
    foreignAmount: 80,
    baseRate: 1450,
    usdRate: 1450,
  });
  const bank80 = small.results.find((r) => r.id === 'bank_fx_80');
  // Only intermediary $15 * 1450 = 21750, no 10,000 receive fee
  assert.equal(bank80.fixedAndIntermediaryKrw, 21750);
});

test('compareRemittanceChannels (send): fintech beats branch SWIFT with lowest KRW cost', () => {
  const res = compareRemittanceChannels({
    direction: 'send',
    currency: 'USD',
    foreignAmount: 3000,
    baseRate: 1450,
    usdRate: 1450,
    annualCount: 6,
  });
  assert.equal(res.results.length, 5);
  assert.ok(res.best.netKrw < res.worst.netKrw);
  assert.equal(res.worst.id, 'bank_branch_swift');
  assert.ok(res.best.id === 'moin_sentbe_send' || res.best.id === 'wise_send');
  assert.ok(res.bestVsWorstDiffKrw > 80000);
});

test('compareRemittanceChannels: supports JPY currency scaling', () => {
  const res = compareRemittanceChannels({
    direction: 'send',
    currency: 'JPY',
    foreignAmount: 500000,
    baseRate: CURRENCIES.JPY.defaultRate,
    usdRate: 1450,
  });
  assert.equal(res.midMarketKrw, 4825000);
  assert.ok(res.best.netKrw > 4825000);
});

test('calculatePlatformSettlement: YouTube AdSense W-8BEN vs no W-8BEN tax savings', () => {
  const withForm = calculatePlatformSettlement({
    platformId: 'youtube_adsense',
    grossForeign: 5000,
    usSharePct: 30,
    hasW8ben: true,
    depositRate: 1450,
    convertRate: 1470,
  });
  const withoutForm = calculatePlatformSettlement({
    platformId: 'youtube_adsense',
    grossForeign: 5000,
    usSharePct: 30,
    hasW8ben: false,
    depositRate: 1450,
    convertRate: 1470,
  });
  // With W-8BEN: 5000 * 30% * 10% = $150; Without: 5000 * 24% = $1,200 -> saves $1,050
  assert.equal(withForm.withholdingTaxForeign, 150);
  assert.equal(withoutForm.withholdingTaxForeign, 1200);
  assert.equal(withForm.w8benSavingsForeign, 1050);
  assert.ok(withForm.fxGainLossKrw > 0, 'Higher convertRate should produce FX gain');
});

test('calculatePlatformSettlement: Apple Small Business 15% vs Standard 30%', () => {
  const small = calculatePlatformSettlement({
    platformId: 'apple_small_biz',
    grossForeign: 10000,
    hasW8ben: true,
    depositRate: 1450,
  });
  const std = calculatePlatformSettlement({
    platformId: 'apple_standard',
    grossForeign: 10000,
    hasW8ben: true,
    depositRate: 1450,
  });
  assert.equal(small.platformFeeForeign, 1500);
  assert.equal(std.platformFeeForeign, 3000);
  assert.equal(small.withholdingTaxForeign, 0);
  assert.ok(small.netKrwAtDeposit > std.netKrwAtDeposit);
});

test('calculateExportZeroRatedVat: General taxpayer gets 100% input VAT refund on pure export', () => {
  const res = calculateExportZeroRatedVat({
    zeroRatedExportKrw: 80000000,
    domesticSalesKrw: 0,
    deductiblePurchasesKrw: 20000000,
    isEarlyRefund: true,
  });
  assert.equal(res.generalOutputVatKrw, 0);
  assert.equal(res.generalInputVatKrw, 2000000);
  assert.equal(res.generalRefundKrw, 2000000);
  assert.equal(res.earlyRefundEligible, true);
  assert.equal(res.simplifiedRefundKrw, 0);
  assert.equal(res.generalAdvantageKrw, 2000000);
  assert.ok(res.recommendedType.includes('일반과세자'));
});

test('calculateExportZeroRatedVat: High domestic sales + low purchases favors Simplified taxpayer', () => {
  const res = calculateExportZeroRatedVat({
    zeroRatedExportKrw: 5000000,
    domesticSalesKrw: 40000000,
    deductiblePurchasesKrw: 2000000,
  });
  assert.equal(res.simplifiedExempt, true);
  assert.equal(res.simplifiedPayableKrw, 0);
  assert.equal(res.generalPayableKrw, 3800000);
  assert.ok(res.generalAdvantageKrw < 0);
  assert.ok(res.recommendedType.includes('간이과세자'));
});

test('buildFxLedgerAndCsv: computes totals and outputs UTF-8 BOM CSV with proper escaping', () => {
  const ledger = buildFxLedgerAndCsv([
    { date: '2026-11-21', source: 'Google, LLC (AdSense)', currency: 'USD', foreignAmount: 1200, feeForeign: 10, fxRate: 1450, zeroRated: true },
    { date: '2026-12-05', source: 'Apple Distribution', currency: 'USD', foreignAmount: 800, feeForeign: 0, fxRate: 1460, zeroRated: true },
  ]);
  assert.equal(ledger.rows.length, 2);
  assert.equal(ledger.totals.grossKrw, 1200 * 1450 + 800 * 1460);
  assert.equal(ledger.totals.feeKrw, 10 * 1450);
  assert.equal(ledger.totals.netKrw, ledger.totals.grossKrw - ledger.totals.feeKrw);
  assert.ok(ledger.csvWithBom.startsWith('\uFEFF'));
  assert.ok(ledger.csvWithBom.includes('"Google, LLC (AdSense)"'));
});
