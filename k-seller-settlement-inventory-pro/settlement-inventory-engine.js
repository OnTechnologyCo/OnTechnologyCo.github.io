(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KSellerSettlementEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // -----------------------------
  // CSV / TSV Parsing & Formatting
  // -----------------------------
  function stripBom(text) {
    if (!text) return '';
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  }

  function detectDelimiter(text) {
    const firstLine = stripBom(text).split(/\r?\n/).find((l) => l.trim().length > 0) || '';
    const tabs = (firstLine.match(/\t/g) || []).length;
    const commas = (firstLine.match(/,/g) || []).length;
    return tabs > commas ? '\t' : ',';
  }

  function parseDelimited(text, delimiter) {
    const clean = stripBom(String(text || '')).trim();
    if (!clean) return { headers: [], rows: [] };
    const delim = delimiter || detectDelimiter(clean);
    const records = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\r') {
          // ignore
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some((cell) => cell !== '')) records.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some((cell) => cell !== '')) records.push(row);

    if (records.length === 0) return { headers: [], rows: [] };
    const headers = records[0].map((h) => h.trim());
    const rows = records.slice(1).map((cols) => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = cols[idx] !== undefined ? cols[idx] : '';
      });
      return obj;
    });
    return { headers, rows };
  }

  function parseKRW(val) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (val === null || val === undefined) return 0;
    const s = String(val)
      .replace(/원|KRW|₩|,|\s/gi, '')
      .replace(/^\+/, '');
    if (!s) return 0;
    const n = Number(s);
    return Number.isFinite(n) ? n : 0;
  }

  function parseNum(val, fallback) {
    if (typeof val === 'number') return Number.isFinite(val) ? val : (fallback || 0);
    if (val === null || val === undefined) return fallback || 0;
    const s = String(val).replace(/,|%|\s|일|개|원/g, '');
    if (!s) return fallback || 0;
    const n = Number(s);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function csvEscape(v) {
    const s = v === null || v === undefined ? '' : String(v);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function toCsvWithBom(headers, rowArrays) {
    const lines = [headers.map(csvEscape).join(',')];
    for (const arr of rowArrays) {
      lines.push(arr.map(csvEscape).join(','));
    }
    return '\ufeff' + lines.join('\r\n');
  }

  function pickCol(row, aliases) {
    const keys = Object.keys(row);
    for (const alias of aliases) {
      const exact = keys.find((k) => k.trim().toLowerCase() === alias.toLowerCase());
      if (exact !== undefined) return row[exact];
    }
    for (const alias of aliases) {
      const partial = keys.find((k) => k.toLowerCase().includes(alias.toLowerCase()));
      if (partial !== undefined) return row[partial];
    }
    return '';
  }

  // -----------------------------
  // Module 1: Settlement Reconciliation & Anomaly Detection
  // -----------------------------
  const SETTLEMENT_ALIASES = {
    orderId: ['주문번호', '상품주문번호', '묶음배송번호', 'order_id', 'orderid', 'order no', '주문ID'],
    market: ['마켓', '채널', '판매채널', '쇼핑몰', 'market', 'channel'],
    productName: ['상품명', '품목명', 'product', 'item', 'product_name'],
    grossSales: ['결제금액', '상품금액', '매출금액', '판매금액', '정산기준금액', 'gross', 'sales', 'gross_sales'],
    platformFee: ['수수료', '판매수수료', '마켓수수료', '결제수수료', '총수수료', 'fee', 'platform_fee'],
    shippingFee: ['배송비', '정산배송비', '배송비차감', '택배비', 'shipping', 'shipping_fee'],
    adCouponCost: ['쿠폰', '할인', '셀러부담할인', '광고차감', '프로모션', 'coupon', 'discount', 'ad_cost'],
    netPayout: ['정산금액', '정산예정금액', '실정산액', '지급액', '입금액', 'payout', 'net_payout'],
    cogs: ['매입원가', '원가', '공급가', 'cogs', 'unit_cost'],
    settleDate: ['정산일', '정산예정일', '지급일', '결제일', 'date', 'settle_date'],
  };

  function reconcileSettlements(csvText, options) {
    const opts = Object.assign(
      {
        highFeeRateThresholdPct: 18,
        mismatchToleranceKRW: 100,
        orderListCsv: '',
      },
      options || {}
    );

    const parsed = parseDelimited(csvText);
    const items = [];
    const seenOrderIds = new Map();
    const byMarket = {};

    let totalGross = 0;
    let totalPlatformFee = 0;
    let totalShippingFee = 0;
    let totalAdCoupon = 0;
    let totalNetPayout = 0;
    let totalCogs = 0;
    let totalNetProfit = 0;
    let anomalyCount = 0;

    for (let i = 0; i < parsed.rows.length; i++) {
      const r = parsed.rows[i];
      const orderId = String(pickCol(r, SETTLEMENT_ALIASES.orderId) || `ROW-${i + 1}`).trim();
      const market = String(pickCol(r, SETTLEMENT_ALIASES.market) || '기타마켓').trim();
      const productName = String(pickCol(r, SETTLEMENT_ALIASES.productName) || '(상품명 미기재)').trim();
      const settleDate = String(pickCol(r, SETTLEMENT_ALIASES.settleDate) || '').trim();

      const grossSales = parseKRW(pickCol(r, SETTLEMENT_ALIASES.grossSales));
      const platformFee = Math.abs(parseKRW(pickCol(r, SETTLEMENT_ALIASES.platformFee)));
      const shippingRaw = parseKRW(pickCol(r, SETTLEMENT_ALIASES.shippingFee));
      // shippingFee in settlement CSV can be negative (deducted) or positive (added); preserve signed value for expected payout
      const adCouponCost = Math.abs(parseKRW(pickCol(r, SETTLEMENT_ALIASES.adCouponCost)));
      const netPayout = parseKRW(pickCol(r, SETTLEMENT_ALIASES.netPayout));
      const cogs = Math.abs(parseKRW(pickCol(r, SETTLEMENT_ALIASES.cogs)));

      const expectedPayout = grossSales - platformFee - adCouponCost + shippingRaw;
      const diffKRW = netPayout - expectedPayout;
      const effectiveFeeRatePct = grossSales > 0 ? ((grossSales - netPayout) / grossSales) * 100 : 0;
      const netProfit = netPayout - cogs;
      const netMarginPct = grossSales > 0 ? (netProfit / grossSales) * 100 : 0;

      const flags = [];
      if (netPayout < 0) flags.push('NEGATIVE_PAYOUT');
      if (grossSales > 0 && netPayout === 0) flags.push('MISSING_PAYOUT');
      if (grossSales > 0 && effectiveFeeRatePct > opts.highFeeRateThresholdPct) flags.push('HIGH_FEE_RATE');
      if (Math.abs(diffKRW) > opts.mismatchToleranceKRW && (platformFee > 0 || adCouponCost > 0 || shippingRaw !== 0)) {
        flags.push('CALC_MISMATCH');
      }
      if (seenOrderIds.has(orderId)) {
        flags.push('DUPLICATE_ORDER_NO');
      } else {
        seenOrderIds.set(orderId, true);
      }

      if (flags.length > 0) anomalyCount++;

      totalGross += grossSales;
      totalPlatformFee += platformFee;
      totalShippingFee += shippingRaw;
      totalAdCoupon += adCouponCost;
      totalNetPayout += netPayout;
      totalCogs += cogs;
      totalNetProfit += netProfit;

      if (!byMarket[market]) {
        byMarket[market] = {
          market,
          orders: 0,
          grossSales: 0,
          platformFee: 0,
          netPayout: 0,
          netProfit: 0,
          anomalies: 0,
        };
      }
      byMarket[market].orders += 1;
      byMarket[market].grossSales += grossSales;
      byMarket[market].platformFee += platformFee;
      byMarket[market].netPayout += netPayout;
      byMarket[market].netProfit += netProfit;
      if (flags.length > 0) byMarket[market].anomalies += 1;

      items.push({
        orderId,
        market,
        productName,
        settleDate,
        grossSales,
        platformFee,
        shippingFee: shippingRaw,
        adCouponCost,
        netPayout,
        expectedPayout,
        diffKRW,
        cogs,
        netProfit,
        effectiveFeeRatePct: Number(effectiveFeeRatePct.toFixed(2)),
        netMarginPct: Number(netMarginPct.toFixed(2)),
        flags,
      });
    }

    // Optional cross-match with order list CSV to find unsettled orders
    const unsettledOrders = [];
    if (opts.orderListCsv && String(opts.orderListCsv).trim()) {
      const orderParsed = parseDelimited(opts.orderListCsv);
      for (let i = 0; i < orderParsed.rows.length; i++) {
        const r = orderParsed.rows[i];
        const oid = String(pickCol(r, SETTLEMENT_ALIASES.orderId) || '').trim();
        if (oid && !seenOrderIds.has(oid)) {
          unsettledOrders.push({
            orderId: oid,
            market: String(pickCol(r, SETTLEMENT_ALIASES.market) || '주문서').trim(),
            productName: String(pickCol(r, SETTLEMENT_ALIASES.productName) || '(미기재)').trim(),
            grossSales: parseKRW(pickCol(r, SETTLEMENT_ALIASES.grossSales)),
          });
        }
      }
    }

    const marketSummary = Object.values(byMarket).map((m) => ({
      ...m,
      effectiveFeeRatePct: m.grossSales > 0 ? Number((((m.grossSales - m.netPayout) / m.grossSales) * 100).toFixed(2)) : 0,
    }));

    const overallEffectiveFeeRatePct =
      totalGross > 0 ? Number((((totalGross - totalNetPayout) / totalGross) * 100).toFixed(2)) : 0;
    const overallNetMarginPct = totalGross > 0 ? Number(((totalNetProfit / totalGross) * 100).toFixed(2)) : 0;

    return {
      summary: {
        totalRows: items.length,
        totalGross,
        totalPlatformFee,
        totalShippingFee,
        totalAdCoupon,
        totalNetPayout,
        totalCogs,
        totalNetProfit,
        overallEffectiveFeeRatePct,
        overallNetMarginPct,
        anomalyCount,
        unsettledCount: unsettledOrders.length,
        unsettledGross: unsettledOrders.reduce((s, o) => s + o.grossSales, 0),
      },
      marketSummary,
      items,
      unsettledOrders,
    };
  }

  function exportAnomaliesCsv(reconcileResult) {
    const headers = [
      '구분',
      '주문번호',
      '마켓',
      '상품명',
      '결제금액',
      '수수료',
      '배송비',
      '할인/쿠폰',
      '실정산액',
      '실효수수료율(%)',
      '이상사유',
    ];
    const rows = [];
    const flagMap = {
      NEGATIVE_PAYOUT: '마이너스 정산',
      MISSING_PAYOUT: '정산액 0원(보류/누락 의심)',
      HIGH_FEE_RATE: '고수수료 주의',
      CALC_MISMATCH: '기대정산액 불일치',
      DUPLICATE_ORDER_NO: '중복 주문번호',
    };

    for (const item of reconcileResult.items) {
      if (item.flags.length > 0) {
        rows.push([
          '이상정산',
          item.orderId,
          item.market,
          item.productName,
          item.grossSales,
          item.platformFee,
          item.shippingFee,
          item.adCouponCost,
          item.netPayout,
          item.effectiveFeeRatePct,
          item.flags.map((f) => flagMap[f] || f).join(' / '),
        ]);
      }
    }
    for (const u of reconcileResult.unsettledOrders || []) {
      rows.push([
        '미정산누락',
        u.orderId,
        u.market,
        u.productName,
        u.grossSales,
        0,
        0,
        0,
        0,
        0,
        '주문서에는 존재하나 정산서에 없음',
      ]);
    }
    return toCsvWithBom(headers, rows);
  }

  // -----------------------------
  // Module 2: SKU Safety Stock, ROP & Purchase Order Planner
  // -----------------------------
  const SERVICE_LEVEL_Z = {
    '90': 1.28,
    '95': 1.65,
    '98': 2.05,
    '99': 2.33,
  };

  const INV_ALIASES = {
    sku: ['sku', '상품코드', '품목코드', '옵션코드', 'code'],
    name: ['상품명', '품목명', '옵션명', 'name', 'product'],
    supplier: ['거래처', '공급사', '도매처', '사입처', 'supplier', 'vendor'],
    currentStock: ['현재재고', '가용재고', '재고', '재고수량', 'stock', 'current_stock'],
    incomingStock: ['입고예정', '발주중', '미입고', 'incoming', 'incoming_stock'],
    dailySales: ['일평균판매', '일판매량', '일평균판매량', 'daily_sales', 'daily'],
    leadTimeDays: ['리드타임', '입고소요일', '납기', 'lead_time', 'leadtime'],
    moq: ['moq', '최소발주', '최소발주수량', '발주단위'],
    unitCost: ['매입단가', '원가', '사입가', '공급가', 'unit_cost', 'cost'],
    salePrice: ['판매가', '소비자가', 'sale_price', 'price'],
  };

  function analyzeInventoryReorder(csvText, options) {
    const opts = Object.assign(
      {
        serviceLevel: '95',
        demandCv: 0.35,
        targetCoverDays: 30,
        overstockDays: 90,
      },
      options || {}
    );

    const z = SERVICE_LEVEL_Z[String(opts.serviceLevel)] || 1.65;
    const cv = Math.max(0.05, Math.min(1.5, Number(opts.demandCv) || 0.35));
    const targetDays = Math.max(1, Number(opts.targetCoverDays) || 30);
    const overstockDays = Math.max(30, Number(opts.overstockDays) || 90);

    const parsed = parseDelimited(csvText);
    const items = [];

    for (let i = 0; i < parsed.rows.length; i++) {
      const r = parsed.rows[i];
      const sku = String(pickCol(r, INV_ALIASES.sku) || `SKU-${String(i + 1).padStart(3, '0')}`).trim();
      const name = String(pickCol(r, INV_ALIASES.name) || '(상품명 미기재)').trim();
      const supplier = String(pickCol(r, INV_ALIASES.supplier) || '기본거래처').trim();
      const currentStock = Math.max(0, parseNum(pickCol(r, INV_ALIASES.currentStock), 0));
      const incomingStock = Math.max(0, parseNum(pickCol(r, INV_ALIASES.incomingStock), 0));
      const dailySales = Math.max(0, parseNum(pickCol(r, INV_ALIASES.dailySales), 0));
      const leadTimeDays = Math.max(1, parseNum(pickCol(r, INV_ALIASES.leadTimeDays), 7));
      const moq = Math.max(1, Math.round(parseNum(pickCol(r, INV_ALIASES.moq), 1)));
      const unitCost = Math.max(0, parseKRW(pickCol(r, INV_ALIASES.unitCost)));
      const salePrice = Math.max(0, parseKRW(pickCol(r, INV_ALIASES.salePrice)));

      const effectiveStock = currentStock + incomingStock;
      const daysOfSupply = dailySales > 0 ? Number((currentStock / dailySales).toFixed(1)) : currentStock > 0 ? 999 : 0;
      const effectiveDaysOfSupply = dailySales > 0 ? Number((effectiveStock / dailySales).toFixed(1)) : effectiveStock > 0 ? 999 : 0;

      const safetyStock = dailySales > 0 ? Math.ceil(z * dailySales * cv * Math.sqrt(leadTimeDays)) : 0;
      const reorderPoint = dailySales > 0 ? Math.ceil(dailySales * leadTimeDays + safetyStock) : 0;

      let status = 'HEALTHY';
      if (dailySales === 0 && currentStock > 0) {
        status = 'DEAD_STOCK';
      } else if (dailySales > 0 && daysOfSupply <= leadTimeDays) {
        status = 'CRITICAL';
      } else if (dailySales > 0 && effectiveStock <= reorderPoint) {
        status = 'REORDER';
      } else if (dailySales > 0 && daysOfSupply >= overstockDays) {
        status = 'OVERSTOCK';
      }

      const rawNeed =
        dailySales > 0
          ? Math.max(0, Math.ceil(dailySales * (leadTimeDays + targetDays) + safetyStock - effectiveStock))
          : 0;
      const recommendedOrderQty =
        (status === 'CRITICAL' || status === 'REORDER') && rawNeed > 0
          ? Math.ceil(rawNeed / moq) * moq
          : 0;

      const orderAmount = recommendedOrderQty * unitCost;
      const stockAssetValue = currentStock * unitCost;
      const monthlyRevenueEst = dailySales * 30 * (salePrice > 0 ? salePrice : unitCost * 2);

      items.push({
        sku,
        name,
        supplier,
        currentStock,
        incomingStock,
        effectiveStock,
        dailySales,
        leadTimeDays,
        moq,
        unitCost,
        salePrice,
        daysOfSupply,
        effectiveDaysOfSupply,
        safetyStock,
        reorderPoint,
        recommendedOrderQty,
        orderAmount,
        stockAssetValue,
        monthlyRevenueEst,
        status,
        abcGrade: 'C',
      });
    }

    // Compute ABC grades by estimated monthly revenue
    const totalRev = items.reduce((s, x) => s + x.monthlyRevenueEst, 0);
    if (totalRev > 0) {
      const sorted = [...items].sort((a, b) => b.monthlyRevenueEst - a.monthlyRevenueEst);
      let cum = 0;
      for (const item of sorted) {
        cum += item.monthlyRevenueEst;
        const pct = (cum / totalRev) * 100;
        if (pct <= 70 || item === sorted[0]) item.abcGrade = 'A';
        else if (pct <= 90) item.abcGrade = 'B';
        else item.abcGrade = 'C';
      }
    }

    const summary = {
      totalSkus: items.length,
      criticalCount: items.filter((x) => x.status === 'CRITICAL').length,
      reorderCount: items.filter((x) => x.status === 'REORDER').length,
      overstockCount: items.filter((x) => x.status === 'OVERSTOCK' || x.status === 'DEAD_STOCK').length,
      totalOrderQty: items.reduce((s, x) => s + x.recommendedOrderQty, 0),
      totalOrderBudget: items.reduce((s, x) => s + x.orderAmount, 0),
      totalStockAssetValue: items.reduce((s, x) => s + x.stockAssetValue, 0),
    };

    return { summary, items };
  }

  function exportPurchaseOrderCsv(invResult) {
    const headers = [
      '거래처',
      'SKU',
      '상품명',
      '상태',
      'ABC등급',
      '현재재고',
      '입고예정',
      '안전재고',
      '발주점(ROP)',
      'MOQ',
      '권장발주수량',
      '매입단가(원)',
      '발주예상금액(원)',
    ];
    const statusLabel = {
      CRITICAL: '긴급발주(품절임박)',
      REORDER: '발주권장',
      HEALTHY: '정상',
      OVERSTOCK: '과잉재고',
      DEAD_STOCK: '악성(무판매)',
    };
    const rows = invResult.items
      .filter((x) => x.recommendedOrderQty > 0)
      .sort((a, b) => a.supplier.localeCompare(b.supplier, 'ko'))
      .map((x) => [
        x.supplier,
        x.sku,
        x.name,
        statusLabel[x.status] || x.status,
        x.abcGrade,
        x.currentStock,
        x.incomingStock,
        x.safetyStock,
        x.reorderPoint,
        x.moq,
        x.recommendedOrderQty,
        x.unitCost,
        x.orderAmount,
      ]);
    return toCsvWithBom(headers, rows);
  }

  // -----------------------------
  // Module 3: Coupang Rocket Growth Fulfillment & Long-Term Storage Simulator
  // -----------------------------
  const ROCKET_TIERS = [
    { id: 'XS', label: '극소', maxSumCm: 50, maxKg: 1, fulfillmentFee: 2150, monthlyStoragePerUnit: 80 },
    { id: 'S', label: '소', maxSumCm: 80, maxKg: 2, fulfillmentFee: 2650, monthlyStoragePerUnit: 150 },
    { id: 'M', label: '중', maxSumCm: 100, maxKg: 5, fulfillmentFee: 3400, monthlyStoragePerUnit: 320 },
    { id: 'L', label: '대', maxSumCm: 140, maxKg: 15, fulfillmentFee: 4900, monthlyStoragePerUnit: 680 },
    { id: 'XL', label: '특대', maxSumCm: 999, maxKg: 999, fulfillmentFee: 7800, monthlyStoragePerUnit: 1450 },
  ];

  function classifyRocketTier(lengthCm, widthCm, heightCm, weightKg) {
    const sumCm = Number(lengthCm) + Number(widthCm) + Number(heightCm);
    const kg = Number(weightKg);
    for (const tier of ROCKET_TIERS) {
      if (sumCm <= tier.maxSumCm && kg <= tier.maxKg) return { ...tier, sumCm };
    }
    const xl = ROCKET_TIERS[ROCKET_TIERS.length - 1];
    return { ...xl, sumCm };
  }

  function simulateRocketGrowthFees(input) {
    const lengthCm = Math.max(1, Number(input.lengthCm) || 20);
    const widthCm = Math.max(1, Number(input.widthCm) || 15);
    const heightCm = Math.max(1, Number(input.heightCm) || 10);
    const weightKg = Math.max(0.05, Number(input.weightKg) || 0.5);
    const salePrice = Math.max(0, Number(input.salePrice) || 24900);
    const unitCost = Math.max(0, Number(input.unitCost) || 8500);
    const categoryFeePct = Math.max(0, Number(input.categoryFeePct) ?? 10.8);
    const adCostPerUnit = Math.max(0, Number(input.adCostPerUnit) || 1500);
    const stockUnits = Math.max(1, Number(input.stockUnits) || 200);
    const holdingDays = Math.max(1, Number(input.holdingDays) || 45);

    const tier = classifyRocketTier(lengthCm, widthCm, heightCm, weightKg);
    const volumeCbm = Number(((lengthCm * widthCm * heightCm) / 1000000).toFixed(5));
    const categoryFeeWithVat = Math.round(salePrice * (categoryFeePct / 100) * 1.1);
    const fulfillmentFeeWithVat = Math.round(tier.fulfillmentFee * 1.1);

    // Storage fee schedule: first 30 days standard, 31-60d 1.5x, 61-90d 2.5x, 91-180d 4x, 181d+ 6x
    const dailyBase = tier.monthlyStoragePerUnit / 30;
    let unitStorageTotal = 0;
    let longTermSurcharge = 0;
    for (let d = 1; d <= holdingDays; d++) {
      if (d <= 30) {
        unitStorageTotal += dailyBase;
      } else if (d <= 60) {
        unitStorageTotal += dailyBase * 1.5;
        longTermSurcharge += dailyBase * 0.5;
      } else if (d <= 90) {
        unitStorageTotal += dailyBase * 2.5;
        longTermSurcharge += dailyBase * 1.5;
      } else if (d <= 180) {
        unitStorageTotal += dailyBase * 4.0;
        longTermSurcharge += dailyBase * 3.0;
      } else {
        unitStorageTotal += dailyBase * 6.0;
        longTermSurcharge += dailyBase * 5.0;
      }
    }
    unitStorageTotal = Math.round(unitStorageTotal * 1.1);
    longTermSurcharge = Math.round(longTermSurcharge * 1.1);

    const baseMarginBeforeStorage = salePrice - unitCost - categoryFeeWithVat - fulfillmentFeeWithVat - adCostPerUnit;
    const unitNetProfit = baseMarginBeforeStorage - unitStorageTotal;
    const marginPct = salePrice > 0 ? Number(((unitNetProfit / salePrice) * 100).toFixed(2)) : 0;

    // Break-even holding days (when storage consumes all remaining profit)
    let breakEvenHoldingDays = 0;
    if (baseMarginBeforeStorage > 0) {
      let acc = 0;
      for (let d = 1; d <= 730; d++) {
        const mult = d <= 30 ? 1 : d <= 60 ? 1.5 : d <= 90 ? 2.5 : d <= 180 ? 4.0 : 6.0;
        acc += dailyBase * mult * 1.1;
        if (acc >= baseMarginBeforeStorage) {
          breakEvenHoldingDays = d;
          break;
        }
        breakEvenHoldingDays = d;
      }
    }

    let riskLevel = 'SAFE';
    if (unitNetProfit <= 0) riskLevel = 'LOSS';
    else if (holdingDays > 90) riskLevel = 'LONG_TERM_BOMB';
    else if (holdingDays > 60) riskLevel = 'WARNING';

    return {
      tier,
      volumeCbm,
      categoryFeeWithVat,
      fulfillmentFeeWithVat,
      unitStorageTotal,
      longTermSurcharge,
      totalStockStorageCost: unitStorageTotal * stockUnits,
      unitNetProfit,
      marginPct,
      breakEvenHoldingDays,
      riskLevel,
    };
  }

  // -----------------------------
  // Module 4: Monthly Seller P&L & Cashflow / Working Capital Simulator
  // -----------------------------
  function simulateMonthlyPnlCashflow(input) {
    const monthlyRevenue = Math.max(0, Number(input.monthlyRevenue) || 30000000);
    const cogsPct = Math.max(0, Math.min(100, Number(input.cogsPct) ?? 42));
    const marketFeePct = Math.max(0, Math.min(50, Number(input.marketFeePct) ?? 11.5));
    const adSpend = Math.max(0, Number(input.adSpend) || 3500000);
    const shippingPackCost = Math.max(0, Number(input.shippingPackCost) || 1800000);
    const returnLossPct = Math.max(0, Math.min(30, Number(input.returnLossPct) ?? 2.5));
    const fixedOverhead = Math.max(0, Number(input.fixedOverhead) || 2500000);
    const isSimplifiedTax = Boolean(input.isSimplifiedTax);
    const inventoryDays = Math.max(0, Number(input.inventoryDays) ?? 35);
    const settlementDelayDays = Math.max(0, Number(input.settlementDelayDays) ?? 18);
    const supplierCreditDays = Math.max(0, Number(input.supplierCreditDays) ?? 0);
    const factoringFeePct = Math.max(0, Number(input.factoringFeePct) ?? 0.8);

    const cogs = Math.round(monthlyRevenue * (cogsPct / 100));
    const marketFee = Math.round(monthlyRevenue * (marketFeePct / 100));
    const returnLoss = Math.round(monthlyRevenue * (returnLossPct / 100));
    const grossProfit = monthlyRevenue - cogs;
    const variableCosts = cogs + marketFee + adSpend + shippingPackCost + returnLoss;
    const contributionMargin = monthlyRevenue - variableCosts;
    const contributionMarginRatio = monthlyRevenue > 0 ? contributionMargin / monthlyRevenue : 0;
    const operatingProfit = contributionMargin - fixedOverhead;
    const operatingMarginPct = monthlyRevenue > 0 ? Number(((operatingProfit / monthlyRevenue) * 100).toFixed(2)) : 0;

    // Estimated monthly VAT reserve:
    // General taxpayer: approx (Output VAT 1/11 of revenue) - (Input VAT 1/11 of COGS + marketFee + adSpend + shippingPackCost)
    // Simplified taxpayer (retail 15% value-added rate): revenue * 1.5%
    let vatReserve = 0;
    if (isSimplifiedTax) {
      vatReserve = Math.round(monthlyRevenue * 0.015);
    } else {
      const outputVat = monthlyRevenue / 11;
      const deductibleCosts = cogs + marketFee + adSpend + shippingPackCost;
      const inputVat = deductibleCosts / 11;
      vatReserve = Math.max(0, Math.round(outputVat - inputVat));
    }

    const netCashProfitAfterVat = operatingProfit - vatReserve;
    const breakEvenMonthlyRevenue =
      contributionMarginRatio > 0 ? Math.ceil(fixedOverhead / contributionMarginRatio) : 0;

    // Cash Conversion Cycle & Working Capital
    const cashConversionCycleDays = Math.round(inventoryDays + settlementDelayDays - supplierCreditDays);
    const dailyCogsAndVar = (cogs + shippingPackCost + adSpend) / 30;
    const requiredWorkingCapital = Math.max(0, Math.round(dailyCogsAndVar * Math.max(0, cashConversionCycleDays)));

    // Factoring (선정산) cost comparison
    const monthlyFactoringCost = Math.round(monthlyRevenue * (factoringFeePct / 100));
    const annualizedFactoringAprPct =
      settlementDelayDays > 0 ? Number((((factoringFeePct / settlementDelayDays) * 365)).toFixed(1)) : 0;

    return {
      monthlyRevenue,
      cogs,
      marketFee,
      adSpend,
      shippingPackCost,
      returnLoss,
      grossProfit,
      contributionMargin,
      contributionMarginPct: Number((contributionMarginRatio * 100).toFixed(2)),
      fixedOverhead,
      operatingProfit,
      operatingMarginPct,
      vatReserve,
      netCashProfitAfterVat,
      breakEvenMonthlyRevenue,
      cashConversionCycleDays,
      requiredWorkingCapital,
      monthlyFactoringCost,
      annualizedFactoringAprPct,
    };
  }

  return {
    parseDelimited,
    parseKRW,
    parseNum,
    toCsvWithBom,
    reconcileSettlements,
    exportAnomaliesCsv,
    analyzeInventoryReorder,
    exportPurchaseOrderCsv,
    classifyRocketTier,
    simulateRocketGrowthFees,
    simulateMonthlyPnlCashflow,
  };
});
