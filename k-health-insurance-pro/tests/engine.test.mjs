import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');

test('2026 statutory constants are accurate', () => {
  assert.equal(E.CONSTANTS_2026.HEALTH_RATE, 0.0709);
  assert.equal(E.CONSTANTS_2026.EMPLOYEE_HEALTH_RATE, 0.03545);
  assert.equal(E.CONSTANTS_2026.LTC_RATIO_OF_HEALTH, 0.1295);
  assert.equal(E.CONSTANTS_2026.PROPERTY_BASIC_DEDUCTION, 100000000);
  assert.equal(E.CONSTANTS_2026.EXTRA_INCOME_THRESHOLD, 20000000);
});

test('Dependent eligibility: safe-zone retiree passes when financial <= 10M and pension <= 20M', () => {
  const res = E.checkDependentEligibility({
    financialIncome: 9500000,
    publicPensionIncome: 14000000,
    businessIncome: 0,
    otherIncome: 0,
    propertyTaxBase: 420000000,
    hasBusinessReg: false,
    hasRentalIncome: false
  });
  assert.equal(res.eligible, true);
  assert.equal(res.status, 'ELIGIBLE');
  assert.equal(res.countedFinancial, 0);
  assert.equal(res.totalCountedIncome, 14000000);
  assert.equal(res.incomeMargin, 6000000);
});

test('Dependent eligibility: financial income 10.5M + pension 12M exceeds 20M and disqualifies', () => {
  const res = E.checkDependentEligibility({
    financialIncome: 10500000,
    publicPensionIncome: 12000000,
    businessIncome: 0,
    otherIncome: 0,
    propertyTaxBase: 300000000,
    hasBusinessReg: false,
    hasRentalIncome: false,
    hasSpouseDependent: true
  });
  assert.equal(res.eligible, false);
  assert.equal(res.status, 'DISQUALIFIED');
  assert.equal(res.totalCountedIncome, 22500000);
  assert.ok(res.failReasons.length >= 1);
  assert.ok(res.warnings.some((w) => w.includes('배우자')));
  assert.ok(res.regionalShockMonthly > 0);
});

test('Dependent eligibility: registered business with 1 KRW income fails, disabled veteran <= 5M passes', () => {
  const failRes = E.checkDependentEligibility({
    businessIncome: 100000,
    hasBusinessReg: true,
    isDisabledOrVeteran: false,
    propertyTaxBase: 200000000
  });
  assert.equal(failRes.eligible, false);

  const vetRes = E.checkDependentEligibility({
    businessIncome: 4500000,
    hasBusinessReg: true,
    isDisabledOrVeteran: true,
    propertyTaxBase: 200000000
  });
  assert.equal(vetRes.eligible, true);
});

test('Dependent eligibility: property 600M enforces 10M income cap, property > 900M always fails', () => {
  const midPass = E.checkDependentEligibility({
    publicPensionIncome: 9000000,
    propertyTaxBase: 600000000
  });
  assert.equal(midPass.eligible, true);
  assert.equal(midPass.applicableIncomeLimit, 10000000);

  const midFail = E.checkDependentEligibility({
    publicPensionIncome: 12000000,
    propertyTaxBase: 600000000
  });
  assert.equal(midFail.eligible, false);

  const hardFail = E.checkDependentEligibility({
    publicPensionIncome: 0,
    propertyTaxBase: 950000000
  });
  assert.equal(hardFail.eligible, false);
});

test('Regional NHIS: 100M basic deduction zeros out property premium for <= 100M property, enforces minimum health fee', () => {
  const res = E.calcRegionalNHIS({
    businessIncome: 0,
    financialIncome: 0,
    publicPensionIncome: 0,
    earnedOtherIncome: 0,
    propertyTaxBase: 90000000,
    rentDeposit: 0,
    housingDebtDeduction: 0
  });
  assert.equal(res.netPropertyBase, 0);
  assert.equal(res.propertyHealthMonthly, 0);
  assert.equal(res.incomeHealthMonthly, E.CONSTANTS_2026.REGIONAL_MIN_MONTHLY_HEALTH);
  assert.equal(res.ltcMonthly, Math.floor((19780 * 0.1295) / 10) * 10);
});

test('Regional NHIS: public pension 50% weighting & housing debt deduction reduce premium accurately', () => {
  const withoutDebt = E.calcRegionalNHIS({
    businessIncome: 0,
    publicPensionIncome: 24000000,
    propertyTaxBase: 300000000,
    housingDebtDeduction: 0
  });
  const withDebt = E.calcRegionalNHIS({
    businessIncome: 0,
    publicPensionIncome: 24000000,
    propertyTaxBase: 300000000,
    housingDebtDeduction: 50000000
  });
  assert.equal(withoutDebt.assessedAnnualIncome, 12000000); // 50% of 24M
  assert.equal(withoutDebt.netPropertyBase, 200000000);
  assert.equal(withDebt.netPropertyBase, 150000000);
  assert.ok(withDebt.propertyHealthMonthly < withoutDebt.propertyHealthMonthly);
});

test('Post-job 3-way comparator: high-property retiree saves heavily with Voluntary Continuation', () => {
  const res = E.comparePostJobOptions({
    prevAvgMonthlySalary: 4000000,
    months: 36,
    postPensionIncome: 18000000,
    postBusinessIncome: 12000000,
    postFinancialIncome: 15000000,
    propertyTaxBase: 600000000,
    canBeDependent: false
  });
  assert.equal(res.months, 36);
  assert.equal(res.bestOptionId, 'voluntary');
  assert.ok(res.voluntaryVsRegionalSavings > 0);
  assert.equal(res.maxSavings, res.voluntaryVsRegionalSavings);
});

test('Extra-income premium & ISA/1-person corp optimization calculates exact 20M threshold excess', () => {
  const res = E.calcExtraIncomeAndOptimization({
    annualSalary: 72000000,
    extraFinancialIncome: 25000000,
    extraBizRentalIncome: 30000000,
    extraPensionOtherIncome: 0,
    isaShiftableAmount: 15000000,
    corpMonthlySalary: 2000000,
    propertyTaxBase: 500000000
  });
  // Total extra = 55M -> excess = 35M -> monthly = 2,916,666.67 * 0.0709 = 206,791 -> trunc10 = 206,790
  assert.equal(res.taxableExtraAnnual, 35000000);
  assert.equal(res.extraHealthMonthly, 206790);
  assert.ok(res.isaAnnualSavings > 1000000);
  assert.ok(res.corpVsRegionalAnnualSavings > 0);
});

test('CSV builder produces UTF-8 BOM and properly escapes commas/quotes', () => {
  const csv = E.buildReportCsv([
    ['항목', '비고'],
    ['월 건보료', '100,000원 "2026"']
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"100,000원 ""2026"""'));
});
