import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const eng = require('../order-waybill-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running K-Seller Order, Waybill & CS Pro Engine Tests...');

test('1. CSV/TSV delimiter detection and RFC4180 quoted parsing', () => {
  const tsv = '주문번호\t수취인명\t상품명\n1001\t홍길동\t"가습기, 화이트"';
  const p = eng.parseDelimited(tsv);
  assert.equal(p.delimiter, '\t');
  assert.equal(p.headers.length, 3);
  assert.equal(p.rows.length, 1);
  assert.equal(p.rows[0]['상품명'], '가습기, 화이트');
});

test('2. Phone normalization (mobile, 050 safe number, Seoul 02)', () => {
  const m = eng.normalizePhone('01012345678');
  assert.equal(m.formatted, '010-1234-5678');
  assert.equal(m.valid, true);
  assert.equal(m.isSafeNumber, false);

  const s = eng.normalizePhone('050712345678');
  assert.equal(s.formatted, '0507-1234-5678');
  assert.equal(s.isSafeNumber, true);
  assert.equal(s.valid, true);

  const l = eng.normalizePhone('021234567');
  assert.equal(l.formatted, '02-123-4567');
  assert.equal(l.valid, true);
});

test('3. Remote zone (Jeju, Ulleungdo, Shinan, normal) detection', () => {
  assert.equal(eng.detectRemoteZone('63122', '제주특별자치도 제주시 연삼로 473').zone, 'jeju');
  assert.equal(eng.detectRemoteZone('63122', '제주특별자치도 제주시 연삼로 473').surcharge, 3000);
  assert.equal(eng.detectRemoteZone('40220', '경상북도 울릉군 울릉읍 도동길 45').zone, 'island');
  assert.equal(eng.detectRemoteZone('58832', '전라남도 신안군 암태면 중부로 12').zone, 'island');
  assert.equal(eng.detectRemoteZone('63365', '제주특별자치도 제주시 우도면 연평리').zone, 'island');
  assert.equal(eng.detectRemoteZone('06134', '서울특별시 강남구 테헤란로 152').zone, 'normal');
});

test('4. SmartStore sample normalization, auto-bundling, and summary', () => {
  const parsed = eng.parseDelimited(eng.SAMPLE_SMARTSTORE_CSV);
  const norm = eng.normalizeOrders(parsed.rows, parsed.headers);
  assert.equal(norm.channelDetected, '스마트스토어');
  assert.equal(norm.orders.length, 5);

  const bundled = eng.bundleOrders(norm.orders, true);
  assert.equal(bundled.length, 4); // 김민수 2건 합포장
  const kim = bundled.find(s => s.receiver === '김민수');
  assert.equal(kim.isBundled, true);
  assert.equal(kim.bundledCount, 2);
  assert.equal(kim.totalQty, 3);
  assert.equal(kim.orderIds.length, 2);

  const sum = eng.summarizeShipments(norm.orders, bundled);
  assert.equal(sum.totalRawOrders, 5);
  assert.equal(sum.totalShipments, 4);
  assert.equal(sum.savedBoxes, 1);
  assert.equal(sum.jejuCount, 1);
  assert.equal(sum.islandCount, 1);
  assert.equal(sum.extraShippingTotal, 8000);
});

test('5. Coupang Wing sample normalization and bundling', () => {
  const parsed = eng.parseDelimited(eng.SAMPLE_COUPANG_CSV);
  const norm = eng.normalizeOrders(parsed.rows, parsed.headers);
  assert.equal(norm.channelDetected, '쿠팡');
  assert.equal(norm.orders.length, 3);
  const bundled = eng.bundleOrders(norm.orders, true);
  assert.equal(bundled.length, 2);
  assert.equal(bundled[0].totalQty, 3);
  assert.equal(bundled[1].zone, 'island');
});

test('6. Courier CSV export with UTF-8 BOM across all 6 presets', () => {
  const parsed = eng.parseDelimited(eng.SAMPLE_SMARTSTORE_CSV);
  const norm = eng.normalizeOrders(parsed.rows, parsed.headers);
  const bundled = eng.bundleOrders(norm.orders, true);

  for (const presetKey of Object.keys(eng.COURIER_PRESETS)) {
    const csv = eng.exportCourierCsv(bundled, presetKey);
    assert.ok(csv.startsWith('\uFEFF'), `${presetKey} should start with UTF-8 BOM`);
    const re = eng.parseDelimited(csv);
    assert.equal(re.rows.length, 4, `${presetKey} should have 4 shipment rows`);
  }
});

test('7. Tracking number reverse matching (bundled split + phone fallback)', () => {
  const parsed = eng.parseDelimited(eng.SAMPLE_SMARTSTORE_CSV);
  const norm = eng.normalizeOrders(parsed.rows, parsed.headers);
  const res = eng.matchTrackingNumbers(norm.orders, eng.SAMPLE_TRACKING_CSV, 'CJ대한통운');

  assert.equal(res.totalOrders, 5);
  assert.equal(res.matchedCount, 5);
  assert.equal(res.unmatchedCount, 0);
  assert.equal(res.matchRate, 100);

  // Check bundled order split back into 2 individual SmartStore order IDs with same tracking no
  const k1 = res.matched.find(r => r.orderId === '202612200011');
  const k2 = res.matched.find(r => r.orderId === '202612200012');
  assert.equal(k1.trackingNo, '6510-1111-2222');
  assert.equal(k2.trackingNo, '6510-1111-2222');

  // Check Park Ji-hoon matched by receiver+phone fallback when orderId was empty in tracking file
  const park = res.matched.find(r => r.orderId === '202612200014');
  assert.equal(park.trackingNo, '6891-5555-6666');
  assert.equal(park.courier, '우체국택배');
  assert.equal(park.matchType, '수취인+연락처 일치');

  const dispatchCsv = eng.exportMarketDispatchCsv(res.matched, 'smartstore');
  assert.ok(dispatchCsv.startsWith('\uFEFF'));
  assert.equal(eng.parseDelimited(dispatchCsv).rows.length, 5);
});

test('8. Return & exchange refund/loss math (buyer remorse vs seller fault)', () => {
  // Buyer remorse on free-shipping 29,900 KRW item, 6,000 return fee, resellable with 500 repack cost
  const r1 = eng.calculateReturnImpact({
    salePrice: 29900,
    productCost: 12000,
    marketFeeRate: 5.85,
    isFreeShipping: true,
    sellerRealShipOutCost: 2800,
    sellerRealReturnCost: 3000,
    buyerChargedReturnFee: 6000,
    zoneExtraShip: 0,
    reason: 'buyer_remorse',
    isResellable: true,
    repackagingCost: 500
  });
  assert.equal(r1.customerRefund, 23900);
  assert.equal(r1.netLogisticsLoss, -200); // 5800 real cost - 6000 recovered = +200 buffer
  assert.equal(r1.sellerNetImpact, -300); // -(-200 + 500) = -300

  // Seller fault, damaged (not resellable)
  const r2 = eng.calculateReturnImpact({
    salePrice: 29900,
    productCost: 12000,
    isFreeShipping: false,
    buyerPaidInitialShipping: 3000,
    sellerRealShipOutCost: 2800,
    sellerRealReturnCost: 3000,
    reason: 'seller_fault',
    isResellable: false
  });
  assert.equal(r2.customerRefund, 32900); // full refund including initial shipping
  assert.equal(r2.sellerNetImpact, -17800); // -(5800 + 12000)
});

test('9. CS Macro Studio template rendering across all 12 templates and 3 tones', () => {
  assert.equal(eng.CS_TEMPLATES.length, 12);
  for (const tpl of eng.CS_TEMPLATES) {
    for (const tone of ['polite', 'friendly', 'official']) {
      const rendered = eng.renderCsTemplate(tpl.id, tone, {
        스토어명: '테스트상점',
        고객명: '김철수',
        상품명: '미니선풍기'
      });
      assert.ok(rendered.length > 20, `${tpl.id}/${tone} rendered too short`);
      assert.ok(!rendered.includes('{스토어명}'), 'unreplaced placeholder');
    }
  }
});

console.log(`\nALL ${passed} TESTS PASSED!`);
