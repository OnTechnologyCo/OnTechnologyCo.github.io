(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KPensionFireEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PROGRESSIVE_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0 },
    { limit: 50000000, rate: 0.15, deduction: 1260000 },
    { limit: 88000000, rate: 0.24, deduction: 5760000 },
    { limit: 150000000, rate: 0.35, deduction: 15440000 },
    { limit: 300000000, rate: 0.38, deduction: 19940000 },
    { limit: 500000000, rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  function calcProgressiveIncomeTax(taxableBase) {
    const base = Math.max(0, Math.round(taxableBase || 0));
    if (base === 0) return 0;
    for (const b of PROGRESSIVE_BRACKETS) {
      if (base <= b.limit) {
        return Math.max(0, Math.round(base * b.rate - b.deduction));
      }
    }
    return 0;
  }

  function getNationalPensionNormalAge(birthYear) {
    const y = Number(birthYear) || 1980;
    if (y <= 1952) return 60;
    if (y <= 1956) return 61;
    if (y <= 1960) return 62;
    if (y <= 1964) return 63;
    if (y <= 1968) return 64;
    return 65;
  }

  /**
   * 1. 국민연금 조기(연 6% 감액, 최대 5년 30%) vs 정상 vs 연기(연 7.2% 증액, 최대 5년 36%)
   */
  function analyzeNationalPensionTiming(input) {
    const birthYear = Number(input.birthYear) || 1978;
    const baseMonthly = Math.max(0, Number(input.baseMonthlyPension) || 1300000);
    const earlyYears = Math.min(5, Math.max(1, Math.round(Number(input.earlyYears) || 5)));
    const deferYears = Math.min(5, Math.max(1, Math.round(Number(input.deferYears) || 5)));
    const inflationRate = Math.max(0, Math.min(0.10, Number(input.inflationRate ?? 0.02)));
    const lifeExpectancy = Math.min(105, Math.max(70, Math.round(Number(input.lifeExpectancy) || 88)));

    const normalAge = getNationalPensionNormalAge(birthYear);
    const earlyAge = Math.max(55, normalAge - earlyYears);
    const deferAge = normalAge + deferYears;

    const earlyFactor = Math.max(0.70, 1 - 0.06 * earlyYears);
    const deferFactor = Math.min(1.36, 1 + 0.072 * deferYears);

    const earlyMonthly = Math.round(baseMonthly * earlyFactor);
    const normalMonthly = Math.round(baseMonthly);
    const deferMonthly = Math.round(baseMonthly * deferFactor);

    function cumulativeAtAge(startAge, startMonthlyAtNormalBaseFactor, targetAge) {
      if (targetAge < startAge) return 0;
      let total = 0;
      for (let age = startAge; age <= targetAge; age++) {
        // 물가연동: 정상 개시연령 대비 경과 연수 기준 실질/명목 반영
        const yearsFromNormal = age - normalAge;
        const factor = Math.pow(1 + inflationRate, yearsFromNormal);
        total += Math.round(startMonthlyAtNormalBaseFactor * factor) * 12;
      }
      return total;
    }

    let normalBeatsEarlyAge = null;
    let deferBeatsNormalAge = null;
    let deferBeatsEarlyAge = null;

    for (let age = earlyAge; age <= 105; age++) {
      const eCum = cumulativeAtAge(earlyAge, earlyMonthly, age);
      const nCum = cumulativeAtAge(normalAge, normalMonthly, age);
      const dCum = cumulativeAtAge(deferAge, deferMonthly, age);
      if (normalBeatsEarlyAge === null && age >= normalAge && nCum >= eCum) {
        normalBeatsEarlyAge = age;
      }
      if (deferBeatsNormalAge === null && age >= deferAge && dCum >= nCum) {
        deferBeatsNormalAge = age;
      }
      if (deferBeatsEarlyAge === null && age >= deferAge && dCum >= eCum) {
        deferBeatsEarlyAge = age;
      }
    }

    const checkpoints = [70, 75, 80, 85, 90, 95].map((age) => ({
      age,
      earlyCumulative: cumulativeAtAge(earlyAge, earlyMonthly, age),
      normalCumulative: cumulativeAtAge(normalAge, normalMonthly, age),
      deferCumulative: cumulativeAtAge(deferAge, deferMonthly, age)
    }));

    const atLife = {
      early: cumulativeAtAge(earlyAge, earlyMonthly, lifeExpectancy),
      normal: cumulativeAtAge(normalAge, normalMonthly, lifeExpectancy),
      defer: cumulativeAtAge(deferAge, deferMonthly, lifeExpectancy)
    };

    let bestStrategy = '정상수령';
    let bestAmount = atLife.normal;
    if (atLife.defer > bestAmount) {
      bestStrategy = `${deferYears}년 연기수령`;
      bestAmount = atLife.defer;
    }
    if (atLife.early > bestAmount) {
      bestStrategy = `${earlyYears}년 조기수령`;
      bestAmount = atLife.early;
    }

    return {
      birthYear,
      normalAge,
      earlyAge,
      deferAge,
      earlyYears,
      deferYears,
      earlyFactor,
      deferFactor,
      earlyMonthly,
      normalMonthly,
      deferMonthly,
      lifeExpectancy,
      normalBeatsEarlyAge,
      deferBeatsNormalAge,
      deferBeatsEarlyAge,
      cumulativeAtLifeExpectancy: atLife,
      bestStrategy,
      bestAmount,
      checkpoints
    };
  }

  /**
   * 2. 연금저축(최대 600만) + IRP(합산 최대 900만) + ISA 만기전환(10%, 최대 300만) 세액공제 & ISA 절세
   */
  function analyzeTaxCreditAndIsa(input) {
    const isSalaryEarner = input.incomeType !== 'business';
    const annualIncome = Math.max(0, Number(input.annualIncome) || 55000000);
    const pensionSavingsContrib = Math.max(0, Number(input.pensionSavingsContrib) || 6000000);
    const irpContrib = Math.max(0, Number(input.irpContrib) || 3000000);
    const isaTransferAmount = Math.max(0, Number(input.isaTransferAmount) || 0);

    const isaType = input.isaType === 'seomin' ? 'seomin' : 'general';
    const isaNetProfit = Math.max(0, Number(input.isaNetProfit) || 6000000);

    const highRateThreshold = isSalaryEarner ? 55000000 : 45000000;
    const creditRate = annualIncome <= highRateThreshold ? 0.165 : 0.132;

    const eligiblePensionSavings = Math.min(pensionSavingsContrib, 6000000);
    const eligibleTotalBase = Math.min(eligiblePensionSavings + irpContrib, 9000000);
    const eligibleIrp = Math.max(0, eligibleTotalBase - eligiblePensionSavings);

    const eligibleIsaTransfer = Math.min(Math.round(isaTransferAmount * 0.10), 3000000);
    const totalEligibleBase = eligibleTotalBase + eligibleIsaTransfer;

    const baseTaxRefund = Math.round(eligibleTotalBase * creditRate);
    const isaTransferRefund = Math.round(eligibleIsaTransfer * creditRate);
    const totalTaxRefund = baseTaxRefund + isaTransferRefund;
    const unusedBaseLimit = Math.max(0, 9000000 - eligibleTotalBase);
    const potentialAdditionalRefund = Math.round(unusedBaseLimit * creditRate);

    // ISA 절세 비교 (일반계좌 15.4% vs ISA 비과세 + 초과 9.9%)
    const isaTaxFreeLimit = isaType === 'seomin' ? 4000000 : 2000000;
    const generalAccountTax = Math.round(isaNetProfit * 0.154);
    const isaTaxableProfit = Math.max(0, isaNetProfit - isaTaxFreeLimit);
    const isaTax = Math.round(isaTaxableProfit * 0.099);
    const isaTaxSaved = Math.max(0, generalAccountTax - isaTax);

    return {
      isSalaryEarner,
      annualIncome,
      highRateThreshold,
      creditRate,
      eligiblePensionSavings,
      eligibleIrp,
      eligibleTotalBase,
      eligibleIsaTransfer,
      totalEligibleBase,
      baseTaxRefund,
      isaTransferRefund,
      totalTaxRefund,
      unusedBaseLimit,
      potentialAdditionalRefund,
      isaType,
      isaTaxFreeLimit,
      isaNetProfit,
      generalAccountTax,
      isaTaxableProfit,
      isaTax,
      isaTaxSaved,
      combinedBenefit: totalTaxRefund + isaTaxSaved
    };
  }

  /**
   * 3. 퇴직소득세(2023~2026 현행) vs IRP 연금수령(30%/40% 감면) & 사적연금 1,500만 원 과세 비교
   */
  function calcSeveranceTax(severancePay, serviceYears) {
    const pay = Math.max(0, Math.round(Number(severancePay) || 0));
    const years = Math.max(1, Math.ceil(Number(serviceYears) || 1));

    // 근속연수공제 (2023~2026 현행)
    let serviceDeduction = 0;
    if (years <= 5) {
      serviceDeduction = 1000000 * years;
    } else if (years <= 10) {
      serviceDeduction = 5000000 + 2000000 * (years - 5);
    } else if (years <= 20) {
      serviceDeduction = 15000000 + 2500000 * (years - 10);
    } else {
      serviceDeduction = 40000000 + 3000000 * (years - 20);
    }

    const afterService = Math.max(0, pay - serviceDeduction);
    const convertedPay = Math.round((afterService * 12) / years);

    // 환산급여공제
    let convertedDeduction = 0;
    if (convertedPay <= 8000000) {
      convertedDeduction = convertedPay;
    } else if (convertedPay <= 70000000) {
      convertedDeduction = 8000000 + Math.round((convertedPay - 8000000) * 0.60);
    } else if (convertedPay <= 100000000) {
      convertedDeduction = 45200000 + Math.round((convertedPay - 70000000) * 0.55);
    } else if (convertedPay <= 300000000) {
      convertedDeduction = 61700000 + Math.round((convertedPay - 100000000) * 0.45);
    } else {
      convertedDeduction = 151700000 + Math.round((convertedPay - 300000000) * 0.35);
    }

    const convertedTaxBase = Math.max(0, convertedPay - convertedDeduction);
    const convertedTax = calcProgressiveIncomeTax(convertedTaxBase);
    const nationalTax = Math.round((convertedTax * years) / 12);
    const localTax = Math.round(nationalTax * 0.10);
    const totalTax = nationalTax + localTax;
    const effectiveRate = pay > 0 ? totalTax / pay : 0;

    return {
      severancePay: pay,
      serviceYears: years,
      serviceDeduction,
      convertedPay,
      convertedDeduction,
      convertedTaxBase,
      nationalTax,
      localTax,
      totalTax,
      netLumpSum: Math.max(0, pay - totalTax),
      effectiveRate
    };
  }

  function analyzeSeveranceAndPrivatePension(input) {
    const sev = calcSeveranceTax(input.severancePay || 200000000, input.serviceYears || 15);
    const payoutYears = Math.min(30, Math.max(10, Math.round(Number(input.irpPayoutYears) || 12)));

    // IRP 연금수령: 10년차까지 30% 감면(70% 납부), 11년차부터 40% 감면(60% 납부)
    const yearsAt30 = Math.min(10, payoutYears);
    const yearsAt40 = Math.max(0, payoutYears - 10);
    const taxPerYearBase = sev.totalTax / payoutYears;
    const irpTotalTax = Math.round(taxPerYearBase * yearsAt30 * 0.70 + taxPerYearBase * yearsAt40 * 0.60);
    const irpTaxSaved = Math.max(0, sev.totalTax - irpTotalTax);
    const firstYearLimit = Math.round((sev.severancePay / (11 - 1)) * 1.2); // 1년차 연금수령한도 = 계좌평가액 / 10 * 1.2

    // 사적연금 (세액공제 받은 원금 + 운용수익) 수령 시 과세
    const annualPrivateWithdrawal = Math.max(0, Number(input.annualPrivateWithdrawal) || 14000000);
    const withdrawalAge = Math.max(55, Math.min(95, Math.round(Number(input.withdrawalAge) || 60)));
    const otherTaxableIncome = Math.max(0, Number(input.otherTaxableIncome) || 12000000);

    let lowPensionRate = 0.055;
    if (withdrawalAge >= 80) lowPensionRate = 0.033;
    else if (withdrawalAge >= 70) lowPensionRate = 0.044;

    const within15mLimit = annualPrivateWithdrawal <= 15000000;
    const lowRateTax = Math.round(annualPrivateWithdrawal * lowPensionRate);
    const separate165Tax = Math.round(annualPrivateWithdrawal * 0.165);

    // 종합과세 선택 시 추가세액 근사 (타 과세표준 + 사적연금 공제 후 증분)
    const pensionIncomeDeduction = annualPrivateWithdrawal <= 3500000
      ? annualPrivateWithdrawal
      : annualPrivateWithdrawal <= 7000000
        ? 3500000 + (annualPrivateWithdrawal - 3500000) * 0.40
        : annualPrivateWithdrawal <= 14000000
          ? 4900000 + (annualPrivateWithdrawal - 7000000) * 0.20
          : Math.min(9000000, 6300000 + (annualPrivateWithdrawal - 14000000) * 0.10);

    const taxablePrivatePension = Math.max(0, annualPrivateWithdrawal - pensionIncomeDeduction);
    const taxWithout = calcProgressiveIncomeTax(otherTaxableIncome) * 1.1;
    const taxWith = calcProgressiveIncomeTax(otherTaxableIncome + taxablePrivatePension) * 1.1;
    const comprehensiveIncrementalTax = Math.max(0, Math.round(taxWith - taxWithout));

    let recommendedPrivateTaxMethod = '';
    let bestPrivateTax = lowRateTax;
    if (within15mLimit) {
      recommendedPrivateTaxMethod = `저율 분리과세 (${(lowPensionRate * 100).toFixed(1)}%) — 연 1,500만 원 이하`;
      bestPrivateTax = lowRateTax;
    } else if (separate165Tax <= comprehensiveIncrementalTax) {
      recommendedPrivateTaxMethod = '16.5% 분리과세 선택 유리 (종합과세 합산보다 절세)';
      bestPrivateTax = separate165Tax;
    } else {
      recommendedPrivateTaxMethod = '종합소득세 합산신고 유리 (타 소득 적어 16.5%보다 낮음)';
      bestPrivateTax = comprehensiveIncrementalTax;
    }

    return {
      severance: sev,
      irpPayoutYears: payoutYears,
      irpTotalTax,
      irpTaxSaved,
      irpNetTotal: Math.max(0, sev.severancePay - irpTotalTax),
      firstYearLimit,
      privatePension: {
        annualPrivateWithdrawal,
        withdrawalAge,
        lowPensionRate,
        within15mLimit,
        lowRateTax,
        separate165Tax,
        comprehensiveIncrementalTax,
        bestPrivateTax,
        recommendedMethod: recommendedPrivateTaxMethod
      }
    };
  }

  /**
   * 4. 은퇴 후 건강보험 피부양자 탈락 판정 (2026 현행 기준)
   */
  function analyzeNhisDependent(input) {
    const publicPensionAnnual = Math.max(0, Number(input.publicPensionAnnual) || 14000000);
    const financialIncomeAnnual = Math.max(0, Number(input.financialIncomeAnnual) || 4000000);
    const businessIncomeAnnual = Math.max(0, Number(input.businessIncomeAnnual) || 0);
    const hasBusinessReg = Boolean(input.hasBusinessReg);
    const otherIncomeAnnual = Math.max(0, Number(input.otherIncomeAnnual) || 0);
    const propertyTaxBase = Math.max(0, Number(input.propertyTaxBase) || 450000000);

    // 2026 건강보험 피부양자 소득 합산 (이자·배당은 1천만 초과 시 전액 합산되는 추세이나, 보수적으로 전액 합산 안내 + 1천만 기준 병기)
    const countedFinancial = financialIncomeAnnual > 10000000 ? financialIncomeAnnual : 0;
    const totalCountedIncome = publicPensionAnnual + countedFinancial + businessIncomeAnnual + otherIncomeAnnual;

    const reasons = [];
    if (hasBusinessReg && businessIncomeAnnual > 0) {
      reasons.push('사업자등록 보유 + 사업소득 발생(1원 이상)으로 피부양자 탈락');
    } else if (!hasBusinessReg && businessIncomeAnnual > 5000000) {
      reasons.push('미등록 사업소득(프리랜서 등) 연 500만 원 초과로 탈락');
    }

    if (totalCountedIncome > 20000000) {
      reasons.push(`연간 합산소득(${Math.round(totalCountedIncome / 10000).toLocaleString()}만 원)이 2,000만 원 초과`);
    }

    if (propertyTaxBase > 900000000) {
      reasons.push(`재산세 과세표준(${Math.round(propertyTaxBase / 100000000 * 10) / 10}억 원)이 9억 원 초과`);
    } else if (propertyTaxBase > 540000000 && totalCountedIncome > 10000000) {
      reasons.push('재산세 과세표준 5.4억~9억 구간에서 연소득 1,000만 원 초과');
    }

    const eligible = reasons.length === 0;

    // 탈락 시 지역가입자 예상 월 건보료 근사 (건강보험료율 7.09% + 장기요양 12.95%, 공적연금 50% 반영, 재산 기본공제 1억)
    let estimatedMonthlyLocalPremium = 0;
    if (!eligible) {
      const assessableIncome = Math.round(publicPensionAnnual * 0.50) + countedFinancial + businessIncomeAnnual + otherIncomeAnnual;
      const monthlyIncomeBase = assessableIncome / 12;
      const incomePremium = monthlyIncomeBase * 0.0709;
      const excessProperty = Math.max(0, propertyTaxBase - 100000000);
      // 재산등급점수 근사 (과표 1억당 약 2.5만~3.5만 원 수준)
      const propertyPremium = Math.min(350000, Math.round((excessProperty / 100000000) * 28000));
      const baseHealth = Math.max(19780, Math.round(incomePremium + propertyPremium));
      const longTermCare = Math.round(baseHealth * 0.1295);
      estimatedMonthlyLocalPremium = baseHealth + longTermCare;
    }

    return {
      eligible,
      totalCountedIncome,
      countedFinancial,
      propertyTaxBase,
      reasons,
      estimatedMonthlyLocalPremium,
      estimatedAnnualLocalPremium: estimatedMonthlyLocalPremium * 12,
      headroomIncome: Math.max(0, (propertyTaxBase > 540000000 ? 10000000 : 20000000) - totalCountedIncome)
    };
  }

  /**
   * 5. 조기은퇴(FIRE) & 노후 자산 고갈 연도별 시뮬레이터
   */
  function simulateFireCashflow(input) {
    const currentAge = Math.max(20, Math.min(75, Math.round(Number(input.currentAge) || 40)));
    const retireAge = Math.max(currentAge + 1, Math.min(80, Math.round(Number(input.retireAge) || 55)));
    const lifeExpectancy = Math.max(retireAge + 5, Math.min(105, Math.round(Number(input.lifeExpectancy) || 90)));
    const currentAssets = Math.max(0, Number(input.currentAssets) || 150000000);
    const monthlySavings = Math.max(0, Number(input.monthlySavings) || 2500000);
    const preRetireReturn = Math.max(-0.05, Math.min(0.20, Number(input.preRetireReturn ?? 0.06)));
    const postRetireReturn = Math.max(-0.05, Math.min(0.15, Number(input.postRetireReturn ?? 0.045)));
    const inflationRate = Math.max(0, Math.min(0.08, Number(input.inflationRate ?? 0.02)));
    const monthlyExpenseToday = Math.max(500000, Number(input.monthlyExpenseToday) || 3500000);
    const nationalPensionAge = Math.max(55, Math.min(75, Math.round(Number(input.nationalPensionAge) || 65)));
    const nationalPensionMonthlyToday = Math.max(0, Number(input.nationalPensionMonthlyToday) || 1400000);
    const privatePensionStartAge = Math.max(55, Math.min(75, Math.round(Number(input.privatePensionStartAge) || 55)));
    const privatePensionMonthlyToday = Math.max(0, Number(input.privatePensionMonthlyToday) || 800000);
    const privatePensionYears = Math.max(0, Math.min(40, Math.round(Number(input.privatePensionYears) || 15)));

    // 4% 룰(25배) 기준 필요 FIRE 자산 (현재가치, 연금 제외 순수 기준 / 연금 차감 보정 기준)
    const annualExpenseToday = monthlyExpenseToday * 12;
    const fireTargetPure4Pct = Math.round(annualExpenseToday * 25);
    const netMonthlyGapToday = Math.max(0, monthlyExpenseToday - nationalPensionMonthlyToday * 0.7);
    const fireTargetPensionAdjusted = Math.round(netMonthlyGapToday * 12 * 25);

    let balance = currentAssets;
    let assetsAtRetirement = currentAssets;
    let depletionAge = null;
    const rows = [];

    for (let age = currentAge; age <= lifeExpectancy; age++) {
      const yearsElapsed = age - currentAge;
      const inflFactor = Math.pow(1 + inflationRate, yearsElapsed);
      const isRetired = age >= retireAge;

      const startBalance = Math.round(balance);
      let contribution = 0;
      let expense = 0;
      let pensionInflow = 0;

      if (!isRetired) {
        contribution = Math.round(monthlySavings * 12);
        const growth = Math.round((balance + contribution * 0.5) * preRetireReturn);
        balance = balance + contribution + growth;
        if (age === retireAge - 1) {
          assetsAtRetirement = Math.round(balance);
        }
        rows.push({
          age,
          phase: '축적기',
          startBalance,
          contribution,
          pensionInflow: 0,
          expense: 0,
          investmentReturn: growth,
          endBalance: Math.round(balance)
        });
      } else {
        if (age === retireAge) {
          assetsAtRetirement = startBalance;
        }
        expense = Math.round(monthlyExpenseToday * 12 * inflFactor);
        if (age >= nationalPensionAge) {
          pensionInflow += Math.round(nationalPensionMonthlyToday * 12 * inflFactor);
        }
        if (age >= privatePensionStartAge && age < privatePensionStartAge + privatePensionYears) {
          // 사적연금은 명목 고정 수령 가정
          pensionInflow += Math.round(privatePensionMonthlyToday * 12);
        }
        const netDraw = expense - pensionInflow;
        const baseForReturn = Math.max(0, balance - Math.max(0, netDraw * 0.5));
        const growth = Math.round(baseForReturn * postRetireReturn);
        balance = balance + growth - netDraw;
        if (balance <= 0) {
          if (depletionAge === null) depletionAge = age;
          balance = 0;
        }
        rows.push({
          age,
          phase: '은퇴기',
          startBalance,
          contribution: 0,
          pensionInflow,
          expense,
          investmentReturn: growth,
          endBalance: Math.round(balance)
        });
      }
    }

    const finalBalance = rows.length ? rows[rows.length - 1].endBalance : 0;
    const isSustainable = depletionAge === null;

    return {
      currentAge,
      retireAge,
      lifeExpectancy,
      fireTargetPure4Pct,
      fireTargetPensionAdjusted,
      assetsAtRetirement,
      depletionAge,
      finalBalance,
      isSustainable,
      rows
    };
  }

  function toCsv(rows) {
    const header = ['나이', '단계', '기초자산(원)', '연간저축(원)', '연금수령(원)', '연간생활비(원)', '운용수익(원)', '기말자산(원)'];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push([
        r.age,
        r.phase,
        r.startBalance,
        r.contribution,
        r.pensionInflow,
        r.expense,
        r.investmentReturn,
        r.endBalance
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    calcProgressiveIncomeTax,
    getNationalPensionNormalAge,
    analyzeNationalPensionTiming,
    analyzeTaxCreditAndIsa,
    calcSeveranceTax,
    analyzeSeveranceAndPrivatePension,
    analyzeNhisDependent,
    simulateFireCashflow,
    toCsv
  };
}));
