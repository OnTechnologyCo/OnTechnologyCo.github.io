/* global module */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KVatEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SIMPLIFIED_THRESHOLD = 104000000; // 2026·2027 간이과세자 기준: 1억 400만 원 미만
  const SIMPLIFIED_EXEMPT_THRESHOLD = 48000000; // 간이과세 납부의무 면제: 4,800만 원 미만
  const SIMPLIFIED_REAL_ESTATE_THRESHOLD = 48000000; // 부동산임대업·과세유흥장소 기준
  const CARD_CREDIT_RATE = 0.013; // 신용카드·현금영수증 발행세액공제 1.3% (2026.12.31 연장)
  const CARD_CREDIT_ANNUAL_CAP = 10000000; // 연간 1,000만 원 한도
  const CARD_CREDIT_PREV_SALES_CAP = 1000000000; // 직전연도 공급대가 10억 원 이하 개인사업자
  const E_FILING_CREDIT = 10000; // 전자신고세액공제 10,000원
  const DAILY_LATE_PENALTY_RATE = 0.00022; // 납부지연가산세 일 0.022%

  const INDUSTRIES = {
    retail_ecommerce: {
      code: 'retail_ecommerce',
      name: '소매업 · 온라인 셀러 (스마트스토어·쿠팡)',
      valueAddedRate: 0.15,
      deemedType: 'none',
      realEstateSpecial: false
    },
    restaurant: {
      code: 'restaurant',
      name: '음식점업 · 카페 · 배달매장',
      valueAddedRate: 0.15,
      deemedType: 'restaurant',
      realEstateSpecial: false
    },
    manufacturing: {
      code: 'manufacturing',
      name: '제조업 · 농림어업 · 소화물운송업',
      valueAddedRate: 0.20,
      deemedType: 'manufacturing',
      realEstateSpecial: false
    },
    lodging: {
      code: 'lodging',
      name: '숙박업 · 펜션 · 공유숙박',
      valueAddedRate: 0.25,
      deemedType: 'none',
      realEstateSpecial: false
    },
    service_it: {
      code: 'service_it',
      name: '정보통신(IT) · 건설 · 운수 · 일반서비스업',
      valueAddedRate: 0.30,
      deemedType: 'none',
      realEstateSpecial: false
    },
    professional: {
      code: 'professional',
      name: '전문·과학·기술서비스 · 금융보험업',
      valueAddedRate: 0.40,
      deemedType: 'none',
      realEstateSpecial: false
    },
    real_estate: {
      code: 'real_estate',
      name: '부동산임대업 (간이 기준 4,800만 원)',
      valueAddedRate: 0.40,
      deemedType: 'none',
      realEstateSpecial: true
    }
  };

  function toNonNegInt(val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n);
  }

  function splitVatFromGross(grossAmount) {
    const gross = toNonNegInt(grossAmount);
    const supply = Math.round(gross / 1.1);
    const vat = gross - supply;
    return { gross, supply, vat };
  }

  function calcDeemedInputCredit(taxType, industryCode, taxableSupplyBase, exemptAgriPurchase) {
    const purchase = toNonNegInt(exemptAgriPurchase);
    if (purchase <= 0 || taxType === 'simplified') {
      return {
        eligible: false,
        rateLabel: '적용 불가',
        limitRate: 0,
        limitPurchase: 0,
        recognizedPurchase: 0,
        credit: 0,
        note: taxType === 'simplified'
          ? '간이과세자는 의제매입세액공제 적용 불가 (정규증빙 0.5% 공제만 적용)'
          : '면세 농·축·수산물 매입액 없음'
      };
    }

    const ind = INDUSTRIES[industryCode] || INDUSTRIES.retail_ecommerce;
    if (ind.deemedType === 'none') {
      return {
        eligible: false,
        rateLabel: '비대상 업종',
        limitRate: 0,
        limitPurchase: 0,
        recognizedPurchase: 0,
        credit: 0,
        note: '의제매입세액공제는 음식점업·제조업 등 면세 농산물 가공 업종 대상'
      };
    }

    const base = toNonNegInt(taxableSupplyBase);
    let num = 0;
    let den = 100;
    let limitRate = 0.40;

    if (ind.deemedType === 'restaurant') {
      if (taxType === 'corporate') {
        num = 6; den = 106; limitRate = 0.40;
      } else {
        // 개인 음식점업 (2026 우대율: 과표 2억 이하 9/109, 초과 8/108)
        if (base <= 100000000) {
          num = 9; den = 109; limitRate = 0.65;
        } else if (base <= 200000000) {
          num = 9; den = 109; limitRate = 0.60;
        } else {
          num = 8; den = 108; limitRate = 0.50;
        }
      }
    } else if (ind.deemedType === 'manufacturing') {
      if (taxType === 'corporate') {
        num = 2; den = 102; limitRate = 0.40;
      } else {
        num = 4; den = 104;
        limitRate = base <= 200000000 ? 0.55 : 0.50;
      }
    }

    const limitPurchase = Math.floor(base * limitRate);
    const recognizedPurchase = Math.min(purchase, limitPurchase);
    const credit = Math.floor((recognizedPurchase * num) / den);

    return {
      eligible: true,
      rateLabel: num + '/' + den,
      limitRate,
      limitPurchase,
      recognizedPurchase,
      credit,
      note: '과세표준 × ' + Math.round(limitRate * 100) + '% 한도 내 ' + num + '/' + den + ' 공제'
    };
  }

  /**
   * 2026년 2기 확정 부가가치세 계산 (일반/간이/법인)
   */
  function calculateVatReturn(input) {
    const cfg = input || {};
    const taxType = ['general', 'simplified', 'corporate'].includes(cfg.taxType)
      ? cfg.taxType
      : 'general';
    const industry = INDUSTRIES[cfg.industry] || INDUSTRIES.retail_ecommerce;

    // 매출 (공급대가 = 부가세 포함 기준 입력)
    const salesTaxInvoiceGross = toNonNegInt(cfg.salesTaxInvoiceGross);
    const salesCardCashReceiptGross = toNonNegInt(cfg.salesCardCashReceiptGross);
    const salesOtherCashGross = toNonNegInt(cfg.salesOtherCashGross);
    const salesZeroRated = toNonNegInt(cfg.salesZeroRated);

    const taxableSalesGross = salesTaxInvoiceGross + salesCardCashReceiptGross + salesOtherCashGross;
    const totalSalesGross = taxableSalesGross + salesZeroRated;

    // 매입 (공급대가 = 부가세 포함 기준 입력)
    const purchaseTaxInvoiceGross = toNonNegInt(cfg.purchaseTaxInvoiceGross);
    const purchaseCardCashGross = toNonNegInt(cfg.purchaseCardCashGross);
    const purchaseNonDeductibleGross = toNonNegInt(cfg.purchaseNonDeductibleGross);
    const exemptAgriPurchase = toNonNegInt(cfg.exemptAgriPurchase);

    const prevYearSalesGross = toNonNegInt(
      cfg.prevYearSalesGross !== undefined ? cfg.prevYearSalesGross : totalSalesGross
    );
    const usedCardCreditFirstHalf = toNonNegInt(cfg.usedCardCreditFirstHalf);
    const prepaidEstimatedVat = toNonNegInt(cfg.prepaidEstimatedVat);
    const useEFiling = cfg.useEFiling !== false;

    const invSplit = splitVatFromGross(salesTaxInvoiceGross);
    const cardSplit = splitVatFromGross(salesCardCashReceiptGross);
    const otherSplit = splitVatFromGross(salesOtherCashGross);

    const taxableSupplyBase = invSplit.supply + cardSplit.supply + otherSplit.supply;
    const totalSupplyBase = taxableSupplyBase + salesZeroRated;

    const pInvSplit = splitVatFromGross(purchaseTaxInvoiceGross);
    const pCardSplit = splitVatFromGross(purchaseCardCashGross);
    const pNonDedSplit = splitVatFromGross(purchaseNonDeductibleGross);

    const grossDeductiblePurchase = Math.max(
      0,
      purchaseTaxInvoiceGross + purchaseCardCashGross - purchaseNonDeductibleGross
    );

    const warnings = [];
    const actions = [];

    let outputVat = 0;
    let inputVatCredit = 0;
    let deemedCreditObj = calcDeemedInputCredit(taxType, industry.code, taxableSupplyBase, exemptAgriPurchase);
    let cardIssuanceCredit = 0;
    let cardCreditEligible = false;
    let eFilingCreditApplied = 0;
    let isSimplifiedExempt = false;
    let willConvertToGeneral2027 = false;
    let netBeforeCredits = 0;
    let netBeforePrepaid = 0;
    let finalPayableVat = 0;

    if (taxType === 'simplified') {
      // 간이과세자: 공급대가 × 업종별 부가가치율 × 10%
      outputVat = Math.round(taxableSalesGross * industry.valueAddedRate * 0.1);
      // 매입세액공제: 정규증빙(세금계산서·카드·현금영수증) 수취 공제가능 공급대가 × 0.5%
      inputVatCredit = Math.round(grossDeductiblePurchase * 0.005);
      // 간이과세자는 환급 불가 (매입공제가 매출세액 초과해도 0원)
      netBeforeCredits = Math.max(0, outputVat - inputVatCredit);

      // 신용카드 발행세액공제 (개인사업자, 직전연도 10억 이하)
      if (prevYearSalesGross <= CARD_CREDIT_PREV_SALES_CAP && salesCardCashReceiptGross > 0) {
        cardCreditEligible = true;
        const remainingCap = Math.max(0, CARD_CREDIT_ANNUAL_CAP - usedCardCreditFirstHalf);
        const rawCardCredit = Math.floor(salesCardCashReceiptGross * CARD_CREDIT_RATE);
        cardIssuanceCredit = Math.min(rawCardCredit, remainingCap, netBeforeCredits);
      }

      const afterCard = Math.max(0, netBeforeCredits - cardIssuanceCredit);
      eFilingCreditApplied = useEFiling ? Math.min(E_FILING_CREDIT, afterCard) : 0;
      netBeforePrepaid = Math.max(0, afterCard - eFilingCreditApplied);

      // 간이과세 납부의무 면제 판정 (연간 공급대가 4,800만 원 미만)
      if (totalSalesGross < SIMPLIFIED_EXEMPT_THRESHOLD) {
        isSimplifiedExempt = true;
        finalPayableVat = 0;
        warnings.push(
          '연간 공급대가 ' + totalSalesGross.toLocaleString('ko-KR') +
          '원(4,800만 원 미만)으로 부가가치세 납부의무가 면제됩니다. 단, 2027년 1월 25일까지 확정신고는 반드시 완료해야 합니다.'
        );
      } else {
        finalPayableVat = Math.max(0, netBeforePrepaid - prepaidEstimatedVat);
      }

      // 2027.07.01 일반과세 전환 경고
      const convertLimit = industry.realEstateSpecial
        ? SIMPLIFIED_REAL_ESTATE_THRESHOLD
        : SIMPLIFIED_THRESHOLD;
      if (totalSalesGross >= convertLimit) {
        willConvertToGeneral2027 = true;
        warnings.push(
          '2026년 연간 매출이 ' + (convertLimit / 10000).toLocaleString('ko-KR') +
          '만 원 이상이므로 2027년 7월 1일부터 일반과세자로 자동 전환됩니다. 재고매입세액 공제 준비가 필요합니다.'
        );
      }

      if (exemptAgriPurchase > 0) {
        warnings.push('간이과세자는 의제매입세액공제가 적용되지 않습니다(정규증빙 매입 0.5% 공제만 가능).');
      }
      if (outputVat < inputVatCredit) {
        actions.push('매입 비중이 매우 높습니다. 3번 탭에서 일반과세자 전환(환급 가능) 손익을 비교해 보세요.');
      }
    } else {
      // 일반과세자 / 법인사업자
      outputVat = invSplit.vat + cardSplit.vat + otherSplit.vat;
      const rawInputVat = pInvSplit.vat + pCardSplit.vat - pNonDedSplit.vat;
      inputVatCredit = Math.max(0, rawInputVat);

      netBeforeCredits = outputVat - inputVatCredit - deemedCreditObj.credit;

      if (taxType === 'general' && prevYearSalesGross <= CARD_CREDIT_PREV_SALES_CAP && salesCardCashReceiptGross > 0) {
        cardCreditEligible = true;
        if (netBeforeCredits > 0) {
          const remainingCap = Math.max(0, CARD_CREDIT_ANNUAL_CAP - usedCardCreditFirstHalf);
          const rawCardCredit = Math.floor(salesCardCashReceiptGross * CARD_CREDIT_RATE);
          cardIssuanceCredit = Math.min(rawCardCredit, remainingCap, netBeforeCredits);
        }
      } else if (taxType === 'corporate' && salesCardCashReceiptGross > 0) {
        actions.push('법인사업자는 신용카드·현금영수증 발행세액공제(1.3%) 대상에서 제외됩니다.');
      } else if (taxType === 'general' && prevYearSalesGross > CARD_CREDIT_PREV_SALES_CAP) {
        warnings.push('직전연도 공급대가 10억 원 초과 개인사업자는 신용카드 발행세액공제 적용이 제외됩니다.');
      }

      const afterCard = netBeforeCredits - cardIssuanceCredit;
      eFilingCreditApplied = (useEFiling && afterCard > 0) ? Math.min(E_FILING_CREDIT, afterCard) : 0;
      netBeforePrepaid = afterCard - eFilingCreditApplied;
      finalPayableVat = netBeforePrepaid - prepaidEstimatedVat;
    }

    if (salesOtherCashGross > 0) {
      actions.push('기타(현금·계좌이체·오픈마켓 PG 미집계분) 매출은 홈택스 [4] 기타(정규영수증 외) 란에 누락 없이 기재하세요.');
    }
    if (finalPayableVat < 0) {
      actions.push('환급세액(' + Math.abs(finalPayableVat).toLocaleString('ko-KR') + '원)이 발생합니다. 홈택스에 본인 명의 환급계좌를 반드시 입력하고, 일반환급은 신고마감 후 30일 이내 입금됩니다.');
    }

    const effectiveRatePct = totalSalesGross > 0
      ? Number(((Math.max(0, finalPayableVat) / totalSalesGross) * 100).toFixed(2))
      : 0;

    return {
      taxType,
      industry,
      periodLabel: taxType === 'simplified'
        ? '2026.01.01 ~ 2026.12.31 (1년 전체)'
        : (taxType === 'corporate' ? '2026.10.01 ~ 2026.12.31 (법인 2기 확정)' : '2026.07.01 ~ 2026.12.31 (개인 일반 2기 확정)'),
      deadline: '2027년 1월 25일(월)',
      sales: {
        taxInvoiceGross: salesTaxInvoiceGross,
        taxInvoiceSupply: invSplit.supply,
        taxInvoiceVat: invSplit.vat,
        cardCashGross: salesCardCashReceiptGross,
        cardCashSupply: cardSplit.supply,
        cardCashVat: cardSplit.vat,
        otherCashGross: salesOtherCashGross,
        otherCashSupply: otherSplit.supply,
        otherCashVat: otherSplit.vat,
        zeroRated: salesZeroRated,
        taxableSalesGross,
        totalSalesGross,
        taxableSupplyBase,
        totalSupplyBase
      },
      purchases: {
        taxInvoiceGross: purchaseTaxInvoiceGross,
        taxInvoiceSupply: pInvSplit.supply,
        taxInvoiceVat: pInvSplit.vat,
        cardCashGross: purchaseCardCashGross,
        cardCashSupply: pCardSplit.supply,
        cardCashVat: pCardSplit.vat,
        nonDeductibleGross: purchaseNonDeductibleGross,
        nonDeductibleVat: pNonDedSplit.vat,
        grossDeductiblePurchase,
        exemptAgriPurchase
      },
      outputVat,
      inputVatCredit,
      deemedCredit: deemedCreditObj,
      cardCreditEligible,
      cardIssuanceCredit,
      eFilingCreditApplied,
      prepaidEstimatedVat,
      netBeforeCredits,
      netBeforePrepaid,
      finalPayableVat,
      isRefund: finalPayableVat < 0,
      isSimplifiedExempt,
      willConvertToGeneral2027,
      effectiveRatePct,
      hometaxBoxes: {
        box1_taxInvoiceSupply: invSplit.supply,
        box1_taxInvoiceVat: invSplit.vat,
        box3_cardCashSupply: cardSplit.supply,
        box3_cardCashVat: cardSplit.vat,
        box4_otherSupply: otherSplit.supply,
        box4_otherVat: otherSplit.vat,
        box5_zeroRated: salesZeroRated,
        box10_purchaseTaxInvoiceSupply: pInvSplit.supply,
        box10_purchaseTaxInvoiceVat: pInvSplit.vat,
        box14_otherDeductibleCardSupply: pCardSplit.supply,
        box14_otherDeductibleCardVat: pCardSplit.vat,
        box16_nonDeductibleVat: pNonDedSplit.vat,
        box19_cardIssuanceCredit: cardIssuanceCredit,
        box21_prepaidVat: prepaidEstimatedVat
      },
      warnings,
      actions
    };
  }

  /**
   * 멀티채널 오픈마켓·배달앱 매출 합산 & 중복검증 (Tab 2)
   */
  function aggregateSellerChannels(channels) {
    const list = Array.isArray(channels) ? channels : [];
    const totals = {
      cardPgGross: 0,
      cashReceiptGross: 0,
      taxInvoiceGross: 0,
      otherCashGross: 0,
      platformFeeGross: 0,
      totalSalesGross: 0
    };
    const channelSummaries = [];
    const warnings = [];

    list.forEach(function (ch) {
      const name = String(ch.name || '채널').trim();
      const cardPg = toNonNegInt(ch.cardPgGross);
      const cashRec = toNonNegInt(ch.cashReceiptGross);
      const taxInv = toNonNegInt(ch.taxInvoiceGross);
      const other = toNonNegInt(ch.otherCashGross);
      const fee = toNonNegInt(ch.platformFeeGross);
      const chTotal = cardPg + cashRec + taxInv + other;

      totals.cardPgGross += cardPg;
      totals.cashReceiptGross += cashRec;
      totals.taxInvoiceGross += taxInv;
      totals.otherCashGross += other;
      totals.platformFeeGross += fee;
      totals.totalSalesGross += chTotal;

      if (chTotal > 0 && fee === 0 && /스마트스토어|쿠팡|11번가|G마켓|옥션|배달|배민|요기요|이츠/.test(name)) {
        warnings.push(name + ': 매출은 입력되었으나 플랫폼 수수료(매입세금계산서)가 0원입니다. 셀러센터에서 수수료 세금계산서를 누락하면 부가세를 과다 납부할 수 있습니다.');
      }
      if (cardPg > 0 && taxInv > 0 && /스마트스토어|쿠팡|배달|배민|POS/.test(name)) {
        warnings.push(name + ': 카드/PG 매출과 세금계산서 매출이 동시에 입력되었습니다. 카드결제분에 세금계산서를 이중 발행하지 않았는지 확인하세요.');
      }

      channelSummaries.push({
        name,
        cardPgGross: cardPg,
        cashReceiptGross: cashRec,
        taxInvoiceGross: taxInv,
        otherCashGross: other,
        platformFeeGross: fee,
        totalSalesGross: chTotal,
        feeRatioPct: chTotal > 0 ? Number(((fee / chTotal) * 100).toFixed(1)) : 0
      });
    });

    const hometaxCardAndCashReceiptGross = totals.cardPgGross + totals.cashReceiptGross;
    return {
      channels: channelSummaries,
      totals,
      mappedForReturn: {
        salesTaxInvoiceGross: totals.taxInvoiceGross,
        salesCardCashReceiptGross: hometaxCardAndCashReceiptGross,
        salesOtherCashGross: totals.otherCashGross,
        purchaseTaxInvoiceGross: totals.platformFeeGross
      },
      warnings
    };
  }

  /**
   * 일반과세자 vs 간이과세자 전환 손익 & 손익분기 매입률 시뮬레이터 (Tab 3)
   */
  function compareGeneralVsSimplified(params) {
    const p = params || {};
    const annualSalesGross = toNonNegInt(p.annualSalesGross);
    const purchaseRatioPct = Math.max(0, Math.min(150, Number(p.purchaseRatioPct) || 0));
    const cardSharePct = Math.max(0, Math.min(100, Number(p.cardSharePct) || 0));
    const industryCode = p.industry && INDUSTRIES[p.industry] ? p.industry : 'retail_ecommerce';
    const industry = INDUSTRIES[industryCode];

    const annualPurchaseGross = Math.round(annualSalesGross * (purchaseRatioPct / 100));
    const cardSalesGross = Math.round(annualSalesGross * (cardSharePct / 100));
    const otherSalesGross = Math.max(0, annualSalesGross - cardSalesGross);

    const simplified = calculateVatReturn({
      taxType: 'simplified',
      industry: industryCode,
      salesCardCashReceiptGross: cardSalesGross,
      salesOtherCashGross: otherSalesGross,
      purchaseTaxInvoiceGross: annualPurchaseGross,
      prevYearSalesGross: annualSalesGross,
      useEFiling: true
    });

    const general = calculateVatReturn({
      taxType: 'general',
      industry: industryCode,
      salesCardCashReceiptGross: cardSalesGross,
      salesOtherCashGross: otherSalesGross,
      purchaseTaxInvoiceGross: annualPurchaseGross,
      prevYearSalesGross: annualSalesGross,
      useEFiling: true
    });

    // 이론 손익분기 매입률 (카드공제·면제 제외 기본세액 기준):
    // 일반 = G/11 * (1 - r), 간이 = G * (0.1 * v - 0.005 * r)
    // (1/11 - 0.1*v) = r * (1/11 - 0.005) => r = (1/11 - 0.1*v) / (1/11 - 0.005)
    const vatFactor = 1 / 11;
    const breakevenRatio = ((vatFactor - 0.1 * industry.valueAddedRate) / (vatFactor - 0.005)) * 100;
    const breakevenPurchaseRatioPct = Number(Math.max(0, Math.min(100, breakevenRatio)).toFixed(1));

    const diff = general.finalPayableVat - simplified.finalPayableVat;
    let recommendation = '';
    if (annualSalesGross >= (industry.realEstateSpecial ? SIMPLIFIED_REAL_ESTATE_THRESHOLD : SIMPLIFIED_THRESHOLD)) {
      recommendation = '연 매출이 간이과세 기준을 초과하여 2027년 7월 일반과세 전환 대상입니다. 매입 세금계산서와 재고매입세액을 빠짐없이 챙기세요.';
    } else if (diff < 0) {
      recommendation = '매입 비중이 높아 일반과세자가 연 ' + Math.abs(diff).toLocaleString('ko-KR') + '원 더 유리합니다 (간이과세 포기 또는 일반유지 검토).';
    } else if (diff > 0) {
      recommendation = '간이과세자가 연 ' + diff.toLocaleString('ko-KR') + '원 더 유리합니다.';
    } else {
      recommendation = '일반과세자와 간이과세자의 예상 부가세 부담이 동일합니다.';
    }

    const brackets = [30000000, 47000000, 60000000, 80000000, 100000000, 110000000, 150000000];
    const bracketTable = brackets.map(function (rev) {
      const pGross = Math.round(rev * (purchaseRatioPct / 100));
      const cGross = Math.round(rev * (cardSharePct / 100));
      const oGross = Math.max(0, rev - cGross);
      const sRes = calculateVatReturn({
        taxType: 'simplified',
        industry: industryCode,
        salesCardCashReceiptGross: cGross,
        salesOtherCashGross: oGross,
        purchaseTaxInvoiceGross: pGross,
        prevYearSalesGross: rev,
        useEFiling: true
      });
      const gRes = calculateVatReturn({
        taxType: 'general',
        industry: industryCode,
        salesCardCashReceiptGross: cGross,
        salesOtherCashGross: oGross,
        purchaseTaxInvoiceGross: pGross,
        prevYearSalesGross: rev,
        useEFiling: true
      });
      const limit = industry.realEstateSpecial ? SIMPLIFIED_REAL_ESTATE_THRESHOLD : SIMPLIFIED_THRESHOLD;
      return {
        annualSalesGross: rev,
        simplifiedVat: sRes.finalPayableVat,
        generalVat: gRes.finalPayableVat,
        simplifiedExempt: sRes.isSimplifiedExempt,
        exceedsSimplifiedLimit: rev >= limit,
        betterOption: rev >= limit
          ? '일반전환 필수'
          : (gRes.finalPayableVat < sRes.finalPayableVat ? '일반 유리' : '간이 유리')
      };
    });

    return {
      industry,
      annualSalesGross,
      purchaseRatioPct,
      cardSharePct,
      annualPurchaseGross,
      simplified,
      general,
      savingsWithSimplified: diff,
      breakevenPurchaseRatioPct,
      recommendation,
      bracketTable
    };
  }

  /**
   * 대량 CSV 매입·매출 일괄 검증 & 불공제 자동 탐지 (Tab 4)
   */
  const NON_DEDUCTIBLE_RULES = [
    { pattern: /접대|경조|축의|조의|화환|선물세트|거래처\s*식대|룸살롱|유흥/i, reason: '접대비·업무추진비 관련 매입세액 불공제' },
    { pattern: /승용차|렌터카|주유|하이패스|주차|세차|대리운전/i, reason: '비영업용 소형승용차(개별소비세 과세) 유지·임차 불공제 의심 (경차·9인승↑·화물차는 공제 가능)' },
    { pattern: /면세|농산물|수산물|축산물|도서|병원|의원|약국|교육|학원/i, reason: '면세 품목(부가세 0원) — 일반 매입세액 불공제 (음식점·제조업은 의제매입 별도 검토)' },
    { pattern: /항공|비행기|택시|KTX|SRT|고속버스|기차|전철/i, reason: '여객운송업(항공·택시·철도) 신용카드 매입세액 불공제' },
    { pattern: /간이영수증|미등록|개인|가사|미용실|목욕|사우나/i, reason: '정규증빙 미비(간이영수증) 또는 사업 무관 개인경비 불공제' }
  ];

  function parseCsvLine(line) {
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

  function analyzeVatCsv(csvText) {
    const raw = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!raw) {
      return {
        rows: [],
        summary: {
          rowCount: 0,
          salesGross: 0,
          salesVat: 0,
          deductiblePurchaseGross: 0,
          deductiblePurchaseVat: 0,
          nonDeductiblePurchaseGross: 0,
          nonDeductiblePurchaseVat: 0,
          estimatedGeneralVat: 0,
          flaggedCount: 0
        }
      };
    }

    const lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    const rows = [];
    let salesGross = 0;
    let salesVat = 0;
    let deductiblePurchaseGross = 0;
    let deductiblePurchaseVat = 0;
    let nonDeductiblePurchaseGross = 0;
    let nonDeductiblePurchaseVat = 0;
    let flaggedCount = 0;

    lines.forEach(function (line, idx) {
      const cols = parseCsvLine(line);
      if (idx === 0 && /구분|유형|거래처|공급대가|금액/.test(cols.join(' '))) {
        return; // skip header
      }
      if (cols.length < 4) return;

      const typeRaw = cols[0] || '';
      const evidence = cols[1] || '세금계산서';
      const partner = cols[2] || '-';
      const memo = cols[3] || '';
      const amountRaw = (cols[4] !== undefined ? cols[4] : cols[3]).replace(/[^0-9.-]/g, '');
      const gross = toNonNegInt(amountRaw);
      if (gross <= 0) return;

      const isSale = /매출|판매|수입/.test(typeRaw);
      const split = splitVatFromGross(gross);

      let deductible = true;
      let statusLabel = isSale ? '과세매출' : '매입공제';
      let reason = isSale ? '매출세액 합산' : '공제 가능';

      if (!isSale) {
        const searchStr = evidence + ' ' + partner + ' ' + memo;
        for (let r = 0; r < NON_DEDUCTIBLE_RULES.length; r++) {
          if (NON_DEDUCTIBLE_RULES[r].pattern.test(searchStr)) {
            deductible = false;
            statusLabel = '불공제 주의';
            reason = NON_DEDUCTIBLE_RULES[r].reason;
            flaggedCount++;
            break;
          }
        }
      }

      if (isSale) {
        salesGross += gross;
        salesVat += split.vat;
      } else if (deductible) {
        deductiblePurchaseGross += gross;
        deductiblePurchaseVat += split.vat;
      } else {
        nonDeductiblePurchaseGross += gross;
        nonDeductiblePurchaseVat += split.vat;
      }

      rows.push({
        kind: isSale ? '매출' : '매입',
        evidence,
        partner,
        memo,
        gross,
        supply: split.supply,
        vat: split.vat,
        deductible,
        statusLabel,
        reason
      });
    });

    return {
      rows,
      summary: {
        rowCount: rows.length,
        salesGross,
        salesVat,
        deductiblePurchaseGross,
        deductiblePurchaseVat,
        nonDeductiblePurchaseGross,
        nonDeductiblePurchaseVat,
        estimatedGeneralVat: salesVat - deductiblePurchaseVat,
        flaggedCount
      }
    };
  }

  /**
   * 부가가치세 가산세 계산기 (무신고·과소신고·납부지연)
   */
  function calculateVatPenalty(params) {
    const p = params || {};
    const unpaidTax = toNonNegInt(p.unpaidTax);
    const delayDays = toNonNegInt(p.delayDays);
    const penaltyType = p.penaltyType === 'underreport' ? 'underreport' : 'nonfiling';

    let baseRate = penaltyType === 'nonfiling' ? 0.20 : 0.10;
    let reductionRate = 0;
    let reductionLabel = '감면 없음';

    if (penaltyType === 'nonfiling') {
      if (delayDays > 0 && delayDays <= 30) {
        reductionRate = 0.50;
        reductionLabel = '기한 후 1개월 이내 신고 50% 감면';
      } else if (delayDays <= 90) {
        reductionRate = 0.30;
        reductionLabel = '기한 후 3개월 이내 신고 30% 감면';
      } else if (delayDays <= 180) {
        reductionRate = 0.20;
        reductionLabel = '기한 후 6개월 이내 신고 20% 감면';
      }
    } else {
      if (delayDays > 0 && delayDays <= 30) {
        reductionRate = 0.90;
        reductionLabel = '수정신고 1개월 이내 90% 감면';
      } else if (delayDays <= 90) {
        reductionRate = 0.75;
        reductionLabel = '수정신고 3개월 이내 75% 감면';
      } else if (delayDays <= 180) {
        reductionRate = 0.50;
        reductionLabel = '수정신고 6개월 이내 50% 감면';
      }
    }

    const reportPenaltyRaw = Math.floor(unpaidTax * baseRate);
    const reportPenalty = Math.floor(reportPenaltyRaw * (1 - reductionRate));
    const latePaymentPenalty = Math.floor(unpaidTax * delayDays * DAILY_LATE_PENALTY_RATE);
    const totalPenalty = reportPenalty + latePaymentPenalty;

    return {
      unpaidTax,
      delayDays,
      penaltyType,
      baseRatePct: Math.round(baseRate * 100),
      reductionRatePct: Math.round(reductionRate * 100),
      reductionLabel,
      reportPenalty,
      latePaymentPenalty,
      totalPenalty,
      totalDue: unpaidTax + totalPenalty
    };
  }

  return {
    CONSTANTS: {
      SIMPLIFIED_THRESHOLD,
      SIMPLIFIED_EXEMPT_THRESHOLD,
      SIMPLIFIED_REAL_ESTATE_THRESHOLD,
      CARD_CREDIT_RATE,
      CARD_CREDIT_ANNUAL_CAP,
      CARD_CREDIT_PREV_SALES_CAP,
      E_FILING_CREDIT,
      DAILY_LATE_PENALTY_RATE
    },
    INDUSTRIES,
    splitVatFromGross,
    calcDeemedInputCredit,
    calculateVatReturn,
    aggregateSellerChannels,
    compareGeneralVsSimplified,
    analyzeVatCsv,
    calculateVatPenalty
  };
}));
