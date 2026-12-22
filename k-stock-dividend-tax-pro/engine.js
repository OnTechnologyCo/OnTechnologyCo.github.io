(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KStockTaxEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const OVERSEAS_BASIC_DEDUCTION = 2500000; // 연간 250만 원 기본공제
  const OVERSEAS_CAP_GAIN_RATE = 0.20;      // 양도소득세 20%
  const LOCAL_TAX_SURCHARGE = 0.10;         // 지방소득세 (국세의 10%)
  const OVERSEAS_TOTAL_RATE = 0.22;         // 합계 22%
  const FIN_INCOME_THRESHOLD = 20000000;    // 금융소득종합과세 기준 2,000만 원
  const DIVIDEND_WITHHOLD_NAT = 0.14;       // 국세 14%
  const DIVIDEND_WITHHOLD_TOTAL = 0.154;    // 지방세 포함 15.4%
  const US_DIVIDEND_WITHHOLD = 0.15;        // 미국 배당 원천징수 15%
  const NHI_EXTRA_RATE = 0.08008;           // 2026 건보(7.09%) + 장기요양(건보의 12.95%) ≈ 8.008%

  // 2026 종합소득세 8단계 누진세율표 (국세 기준)
  const INCOME_TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0 },
    { limit: 50000000, rate: 0.15, deduction: 1260000 },
    { limit: 88000000, rate: 0.24, deduction: 5760000 },
    { limit: 150000000, rate: 0.35, deduction: 15440000 },
    { limit: 300000000, rate: 0.38, deduction: 19940000 },
    { limit: 500000000, rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  // 증여세 5단계 누진세율표
  const GIFT_TAX_BRACKETS = [
    { limit: 100000000, rate: 0.10, deduction: 0 },
    { limit: 500000000, rate: 0.20, deduction: 10000000 },
    { limit: 1000000000, rate: 0.30, deduction: 60000000 },
    { limit: 3000000000, rate: 0.40, deduction: 160000000 },
    { limit: Infinity, rate: 0.50, deduction: 460000000 }
  ];

  const GIFT_EXEMPTIONS = {
    spouse: 600000000,       // 배우자 6억
    adultChild: 50000000,    // 성인 직계비속 5,000만
    minorChild: 20000000,    // 미성년 직계비속 2,000만
    otherRelative: 10000000  // 기타 친족 1,000만
  };

  function clampNum(v, minVal) {
    const n = Number(v);
    if (!Number.isFinite(n)) return minVal || 0;
    return minVal !== undefined ? Math.max(minVal, n) : n;
  }

  function calcProgressiveTax(taxBase, brackets) {
    const base = Math.max(0, Math.floor(clampNum(taxBase, 0)));
    if (base <= 0) return { tax: 0, marginalRate: brackets[0].rate };
    for (let i = 0; i < brackets.length; i++) {
      if (base <= brackets[i].limit) {
        const tax = Math.max(0, Math.round(base * brackets[i].rate - brackets[i].deduction));
        return { tax, marginalRate: brackets[i].rate };
      }
    }
    const last = brackets[brackets.length - 1];
    return { tax: Math.max(0, Math.round(base * last.rate - last.deduction)), marginalRate: last.rate };
  }

  /**
   * 1. 해외주식 양도소득세 & 연말 손익통산(Tax-Loss Harvesting) 계산
   * trades: [{ ticker, buyAmountKrw, sellAmountKrw, feesKrw, status: 'realized'|'unrealized' }]
   */
  function calculateOverseasCapGain(trades, options) {
    const opts = options || {};
    const applyHarvesting = Boolean(opts.applyHarvesting);
    const list = Array.isArray(trades) ? trades : [];

    let realizedGainSum = 0;
    let realizedLossSum = 0;
    let unrealizedLossAvailable = 0;
    let unrealizedGainAvailable = 0;
    let totalFees = 0;

    const rows = list.map((t, idx) => {
      const buy = clampNum(t.buyAmountKrw, 0);
      const sell = clampNum(t.sellAmountKrw, 0);
      const fees = clampNum(t.feesKrw, 0);
      const status = t.status === 'unrealized' ? 'unrealized' : 'realized';
      const netProfit = Math.round(sell - buy - fees);

      if (status === 'realized') {
        totalFees += fees;
        if (netProfit >= 0) realizedGainSum += netProfit;
        else realizedLossSum += netProfit; // negative
      } else {
        if (netProfit < 0) unrealizedLossAvailable += Math.abs(netProfit);
        else unrealizedGainAvailable += netProfit;
      }

      return {
        index: idx + 1,
        ticker: String(t.ticker || ('STOCK-' + (idx + 1))).trim(),
        buyAmountKrw: buy,
        sellAmountKrw: sell,
        feesKrw: fees,
        status,
        netProfit
      };
    });

    const netRealizedProfit = realizedGainSum + realizedLossSum;
    const baseTaxable = Math.max(0, netRealizedProfit - OVERSEAS_BASIC_DEDUCTION);
    const baseNationalTax = Math.round(baseTaxable * OVERSEAS_CAP_GAIN_RATE);
    const baseLocalTax = Math.round(baseNationalTax * LOCAL_TAX_SURCHARGE);
    const baseTotalTax = baseNationalTax + baseLocalTax;

    // 손절매(Tax-Loss Harvesting) 최적 금액 계산: 과세표준(순이익 - 250만)만큼 손실 실현 시 세금 0원
    const optimalHarvestLossNeeded = Math.max(0, netRealizedProfit - OVERSEAS_BASIC_DEDUCTION);
    const actualHarvestLossUsed = Math.min(unrealizedLossAvailable, optimalHarvestLossNeeded);

    const harvestedNetProfit = applyHarvesting
      ? netRealizedProfit - actualHarvestLossUsed
      : netRealizedProfit;
    const harvestedTaxable = Math.max(0, harvestedNetProfit - OVERSEAS_BASIC_DEDUCTION);
    const harvestedNationalTax = Math.round(harvestedTaxable * OVERSEAS_CAP_GAIN_RATE);
    const harvestedLocalTax = Math.round(harvestedNationalTax * LOCAL_TAX_SURCHARGE);
    const harvestedTotalTax = harvestedNationalTax + harvestedLocalTax;

    const maxPossibleHarvestTaxable = Math.max(0, netRealizedProfit - actualHarvestLossUsed - OVERSEAS_BASIC_DEDUCTION);
    const maxPossibleHarvestTax = Math.round(maxPossibleHarvestTaxable * OVERSEAS_CAP_GAIN_RATE)
      + Math.round(Math.round(maxPossibleHarvestTaxable * OVERSEAS_CAP_GAIN_RATE) * LOCAL_TAX_SURCHARGE);
    const potentialTaxSavings = Math.max(0, baseTotalTax - maxPossibleHarvestTax);

    return {
      rows,
      realizedGainSum,
      realizedLossSum,
      netRealizedProfit,
      totalFees,
      basicDeduction: OVERSEAS_BASIC_DEDUCTION,
      baseTaxable,
      baseNationalTax,
      baseLocalTax,
      baseTotalTax,
      effectiveTaxRatePct: netRealizedProfit > 0 ? Number(((baseTotalTax / netRealizedProfit) * 100).toFixed(2)) : 0,
      unrealizedLossAvailable,
      unrealizedGainAvailable,
      optimalHarvestLossNeeded,
      actualHarvestLossUsed,
      harvestedNetProfit,
      harvestedTaxable,
      harvestedTotalTax,
      potentialTaxSavings
    };
  }

  /**
   * 2. 배우자·자녀 증여 절세 시뮬레이터 (2025+ 이월과세 1년 규정 반영)
   */
  function calculateGiftTaxStrategy(params) {
    const p = params || {};
    const buyAmount = clampNum(p.buyAmountKrw, 0);
    const currentValue = clampNum(p.currentValueKrw, 0);
    const relation = GIFT_EXEMPTIONS[p.relation] !== undefined ? p.relation : 'spouse';
    const priorGifts10Y = clampNum(p.priorGifts10YKrw, 0);
    const holdMonthsAfterGift = clampNum(p.holdMonthsAfterGift, 0);
    const alreadyUsedBasicDeduction = Boolean(p.alreadyUsedBasicDeduction);

    const capitalGain = Math.max(0, currentValue - buyAmount);
    const directDeduction = alreadyUsedBasicDeduction ? 0 : OVERSEAS_BASIC_DEDUCTION;
    const directTaxable = Math.max(0, capitalGain - directDeduction);
    const directCapGainTax = Math.round(directTaxable * OVERSEAS_TOTAL_RATE);

    const totalExemption = GIFT_EXEMPTIONS[relation];
    const remainingExemption = Math.max(0, totalExemption - priorGifts10Y);
    const giftTaxBase = Math.max(0, currentValue - remainingExemption);
    const giftCalc = calcProgressiveTax(giftTaxBase, GIFT_TAX_BRACKETS);
    const giftFilingCredit = Math.round(giftCalc.tax * 0.03); // 기한 내 신고세액공제 3%
    const netGiftTax = Math.max(0, giftCalc.tax - giftFilingCredit);

    // 2025년 이후 증여분: 증여일로부터 1년(12개월) 미만 매도 시 이월과세 적용(원래 취득가액 기준 과세)
    const carryoverApplies = holdMonthsAfterGift < 12;
    const capGainTaxAfterGift = carryoverApplies
      ? Math.max(0, Math.round(Math.max(0, capitalGain - OVERSEAS_BASIC_DEDUCTION) * OVERSEAS_TOTAL_RATE) - netGiftTax)
      : 0;

    const totalTaxViaGift = netGiftTax + capGainTaxAfterGift;
    const netTaxSavings = directCapGainTax - totalTaxViaGift;

    return {
      relation,
      buyAmount,
      currentValue,
      capitalGain,
      directCapGainTax,
      totalExemption,
      remainingExemption,
      giftTaxBase,
      giftTaxBeforeCredit: giftCalc.tax,
      giftFilingCredit,
      netGiftTax,
      holdMonthsAfterGift,
      carryoverApplies,
      capGainTaxAfterGift,
      totalTaxViaGift,
      netTaxSavings,
      recommended: netTaxSavings > 0 && !carryoverApplies
    };
  }

  /**
   * 3. 배당소득세 · 금융소득종합과세(2,000만) · 건보료 피부양자 판정기
   */
  function calculateDividendAndCompTax(params) {
    const p = params || {};
    const domesticDividend = clampNum(p.domesticDividendKrw, 0);
    const foreignDividendGross = clampNum(p.foreignDividendKrw, 0);
    const foreignWithholdRatePct = clampNum(p.foreignWithholdRatePct !== undefined ? p.foreignWithholdRatePct : 15, 0);
    const interestIncome = clampNum(p.interestIncomeKrw, 0);
    const otherTaxableIncome = clampNum(p.otherTaxableIncomeKrw, 0); // 타 종합소득 과세표준
    const subscriberType = p.subscriberType || 'dependent'; // 'dependent' | 'employee' | 'regional'

    const totalFinancialIncome = Math.round(domesticDividend + foreignDividendGross + interestIncome);
    const isComprehensiveTarget = totalFinancialIncome > FIN_INCOME_THRESHOLD;
    const excessFinancialIncome = Math.max(0, totalFinancialIncome - FIN_INCOME_THRESHOLD);

    // 기납부 원천징수세액 (국내 이자·배당 14% 국세 + 1.4% 지방세, 해외배당 외국납부세액)
    const domesticFin = domesticDividend + interestIncome;
    const domesticWithheldNat = Math.round(domesticFin * DIVIDEND_WITHHOLD_NAT);
    const domesticWithheldLocal = Math.round(domesticWithheldNat * LOCAL_TAX_SURCHARGE);
    const foreignWithheldTax = Math.round(foreignDividendGross * (foreignWithholdRatePct / 100));
    // 해외배당 원천징수율이 14% 미만인 경우 국내에서 차액 추가 원천징수
    const foreignKrExtraNat = foreignWithholdRatePct < 14
      ? Math.round(foreignDividendGross * ((14 - foreignWithholdRatePct) / 100))
      : 0;
    const foreignKrExtraLocal = Math.round(foreignKrExtraNat * LOCAL_TAX_SURCHARGE);

    const totalWithheldAlready = domesticWithheldNat + domesticWithheldLocal + foreignWithheldTax + foreignKrExtraNat + foreignKrExtraLocal;

    // 타 종합소득만의 세금
    const otherOnlyNat = calcProgressiveTax(otherTaxableIncome, INCOME_TAX_BRACKETS);
    const otherOnlyTotal = otherOnlyNat.tax + Math.round(otherOnlyNat.tax * LOCAL_TAX_SURCHARGE);

    // 분리과세 시 금융소득 세금 (14% 국세 + 1.4% 지방세, 단 해외 원천징수 15%면 외국납부세액으로 종료)
    const sepTaxTotal = totalWithheldAlready;

    let compMethod1Nat = 0;
    let compMethod2Nat = 0;
    let finalNationalTaxOnAll = otherOnlyNat.tax + domesticWithheldNat + foreignKrExtraNat;
    let additionalMayTax = 0;
    let marginalRatePct = Number((otherOnlyNat.marginalRate * 100).toFixed(1));

    if (isComprehensiveTarget) {
      // 비교과세 ①: (타 종합소득 + 금융소득 초과분) × 누진세율 + 2,000만 × 14%
      const combinedCalc = calcProgressiveTax(otherTaxableIncome + excessFinancialIncome, INCOME_TAX_BRACKETS);
      compMethod1Nat = combinedCalc.tax + Math.round(FIN_INCOME_THRESHOLD * DIVIDEND_WITHHOLD_NAT);
      marginalRatePct = Number((combinedCalc.marginalRate * 100).toFixed(1));

      // 비교과세 ②: 타 종합소득 × 누진세율 + 전체 금융소득 × 14%
      compMethod2Nat = otherOnlyNat.tax + Math.round(totalFinancialIncome * DIVIDEND_WITHHOLD_NAT);

      finalNationalTaxOnAll = Math.max(compMethod1Nat, compMethod2Nat);
      const finalTotalTaxOnAll = finalNationalTaxOnAll + Math.round(finalNationalTaxOnAll * LOCAL_TAX_SURCHARGE);

      // 외국납부세액공제 (간이 한도 반영: 해외배당 원천징수세액 한도 내 공제)
      const foreignCredit = Math.min(foreignWithheldTax, Math.round(foreignDividendGross * (combinedCalc.marginalRate)));
      const alreadyPaidForComp = otherOnlyTotal + domesticWithheldNat + domesticWithheldLocal + foreignKrExtraNat + foreignKrExtraLocal + foreignCredit;
      additionalMayTax = Math.max(0, finalTotalTaxOnAll - alreadyPaidForComp);
    }

    // 건강보험료 리스크 판정
    const totalAnnualIncomeForNhi = otherTaxableIncome + totalFinancialIncome;
    const dependentDisqualified = subscriberType === 'dependent' && totalAnnualIncomeForNhi > 20000000;
    const regionalFinIncomeTaxed = totalFinancialIncome > 10000000; // 금융소득 1,000만 초과 시 지역건보료 부과
    let estimatedExtraNhiAnnual = 0;
    let nhiStatus = '안전';
    let nhiMessage = '금융소득 1,000만 원 이하로 추가 건강보험료 부담이 없습니다.';

    if (subscriberType === 'dependent') {
      if (dependentDisqualified) {
        estimatedExtraNhiAnnual = Math.round(totalAnnualIncomeForNhi * NHI_EXTRA_RATE);
        nhiStatus = '피부양자 탈락 위험';
        nhiMessage = '연 합산소득 2,000만 원 초과로 피부양자 자격 상실 → 지역가입자 전환(소득 기준 연 약 ' + estimatedExtraNhiAnnual.toLocaleString('ko-KR') + '원 추정, 재산점수 별도).';
      } else if (regionalFinIncomeTaxed) {
        nhiStatus = '주의 (1,000만 초과)';
        nhiMessage = '연 2,000만 원 이하로 피부양자 유지 가능하나, 타 소득 합산 시 2,000만 원 초과 여부를 반드시 점검하세요.';
      }
    } else if (subscriberType === 'employee') {
      const extraBase = Math.max(0, totalFinancialIncome - 20000000);
      if (extraBase > 0) {
        estimatedExtraNhiAnnual = Math.round(extraBase * NHI_EXTRA_RATE);
        nhiStatus = '보수외 소득월액보험료 부과';
        nhiMessage = '금융소득 2,000만 원 초과분(' + extraBase.toLocaleString('ko-KR') + '원)에 약 8.01% 부과 → 연 약 ' + estimatedExtraNhiAnnual.toLocaleString('ko-KR') + '원 추가.';
      } else {
        nhiStatus = '안전 (추가 건보료 없음)';
        nhiMessage = '보수외 금융소득이 연 2,000만 원 이하로 추가 건보료가 부과되지 않습니다.';
      }
    } else {
      if (regionalFinIncomeTaxed) {
        estimatedExtraNhiAnnual = Math.round(totalFinancialIncome * NHI_EXTRA_RATE);
        nhiStatus = '지역건보료 합산 부과';
        nhiMessage = '지역가입자는 금융소득 1,000만 원 초과 시 전액에 건보료(약 8.01%)가 반영됩니다.';
      } else {
        nhiStatus = '안전 (1,000만 이하 비반영)';
        nhiMessage = '지역가입자 금융소득 1,000만 원 이하로 건보료 산정에서 제외됩니다.';
      }
    }

    const totalFinancialTaxBurden = sepTaxTotal + additionalMayTax;

    return {
      totalFinancialIncome,
      isComprehensiveTarget,
      excessFinancialIncome,
      domesticWithheldTotal: domesticWithheldNat + domesticWithheldLocal,
      foreignWithheldTax,
      additionalMayTax,
      totalFinancialTaxBurden,
      effectiveFinTaxRatePct: totalFinancialIncome > 0
        ? Number(((totalFinancialTaxBurden / totalFinancialIncome) * 100).toFixed(2))
        : 0,
      marginalRatePct,
      dependentDisqualified,
      estimatedExtraNhiAnnual,
      nhiStatus,
      nhiMessage
    };
  }

  /**
   * 4. 계좌별 세후 수익률 비교 (미국직투 vs 국내상장 해외ETF 일반계좌 vs ISA vs 연금저축)
   */
  function compareInvestmentAccounts(params) {
    const p = params || {};
    const principal = clampNum(p.principalKrw, 1000000);
    const years = Math.max(1, Math.min(30, Math.round(clampNum(p.years, 10))));
    const annualPriceReturnPct = clampNum(p.annualPriceReturnPct, 0);
    const annualDivYieldPct = clampNum(p.annualDivYieldPct, 0);
    const isaType = p.isaType === 'seomin' ? 'seomin' : 'general'; // general 200만 / seomin 400만
    const pensionWithdrawRatePct = clampNum(p.pensionWithdrawRatePct !== undefined ? p.pensionWithdrawRatePct : 5.5, 3.3);

    const g = annualPriceReturnPct / 100;
    const d = annualDivYieldPct / 100;

    // 시뮬레이션: 배당 재투자 가정
    function simAccount(mode) {
      let balance = principal;
      let totalDividendGross = 0;
      let totalDividendTax = 0;

      for (let y = 1; y <= years; y++) {
        const div = balance * d;
        totalDividendGross += div;
        let divTax = 0;
        if (mode === 'us_direct') {
          divTax = div * US_DIVIDEND_WITHHOLD; // 미국 15% 원천징수
        } else if (mode === 'kr_etf_general') {
          divTax = div * DIVIDEND_WITHHOLD_TOTAL; // 국내 15.4%
        } else {
          // ISA 및 연금저축: 운용 중 과세이연 (2025년 이후 해외배당 외국납부세액 일부 있으나 간이 과세이연 기준)
          divTax = 0;
        }
        totalDividendTax += divTax;
        balance = (balance * (1 + g)) + (div - divTax);
      }

      const preExitGain = Math.max(0, balance - principal);
      let exitTax = 0;

      if (mode === 'us_direct') {
        // 매도 시점 양도차익(재투자된 세후배당은 원가 가산)에 250만 공제 후 22%
        const costBasis = principal + (totalDividendGross - totalDividendTax);
        const capGain = Math.max(0, balance - costBasis);
        exitTax = Math.max(0, capGain - OVERSEAS_BASIC_DEDUCTION) * OVERSEAS_TOTAL_RATE;
      } else if (mode === 'kr_etf_general') {
        // 국내상장 해외ETF 매도 차익: 배당소득세 15.4%
        const costBasis = principal + (totalDividendGross - totalDividendTax);
        const capGain = Math.max(0, balance - costBasis);
        exitTax = capGain * DIVIDEND_WITHHOLD_TOTAL;
      } else if (mode === 'isa') {
        const exemptLimit = isaType === 'seomin' ? 4000000 : 2000000;
        const taxable = Math.max(0, preExitGain - exemptLimit);
        exitTax = taxable * 0.099; // 9.9% 분리과세
      } else if (mode === 'pension') {
        // 연금수령 시 연금소득세 (3.3%~5.5%, 세액공제 미반영 순수 과세이연 수익 기준)
        exitTax = preExitGain * (pensionWithdrawRatePct / 100);
      }

      const totalTax = Math.round(totalDividendTax + exitTax);
      const netValue = Math.round(balance - exitTax);
      const netGain = netValue - principal;
      const effectiveTaxRatePct = (netGain + totalTax) > 0
        ? Number(((totalTax / (netGain + totalTax)) * 100).toFixed(2))
        : 0;

      return {
        mode,
        principal,
        grossValue: Math.round(balance + totalDividendTax),
        totalTax,
        netValue,
        netGain,
        effectiveTaxRatePct
      };
    }

    const accounts = [
      Object.assign({ label: '미국 직투 (일반계좌)', note: '양도세 22%(250만 공제) · 배당 15%' }, simAccount('us_direct')),
      Object.assign({ label: '국내상장 해외ETF (일반)', note: '매매차익·배당 모두 15.4% (금소세 합산 주의)' }, simAccount('kr_etf_general')),
      Object.assign({ label: isaType === 'seomin' ? '중개형 ISA (서민형)' : '중개형 ISA (일반형)', note: (isaType === 'seomin' ? '400만' : '200만') + ' 비과세 + 초과분 9.9% 분리과세' }, simAccount('isa')),
      Object.assign({ label: '연금저축·IRP (과세이연)', note: '연금수령 시 ' + pensionWithdrawRatePct + '% 저율과세' }, simAccount('pension'))
    ];

    const best = accounts.reduce((a, b) => (b.netValue > a.netValue ? b : a), accounts[0]);
    const worst = accounts.reduce((a, b) => (b.netValue < a.netValue ? b : a), accounts[0]);

    return {
      principal,
      years,
      accounts,
      bestAccount: best.label,
      maxAfterTaxAdvantage: best.netValue - worst.netValue
    };
  }

  return {
    OVERSEAS_BASIC_DEDUCTION,
    OVERSEAS_TOTAL_RATE,
    FIN_INCOME_THRESHOLD,
    GIFT_EXEMPTIONS,
    calcProgressiveTax,
    calculateOverseasCapGain,
    calculateGiftTaxStrategy,
    calculateDividendAndCompTax,
    compareInvestmentAccounts
  };
}));
