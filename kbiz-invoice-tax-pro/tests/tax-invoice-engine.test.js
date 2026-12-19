'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const E = require('../tax-invoice-engine.js');

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. Korean BizNo official checksum validation (valid & invalid)', () => {
  assert.strictEqual(E.validateBizNo('220-81-62517').valid, true);
  assert.strictEqual(E.validateBizNo('120-88-00767').valid, true);
  assert.strictEqual(E.validateBizNo('124-81-00998').valid, true);
  assert.strictEqual(E.validateBizNo('1208147521').valid, true);
  assert.strictEqual(E.validateBizNo('111-11-11111').valid, false);
  assert.strictEqual(E.validateBizNo('123-45-6789').valid, false);
  assert.strictEqual(E.formatBizNo('2208162517'), '220-81-62517');
});

test('2. Korean currency words conversion', () => {
  assert.strictEqual(E.numberToKoreanWords(0), '영원정');
  assert.strictEqual(E.numberToKoreanWords(2750000), '이백칠십오만원정');
  assert.strictEqual(E.numberToKoreanWords(104000000), '일억사백만원정');
  assert.strictEqual(E.numberToKoreanWords(12345), '일만이천삼백사십오원정');
});

test('3. Document calculation (exclusive / inclusive / exempt)', () => {
  const items = [
    { name: 'AI 구축', qty: 1, unitPrice: 1500000 },
    { name: '대시보드', qty: 2, unitPrice: 500000 }
  ];
  const ex = E.calculateDocument(items, 'exclusive');
  assert.strictEqual(ex.totalSupply, 2500000);
  assert.strictEqual(ex.totalVat, 250000);
  assert.strictEqual(ex.totalGrand, 2750000);
  assert.strictEqual(ex.koreanWords, '일금 이백칠십오만원정');

  const inc = E.calculateDocument([{ name: '패키지', qty: 1, unitPrice: 1100000 }], 'inclusive');
  assert.strictEqual(inc.totalSupply, 1000000);
  assert.strictEqual(inc.totalVat, 100000);
  assert.strictEqual(inc.totalGrand, 1100000);

  const xm = E.calculateDocument([{ name: '도서', qty: 3, unitPrice: 20000 }], 'exempt');
  assert.strictEqual(xm.totalSupply, 60000);
  assert.strictEqual(xm.totalVat, 0);
  assert.strictEqual(xm.totalGrand, 60000);
});

test('4. 2026-2027 VAT General vs Simplified (retail 15% + card credit 1.3%)', () => {
  const res = E.calculateVAT({
    annualGrossSales: 84000000,
    annualGrossPurchases: 36000000,
    industryId: 'retail',
    cardSales: 60000000,
    priorSupplySales: 70000000,
    isCorporation: false
  });
  assert.strictEqual(res.simplified.eligible, true);
  assert.strictEqual(res.simplified.exempt, false);
  // Simplified sales VAT = 84,000,000 * 0.15 * 0.1 = 1,260,000
  assert.strictEqual(res.simplified.salesVat, 1260000);
  // Simplified purchase credit = 36,000,000 * 0.005 = 180,000
  assert.strictEqual(res.simplified.purchaseCredit, 180000);
  // Raw card credit = 60,000,000 * 0.013 = 780,000
  assert.strictEqual(res.rawCardCredit, 780000);
  // Simplified final = 1,260,000 - 180,000 - 780,000 = 300,000
  assert.strictEqual(res.simplified.finalPayable, 300000);
  assert.ok(res.taxSavingWithSimplified > 0);
});

test('5. Simplified VAT exemption (< 48,000,000 KRW) & rental threshold', () => {
  const exemptRes = E.calculateVAT({
    annualGrossSales: 45000000,
    annualGrossPurchases: 10000000,
    industryId: 'service',
    cardSales: 20000000,
    priorSupplySales: 40000000,
    isCorporation: false
  });
  assert.strictEqual(exemptRes.simplified.eligible, true);
  assert.strictEqual(exemptRes.simplified.exempt, true);
  assert.strictEqual(exemptRes.simplified.finalPayable, 0);

  const rentalOver = E.calculateVAT({
    annualGrossSales: 50000000,
    annualGrossPurchases: 0,
    industryId: 'rental',
    cardSales: 0,
    priorSupplySales: 50000000,
    isCorporation: false
  });
  assert.strictEqual(rentalOver.simplified.eligible, false);
});

test('6. Card deduction 10M KRW cap & corporation exclusion', () => {
  const highCard = E.calculateVAT({
    annualGrossSales: 950000000,
    annualGrossPurchases: 100000000,
    industryId: 'retail',
    cardSales: 900000000,
    priorSupplySales: 900000000,
    isCorporation: false
  });
  assert.strictEqual(highCard.rawCardCredit, 10000000);

  const corp = E.calculateVAT({
    annualGrossSales: 80000000,
    annualGrossPurchases: 20000000,
    industryId: 'retail',
    cardSales: 50000000,
    priorSupplySales: 50000000,
    isCorporation: true
  });
  assert.strictEqual(corp.cardEligible, false);
  assert.strictEqual(corp.rawCardCredit, 0);
  assert.strictEqual(corp.simplified.eligible, false);
});

test('7. NTS 2026-2027 Income Tax 8 brackets exact check', () => {
  // NTS official example: 30,000,000 * 15% - 1,260,000 = 3,240,000
  const ex = E.calculateIncomeTax(30000000);
  assert.strictEqual(ex.nationalTax, 3240000);
  assert.strictEqual(ex.localTax, 324000);
  assert.strictEqual(ex.totalTax, 3564000);

  const b1 = E.calculateIncomeTax(14000000);
  assert.strictEqual(b1.nationalTax, 840000);

  const b8 = E.calculateIncomeTax(1200000000);
  assert.strictEqual(b8.marginalRate, 0.45);
  assert.strictEqual(b8.nationalTax, Math.round(1200000000 * 0.45 - 65940000));
});

test('8. Freelancer 3.3% withholding & May settlement (refund vs payable)', () => {
  const refundCase = E.calculateFreelancer33({
    annualGross: 48000000,
    expenseRatePct: 64.1,
    incomeDeduction: 3500000,
    taxCredit: 70000
  });
  assert.strictEqual(refundCase.withheldTotal, 1584000);
  assert.strictEqual(refundCase.netReceived, 46416000);
  assert.strictEqual(refundCase.isRefund, true);
  assert.ok(refundCase.refundAmount > 0);

  const payCase = E.calculateFreelancer33({
    annualGross: 120000000,
    expenseRatePct: 20,
    incomeDeduction: 1500000,
    taxCredit: 70000
  });
  assert.strictEqual(payCase.isRefund, false);
  assert.ok(payCase.additionalPayable > 0);
});

test('9. Bulk CSV ledger parsing, BizNo verification & UTF-8 BOM export', () => {
  const sample = [
    '거래일,구분,거래처명,사업자번호,품목,공급가액,부가세',
    '2026-12-01,매출,(주)한빛커머스,220-81-62517,AI 자동화,3500000,350000',
    '2026-12-12,매입,오피스유통,111-11-11111,사무용품,150000,15000'
  ].join('\n');
  const parsed = E.parseLedgerCSV(sample);
  assert.strictEqual(parsed.summary.rowCount, 2);
  assert.strictEqual(parsed.summary.salesSupply, 3500000);
  assert.strictEqual(parsed.summary.purchaseSupply, 150000);
  assert.strictEqual(parsed.summary.netVatPayable, 335000);
  assert.strictEqual(parsed.summary.invalidBizCount, 1);

  const bomCsv = E.exportLedgerBOMCSV(parsed);
  assert.strictEqual(bomCsv.charCodeAt(0), 0xFEFF);
  assert.ok(bomCsv.includes('정상'));
  assert.ok(bomCsv.includes('오류'));
});

test('10. Static XSS & privacy security audit (innerHTML=0, eval=0, fetch=0)', () => {
  const dir = path.resolve(__dirname, '..');
  for (const file of ['app.js', 'tax-invoice-engine.js', 'index.html']) {
    const content = fs.readFileSync(path.join(dir, file), 'utf8');
    assert.strictEqual(/innerHTML/i.test(content), false, `${file} must not use innerHTML`);
    assert.strictEqual(/\beval\s*\(/i.test(content), false, `${file} must not use eval()`);
    assert.strictEqual(/document\.write/i.test(content), false, `${file} must not use document.write`);
    assert.strictEqual(/\bfetch\s*\(/i.test(content), false, `${file} must not make external fetch() calls`);
  }
});

let passed = 0;
for (const t of tests) {
  try {
    t.fn();
    console.log('PASS:', t.name);
    passed++;
  } catch (err) {
    console.error('FAIL:', t.name, err.message);
    process.exitCode = 1;
  }
}
console.log(`\nSUMMARY: ${passed}/${tests.length} PASS`);
