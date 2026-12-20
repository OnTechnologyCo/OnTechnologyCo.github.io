import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../store-bep-engine.js';

test('calculateChannelMargin computes Baemin1Plus top35 fees, VAT, and net margin accurately', () => {
  const p = engine.DELIVERY_PRESETS.baemin_top35;
  const res = engine.calculateChannelMargin({
    channelId: p.id,
    channelName: p.name,
    channelType: p.channelType,
    menuPrice: 20000,
    foodCost: 7000,
    packagingCost: 1000,
    storeCouponDiscount: 1000,
    brokerageRatePct: p.brokerageRatePct,
    paymentRatePct: p.paymentRatePct,
    storeDeliveryFee: p.storeDeliveryFee,
    vatOnFeePct: p.vatOnFeePct,
    includeSalesVat: false
  });

  // effectiveSales = 19,000
  // brokerage = round(20000 * 7.8%) = 1,560
  // payment = round(19000 * 3.0%) = 570
  // delivery = 3,400 -> feeSubtotal = 5,530 -> feeVat = 553 -> totalPlatformDeduction = 6,083
  // netSettlement = 19,000 - 6,083 = 12,917
  // contributionMargin = 12,917 - 7,000 - 1,000 = 4,917
  assert.equal(res.effectiveSales, 19000);
  assert.equal(res.brokerageFee, 1560);
  assert.equal(res.paymentFee, 570);
  assert.equal(res.feeVat, 553);
  assert.equal(res.totalPlatformDeduction, 6083);
  assert.equal(res.contributionMargin, 4917);
  assert.equal(res.status, 'healthy');
});

test('compareAllChannels shows Hall margin strictly higher than Delivery Top35 and flags low-ticket loss', () => {
  const rows = engine.compareAllChannels({
    menuPrice: 8000,
    foodCost: 3500,
    packagingCost: 800,
    storeCouponDiscount: 0,
    includeSalesVat: true,
    taxableInputRatio: 70
  });
  const baemin = rows.find((r) => r.channelId === 'baemin_top35');
  const hall = rows.find((r) => r.channelId === 'hall');
  assert.ok(baemin && hall);
  assert.equal(hall.packagingCost, 0);
  assert.equal(hall.storeDeliveryFee, 0);
  assert.ok(hall.contributionMargin > baemin.contributionMargin);
  assert.equal(baemin.status, 'loss');
});

test('recommendPriceForTargetMargin finds minimum 100-KRW price meeting target net margin', () => {
  const p = engine.DELIVERY_PRESETS.baemin_top35;
  const rec = engine.recommendPriceForTargetMargin({
    channelType: 'delivery',
    foodCost: 7500,
    packagingCost: 1000,
    storeCouponDiscount: 1000,
    brokerageRatePct: p.brokerageRatePct,
    paymentRatePct: p.paymentRatePct,
    storeDeliveryFee: p.storeDeliveryFee,
    vatOnFeePct: p.vatOnFeePct,
    includeSalesVat: true,
    taxableInputRatio: 70
  }, 25);

  assert.equal(rec.achievable, true);
  assert.equal(rec.recommendedPrice % 100, 0);
  assert.ok(rec.achievedMarginPct >= 25);

  // One step below should be below target
  const below = engine.calculateChannelMargin({
    channelType: 'delivery',
    menuPrice: rec.recommendedPrice - 100,
    foodCost: 7500,
    packagingCost: 1000,
    storeCouponDiscount: 1000,
    brokerageRatePct: p.brokerageRatePct,
    paymentRatePct: p.paymentRatePct,
    storeDeliveryFee: p.storeDeliveryFee,
    vatOnFeePct: p.vatOnFeePct,
    includeSalesVat: true,
    taxableInputRatio: 70
  });
  assert.ok(below.marginRatePct < 25);
});

test('calculateRecipeCost accounts for loss rate and inflation shocks', () => {
  const res = engine.calculateRecipeCost({
    servings: 1,
    packagingCost: 1000,
    sellingPrice: 20000,
    targetFoodCostPct: 30,
    ingredients: [
      { name: '닭고기', purchasePrice: 10000, purchaseQty: 1000, unit: 'g', usageQty: 400, lossRatePct: 20 }
    ]
  });
  // effectiveUsage = 400 / 0.8 = 500g -> cost = 5,000 KRW
  assert.equal(res.foodCostPerServing, 5000);
  assert.equal(res.foodCostRatePct, 25);
  assert.equal(res.inflationShock.plus20FoodCost, 6000);
  assert.equal(res.recommendedPriceByFoodCost, 16700);
});

test('calculateLaborCost applies 2026 minimum wage check, weekly holiday pay >= 15h, and skips < 15h', () => {
  const res = engine.calculateLaborCost([
    { role: '풀타임 주방', hourlyWage: 10320, hoursPerWeek: 40, count: 1, includeInsurance: true },
    { role: '주말 초단시간', hourlyWage: 10320, hoursPerWeek: 12, count: 1, includeInsurance: false }
  ]);
  assert.equal(res.details[0].weeklyHolidayHours, 8);
  assert.equal(res.details[0].belowMinWage, false);
  assert.ok(res.details[0].monthlyHolidayPay > 0);
  assert.ok(res.details[0].employerInsurance > 0);

  assert.equal(res.details[1].weeklyHolidayHours, 0);
  assert.equal(res.details[1].monthlyHolidayPay, 0);
  assert.equal(res.details[1].employerInsurance, 0);
});

test('calculateStoreBEP computes weighted CMR, monthly/daily BEP, and target profit sales', () => {
  const res = engine.calculateStoreBEP({
    fixedCosts: {
      rent: 2500000,
      maintenance: 300000,
      utilities: 600000,
      loanInterest: 400000,
      marketing: 500000,
      otherFixed: 200000,
      laborCost: 4500000
    },
    operatingDays: 26,
    avgOrderValue: 22000,
    deliverySharePct: 60,
    pickupSharePct: 15,
    hallSharePct: 25,
    deliveryCmrPct: 35,
    pickupCmrPct: 55,
    hallCmrPct: 65,
    targetMonthlyProfit: 5000000,
    expectedDailyOrders: 40
  });

  // totalFixedCost = 9,000,000
  // weightedCmr = 0.6*35 + 0.15*55 + 0.25*65 = 21 + 8.25 + 16.25 = 45.5%
  assert.equal(res.totalFixedCost, 9000000);
  assert.equal(res.weightedCmrPct, 45.5);
  assert.equal(res.bepPossible, true);
  assert.ok(res.bepMonthlySales > 19000000 && res.bepMonthlySales < 20500000);
  assert.ok(res.targetMonthlySales > res.bepMonthlySales);
  assert.equal(res.projection.projectedMonthlyOrders, 1040);
});

test('parseCsvText, auditMenuBatch, and exportAuditCsv handle Korean CSV & price hike uplift', () => {
  const csv = '\uFEFF메뉴명,판매가,식자재원가,포장비,월판매수량,쿠폰할인\n"치킨, 후라이드",20000,7500,1000,100,1000\n미니 사이드,5000,2000,500,50,0';
  const rows = engine.parseCsvText(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, '치킨, 후라이드');
  assert.equal(rows[0].menuPrice, 20000);

  const audit = engine.auditMenuBatch(rows, {
    presetId: 'baemin_top35',
    includeSalesVat: false,
    priceDeltaW: 1000,
    costCutPct: 5
  });
  assert.equal(audit.menuCount, 2);
  assert.equal(audit.summary.lossCount, 1); // 5,000 KRW side dish loses money on delivery
  assert.ok(audit.summary.monthlyUplift > 0);

  const outCsv = engine.exportAuditCsv(audit);
  assert.ok(outCsv.startsWith('\uFEFF메뉴명,'));
  assert.ok(outCsv.includes('"치킨, 후라이드"'));
});
