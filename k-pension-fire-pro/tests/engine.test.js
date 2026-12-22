const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

test('1. 출생연도별 국민연금 정상 수령개시연령 매핑', () => {
  assert.equal(E.getNationalPensionNormalAge(1955), 61);
  assert.equal(E.getNationalPensionNormalAge(1960), 62);
  assert.equal(E.getNationalPensionNormalAge(1963), 63);
  assert.equal(E.getNationalPensionNormalAge(1967), 64);
  assert.equal(E.getNationalPensionNormalAge(1969), 65);
  assert.equal(E.getNationalPensionNormalAge(1985), 65);
});

test('2. 국민연금 5년 조기(-30%) vs 정상 vs 5년 연기(+36%) 월액 및 손익분기', () => {
  const res = E.analyzeNationalPensionTiming({
    birthYear: 1975,
    baseMonthlyPension: 1500000,
    earlyYears: 5,
    deferYears: 5,
    inflationRate: 0.0,
    lifeExpectancy: 88
  });
  assert.equal(res.normalAge, 65);
  assert.equal(res.earlyAge, 60);
  assert.equal(res.deferAge, 70);
  assert.equal(res.earlyMonthly, 1050000);
  assert.equal(res.normalMonthly, 1500000);
  assert.equal(res.deferMonthly, 2040000);
  // 물가 0% 시: 정상(150만)이 조기(105만, 5년 선취 6,300만)를 따라잡는 나이 = 65 + 11.67 -> 76~77세
  assert.ok(res.normalBeatsEarlyAge >= 75 && res.normalBeatsEarlyAge <= 78);
  // 연기(204만)가 정상(150만, 5년 9,000만)을 따라잡는 나이 = 70 + 13.89 -> 83~84세
  assert.ok(res.deferBeatsNormalAge >= 82 && res.deferBeatsNormalAge <= 85);
  assert.equal(res.bestStrategy, '5년 연기수령');
});

test('3. 연금저축 600만 + IRP 300만 세액공제 (총급여 5,500만 이하 16.5% = 148.5만 환급)', () => {
  const res = E.analyzeTaxCreditAndIsa({
    incomeType: 'salary',
    annualIncome: 52000000,
    pensionSavingsContrib: 6000000,
    irpContrib: 3000000,
    isaTransferAmount: 30000000,
    isaType: 'seomin',
    isaNetProfit: 6000000
  });
  assert.equal(res.creditRate, 0.165);
  assert.equal(res.eligibleTotalBase, 9000000);
  assert.equal(res.baseTaxRefund, 1485000);
  assert.equal(res.eligibleIsaTransfer, 3000000);
  assert.equal(res.isaTransferRefund, 495000);
  assert.equal(res.totalTaxRefund, 1980000);
  // 서민형 ISA: 600만 이익 -> 400만 비과세 + 200만*9.9% = 198,000원 vs 일반계좌 924,000원 -> 726,000원 절세
  assert.equal(res.isaTax, 198000);
  assert.equal(res.generalAccountTax, 924000);
  assert.equal(res.isaTaxSaved, 726000);
});

test('4. 총급여 5,500만 초과 시 13.2% 공제 및 일반형 ISA 200만 비과세', () => {
  const res = E.analyzeTaxCreditAndIsa({
    incomeType: 'salary',
    annualIncome: 85000000,
    pensionSavingsContrib: 7000000, // 600만 한도 캡
    irpContrib: 4000000,            // 합산 900만 한도 캡
    isaTransferAmount: 0,
    isaType: 'general',
    isaNetProfit: 5000000
  });
  assert.equal(res.creditRate, 0.132);
  assert.equal(res.eligiblePensionSavings, 6000000);
  assert.equal(res.eligibleIrp, 3000000);
  assert.equal(res.baseTaxRefund, 1188000);
  assert.equal(res.isaTax, Math.round(3000000 * 0.099));
});

test('5. 퇴직소득세(2023~2026 현행 근속연수공제) 및 IRP 12년 연금수령 30%/40% 감면', () => {
  const res = E.analyzeSeveranceAndPrivatePension({
    severancePay: 250000000,
    serviceYears: 20,
    irpPayoutYears: 12,
    annualPrivateWithdrawal: 14000000,
    withdrawalAge: 62,
    otherTaxableIncome: 15000000
  });
  // 20년 근속공제 = 1,500만 + 250만*10 = 4,000만
  assert.equal(res.severance.serviceDeduction, 40000000);
  assert.ok(res.severance.totalTax > 0);
  assert.ok(res.irpTotalTax < res.severance.totalTax);
  // 10년 30% 감면 + 2년 40% 감면 -> 평균 약 31.67% 감면
  const ratio = res.irpTaxSaved / res.severance.totalTax;
  assert.ok(ratio > 0.31 && ratio < 0.325);
  assert.equal(res.privatePension.within15mLimit, true);
  assert.equal(res.privatePension.lowPensionRate, 0.055);
  assert.equal(res.privatePension.lowRateTax, 770000);
});

test('6. 사적연금 1,500만 원 초과 시 16.5% 분리과세 vs 종합과세 비교', () => {
  const highOther = E.analyzeSeveranceAndPrivatePension({
    severancePay: 100000000,
    serviceYears: 10,
    irpPayoutYears: 10,
    annualPrivateWithdrawal: 20000000,
    withdrawalAge: 65,
    otherTaxableIncome: 60000000
  });
  assert.equal(highOther.privatePension.within15mLimit, false);
  assert.equal(highOther.privatePension.separate165Tax, 3300000);
  assert.ok(highOther.privatePension.comprehensiveIncrementalTax > highOther.privatePension.separate165Tax);
  assert.ok(highOther.privatePension.recommendedMethod.includes('16.5%'));
});

test('7. 건강보험 피부양자 자격 유지 vs 재산과표 5.4억~9억 구간 소득 1,000만 초과 탈락', () => {
  const pass = E.analyzeNhisDependent({
    publicPensionAnnual: 15000000,
    financialIncomeAnnual: 8000000, // 1,000만 이하 미합산
    businessIncomeAnnual: 0,
    hasBusinessReg: false,
    propertyTaxBase: 480000000
  });
  assert.equal(pass.eligible, true);
  assert.equal(pass.estimatedMonthlyLocalPremium, 0);

  const fail = E.analyzeNhisDependent({
    publicPensionAnnual: 15000000,
    financialIncomeAnnual: 0,
    businessIncomeAnnual: 0,
    hasBusinessReg: false,
    propertyTaxBase: 600000000 // 5.4억 초과 -> 연소득 1,000만 초과 시 탈락
  });
  assert.equal(fail.eligible, false);
  assert.ok(fail.reasons.length >= 1);
  assert.ok(fail.estimatedMonthlyLocalPremium > 100000);
});

test('8. FIRE 연도별 시뮬레이터 — 충분한 자산 시 90세까지 유지 & 부족 시 고갈 연령 탐지', () => {
  const sustainable = E.simulateFireCashflow({
    currentAge: 40,
    retireAge: 55,
    lifeExpectancy: 90,
    currentAssets: 300000000,
    monthlySavings: 3500000,
    preRetireReturn: 0.065,
    postRetireReturn: 0.045,
    inflationRate: 0.02,
    monthlyExpenseToday: 3500000,
    nationalPensionAge: 65,
    nationalPensionMonthlyToday: 1500000,
    privatePensionStartAge: 55,
    privatePensionMonthlyToday: 1000000,
    privatePensionYears: 15
  });
  assert.equal(sustainable.isSustainable, true);
  assert.equal(sustainable.depletionAge, null);
  assert.ok(sustainable.finalBalance > 0);
  assert.equal(sustainable.rows.length, 51); // 40..90 inclusive

  const depletes = E.simulateFireCashflow({
    currentAge: 50,
    retireAge: 55,
    lifeExpectancy: 90,
    currentAssets: 100000000,
    monthlySavings: 1000000,
    preRetireReturn: 0.04,
    postRetireReturn: 0.03,
    inflationRate: 0.025,
    monthlyExpenseToday: 4500000,
    nationalPensionAge: 65,
    nationalPensionMonthlyToday: 1000000,
    privatePensionStartAge: 55,
    privatePensionMonthlyToday: 0,
    privatePensionYears: 0
  });
  assert.equal(depletes.isSustainable, false);
  assert.ok(depletes.depletionAge !== null && depletes.depletionAge < 70);
});

test('9. UTF-8 BOM CSV 내보내기 형식 검증', () => {
  const sim = E.simulateFireCashflow({ currentAge: 50, retireAge: 55, lifeExpectancy: 65 });
  const csv = E.toCsv(sim.rows);
  assert.ok(csv.startsWith('\uFEFF나이,단계,기초자산(원)'));
  const lines = csv.trim().split('\r\n');
  assert.equal(lines.length, sim.rows.length + 1);
});
