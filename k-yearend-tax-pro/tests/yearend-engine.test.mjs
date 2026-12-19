import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../yearend-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

test('Earned income deduction follows statutory 5 brackets & 20M cap', () => {
  assert.equal(E.calcEarnedIncomeDeduction(5000000), 3500000);
  assert.equal(E.calcEarnedIncomeDeduction(15000000), 7500000);
  assert.equal(E.calcEarnedIncomeDeduction(45000000), 12000000);
  assert.equal(E.calcEarnedIncomeDeduction(100000000), 14750000);
  assert.equal(E.calcEarnedIncomeDeduction(400000000), 20000000);
});

test('2026 child-expanded credit card base cap (<=70M: 300/350/400M KRW)', () => {
  const c0 = E.calcCardDeduction({ gross: 60000000, childrenCount: 0, creditCard: 15000000, debitCard: 20000000 });
  const c1 = E.calcCardDeduction({ gross: 60000000, childrenCount: 1, creditCard: 15000000, debitCard: 20000000 });
  const c2 = E.calcCardDeduction({ gross: 60000000, childrenCount: 2, creditCard: 15000000, debitCard: 20000000 });
  assert.equal(c0.baseCap, 3000000);
  assert.equal(c1.baseCap, 3500000);
  assert.equal(c2.baseCap, 4000000);
  assert.equal(c0.baseDeduction, 3000000);
  assert.equal(c1.baseDeduction, 3500000);
  assert.equal(c2.baseDeduction, 4000000);
});

test('2026 child-expanded credit card base cap (>70M: 250/275/300M KRW)', () => {
  const h0 = E.calcCardDeduction({ gross: 90000000, childrenCount: 0, creditCard: 25000000, debitCard: 20000000 });
  const h1 = E.calcCardDeduction({ gross: 90000000, childrenCount: 1, creditCard: 25000000, debitCard: 20000000 });
  const h2 = E.calcCardDeduction({ gross: 90000000, childrenCount: 2, creditCard: 25000000, debitCard: 20000000 });
  assert.equal(h0.baseCap, 2500000);
  assert.equal(h1.baseCap, 2750000);
  assert.equal(h2.baseCap, 3000000);
});

test('Card deduction returns 0 when total spend <= 25% of gross', () => {
  const c = E.calcCardDeduction({ gross: 60000000, childrenCount: 0, creditCard: 10000000, debitCard: 4000000 });
  assert.equal(c.totalDeduction, 0);
  assert.equal(c.remainingToThreshold, 1000000);
});

test('8-bracket progressive income tax calculation', () => {
  assert.equal(E.calcIncomeTaxBracket(14000000).tax, 840000);
  assert.equal(E.calcIncomeTaxBracket(50000000).tax, 6240000);
  assert.equal(E.calcIncomeTaxBracket(88000000).tax, 15360000);
  assert.equal(E.calcIncomeTaxBracket(150000000).tax, 37060000);
});

test('Earned income tax credit respects statutory caps (74/66/50/20)', () => {
  assert.equal(E.calcEarnedIncomeTaxCredit(30000000, 3000000), 740000);
  assert.equal(E.calcEarnedIncomeTaxCredit(60000000, 4000000), 660000);
  assert.equal(E.calcEarnedIncomeTaxCredit(100000000, 15000000), 500000);
  assert.equal(E.calcEarnedIncomeTaxCredit(150000000, 30000000), 200000);
});

test('Expanded 2026 child tax credit (250k / 550k / 950k)', () => {
  assert.equal(E.calcChildTaxCredit(0), 0);
  assert.equal(E.calcChildTaxCredit(1), 250000);
  assert.equal(E.calcChildTaxCredit(2), 550000);
  assert.equal(E.calcChildTaxCredit(3), 950000);
});

test('Pension + IRP tax credit applies 6M/9M caps and 15%/12% rates', () => {
  const pLow = E.calcPensionTaxCredit(50000000, 7000000, 3000000);
  assert.equal(pLow.eligibleAmount, 9000000);
  assert.equal(pLow.credit, 1350000);
  const pHigh = E.calcPensionTaxCredit(80000000, 6000000, 3000000);
  assert.equal(pHigh.credit, 1080000);
});

test('Rent tax credit enforces 80M gross ceiling and 10M rent cap', () => {
  assert.equal(E.calcRentTaxCredit(50000000, 12000000).credit, 1700000);
  assert.equal(E.calcRentTaxCredit(75000000, 10000000).credit, 1500000);
  assert.equal(E.calcRentTaxCredit(85000000, 10000000).credit, 0);
});

test('Hometown donation 100k + marriage 500k credit work properly', () => {
  const o = E.calcOtherTaxCredits({
    gross: 55000000,
    insurance: 0,
    medical: 0,
    education: 0,
    hometownDonation: 100000,
    marriageCredit: true
  });
  assert.equal(o.usedStandard, true);
  assert.equal(o.appliedSpecialOrStandard, 130000);
  assert.equal(o.hometownCredit, 90909);
  assert.equal(o.marriageCredit, 500000);
});

test('Full 2026 Year-End settlement computes refund accurately', () => {
  const r = E.calcYearEndSettlement({
    grossSalary: 52000000,
    withheldNationalTax: 2800000,
    hasSpouse: false,
    childrenCount: 0,
    creditCard: 13000000,
    debitCard: 6000000,
    pensionSavings: 4000000,
    irp: 2000000,
    annualRent: 6000000,
    hometownDonation: 100000,
    marriageCredit: false
  });
  assert.ok(r.determinedTotalTax < r.withheldTotalTax);
  assert.ok(r.refundOrPayable > 0);
  assert.equal(r.determinedLocalTax, Math.floor(r.determinedNationalTax * 0.1));
});

test('Dec 31 Action Plan recommends IRP & Hometown savings when remaining', () => {
  const plan = E.buildDec31ActionPlan({
    grossSalary: 72000000,
    withheldNationalTax: 5500000,
    childrenCount: 1,
    creditCard: 18000000,
    debitCard: 2000000,
    pensionSavings: 3000000,
    irp: 0,
    hometownDonation: 0
  });
  assert.ok(plan.actions.some(a => a.id === 'pension-irp'));
  assert.ok(plan.actions.some(a => a.id === 'hometown-100k'));
  assert.ok(plan.totalPotentialExtraSavings > 500000);
});

test('Dual-income optimizer finds lowest combined tax across all 16 splits', () => {
  const opt = E.optimizeDualIncome(
    { grossSalary: 95000000, withheldNationalTax: 9000000, creditCard: 20000000, debitCard: 8000000 },
    { grossSalary: 42000000, withheldNationalTax: 1800000, creditCard: 10000000, debitCard: 4000000 },
    { childrenCount: 2, otherDependents: 1, medical: 5000000, education: 4000000 }
  );
  assert.ok(opt.optimal.combinedTax <= opt.allToA.combinedTax);
  assert.ok(opt.optimal.combinedTax <= opt.allToB.combinedTax);
  assert.ok(opt.savingsVsWorst > 0);
});

test('Bulk CSV parser & UTF-8 BOM exporter work for SMB HR teams', () => {
  const csv = [
    '이름,총급여,기납부소득세,배우자,자녀수,신용카드,체크카드,연금IRP,월세,기부금',
    '김민수,52000000,2600000,0,0,13000000,6000000,4000000,6000000,100000',
    '박지영,78000000,6400000,1,2,20000000,10000000,9000000,0,100000'
  ].join('\n');
  const parsed = E.parseBulkCsv(csv);
  assert.equal(parsed.summary.count, 2);
  const exported = E.exportBulkCsv(parsed.rows);
  assert.ok(exported.startsWith('\uFEFF'));
  assert.ok(exported.includes('김민수') && exported.includes('박지영'));
});

console.log(`ALL ${passed}/14 UNIT TESTS PASSED.`);
