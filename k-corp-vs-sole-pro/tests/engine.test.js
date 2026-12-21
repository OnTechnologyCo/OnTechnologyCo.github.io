'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../engine.js');

test('1. Progressive income tax brackets (2026) match statutory thresholds', () => {
  const b1 = engine.calcProgressiveIncomeTax(14000000);
  assert.equal(b1.national, 840000);
  assert.equal(b1.local, 84000);
  assert.equal(b1.marginalRate, 0.06);

  const b3 = engine.calcProgressiveIncomeTax(88000000);
  assert.equal(b3.national, 88000000 * 0.24 - 5760000);
  assert.equal(b3.marginalRate, 0.24);

  const b5 = engine.calcProgressiveIncomeTax(200000000);
  assert.equal(b5.national, 200000000 * 0.38 - 19940000);
  assert.equal(b5.marginalRate, 0.38);
});

test('2. Corporate tax brackets (2026): 9% up to 200M, 19% above 200M', () => {
  const c1 = engine.calcCorporateTax(200000000);
  assert.equal(c1.national, 18000000);
  assert.equal(c1.local, 1800000);
  assert.equal(c1.marginalRate, 0.09);

  const c2 = engine.calcCorporateTax(300000000);
  assert.equal(c2.national, 18000000 + 100000000 * 0.19);
  assert.equal(c2.marginalRate, 0.19);
});

test('3. Sole proprietor faithful filing threshold triggers by sector', () => {
  const retailHit = engine.calcSoleProprietor({
    operatingProfit: 180000000,
    annualRevenue: 1600000000,
    sector: 'retail'
  });
  assert.equal(retailHit.isFaithfulFiling, true);

  const serviceMiss = engine.calcSoleProprietor({
    operatingProfit: 120000000,
    annualRevenue: 450000000,
    sector: 'service'
  });
  assert.equal(serviceMiss.isFaithfulFiling, false);
});

test('4. Regional insurance caps NPS at monthly ceiling and adds property health premium', () => {
  const noProp = engine.calcRegionalInsurance(200000000, 0);
  const withProp = engine.calcRegionalInsurance(200000000, 500000000);
  assert.equal(noProp.npsAnnual, Math.round(6370000 * 0.09 * 12));
  assert.ok(withProp.nhisAnnual > noProp.nhisAnnual);
});

test('5. Corporation saves significant tax vs sole proprietor at 200M profit', () => {
  const cmp = engine.compareSoleVsCorp({
    operatingProfit: 200000000,
    annualRevenue: 600000000,
    sector: 'service',
    ceoSalary: 72000000,
    ceoDividend: 20000000,
    dependents: 2,
    yellowUmbrella: 3000000
  });
  assert.ok(cmp.annualSavings > 10000000, `Expected >10M savings, got ${cmp.annualSavings}`);
  assert.equal(cmp.fiveYearSavings, cmp.annualSavings * 5);
  assert.ok(cmp.breakevenProfit !== null && cmp.breakevenProfit <= 150000000);
});

test('6. Dividend over 20M triggers financial comprehensive tax and extra NHIS', () => {
  const under = engine.calcCorporation({
    operatingProfit: 250000000,
    ceoSalary: 72000000,
    ceoDividend: 20000000
  });
  const over = engine.calcCorporation({
    operatingProfit: 250000000,
    ceoSalary: 72000000,
    ceoDividend: 60000000
  });
  assert.equal(under.isFinancialComprehensive, false);
  assert.equal(under.extraNhisTotal, 0);
  assert.equal(over.isFinancialComprehensive, true);
  assert.ok(over.extraNhisTotal > 0);
  assert.ok(over.dividendTotalTax > under.dividendTotalTax * 3);
});

test('7. CEO salary/dividend optimizer returns sorted Top 5 plans meeting personal cash floor', () => {
  const opt = engine.optimizeSalaryDividend({
    operatingProfit: 200000000,
    minPersonalCash: 70000000,
    dependents: 2
  });
  assert.ok(opt.totalTested >= 5);
  assert.equal(opt.topPlans.length, 5);
  for (let i = 0; i < opt.topPlans.length; i++) {
    assert.ok(opt.topPlans[i].ceoPersonalNetCash >= 70000000);
    if (i > 0) {
      assert.ok(opt.topPlans[i].totalBurden >= opt.topPlans[i - 1].totalBurden);
    }
  }
});

test('8. Conversion cost applies 3x overpopulated zone surcharge and startup exemption', () => {
  const normal = engine.calcConversionCostAndPayback({
    capital: 50000000,
    isOverpopulatedZone: false,
    isStartupTaxExempt: false,
    annualTaxSavings: 15000000
  });
  const over = engine.calcConversionCostAndPayback({
    capital: 50000000,
    isOverpopulatedZone: true,
    isStartupTaxExempt: false,
    annualTaxSavings: 15000000
  });
  const exempt = engine.calcConversionCostAndPayback({
    capital: 50000000,
    isOverpopulatedZone: true,
    isStartupTaxExempt: true,
    annualTaxSavings: 15000000
  });
  assert.equal(over.regTax, normal.regTax * 3);
  assert.equal(exempt.regTax, 0);
  assert.ok(normal.paybackMonths > 0 && normal.paybackMonths < 12);
});

test('9. Profit sweep table produces 10 rows and UTF-8 BOM CSV output', () => {
  const rows = engine.buildProfitSweepTable({
    operatingProfit: 180000000,
    ceoSalary: 72000000,
    ceoDividend: 20000000
  });
  assert.equal(rows.length, 10);
  const csv = engine.sweepRowsToCsv(rows);
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 11);
  assert.match(lines[0], /연간영업이익\(원\)/);
});

test('10. Zero-profit edge case handles gracefully without NaN', () => {
  const cmp = engine.compareSoleVsCorp({
    operatingProfit: 0,
    ceoSalary: 0,
    ceoDividend: 0
  });
  assert.equal(cmp.sole.totalBurden, 0);
  assert.equal(cmp.corp.totalBurden, 0);
  assert.equal(Number.isNaN(cmp.sole.effectiveRate), false);
  assert.equal(Number.isNaN(cmp.corp.effectiveRate), false);
});
