/**
 * K-Store Cost, Delivery Fee & BEP Engine (v1.0)
 * 100% browser-local (UMD: works in Node.js tests & browser globals)
 * Covers 2025-2026 Korean delivery app tiered fees (Baemin1Plus, CoupangEats, Yogiyo),
 * Recipe BOM Food Cost, 2026 Minimum Wage (10,320 KRW) + Weekly Holiday Pay,
 * Store Monthly BEP / P&L, and CSV Batch Menu Margin Audit.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.StoreBepEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MIN_WAGE_2026 = 10320;
  const WEEKS_PER_MONTH = 4.345;
  const EMPLOYER_INSURANCE_RATE = 0.105; // 약 10.5% (국민연금 4.5% + 건보/장기요양 ~4.0% + 고용/산재 ~2.0%)

  const DELIVERY_PRESETS = {
    baemin_top35: {
      id: 'baemin_top35',
      name: '배민1플러스 (상위 35%)',
      shortName: '배민 상위35%',
      channelType: 'delivery',
      brokerageRatePct: 7.8,
      paymentRatePct: 3.0,
      storeDeliveryFee: 3400,
      vatOnFeePct: 10,
      note: '상생요금제 상위 35% 구간 (중개 7.8% + 배달비 3,400원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    baemin_mid45: {
      id: 'baemin_mid45',
      name: '배민1플러스 (중위 35~80%)',
      shortName: '배민 중위45%',
      channelType: 'delivery',
      brokerageRatePct: 6.8,
      paymentRatePct: 3.0,
      storeDeliveryFee: 3100,
      vatOnFeePct: 10,
      note: '상생요금제 중위 35~80% 구간 (중개 6.8% + 배달비 3,100원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    baemin_low20: {
      id: 'baemin_low20',
      name: '배민1플러스 (하위 20%)',
      shortName: '배민 하위20%',
      channelType: 'delivery',
      brokerageRatePct: 2.0,
      paymentRatePct: 3.0,
      storeDeliveryFee: 2900,
      vatOnFeePct: 10,
      note: '상생요금제 하위 20% 구간 (중개 2.0% + 배달비 2,900원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    coupang_top35: {
      id: 'coupang_top35',
      name: '쿠팡이츠 (상위 35%)',
      shortName: '쿠팡 상위35%',
      channelType: 'delivery',
      brokerageRatePct: 7.8,
      paymentRatePct: 3.0,
      storeDeliveryFee: 3400,
      vatOnFeePct: 10,
      note: '상생요금제 상위 35% 구간 (중개 7.8% + 배달비 3,400원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    coupang_mid45: {
      id: 'coupang_mid45',
      name: '쿠팡이츠 (중위 35~80%)',
      shortName: '쿠팡 중위45%',
      channelType: 'delivery',
      brokerageRatePct: 6.8,
      paymentRatePct: 3.0,
      storeDeliveryFee: 3100,
      vatOnFeePct: 10,
      note: '상생요금제 중위 35~80% 구간 (중개 6.8% + 배달비 3,100원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    coupang_low20: {
      id: 'coupang_low20',
      name: '쿠팡이츠 (하위 20%)',
      shortName: '쿠팡 하위20%',
      channelType: 'delivery',
      brokerageRatePct: 2.0,
      paymentRatePct: 3.0,
      storeDeliveryFee: 2900,
      vatOnFeePct: 10,
      note: '상생요금제 하위 20% 구간 (중개 2.0% + 배달비 2,900원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    yogiyo_light: {
      id: 'yogiyo_light',
      name: '요기요 라이트',
      shortName: '요기요 라이트',
      channelType: 'delivery',
      brokerageRatePct: 9.7,
      paymentRatePct: 3.0,
      storeDeliveryFee: 2900,
      vatOnFeePct: 10,
      note: '요기요 라이트 기본형 (중개 9.7% + 배달비 2,900원 + 결제 3.0%, 수수료 VAT 별도)'
    },
    app_pickup: {
      id: 'app_pickup',
      name: '배달앱 포장 주문',
      shortName: '앱 포장',
      channelType: 'pickup',
      brokerageRatePct: 6.8,
      paymentRatePct: 3.0,
      storeDeliveryFee: 0,
      vatOnFeePct: 10,
      note: '앱 포장 중개 6.8% + 결제 3.0% (배달비 0원, 포장용기비 반영)'
    },
    direct_pickup: {
      id: 'direct_pickup',
      name: '매장·전화 직접 포장',
      shortName: '직접 포장',
      channelType: 'pickup',
      brokerageRatePct: 0,
      paymentRatePct: 1.1,
      storeDeliveryFee: 0,
      vatOnFeePct: 0,
      note: '중개수수료 0%, 영세·중소 카드수수료 평균 1.1% 적용'
    },
    hall: {
      id: 'hall',
      name: '홀 매장 식사',
      shortName: '홀 식사',
      channelType: 'hall',
      brokerageRatePct: 0,
      paymentRatePct: 1.1,
      storeDeliveryFee: 0,
      vatOnFeePct: 0,
      note: '중개수수료 0%, 배달비 0원, 포장용기비 0원, 카드수수료 1.1%'
    }
  };

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback !== undefined ? fallback : 0);
  }

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function classifyMarginStatus(marginRatePct, contributionMargin) {
    if (contributionMargin <= 0 || marginRatePct <= 0) return 'loss';
    if (marginRatePct <= 10) return 'danger';
    if (marginRatePct <= 20) return 'caution';
    return 'healthy';
  }

  /**
   * Single-order unit economics & net margin calculation
   */
  function calculateChannelMargin(input) {
    const menuPrice = Math.max(0, toNum(input.menuPrice, 0));
    const foodCost = Math.max(0, toNum(input.foodCost, 0));
    const channelType = input.channelType || 'delivery';
    const packagingCost = channelType === 'hall' ? 0 : Math.max(0, toNum(input.packagingCost, 0));
    const storeCouponDiscount = clamp(toNum(input.storeCouponDiscount, 0), 0, menuPrice);
    const brokerageRatePct = Math.max(0, toNum(input.brokerageRatePct, 0));
    const paymentRatePct = Math.max(0, toNum(input.paymentRatePct, 0));
    const storeDeliveryFee = channelType === 'delivery' ? Math.max(0, toNum(input.storeDeliveryFee, 0)) : 0;
    const vatOnFeePct = Math.max(0, toNum(input.vatOnFeePct, 10));
    const includeSalesVat = Boolean(input.includeSalesVat);
    const taxableInputRatio = clamp(toNum(input.taxableInputRatio, 70), 0, 100);

    const effectiveSales = Math.max(0, menuPrice - storeCouponDiscount);
    const brokerageFee = Math.round(menuPrice * (brokerageRatePct / 100));
    const paymentFee = Math.round(effectiveSales * (paymentRatePct / 100));
    const feeSubtotal = brokerageFee + paymentFee + storeDeliveryFee;
    const feeVat = Math.round(feeSubtotal * (vatOnFeePct / 100));
    const totalPlatformDeduction = feeSubtotal + feeVat;
    const netSettlement = effectiveSales - totalPlatformDeduction;

    let salesVatNet = 0;
    if (includeSalesVat && effectiveSales > 0) {
      const outputVat = Math.round(effectiveSales / 11);
      const inputVatFromGoods = Math.round(((foodCost + packagingCost) * (taxableInputRatio / 100)) / 11);
      salesVatNet = Math.max(0, outputVat - feeVat - inputVatFromGoods);
    }

    const totalCostAndFees = totalPlatformDeduction + foodCost + packagingCost + salesVatNet;
    const contributionMargin = effectiveSales - totalCostAndFees;
    const marginRatePct = effectiveSales > 0 ? round1((contributionMargin / effectiveSales) * 100) : 0;
    const platformTakeRatePct = effectiveSales > 0 ? round1((totalPlatformDeduction / effectiveSales) * 100) : 0;
    const foodCostRatePct = effectiveSales > 0 ? round1((foodCost / effectiveSales) * 100) : 0;
    const status = classifyMarginStatus(marginRatePct, contributionMargin);

    return {
      channelId: input.channelId || 'custom',
      channelName: input.channelName || '직접 입력',
      channelType,
      menuPrice,
      storeCouponDiscount,
      effectiveSales,
      foodCost,
      packagingCost,
      brokerageFee,
      paymentFee,
      storeDeliveryFee,
      feeSubtotal,
      feeVat,
      totalPlatformDeduction,
      netSettlement,
      salesVatNet,
      contributionMargin,
      marginRatePct,
      platformTakeRatePct,
      foodCostRatePct,
      status
    };
  }

  /**
   * Compare a menu across multiple preset channels simultaneously
   */
  function compareAllChannels(baseInput, presetIds) {
    const ids = Array.isArray(presetIds) && presetIds.length
      ? presetIds
      : ['baemin_top35', 'baemin_mid45', 'baemin_low20', 'coupang_top35', 'yogiyo_light', 'app_pickup', 'direct_pickup', 'hall'];

    return ids.map(function (id) {
      const p = DELIVERY_PRESETS[id];
      if (!p) return null;
      return calculateChannelMargin({
        channelId: p.id,
        channelName: p.name,
        channelType: p.channelType,
        menuPrice: baseInput.menuPrice,
        foodCost: baseInput.foodCost,
        packagingCost: baseInput.packagingCost,
        storeCouponDiscount: baseInput.storeCouponDiscount,
        brokerageRatePct: p.brokerageRatePct,
        paymentRatePct: p.paymentRatePct,
        storeDeliveryFee: p.storeDeliveryFee,
        vatOnFeePct: p.vatOnFeePct,
        includeSalesVat: baseInput.includeSalesVat,
        taxableInputRatio: baseInput.taxableInputRatio
      });
    }).filter(Boolean);
  }

  /**
   * Recommend minimum menu price (rounded up to 100 KRW) to hit target net margin %
   */
  function recommendPriceForTargetMargin(input, targetMarginPct) {
    const target = clamp(toNum(targetMarginPct, 25), 1, 75);
    let low = Math.max(1000, Math.round(toNum(input.foodCost, 0) + toNum(input.packagingCost, 0) + toNum(input.storeCouponDiscount, 0)));
    let high = Math.max(low * 6, 300000);

    // Ensure upper bound achieves target
    let guard = 0;
    while (guard < 12) {
      const check = calculateChannelMargin(Object.assign({}, input, { menuPrice: high }));
      if (check.marginRatePct >= target) break;
      high *= 2;
      guard++;
    }
    const finalCheck = calculateChannelMargin(Object.assign({}, input, { menuPrice: high }));
    if (finalCheck.marginRatePct < target) {
      return { achievable: false, recommendedPrice: null, achievedMarginPct: finalCheck.marginRatePct };
    }

    let loStep = Math.ceil(low / 100);
    let hiStep = Math.ceil(high / 100);
    while (loStep < hiStep) {
      const midStep = Math.floor((loStep + hiStep) / 2);
      const res = calculateChannelMargin(Object.assign({}, input, { menuPrice: midStep * 100 }));
      if (res.marginRatePct >= target) {
        hiStep = midStep;
      } else {
        loStep = midStep + 1;
      }
    }
    const recommendedPrice = hiStep * 100;
    const verified = calculateChannelMargin(Object.assign({}, input, { menuPrice: recommendedPrice }));
    return {
      achievable: true,
      recommendedPrice,
      achievedMarginPct: verified.marginRatePct,
      contributionMargin: verified.contributionMargin
    };
  }

  /**
   * Recipe BOM / Food Cost % calculator with loss-rate adjustment & inflation stress test
   */
  function calculateRecipeCost(params) {
    const ingredients = Array.isArray(params.ingredients) ? params.ingredients : [];
    const servings = Math.max(1, toNum(params.servings, 1));
    const packagingCost = Math.max(0, toNum(params.packagingCost, 0));
    const sellingPrice = Math.max(0, toNum(params.sellingPrice, 0));
    const targetFoodCostPct = clamp(toNum(params.targetFoodCostPct, 30), 5, 80);

    let batchFoodCost = 0;
    const itemBreakdown = ingredients.map(function (item) {
      const purchasePrice = Math.max(0, toNum(item.purchasePrice, 0));
      const purchaseQty = Math.max(0.0001, toNum(item.purchaseQty, 1));
      const usageQty = Math.max(0, toNum(item.usageQty, 0));
      const lossRatePct = clamp(toNum(item.lossRatePct, 0), 0, 90);
      const effectiveUsage = usageQty / (1 - lossRatePct / 100);
      const cost = (purchasePrice / purchaseQty) * effectiveUsage;
      batchFoodCost += cost;
      return {
        name: String(item.name || '재료'),
        unit: String(item.unit || 'g'),
        purchasePrice,
        purchaseQty,
        usageQty,
        lossRatePct,
        effectiveUsage: round1(effectiveUsage),
        cost: Math.round(cost)
      };
    });

    const foodCostPerServing = Math.round(batchFoodCost / servings);
    const totalPrimeCost = foodCostPerServing + packagingCost;
    const foodCostRatePct = sellingPrice > 0 ? round1((foodCostPerServing / sellingPrice) * 100) : 0;
    const primeCostRatePct = sellingPrice > 0 ? round1((totalPrimeCost / sellingPrice) * 100) : 0;
    const recommendedPriceByFoodCost = Math.ceil((foodCostPerServing / (targetFoodCostPct / 100)) / 100) * 100;

    const costWith10PctInflation = Math.round(foodCostPerServing * 1.1);
    const costWith20PctInflation = Math.round(foodCostPerServing * 1.2);

    return {
      servings,
      batchFoodCost: Math.round(batchFoodCost),
      foodCostPerServing,
      packagingCost,
      totalPrimeCost,
      sellingPrice,
      foodCostRatePct,
      primeCostRatePct,
      recommendedPriceByFoodCost,
      inflationShock: {
        plus10FoodCost: costWith10PctInflation,
        plus10FoodCostRatePct: sellingPrice > 0 ? round1((costWith10PctInflation / sellingPrice) * 100) : 0,
        plus20FoodCost: costWith20PctInflation,
        plus20FoodCostRatePct: sellingPrice > 0 ? round1((costWith20PctInflation / sellingPrice) * 100) : 0
      },
      items: itemBreakdown.map(function (it) {
        return Object.assign({}, it, {
          sharePct: batchFoodCost > 0 ? round1((it.cost / batchFoodCost) * 100) : 0
        });
      })
    };
  }

  /**
   * 2026 Korean Labor Cost calculator (including 주휴수당 for >= 15h/week + optional 4대보험)
   */
  function calculateLaborCost(workers) {
    const list = Array.isArray(workers) ? workers : [];
    let totalMonthlyLabor = 0;
    let totalHolidayPayMonthly = 0;
    let totalEmployerInsurance = 0;

    const details = list.map(function (w) {
      const hourlyWage = Math.max(0, toNum(w.hourlyWage, MIN_WAGE_2026));
      const hoursPerWeek = clamp(toNum(w.hoursPerWeek, 0), 0, 52);
      const count = Math.max(0, toNum(w.count, 1));
      const includeInsurance = Boolean(w.includeInsurance);
      const belowMinWage = hourlyWage > 0 && hourlyWage < MIN_WAGE_2026;

      const weeklyHolidayHours = hoursPerWeek >= 15 ? Math.min(8, (hoursPerWeek / 40) * 8) : 0;
      const monthlyBasePay = Math.round(hourlyWage * hoursPerWeek * WEEKS_PER_MONTH * count);
      const monthlyHolidayPay = Math.round(hourlyWage * weeklyHolidayHours * WEEKS_PER_MONTH * count);
      const grossMonthly = monthlyBasePay + monthlyHolidayPay;
      const employerInsurance = includeInsurance ? Math.round(grossMonthly * EMPLOYER_INSURANCE_RATE) : 0;
      const totalCost = grossMonthly + employerInsurance;

      totalMonthlyLabor += totalCost;
      totalHolidayPayMonthly += monthlyHolidayPay;
      totalEmployerInsurance += employerInsurance;

      return {
        role: String(w.role || '직원/알바'),
        hourlyWage,
        hoursPerWeek,
        count,
        belowMinWage,
        weeklyHolidayHours: round1(weeklyHolidayHours),
        monthlyBasePay,
        monthlyHolidayPay,
        employerInsurance,
        totalCost
      };
    });

    return {
      minWage2026: MIN_WAGE_2026,
      totalMonthlyLabor,
      totalHolidayPayMonthly,
      totalEmployerInsurance,
      details
    };
  }

  /**
   * Store Monthly Fixed Cost, BEP & Target Profit Reverse Calculator
   */
  function calculateStoreBEP(params) {
    const fixed = params.fixedCosts || {};
    const rent = Math.max(0, toNum(fixed.rent, 0));
    const maintenance = Math.max(0, toNum(fixed.maintenance, 0));
    const utilities = Math.max(0, toNum(fixed.utilities, 0));
    const loanInterest = Math.max(0, toNum(fixed.loanInterest, 0));
    const marketing = Math.max(0, toNum(fixed.marketing, 0));
    const otherFixed = Math.max(0, toNum(fixed.otherFixed, 0));
    const laborCost = Math.max(0, toNum(fixed.laborCost, 0));

    const totalFixedCost = rent + maintenance + utilities + loanInterest + marketing + otherFixed + laborCost;
    const operatingDays = clamp(toNum(params.operatingDays, 26), 1, 31);
    const avgOrderValue = Math.max(1000, toNum(params.avgOrderValue, 22000));
    const targetMonthlyProfit = Math.max(0, toNum(params.targetMonthlyProfit, 5000000));
    const expectedDailyOrders = Math.max(0, toNum(params.expectedDailyOrders, 35));

    // Channel mix normalized to 100%
    const rawDel = Math.max(0, toNum(params.deliverySharePct, 60));
    const rawPick = Math.max(0, toNum(params.pickupSharePct, 15));
    const rawHall = Math.max(0, toNum(params.hallSharePct, 25));
    const mixSum = rawDel + rawPick + rawHall || 100;
    const deliveryShare = rawDel / mixSum;
    const pickupShare = rawPick / mixSum;
    const hallShare = rawHall / mixSum;

    const deliveryCmrPct = clamp(toNum(params.deliveryCmrPct, 38), -50, 95);
    const pickupCmrPct = clamp(toNum(params.pickupCmrPct, 58), -50, 95);
    const hallCmrPct = clamp(toNum(params.hallCmrPct, 66), -50, 95);

    const weightedCmrPct = round1(
      deliveryShare * deliveryCmrPct +
      pickupShare * pickupCmrPct +
      hallShare * hallCmrPct
    );
    const cmrDecimal = weightedCmrPct / 100;

    const bepPossible = cmrDecimal > 0;
    const bepMonthlySales = bepPossible ? Math.ceil(totalFixedCost / cmrDecimal) : null;
    const bepDailySales = bepPossible ? Math.ceil(bepMonthlySales / operatingDays) : null;
    const bepDailyOrders = bepPossible ? Math.ceil(bepDailySales / avgOrderValue) : null;

    const targetMonthlySales = bepPossible ? Math.ceil((totalFixedCost + targetMonthlyProfit) / cmrDecimal) : null;
    const targetDailySales = bepPossible ? Math.ceil(targetMonthlySales / operatingDays) : null;
    const targetDailyOrders = bepPossible ? Math.ceil(targetDailySales / avgOrderValue) : null;

    const projectedMonthlyOrders = Math.round(expectedDailyOrders * operatingDays);
    const projectedMonthlySales = projectedMonthlyOrders * avgOrderValue;
    const projectedContribution = Math.round(projectedMonthlySales * cmrDecimal);
    const projectedNetProfit = projectedContribution - totalFixedCost;
    const projectedNetMarginPct = projectedMonthlySales > 0
      ? round1((projectedNetProfit / projectedMonthlySales) * 100)
      : 0;
    const rentToSalesPct = projectedMonthlySales > 0 ? round1((rent / projectedMonthlySales) * 100) : 0;
    const laborToSalesPct = projectedMonthlySales > 0 ? round1((laborCost / projectedMonthlySales) * 100) : 0;

    return {
      totalFixedCost,
      operatingDays,
      avgOrderValue,
      weightedCmrPct,
      channelMix: {
        deliverySharePct: round1(deliveryShare * 100),
        pickupSharePct: round1(pickupShare * 100),
        hallSharePct: round1(hallShare * 100)
      },
      bepPossible,
      bepMonthlySales,
      bepDailySales,
      bepDailyOrders,
      targetMonthlyProfit,
      targetMonthlySales,
      targetDailySales,
      targetDailyOrders,
      projection: {
        expectedDailyOrders,
        projectedMonthlyOrders,
        projectedMonthlySales,
        projectedContribution,
        projectedNetProfit,
        projectedNetMarginPct,
        rentToSalesPct,
        laborToSalesPct
      }
    };
  }

  /**
   * Robust CSV parser (supports quoted commas & Korean/English headers)
   */
  function parseCsvText(csvText) {
    const clean = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!clean) return [];
    const lines = clean.split(/\r?\n/).filter(function (l) { return l.trim().length > 0; });
    if (lines.length < 2) return [];

    function splitRow(line) {
      const out = [];
      let cur = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === ',' && !inQuotes) {
          out.push(cur.trim());
          cur = '';
        } else {
          cur += ch;
        }
      }
      out.push(cur.trim());
      return out;
    }

    const headers = splitRow(lines[0]).map(function (h) { return h.toLowerCase().replace(/\s+/g, ''); });
    function findIdx(patterns) {
      for (let i = 0; i < headers.length; i++) {
        for (let j = 0; j < patterns.length; j++) {
          if (headers[i].indexOf(patterns[j]) !== -1) return i;
        }
      }
      return -1;
    }

    const idxName = findIdx(['메뉴', '상품', '품목', 'menu', 'name', 'item']);
    const idxPrice = findIdx(['판매가', '가격', '단가', 'price']);
    const idxFood = findIdx(['식자재', '원가', '재료', 'food', 'cost']);
    const idxPack = findIdx(['포장', '용기', 'pack']);
    const idxQty = findIdx(['월판매', '수량', '건수', 'qty', 'volume', 'orders']);
    const idxCoupon = findIdx(['쿠폰', '할인', 'coupon', 'discount']);

    function parseNumCell(val) {
      if (val === undefined || val === null) return 0;
      const stripped = String(val).replace(/[^\d.-]/g, '');
      return toNum(stripped, 0);
    }

    const rows = [];
    for (let r = 1; r < lines.length; r++) {
      const cols = splitRow(lines[r]);
      if (!cols.length) continue;
      const name = idxName >= 0 ? cols[idxName] : cols[0];
      if (!name) continue;
      rows.push({
        name,
        menuPrice: idxPrice >= 0 ? parseNumCell(cols[idxPrice]) : parseNumCell(cols[1]),
        foodCost: idxFood >= 0 ? parseNumCell(cols[idxFood]) : parseNumCell(cols[2]),
        packagingCost: idxPack >= 0 ? parseNumCell(cols[idxPack]) : parseNumCell(cols[3]),
        monthlyQty: idxQty >= 0 ? Math.max(0, parseNumCell(cols[idxQty])) : Math.max(0, parseNumCell(cols[4])),
        storeCouponDiscount: idxCoupon >= 0 ? Math.max(0, parseNumCell(cols[idxCoupon])) : 0
      });
    }
    return rows;
  }

  /**
   * Batch audit menu portfolio + simulate price hike or food cost reduction
   */
  function auditMenuBatch(menuRows, options) {
    const opts = options || {};
    const preset = DELIVERY_PRESETS[opts.presetId] || DELIVERY_PRESETS.baemin_top35;
    const includeSalesVat = Boolean(opts.includeSalesVat);
    const taxableInputRatio = toNum(opts.taxableInputRatio, 70);
    const priceDeltaW = toNum(opts.priceDeltaW, 0);
    const priceDeltaPct = toNum(opts.priceDeltaPct, 0);
    const costCutPct = clamp(toNum(opts.costCutPct, 0), -50, 50);

    let totalMonthlySales = 0;
    let totalMonthlyProfit = 0;
    let simulatedMonthlyProfit = 0;
    let lossCount = 0;
    let dangerCount = 0;
    let cautionCount = 0;
    let healthyCount = 0;

    const evaluated = (Array.isArray(menuRows) ? menuRows : []).map(function (row) {
      const base = calculateChannelMargin({
        channelId: preset.id,
        channelName: preset.name,
        channelType: preset.channelType,
        menuPrice: row.menuPrice,
        foodCost: row.foodCost,
        packagingCost: row.packagingCost,
        storeCouponDiscount: row.storeCouponDiscount || 0,
        brokerageRatePct: preset.brokerageRatePct,
        paymentRatePct: preset.paymentRatePct,
        storeDeliveryFee: preset.storeDeliveryFee,
        vatOnFeePct: preset.vatOnFeePct,
        includeSalesVat,
        taxableInputRatio
      });

      const hall = calculateChannelMargin({
        channelId: 'hall',
        channelName: DELIVERY_PRESETS.hall.name,
        channelType: 'hall',
        menuPrice: row.menuPrice,
        foodCost: row.foodCost,
        packagingCost: 0,
        storeCouponDiscount: 0,
        brokerageRatePct: 0,
        paymentRatePct: DELIVERY_PRESETS.hall.paymentRatePct,
        storeDeliveryFee: 0,
        vatOnFeePct: 0,
        includeSalesVat,
        taxableInputRatio
      });

      const simPrice = Math.max(0, Math.round((row.menuPrice * (1 + priceDeltaPct / 100) + priceDeltaW) / 100) * 100);
      const simFoodCost = Math.max(0, Math.round(row.foodCost * (1 - costCutPct / 100)));
      const sim = calculateChannelMargin({
        channelId: preset.id,
        channelName: preset.name,
        channelType: preset.channelType,
        menuPrice: simPrice,
        foodCost: simFoodCost,
        packagingCost: row.packagingCost,
        storeCouponDiscount: row.storeCouponDiscount || 0,
        brokerageRatePct: preset.brokerageRatePct,
        paymentRatePct: preset.paymentRatePct,
        storeDeliveryFee: preset.storeDeliveryFee,
        vatOnFeePct: preset.vatOnFeePct,
        includeSalesVat,
        taxableInputRatio
      });

      const qty = Math.max(0, toNum(row.monthlyQty, 0));
      const monthlySales = base.effectiveSales * qty;
      const monthlyProfit = base.contributionMargin * qty;
      const simMonthlyProfit = sim.contributionMargin * qty;

      totalMonthlySales += monthlySales;
      totalMonthlyProfit += monthlyProfit;
      simulatedMonthlyProfit += simMonthlyProfit;

      if (base.status === 'loss') lossCount++;
      else if (base.status === 'danger') dangerCount++;
      else if (base.status === 'caution') cautionCount++;
      else healthyCount++;

      return {
        name: row.name,
        monthlyQty: qty,
        menuPrice: row.menuPrice,
        foodCost: row.foodCost,
        packagingCost: row.packagingCost,
        deliveryMargin: base.contributionMargin,
        deliveryMarginRatePct: base.marginRatePct,
        deliveryTakeRatePct: base.platformTakeRatePct,
        hallMargin: hall.contributionMargin,
        hallMarginRatePct: hall.marginRatePct,
        status: base.status,
        monthlySales,
        monthlyProfit,
        simPrice,
        simMargin: sim.contributionMargin,
        simMarginRatePct: sim.marginRatePct,
        simMonthlyProfit,
        monthlyProfitDelta: simMonthlyProfit - monthlyProfit
      };
    });

    const monthlyUplift = simulatedMonthlyProfit - totalMonthlyProfit;
    return {
      presetId: preset.id,
      presetName: preset.name,
      menuCount: evaluated.length,
      summary: {
        totalMonthlySales,
        totalMonthlyProfit,
        avgMarginRatePct: totalMonthlySales > 0 ? round1((totalMonthlyProfit / totalMonthlySales) * 100) : 0,
        simulatedMonthlyProfit,
        monthlyUplift,
        annualUplift: monthlyUplift * 12,
        lossCount,
        dangerCount,
        cautionCount,
        healthyCount
      },
      rows: evaluated
    };
  }

  function exportAuditCsv(auditResult) {
    const header = [
      '메뉴명', '월판매수량', '현재판매가', '식자재원가', '포장비',
      '배달건당순익', '배달마진율(%)', '배달수수료율(%)', '홀건당순익', '홀마진율(%)',
      '진단상태', '월배달순익', '시뮬판매가', '시뮬건당순익', '시뮬마진율(%)', '월순익증감'
    ];
    const statusMap = { loss: '적자', danger: '위험', caution: '주의', healthy: '양호' };
    const lines = [header.join(',')];
    (auditResult.rows || []).forEach(function (r) {
      const safeName = '"' + String(r.name || '').replace(/"/g, '""') + '"';
      lines.push([
        safeName, r.monthlyQty, r.menuPrice, r.foodCost, r.packagingCost,
        r.deliveryMargin, r.deliveryMarginRatePct, r.deliveryTakeRatePct,
        r.hallMargin, r.hallMarginRatePct, statusMap[r.status] || r.status,
        r.monthlyProfit, r.simPrice, r.simMargin, r.simMarginRatePct, r.monthlyProfitDelta
      ].join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  const SAMPLE_MENUS = [
    { name: '시그니처 후라이드 치킨', menuPrice: 21000, foodCost: 7800, packagingCost: 1100, monthlyQty: 320, storeCouponDiscount: 1000 },
    { name: '순살 양념 치킨', menuPrice: 23000, foodCost: 8900, packagingCost: 1100, monthlyQty: 260, storeCouponDiscount: 1000 },
    { name: '1인 혼밥 국밥 세트', menuPrice: 12000, foodCost: 4800, packagingCost: 900, monthlyQty: 240, storeCouponDiscount: 1000 },
    { name: '수제 등심 돈까스', menuPrice: 14500, foodCost: 5200, packagingCost: 850, monthlyQty: 190, storeCouponDiscount: 0 },
    { name: '로제 떡볶이 (1~2인)', menuPrice: 15500, foodCost: 4600, packagingCost: 900, monthlyQty: 210, storeCouponDiscount: 500 },
    { name: '아이스 아메리카노 1L 보틀', menuPrice: 6500, foodCost: 1400, packagingCost: 650, monthlyQty: 180, storeCouponDiscount: 0 },
    { name: '치즈볼 5개 (사이드)', menuPrice: 5500, foodCost: 1950, packagingCost: 350, monthlyQty: 290, storeCouponDiscount: 0 },
    { name: '프리미엄 한우 버거 세트', menuPrice: 16900, foodCost: 7900, packagingCost: 950, monthlyQty: 140, storeCouponDiscount: 1500 }
  ];

  const SAMPLE_RECIPE_INGREDIENTS = [
    { name: '국내산 냉장 닭(10호)', purchasePrice: 6200, purchaseQty: 1000, unit: 'g', usageQty: 950, lossRatePct: 8 },
    { name: '배터믹스·튀김가루', purchasePrice: 18500, purchaseQty: 5000, unit: 'g', usageQty: 180, lossRatePct: 5 },
    { name: '식용유(교체분 환산)', purchasePrice: 46000, purchaseQty: 18000, unit: 'ml', usageQty: 220, lossRatePct: 10 },
    { name: '치킨무·양념소스 2종', purchasePrice: 24000, purchaseQty: 40, unit: 'ea', usageQty: 1, lossRatePct: 0 }
  ];

  return {
    MIN_WAGE_2026,
    WEEKS_PER_MONTH,
    EMPLOYER_INSURANCE_RATE,
    DELIVERY_PRESETS,
    SAMPLE_MENUS,
    SAMPLE_RECIPE_INGREDIENTS,
    calculateChannelMargin,
    compareAllChannels,
    recommendPriceForTargetMargin,
    calculateRecipeCost,
    calculateLaborCost,
    calculateStoreBEP,
    parseCsvText,
    auditMenuBatch,
    exportAuditCsv
  };
});
