import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../lease-rent-engine.js';

test('getLegalConversionCap computes housing and commercial caps accurately', () => {
  assert.equal(engine.getLegalConversionCap('housing', 2.5), 4.5);
  assert.equal(engine.getLegalConversionCap('housing', 9.0), 10);
  assert.equal(engine.getLegalConversionCap('commercial', 2.5), 11.25);
  assert.equal(engine.getLegalConversionCap('commercial', 3.5), 12);
});

test('calcConversion converts jeonse to wolse and wolse to jeonse', () => {
  const j2w = engine.calcConversion({
    mode: 'jeonse_to_wolse',
    propertyType: 'housing',
    bokBaseRate: 2.5,
    conversionRate: 4.5,
    currentDeposit: 300_000_000,
    newDeposit: 100_000_000,
    loanRate: 3.8
  });
  assert.equal(j2w.diffDeposit, 200_000_000);
  assert.equal(j2w.monthlyRent, 750_000);
  assert.equal(j2w.exceedsLegalCap, false);
  assert.ok(j2w.monthlySavingsWithLoan > 0);

  const w2j = engine.calcConversion({
    mode: 'wolse_to_jeonse',
    propertyType: 'housing',
    bokBaseRate: 2.5,
    conversionRate: 4.5,
    currentDeposit: 100_000_000,
    currentMonthlyRent: 750_000,
    targetMonthlyRent: 0
  });
  assert.equal(w2j.addedDeposit, 200_000_000);
  assert.equal(w2j.convertedDeposit, 300_000_000);
});

test('calcRentCap5Pct validates 5% statutory rent cap including mixed deposit+rent', () => {
  const ok = engine.calcRentCap5Pct({
    propertyType: 'housing',
    bokBaseRate: 2.5,
    conversionRate: 4.5,
    prevDeposit: 100_000_000,
    prevMonthlyRent: 600_000,
    nextDeposit: 105_000_000,
    nextMonthlyRent: 630_000
  });
  assert.equal(ok.isWithinCap, true);
  assert.equal(ok.increasePct, 5);

  const over = engine.calcRentCap5Pct({
    propertyType: 'housing',
    bokBaseRate: 2.5,
    conversionRate: 4.5,
    prevDeposit: 100_000_000,
    prevMonthlyRent: 600_000,
    nextDeposit: 110_000_000,
    nextMonthlyRent: 700_000
  });
  assert.equal(over.isWithinCap, false);
  assert.ok(over.excessConverted > 0);
});

test('calcBrokerageFee applies 2026 brackets, 50M*70 lease rule, caps, and VAT', () => {
  // 주택 임대차 5천만원 미만 구간 (보증금 1천 + 월세 35만 -> 1천+3500만=4500만 < 5천만 -> *70 적용 = 3450만)
  const smallLease = engine.calcBrokerageFee({
    category: 'house_lease',
    price: 10_000_000,
    monthlyRent: 350_000,
    vatMode: 'general'
  });
  assert.equal(smallLease.transactionAmount, 34_500_000);
  assert.equal(smallLease.capRate, 0.5);
  assert.equal(smallLease.brokerageFee, 172_500);
  assert.equal(smallLease.vat, 17_250);
  assert.equal(smallLease.totalFee, 189_750);

  // 주택 임대차 5천만원 미만 한도 20만원 적용 확인 (보증금 4800만)
  const cappedLease = engine.calcBrokerageFee({
    category: 'house_lease',
    price: 48_000_000,
    monthlyRent: 0,
    vatMode: 'exempt'
  });
  assert.equal(cappedLease.capApplied, true);
  assert.equal(cappedLease.brokerageFee, 200_000);
  assert.equal(cappedLease.vat, 0);

  // 주택 매매 8억원 (0.4%)
  const sale800m = engine.calcBrokerageFee({
    category: 'house_sale',
    price: 800_000_000,
    vatMode: 'general'
  });
  assert.equal(sale800m.capRate, 0.4);
  assert.equal(sale800m.brokerageFee, 3_200_000);
  assert.equal(sale800m.totalFee, 3_520_000);
});

test('calcRentTaxCredit calculates 17%/15% brackets, 10M cap, and cash receipt comparison', () => {
  const lowSalary = engine.calcRentTaxCredit({
    annualSalary: 50_000_000,
    monthlyRent: 900_000,
    monthsPaid: 12,
    isHomeless: true,
    meetsHousingSpec: true
  });
  assert.equal(lowSalary.eligible, true);
  assert.equal(lowSalary.creditRatePct, 17);
  assert.equal(lowSalary.cappedRent, 10_000_000);
  assert.equal(lowSalary.nationalTaxCredit, 1_700_000);
  assert.equal(lowSalary.totalTaxCreditRefund, 1_870_000);
  assert.equal(lowSalary.betterOption, 'tax_credit');

  const highSalary = engine.calcRentTaxCredit({
    annualSalary: 95_000_000,
    monthlyRent: 800_000,
    monthsPaid: 12,
    isHomeless: true,
    meetsHousingSpec: true
  });
  assert.equal(highSalary.eligible, false);
  assert.equal(highSalary.totalTaxCreditRefund, 0);
  assert.equal(highSalary.betterOption, 'cash_receipt');
  assert.ok(highSalary.cashReceiptRefund > 0);
});

test('calcLeaseTimeline computes housing (6~2m) and commercial (6~1m) notice windows', () => {
  const housingOpen = engine.calcLeaseTimeline({
    propertyType: 'housing',
    endDate: '2026-12-31',
    refDate: '2026-09-15'
  });
  assert.equal(housingOpen.noticeWindowStart, '2026-06-30');
  assert.equal(housingOpen.noticeDeadline, '2026-10-31');
  assert.equal(housingOpen.status, 'notice_window_open');

  const housingImplicit = engine.calcLeaseTimeline({
    propertyType: 'housing',
    endDate: '2026-12-31',
    refDate: '2026-11-15'
  });
  assert.equal(housingImplicit.status, 'implicit_renewal_zone');

  const commercialOpen = engine.calcLeaseTimeline({
    propertyType: 'commercial',
    endDate: '2026-12-31',
    refDate: '2026-11-15'
  });
  assert.equal(commercialOpen.noticeDeadline, '2026-11-30');
  assert.equal(commercialOpen.status, 'notice_window_open');
});

test('analyzeJeonseSafety flags HUG 126% rule and LTV risk levels', () => {
  const safe = engine.analyzeJeonseSafety({
    marketPrice: 500_000_000,
    officialPrice: 350_000_000,
    seniorMortgage: 0,
    seniorDeposit: 0,
    myDeposit: 300_000_000
  });
  assert.equal(safe.ltvRatio, 60);
  assert.equal(safe.hugCap, 441_000_000);
  assert.equal(safe.hugEligible, true);
  assert.equal(safe.riskLevel, 'safe');

  const danger = engine.analyzeJeonseSafety({
    marketPrice: 300_000_000,
    officialPrice: 200_000_000,
    seniorMortgage: 100_000_000,
    seniorDeposit: 0,
    myDeposit: 180_000_000
  });
  assert.equal(danger.hugEligible, false);
  assert.equal(danger.riskLevel, 'danger');
});

test('numberToKoreanWon & generateDocument produce valid Korean legal drafts', () => {
  assert.equal(engine.numberToKoreanWon(125_000_000), '일억이천오백만원');
  assert.equal(engine.numberToKoreanWon(900_000), '구십만원');

  const receipt = engine.generateDocument('receipt', {
    landlord: '이임대',
    tenant: '박임차',
    monthlyRent: 700_000,
    maintenanceFee: 100_000
  });
  assert.ok(receipt.body.includes('팔십만원정'));

  const notice = engine.generateDocument('deposit_return', {
    landlord: '이임대',
    tenant: '박임차',
    deposit: 200_000_000,
    contractEnd: '2026-12-31'
  });
  assert.ok(notice.body.includes('이억원정'));
  assert.ok(notice.body.includes('임차권등기명령'));
});
