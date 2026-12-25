'use strict';

const assert = require('assert');
const E = require('../engine.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}: ${err.message}`);
    failed++;
  }
}

console.log('K-Commercial Lease & Key-Money Pro v1.0 — Unit Test Suite');

test('1. Seoul conversion deposit within 900M cap & 5% excess detection', () => {
  const res = E.analyzeLeaseProtection({
    region: 'seoul',
    deposit: 50000000,
    monthlyRent: 3500000,
    proposedDeposit: 55000000,
    proposedMonthlyRent: 3850000,
    bokBaseRatePct: 2.5,
    usedYears: 2,
    contractEndDate: '2026-10-31',
  });
  assert.strictEqual(res.conversionDeposit, 400000000);
  assert.strictEqual(res.isWithinCap, true);
  assert.strictEqual(res.statutoryConversionRatePct, 11.25); // min(12, 2.5*4.5)
  assert.strictEqual(res.exceeds5PctCap, true);
  assert.strictEqual(res.remainingRenewalYears, 8);
  assert.strictEqual(res.renewalNoticeStart, '2026-04-30');
  assert.strictEqual(res.renewalNoticeEnd, '2026-09-30');
  assert.strictEqual(res.monthlyExcessOverCap > 0, true);
});

test('2. High BOK base rate clamps statutory conversion rate at 12.0%', () => {
  const res = E.analyzeLeaseProtection({
    region: 'seoul',
    deposit: 100000000,
    monthlyRent: 5000000,
    bokBaseRatePct: 3.5,
  });
  assert.strictEqual(res.statutoryConversionRatePct, 12.0); // 3.5*4.5=15.75 -> clamped to 12.0
});

test('3. Conversion deposit exceeding regional cap disables 5% cap but keeps 10y renewal & key-money protection', () => {
  const res = E.analyzeLeaseProtection({
    region: 'seoul',
    deposit: 200000000,
    monthlyRent: 8000000, // 2억 + 8억 = 10억 > 9억
    proposedDeposit: 200000000,
    proposedMonthlyRent: 9500000,
    usedYears: 3,
  });
  assert.strictEqual(res.conversionDeposit, 1000000000);
  assert.strictEqual(res.isWithinCap, false);
  assert.strictEqual(res.exceeds5PctCap, false);
  assert.strictEqual(res.protections.fivePercentRentCap, false);
  assert.strictEqual(res.protections.tenYearRenewal, true);
  assert.strictEqual(res.protections.keyMoneyProtection, true);
});

test('4. Small tenant top-priority repayment eligibility in Seoul & Other regions', () => {
  const seoulSmall = E.analyzeLeaseProtection({
    region: 'seoul',
    deposit: 30000000,
    monthlyRent: 300000, // 30M + 30M = 60M <= 65M
  });
  assert.strictEqual(seoulSmall.isSmallTenant, true);
  assert.strictEqual(seoulSmall.topPriorityAmount, 22000000);

  const otherSmall = E.analyzeLeaseProtection({
    region: 'other',
    deposit: 8000000,
    monthlyRent: 200000, // 8M + 20M = 28M <= 30M
  });
  assert.strictEqual(otherSmall.isSmallTenant, true);
  assert.strictEqual(otherSmall.topPriorityAmount, 8000000); // capped by deposit
});

test('5. Key-money 60% deemed expense -> 8.8% withholding tax & comprehensive transfer VAT exemption', () => {
  const std = E.analyzeKeyMoneyAndInterior({
    floorKeyMoney: 25000000,
    facilityKeyMoney: 20000000,
    businessKeyMoney: 15000000, // total 60M
    appraisalKeyMoney: 55000000,
    isComprehensiveTransfer: false,
    interiorCost: 45000000,
    interiorUsedMonths: 24,
    areaPyeong: 15,
  });
  assert.strictEqual(std.totalKeyMoney, 60000000);
  assert.strictEqual(std.deemedExpense60, 36000000);
  assert.strictEqual(std.otherIncomeAmount, 24000000);
  assert.strictEqual(std.incomeTaxWithheld, 4800000);
  assert.strictEqual(std.localTaxWithheld, 480000);
  assert.strictEqual(std.totalWithholdingTax, 5280000); // 8.8%
  assert.strictEqual(std.effectiveWithholdingRatePct, 8.8);
  assert.strictEqual(std.requiresComprehensiveTaxFiling, true);
  assert.strictEqual(std.vatAmount, 6000000);
  assert.strictEqual(std.damagesClaimCap, 55000000);
  assert.strictEqual(std.monthlyDepreciation, 750000);
  assert.strictEqual(std.accumulatedDepreciation, 18000000);
  assert.strictEqual(std.remainingBookValue, 27000000);
  assert.strictEqual(std.demolitionSupportBase400, 3000000);

  const comp = E.analyzeKeyMoneyAndInterior({
    floorKeyMoney: 0,
    facilityKeyMoney: 5000000,
    businessKeyMoney: 0,
    isComprehensiveTransfer: true,
    areaPyeong: 35,
  });
  assert.strictEqual(comp.vatAmount, 0);
  assert.strictEqual(comp.requiresComprehensiveTaxFiling, false); // 5M * 40% = 2M <= 3M
  assert.strictEqual(comp.demolitionSupportBase400, 4000000);
  assert.strictEqual(comp.demolitionSupportExpanded600, 6000000);
});

test('6. Brokerage fee under-50M multiplier (x70) vs standard (x100) & deemed rent VAT', () => {
  const under50 = E.analyzeBrokerageAndCosts({
    deposit: 10000000,
    monthlyRent: 300000, // 10M + 30M = 40M < 50M -> 10M + 21M = 31M
    maintenanceFee: 50000,
    brokerageRatePct: 0.9,
    brokerVatApplicable: true,
    deemedInterestRatePct: 3.1,
    tenantPaysDeemedVat: false,
    monthlyRevenue: 5000000,
  });
  assert.strictEqual(under50.isUnder50M, true);
  assert.strictEqual(under50.brokerageDealAmount, 31000000);
  assert.strictEqual(under50.negotiatedBrokerageFee, 279000);
  assert.strictEqual(under50.brokerageVat, 27900);
  assert.strictEqual(under50.totalBrokeragePayable, 306900);
  assert.strictEqual(under50.annualDeemedRent, 310000);
  assert.strictEqual(under50.annualDeemedVat, 31000);
  assert.strictEqual(under50.rentToSalesPct, 7.0); // 350k / 5M = 7%
  assert.strictEqual(under50.rentBurdenLevel, 'safe');

  const highBurden = E.analyzeBrokerageAndCosts({
    deposit: 50000000,
    monthlyRent: 4000000,
    maintenanceFee: 500000,
    brokerageRatePct: 0.8,
    brokerVatApplicable: false,
    deemedInterestRatePct: 3.1,
    tenantPaysDeemedVat: true,
    monthlyRevenue: 25000000, // 4.5M / 25M = 18% -> danger
  });
  assert.strictEqual(highBurden.isUnder50M, false);
  assert.strictEqual(highBurden.brokerageDealAmount, 450000000);
  assert.strictEqual(highBurden.brokerageVat, 0);
  assert.strictEqual(highBurden.rentBurdenLevel, 'danger');
  assert.strictEqual(highBurden.cost5YExVat, 4500000 * 60);
});

test('7. All 4 notice/clause templates generate cleanly without placeholders', () => {
  const sim = E.runFullSimulation(E.PRESETS.seoul_cafe);
  for (const docType of ['special_clauses', 'renewal_notice', 'rent_cap_objection', 'key_money_request']) {
    const txt = E.generateNoticeDocument(docType, sim.input, sim.protection, sim.keyMoney, sim.costs);
    assert.strictEqual(typeof txt, 'string');
    assert.strictEqual(txt.length > 150, true);
    assert.strictEqual(txt.includes('NaN'), false);
    assert.strictEqual(txt.includes('undefined'), false);
  }
});

test('8. UTF-8 BOM CSV export contains key fields and no NaN', () => {
  const sim = E.runFullSimulation(E.PRESETS.bundang_restaurant);
  const csv = E.buildSummaryCsv(sim);
  assert.strictEqual(csv.charCodeAt(0), 0xFEFF);
  assert.strictEqual(csv.includes('환산보증금'), true);
  assert.strictEqual(csv.includes('권리금'), true);
  assert.strictEqual(csv.includes('간주임대료'), true);
  assert.strictEqual(csv.includes('NaN'), false);
});

test('9. All 4 presets execute without errors or NaN values', () => {
  Object.keys(E.PRESETS).forEach((k) => {
    const sim = E.runFullSimulation(E.PRESETS[k]);
    const serialized = JSON.stringify(sim);
    assert.strictEqual(serialized.includes('NaN'), false);
    assert.strictEqual(sim.protection.conversionDeposit > 0, true);
    assert.strictEqual(sim.costs.monthlyFixedIncVat > 0, true);
  });
});

console.log(`\nResult: ${passed}/${passed + failed} passed`);
if (failed > 0) process.exit(1);
