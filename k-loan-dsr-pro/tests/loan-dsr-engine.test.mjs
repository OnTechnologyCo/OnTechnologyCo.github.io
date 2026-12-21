import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMultiLoanPortfolio,
  buildAmortizationSchedule,
  buildLoanReportText,
  calcMonthlyEqualPI,
  calcPrepaymentImpact,
  calcRefinanceBreakEven,
  calcRepaymentComparison,
  calcStampDuty,
  calcStressDsrLimit,
  scheduleToCsv,
} from '../loan-dsr-engine.js';

test('calcMonthlyEqualPI matches standard annuity formula and handles 0% rate', () => {
  const pmt = calcMonthlyEqualPI(300_000_000, 4.0, 360);
  // Standard formula: 300M * (0.04/12) / (1 - (1 + 0.04/12)^-360) ≈ 1,432,245.89
  assert.ok(Math.abs(pmt - 1_432_246) < 2, `Expected ~1,432,246, got ${pmt}`);
  assert.equal(calcMonthlyEqualPI(12_000_000, 0, 12), 1_000_000);
});

test('buildAmortizationSchedule pays off exact principal across all 4 methods + grace period', () => {
  for (const method of ['equal_pi', 'equal_principal', 'graduated', 'bullet']) {
    const sched = buildAmortizationSchedule({
      principal: 100_000_000,
      annualRatePct: 4.5,
      totalMonths: 120,
      graceMonths: 12,
      method,
    });
    assert.equal(sched.rows.length, 120);
    assert.equal(sched.rows[11].phase, '거치');
    assert.equal(sched.rows[11].principal, 0);
    assert.equal(sched.rows[12].phase, '상환');
    assert.equal(sched.rows[119].balance, 0, `${method} must end with 0 balance`);
    const sumPrincipal = sched.rows.reduce((s, r) => s + r.principal, 0);
    assert.equal(sumPrincipal, 100_000_000, `${method} principal sum mismatch`);
  }
});

test('calcRepaymentComparison orders total interest: equal_principal < equal_pi < graduated < bullet', () => {
  const cmp = calcRepaymentComparison({
    principal: 300_000_000,
    annualRatePct: 4.2,
    totalMonths: 360,
    graceMonths: 0,
  });
  const iEP = cmp.schedules.equal_principal.totalInterest;
  const iPI = cmp.schedules.equal_pi.totalInterest;
  const iGrad = cmp.schedules.graduated.totalInterest;
  const iBullet = cmp.schedules.bullet.totalInterest;
  assert.ok(iEP < iPI && iPI < iGrad && iGrad < iBullet, `Unexpected interest order: ${iEP}, ${iPI}, ${iGrad}, ${iBullet}`);
});

test('scheduleToCsv emits UTF-8 BOM and exact row count', () => {
  const sched = buildAmortizationSchedule({
    principal: 10_000_000,
    annualRatePct: 5.0,
    totalMonths: 12,
    method: 'equal_pi',
  });
  const csv = scheduleToCsv(sched, true);
  assert.ok(csv.startsWith('\uFEFF회차(월),구분,월납입액(원)'));
  assert.equal(csv.split('\r\n').length, 13);
});

test('calcStressDsrLimit applies Stage 3 weights and LTV bottleneck accurately', () => {
  const metroVar = calcStressDsrLimit({
    annualIncome: 80_000_000,
    baseRatePct: 4.0,
    termYears: 30,
    rateType: 'variable',
    region: 'metro',
    lenderTier: 'tier1',
    existingAnnualDebtService: 0,
    propertyPrice: 900_000_000,
    ltvPct: 70,
  });
  assert.equal(metroVar.appliedStressAddPct, 1.5);
  assert.equal(metroVar.stressedRatePct, 5.5);
  assert.ok(metroVar.limitWithStress < metroVar.limitWithoutStress);
  assert.equal(metroVar.bottleneck, 'DSR');

  const pureFixed = calcStressDsrLimit({
    annualIncome: 80_000_000,
    baseRatePct: 4.0,
    termYears: 30,
    rateType: 'fixed',
    region: 'metro',
    lenderTier: 'tier1',
    existingAnnualDebtService: 0,
    propertyPrice: 300_000_000,
    ltvPct: 70,
  });
  assert.equal(pureFixed.appliedStressAddPct, 0);
  assert.equal(pureFixed.limitReduction, 0);
  assert.equal(pureFixed.bottleneck, 'LTV');
  assert.equal(pureFixed.finalMaxLoan, 210_000_000);
});

test('calcStampDuty splits statutory Korean brackets 50/50', () => {
  assert.equal(calcStampDuty(50_000_000).borrowerShare, 0);
  assert.equal(calcStampDuty(80_000_000).borrowerShare, 35_000);
  assert.equal(calcStampDuty(300_000_000).borrowerShare, 75_000);
  assert.equal(calcStampDuty(1_200_000_000).borrowerShare, 175_000);
});

test('calcRefinanceBreakEven identifies profitable refinance vs keep-current', () => {
  const good = calcRefinanceBreakEven({
    remainingPrincipal: 300_000_000,
    remainingMonths: 240,
    oldRatePct: 5.0,
    newRatePct: 3.8,
    prepaymentFeeRatePct: 0.65,
    elapsedMonths: 18,
    feeFreeAfterMonths: 36,
    extraClosingCost: 100_000,
  });
  assert.equal(good.verdict, 'STRONG_REFINANCE');
  assert.ok(good.breakEvenMonth >= 1 && good.breakEvenMonth <= 12);
  assert.ok(good.netSavings > 20_000_000);

  const bad = calcRefinanceBreakEven({
    remainingPrincipal: 100_000_000,
    remainingMonths: 24,
    oldRatePct: 4.2,
    newRatePct: 4.1,
    prepaymentFeeRatePct: 0.7,
    elapsedMonths: 0,
    feeFreeAfterMonths: 36,
    extraClosingCost: 200_000,
  });
  assert.equal(bad.verdict, 'KEEP_CURRENT');
  assert.ok(bad.netSavings < 0);
});

test('calcPrepaymentImpact proves shortening term saves more interest than keeping term', () => {
  const res = calcPrepaymentImpact({
    remainingPrincipal: 250_000_000,
    remainingMonths: 240,
    annualRatePct: 4.3,
    prepayAmount: 30_000_000,
    prepaymentFeeRatePct: 0.65,
    elapsedMonths: 12,
  });
  assert.ok(res.shortenTerm.monthsSaved > 20);
  assert.ok(res.shortenTerm.netSavings > res.keepTerm.netSavings);
  assert.ok(res.extraSavingsByShortening > 0);
});

test('analyzeMultiLoanPortfolio & buildLoanReportText compute weighted rate, DSR & avalanche priority', () => {
  const pf = analyzeMultiLoanPortfolio({
    annualIncome: 70_000_000,
    loans: [
      { name: '주담대', category: '주담대', balance: 200_000_000, ratePct: 4.0, remainingMonths: 300, method: 'equal_pi' },
      { name: '신용대출', category: '신용대출', balance: 30_000_000, ratePct: 6.5, remainingMonths: 36, method: 'equal_pi' },
    ],
  });
  assert.equal(pf.loanCount, 2);
  assert.equal(pf.totalBalance, 230_000_000);
  assert.equal(pf.avalancheTop.name, '신용대출');
  assert.equal(pf.snowballTop.name, '신용대출');
  assert.ok(pf.weightedAvgRatePct > 4.2 && pf.weightedAvgRatePct < 4.4);

  const report = buildLoanReportText({
    dsrResult: calcStressDsrLimit({ annualIncome: 70_000_000, baseRatePct: 4.0, termYears: 30 }),
    refinanceResult: calcRefinanceBreakEven({ remainingPrincipal: 200_000_000, remainingMonths: 240, oldRatePct: 4.8, newRatePct: 3.8 }),
    portfolioResult: pf,
    generatedAt: '2026-12-21',
  });
  assert.ok(report.includes('2026 스트레스 DSR 3단계'));
  assert.ok(report.includes('대환대출(갈아타기)'));
  assert.ok(report.includes('신용대출'));
});
