'use strict';

const assert = require('assert');
const E = require('../vat-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}

test('1. splitVatFromGross splits 11,000,000 into 10,000,000 supply + 1,000,000 VAT', () => {
  const s = E.splitVatFromGross(11000000);
  assert.strictEqual(s.supply, 10000000);
  assert.strictEqual(s.vat, 1000000);
});

test('2. Individual general e-commerce seller calculates VAT + 1.3% card credit + 10k e-filing', () => {
  const r = E.calculateVatReturn({
    taxType: 'general',
    industry: 'retail_ecommerce',
    salesTaxInvoiceGross: 11000000,
    salesCardCashReceiptGross: 44000000,
    salesOtherCashGross: 0,
    purchaseTaxInvoiceGross: 22000000,
    purchaseCardCashGross: 0,
    prevYearSalesGross: 100000000,
    prepaidEstimatedVat: 500000,
    useEFiling: true
  });
  // Output VAT = 1,000,000 + 4,000,000 = 5,000,000; Input VAT = 2,000,000; net = 3,000,000
  // Card credit = floor(44,000,000 * 0.013) = 572,000
  // E-filing = 10,000; Prepaid = 500,000 => Final = 3,000,000 - 572,000 - 10,000 - 500,000 = 1,918,000
  assert.strictEqual(r.outputVat, 5000000);
  assert.strictEqual(r.inputVatCredit, 2000000);
  assert.strictEqual(r.cardIssuanceCredit, 572000);
  assert.strictEqual(r.eFilingCreditApplied, 10000);
  assert.strictEqual(r.finalPayableVat, 1918000);
  assert.strictEqual(r.isRefund, false);
});

test('3. General taxpayer refund when input VAT exceeds output VAT', () => {
  const r = E.calculateVatReturn({
    taxType: 'general',
    industry: 'retail_ecommerce',
    salesCardCashReceiptGross: 11000000,
    purchaseTaxInvoiceGross: 33000000,
    prevYearSalesGross: 50000000,
    useEFiling: true
  });
  // Output 1M, Input 3M => -2M refund, card credit 0 (cannot create/increase refund), e-filing 0
  assert.strictEqual(r.finalPayableVat, -2000000);
  assert.strictEqual(r.cardIssuanceCredit, 0);
  assert.strictEqual(r.eFilingCreditApplied, 0);
  assert.strictEqual(r.isRefund, true);
});

test('4. General restaurant deemed input tax credit (9/109, 65% cap <= 100M supply)', () => {
  const r = E.calculateVatReturn({
    taxType: 'general',
    industry: 'restaurant',
    salesCardCashReceiptGross: 55000000, // supply 50M
    exemptAgriPurchase: 10900000, // within 65% of 50M (32.5M)
    prevYearSalesGross: 100000000,
    useEFiling: false
  });
  assert.strictEqual(r.deemedCredit.eligible, true);
  assert.strictEqual(r.deemedCredit.rateLabel, '9/109');
  assert.strictEqual(r.deemedCredit.credit, 900000);
});

test('5. Simplified taxpayer under 48M KRW is exempt from payment (finalPayableVat === 0)', () => {
  const r = E.calculateVatReturn({
    taxType: 'simplified',
    industry: 'retail_ecommerce',
    salesCardCashReceiptGross: 45000000,
    purchaseTaxInvoiceGross: 20000000,
    useEFiling: true
  });
  assert.strictEqual(r.isSimplifiedExempt, true);
  assert.strictEqual(r.finalPayableVat, 0);
  assert.ok(r.warnings.some((w) => w.includes('4,800만 원 미만')));
});

test('6. Simplified taxpayer >= 104M KRW triggers 2027.07.01 general conversion warning', () => {
  const r = E.calculateVatReturn({
    taxType: 'simplified',
    industry: 'service_it', // 30% VA rate
    salesCardCashReceiptGross: 110000000,
    purchaseTaxInvoiceGross: 20000000,
    exemptAgriPurchase: 5000000,
    useEFiling: true
  });
  // Output = 110M * 0.30 * 0.10 = 3,300,000; Input = 20M * 0.005 = 100,000; net = 3,200,000
  // Card credit = 110M * 0.013 = 1,430,000; E-filing = 10,000 => Final = 1,760,000
  assert.strictEqual(r.willConvertToGeneral2027, true);
  assert.strictEqual(r.deemedCredit.credit, 0);
  assert.strictEqual(r.outputVat, 3300000);
  assert.strictEqual(r.inputVatCredit, 100000);
  assert.strictEqual(r.finalPayableVat, 1760000);
});

test('7. Corporate taxpayer excludes credit card issuance credit', () => {
  const r = E.calculateVatReturn({
    taxType: 'corporate',
    industry: 'service_it',
    salesCardCashReceiptGross: 55000000,
    purchaseTaxInvoiceGross: 11000000,
    useEFiling: true
  });
  assert.strictEqual(r.cardCreditEligible, false);
  assert.strictEqual(r.cardIssuanceCredit, 0);
  assert.strictEqual(r.finalPayableVat, 3990000);
});

test('8. Credit card issuance credit respects 10M annual cap minus 1st half used amount', () => {
  const r = E.calculateVatReturn({
    taxType: 'general',
    industry: 'retail_ecommerce',
    salesCardCashReceiptGross: 500000000, // 1.3% = 6.5M
    purchaseTaxInvoiceGross: 110000000,
    prevYearSalesGross: 900000000,
    usedCardCreditFirstHalf: 6000000, // remaining cap = 4M
    useEFiling: false
  });
  assert.strictEqual(r.cardIssuanceCredit, 4000000);
});

test('9. Multi-channel aggregator sums channels and flags missing platform fee & duplicate card/invoice', () => {
  const agg = E.aggregateSellerChannels([
    { name: '네이버 스마트스토어', cardPgGross: 10000000, cashReceiptGross: 2000000, taxInvoiceGross: 1000000, otherCashGross: 500000, platformFeeGross: 0 },
    { name: '쿠팡 윙', cardPgGross: 8000000, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 1200000 }
  ]);
  assert.strictEqual(agg.totals.totalSalesGross, 21500000);
  assert.strictEqual(agg.mappedForReturn.salesCardCashReceiptGross, 20000000);
  assert.strictEqual(agg.mappedForReturn.purchaseTaxInvoiceGross, 1200000);
  assert.strictEqual(agg.warnings.length, 2);
});

test('10. General vs Simplified comparison finds break-even purchase ratio and 7 brackets', () => {
  const cmp = E.compareGeneralVsSimplified({
    annualSalesGross: 80000000,
    industry: 'retail_ecommerce',
    purchaseRatioPct: 95,
    cardSharePct: 50
  });
  assert.strictEqual(cmp.bracketTable.length, 7);
  assert.ok(cmp.breakevenPurchaseRatioPct > 80 && cmp.breakevenPurchaseRatioPct < 92);
  assert.ok(cmp.general.finalPayableVat < cmp.simplified.finalPayableVat);
});

test('11. Bulk CSV analyzer detects non-deductible entertainment, passenger car, KTX', () => {
  const csv = [
    '구분,증빙유형,거래처,품목메모,공급대가',
    '매출,신용카드,스마트스토어,판매매출,22000000',
    '매입,세금계산서,도매상,상품사입,11000000',
    '매입,신용카드,식당,거래처 접대 식대,440000',
    '매입,신용카드,주유소,비영업용 승용차 주유,220000',
    '매입,신용카드,코레일,KTX 출장,110000'
  ].join('\n');
  const res = E.analyzeVatCsv(csv);
  assert.strictEqual(res.summary.rowCount, 5);
  assert.strictEqual(res.summary.salesVat, 2000000);
  assert.strictEqual(res.summary.deductiblePurchaseVat, 1000000);
  assert.strictEqual(res.summary.flaggedCount, 3);
  assert.strictEqual(res.summary.nonDeductiblePurchaseVat, 70000);
  assert.strictEqual(res.summary.estimatedGeneralVat, 1000000);
});

test('12. Late filing penalty calculates 50% reduction within 30 days + 0.022%/day late payment', () => {
  const p = E.calculateVatPenalty({
    penaltyType: 'nonfiling',
    unpaidTax: 2000000,
    delayDays: 10
  });
  // Report raw 20% = 400,000, 50% reduction => 200,000; Late = 2,000,000 * 10 * 0.00022 = 4,400
  assert.strictEqual(p.reportPenalty, 200000);
  assert.strictEqual(p.latePaymentPenalty, 4400);
  assert.strictEqual(p.totalPenalty, 204400);
  assert.strictEqual(p.totalDue, 2204400);
});

console.log('\nALL ' + passed + '/12 TESTS PASSED.');
