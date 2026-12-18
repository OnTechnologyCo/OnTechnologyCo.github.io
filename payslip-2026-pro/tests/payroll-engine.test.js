"use strict";

const assert = require("assert");
const PE = require("../payroll-engine.js");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exit(1);
  }
}

test("1. 2026 vs 2027 official statutory rates match verified figures", () => {
  assert.strictEqual(PE.YEAR_RATES[2026].minHourlyWage, 10320);
  assert.strictEqual(PE.YEAR_RATES[2026].pensionEmp, 0.0475);
  assert.strictEqual(PE.YEAR_RATES[2026].healthEmp, 0.03595);
  assert.strictEqual(PE.YEAR_RATES[2026].longTermCareRatio, 0.1314);
  assert.strictEqual(PE.YEAR_RATES[2027].minHourlyWage, 10700);
  assert.strictEqual(PE.YEAR_RATES[2027].pensionEmp, 0.05);
  assert.strictEqual(PE.YEAR_RATES[2027].healthEmp, 0.03595);
  assert.strictEqual(PE.YEAR_RATES[2027].longTermCareRatio, 0.139);
});

test("2. Hourly part-timer (>=15h/wk) receives weekly holiday pay & passes min wage check", () => {
  const r = PE.calculatePayroll({
    year: 2026,
    payType: "hourly",
    hourlyWage: 10320,
    weeklyHours: 20,
    includeWeeklyHoliday: true,
    isOver5: true
  });
  assert.strictEqual(r.minWageCompliant, true);
  assert.ok(r.earnings.weeklyHolidayPay > 0, "weekly holiday pay should be positive");
  assert.ok(r.netPay < r.earnings.grossPay, "net pay should be less than gross");
  assert.ok(r.employer.employerTotalCost > r.earnings.grossPay, "employer total cost exceeds gross");
});

test("3. Hourly part-timer (<15h/wk) gets 0 weekly holiday pay and 0 severance reserve", () => {
  const r = PE.calculatePayroll({
    year: 2027,
    payType: "hourly",
    hourlyWage: 10700,
    weeklyHours: 14,
    includeWeeklyHoliday: true
  });
  assert.strictEqual(r.earnings.weeklyHolidayPay, 0);
  assert.strictEqual(r.employer.monthlySeveranceReserve, 0);
  assert.strictEqual(r.minWageCompliant, true);
});

test("4. Under-minimum-wage hourly input triggers compliance violation", () => {
  const r = PE.calculatePayroll({
    year: 2027,
    payType: "hourly",
    hourlyWage: 10320, // 2026 wage used in 2027
    weeklyHours: 20
  });
  assert.strictEqual(r.minWageCompliant, false);
  assert.strictEqual(r.minWageGap, 380);
});

test("5. 5+ employees vs under-5 employees overtime & night allowance multiplier", () => {
  const over5 = PE.calculatePayroll({
    year: 2026,
    payType: "monthly",
    monthlySalary: 3000000,
    overtimeHours: 10,
    nightHours: 4,
    isOver5: true
  });
  const under5 = PE.calculatePayroll({
    year: 2026,
    payType: "monthly",
    monthlySalary: 3000000,
    overtimeHours: 10,
    nightHours: 4,
    isOver5: false
  });
  assert.ok(over5.earnings.overtimePay > under5.earnings.overtimePay);
  assert.ok(over5.earnings.nightPay > 0);
  assert.strictEqual(under5.earnings.nightPay, 0);
});

test("6. Freelance 3.3% withholding calculation", () => {
  const r = PE.calculatePayroll({
    year: 2027,
    payType: "freelance",
    monthlySalary: 2000000
  });
  assert.strictEqual(r.deductions.incomeTax, 60000);
  assert.strictEqual(r.deductions.localIncomeTax, 6000);
  assert.strictEqual(r.deductions.pensionEmp, 0);
  assert.strictEqual(r.netPay, 1934000);
});

test("7. 2026 vs 2027 comparison accurately reflects pension (4.75%->5.0%) & LTC (13.14%->13.90%) & min wage lift", () => {
  const cmp = PE.compare2026vs2027(
    {
      payType: "hourly",
      hourlyWage: 10320,
      weeklyHours: 40,
      isOver5: true
    },
    3,
    true
  );
  assert.strictEqual(cmp.headcount, 3);
  assert.ok(cmp.deltaGross > 0, "2027 min wage raises gross");
  assert.ok(cmp.deltaEmployerAnnualTotal > 0, "3-employee annual employer cost increases in 2027");
  assert.ok(cmp.res2027.deductions.pensionEmp > cmp.res2026.deductions.pensionEmp);
});

test("8. Bulk CSV payroll ledger & UTF-8 BOM CSV export", () => {
  const csv = [
    "이름,유형,금액,주근로시간,연장시간,식대,부양가족",
    "김민지,시급,10700,20,2,0,1",
    "이준호,월급,3200000,40,5,200000,2",
    "박서연,프리랜서,1500000,0,0,0,1",
    "최지훈,시급,10000,18,0,0,1"
  ].join("\n");
  const bulk = PE.calculateBulkCsv(csv, 2027, true);
  assert.strictEqual(bulk.count, 4);
  assert.strictEqual(bulk.violationCount, 1); // 최지훈 10,000 < 10,700
  assert.ok(bulk.totalEmployerCost > bulk.totalGross);
  const exported = PE.exportBulkLedgerCsv(bulk);
  assert.ok(exported.startsWith("\uFEFF성명,고용유형"));
  assert.strictEqual(exported.trim().split(/\r?\n/).length, 5);
});

test("9. Severance pay & unused annual leave calculator (statutory floor + 365-day rule)", () => {
  const ineligible = PE.calculateSeveranceAndLeave({
    serviceDays: 300,
    last3MonthsWage: 9000000,
    unusedLeaveDays: 5
  });
  assert.strictEqual(ineligible.eligible, false);
  assert.strictEqual(ineligible.severancePay, 0);
  assert.ok(ineligible.unusedLeaveAllowance > 0);

  const eligible = PE.calculateSeveranceAndLeave({
    serviceDays: 730,
    last3MonthsWage: 9000000,
    last3MonthsDays: 92,
    annualBonus: 3000000,
    unusedLeaveDays: 6,
    monthlyOrdinaryWage: 3000000
  });
  assert.strictEqual(eligible.eligible, true);
  assert.ok(eligible.severancePay > 6000000);
  assert.strictEqual(eligible.totalSettlement, eligible.severancePay + eligible.unusedLeaveAllowance);
});

console.log(`ALL_TESTS_PASSED: ${passed}/9`);
