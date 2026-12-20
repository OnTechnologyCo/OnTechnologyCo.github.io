import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../settlement-inventory-engine.js';

test('parseDelimited handles UTF-8 BOM, quoted KRW numbers, and TSV', () => {
  const csv = '\ufeff주문번호,상품명,결제금액\r\nORD-1,"스테인리스, 보온병","34,900원"\r\nORD-2,텀블러,18900';
  const parsed = engine.parseDelimited(csv);
  assert.equal(parsed.headers.length, 3);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0]['상품명'], '스테인리스, 보온병');
  assert.equal(engine.parseKRW(parsed.rows[0]['결제금액']), 34900);

  const tsv = '주문번호\t결제금액\nORD-9\t12,500원';
  const parsedTsv = engine.parseDelimited(tsv);
  assert.equal(parsedTsv.rows[0]['주문번호'], 'ORD-9');
  assert.equal(engine.parseKRW(parsedTsv.rows[0]['결제금액']), 12500);
});

test('reconcileSettlements detects negative payout, high fee, missing payout, duplicate, mismatch, and unsettled orders', () => {
  const settleCsv = [
    '주문번호,마켓,상품명,결제금액,수수료,배송비,할인,정산금액,매입원가',
    'NS-1001,스마트스토어,무선충전기,"29,900","1,794","3,000","0","31,106","11,000"',
    'CP-2001,쿠팡,실리콘매트,"19,800","4,500","-3,000","2,000","10,300","7,000"',
    'CP-2002,쿠팡,반품건,"15,000","1,500","-6,000","10,000","-2,500","5,000"',
    'NS-1002,스마트스토어,보류의심건,"42,000","2,520","0","0","0","18,000"',
    'NS-1001,스마트스토어,중복주문건,"29,900","1,794","0","0","28,106","11,000"',
  ].join('\n');

  const orderCsv = [
    '주문번호,마켓,상품명,결제금액',
    'NS-1001,스마트스토어,무선충전기,29900',
    'NS-1003,스마트스토어,미정산누락상품,55000',
  ].join('\n');

  const res = engine.reconcileSettlements(settleCsv, {
    highFeeRateThresholdPct: 18,
    mismatchToleranceKRW: 100,
    orderListCsv: orderCsv,
  });

  assert.equal(res.summary.totalRows, 5);
  assert.equal(res.summary.unsettledCount, 1);
  assert.equal(res.summary.unsettledGross, 55000);
  assert.equal(res.unsettledOrders[0].orderId, 'NS-1003');

  // Row 0 is clean
  assert.deepEqual(res.items[0].flags, []);
  // Row 1 has high fee rate ((19800 - 10300) / 19800 = 47.98% > 18%)
  assert.ok(res.items[1].flags.includes('HIGH_FEE_RATE'));
  // Row 2 has negative payout
  assert.ok(res.items[2].flags.includes('NEGATIVE_PAYOUT'));
  // Row 3 has missing payout (0 KRW) & calc mismatch
  assert.ok(res.items[3].flags.includes('MISSING_PAYOUT'));
  assert.ok(res.items[3].flags.includes('CALC_MISMATCH'));
  // Row 4 is duplicate order id
  assert.ok(res.items[4].flags.includes('DUPLICATE_ORDER_NO'));

  const csvOut = engine.exportAnomaliesCsv(res);
  assert.ok(csvOut.startsWith('\ufeff'));
  assert.ok(csvOut.includes('NS-1003'));
  assert.ok(csvOut.includes('마이너스 정산'));
});

test('analyzeInventoryReorder calculates safety stock, ROP, MOQ rounding, statuses, and ABC grades', () => {
  const invCsv = [
    'SKU,상품명,거래처,현재재고,입고예정,일평균판매,리드타임,MOQ,매입단가,판매가',
    'SKU-A1,히트상품 고속충전기,선전A사,35,0,10,7,50,4500,19900',
    'SKU-B1,보조케이블 2m,국내도매B,120,0,5,14,100,1200,5900',
    'SKU-C1,과잉재고 케이스,국내도매B,800,0,4,5,50,1800,9900',
    'SKU-D1,악성재고 구형거치대,선전A사,150,0,0,10,50,2500,12000',
  ].join('\n');

  const res = engine.analyzeInventoryReorder(invCsv, {
    serviceLevel: '95',
    demandCv: 0.35,
    targetCoverDays: 30,
    overstockDays: 90,
  });

  assert.equal(res.summary.totalSkus, 4);
  assert.equal(res.items[0].status, 'CRITICAL'); // 35 / 10 = 3.5 days <= 7 lead time
  assert.equal(res.items[0].abcGrade, 'A');
  assert.ok(res.items[0].recommendedOrderQty >= 350);
  assert.equal(res.items[0].recommendedOrderQty % 50, 0); // MOQ 50 multiple

  assert.equal(res.items[2].status, 'OVERSTOCK'); // 800 / 4 = 200 days >= 90
  assert.equal(res.items[2].recommendedOrderQty, 0);

  assert.equal(res.items[3].status, 'DEAD_STOCK');
  assert.equal(res.items[3].recommendedOrderQty, 0);

  const poCsv = engine.exportPurchaseOrderCsv(res);
  assert.ok(poCsv.startsWith('\ufeff'));
  assert.ok(poCsv.includes('SKU-A1'));
  assert.ok(!poCsv.includes('SKU-D1'));
});

test('simulateRocketGrowthFees classifies size tiers and computes long-term storage surcharge', () => {
  const tierXS = engine.classifyRocketTier(20, 15, 10, 0.5);
  assert.equal(tierXS.id, 'XS');

  const tierL = engine.classifyRocketTier(50, 45, 35, 8);
  assert.equal(tierL.id, 'L');

  const simShort = engine.simulateRocketGrowthFees({
    lengthCm: 25,
    widthCm: 20,
    heightCm: 15,
    weightKg: 1.2,
    salePrice: 29900,
    unitCost: 9000,
    categoryFeePct: 10.8,
    adCostPerUnit: 2000,
    stockUnits: 100,
    holdingDays: 25,
  });
  assert.equal(simShort.tier.id, 'S');
  assert.equal(simShort.longTermSurcharge, 0);
  assert.ok(simShort.unitNetProfit > 0);
  assert.equal(simShort.riskLevel, 'SAFE');

  const simLong = engine.simulateRocketGrowthFees({
    lengthCm: 25,
    widthCm: 20,
    heightCm: 15,
    weightKg: 1.2,
    salePrice: 29900,
    unitCost: 9000,
    categoryFeePct: 10.8,
    adCostPerUnit: 2000,
    stockUnits: 100,
    holdingDays: 120,
  });
  assert.ok(simLong.longTermSurcharge > 0);
  assert.ok(simLong.unitStorageTotal > simShort.unitStorageTotal * 5);
  assert.equal(simLong.riskLevel, 'LONG_TERM_BOMB');
});

test('simulateMonthlyPnlCashflow computes operating profit, VAT reserve, BEP, CCC, and working capital', () => {
  const res = engine.simulateMonthlyPnlCashflow({
    monthlyRevenue: 30000000,
    cogsPct: 40,
    marketFeePct: 11,
    adSpend: 3000000,
    shippingPackCost: 1500000,
    returnLossPct: 2,
    fixedOverhead: 2000000,
    isSimplifiedTax: false,
    inventoryDays: 35,
    settlementDelayDays: 18,
    supplierCreditDays: 0,
    factoringFeePct: 0.8,
  });

  assert.equal(res.cogs, 12000000);
  assert.equal(res.marketFee, 3300000);
  assert.equal(res.returnLoss, 600000);
  assert.equal(res.contributionMargin, 9600000);
  assert.equal(res.operatingProfit, 7600000);
  assert.ok(res.vatReserve > 0);
  assert.ok(res.breakEvenMonthlyRevenue > 0);
  assert.equal(res.cashConversionCycleDays, 53);
  assert.ok(res.requiredWorkingCapital > 20000000);
  assert.ok(res.annualizedFactoringAprPct > 10);

  const simp = engine.simulateMonthlyPnlCashflow({
    monthlyRevenue: 10000000,
    isSimplifiedTax: true,
  });
  assert.equal(simp.vatReserve, 150000);
});
