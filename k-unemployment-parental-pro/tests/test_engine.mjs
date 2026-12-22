import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 2026 Unemployment cap & 180-day schedule (age 35, 4y tenure, 3.8M/mo)', () => {
  const res = E.calcUnemployment({
    year: 2026,
    age: 35,
    insuredYears: 4,
    monthlySalary3m: 3800000,
    dailyWorkHours: 8,
    daysInLast3Months: 92,
    earlyReemployAfterDays: 60,
  });
  assert.equal(res.totalDays, 180);
  assert.equal(res.dailyCap, 68100);
  assert.equal(res.dailyFloor, 66048);
  assert.equal(res.dailyBenefit, 68100);
  assert.equal(res.limitStatus, 'capped');
  assert.equal(res.totalBenefit, 68100 * 180);
  // Schedule sum must equal totalDays and totalBenefit
  const sumDays = res.schedule.reduce((a, r) => a + r.days, 0);
  const sumAmt = res.schedule.reduce((a, r) => a + r.amount, 0);
  assert.equal(sumDays, 180);
  assert.equal(sumAmt, res.totalBenefit);
  assert.equal(res.schedule[0].days, 8);
  // Early re-employment at day 60 -> 120 remaining >= 90 -> eligible, 50% of 120 = 60 days bonus
  assert.equal(res.earlyReemploy.eligible, true);
  assert.equal(res.earlyReemploy.remainingDays, 120);
  assert.equal(res.earlyReemploy.lumpSumBonus, Math.round(120 * 0.5 * 68100));
});

test('2. 2026 Unemployment floor & age 50+ 270-day max bracket + ineligible early re-employment', () => {
  const res = E.calcUnemployment({
    year: 2026,
    age: 55,
    insuredYears: 12,
    monthlySalary3m: 2200000,
    dailyWorkHours: 8,
    earlyReemployAfterDays: 150, // remaining 120 < 135 -> ineligible
  });
  assert.equal(res.totalDays, 270);
  assert.equal(res.dailyBenefit, 66048);
  assert.equal(res.limitStatus, 'floored');
  assert.equal(res.earlyReemploy.eligible, false);
  assert.equal(res.earlyReemploy.lumpSumBonus, 0);
});

test('3. 2025 Unemployment parameters switch cleanly', () => {
  const res = E.calcUnemployment({
    year: 2025,
    age: 30,
    insuredYears: 0.8,
    monthlySalary3m: 4000000,
    dailyWorkHours: 8,
  });
  assert.equal(res.totalDays, 120);
  assert.equal(res.dailyBenefit, 66000);
  assert.equal(res.dailyFloor, 64192);
});

test('4. 2026 Parental Leave standard 12 months (100% monthly payout, no 25% withholding)', () => {
  const res = E.calcParentalLeave({
    year: 2026,
    mode: 'standard',
    leaveMonths: 12,
    ordinaryWage: 4000000,
    isPrioritySME: true,
    isChildUnder12m: true,
    hireReplacement: true,
    workShareColleague: true,
  });
  // 1~3m: 2.5M*3 = 7.5M, 4~6m: 2.0M*3 = 6.0M, 7~12m: 1.6M*6 = 9.6M -> 23.1M
  assert.equal(res.primary.total, 23100000);
  assert.equal(res.primary.rows.length, 12);
  // B2B SME employer grants: (3*2M + 9*0.3M) + 12*1.2M + 12*0.2M = 8.7M + 14.4M + 2.4M = 25.5M
  assert.equal(res.employerGrants.parentalGrantTotal, 8700000);
  assert.equal(res.employerGrants.replacementGrantTotal, 14400000);
  assert.equal(res.employerGrants.workShareGrantTotal, 2400000);
  assert.equal(res.employerGrants.grandTotal, 25500000);
});

test('5. 6+6 Parents Leave max combined cap (6 months each -> 39,000,000 KRW)', () => {
  const res = E.calcParentalLeave({
    year: 2026,
    mode: 'six_plus_six',
    leaveMonths: 6,
    ordinaryWage: 5000000,
    spouseOrdinaryWage: 5000000,
  });
  // 2.0 + 2.5 + 3.0 + 3.5 + 4.0 + 4.5 = 19.5M per parent -> 39M combined
  assert.equal(res.primary.total, 19500000);
  assert.equal(res.spouse.total, 19500000);
  assert.equal(res.coupleCombinedTotal, 39000000);
});

test('6. Single-parent special cap (Months 1-3 up to 3.0M KRW) + Paternity 20 days + Reduced hours', () => {
  const res = E.calcParentalLeave({
    year: 2026,
    mode: 'single_parent',
    leaveMonths: 6,
    ordinaryWage: 3500000,
    isPrioritySME: true,
    isMultipleBirth: true,
    weeklyReducedHours: 10,
    weeklyStandardHours: 40,
  });
  // 1~3m: 3.0M*3 = 9.0M, 4~6m: 2.0M*3 = 6.0M -> 15.0M
  assert.equal(res.primary.total, 15000000);
  assert.equal(res.maternity.days, 120);
  assert.equal(res.paternity.days, 20);
  assert.ok(res.paternity.insurancePay > 0);
  // 10h reduced out of 40h -> 2.2M * (10/40) = 550,000 gov + 3.5M * 0.75 = 2,625,000 company
  assert.equal(res.reducedWork.monthlyGovPay, 550000);
  assert.equal(res.reducedWork.monthlyCompanyPay, 2625000);
});

test('7. Post-Resignation NHIS: Dependent eligible vs Business reg disqualified -> Voluntary vs Regional', () => {
  const depOk = E.calcPostResignationHealth({
    year: 2026,
    last12mAvgSalary: 4000000,
    annualOtherIncome: 5000000,
    propertyTaxBase: 300000000,
    hasSpouseOrFamilyWorker: true,
    hasBusinessReg: false,
    creditMonths: 6,
  });
  assert.equal(depOk.dependent.eligible, true);
  assert.equal(depOk.bestOption, 'dependent');
  assert.equal(depOk.bestMonthlyCost, 0);
  assert.equal(depOk.unemploymentCredit.recognizedIncome, 700000);
  assert.ok(depOk.unemploymentCredit.totalGovSupport > depOk.unemploymentCredit.totalUserPay * 2.5);

  const depNo = E.calcPostResignationHealth({
    year: 2026,
    last12mAvgSalary: 4000000,
    annualOtherIncome: 25000000,
    propertyTaxBase: 600000000,
    hasSpouseOrFamilyWorker: true,
    hasBusinessReg: true,
    creditMonths: 12,
  });
  assert.equal(depNo.dependent.eligible, false);
  assert.equal(depNo.bestOption, 'voluntary');
  assert.ok(depNo.voluntary.total < depNo.regional.total);
  assert.ok(depNo.annualSavingsVsWorst > 0);
});

test('8. UTF-8 BOM CSV summary generation contains all sections', () => {
  const u = E.calcUnemployment({ year: 2026, age: 35, insuredYears: 4, monthlySalary3m: 3800000, earlyReemployAfterDays: 60 });
  const p = E.calcParentalLeave({ year: 2026, mode: 'six_plus_six', leaveMonths: 12, ordinaryWage: 3800000, spouseOrdinaryWage: 3500000 });
  const h = E.calcPostResignationHealth({ year: 2026, last12mAvgSalary: 4000000, annualOtherIncome: 3000000, propertyTaxBase: 250000000 });
  const csv = E.buildSummaryCsv(u, p, h);
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  assert.ok(csv.includes('실업급여'));
  assert.ok(csv.includes('육아휴직'));
  assert.ok(csv.includes('B2B 사업주장려금'));
  assert.ok(csv.includes('퇴사후 건보료'));
  assert.ok(csv.includes('실업크레딧'));
});

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS: ${t.name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${t.name}`);
    console.error(err);
    process.exitCode = 1;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} tests passed.`);
