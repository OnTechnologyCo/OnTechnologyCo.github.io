/**
 * K-Import & Customs Cost Pro v1.0 — Core Calculation Engine
 * 100% Local Deterministic Engine (Browser + Node.js compatible, Zero Network)
 * Based on 2026 Korea Customs Service (관세청) rules:
 *  - Business Import: CIF = FOB + Inland + Intl Freight; Tariff = CIF * Rate; VAT = (CIF + Tariff) * 10%
 *  - Personal Direct Import: US List Clearance $200 / Other Countries $150 (Excluded items: $150 even from US)
 *  - Sea LCL: CBM = (L * W * H cm) / 1,000,000 (with minimum billed CBM)
 *  - Air Express: Volumetric Weight (kg) = (L * W * H cm) / 6,000; Billed = max(actual, volumetric)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KImportEngine = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CURRENCIES = {
    CNY: { code: 'CNY', name: '중국 위안 (CNY)', symbol: '¥', defaultFx: 200 },
    USD: { code: 'USD', name: '미국 달러 (USD)', symbol: '$', defaultFx: 1430 },
    JPY: { code: 'JPY', name: '일본 엔 (JPY)', symbol: '¥', defaultFx: 9.4 },
    EUR: { code: 'EUR', name: '유럽 유로 (EUR)', symbol: '€', defaultFx: 1520 }
  };

  const HS_PRESETS = [
    {
      id: 'apparel',
      label: '의류 · 패션잡화 (기본 13% / 한중 FTA 0%)',
      hsCode: '6109 / 6204',
      baseTariffPct: 13,
      ftaTariffPct: 0,
      kcNotice: '어린이·유아 의류는 KC 안전확인/공급자적합성 필수, 성인 의류는 혼용률·원산지 라벨 필수'
    },
    {
      id: 'living_plastic',
      label: '생활용품 · 수납 · 플라스틱 잡화 (기본 6.5% / FTA 0%)',
      hsCode: '3924',
      baseTariffPct: 6.5,
      ftaTariffPct: 0,
      kcNotice: '식품 접촉 용기는 식약처 정밀검사(최초 1회) 대상 — 일반 생활수납품은 원산지 표기(Made in China) 필수'
    },
    {
      id: 'kitchen_silicone',
      label: '주방용품 · 실리콘 · 텀블러 (기본 8% / FTA 0%)',
      hsCode: '7323 / 3924',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: '식약처 수입식품안전관리특별법 정밀검사 필수 품목 (동일 재질·색상별 검사비 발생 주의)'
    },
    {
      id: 'electronics_small',
      label: '소형가전 · LED · 충전기기 (기본 8% / FTA 0%)',
      hsCode: '8504 / 8516',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: 'KC 전파인증(적합성평가) 및 안전인증 필수 · 리튬배터리 내장 시 항공 제한(해운 권장)'
    },
    {
      id: 'it_parts',
      label: '컴퓨터 부품 · 키보드 · 마우스 (기본 0% / ITA 무관세)',
      hsCode: '8471 / 8473',
      baseTariffPct: 0,
      ftaTariffPct: 0,
      kcNotice: '유·무선 IT 기기는 KC 전파인증(R-R) 대상 여부 확인 필수'
    },
    {
      id: 'bags_shoes',
      label: '가방 · 파우치 · 신발 (기본 8~13% / FTA 0~4%)',
      hsCode: '4202 / 6404',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: '가죽·섬유 혼용률 및 원산지 표기 필수 · 유명 브랜드 디자인 모방(지재권) 통관 보류 주의'
    },
    {
      id: 'pet_supplies',
      label: '반려동물 용품 · 장난감 · 하우스 (기본 8% / FTA 0%)',
      hsCode: '4201 / 6307',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: '부피가 큰 펫하우스/방석은 압축 포장으로 CBM 절감 권장 · 사료/간식은 검역 대상'
    },
    {
      id: 'camping_sports',
      label: '캠핑 · 스포츠 · 아웃도어 용품 (기본 8% / FTA 0%)',
      hsCode: '9506 / 6306',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: '대형 텐트/체어는 해운 CBM 유리 · 가스버너/전열기구는 KC 안전인증 필수'
    },
    {
      id: 'toys_stationery',
      label: '완구 · 문구 · 오피스 용품 (기본 8% / FTA 0%)',
      hsCode: '9503 / 4820',
      baseTariffPct: 8,
      ftaTariffPct: 0,
      kcNotice: '만 13세 이하 어린이용 완구·학용품은 KC 어린이제품 안전확인 필수'
    },
    {
      id: 'cosmetics_beauty',
      label: '화장품 · 미용소품 (기본 6.5% / FTA 0%)',
      hsCode: '3304 / 9616',
      baseTariffPct: 6.5,
      ftaTariffPct: 0,
      kcNotice: '화장품 본품은 화장품책임판매업 등록 + 표준통관예정보고 필수 (미용 브러시/소품은 일반통관)'
    }
  ];

  const CHANNEL_PRESETS = [
    { id: 'smartstore', name: '네이버 스마트스토어', feePct: 5.5, defaultShipKrw: 3000 },
    { id: 'coupang_wing', name: '쿠팡 윙 (일반판매)', feePct: 10.8, defaultShipKrw: 3000 },
    { id: 'rocket_growth', name: '쿠팡 로켓그로스', feePct: 15.0, defaultShipKrw: 3200 }
  ];

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function clampMin(v, minVal) {
    return v < minVal ? minVal : v;
  }

  /**
   * Sea CBM vs Air Volumetric Weight calculator & 20ft/40ft container fit
   */
  function calcFreight(params) {
    const lengthCm = clampMin(toNum(params.lengthCm, 0), 0);
    const widthCm = clampMin(toNum(params.widthCm, 0), 0);
    const heightCm = clampMin(toNum(params.heightCm, 0), 0);
    const weightKg = clampMin(toNum(params.weightKg, 0), 0);
    const boxes = clampMin(Math.floor(toNum(params.boxes, 1)), 1);
    const cbmRateKrw = clampMin(toNum(params.cbmRateKrw, 110000), 0);
    const minCbm = clampMin(toNum(params.minCbm, 0.1), 0);
    const airRatePerKgKrw = clampMin(toNum(params.airRatePerKgKrw, 8500), 0);
    const mode = params.mode || 'sea';
    const customFreightKrw = clampMin(toNum(params.customFreightKrw, 0), 0);

    const boxCbm = (lengthCm * widthCm * heightCm) / 1000000;
    const totalCbm = boxCbm * boxes;
    const billedCbm = totalCbm > 0 ? Math.max(totalCbm, minCbm) : 0;
    const seaCostKrw = Math.round(billedCbm * cbmRateKrw);

    const boxVolWeightKg = (lengthCm * widthCm * heightCm) / 6000;
    const totalVolWeightKg = boxVolWeightKg * boxes;
    const totalActualWeightKg = weightKg * boxes;
    const billedAirKg = Math.max(totalVolWeightKg, totalActualWeightKg);
    const airCostKrw = Math.round(billedAirKg * airRatePerKgKrw);

    let selectedFreightKrw = seaCostKrw;
    if (mode === 'air') selectedFreightKrw = airCostKrw;
    else if (mode === 'custom') selectedFreightKrw = Math.round(customFreightKrw);

    const recommendedMode = seaCostKrw <= airCostKrw ? 'sea' : 'air';
    const savingsKrw = Math.abs(seaCostKrw - airCostKrw);

    // Practical usable container volumes: 20ft = 28 CBM, 40ft = 58 CBM, 40ft HQ = 68 CBM
    const container20ftPct = totalCbm > 0 ? (totalCbm / 28) * 100 : 0;
    const container40ftPct = totalCbm > 0 ? (totalCbm / 58) * 100 : 0;
    const container40hqPct = totalCbm > 0 ? (totalCbm / 68) * 100 : 0;

    return {
      boxCbm,
      totalCbm,
      billedCbm,
      seaCostKrw,
      boxVolWeightKg,
      totalVolWeightKg,
      totalActualWeightKg,
      billedAirKg,
      volumetricDominant: totalVolWeightKg > totalActualWeightKg,
      airCostKrw,
      selectedFreightKrw,
      recommendedMode,
      savingsKrw,
      container20ftPct,
      container40ftPct,
      container40hqPct
    };
  }

  /**
   * Reverse-calculate recommended selling price for a target net margin %
   * NetProfit = Price - Fee(Price) - Cost - Ship - NetVatPayable
   * For General Taxpayer: OutputVAT = Price/11, InputVAT(Cost) already deducted from effectiveCost,
   * InputVAT(Fee) = Fee/11, InputVAT(Ship) = Ship/11 (approx).
   * Simplified accurate selling formula:
   *   NetRevenueExVat = Price / 1.1
   *   FeeExVat = (Price * feeRate) / 1.1
   *   NetProfit = (Price * (1 - feeRate)) / 1.1 - unitCostExVat - shipExVat
   *   Target: NetProfit / Price = targetMarginRate
   *   => Price * ((1 - feeRate)/1.1 - targetMarginRate) = unitCostExVat + shipExVat
   */
  function calcRecommendedPrice(unitEffectiveCostKrw, channelFeePct, domesticShipKrw, targetMarginPct, taxpayerType) {
    const feeRate = clampMin(toNum(channelFeePct, 5.5), 0) / 100;
    const marginRate = clampMin(toNum(targetMarginPct, 25), 0) / 100;
    const shipKrw = clampMin(toNum(domesticShipKrw, 3000), 0);

    if (taxpayerType === 'simplified') {
      // 간이과세자: 부가세 부담 낮음(약 1.5% 가정), 매입세액공제 미적용(총투입원가 기준)
      const simplifiedVatRate = 0.015;
      const denom = 1 - feeRate - simplifiedVatRate - marginRate;
      if (denom <= 0.02) return { feasible: false, recommendedPriceKrw: 0, netProfitKrw: 0, marginPct: 0 };
      const rawPrice = (unitEffectiveCostKrw + shipKrw) / denom;
      const roundedPrice = Math.ceil(rawPrice / 100) * 100;
      const fee = Math.round(roundedPrice * feeRate);
      const vat = Math.round(roundedPrice * simplifiedVatRate);
      const netProfit = roundedPrice - fee - vat - unitEffectiveCostKrw - shipKrw;
      return {
        feasible: true,
        recommendedPriceKrw: roundedPrice,
        netProfitKrw: Math.round(netProfit),
        marginPct: roundedPrice > 0 ? (netProfit / roundedPrice) * 100 : 0
      };
    }

    // 일반과세자: 매출부가세 1/11, 수수료·택배비 부가세 매입공제 반영
    const denom = (1 - feeRate) / 1.1 - marginRate;
    if (denom <= 0.02) return { feasible: false, recommendedPriceKrw: 0, netProfitKrw: 0, marginPct: 0 };
    const shipExVat = shipKrw / 1.1;
    const rawPrice = (unitEffectiveCostKrw + shipExVat) / denom;
    const roundedPrice = Math.ceil(rawPrice / 100) * 100;
    const netProfit = (roundedPrice * (1 - feeRate)) / 1.1 - unitEffectiveCostKrw - shipExVat;
    return {
      feasible: true,
      recommendedPriceKrw: roundedPrice,
      netProfitKrw: Math.round(netProfit),
      marginPct: roundedPrice > 0 ? (netProfit / roundedPrice) * 100 : 0
    };
  }

  /**
   * Tab 1: Full Business Import (사업자 통관) Landed Cost + FTA C/O Break-even + Channel Pricing
   */
  function calcBusinessImport(params) {
    const unitPriceForeign = clampMin(toNum(params.unitPriceForeign, 0), 0);
    const quantity = clampMin(Math.floor(toNum(params.quantity, 1)), 1);
    const fxRate = clampMin(toNum(params.fxRate, 200), 0.01);
    const inlandForeign = clampMin(toNum(params.inlandForeign, 0), 0);
    const paymentFeePct = clampMin(toNum(params.paymentFeePct, 3.0), 0);

    const intlFreightKrw = clampMin(Math.round(toNum(params.intlFreightKrw, 0)), 0);
    const agencyFeeKrw = clampMin(Math.round(toNum(params.agencyFeeKrw, 0)), 0);
    const customsBrokerageKrw = clampMin(Math.round(toNum(params.customsBrokerageKrw, 33000)), 0);
    const domesticLogisticsKrw = clampMin(Math.round(toNum(params.domesticLogisticsKrw, 0)), 0);
    const kcCertCostKrw = clampMin(Math.round(toNum(params.kcCertCostKrw, 0)), 0);

    const baseTariffPct = clampMin(toNum(params.baseTariffPct, 8), 0);
    const ftaTariffPct = clampMin(toNum(params.ftaTariffPct, 0), 0);
    const useFtaCo = Boolean(params.useFtaCo);
    const coFeeKrw = clampMin(Math.round(toNum(params.coFeeKrw, 45000)), 0);

    const taxpayerType = params.taxpayerType === 'simplified' ? 'simplified' : 'general';
    const targetMarginPct = clampMin(toNum(params.targetMarginPct, 25), 1);

    const goodsForeign = unitPriceForeign * quantity;
    const goodsKrw = Math.round(goodsForeign * fxRate);
    const inlandKrw = Math.round(inlandForeign * fxRate);
    const paymentFeeKrw = Math.round((goodsKrw + inlandKrw) * (paymentFeePct / 100));

    // 관세청 과세가격(CIF) = 물품가격(FOB) + 현지 내륙운송비 + 국제운임
    const cifKrw = goodsKrw + inlandKrw + intlFreightKrw;

    const tariffBaseKrw = Math.round(cifKrw * (baseTariffPct / 100));
    const tariffFtaKrw = Math.round(cifKrw * (ftaTariffPct / 100));
    const ftaTariffSavingKrw = Math.max(0, tariffBaseKrw - tariffFtaKrw);
    // FTA 적용 시 관세 감소분 + 관세 감소에 따른 부가세 10% 감소(현금흐름)
    const ftaNetBenefitKrw = ftaTariffSavingKrw - coFeeKrw;
    const ftaRecommended = ftaNetBenefitKrw > 0;

    const appliedTariffPct = useFtaCo ? ftaTariffPct : baseTariffPct;
    const appliedTariffKrw = useFtaCo ? tariffFtaKrw : tariffBaseKrw;
    const appliedCoFeeKrw = useFtaCo ? coFeeKrw : 0;

    // 수입 부가세 = (과세가격 + 관세) * 10%
    const importVatKrw = Math.round((cifKrw + appliedTariffKrw) * 0.10);

    const extraLocalCostsKrw =
      paymentFeeKrw + agencyFeeKrw + customsBrokerageKrw + domesticLogisticsKrw + kcCertCostKrw + appliedCoFeeKrw;

    // 총 현금 투입액 (통관 시 납부할 수입부가세 포함)
    const totalCashOutKrw = cifKrw + appliedTariffKrw + importVatKrw + extraLocalCostsKrw;
    const unitCashCostKrw = Math.round(totalCashOutKrw / quantity);

    // 일반과세자는 수입세금계산서로 수입부가세 전액 매입세액 공제 가능
    const recoverableVatKrw = taxpayerType === 'general' ? importVatKrw : 0;
    const totalEffectiveCostKrw = totalCashOutKrw - recoverableVatKrw;
    const unitEffectiveCostKrw = Math.round(totalEffectiveCostKrw / quantity);

    const landedMultiplier = goodsKrw > 0 ? totalEffectiveCostKrw / goodsKrw : 0;

    const channelPricing = CHANNEL_PRESETS.map(function (ch) {
      const calc = calcRecommendedPrice(
        unitEffectiveCostKrw,
        ch.feePct,
        ch.defaultShipKrw,
        targetMarginPct,
        taxpayerType
      );
      return {
        id: ch.id,
        name: ch.name,
        feePct: ch.feePct,
        shipKrw: ch.defaultShipKrw,
        feasible: calc.feasible,
        recommendedPriceKrw: calc.recommendedPriceKrw,
        netProfitKrw: calc.netProfitKrw,
        marginPct: calc.marginPct
      };
    });

    return {
      quantity,
      goodsForeign,
      goodsKrw,
      inlandKrw,
      paymentFeeKrw,
      intlFreightKrw,
      cifKrw,
      baseTariffPct,
      ftaTariffPct,
      appliedTariffPct,
      tariffBaseKrw,
      tariffFtaKrw,
      appliedTariffKrw,
      ftaTariffSavingKrw,
      coFeeKrw,
      appliedCoFeeKrw,
      ftaNetBenefitKrw,
      ftaRecommended,
      importVatKrw,
      recoverableVatKrw,
      extraLocalCostsKrw,
      totalCashOutKrw,
      unitCashCostKrw,
      totalEffectiveCostKrw,
      unitEffectiveCostKrw,
      landedMultiplier,
      taxpayerType,
      targetMarginPct,
      channelPricing
    };
  }

  /**
   * Tab 2: Multi-SKU Consolidated Shipment Cost Allocator
   */
  function allocateMultiSku(params) {
    const skus = Array.isArray(params.skus) ? params.skus : [];
    const fxRate = clampMin(toNum(params.fxRate, 200), 0.01);
    const sharedIntlFreightKrw = clampMin(Math.round(toNum(params.sharedIntlFreightKrw, 0)), 0);
    const sharedCustomsKrw = clampMin(Math.round(toNum(params.sharedCustomsKrw, 33000)), 0);
    const sharedDomesticKrw = clampMin(Math.round(toNum(params.sharedDomesticKrw, 0)), 0);
    const method = params.method === 'cbm' ? 'cbm' : 'value';
    const targetMarginPct = clampMin(toNum(params.targetMarginPct, 25), 1);

    if (skus.length === 0) {
      return { rows: [], totals: { goodsKrw: 0, freightKrw: 0, tariffKrw: 0, vatKrw: 0, totalCostKrw: 0 } };
    }

    const prepared = skus.map(function (s, idx) {
      const qty = clampMin(Math.floor(toNum(s.qty, 1)), 1);
      const unitForeign = clampMin(toNum(s.unitForeign, 0), 0);
      const goodsKrw = Math.round(unitForeign * qty * fxRate);
      const cbm = clampMin(toNum(s.cbm, 0.01), 0.0001);
      const tariffPct = clampMin(toNum(s.tariffPct, 8), 0);
      return {
        name: String(s.name || ('SKU-' + (idx + 1))).trim(),
        qty,
        unitForeign,
        goodsKrw,
        cbm,
        tariffPct
      };
    });

    const totalWeightBasis = prepared.reduce(function (acc, item) {
      return acc + (method === 'cbm' ? item.cbm : item.goodsKrw);
    }, 0);

    let sumGoods = 0;
    let sumFreight = 0;
    let sumTariff = 0;
    let sumVat = 0;
    let sumTotalCost = 0;

    const rows = prepared.map(function (item) {
      const share = totalWeightBasis > 0
        ? (method === 'cbm' ? item.cbm : item.goodsKrw) / totalWeightBasis
        : 1 / prepared.length;

      const allocFreightKrw = Math.round(sharedIntlFreightKrw * share);
      const allocCustomsKrw = Math.round(sharedCustomsKrw * share);
      const allocDomesticKrw = Math.round(sharedDomesticKrw * share);
      const cifKrw = item.goodsKrw + allocFreightKrw;
      const tariffKrw = Math.round(cifKrw * (item.tariffPct / 100));
      const vatKrw = Math.round((cifKrw + tariffKrw) * 0.10);
      // 일반과세자 실원가 기준 (부가세 매입공제 제외)
      const effectiveTotalKrw = cifKrw + tariffKrw + allocCustomsKrw + allocDomesticKrw;
      const unitLandedKrw = Math.round(effectiveTotalKrw / item.qty);
      const ssPrice = calcRecommendedPrice(unitLandedKrw, 5.5, 3000, targetMarginPct, 'general');

      sumGoods += item.goodsKrw;
      sumFreight += allocFreightKrw;
      sumTariff += tariffKrw;
      sumVat += vatKrw;
      sumTotalCost += effectiveTotalKrw;

      return {
        name: item.name,
        qty: item.qty,
        unitForeign: item.unitForeign,
        cbm: item.cbm,
        sharePct: share * 100,
        goodsKrw: item.goodsKrw,
        allocFreightKrw,
        allocExtraKrw: allocCustomsKrw + allocDomesticKrw,
        tariffPct: item.tariffPct,
        tariffKrw,
        vatKrw,
        effectiveTotalKrw,
        unitLandedKrw,
        recommendedSmartStoreKrw: ssPrice.recommendedPriceKrw
      };
    });

    return {
      method,
      rows,
      totals: {
        goodsKrw: sumGoods,
        freightKrw: sumFreight,
        tariffKrw: sumTariff,
        vatKrw: sumVat,
        totalCostKrw: sumTotalCost
      }
    };
  }

  function csvEscape(val) {
    const s = String(val == null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildMultiSkuCsv(allocationResult) {
    const headers = [
      '상품명(SKU)', '수량', '외화단가', '부피(CBM)', '배분비율(%)',
      '물품원가(원)', '배분국제운임(원)', '배분통관/국내비(원)', '관세율(%)',
      '관세(원)', '수입부가세(원)', '실수입원가합계(원)', '개당실원가(원)', '스마트스토어권장가(원)'
    ];
    const lines = [headers.map(csvEscape).join(',')];
    (allocationResult.rows || []).forEach(function (r) {
      lines.push([
        r.name, r.qty, r.unitForeign, r.cbm.toFixed(3), r.sharePct.toFixed(1),
        r.goodsKrw, r.allocFreightKrw, r.allocExtraKrw, r.tariffPct,
        r.tariffKrw, r.vatKrw, r.effectiveTotalKrw, r.unitLandedKrw, r.recommendedSmartStoreKrw
      ].map(csvEscape).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  /**
   * Tab 3: Personal Direct Import (해외직구 목록통관 $150/$200) Calculator
   */
  function calcPersonalDirectImport(params) {
    const origin = params.origin === 'US' ? 'US' : 'OTHER';
    const isExcludedItem = Boolean(params.isExcludedItem);
    const itemUsd = clampMin(toNum(params.itemUsd, 0), 0);
    const intlFreightUsd = clampMin(toNum(params.intlFreightUsd, 0), 0);
    const fxUsdKrw = clampMin(toNum(params.fxUsdKrw, 1430), 1);
    const tariffRatePct = clampMin(toNum(params.tariffRatePct, 8), 0);

    // 미국발 일반 목록통관만 $200, 그 외 국가 및 목록통관 배제 품목(건기식/식품/화장품 등)은 $150
    const thresholdUsd = (origin === 'US' && !isExcludedItem) ? 200 : 150;
    const isDutyFree = itemUsd <= thresholdUsd;
    const safeLimitKrw = Math.floor(thresholdUsd * fxUsdKrw);

    const itemKrw = Math.round(itemUsd * fxUsdKrw);
    const freightKrw = Math.round(intlFreightUsd * fxUsdKrw);
    const taxableCifKrw = isDutyFree ? 0 : (itemKrw + freightKrw);
    const tariffKrw = isDutyFree ? 0 : Math.round(taxableCifKrw * (tariffRatePct / 100));
    const vatKrw = isDutyFree ? 0 : Math.round((taxableCifKrw + tariffKrw) * 0.10);
    const totalTaxKrw = tariffKrw + vatKrw;
    const totalOutOfPocketKrw = itemKrw + freightKrw + totalTaxKrw;
    const overThresholdUsd = Math.max(0, itemUsd - thresholdUsd);

    return {
      origin,
      isExcludedItem,
      thresholdUsd,
      safeLimitKrw,
      isDutyFree,
      overThresholdUsd,
      itemKrw,
      freightKrw,
      taxableCifKrw,
      tariffKrw,
      vatKrw,
      totalTaxKrw,
      totalOutOfPocketKrw
    };
  }

  return {
    CURRENCIES,
    HS_PRESETS,
    CHANNEL_PRESETS,
    calcFreight,
    calcRecommendedPrice,
    calcBusinessImport,
    allocateMultiSku,
    buildMultiSkuCsv,
    calcPersonalDirectImport
  };
}));
