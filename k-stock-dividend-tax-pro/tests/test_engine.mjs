import assert from 'node:assert/strict';
import engine from '../engine.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. Overseas cap gain under 2.5M basic deduction -> 0 tax', () => {
  const res = engine.calculateOverseasCapGain([
    { ticker: 'NVDA', buyAmountKrw: 10000000, sellAmountKrw: 12400000, feesKrw: 20000, status: 'realized' }
  ]);
  assert.equal(res.netRealizedProfit, 2380000);
  assert.equal(res.baseTaxable, 0);
  assert.equal(res.baseTotalTax, 0);
});

test('2. Overseas cap gain 12.5M -> 10M taxable -> 2.2M tax (20% + 2%)', () => {
  const res = engine.calculateOverseasCapGain([
    { ticker: 'TSLA', buyAmountKrw: 20000000, sellAmountKrw: 32500000, feesKrw: 0, status: 'realized' }
  ]);
  assert.equal(res.baseTaxable, 10000000);
  assert.equal(res.baseNationalTax, 2000000);
  assert.equal(res.baseLocalTax, 200000);
  assert.equal(res.baseTotalTax, 2200000);
});

test('3. Tax-Loss Harvesting offsets realized gain & computes exact tax savings', () => {
  const res = engine.calculateOverseasCapGain([
    { ticker: 'NVDA', buyAmountKrw: 20000000, sellAmountKrw: 32500000, feesKrw: 0, status: 'realized' },
    { ticker: 'INTC', buyAmountKrw: 15000000, sellAmountKrw: 10000000, feesKrw: 0, status: 'unrealized' }
  ], { applyHarvesting: true });
  assert.equal(res.baseTotalTax, 2200000);
  assert.equal(res.unrealizedLossAvailable, 5000000);
  assert.equal(res.actualHarvestLossUsed, 5000000);
  assert.equal(res.harvestedTaxable, 5000000);
  assert.equal(res.harvestedTotalTax, 1100000);
  assert.equal(res.potentialTaxSavings, 1100000);
});

test('4. Spouse gift strategy (<=600M, held >=12 months) eliminates capital gains tax', () => {
  const res = engine.calculateGiftTaxStrategy({
    buyAmountKrw: 100000000,
    currentValueKrw: 200000000,
    relation: 'spouse',
    priorGifts10YKrw: 0,
    holdMonthsAfterGift: 13
  });
  assert.equal(res.carryoverApplies, false);
  assert.equal(res.netGiftTax, 0);
  assert.equal(res.totalTaxViaGift, 0);
  assert.equal(res.directCapGainTax, Math.round((100000000 - 2500000) * 0.22));
  assert.equal(res.recommended, true);
});

test('5. Gift sold within 12 months triggers 2025+ carryover tax rule', () => {
  const res = engine.calculateGiftTaxStrategy({
    buyAmountKrw: 100000000,
    currentValueKrw: 200000000,
    relation: 'spouse',
    priorGifts10YKrw: 0,
    holdMonthsAfterGift: 6
  });
  assert.equal(res.carryoverApplies, true);
  assert.equal(res.recommended, false);
  assert.equal(res.netTaxSavings, 0);
});

test('6. Adult child gift exceeding 50M exemption computes progressive gift tax with 3% credit', () => {
  const res = engine.calculateGiftTaxStrategy({
    buyAmountKrw: 50000000,
    currentValueKrw: 150000000,
    relation: 'adultChild',
    priorGifts10YKrw: 0,
    holdMonthsAfterGift: 14
  });
  // giftTaxBase = 100M -> 10% = 10M, 3% credit = 300k -> netGiftTax = 9.7M
  assert.equal(res.giftTaxBase, 100000000);
  assert.equal(res.netGiftTax, 9700000);
  assert.equal(res.recommended, true);
  assert.ok(res.netTaxSavings > 10000000);
});

test('7. Dividend <= 20M stays separate taxation & no comprehensive tax', () => {
  const res = engine.calculateDividendAndCompTax({
    domesticDividendKrw: 8000000,
    foreignDividendKrw: 6000000,
    interestIncomeKrw: 4000000,
    otherTaxableIncomeKrw: 60000000,
    subscriberType: 'employee'
  });
  assert.equal(res.totalFinancialIncome, 18000000);
  assert.equal(res.isComprehensiveTarget, false);
  assert.equal(res.additionalMayTax, 0);
  assert.equal(res.estimatedExtraNhiAnnual, 0);
});

test('8. Dividend > 20M triggers comprehensive income tax & employee extra NHI', () => {
  const res = engine.calculateDividendAndCompTax({
    domesticDividendKrw: 25000000,
    foreignDividendKrw: 10000000,
    interestIncomeKrw: 5000000,
    otherTaxableIncomeKrw: 80000000,
    subscriberType: 'employee'
  });
  assert.equal(res.totalFinancialIncome, 40000000);
  assert.equal(res.isComprehensiveTarget, true);
  assert.equal(res.excessFinancialIncome, 20000000);
  assert.ok(res.additionalMayTax > 0);
  assert.ok(res.estimatedExtraNhiAnnual > 1500000);
});

test('9. Dependent with >20M total income gets NHI disqualification flag', () => {
  const res = engine.calculateDividendAndCompTax({
    domesticDividendKrw: 22000000,
    foreignDividendKrw: 0,
    interestIncomeKrw: 0,
    otherTaxableIncomeKrw: 0,
    subscriberType: 'dependent'
  });
  assert.equal(res.dependentDisqualified, true);
  assert.ok(res.estimatedExtraNhiAnnual > 1700000);
});

test('10. Account comparison ranks Pension/ISA higher after-tax than US Direct on 10Y growth', () => {
  const res = engine.compareInvestmentAccounts({
    principalKrw: 100000000,
    years: 10,
    annualPriceReturnPct: 8,
    annualDivYieldPct: 2,
    isaType: 'seomin',
    pensionWithdrawRatePct: 5.5
  });
  assert.equal(res.accounts.length, 4);
  const usDirect = res.accounts.find(a => a.mode === 'us_direct');
  const isa = res.accounts.find(a => a.mode === 'isa');
  const pension = res.accounts.find(a => a.mode === 'pension');
  assert.ok(isa.netValue > usDirect.netValue);
  assert.ok(pension.netValue > usDirect.netValue);
  assert.ok(res.maxAfterTaxAdvantage > 10000000);
});

console.log(`\nALL ${passed} TESTS PASSED`);
