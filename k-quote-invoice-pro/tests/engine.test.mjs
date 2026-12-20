import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../quote-invoice-engine.js';

test('NTS 10-digit business registration number validation & formatting', () => {
  // Valid checksum example: 220-81-62517 (Naver Corp public biz no)
  const valid = engine.validateBizNo('2208162517');
  assert.equal(valid.valid, true);
  assert.equal(valid.formatted, '220-81-62517');

  const invalid = engine.validateBizNo('220-81-62518');
  assert.equal(invalid.valid, false);

  const short = engine.validateBizNo('12345');
  assert.equal(short.valid, false);
});

test('Korean Hangul currency conversion accuracy', () => {
  assert.equal(engine.numberToKoreanCurrency(0), '영원');
  assert.equal(engine.numberToKoreanCurrency(1234500), '일백이십삼만사천오백원');
  assert.equal(engine.numberToKoreanCurrency(100000000), '일억원');
  assert.equal(engine.numberToKoreanCurrency(550000), '오십오만원');
});

test('Document totals: vat_separate, vat_included, and tax_exempt', () => {
  const items = [
    { name: '웹사이트 구축', spec: '반응형 5P', qty: 1, unit: '식', unitPrice: 1000000 },
    { name: '유지보수', spec: '월간', qty: 2, unit: '개월', unitPrice: 150000 }
  ];

  const sep = engine.calculateDocumentTotals(items, { taxMode: 'vat_separate' });
  assert.equal(sep.supplyTotal, 1300000);
  assert.equal(sep.vatTotal, 130000);
  assert.equal(sep.grandTotal, 1430000);
  assert.equal(sep.koreanTotal, '일금 일백사십삼만원 정');

  const inc = engine.calculateDocumentTotals([{ name: '패키지', qty: 1, unitPrice: 110000 }], { taxMode: 'vat_included' });
  assert.equal(inc.supplyTotal, 100000);
  assert.equal(inc.vatTotal, 10000);
  assert.equal(inc.grandTotal, 110000);

  const ex = engine.calculateDocumentTotals([{ name: '도서', qty: 3, unitPrice: 20000 }], { taxMode: 'tax_exempt' });
  assert.equal(ex.supplyTotal, 60000);
  assert.equal(ex.vatTotal, 0);
  assert.equal(ex.grandTotal, 60000);
});

test('3.3% Freelancer withholding forward, small-amount exemption, and exact reverse', () => {
  const f1 = engine.calculateWithholding33(1000000, 'forward');
  assert.equal(f1.incomeTax, 30000);
  assert.equal(f1.localTax, 3000);
  assert.equal(f1.totalTax, 33000);
  assert.equal(f1.net, 967000);
  assert.equal(f1.smallExempt, false);

  // 소액부징수: 33,330원 -> 3% = 999.9 -> floorTo10 = 990 < 1,000 -> 0원
  const exempt = engine.calculateWithholding33(33330, 'forward');
  assert.equal(exempt.smallExempt, true);
  assert.equal(exempt.totalTax, 0);
  assert.equal(exempt.net, 33330);

  // Reverse: target net 1,000,000 KRW -> verify forward(gross).net >= 1,000,000
  const rev = engine.calculateWithholding33(1000000, 'reverse');
  assert.ok(rev.net >= 1000000);
  assert.ok(rev.gross > 1034000 && rev.gross < 1034200);
});

test('8.8% Other income threshold (125,000 KRW) & tax comparison', () => {
  const exempt88 = engine.calculateOtherIncome88(125000, 60);
  assert.equal(exempt88.minExempt, true);
  assert.equal(exempt88.totalTax, 0);
  assert.equal(exempt88.net, 125000);

  const taxed88 = engine.calculateOtherIncome88(1000000, 60);
  assert.equal(taxed88.minExempt, false);
  assert.equal(taxed88.incomeTax, 80000);
  assert.equal(taxed88.localTax, 8000);
  assert.equal(taxed88.net, 912000);

  const cmp = engine.compareTaxMethods(1000000);
  assert.equal(cmp.taxInvoice.totalBilled, 1100000);
  assert.equal(cmp.freelancer33.net, 967000);
});

test('B2B volume pricing loss detection & recommended price', () => {
  const res = engine.calculateVolumePricing({
    unitCost: 7000,
    extraUnitCost: 1000,
    targetMarginPct: 30,
    basePrice: 10000,
    tiers: [
      { label: '기본', qty: 1, discountPct: 0 },
      { label: '대량', qty: 100, discountPct: 25 }
    ]
  });
  assert.equal(res.tiers[0].unitProfit, 2000);
  assert.equal(res.tiers[1].unitSupply, 7500);
  assert.equal(res.tiers[1].unitProfit, -500);
  assert.equal(res.tiers[1].status, 'loss');
});

test('Tax invoice deadline (익월 10일) weekend rollover, penalties & AR analysis', () => {
  // 2026-12-15 -> next month 2027-01-10 is Sunday -> shifts to Monday 2027-01-11
  const dl = engine.calculateTaxInvoiceDeadline('2026-12-15', 2000000, '2027-01-15');
  assert.equal(dl.valid, true);
  assert.equal(dl.deadline, '2027-01-11');
  assert.equal(dl.weekendShifted, true);
  assert.equal(dl.isOverdue, true);
  assert.equal(dl.lateIssuancePenalty, 20000);
  assert.equal(dl.nonIssuancePenalty, 40000);

  const ar = engine.analyzeReceivables([
    { client: 'A사', project: '납품', amount: 1100000, dueDate: '2026-12-10', paid: false },
    { client: 'B사', project: '개발', amount: 550000, dueDate: '2026-12-23', paid: false },
    { client: 'C사', project: '완료', amount: 330000, dueDate: '2026-12-01', paid: true }
  ], '2026-12-21');
  assert.equal(ar.overdueCount, 1);
  assert.equal(ar.overdueAmount, 1100000);
  assert.equal(ar.dueSoonCount, 1);
  assert.equal(ar.totalUnpaid, 1650000);
  assert.equal(ar.paidAmount, 330000);
});

test('CSV import/export round-trip for quote line items', () => {
  const csv = '품목명,규격,수량,단위,단가,비고\n"로고, 브랜드 디자인",AI/PNG,1,식,500000,초안 2종\n명함 인쇄,200매,2,박스,15000,무광코팅';
  const parsed = engine.parseItemsCsv(csv);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].name, '로고, 브랜드 디자인');
  assert.equal(parsed[0].unitPrice, 500000);
  assert.equal(parsed[1].qty, 2);

  const totals = engine.calculateDocumentTotals(parsed, { taxMode: 'vat_separate' });
  const exported = engine.exportItemsCsv(totals.items);
  assert.ok(exported.startsWith('\uFEFF품목명,규격,수량'));
  assert.ok(exported.includes('"로고, 브랜드 디자인"'));
});
