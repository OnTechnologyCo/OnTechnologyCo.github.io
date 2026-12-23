/**
 * K-Delivery & Cafe Margin Pro v1.0 — Core Calculation Engine
 * 2026 Korean F&B Delivery App Settlement (상생요금제), Recipe BOM & Yield Costing,
 * Deemed Input VAT Credit (의제매입세액공제), and Monthly Store BEP & Ad ROAS Engine.
 * Zero-backend, browser & Node.js ESM/UMD compatible.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KDeliveryMarginEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VAT_RATE = 0.10;

  // 2026 상생요금제 (배민1플러스 / 쿠팡이츠 스마트요금제) 매출 구간별 중개수수료율 & 업주부담 배달비(VAT 별도)
  const WINWIN_TIERS = {
    tier1: { label: '상위 35% 이내 (1구간)', commissionRate: 0.078, deliveryFee: 3400 },
    tier2: { label: '상위 35%~50% (2구간)', commissionRate: 0.068, deliveryFee: 3100 },
    tier3: { label: '상위 50%~80% (3구간)', commissionRate: 0.068, deliveryFee: 2900 },
    tier4: { label: '하위 20% (4구간)', commissionRate: 0.020, deliveryFee: 2900 },
  };

  // 영세·중소 신용카드 우대수수료율 (2025~2026 인하 반영)
  const CARD_FEE_TIERS = {
    micro: { label: '연매출 3억 이하 (영세 0.40%)', rate: 0.004 },
    small1: { label: '연매출 3억~5억 (중소1 1.00%)', rate: 0.010 },
    small2: { label: '연매출 5억~10억 (중소2 1.15%)', rate: 0.0115 },
    small3: { label: '연매출 10억~30억 (중소3 1.45%)', rate: 0.0145 },
    general: { label: '연매출 30억 초과 (일반 2.00%)', rate: 0.020 },
  };

  function clampNum(v, min = 0) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, n);
  }

  /**
   * 1. 배달앱 5사 + 홀/포장 정산 & 이중가격 역산 비교
   */
  function compareDeliveryChannels(input) {
    const menuPrice = clampNum(input.menuPrice, 1000);
    const foodCost = clampNum(input.foodCost, 0);
    const packagingCost = clampNum(input.packagingCost, 0);
    const couponDiscount = clampNum(input.couponDiscount, 0);
    const pgFeeRate = clampNum(input.pgFeeRate != null ? input.pgFeeRate : 0.03, 0); // 결제정산수수료 (기본 3%)
    const tierKey = WINWIN_TIERS[input.winwinTier] ? input.winwinTier : 'tier1';
    const tier = WINWIN_TIERS[tierKey];
    const cardTierKey = CARD_FEE_TIERS[input.cardTier] ? input.cardTier : 'micro';
    const cardFeeRate = CARD_FEE_TIERS[cardTierKey].rate;
    const taxType = input.taxType === 'simplified' ? 'simplified' : 'general'; // general | simplified
    const targetMarginPct = clampNum(input.targetMarginPct != null ? input.targetMarginPct : 25, 1);
    const hallDeliveryFee = 0;

    // 유효 매출(쿠폰 차감 후 고객 결제액)
    const netOrderPrice = Math.max(0, menuPrice - couponDiscount);

    // 부가세 부담률: 일반과세자 매출세액(1/11) - 식자재/포장/수수료 매입세액 근사 or 실효부담률
    // 정밀 계산: 매출 부가세 = netOrderPrice / 11; 수수료/배달비 부가세는 매입세액공제 가능(일반과세자) vs 공제불가(간이과세자)
    // 음식점업 간이과세자 실효 부가세율 = 1.5% (부가가치율 15% * 10%)
    const channels = [
      {
        id: 'baemin1',
        name: '배민1플러스 (상생요금제)',
        badge: tier.label,
        commissionRate: tier.commissionRate,
        pgRate: pgFeeRate,
        deliveryFee: tier.deliveryFee,
        packagingApplied: true,
      },
      {
        id: 'coupang',
        name: '쿠팡이츠 (상생요금제)',
        badge: tier.label,
        commissionRate: tier.commissionRate,
        pgRate: pgFeeRate,
        deliveryFee: tier.deliveryFee,
        packagingApplied: true,
      },
      {
        id: 'yogiyo',
        name: '요기요 (요기배달)',
        badge: '중개 9.7% + 배달비',
        commissionRate: 0.097,
        pgRate: pgFeeRate,
        deliveryFee: 2900,
        packagingApplied: true,
      },
      {
        id: 'ddangyo',
        name: '땡겨요 (공공배달앱)',
        badge: '중개 2.0% 초저수수료',
        commissionRate: 0.020,
        pgRate: pgFeeRate,
        deliveryFee: 3000,
        packagingApplied: true,
      },
      {
        id: 'baemin_store',
        name: '배민 가게배달 (오픈리스트)',
        badge: '중개 6.8% + 자체배달대행',
        commissionRate: 0.068,
        pgRate: pgFeeRate,
        deliveryFee: clampNum(input.agencyDeliveryFee != null ? input.agencyDeliveryFee : 3500, 0),
        packagingApplied: true,
      },
      {
        id: 'hall_pickup',
        name: '홀 식사 / 전화 포장',
        badge: CARD_FEE_TIERS[cardTierKey].label,
        commissionRate: 0,
        pgRate: cardFeeRate,
        deliveryFee: hallDeliveryFee,
        packagingApplied: false,
      },
    ];

    const results = channels.map((ch) => {
      const commissionBase = Math.round(menuPrice * ch.commissionRate);
      const pgFeeBase = Math.round(netOrderPrice * ch.pgRate);
      const deliveryFeeBase = Math.round(ch.deliveryFee);

      // 플랫폼 수수료·배달비에 붙는 10% 부가세 (배달앱은 공급가액 + VAT 10% 차감 후 정산)
      const platformFeeSubtotal = commissionBase + pgFeeBase + deliveryFeeBase;
      const platformFeeVat = ch.id === 'hall_pickup' ? 0 : Math.round(platformFeeSubtotal * VAT_RATE);
      const totalPlatformDeduction = platformFeeSubtotal + platformFeeVat;

      // 입금(정산) 예정액
      const settlementAmount = netOrderPrice - totalPlatformDeduction;

      // 부가세 순부담 계산
      let netVatBurden = 0;
      if (taxType === 'general') {
        // 일반과세자: 매출세액(결제액/11) - 플랫폼수수료 매입세액(platformFeeVat) - 포장재 매입세액
        const salesVat = Math.round(netOrderPrice / 11);
        const packVat = ch.packagingApplied ? Math.round(packagingCost / 11) : 0;
        // 식자재 매입세액(과세/의제매입 평균 약 7.5% 수준 보수적 반영은 별도 탭에서 정밀 계산, 여기서는 순수 매출부가세 - 수수료/포장 매입세액)
        netVatBurden = Math.max(0, salesVat - platformFeeVat - packVat);
      } else {
        // 간이과세자 음식점업: 결제액 * 1.5% (플랫폼 수수료 VAT는 환급 불가하므로 비용 그대로 부담)
        netVatBurden = Math.round(netOrderPrice * 0.015);
      }

      const packCost = ch.packagingApplied ? packagingCost : 0;
      const totalCostAndFees = foodCost + packCost + totalPlatformDeduction + netVatBurden;
      const netProfit = netOrderPrice - totalCostAndFees;
      const netMarginPct = netOrderPrice > 0 ? (netProfit / netOrderPrice) * 100 : 0;
      const feeRatioPct = menuPrice > 0 ? (totalPlatformDeduction / menuPrice) * 100 : 0;

      // 목표 순마진율(targetMarginPct) 달성을 위한 권장 판매가 역산 (쿠폰 0원 기준)
      // P * (1 - variableRate - targetMargin) = fixedPerOrder
      const targetM = Math.min(0.70, targetMarginPct / 100);
      const vatOnPlatformMult = ch.id === 'hall_pickup' ? 1.0 : 1.1;
      const vatSalesRate = taxType === 'general' ? (1 / 11) : 0.015;
      // 일반과세자일 때 수수료의 0.1배는 매입세액공제 되므로 실질 수수료율 = (comm + pg) * 1.0, 간이는 * 1.1
      const effectivePlatformRate = (ch.commissionRate + ch.pgRate) * (taxType === 'general' ? 1.0 : vatOnPlatformMult);
      const effectiveDeliveryFixed = deliveryFeeBase * (taxType === 'general' ? 1.0 : vatOnPlatformMult);
      const effectivePackFixed = packCost * (taxType === 'general' ? (10 / 11) : 1.0);
      const denom = 1 - effectivePlatformRate - vatSalesRate - targetM;
      const recommendedPrice = denom > 0.05
        ? Math.ceil((foodCost + effectivePackFixed + effectiveDeliveryFixed) / denom / 100) * 100
        : null;

      return {
        id: ch.id,
        name: ch.name,
        badge: ch.badge,
        menuPrice,
        netOrderPrice,
        commissionBase,
        pgFeeBase,
        deliveryFeeBase,
        platformFeeVat,
        totalPlatformDeduction,
        settlementAmount,
        foodCost,
        packagingCost: packCost,
        netVatBurden,
        netProfit,
        netMarginPct: Number(netMarginPct.toFixed(1)),
        feeRatioPct: Number(feeRatioPct.toFixed(1)),
        recommendedPrice,
        priceGapVsCurrent: recommendedPrice != null ? recommendedPrice - menuPrice : null,
      };
    });

    const sortedByProfit = [...results].sort((a, b) => b.netProfit - a.netProfit);
    const bestChannel = sortedByProfit[0];
    const deliveryOnly = results.filter((r) => r.id !== 'hall_pickup');
    const bestDeliveryChannel = [...deliveryOnly].sort((a, b) => b.netProfit - a.netProfit)[0];

    return {
      tierLabel: tier.label,
      taxType,
      targetMarginPct,
      channels: results,
      bestChannelId: bestChannel ? bestChannel.id : null,
      bestDeliveryChannelId: bestDeliveryChannel ? bestDeliveryChannel.id : null,
    };
  }

  /**
   * 2. 메뉴 레시피(BOM) 식자재 원가 & 로스율(Yield) 계산기
   */
  function calculateRecipeBOM(items, menuPrice) {
    const safeItems = Array.isArray(items) ? items : [];
    let rawCostSum = 0;
    let effectiveCostSum = 0;
    let taxFreeEffectiveSum = 0;
    let taxableEffectiveSum = 0;

    const breakdown = safeItems.map((item) => {
      const purchasePrice = clampNum(item.purchasePrice, 0);
      const purchaseQty = Math.max(0.0001, clampNum(item.purchaseQty, 1));
      const usageQty = clampNum(item.usageQty, 0);
      const lossRatePct = Math.min(80, clampNum(item.lossRatePct, 0));
      const yieldFactor = 1 - lossRatePct / 100;

      const unitPrice = purchasePrice / purchaseQty;
      const rawCost = unitPrice * usageQty;
      const effectiveCost = yieldFactor > 0 ? rawCost / yieldFactor : rawCost;
      const lossCost = effectiveCost - rawCost;
      const isTaxFree = Boolean(item.isTaxFree);

      rawCostSum += rawCost;
      effectiveCostSum += effectiveCost;
      if (isTaxFree) taxFreeEffectiveSum += effectiveCost;
      else taxableEffectiveSum += effectiveCost;

      return {
        name: String(item.name || '식자재'),
        unit: String(item.unit || 'g'),
        purchasePrice,
        purchaseQty,
        usageQty,
        lossRatePct,
        isTaxFree,
        rawCost: Math.round(rawCost),
        effectiveCost: Math.round(effectiveCost),
        lossCost: Math.round(lossCost),
      };
    });

    const totalRawCost = Math.round(rawCostSum);
    const totalEffectiveCost = Math.round(effectiveCostSum);
    const totalLossCost = totalEffectiveCost - totalRawCost;
    const price = clampNum(menuPrice, 0);
    const costRatioPct = price > 0 ? Number(((totalEffectiveCost / price) * 100).toFixed(1)) : 0;
    const taxFreeSharePct = totalEffectiveCost > 0
      ? Number(((taxFreeEffectiveSum / effectiveCostSum) * 100).toFixed(1))
      : 0;

    return {
      items: breakdown,
      totalRawCost,
      totalEffectiveCost,
      totalLossCost,
      taxFreeEffectiveSum: Math.round(taxFreeEffectiveSum),
      taxableEffectiveSum: Math.round(taxableEffectiveSum),
      taxFreeSharePct,
      costRatioPct,
      suggestedPrices: {
        at30Pct: Math.ceil((totalEffectiveCost / 0.30) / 100) * 100,
        at35Pct: Math.ceil((totalEffectiveCost / 0.35) / 100) * 100,
        at40Pct: Math.ceil((totalEffectiveCost / 0.40) / 100) * 100,
      },
    };
  }

  /**
   * 3. 2026 외식/카페 부가세 & 의제매입세액공제 절세 시뮬레이터 (반기 6개월 기준)
   */
  function calculateRestaurantVAT(input) {
    // 반기(6개월) 매출 공급대가(부가세 포함)
    const halfYearGrossSales = clampNum(input.halfYearGrossSales, 0);
    const halfYearTaxablePurchases = clampNum(input.halfYearTaxablePurchases, 0); // 과세 매입(배달수수료/포장재/임대료/공과금 등 VAT 포함)
    const halfYearTaxFreePurchases = clampNum(input.halfYearTaxFreePurchases, 0); // 면세 농수축산물 매입액
    const cardCashReceiptRatioPct = Math.min(100, clampNum(input.cardCashReceiptRatioPct != null ? input.cardCashReceiptRatioPct : 95, 0));
    const bizEntity = input.bizEntity === 'corp' ? 'corp' : 'individual'; // individual | corp

    const annualGrossSales = halfYearGrossSales * 2;
    const supplyValue = Math.round(halfYearGrossSales / 1.1);
    const outputVat = halfYearGrossSales - supplyValue;
    const taxableInputVat = Math.round(halfYearTaxablePurchases / 11);

    // 2026 의제매입세액공제율 & 한도율 (개인 음식점업 우대 특례 반영)
    let deemedRateNum = 8;
    let deemedRateDen = 108;
    let deemedLimitRatio = 0.60;
    let deemedRuleNote = '';

    if (bizEntity === 'corp') {
      deemedRateNum = 6;
      deemedRateDen = 106;
      deemedLimitRatio = 0.50;
      deemedRuleNote = '법인 음식점업: 공제율 6/106, 공제한도 과세표준의 50%';
    } else {
      // 개인사업자 음식점업: 과표 4억 이하 9/109 (연 4억 이하 -> 반기 2억 이하 기준)
      if (supplyValue <= 200000000) {
        deemedRateNum = 9;
        deemedRateDen = 109;
      } else {
        deemedRateNum = 8;
        deemedRateDen = 108;
      }
      // 개인사업자 한도율: 반기 과표 1억 이하 70% (우대), 1억~2억 65%, 2억 초과 60%
      if (supplyValue <= 100000000) {
        deemedLimitRatio = 0.70;
      } else if (supplyValue <= 200000000) {
        deemedLimitRatio = 0.65;
      } else {
        deemedLimitRatio = 0.60;
      }
      deemedRuleNote = `개인 음식점업: 공제율 ${deemedRateNum}/${deemedRateDen}, 한도 과세표준의 ${Math.round(deemedLimitRatio * 100)}%`;
    }

    const deemedBaseCap = Math.round(supplyValue * deemedLimitRatio);
    const eligibleTaxFreePurchases = Math.min(halfYearTaxFreePurchases, deemedBaseCap);
    const deemedInputVat = Math.round(eligibleTaxFreePurchases * (deemedRateNum / deemedRateDen));

    // 신용카드 매출전표 발행세액공제 (개인사업자 직전연도 매출 10억 이하, 1.3%, 연 1,000만원 한도 -> 반기 500만원)
    let cardSalesCredit = 0;
    if (bizEntity === 'individual' && annualGrossSales <= 1000000000) {
      const cardSales = halfYearGrossSales * (cardCashReceiptRatioPct / 100);
      cardSalesCredit = Math.min(5000000, Math.round(cardSales * 0.013));
    }

    const generalPayableVat = Math.max(0, outputVat - taxableInputVat - deemedInputVat - cardSalesCredit);
    const generalWithoutDeemed = Math.max(0, outputVat - taxableInputVat - cardSalesCredit);
    const deemedTaxSaved = generalWithoutDeemed - generalPayableVat;

    // 간이과세자 비교 (개인 & 연매출 1억 400만원 미만)
    const simplifiedEligible = bizEntity === 'individual' && annualGrossSales < 104000000;
    const simplifiedExempt = bizEntity === 'individual' && annualGrossSales < 48000000;
    let simplifiedPayableVat = null;
    if (simplifiedEligible) {
      if (simplifiedExempt) {
        simplifiedPayableVat = 0;
      } else {
        // 음식점업 부가가치율 15% * 10% = 1.5% - 매입세액공제(매입세금계산서 0.5%) - 카드공제(1.3%)
        const rawSimpVat = Math.round(halfYearGrossSales * 0.15 * 0.10);
        const simpPurchaseCredit = Math.round(halfYearTaxablePurchases * 0.005);
        simplifiedPayableVat = Math.max(0, rawSimpVat - simpPurchaseCredit - cardSalesCredit);
      }
    }

    return {
      halfYearGrossSales,
      annualGrossSales,
      supplyValue,
      outputVat,
      taxableInputVat,
      deemedBaseCap,
      eligibleTaxFreePurchases,
      deemedInputVat,
      deemedTaxSaved,
      deemedRuleNote,
      cardSalesCredit,
      generalPayableVat,
      effectiveGeneralVatRatePct: halfYearGrossSales > 0 ? Number(((generalPayableVat / halfYearGrossSales) * 100).toFixed(2)) : 0,
      simplifiedEligible,
      simplifiedExempt,
      simplifiedPayableVat,
      recommendation: simplifiedEligible && simplifiedPayableVat != null && simplifiedPayableVat < generalPayableVat
        ? `간이과세자 유리 (반기 약 ${(generalPayableVat - simplifiedPayableVat).toLocaleString('ko-KR')}원 절세)`
        : '일반과세자 + 의제매입세액공제(9/109) & 매입세금계산서 수취 최적화 권장',
    };
  }

  /**
   * 4. 월 손익분기(BEP) · 배달광고 ROAS & 인건비 시뮬레이터
   */
  function calculateStoreBEP(input) {
    const monthlyRent = clampNum(input.monthlyRent, 0);
    const monthlyLaborBase = clampNum(input.monthlyLaborBase, 0);
    const includeWeeklyHolidayPay = Boolean(input.includeWeeklyHolidayPay); // 주휴수당 20% 가산 옵션
    const monthlyLaborTotal = includeWeeklyHolidayPay ? Math.round(monthlyLaborBase * 1.2) : monthlyLaborBase;
    const monthlyUtilities = clampNum(input.monthlyUtilities, 0);
    const monthlyAdSpend = clampNum(input.monthlyAdSpend, 0);
    const targetMonthlyProfit = clampNum(input.targetMonthlyProfit, 0);
    const operatingDays = Math.max(1, Math.min(31, clampNum(input.operatingDays != null ? input.operatingDays : 26, 1)));

    const avgOrderPrice = clampNum(input.avgOrderPrice, 1000);
    const variableCostRatioPct = Math.min(95, clampNum(input.variableCostRatioPct != null ? input.variableCostRatioPct : 58, 5)); // 식자재+배달수수료+포장+부가세 합계 비율
    const contributionMarginRatio = (100 - variableCostRatioPct) / 100;
    const contributionPerOrder = Math.round(avgOrderPrice * contributionMarginRatio);

    const totalFixedCost = monthlyRent + monthlyLaborTotal + monthlyUtilities + monthlyAdSpend;
    const bepMonthlySales = contributionMarginRatio > 0 ? Math.ceil(totalFixedCost / contributionMarginRatio) : 0;
    const bepMonthlyOrders = contributionPerOrder > 0 ? Math.ceil(totalFixedCost / contributionPerOrder) : 0;
    const bepDailyOrders = Math.ceil(bepMonthlyOrders / operatingDays);

    const targetMonthlySales = contributionMarginRatio > 0
      ? Math.ceil((totalFixedCost + targetMonthlyProfit) / contributionMarginRatio)
      : 0;
    const targetMonthlyOrders = contributionPerOrder > 0
      ? Math.ceil((totalFixedCost + targetMonthlyProfit) / contributionPerOrder)
      : 0;
    const targetDailyOrders = Math.ceil(targetMonthlyOrders / operatingDays);

    // 배달광고(우리가게클릭/울트라콜) 손익분기 ROAS (%) = 1 / 공헌이익률 * 100
    const bepAdRoasPct = contributionMarginRatio > 0 ? Math.round((1 / contributionMarginRatio) * 100) : 0;
    const requiredAdSales = Math.round(monthlyAdSpend * (bepAdRoasPct / 100));

    return {
      monthlyRent,
      monthlyLaborTotal,
      monthlyUtilities,
      monthlyAdSpend,
      totalFixedCost,
      avgOrderPrice,
      variableCostRatioPct,
      contributionMarginRatioPct: Number((contributionMarginRatio * 100).toFixed(1)),
      contributionPerOrder,
      bepMonthlySales,
      bepMonthlyOrders,
      bepDailyOrders,
      targetMonthlyProfit,
      targetMonthlySales,
      targetMonthlyOrders,
      targetDailyOrders,
      operatingDays,
      bepAdRoasPct,
      requiredAdSales,
    };
  }

  return {
    WINWIN_TIERS,
    CARD_FEE_TIERS,
    compareDeliveryChannels,
    calculateRecipeBOM,
    calculateRecipeCost: calculateRecipeBOM,
    calculateRestaurantVAT,
    calculateStoreBEP,
  };
}));
