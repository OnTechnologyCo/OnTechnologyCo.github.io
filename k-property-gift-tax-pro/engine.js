/**
 * K-Property & Gift/Inheritance Tax Pro (2026 Korean Tax Law Engine)
 * 100% pure deterministic functions for Browser + Node.js unit tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KPropertyTaxEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WON = 1;
  const MAN = 10000;
  const EOK = 100000000;

  // 2026 종합·양도소득세 8단계 누진세율표 (과세표준 기준, 원)
  const INCOME_TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0 },
    { limit: 50000000, rate: 0.15, deduction: 1260000 },
    { limit: 88000000, rate: 0.24, deduction: 5760000 },
    { limit: 150000000, rate: 0.35, deduction: 15440000 },
    { limit: 300000000, rate: 0.38, deduction: 19940000 },
    { limit: 500000000, rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity, rate: 0.45, deduction: 65940000 },
  ];

  // 2026 증여세·상속세 5단계 누진세율표 (과세표준 기준, 원)
  const GIFT_INHERIT_BRACKETS = [
    { limit: 100000000, rate: 0.10, deduction: 0 },
    { limit: 500000000, rate: 0.20, deduction: 10000000 },
    { limit: 1000000000, rate: 0.30, deduction: 60000000 },
    { limit: 3000000000, rate: 0.40, deduction: 160000000 },
    { limit: Infinity, rate: 0.50, deduction: 460000000 },
  ];

  const GIFT_DEDUCTIONS = {
    spouse: 600000000,
    adult_child: 50000000,
    minor_child: 20000000,
    ascendant: 50000000,
    relative: 10000000,
    other: 0,
  };

  function toNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function roundWon(v) {
    return Math.max(0, Math.round(toNum(v, 0)));
  }

  function calcProgressiveTax(taxBase, brackets, extraRate = 0) {
    const base = Math.max(0, toNum(taxBase, 0));
    if (base <= 0) {
      return { tax: 0, marginalRate: 0, deduction: 0 };
    }
    const b = brackets.find((row) => base <= row.limit) || brackets[brackets.length - 1];
    const effectiveRate = b.rate + extraRate;
    const tax = Math.max(0, Math.round(base * effectiveRate - b.deduction));
    return {
      tax,
      marginalRate: effectiveRate,
      baseRate: b.rate,
      deduction: b.deduction,
    };
  }

  /**
   * 1. 취득세 & 부대비용 계산기 (2026 지방세법)
   * @param {Object} input
   *   - price: 취득가액 (원)
   *   - propertyType: 'house' | 'non_house' | 'farmland'
   *   - houseCountAfter: 취득 후 세대 주택 수 (1, 2, 3, 4)
   *   - isAdjustedArea: 조정대상지역 여부 (boolean)
   *   - isCorporate: 법인 취득 여부 (boolean)
   *   - areaOver85: 전용면적 85㎡ 초과 여부 (boolean)
   *   - benefitType: 'none' | 'first_time' | 'newborn'
   *   - bondDiscountRate: 국민주택채권 할인율 (%, default 12)
   */
  function calculateAcquisitionTax(input = {}) {
    const price = Math.max(0, toNum(input.price, 0));
    const propertyType = input.propertyType || 'house';
    const houseCountAfter = clamp(Math.floor(toNum(input.houseCountAfter, 1)), 1, 10);
    const isAdjustedArea = Boolean(input.isAdjustedArea);
    const isCorporate = Boolean(input.isCorporate);
    const areaOver85 = Boolean(input.areaOver85);
    const benefitType = input.benefitType || 'none';
    const bondDiscountRate = clamp(toNum(input.bondDiscountRate, 12), 0, 40) / 100;

    let acqRate = 0.01;
    let eduRate = 0.001;
    let ruralRate = 0;
    let regimeLabel = '1주택 일반세율';

    if (propertyType === 'non_house') {
      acqRate = 0.04;
      eduRate = 0.004;
      ruralRate = 0.002;
      regimeLabel = '비주택(상가·오피스텔·토지) 4.6%';
    } else if (propertyType === 'farmland') {
      acqRate = 0.03;
      eduRate = 0.002;
      ruralRate = 0.002;
      regimeLabel = '농지 유상취득 3.4%';
    } else {
      // 주택 유상취득
      const isHeavy12 =
        isCorporate ||
        (isAdjustedArea && houseCountAfter >= 3) ||
        (!isAdjustedArea && houseCountAfter >= 4);
      const isHeavy8 =
        !isHeavy12 &&
        ((isAdjustedArea && houseCountAfter === 2) ||
          (!isAdjustedArea && houseCountAfter === 3));

      if (isHeavy12) {
        acqRate = 0.12;
        eduRate = 0.004;
        ruralRate = areaOver85 ? 0.01 : 0.006;
        regimeLabel = isCorporate ? '법인 주택 중과 (12%)' : '다주택 중과 12% 구간';
      } else if (isHeavy8) {
        acqRate = 0.08;
        eduRate = 0.004;
        ruralRate = areaOver85 ? 0.006 : 0.004;
        regimeLabel = '다주택 중과 8% 구간';
      } else {
        // 1주택 또는 비조정 2주택 일반세율
        if (price <= 6 * EOK) {
          acqRate = 0.01;
        } else if (price <= 9 * EOK) {
          // 지방세법 제11조: (취득가액(억) * 2/3 - 3) % (소수점 4자리 반올림)
          const rawPct = (price / EOK) * (2 / 3) - 3;
          acqRate = Math.round(rawPct * 100) / 10000;
        } else {
          acqRate = 0.03;
        }
        eduRate = Math.round(acqRate * 0.1 * 100000) / 100000;
        ruralRate = areaOver85 ? 0.002 : 0;
        regimeLabel =
          houseCountAfter === 1
            ? '1주택 일반세율 (1%~3%)'
            : '비조정 2주택 일반세율 (1%~3%)';
      }
    }

    const rawAcqTax = roundWon(price * acqRate);
    let benefitCap = 0;
    let benefitApplied = 0;
    let benefitNote = '감면 미적용';

    if (propertyType === 'house' && !isCorporate && houseCountAfter === 1) {
      if (benefitType === 'first_time' && price <= 12 * EOK) {
        benefitCap = 2000000;
        benefitApplied = Math.min(rawAcqTax, benefitCap);
        benefitNote = '생애최초 주택 취득세 감면 (최대 200만원)';
      } else if (benefitType === 'newborn' && price <= 12 * EOK) {
        benefitCap = 5000000;
        benefitApplied = Math.min(rawAcqTax, benefitCap);
        benefitNote = '출산·양육 주택 취득세 감면 (최대 500만원)';
      } else if (benefitType !== 'none' && price > 12 * EOK) {
        benefitNote = '취득가액 12억원 초과로 감면 대상 제외';
      }
    }

    const acquisitionTax = Math.max(0, rawAcqTax - benefitApplied);
    // 지방교육세는 감면 비율만큼 연동 경감 (일반 구간 기준)
    const eduTaxRaw = roundWon(price * eduRate);
    const eduReduction =
      rawAcqTax > 0 ? Math.round((eduTaxRaw * benefitApplied) / rawAcqTax) : 0;
    const localEduTax = Math.max(0, eduTaxRaw - eduReduction);
    const ruralSpecialTax = roundWon(price * ruralRate);
    const totalTax = acquisitionTax + localEduTax + ruralSpecialTax;

    // 부대비용 추정: 인지세, 국민주택채권 할인비용(시가표준액=매매가의 70% 가정), 법무사 보수
    let stampTax = 0;
    if (price > 10 * EOK) stampTax = 350000;
    else if (price > 1 * EOK) stampTax = 150000;
    else if (price > 5000 * MAN) stampTax = 70000;
    else if (price > 3000 * MAN) stampTax = 40000;
    else if (price > 1000 * MAN) stampTax = 20000;

    // 국민주택채권 매입율(시가표준액 70% 추정 기준, 6억 이상 3.1%, 2.6억~6억 2.6%, 1.6억~2.6억 2.3%, 1억~1.6억 2.1%, 미만 1.8%)
    const estOfficialPrice = price * 0.7;
    let bondRate = 0.018;
    if (estOfficialPrice >= 6 * EOK) bondRate = 0.031;
    else if (estOfficialPrice >= 2.6 * EOK) bondRate = 0.026;
    else if (estOfficialPrice >= 1.6 * EOK) bondRate = 0.023;
    else if (estOfficialPrice >= 1 * EOK) bondRate = 0.021;
    const bondPurchaseAmount = roundWon(estOfficialPrice * bondRate);
    const estBondDiscountCost = roundWon(bondPurchaseAmount * bondDiscountRate);

    // 법무사 보수 + 등기수수료 대략 추정
    const estLawyerFee =
      price > 0
        ? roundWon(250000 + Math.min(price, 10 * EOK) * 0.0008 + Math.max(0, price - 10 * EOK) * 0.0005)
        : 0;
    const totalExtraCosts = stampTax + estBondDiscountCost + estLawyerFee;
    const totalCashNeeded = price + totalTax + totalExtraCosts;

    return {
      price,
      regimeLabel,
      acqRate,
      eduRate,
      ruralRate,
      combinedTaxRate: price > 0 ? totalTax / price : 0,
      rawAcqTax,
      benefitApplied,
      benefitNote,
      acquisitionTax,
      localEduTax,
      ruralSpecialTax,
      totalTax,
      stampTax,
      bondPurchaseAmount,
      estBondDiscountCost,
      estLawyerFee,
      totalExtraCosts,
      totalCashNeeded,
    };
  }

  /**
   * 2. 양도소득세 계산기 (2026 소득세법)
   * @param {Object} input
   *   - salePrice: 양도가액 (원)
   *   - buyPrice: 취득가액 (원)
   *   - expenses: 필요경비 (원: 취득세, 중개보수, 자본적지출)
   *   - propertyType: 'house' | 'non_house'
   *   - isOneHouseExempt: 1세대 1주택 비과세 요건 충족 여부 (보유2년+조정거주2년)
   *   - holdYears: 보유기간 (년, 소수 가능)
   *   - liveYears: 거주기간 (년, 소수 가능)
   *   - houseCount: 보유 주택 수 (1, 2, 3+)
   *   - applyHeavyTax: 다주택 중과 적용 여부 (false = 중과유예 기본세율, true = +20%p/+30%p 중과)
   *   - applyBasicDeduction: 기본공제 250만원 적용 여부 (default true)
   */
  function calculateCapitalGainsTax(input = {}) {
    const salePrice = Math.max(0, toNum(input.salePrice, 0));
    const buyPrice = Math.max(0, toNum(input.buyPrice, 0));
    const expenses = Math.max(0, toNum(input.expenses, 0));
    const propertyType = input.propertyType || 'house';
    const isOneHouseExempt = Boolean(input.isOneHouseExempt) && propertyType === 'house';
    const holdYears = Math.max(0, toNum(input.holdYears, 0));
    const liveYears = Math.max(0, toNum(input.liveYears, 0));
    const houseCount = clamp(Math.floor(toNum(input.houseCount, 1)), 1, 10);
    const applyHeavyTax = Boolean(input.applyHeavyTax) && propertyType === 'house' && houseCount >= 2;
    const applyBasicDeduction = input.applyBasicDeduction !== false;

    const totalGain = Math.max(0, salePrice - buyPrice - expenses);

    // 1세대 1주택 비과세 (12억원 초과분 안분 과세)
    let taxableGain = totalGain;
    let exemptGain = 0;
    let exemptNote = '일반 과세';

    if (isOneHouseExempt && holdYears >= 2) {
      if (salePrice <= 12 * EOK) {
        taxableGain = 0;
        exemptGain = totalGain;
        exemptNote = '1세대 1주택 12억 이하 전액 비과세';
      } else if (salePrice > 0) {
        const taxableRatio = (salePrice - 12 * EOK) / salePrice;
        taxableGain = roundWon(totalGain * taxableRatio);
        exemptGain = Math.max(0, totalGain - taxableGain);
        exemptNote = `1세대 1주택 고가주택 안분과세 (과세비율 ${(taxableRatio * 100).toFixed(2)}%)`;
      }
    }

    // 장기보유특별공제율 산정
    let lthRate = 0;
    const fullHoldYears = Math.floor(holdYears);
    const fullLiveYears = Math.floor(liveYears);

    if (!applyHeavyTax && fullHoldYears >= 3 && taxableGain > 0) {
      if (isOneHouseExempt && fullLiveYears >= 2) {
        // 1주택: 보유 연 4% (최대 40%, 3년=12%..10년=40%) + 거주 연 4% (최대 40%, 2년=8%..10년=40%)
        const holdPct = Math.min(10, fullHoldYears) * 0.04;
        const livePct = Math.min(10, fullLiveYears) * 0.04;
        lthRate = Math.min(0.8, holdPct + livePct);
      } else {
        // 일반: 연 2% (3년=6% .. 15년=30%)
        lthRate = Math.min(0.3, fullHoldYears * 0.02);
      }
    }

    const lthDeduction = roundWon(taxableGain * lthRate);
    const incomeAmount = Math.max(0, taxableGain - lthDeduction);
    const basicDeduction = incomeAmount > 0 && applyBasicDeduction ? Math.min(incomeAmount, 2500000) : 0;
    const taxBase = Math.max(0, incomeAmount - basicDeduction);

    // 세율 계산 (단기양도 vs 중과 vs 일반 8단계 누진)
    let nationalTax = 0;
    let appliedRateLabel = '기본 8단계 누진세율';
    let marginalRate = 0;

    if (taxBase <= 0) {
      nationalTax = 0;
      appliedRateLabel = isOneHouseExempt && salePrice <= 12 * EOK ? '비과세 (0%)' : '과세표준 0원';
    } else if (holdYears < 1) {
      const shortRate = propertyType === 'house' ? 0.70 : 0.50;
      nationalTax = roundWon(taxBase * shortRate);
      marginalRate = shortRate;
      appliedRateLabel = `1년 미만 단기양도 (${Math.round(shortRate * 100)}%)`;
    } else if (holdYears < 2) {
      const shortRate = propertyType === 'house' ? 0.60 : 0.40;
      nationalTax = roundWon(taxBase * shortRate);
      marginalRate = shortRate;
      appliedRateLabel = `1~2년 미만 단기양도 (${Math.round(shortRate * 100)}%)`;
    } else {
      const extraRate = applyHeavyTax ? (houseCount === 2 ? 0.20 : 0.30) : 0;
      const prog = calcProgressiveTax(taxBase, INCOME_TAX_BRACKETS, extraRate);
      nationalTax = prog.tax;
      marginalRate = prog.marginalRate;
      appliedRateLabel = applyHeavyTax
        ? `다주택 중과 (+${Math.round(extraRate * 100)}%p, 최고 ${Math.round(marginalRate * 100)}%, 장특배제)`
        : `기본 누진세율 (구간 ${Math.round(marginalRate * 100)}%)`;
    }

    const localIncomeTax = roundWon(nationalTax * 0.1);
    const totalTax = nationalTax + localIncomeTax;
    const netProfitAfterTax = Math.max(0, totalGain - totalTax);
    const effectiveRate = totalGain > 0 ? totalTax / totalGain : 0;

    return {
      salePrice,
      buyPrice,
      expenses,
      totalGain,
      exemptGain,
      taxableGain,
      exemptNote,
      lthRate,
      lthDeduction,
      incomeAmount,
      basicDeduction,
      taxBase,
      appliedRateLabel,
      marginalRate,
      nationalTax,
      localIncomeTax,
      totalTax,
      netProfitAfterTax,
      effectiveRate,
    };
  }

  /**
   * 3. 증여세 계산기 (2026 상증세법 — 혼인·출산 1억 추가공제 & 세대생략 할증 포함)
   * @param {Object} input
   *   - giftAmount: 이번 증여재산가액 (원)
   *   - relationship: 'spouse' | 'adult_child' | 'minor_child' | 'ascendant' | 'relative' | 'other'
   *   - marriageBirthDeduction: 혼인·출산 증여재산 추가공제 (원, 최대 1억, 직계존속->직계비속)
   *   - priorGifts10y: 10년 이내 동일인 사전증여 합산액 (원)
   *   - priorTaxPaid: 사전증여 기납부 증여세액 (원)
   *   - skipGeneration: 세대생략 증여(조부모->손자녀) 여부 (boolean)
   *   - applyReportCredit: 자진신고 세액공제 3% 적용 여부 (default true)
   */
  function calculateGiftTax(input = {}) {
    const giftAmount = Math.max(0, toNum(input.giftAmount, 0));
    const relationship = input.relationship || 'adult_child';
    const priorGifts10y = Math.max(0, toNum(input.priorGifts10y, 0));
    const priorTaxPaid = Math.max(0, toNum(input.priorTaxPaid, 0));
    const skipGeneration = Boolean(input.skipGeneration);
    const applyReportCredit = input.applyReportCredit !== false;

    const baseDeduction = GIFT_DEDUCTIONS[relationship] ?? 0;
    const eligibleMarriageBirth = relationship === 'adult_child' || relationship === 'minor_child';
    const marriageBirthDeduction = eligibleMarriageBirth
      ? clamp(toNum(input.marriageBirthDeduction, 0), 0, 100000000)
      : 0;

    const totalTaxableAssets = giftAmount + priorGifts10y;
    const totalDeduction = Math.min(totalTaxableAssets, baseDeduction + marriageBirthDeduction);
    const taxBase = Math.max(0, totalTaxableAssets - totalDeduction);

    const prog = calcProgressiveTax(taxBase, GIFT_INHERIT_BRACKETS, 0);
    const calculatedTax = prog.tax;

    // 세대생략 할증: 기본 30%, 미성년자 + 과세가액 20억 초과 시 40%
    let skipRate = 0;
    if (skipGeneration && calculatedTax > 0) {
      skipRate = relationship === 'minor_child' && totalTaxableAssets > 20 * EOK ? 0.40 : 0.30;
    }
    const skipSurcharge = roundWon(calculatedTax * skipRate);
    const grossTax = calculatedTax + skipSurcharge;

    // 신고세액공제 3% (기납부세액 차감 전 산출세액 기준 간이 반영 — 실제는 산출세액에서 기납부세액 공제 후 3%)
    const afterPriorTax = Math.max(0, grossTax - priorTaxPaid);
    const reportCredit = applyReportCredit ? roundWon(afterPriorTax * 0.03) : 0;
    const finalTax = Math.max(0, afterPriorTax - reportCredit);
    const effectiveRate = giftAmount > 0 ? finalTax / giftAmount : 0;

    return {
      giftAmount,
      priorGifts10y,
      totalTaxableAssets,
      relationship,
      baseDeduction,
      marriageBirthDeduction,
      totalDeduction,
      taxBase,
      marginalRate: prog.marginalRate,
      calculatedTax,
      skipRate,
      skipSurcharge,
      priorTaxPaid,
      reportCredit,
      finalTax,
      effectiveRate,
    };
  }

  /**
   * 3-B. 부담부증여 vs 단순증여 세금 비교 시뮬레이터
   */
  function compareBurdenedGift(input = {}) {
    const propertyValue = Math.max(0, toNum(input.propertyValue, 0));
    const debtAmount = clamp(toNum(input.debtAmount, 0), 0, propertyValue);
    const originalBuyPrice = Math.max(0, toNum(input.originalBuyPrice, 0));
    const holdYears = Math.max(0, toNum(input.holdYears, 5));
    const houseCount = clamp(Math.floor(toNum(input.houseCount, 2)), 1, 10);

    // 1) 단순증여 (전체 가액 증여)
    const simpleGift = calculateGiftTax({
      ...input,
      giftAmount: propertyValue,
    });

    // 2) 부담부증여: 순증여분(자산 - 채무) 증여세 + 채무인수분 양도소득세
    const netGiftValue = Math.max(0, propertyValue - debtAmount);
    const burdenedGiftTax = calculateGiftTax({
      ...input,
      giftAmount: netGiftValue,
    });

    const debtRatio = propertyValue > 0 ? debtAmount / propertyValue : 0;
    const apportionedBuyPrice = roundWon(originalBuyPrice * debtRatio);
    const debtCgt = calculateCapitalGainsTax({
      salePrice: debtAmount,
      buyPrice: apportionedBuyPrice,
      expenses: 0,
      propertyType: 'house',
      isOneHouseExempt: false,
      holdYears,
      liveYears: 0,
      houseCount,
      applyHeavyTax: false,
      applyBasicDeduction: true,
    });

    const burdenedTotalTax = burdenedGiftTax.finalTax + debtCgt.totalTax;
    const savingsWithBurdened = simpleGift.finalTax - burdenedTotalTax;
    const recommendation =
      savingsWithBurdened > 0
        ? `부담부증여가 단순증여보다 ${Math.round(savingsWithBurdened).toLocaleString('ko-KR')}원 유리`
        : savingsWithBurdened < 0
          ? `단순증여가 부담부증여보다 ${Math.round(-savingsWithBurdened).toLocaleString('ko-KR')}원 유리`
          : '단순증여와 부담부증여 세액 동일';

    return {
      propertyValue,
      debtAmount,
      netGiftValue,
      debtRatio,
      simpleGiftTax: simpleGift.finalTax,
      burdenedGiftTax: burdenedGiftTax.finalTax,
      burdenedCgtTax: debtCgt.totalTax,
      burdenedTotalTax,
      savingsWithBurdened,
      recommendation,
    };
  }

  /**
   * 4. 상속세 시뮬레이터 (2026 상증세법)
   * @param {Object} input
   *   - totalAssets: 총 상속재산가액 (원)
   *   - priorGifts10y: 10년 이내 상속인 사전증여 합산액 (원)
   *   - debtsAndFuneral: 채무 + 공과금 + 장례비 (원, 장례비 최소 500만~1,500만)
   *   - hasSpouse: 배우자 생존 여부 (boolean)
   *   - spouseActualInherited: 배우자 실제 상속액 (원, 미입력 시 5억 기본공제)
   *   - childCount: 자녀 수 (정수)
   *   - netFinancialAssets: 순금융재산가액 (원)
   *   - cohabitingHouseValue: 동거주택 상속공제 대상 주택순가액 (원, 10년 동거 무주택 자녀)
   *   - priorGiftTaxPaid: 사전증여 기납부세액 (원)
   *   - applyReportCredit: 신고세액공제 3% 적용 여부 (default true)
   */
  function calculateInheritanceTax(input = {}) {
    const totalAssets = Math.max(0, toNum(input.totalAssets, 0));
    const priorGifts10y = Math.max(0, toNum(input.priorGifts10y, 0));
    const debtsAndFuneral = Math.max(0, toNum(input.debtsAndFuneral, 0));
    const hasSpouse = Boolean(input.hasSpouse);
    const spouseActualInherited = Math.max(0, toNum(input.spouseActualInherited, 0));
    const childCount = clamp(Math.floor(toNum(input.childCount, 0)), 0, 20);
    const netFinancialAssets = Math.max(0, toNum(input.netFinancialAssets, 0));
    const cohabitingHouseValue = Math.max(0, toNum(input.cohabitingHouseValue, 0));
    const priorGiftTaxPaid = Math.max(0, toNum(input.priorGiftTaxPaid, 0));
    const applyReportCredit = input.applyReportCredit !== false;

    const taxableEstate = Math.max(0, totalAssets + priorGifts10y - debtsAndFuneral);

    // 1) 기초공제(2억) + 자녀공제(1인당 5천만) vs 일괄공제(5억) 중 큰 금액 자동 선택
    const itemizedDeduction = 200000000 + childCount * 50000000;
    const lumpSumDeduction = 500000000;
    const basicOrLumpDeduction = Math.max(itemizedDeduction, lumpSumDeduction);
    const basicChoiceLabel =
      itemizedDeduction > lumpSumDeduction
        ? `기초(2억)+자녀(${childCount}명×5천만) 선택`
        : '일괄공제 5억원 선택';

    // 2) 배우자 상속공제 (최소 5억 ~ 법정상속분 한도, 최대 30억)
    let spouseDeduction = 0;
    let spouseLegalLimit = 0;
    if (hasSpouse && taxableEstate > 0) {
      const legalRatio = childCount > 0 ? 1.5 / (1.5 + childCount) : 1.0;
      spouseLegalLimit = Math.min(30 * EOK, roundWon(taxableEstate * legalRatio));
      const actualOrMin = Math.max(5 * EOK, Math.min(spouseActualInherited, spouseLegalLimit));
      spouseDeduction = Math.min(taxableEstate, actualOrMin);
    }

    // 3) 금융재산 상속공제 (2천만 이하 전액, 2천만~1억 2천만, 1억 초과 20% 최대 2억)
    let financialDeduction = 0;
    if (netFinancialAssets > 0) {
      if (netFinancialAssets <= 20000000) financialDeduction = netFinancialAssets;
      else if (netFinancialAssets <= 100000000) financialDeduction = 20000000;
      else financialDeduction = Math.min(200000000, roundWon(netFinancialAssets * 0.2));
    }

    // 4) 동거주택 상속공제 (주택순가액 100%, 최대 6억)
    const cohabitingDeduction = Math.min(6 * EOK, cohabitingHouseValue);

    const rawTotalDeduction =
      basicOrLumpDeduction + spouseDeduction + financialDeduction + cohabitingDeduction;
    const totalDeduction = Math.min(taxableEstate, rawTotalDeduction);
    const taxBase = Math.max(0, taxableEstate - totalDeduction);

    const prog = calcProgressiveTax(taxBase, GIFT_INHERIT_BRACKETS, 0);
    const calculatedTax = prog.tax;
    const afterPriorTax = Math.max(0, calculatedTax - priorGiftTaxPaid);
    const reportCredit = applyReportCredit ? roundWon(afterPriorTax * 0.03) : 0;
    const finalTax = Math.max(0, afterPriorTax - reportCredit);
    const effectiveRate = taxableEstate > 0 ? finalTax / taxableEstate : 0;

    return {
      totalAssets,
      priorGifts10y,
      debtsAndFuneral,
      taxableEstate,
      basicOrLumpDeduction,
      basicChoiceLabel,
      spouseDeduction,
      spouseLegalLimit,
      financialDeduction,
      cohabitingDeduction,
      totalDeduction,
      taxBase,
      marginalRate: prog.marginalRate,
      calculatedTax,
      priorGiftTaxPaid,
      reportCredit,
      finalTax,
      effectiveRate,
    };
  }

  function escapeCsvCell(val) {
    const s = String(val ?? '');
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildSummaryCsv(rows) {
    const header = ['구분', '항목', '금액(원)', '비고'];
    const lines = [header.map(escapeCsvCell).join(',')];
    for (const r of rows) {
      lines.push([r.section, r.label, r.amount, r.note || ''].map(escapeCsvCell).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    INCOME_TAX_BRACKETS,
    GIFT_INHERIT_BRACKETS,
    GIFT_DEDUCTIONS,
    calcProgressiveTax,
    calculateAcquisitionTax,
    calculateCapitalGainsTax,
    calculateGiftTax,
    compareBurdenedGift,
    calculateInheritanceTax,
    buildSummaryCsv,
  };
});
