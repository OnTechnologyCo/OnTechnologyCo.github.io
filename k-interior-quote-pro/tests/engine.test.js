const assert = require('assert');
const E = require('../engine.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL: ${name}\n   -> ${err.message}`);
  }
}

console.log('=== K-Interior & Remodeling Quote Pro v1.0 Engine Tests ===');

test('1. buildDefaultBom generates 12 trades and scales with pyeong & grade', () => {
  const std34 = E.buildDefaultBom('apt_full', 34, 'standard');
  const prem34 = E.buildDefaultBom('apt_full', 34, 'premium');
  assert.strictEqual(std34.length, 12);
  const sumStd = std34.reduce((a, b) => a + b.benchmarkAmount, 0);
  const sumPrem = prem34.reduce((a, b) => a + b.benchmarkAmount, 0);
  assert(sumStd > 50000000 && sumStd < 80000000, `Unexpected 34py std sum: ${sumStd}`);
  assert(sumPrem > sumStd * 1.3, 'Premium should be significantly higher than standard');
});

test('2. analyzeQuoteBom calculates overhead, VAT, capitalExp split, and overpriced verdict', () => {
  const bom = E.buildDefaultBom('apt_full', 34, 'standard');
  const res = E.analyzeQuoteBom({
    pyeong: 34,
    overheadRate: 8,
    items: bom,
    vendorQuoteSupply: 90000000
  });
  assert.strictEqual(res.pyeong, 34);
  assert(Math.abs(res.sqm - 112.4) < 0.1);
  assert.strictEqual(res.supplyActual, res.directActual + res.overheadActual);
  assert.strictEqual(res.totalInclVat, res.supplyActual + res.vatActual);
  assert(res.capitalExpSupply > 0 && res.revenueExpSupply > 0);
  assert.strictEqual(res.capitalExpSupply + res.revenueExpSupply, res.supplyActual);
  assert.strictEqual(res.verdictLevel, 'danger', '90M quote for 34py std should trigger danger overpriced');
  assert(res.topTrades.length === 3);
});

test('3. analyzeQuoteBom flags ultra-low quote (hidden extra cost risk)', () => {
  const bom = E.buildDefaultBom('cafe', 15, 'standard');
  const res = E.analyzeQuoteBom({
    pyeong: 15,
    overheadRate: 8,
    items: bom,
    vendorQuoteSupply: 25000000
  });
  assert.strictEqual(res.verdictLevel, 'danger');
  assert(res.vendorDiffPct < -20);
});

test('4. calcProgressiveIncomeTax accurately computes 2026 brackets + 10% local tax', () => {
  const t1 = E.calcProgressiveIncomeTax(14000000);
  assert.strictEqual(t1.nationalTax, 840000);
  assert.strictEqual(t1.localTax, 84000);
  assert.strictEqual(t1.totalTax, 924000);

  const t2 = E.calcProgressiveIncomeTax(100000000);
  // 100M * 0.35 - 15.44M = 19.56M national, 1.956M local = 21.516M
  assert.strictEqual(t2.nationalTax, 19560000);
  assert.strictEqual(t2.totalTax, 21516000);
});

test('5. compareCashDiscountVsTax (residential) shows capitalExp deduction beats 10% VAT at high gain', () => {
  const res = E.compareCashDiscountVsTax({
    mode: 'residential',
    totalSupply: 60000000,
    capitalExpSupply: 30000000,
    cashDiscountRate: 10,
    capitalGainProfit: 300000000,
    holdingYears: 4,
    oneHouseHighPrice: false
  });
  assert.strictEqual(res.mode, 'residential');
  assert.strictEqual(res.capitalExpDeductible, 33000000);
  assert(res.cgtTaxSaved > 10000000, `Expected >10M CGT saved, got ${res.cgtTaxSaved}`);
  assert(res.netBenefitFullInvoice > 0, 'Full invoice should beat 10% cash discount');
  assert(res.netBenefitCapitalOnly > res.netBenefitFullInvoice);
});

test('6. compareCashDiscountVsTax (residential 1-house <= 1.2B exempt) yields 0 CGT saved', () => {
  const res = E.compareCashDiscountVsTax({
    mode: 'residential',
    totalSupply: 50000000,
    capitalExpSupply: 20000000,
    capitalGainProfit: 200000000,
    holdingYears: 5,
    oneHouseHighPrice: true,
    salePrice: 1100000000
  });
  assert.strictEqual(res.taxableRatioPct, 0);
  assert.strictEqual(res.cgtTaxSaved, 0);
});

test('7. compareCashDiscountVsTax (commercial general taxpayer) shows massive invoice advantage', () => {
  const res = E.compareCashDiscountVsTax({
    mode: 'commercial',
    taxpayerType: 'general',
    totalSupply: 50000000,
    cashDiscountRate: 10,
    bizTaxRate: 24
  });
  assert.strictEqual(res.vatCredit, 5000000);
  // 50M * 24% * 1.1 = 13.2M income tax saved
  assert.strictEqual(res.incomeTaxSaved, 13200000);
  assert.strictEqual(res.invoiceAdvantage, 13200000);
  assert.strictEqual(res.recLevel, 'safe');
});

test('8. analyzeMilestoneAndRisk detects >50% upfront risk and computes delay penalty', () => {
  const risky = E.analyzeMilestoneAndRisk({
    totalContractInclVat: 50000000,
    pctContract: 20,
    pctStart: 40,
    pctMid: 30,
    pctFinal: 10,
    pctRetention: 0,
    warrantyRatePct: 5,
    delayDays: 10,
    dailyDelayRate: 0.1,
    dailyExtraCost: 100000
  });
  assert.strictEqual(risky.upfrontPct, 60);
  assert.strictEqual(risky.riskLevel, 'danger');
  assert.strictEqual(risky.warrantyDeposit, 2500000);
  assert.strictEqual(risky.dailyDelayPenalty, 50000);
  assert.strictEqual(risky.totalDelayPenalty, 500000);
  assert.strictEqual(risky.totalCombinedDamage, 1500000);
  assert.strictEqual(risky.licenseRequired, true);
});

test('9. analyzeMilestoneAndRisk approves safe standard 10/30/30/20/10 split', () => {
  const safe = E.analyzeMilestoneAndRisk({
    totalContractInclVat: 40000000,
    pctContract: 10,
    pctStart: 30,
    pctMid: 30,
    pctFinal: 20,
    pctRetention: 10
  });
  assert.strictEqual(safe.sumPct, 100);
  assert.strictEqual(safe.riskLevel, 'safe');
});

test('10. analyzeCommercialRoi computes 5-year depreciation, demolition grant, and payback months', () => {
  const roi = E.analyzeCommercialRoi({
    supplyCost: 50000000,
    pyeong: 15,
    bizTaxRate: 24,
    monthlyNetProfit: 4000000,
    restorePerPyeong: 200000,
    leaseMonths: 24,
    includeDemolitionGrant: true
  });
  assert.strictEqual(roi.schedule.length, 5);
  assert.strictEqual(roi.schedule[4].bookValue, 0);
  assert.strictEqual(roi.totalTaxShield, 13200000);
  assert.strictEqual(roi.grossRestoreCost, 3000000);
  assert.strictEqual(roi.demolitionGrantEst, 3000000);
  assert.strictEqual(roi.netRestoreCost, 0);
  assert.strictEqual(roi.effectiveNetOutlay, 36800000);
  assert.strictEqual(roi.paybackMonthsNet, 9.2);
  assert.strictEqual(roi.roiLevel, 'safe');
});

test('11. generateLegalTemplate produces all 4 non-empty bound legal documents', () => {
  const ctx = {
    clientName: '김민수',
    vendorName: '(주)서울인테리어',
    siteAddress: '서울 강남구 역삼동 100',
    projectName: '34평 아파트 올수리',
    pyeong: 34,
    supplyAmount: 65000000,
    vatAmount: 6500000,
    delayDays: 10,
    dailyDelayRate: 0.1,
    totalDelayPenalty: 715000,
    warrantyRatePct: 5,
    warrantyDeposit: 3575000,
    capitalExpSupply: 21000000
  };
  ['contract_clauses', 'tax_invoice_request', 'delay_notice', 'defect_claim'].forEach((type) => {
    const doc = E.generateLegalTemplate(type, ctx);
    assert(doc.includes('김민수'), `${type} missing clientName`);
    assert(doc.includes('(주)서울인테리어'), `${type} missing vendorName`);
    assert(doc.length > 300, `${type} too short`);
  });
});

test('12. generateBomCsv outputs UTF-8 BOM and valid summary rows', () => {
  const bom = E.buildDefaultBom('apt_full', 34, 'standard');
  const res = E.analyzeQuoteBom({ pyeong: 34, overheadRate: 8, items: bom });
  const csv = E.generateBomCsv(res, '34평 올수리');
  assert(csv.startsWith('\uFEFF'), 'Missing UTF-8 BOM');
  assert(csv.includes('공급가액 합계'));
  assert(csv.includes('총 합계(부가세 포함)'));
});

console.log(`\nResult: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
