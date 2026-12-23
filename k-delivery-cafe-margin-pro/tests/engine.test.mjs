import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test('1. Baemin1 Plus Tier 1 (7.8% + 3,400 + 3% PG + 10% platform VAT) exact settlement', () => {
  const res = E.compareDeliveryChannels({
    menuPrice: 22000,
    foodCost: 8200,
    packagingCost: 900,
    couponDiscount: 0,
    winwinTier: 'tier1',
    pgFeeRate: 0.03,
    cardTier: 'micro',
    taxType: 'general',
    targetMarginPct: 25,
  });
  const b1 = res.channels.find((c) => c.id === 'baemin1');
  assert.equal(b1.commissionBase, 1716);
  assert.equal(b1.pgFeeBase, 660);
  assert.equal(b1.deliveryFeeBase, 3400);
  assert.equal(b1.platformFeeVat, 578);
  assert.equal(b1.totalPlatformDeduction, 6354);
  assert.equal(b1.settlementAmount, 15646);
  assert.ok(b1.recommendedPrice > 22000, 'Recommended price should exceed 22,000 for 25% target margin');
});

test('2. Tier 4 (하위 20%, 2.0%) dramatically improves margin over Tier 1', () => {
  const t1 = E.compareDeliveryChannels({ menuPrice: 20000, foodCost: 7000, winwinTier: 'tier1' });
  const t4 = E.compareDeliveryChannels({ menuPrice: 20000, foodCost: 7000, winwinTier: 'tier4' });
  const p1 = t1.channels.find((c) => c.id === 'baemin1').netProfit;
  const p4 = t4.channels.find((c) => c.id === 'baemin1').netProfit;
  assert.ok(p4 - p1 > 1500, `Expected Tier 4 profit lift > 1500, got ${p4 - p1}`);
});

test('3. Hall/Pickup beats all delivery channels & Ddangyo beats Yogiyo', () => {
  const res = E.compareDeliveryChannels({ menuPrice: 22000, foodCost: 8000, packagingCost: 900, winwinTier: 'tier1' });
  assert.equal(res.bestChannelId, 'hall_pickup');
  const dd = res.channels.find((c) => c.id === 'ddangyo');
  const yg = res.channels.find((c) => c.id === 'yogiyo');
  assert.ok(dd.netProfit > yg.netProfit);
});

test('4. Simplified taxpayer pays no VAT refund on platform fees (higher fee burden) but lower sales VAT', () => {
  const gen = E.compareDeliveryChannels({ menuPrice: 22000, foodCost: 8000, taxType: 'general' });
  const simp = E.compareDeliveryChannels({ menuPrice: 22000, foodCost: 8000, taxType: 'simplified' });
  const gB1 = gen.channels.find((c) => c.id === 'baemin1');
  const sB1 = simp.channels.find((c) => c.id === 'baemin1');
  assert.equal(sB1.netVatBurden, 330);
  assert.ok(sB1.netProfit > gB1.netProfit);
});

test('5. Recipe BOM yield/loss calculation & tax-free share', () => {
  const bom = E.calculateRecipeBOM([
    { name: 'Pork', purchasePrice: 14000, purchaseQty: 1000, usageQty: 100, lossRatePct: 20, isTaxFree: true },
    { name: 'Sauce', purchasePrice: 10000, purchaseQty: 1000, usageQty: 50, lossRatePct: 0, isTaxFree: false },
  ], 10000);
  // Pork: raw 1400 / 0.8 = 1750; Sauce: 500 -> total 2250
  assert.equal(bom.totalRawCost, 1900);
  assert.equal(bom.totalEffectiveCost, 2250);
  assert.equal(bom.totalLossCost, 350);
  assert.equal(bom.costRatioPct, 22.5);
  assert.ok(bom.taxFreeSharePct > 77 && bom.taxFreeSharePct < 78);
});

test('6. Restaurant VAT 9/109 deemed input credit & 1.3% card credit (individual)', () => {
  const vat = E.calculateRestaurantVAT({
    halfYearGrossSales: 120000000,
    halfYearTaxablePurchases: 42000000,
    halfYearTaxFreePurchases: 32000000,
    cardCashReceiptRatioPct: 95,
    bizEntity: 'individual',
  });
  // Supply value ~109,090,909 -> <= 200M -> 9/109 & 65% cap (~70.9M)
  assert.ok(vat.deemedRuleNote.includes('9/109'));
  assert.equal(vat.deemedInputVat, Math.round(32000000 * (9 / 109)));
  assert.equal(vat.cardSalesCredit, Math.round(120000000 * 0.95 * 0.013));
  assert.equal(vat.simplifiedEligible, false);
});

test('7. Restaurant VAT simplified taxpayer exemption (< 48M annual)', () => {
  const vat = E.calculateRestaurantVAT({
    halfYearGrossSales: 20000000,
    halfYearTaxablePurchases: 5000000,
    halfYearTaxFreePurchases: 5000000,
    bizEntity: 'individual',
  });
  assert.equal(vat.simplifiedEligible, true);
  assert.equal(vat.simplifiedExempt, true);
  assert.equal(vat.simplifiedPayableVat, 0);
});

test('8. Monthly Store BEP, weekly holiday pay (+20%), and delivery ad ROAS', () => {
  const bep = E.calculateStoreBEP({
    monthlyRent: 2800000,
    monthlyLaborBase: 4000000,
    includeWeeklyHolidayPay: true,
    monthlyUtilities: 1000000,
    monthlyAdSpend: 600000,
    targetMonthlyProfit: 5000000,
    operatingDays: 26,
    avgOrderPrice: 25000,
    variableCostRatioPct: 60,
  });
  assert.equal(bep.monthlyLaborTotal, 4800000);
  assert.equal(bep.totalFixedCost, 9200000);
  assert.equal(bep.contributionPerOrder, 10000);
  assert.equal(bep.bepMonthlyOrders, 920);
  assert.equal(bep.bepAdRoasPct, 250);
  assert.equal(bep.requiredAdSales, 1500000);
});

console.log(`\nALL ${passed}/8 TESTS PASSED!`);
