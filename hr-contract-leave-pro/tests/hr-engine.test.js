const assert = require('assert');
const engine = require('../hr-engine.js');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 2026 & 2027 official minimum wage constants', () => {
  assert.strictEqual(engine.MIN_WAGE[2026].hourly, 10320);
  assert.strictEqual(engine.MIN_WAGE[2026].monthly209, 2156880);
  assert.strictEqual(engine.MIN_WAGE[2027].hourly, 10700);
  assert.strictEqual(engine.MIN_WAGE[2027].monthly209, 2236300);
});

test('2. Weekly 40h -> 8h weekly holiday -> 209 monthly paid hours', () => {
  const h = engine.calcMonthlyPaidHours(40);
  assert.strictEqual(h.weeklyHolidayEligible, true);
  assert.strictEqual(h.weeklyHolidayHours, 8);
  assert.strictEqual(h.monthlyPaidHours, 209);
});

test('3. Ultra-part-time 14h/week has no weekly holiday hours', () => {
  const h = engine.calcMonthlyPaidHours(14);
  assert.strictEqual(h.weeklyHolidayEligible, false);
  assert.strictEqual(h.weeklyHolidayHours, 0);
  assert.ok(h.monthlyPaidHours > 55 && h.monthlyPaidHours < 65);
});

test('4. 2026 minimum monthly salary 2,156,880 passes 2026 but needs +79,420 for 2027', () => {
  const r2026 = engine.auditWageCompliance({
    year: 2026, contractType: 'regular', payType: 'monthly', amount: 2156880,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 60
  });
  assert.strictEqual(r2026.isMinimumWageCompliant, true);
  assert.strictEqual(r2026.monthlyIncreaseFor2027, 79420);

  const r2027 = engine.auditWageCompliance({
    year: 2027, contractType: 'regular', payType: 'monthly', amount: 2156880,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 60
  });
  assert.strictEqual(r2027.isMinimumWageCompliant, false);
  assert.strictEqual(r2027.monthlyShortfall, 79420);
});

test('5. Probation 10% reduction legal for >=12m non-simple labor (<=3m)', () => {
  const r = engine.auditWageCompliance({
    year: 2027, contractType: 'regular', payType: 'hourly', amount: 9630,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 60,
    contractMonths: 12, isProbation: true, probationMonths: 3, isSimpleLabor: false
  });
  assert.strictEqual(r.probationReductionAllowed, true);
  assert.strictEqual(r.applicableMinHourly, 9630);
  assert.strictEqual(r.overallCompliant, true);
});

test('6. Probation 10% reduction ILLEGAL for <12m contract or simple labor', () => {
  const rShort = engine.auditWageCompliance({
    year: 2027, contractType: 'fixed', payType: 'hourly', amount: 9630,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 60,
    contractMonths: 6, isProbation: true, probationMonths: 3, isSimpleLabor: false
  });
  assert.strictEqual(rShort.probationReductionAllowed, false);
  assert.strictEqual(rShort.overallCompliant, false);

  const rSimple = engine.auditWageCompliance({
    year: 2027, contractType: 'regular', payType: 'hourly', amount: 9630,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 60,
    contractMonths: 12, isProbation: true, probationMonths: 3, isSimpleLabor: true
  });
  assert.strictEqual(rSimple.probationReductionAllowed, false);
  assert.strictEqual(rSimple.overallCompliant, false);
});

test('7. Statutory break time violation detection (8h work with 30m break)', () => {
  const r = engine.auditWageCompliance({
    year: 2027, contractType: 'regular', payType: 'monthly', amount: 2500000,
    weeklyHours: 40, dailyHours: 8, breakMinutes: 30
  });
  assert.strictEqual(r.breakCompliant, false);
  assert.strictEqual(r.requiredBreakMinutes, 60);
  assert.strictEqual(r.overallCompliant, false);
});

test('8. Annual leave under 1 year (7 completed months -> 7 days)', () => {
  const r = engine.calculateAnnualLeave({
    hireDate: '2026-05-01', refDate: '2026-12-19', companySize5Plus: true,
    weeklyHours: 40, dailyHours: 8, monthlyOrdinaryWage: 2500000, usedDays: 2
  });
  assert.strictEqual(r.statutoryEligible, true);
  assert.strictEqual(r.hireBasisDays, 7);
  assert.strictEqual(r.remainingDays, 5);
  assert.ok(r.unusedAllowance > 400000);
});

test('9. Annual leave long tenure cap (3yr -> 16d, 25yr -> capped 25d)', () => {
  const r3 = engine.calculateAnnualLeave({
    hireDate: '2023-01-02', refDate: '2026-12-19', companySize5Plus: true,
    weeklyHours: 40, dailyHours: 8, monthlyOrdinaryWage: 3000000, usedDays: 0
  });
  assert.strictEqual(r3.completedYears, 3);
  assert.strictEqual(r3.hireBasisDays, 16);

  const r25 = engine.calculateAnnualLeave({
    hireDate: '2000-01-02', refDate: '2026-12-19', companySize5Plus: true,
    weeklyHours: 40, dailyHours: 8, monthlyOrdinaryWage: 5000000, usedDays: 0
  });
  assert.strictEqual(r25.hireBasisDays, 25);
});

test('10. Fiscal-year pro-rata leave in 2nd calendar year & <5 employees exclusion', () => {
  const rFiscal = engine.calculateAnnualLeave({
    hireDate: '2026-07-01', refDate: '2027-01-01', companySize5Plus: true,
    weeklyHours: 40, dailyHours: 8, monthlyOrdinaryWage: 2500000
  });
  assert.ok(rFiscal.fiscalBasisDays >= 7.5 && rFiscal.fiscalBasisDays <= 7.7);

  const rSmall = engine.calculateAnnualLeave({
    hireDate: '2024-01-01', refDate: '2026-12-19', companySize5Plus: false,
    weeklyHours: 40, dailyHours: 8, monthlyOrdinaryWage: 2500000
  });
  assert.strictEqual(rSmall.statutoryEligible, false);
  assert.strictEqual(rSmall.hireBasisDays, 0);
});

test('11. Contract Art. 17 mandatory fields validation', () => {
  const ok = engine.validateContractFields({
    employerName: '온테크카페', employeeName: '김민수', startDate: '2027-01-01',
    workplace: '서울시 강남구', jobDuty: '바리스타', weeklyHours: 40,
    payAmount: 2300000, payDay: '매월 10일', weeklyHolidayDay: '일요일'
  });
  assert.strictEqual(ok.passed, true);
  assert.strictEqual(ok.completedCount, 8);

  const bad = engine.validateContractFields({ employerName: '온테크카페' });
  assert.strictEqual(bad.passed, false);
  assert.ok(bad.missing.length >= 6);
});

test('12. Bulk HR CSV analyzer detects 2027 shortfalls and leave allowances', () => {
  const csv = [
    '직원명,고용형태,입사일,주근로시간,급여유형,급여액,수습여부,단순노무여부,미사용연차',
    '김정규,정규직,2024-03-01,40,월급,2500000,N,N,4',
    '이최저,정규직,2026-01-02,40,월급,2156880,N,N,3',
    '박알바,단시간,2026-09-01,20,시급,10320,Y,Y,0'
  ].join('\n');
  const res = engine.analyzeBulkHrCsv(csv, 2027);
  assert.strictEqual(res.summary.total, 3);
  assert.strictEqual(res.summary.compliant, 1);
  assert.strictEqual(res.summary.nonCompliant, 2);
  assert.ok(res.summary.monthlyShortfallTotal > 79420);
  assert.ok(res.summary.unusedLeaveAllowanceTotal > 500000);
});

let passed = 0;
tests.forEach(({ name, fn }) => {
  try {
    fn();
    passed += 1;
    console.log('PASS:', name);
  } catch (err) {
    console.error('FAIL:', name, err.message);
    process.exitCode = 1;
  }
});
console.log(`\nSummary: ${passed}/${tests.length} passed`);
