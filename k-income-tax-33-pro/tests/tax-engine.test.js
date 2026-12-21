const assert = require('assert');
const engine = require('../tax-engine.js');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. Progressive tax bracket boundaries (14M, 50M, 88M, 150M)', () => {
  const b1 = engine.calcProgressiveTax(14000000);
  assert.strictEqual(b1.nationalTax, 840000);
  assert.strictEqual(b1.localTax, 84000);
  assert.strictEqual(b1.totalTax, 924000);

  const b2 = engine.calcProgressiveTax(50000000);
  assert.strictEqual(b2.nationalTax, 6240000);
  assert.strictEqual(b2.rate, 0.15);

  const b3 = engine.calcProgressiveTax(88000000);
  assert.strictEqual(b3.nationalTax, 15360000);
  assert.strictEqual(b3.rate, 0.24);
});

test('2. Tiered simple expense rate over 40M KRW (4천만원 초과 체감)', () => {
  const under = engine.calcSimpleExpense(30000000, 0.641, 0.497);
  assert.strictEqual(under, Math.floor(30000000 * 0.641));

  const over = engine.calcSimpleExpense(50000000, 0.641, 0.497);
  const expected = Math.floor(40000000 * 0.641 + 10000000 * 0.497);
  assert.strictEqual(over, expected);
});

test('3. Freelancer 3.3% refund comparison picks optimal eligible method', () => {
  const res = engine.compareFreelancerMethods({
    grossRevenue: 30000000,
    industryCode: '940926',
    prevYearRevenue: 20000000,
    majorExpenses: 2000000,
    actualExpenses: 8000000,
    dependents: 1,
    nationalPension: 1500000,
    yellowUmbrella: 0,
    pensionSavings: 0,
    irp: 0
  });
  assert.strictEqual(res.withheldTotal, 990000);
  assert.strictEqual(res.simpleEligible, true);
  assert.strictEqual(res.bestMethod.key, 'simple');
  assert.ok(res.bestMethod.netRefund > 0, 'Expected positive 3.3% refund for 30M simple-rate freelancer');
});

test('4. Simple expense ineligibility when prevYearRevenue >= limit', () => {
  const res = engine.compareFreelancerMethods({
    grossRevenue: 60000000,
    industryCode: '940909',
    prevYearRevenue: 45000000,
    isNewBusiness: false,
    majorExpenses: 5000000,
    actualExpenses: 35000000,
    dependents: 1
  });
  assert.strictEqual(res.simpleEligible, false);
  assert.notStrictEqual(res.bestMethod.key, 'simple');
  assert.strictEqual(res.bestMethod.key, 'book');
});

test('5. Salary deduction (근로소득공제) & cap at 20M', () => {
  const s1 = engine.calcSalaryDeduction(50000000);
  assert.strictEqual(s1.deduction, 12250000);
  assert.strictEqual(s1.earnedIncome, 37750000);

  const sHigh = engine.calcSalaryDeduction(500000000);
  assert.strictEqual(sHigh.deduction, 20000000);
});

test('6. N-Job combined tax detects bracket jump & NHIS >20M surcharge', () => {
  const res = engine.calcNJobCombinedTax({
    grossSalary: 60000000,
    sideRevenue: 40000000,
    sideExpenseRate: 40,
    salaryDeductionsTotal: 5000000,
    salaryPaidTax: 0
  });
  assert.strictEqual(res.sideIncome, 24000000);
  assert.strictEqual(res.bracketJumped, true);
  assert.strictEqual(res.nhisSurchargeTriggered, true);
  assert.ok(res.extraMonthlyNhisTotal > 20000);
});

test('7. NHIS dependent loss triggers on registered business >= 1 KRW or unregistered > 5M', () => {
  const reg = engine.evaluateNhisDependent({
    hasBusinessReg: true,
    businessIncome: 100000,
    financialIncome: 0,
    pensionAndOther: 0,
    propertyTaxBase: 200000000
  });
  assert.strictEqual(reg.isDisqualified, true);

  const unregOk = engine.evaluateNhisDependent({
    hasBusinessReg: false,
    businessIncome: 4500000,
    financialIncome: 1000000,
    pensionAndOther: 0,
    propertyTaxBase: 300000000
  });
  assert.strictEqual(unregOk.isDisqualified, false);
});

test('8. Tax saving levers (2026 Yellow Umbrella 600만 + Pension/IRP 900만 + Hometown 10만)', () => {
  const res = engine.calcTaxSavingLevers({
    businessIncome: 38000000,
    baseDeductions: 3000000,
    yellowUmbrella: 6000000,
    pensionSavings: 6000000,
    irp: 3000000,
    hometownDonation: 100000
  });
  assert.strictEqual(res.yellowLimit, 6000000);
  assert.strictEqual(res.yellowEligible, 6000000);
  assert.strictEqual(res.pensionRateTotalPct, 16.5);
  assert.strictEqual(res.hometownTaxSave, 100000);
  assert.strictEqual(res.hometownGift, 30000);
  assert.ok(res.totalTaxSave > 2000000);
});

test('9. UTF-8 BOM CSV export contains header and 3 methods', () => {
  const res = engine.compareFreelancerMethods({ grossRevenue: 35000000, industryCode: '940909', actualExpenses: 12000000 });
  const csv = engine.buildComparisonCsv(res);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.strictEqual(csv.trim().split(/\r?\n/).length, 4);
});

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log(`PASS: ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${t.name}\n`, err);
    process.exitCode = 1;
  }
}
console.log(`\nSummary: ${passed}/${tests.length} tests passed.`);
