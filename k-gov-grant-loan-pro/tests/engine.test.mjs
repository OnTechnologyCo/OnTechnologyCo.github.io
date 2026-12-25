import assert from 'node:assert/strict';
import engine from '../engine.js';

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}

test('1. Policy loan equal principal with grace period and interest subsidy', () => {
  const res = engine.calcPolicyLoan({
    principal: 100_000_000,
    annualRatePct: 5.0,
    subsidyRatePct: 2.0,
    subsidyMonths: 36,
    graceMonths: 12,
    repayMonths: 48,
    method: 'equal_principal',
    marketRatePct: 6.5
  });
  assert.equal(res.totalMonths, 60);
  assert.equal(res.schedule.length, 60);
  assert.equal(res.schedule[0].phase, '거치');
  assert.equal(res.schedule[0].principalPay, 0);
  assert.equal(res.schedule[0].appliedRatePct, 3.0);
  assert.equal(res.schedule[12].phase, '상환');
  assert.equal(res.schedule[35].appliedRatePct, 3.0);
  assert.equal(res.schedule[36].appliedRatePct, 5.0);
  assert.equal(res.schedule[59].endingBalance, 0);
  assert.ok(res.totalSubsidy > 0, 'Subsidy should be positive');
  assert.ok(res.savingsVsMarket > res.totalSubsidy, 'Savings vs 6.5% market should exceed subsidy');
  assert.ok(res.effectiveAnnualRatePct > 3.0 && res.effectiveAnnualRatePct < 5.0);
});

test('2. Policy loan equal installment & bullet zero-balance verification', () => {
  const eq = engine.calcPolicyLoan({
    principal: 50_000_000,
    annualRatePct: 4.5,
    subsidyRatePct: 0,
    graceMonths: 0,
    repayMonths: 60,
    method: 'equal_installment',
    marketRatePct: 7.5
  });
  assert.equal(eq.schedule[59].endingBalance, 0);
  assert.ok(Math.abs(eq.firstRepayPayment - eq.lastRepayPayment) < 500);
  assert.ok(eq.savingsVsMarket > 3_000_000);

  const bul = engine.calcPolicyLoan({
    principal: 30_000_000,
    annualRatePct: 2.5,
    subsidyRatePct: 0,
    graceMonths: 0,
    repayMonths: 24,
    method: 'bullet'
  });
  assert.equal(bul.schedule[0].principalPay, 0);
  assert.equal(bul.schedule[23].principalPay, 30_000_000);
  assert.equal(bul.schedule[23].endingBalance, 0);
});

test('3. KODIT/KIBO guarantee fee discount floor and All-in APR', () => {
  const res = engine.calcGuaranteeCost({
    loanAmount: 200_000_000,
    guaranteeRatioPct: 90,
    baseFeeRatePct: 1.0,
    bankRatePct: 4.2,
    years: 5,
    lumpSum: false,
    marketUnsecuredRatePct: 7.5,
    discounts: {
      startup7y: true,
      youthWomanDisabled: true,
      ventureInnobiz: true
    }
  });
  // 1.0 - (0.2 + 0.1 + 0.1) = 0.6%
  assert.equal(res.appliedFeeRatePct, 0.6);
  assert.equal(res.guaranteedAmount, 180_000_000);
  assert.equal(res.annualGuaranteeFee, 1_080_000);
  assert.equal(res.totalGuaranteeFee, 5_400_000);
  // All-in APR = 4.2 + 0.9 * 0.6 = 4.74%
  assert.equal(res.allInAprPct, 4.74);
  assert.ok(res.annualSavingsVsUnsecured > 5_000_000);

  // Test floor at 0.2%
  const floorRes = engine.calcGuaranteeCost({
    loanAmount: 100_000_000,
    guaranteeRatioPct: 100,
    baseFeeRatePct: 0.4,
    bankRatePct: 3.5,
    years: 3,
    lumpSum: true,
    discounts: {
      startup7y: true,
      youthWomanDisabled: true,
      ventureInnobiz: true,
      jobExport: true,
      electronic: true
    }
  });
  assert.equal(floorRes.appliedFeeRatePct, 0.2);
  assert.ok(floorRes.totalGuaranteeFee < 200_000 * 3);
});

test('4. Government grant matching fund reverse-calc, VAT warning & outsourcing check', () => {
  const res = engine.calcGrantBudget({
    mode: 'from_gov',
    amount: 70_000_000,
    govPct: 70,
    cashPct: 10,
    inKindPct: 20,
    items: [
      { name: '대표자 현물 인건비', category: '인건비', fundingType: 'inkind', amount: 20_000_000, vatTaxable: false },
      { name: '외주 앱 개발', category: '외주용역비', fundingType: 'cash', amount: 55_000_000, vatTaxable: true },
      { name: '퍼포먼스 마케팅', category: '마케팅·지재권', fundingType: 'cash', amount: 25_000_000, vatTaxable: true }
    ]
  });
  assert.equal(res.isRatioValid, true);
  assert.equal(res.totalBudget, 100_000_000);
  assert.equal(res.govGrant, 70_000_000);
  assert.equal(res.privateCash, 10_000_000);
  assert.equal(res.privateInKind, 20_000_000);
  assert.equal(res.cashBalance, 0);
  assert.equal(res.inKindBalance, 0);
  assert.equal(res.estimatedVatUpfront, 8_000_000);
  assert.equal(res.totalFounderCashNeeded, 18_000_000);
  assert.equal(res.outsourcingRatioPct, 55);
  assert.ok(res.warnings.some((w) => w.includes('50%')));
  assert.ok(res.warnings.some((w) => w.includes('부가세')));
});

test('5. Eligibility matching & CSV UTF-8 BOM output', () => {
  const diag = engine.diagnoseEligibility({
    bizType: 'corp',
    yearsInBiz: 2,
    annualRevenueEok: 3,
    employees: 4,
    industry: 'it_mfg',
    creditScore: 860,
    hasTaxArrears: false,
    hasDelinquency: false,
    bonus: { youth: true, ipPatent: true, exportTrack: true }
  });
  assert.equal(diag.bonusPoints, 6);
  assert.equal(diag.hardBlockers.length, 0);
  assert.ok(diag.recommendedPrograms.some((p) => p.id === 'early_startup_pkg'));
  assert.ok(diag.recommendedPrograms.some((p) => p.id === 'kosme_youth'));
  assert.ok(diag.recommendedPrograms.some((p) => p.id === 'didimdol_rd'));

  const loanRes = engine.calcPolicyLoan({
    principal: 50_000_000,
    annualRatePct: 3.5,
    graceMonths: 6,
    repayMonths: 12,
    method: 'equal_principal'
  });
  const loanCsv = engine.buildLoanScheduleCsv(loanRes);
  assert.ok(loanCsv.startsWith('\uFEFF회차(월),'));
  assert.equal(loanCsv.split('\r\n').length, 19);

  const grantRes = engine.calcGrantBudget({
    mode: 'from_total',
    amount: 50_000_000,
    govPct: 100,
    cashPct: 0,
    inKindPct: 0,
    items: [{ name: '시제품 금형', category: '재료비', fundingType: 'cash', amount: 30_000_000, vatTaxable: true }]
  });
  const grantCsv = engine.buildGrantBudgetCsv(grantRes);
  assert.ok(grantCsv.startsWith('\uFEFF번호,비목유형,'));
});

console.log(`\nAll ${passed} tests passed!`);
