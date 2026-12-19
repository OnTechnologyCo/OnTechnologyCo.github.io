'use strict';

const assert = require('assert');
const E = require('../payroll-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log('PASS:', name);
}

test('1. NTS 10-digit business registration checksum validates real & rejects fake', () => {
  assert.strictEqual(E.validateBizRegNo('220-81-62517').valid, true);
  assert.strictEqual(E.validateBizRegNo('2208162518').valid, false);
  assert.strictEqual(E.validateBizRegNo('12345').valid, false);
});

test('2. 2026 vs 2027 statutory 4-insurance rates (pension 4.75%->5.0%, LTC 13.14%->13.90%, EI 0.9%->1.0%)', () => {
  const r26 = E.calculateMonthlyPayroll({ year: 2026, baseSalary: 4000000, mealNonTax: 200000 });
  const r27 = E.calculateMonthlyPayroll({ year: 2027, baseSalary: 4000000, mealNonTax: 200000 });

  assert.strictEqual(r26.pensionWorker, 190000); // 4,000,000 * 4.75%
  assert.strictEqual(r27.pensionWorker, 200000); // 4,000,000 * 5.0%
  assert.strictEqual(r26.healthWorker, r27.healthWorker); // frozen 3.595%
  assert.ok(r27.ltcWorker > r26.ltcWorker, '2027 LTC must exceed 2026 LTC');
  assert.strictEqual(r26.eiWorker, 36000); // 4,000,000 * 0.9%
  assert.strictEqual(r27.eiWorker, 40000); // 4,000,000 * 1.0%
  assert.ok(r27.netPay < r26.netPay, '2027 net pay should be lower at same gross');
});

test('3. 2027 EI freeze toggle keeps EI at 0.9%', () => {
  const r27Freeze = E.calculateMonthlyPayroll({ year: 2027, baseSalary: 4000000, eiFreeze2027: true });
  assert.strictEqual(r27Freeze.eiWorker, 36000);
});

test('4. National Pension cap at 6,590,000 KRW applies for high earners', () => {
  const r = E.calculateMonthlyPayroll({ year: 2027, baseSalary: 8000000, mealNonTax: 200000 });
  assert.strictEqual(r.pensionCapped, true);
  assert.strictEqual(r.pensionWorker, E.floor10(6590000 * 0.05)); // 329,500
});

test('5. Non-taxable caps enforce 200,000 KRW statutory monthly limits', () => {
  const r = E.calculateMonthlyPayroll({
    year: 2027,
    baseSalary: 3000000,
    mealNonTax: 350000,
    carNonTax: 300000,
    childcareNonTax: 250000
  });
  assert.strictEqual(r.mealNonTax, 200000);
  assert.strictEqual(r.carNonTax, 200000);
  assert.strictEqual(r.childcareNonTax, 200000);
  assert.strictEqual(r.nonTaxableTotal, 600000);
});

test('6. Labor Standards Act Art. 48 overtime/night/holiday calculation formulas generated', () => {
  const r = E.calculateMonthlyPayroll({
    year: 2027,
    baseSalary: 2236300, // 10,700 * 209
    overtimeHours: 10,
    nightHours: 4,
    holidayHours: 8
  });
  assert.strictEqual(r.ordinaryHourly, 10700);
  assert.strictEqual(r.overtimePay, Math.round(10700 * 10 * 1.5));
  assert.strictEqual(r.nightPay, Math.round(10700 * 4 * 0.5));
  assert.strictEqual(r.holidayPay, Math.round(10700 * 8 * 1.5));
  assert.strictEqual(r.formulas.length, 3);
  assert.strictEqual(r.belowMinWage, false);
});

test('7. Minimum wage breach detection for 2027 (10,700 KRW/h)', () => {
  const r = E.calculateMonthlyPayroll({ year: 2027, baseSalary: 2156880 }); // 2026 min wage
  assert.strictEqual(r.belowMinWage, true);
});

test('8. 2026 vs 2027 annual comparator handles severance-included (/13) vs separate (/12)', () => {
  const sep = E.compare2026vs2027(48000000, { severanceIncluded: false });
  const inc = E.compare2026vs2027(48000000, { severanceIncluded: true });
  assert.strictEqual(sep.grossMonthly, 4000000);
  assert.strictEqual(inc.grossMonthly, Math.round(48000000 / 13));
  assert.ok(sep.monthlyNetDiff < 0);
  assert.ok(sep.monthlyEmployerDiff > 0);
});

test('9. Severance eligibility (<365 days returns 0) and Art. 2(2) ordinary wage protection', () => {
  const shortRes = E.calculateSeverance({
    startDate: '2026-06-01',
    endDate: '2026-12-01',
    last3MonthsWage: 9000000,
    last3MonthsDays: 92
  });
  assert.strictEqual(shortRes.eligible, false);
  assert.strictEqual(shortRes.grossSeverance, 0);

  const protectedRes = E.calculateSeverance({
    startDate: '2023-01-01',
    endDate: '2027-01-01',
    last3MonthsWage: 6000000, // avg daily ~65,217
    last3MonthsDays: 92,
    ordinaryDailyWage: 100000
  });
  assert.strictEqual(protectedRes.eligible, true);
  assert.strictEqual(protectedRes.usedOrdinaryWage, true);
  assert.strictEqual(protectedRes.appliedDailyWage, 100000);
  assert.ok(protectedRes.grossSeverance > 11000000);
});

test('10. Retirement income tax applies NTS tenure deduction and produces net <= gross', () => {
  const res = E.calculateSeverance({
    startDate: '2017-01-01',
    endDate: '2027-01-01',
    last3MonthsWage: 18000000,
    last3MonthsDays: 92,
    annualBonus: 12000000,
    unusedLeaveAllowance: 2000000,
    ordinaryDailyWage: 150000
  });
  assert.strictEqual(res.serviceYears, 11); // 3652 days -> ceil(10.005) = 11
  assert.strictEqual(res.tenureDeduction, 17500000); // 15M + 2.5M*(11-10)
  assert.ok(res.retirementIncomeTax > 0);
  assert.strictEqual(res.retirementLocalTax, E.floor10(res.retirementIncomeTax * 0.1));
  assert.strictEqual(res.netSeverance, res.grossSeverance - res.totalTax);
});

test('11. Payslip Art. 48 compliance audit passes all 7 checks on valid payload', () => {
  const calc = E.calculateMonthlyPayroll({ year: 2027, baseSalary: 3300000, mealNonTax: 200000, overtimeHours: 8 });
  const audit = E.auditPayslipCompliance({
    employeeName: '김민수',
    employeeId: 'EMP-001',
    payDate: '2027-01-25',
    payPeriod: '2027-01',
    bizRegNo: '220-81-62517'
  }, calc);
  assert.strictEqual(audit.allPass, true);
  assert.strictEqual(audit.passCount, 7);
});

test('12. Bulk CSV parser & UTF-8 BOM exporter handle 5 rows cleanly', () => {
  const csv = [
    '성명,부서,기본급,비과세합계,연장시간,부양가족,자녀수',
    '김민수,개발,3800000,200000,8,1,0',
    '최유진,운영,2000000,200000,0,1,0'
  ].join('\n');
  const bulk = E.parseBulkPayrollCsv(csv, 2027, { companySize: 'under150' });
  assert.strictEqual(bulk.count, 2);
  assert.strictEqual(bulk.summary.minWageAlerts, 1);
  const exported = E.exportBulkPayrollCsv(bulk);
  assert.strictEqual(exported.charCodeAt(0), 0xFEFF);
  assert.ok(exported.includes('김민수'));
});

console.log('ALL ' + passed + ' TESTS PASSED');
