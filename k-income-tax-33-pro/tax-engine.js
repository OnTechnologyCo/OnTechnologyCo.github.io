/**
 * K-Income Tax & 3.3% Refund Pro v1.0 — Core Calculation Engine
 * 100% deterministic, zero-dependency, browser + Node.js (CommonJS/global) compatible.
 * Reflects 2026 Korean Comprehensive Income Tax brackets, 3.3% withholding,
 * simple/standard expense ratios, N-job salary aggregation, NHIS dependent loss,
 * and Yellow Umbrella (600/400/200만) + Pension/IRP tax saving levers.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KIncomeTaxEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 2026 Korean Comprehensive Income Tax 8 progressive brackets (과세표준, 원)
  var TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0, label: '1,400만원 이하 (6%)' },
    { limit: 50000000, rate: 0.15, deduction: 1260000, label: '1,400만~5,000만원 (15%)' },
    { limit: 88000000, rate: 0.24, deduction: 5760000, label: '5,000만~8,800만원 (24%)' },
    { limit: 150000000, rate: 0.35, deduction: 15440000, label: '8,800만~1.5억원 (35%)' },
    { limit: 300000000, rate: 0.38, deduction: 19940000, label: '1.5억~3억원 (38%)' },
    { limit: 500000000, rate: 0.40, deduction: 25940000, label: '3억~5억원 (40%)' },
    { limit: 1000000000, rate: 0.42, deduction: 35940000, label: '5억~10억원 (42%)' },
    { limit: Infinity, rate: 0.45, deduction: 65940000, label: '10억원 초과 (45%)' }
  ];

  // Common Korean 3.3% Freelancer & Solo Business Industry Presets (국세청 업종코드 참고)
  var INDUSTRY_PRESETS = {
    '940909': {
      code: '940909',
      name: '기타자영업 · 일반 프리랜서 (940909)',
      simpleBase: 0.641,
      simpleExcess: 0.497,
      standardRate: 0.165,
      simplePrevLimit: 36000000
    },
    '940926': {
      code: '940926',
      name: 'IT 개발 · 프로그래머 · SW프리랜서 (940926)',
      simpleBase: 0.641,
      simpleExcess: 0.497,
      standardRate: 0.175,
      simplePrevLimit: 36000000
    },
    '940906': {
      code: '940906',
      name: '학원강사 · 교육·과외 강사 (940906)',
      simpleBase: 0.617,
      simpleExcess: 0.470,
      standardRate: 0.143,
      simplePrevLimit: 36000000
    },
    '940100': {
      code: '940100',
      name: '작가 · 웹소설 · 디자인·창작 (940100)',
      simpleBase: 0.650,
      simpleExcess: 0.510,
      standardRate: 0.182,
      simplePrevLimit: 36000000
    },
    '940306': {
      code: '940306',
      name: '유튜버 · 1인 미디어 크리에이터 (940306)',
      simpleBase: 0.641,
      simpleExcess: 0.497,
      standardRate: 0.170,
      simplePrevLimit: 36000000
    },
    '940918': {
      code: '940918',
      name: '배달라이더 · 대리운전 · 퀵서비스 (940918)',
      simpleBase: 0.794,
      simpleExcess: 0.680,
      standardRate: 0.228,
      simplePrevLimit: 36000000
    },
    '940911': {
      code: '940911',
      name: '보험설계사 · 영업 · 방문판매 (940911)',
      simpleBase: 0.750,
      simpleExcess: 0.630,
      standardRate: 0.215,
      simplePrevLimit: 36000000
    },
    '525101': {
      code: '525101',
      name: '스마트스토어 · 쿠팡 통신판매업 (525101)',
      simpleBase: 0.860,
      simpleExcess: 0.800,
      standardRate: 0.121,
      simplePrevLimit: 60000000
    }
  };

  // NHIS 2026 rates
  var NHIS_INCOME_RATE = 0.0709;
  var LTC_RATIO = 0.1295; // 장기요양보험료 = 건강보험료 * 12.95%
  var NHIS_PROP_POINT_KRW = 208.4;

  function num(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  /**
   * Calculate progressive national income tax from 과세표준 (taxableBase).
   */
  function calcProgressiveTax(taxableBase) {
    var base = Math.max(0, Math.floor(num(taxableBase, 0)));
    if (base <= 0) {
      return {
        taxableBase: 0,
        rate: 0.06,
        bracketLabel: TAX_BRACKETS[0].label,
        nationalTax: 0,
        localTax: 0,
        totalTax: 0,
        effectiveRate: 0
      };
    }
    var matched = TAX_BRACKETS[TAX_BRACKETS.length - 1];
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      if (base <= TAX_BRACKETS[i].limit) {
        matched = TAX_BRACKETS[i];
        break;
      }
    }
    var nationalTax = Math.max(0, Math.floor(base * matched.rate - matched.deduction));
    var localTax = Math.floor(nationalTax * 0.1);
    return {
      taxableBase: base,
      rate: matched.rate,
      bracketLabel: matched.label,
      nationalTax: nationalTax,
      localTax: localTax,
      totalTax: nationalTax + localTax,
      effectiveRate: base > 0 ? Number(((nationalTax + localTax) / base * 100).toFixed(2)) : 0
    };
  }

  /**
   * 2026 Korean 근로소득공제 (Earned Income Deduction)
   */
  function calcSalaryDeduction(grossSalary) {
    var s = Math.max(0, num(grossSalary, 0));
    var ded = 0;
    if (s <= 5000000) {
      ded = s * 0.7;
    } else if (s <= 15000000) {
      ded = 3500000 + (s - 5000000) * 0.4;
    } else if (s <= 45000000) {
      ded = 7500000 + (s - 15000000) * 0.15;
    } else if (s <= 100000000) {
      ded = 12000000 + (s - 45000000) * 0.05;
    } else {
      ded = 14750000 + (s - 100000000) * 0.02;
    }
    ded = Math.min(20000000, Math.floor(ded));
    return {
      grossSalary: s,
      deduction: ded,
      earnedIncome: Math.max(0, Math.floor(s - ded))
    };
  }

  /**
   * Yellow Umbrella (노란우산공제) 2025/2026 expanded deduction limit:
   * - Business income <= 40M: up to 6,000,000 KRW
   * - 40M < Business income <= 100M: up to 4,000,000 KRW
   * - Business income > 100M: up to 2,000,000 KRW
   */
  function getYellowUmbrellaLimit(businessIncome) {
    var inc = Math.max(0, num(businessIncome, 0));
    if (inc <= 40000000) return 6000000;
    if (inc <= 100000000) return 4000000;
    return 2000000;
  }

  /**
   * Simple expense amount with 40M KRW tiered rate (인적용역 4천만원 초과분 초과율 적용).
   */
  function calcSimpleExpense(grossRevenue, simpleBase, simpleExcess) {
    var rev = Math.max(0, num(grossRevenue, 0));
    var baseRate = clamp(num(simpleBase, 0.641), 0, 0.99);
    var excessRate = clamp(num(simpleExcess, baseRate), 0, 0.99);
    if (rev <= 40000000) {
      return Math.floor(rev * baseRate);
    }
    return Math.floor(40000000 * baseRate + (rev - 40000000) * excessRate);
  }

  /**
   * Core helper: compute final national + local tax and refund/payable given businessIncome.
   */
  function evaluateTaxScenario(params) {
    var businessIncome = Math.max(0, Math.floor(num(params.businessIncome, 0)));
    var dependents = Math.max(1, Math.floor(num(params.dependents, 1)));
    var extraPersonalDed = Math.max(0, Math.floor(num(params.extraPersonalDed, 0)));
    var nationalPension = Math.max(0, Math.floor(num(params.nationalPension, 0)));
    var yellowUmbrellaPaid = Math.max(0, Math.floor(num(params.yellowUmbrella, 0)));
    var yellowLimit = getYellowUmbrellaLimit(businessIncome);
    var yellowDed = Math.min(yellowUmbrellaPaid, yellowLimit);

    var personalDed = dependents * 1500000 + extraPersonalDed;
    var totalIncomeDed = personalDed + nationalPension + yellowDed;
    var taxableBase = Math.max(0, businessIncome - totalIncomeDed);
    var prog = calcProgressiveTax(taxableBase);

    // Pension savings + IRP tax credit (국세 기준 15% if income <= 45M, else 12%)
    var pensionSavings = clamp(num(params.pensionSavings, 0), 0, 6000000);
    var irp = Math.max(0, num(params.irp, 0));
    var pensionTotalEligible = Math.min(9000000, pensionSavings + irp);
    var pensionCreditRate = businessIncome <= 45000000 ? 0.15 : 0.12;
    var pensionTaxCredit = Math.floor(pensionTotalEligible * pensionCreditRate);

    // Standard tax credit (표준세액공제 70,000 KRW) + 전자신고 세액공제 (20,000 KRW)
    var standardCredit = 70000;
    var eFilingCredit = params.eFiling !== false ? 20000 : 0;
    var doubleEntryCredit = params.doubleEntryCredit ? Math.min(1000000, Math.floor(prog.nationalTax * 0.2)) : 0;

    var totalTaxCredit = pensionTaxCredit + standardCredit + eFilingCredit + doubleEntryCredit;
    var finalNationalTax = Math.max(0, prog.nationalTax - totalTaxCredit);
    var finalLocalTax = Math.floor(finalNationalTax * 0.1);
    var finalTotalTax = finalNationalTax + finalLocalTax;

    var withheldNational = Math.floor(num(params.withheldNational, 0));
    var withheldLocal = Math.floor(num(params.withheldLocal, 0));
    var withheldTotal = withheldNational + withheldLocal;

    // Positive = refund (환급), Negative = additional tax due (추가납부)
    var netRefund = withheldTotal - finalTotalTax;

    return {
      businessIncome: businessIncome,
      personalDed: personalDed,
      nationalPension: nationalPension,
      yellowUmbrellaDed: yellowDed,
      yellowUmbrellaLimit: yellowLimit,
      totalIncomeDed: totalIncomeDed,
      taxableBase: taxableBase,
      marginalRate: prog.rate,
      bracketLabel: prog.bracketLabel,
      calculatedNationalTax: prog.nationalTax,
      pensionTaxCredit: pensionTaxCredit,
      standardCredit: standardCredit,
      eFilingCredit: eFilingCredit,
      doubleEntryCredit: doubleEntryCredit,
      totalTaxCredit: totalTaxCredit,
      finalNationalTax: finalNationalTax,
      finalLocalTax: finalLocalTax,
      finalTotalTax: finalTotalTax,
      withheldTotal: withheldTotal,
      netRefund: netRefund
    };
  }

  /**
   * TAB 1: Compare 3 filing methods (단순경비율 vs 기준경비율 vs 간편장부) for 3.3% freelancer / solo business.
   */
  function compareFreelancerMethods(input) {
    var grossRevenue = Math.max(0, Math.floor(num(input.grossRevenue, 0)));
    var preset = INDUSTRY_PRESETS[input.industryCode] || INDUSTRY_PRESETS['940909'];
    var simpleBase = input.simpleBase != null ? num(input.simpleBase, preset.simpleBase) : preset.simpleBase;
    var simpleExcess = input.simpleExcess != null ? num(input.simpleExcess, preset.simpleExcess) : preset.simpleExcess;
    var standardRate = input.standardRate != null ? num(input.standardRate, preset.standardRate) : preset.standardRate;

    var majorExpenses = Math.max(0, Math.floor(num(input.majorExpenses, 0))); // 주요경비 (매입+임차+인건비)
    var actualExpenses = Math.max(0, Math.floor(num(input.actualExpenses, 0))); // 간편장부 실제 필요경비
    var prevYearRevenue = Math.max(0, Math.floor(num(input.prevYearRevenue, 0)));
    var isNewBusiness = Boolean(input.isNewBusiness);

    // 3.3% withholding (auto-calculated if withheld33Override not supplied)
    var withheldNational = input.withheldOverride != null
      ? Math.floor(num(input.withheldOverride, 0) * (3.0 / 3.3))
      : Math.floor(grossRevenue * 0.03);
    var withheldLocal = input.withheldOverride != null
      ? Math.floor(num(input.withheldOverride, 0)) - withheldNational
      : Math.floor(grossRevenue * 0.003);

    // 1) 단순경비율
    var simpleEligible = isNewBusiness
      ? grossRevenue < 75000000
      : prevYearRevenue < preset.simplePrevLimit;
    var simpleExpense = calcSimpleExpense(grossRevenue, simpleBase, simpleExcess);
    var simpleIncome = Math.max(0, grossRevenue - simpleExpense);

    // 2) 기준경비율 (주요경비 + 매출*기준경비율, 배율상한 2.8배 적용: 소득금액 <= 단순경비율 소득금액 * 2.8)
    var stdRawExpense = majorExpenses + Math.floor(grossRevenue * standardRate);
    var stdRawIncome = Math.max(0, grossRevenue - stdRawExpense);
    var stdCapIncome = Math.floor(simpleIncome * 2.8);
    var stdCapApplied = stdRawIncome > stdCapIncome && simpleIncome > 0;
    var stdIncome = stdCapApplied ? stdCapIncome : stdRawIncome;
    var stdExpense = Math.max(0, grossRevenue - stdIncome);

    // 3) 간편장부 (실제 경비)
    var bookExpense = Math.min(grossRevenue, actualExpenses);
    var bookIncome = Math.max(0, grossRevenue - bookExpense);

    var common = {
      dependents: input.dependents,
      extraPersonalDed: input.extraPersonalDed,
      nationalPension: input.nationalPension,
      yellowUmbrella: input.yellowUmbrella,
      pensionSavings: input.pensionSavings,
      irp: input.irp,
      eFiling: input.eFiling,
      withheldNational: withheldNational,
      withheldLocal: withheldLocal
    };

    var simpleRes = Object.assign({
      key: 'simple',
      label: '단순경비율 추계신고',
      eligible: simpleEligible,
      expense: simpleExpense,
      expenseRatio: grossRevenue > 0 ? Number((simpleExpense / grossRevenue * 100).toFixed(1)) : 0
    }, evaluateTaxScenario(Object.assign({}, common, { businessIncome: simpleIncome })));

    var stdRes = Object.assign({
      key: 'standard',
      label: '기준경비율 추계신고',
      eligible: true,
      capApplied: stdCapApplied,
      expense: stdExpense,
      expenseRatio: grossRevenue > 0 ? Number((stdExpense / grossRevenue * 100).toFixed(1)) : 0
    }, evaluateTaxScenario(Object.assign({}, common, { businessIncome: stdIncome })));

    var bookRes = Object.assign({
      key: 'book',
      label: '간편장부 (실제 경비)',
      eligible: true,
      expense: bookExpense,
      expenseRatio: grossRevenue > 0 ? Number((bookExpense / grossRevenue * 100).toFixed(1)) : 0
    }, evaluateTaxScenario(Object.assign({}, common, {
      businessIncome: bookIncome,
      doubleEntryCredit: Boolean(input.doubleEntryCredit)
    })));

    var methods = [simpleRes, stdRes, bookRes];
    var eligibleMethods = methods.filter(function (m) { return m.eligible; });
    eligibleMethods.sort(function (a, b) { return a.finalTotalTax - b.finalTotalTax; });
    var best = eligibleMethods[0];
    var worst = eligibleMethods[eligibleMethods.length - 1];

    return {
      grossRevenue: grossRevenue,
      preset: preset,
      withheldNational: withheldNational,
      withheldLocal: withheldLocal,
      withheldTotal: withheldNational + withheldLocal,
      simpleEligible: simpleEligible,
      methods: methods,
      bestMethod: best,
      maxSavingsVsWorst: worst.finalTotalTax - best.finalTotalTax
    };
  }

  /**
   * TAB 2: Salary + Side-Hustle (직장인 N잡 종합소득세 합산 + 보수외 소득월액 건보료)
   */
  function calcNJobCombinedTax(input) {
    var grossSalary = Math.max(0, Math.floor(num(input.grossSalary, 0)));
    var salaryDedInfo = calcSalaryDeduction(grossSalary);
    var salaryIncome = salaryDedInfo.earnedIncome;

    var sideRevenue = Math.max(0, Math.floor(num(input.sideRevenue, 0)));
    var sideExpenseRate = clamp(num(input.sideExpenseRate, 64.1), 0, 99) / 100;
    var sideExpense = input.sideExpenseOverride != null && num(input.sideExpenseOverride, -1) >= 0
      ? Math.min(sideRevenue, Math.floor(num(input.sideExpenseOverride, 0)))
      : Math.floor(sideRevenue * sideExpenseRate);
    var sideIncome = Math.max(0, sideRevenue - sideExpense);

    var salaryDeductionsTotal = Math.max(1500000, Math.floor(num(input.salaryDeductionsTotal, 4500000)));
    var salaryPaidTax = Math.max(0, Math.floor(num(input.salaryPaidTax, 0))); // 연말정산 기납부 결정세액 (국세+지방세)
    var sideWithheld33 = input.sideWithheldOverride != null && num(input.sideWithheldOverride, -1) >= 0
      ? Math.floor(num(input.sideWithheldOverride, 0))
      : Math.floor(sideRevenue * 0.033);

    // Salary-only baseline
    var salaryOnlyBase = Math.max(0, salaryIncome - salaryDeductionsTotal);
    var salaryOnlyProg = calcProgressiveTax(salaryOnlyBase);

    // Combined
    var combinedIncome = salaryIncome + sideIncome;
    var combinedBase = Math.max(0, combinedIncome - salaryDeductionsTotal);
    var combinedProg = calcProgressiveTax(combinedBase);

    var incrementalTax = Math.max(0, combinedProg.totalTax - salaryOnlyProg.totalTax);
    var effectiveSideTaxRate = sideIncome > 0 ? Number((incrementalTax / sideIncome * 100).toFixed(2)) : 0;
    var bracketJumped = combinedProg.rate > salaryOnlyProg.rate;

    // Settlement in May: if user entered salaryPaidTax > 0, compare against total; otherwise compare incremental vs 3.3%
    var mayNetRefund = salaryPaidTax > 0
      ? (salaryPaidTax + sideWithheld33) - combinedProg.totalTax
      : sideWithheld33 - incrementalTax;

    // 직장가입자 보수외 소득월액 보험료: 보수외 소득(사업·이자·배당 등) > 2,000만원 시 초과분에 부과
    var excessOver20M = Math.max(0, sideIncome - 20000000);
    var extraAnnualNhis = Math.floor(excessOver20M * NHIS_INCOME_RATE);
    var extraAnnualLtc = Math.floor(extraAnnualNhis * LTC_RATIO);
    var extraMonthlyNhisTotal = Math.floor((extraAnnualNhis + extraAnnualLtc) / 12);

    return {
      grossSalary: grossSalary,
      salaryDeduction: salaryDedInfo.deduction,
      salaryIncome: salaryIncome,
      sideRevenue: sideRevenue,
      sideExpense: sideExpense,
      sideIncome: sideIncome,
      salaryOnlyBase: salaryOnlyBase,
      salaryOnlyTax: salaryOnlyProg.totalTax,
      salaryOnlyRate: salaryOnlyProg.rate,
      combinedBase: combinedBase,
      combinedTax: combinedProg.totalTax,
      combinedRate: combinedProg.rate,
      combinedBracketLabel: combinedProg.bracketLabel,
      bracketJumped: bracketJumped,
      incrementalTax: incrementalTax,
      effectiveSideTaxRate: effectiveSideTaxRate,
      sideWithheld33: sideWithheld33,
      mayNetRefund: mayNetRefund,
      extraMonthlyNhisTotal: extraMonthlyNhisTotal,
      extraAnnualNhisTotal: extraAnnualNhis + extraAnnualLtc,
      nhisSurchargeTriggered: excessOver20M > 0
    };
  }

  /**
   * TAB 3: NHIS Dependent Loss (건보료 피부양자 탈락 진단) & Local Subscriber Estimate
   */
  function evaluateNhisDependent(input) {
    var hasBusinessReg = Boolean(input.hasBusinessReg);
    var businessIncome = Math.max(0, Math.floor(num(input.businessIncome, 0)));
    var financialIncome = Math.max(0, Math.floor(num(input.financialIncome, 0))); // 이자+배당
    var pensionAndOther = Math.max(0, Math.floor(num(input.pensionAndOther, 0))); // 공적연금+기타소득
    var propertyTaxBase = Math.max(0, Math.floor(num(input.propertyTaxBase, 0))); // 재산세 과세표준

    var totalAnnualIncome = businessIncome + financialIncome + pensionAndOther;
    var reasons = [];

    if (totalAnnualIncome > 20000000) {
      reasons.push('연간 합산소득이 2,000만원을 초과합니다 (' + totalAnnualIncome.toLocaleString('ko-KR') + '원).');
    }
    if (hasBusinessReg && businessIncome > 0) {
      reasons.push('사업자등록이 있고 연간 사업소득이 1원 이상 발생하여 탈락 요건에 해당합니다.');
    }
    if (!hasBusinessReg && businessIncome > 5000000) {
      reasons.push('미등록 프리랜서(3.3%) 연간 사업소득이 500만원을 초과합니다.');
    }
    if (propertyTaxBase > 900000000) {
      reasons.push('재산세 과세표준이 9억원을 초과합니다.');
    } else if (propertyTaxBase > 540000000 && totalAnnualIncome > 10000000) {
      reasons.push('재산세 과세표준이 5.4억~9억원 구간이면서 연소득이 1,000만원을 초과합니다.');
    }

    var isDisqualified = reasons.length > 0;

    // Estimate monthly local NHIS premium (2026: income 7.09%, property deduction 1억원, car abolished)
    var monthlyIncomePremium = Math.floor((totalAnnualIncome / 12) * NHIS_INCOME_RATE);
    // Minimum monthly income premium floor (2026 approx 19,780 KRW)
    if (monthlyIncomePremium < 19780) monthlyIncomePremium = 19780;

    var taxableProperty = Math.max(0, propertyTaxBase - 100000000);
    // Simplified NHIS property score approximation (60 grades, ~100 pts per 20M KRW on average)
    var propPoints = taxableProperty > 0 ? Math.min(2500, Math.round(Math.pow(taxableProperty / 1000000, 0.72) * 14.5)) : 0;
    var monthlyPropertyPremium = Math.floor(propPoints * NHIS_PROP_POINT_KRW);
    var monthlyHealth = monthlyIncomePremium + monthlyPropertyPremium;
    var monthlyLtc = Math.floor(monthlyHealth * LTC_RATIO);
    var monthlyTotal = monthlyHealth + monthlyLtc;

    return {
      totalAnnualIncome: totalAnnualIncome,
      isDisqualified: isDisqualified,
      reasons: reasons,
      monthlyIncomePremium: monthlyIncomePremium,
      monthlyPropertyPremium: monthlyPropertyPremium,
      monthlyHealth: monthlyHealth,
      monthlyLtc: monthlyLtc,
      monthlyTotal: monthlyTotal,
      annualTotal: monthlyTotal * 12
    };
  }

  /**
   * TAB 4: Tax-Saving Deduction Leverage Simulator (노란우산 + 연금저축/IRP + 고향사랑기부제)
   */
  function calcTaxSavingLevers(input) {
    var businessIncome = Math.max(0, Math.floor(num(input.businessIncome, 0)));
    var baseDeductions = Math.max(1500000, Math.floor(num(input.baseDeductions, 2500000)));
    var yellowPlanned = Math.max(0, Math.floor(num(input.yellowUmbrella, 0)));
    var pensionSavings = clamp(Math.floor(num(input.pensionSavings, 0)), 0, 6000000);
    var irp = Math.max(0, Math.floor(num(input.irp, 0)));
    var hometownDonation = Math.max(0, Math.floor(num(input.hometownDonation, 0)));

    // Before levers
    var beforeBase = Math.max(0, businessIncome - baseDeductions);
    var beforeProg = calcProgressiveTax(beforeBase);

    // 1) Yellow Umbrella (소득공제)
    var yellowLimit = getYellowUmbrellaLimit(businessIncome);
    var yellowEligible = Math.min(yellowPlanned, yellowLimit);
    var afterYellowBase = Math.max(0, beforeBase - yellowEligible);
    var afterYellowProg = calcProgressiveTax(afterYellowBase);
    var yellowTaxSave = Math.max(0, beforeProg.totalTax - afterYellowProg.totalTax);

    // 2) Pension Savings + IRP (세액공제, 지방세 포함 16.5% / 13.2%)
    var pensionEligible = Math.min(9000000, pensionSavings + irp);
    var pensionRateTotal = businessIncome <= 45000000 ? 0.165 : 0.132;
    var pensionTaxSave = Math.min(afterYellowProg.totalTax, Math.floor(pensionEligible * pensionRateTotal));

    // 3) 고향사랑기부제 (10만원 이하 100% 세액공제 + 10만원 초과분 16.5% + 답례품 30%)
    var hometown100 = Math.min(100000, hometownDonation);
    var hometownExcess = Math.max(0, Math.min(20000000, hometownDonation) - 100000);
    var hometownTaxSave = Math.floor(hometown100 + hometownExcess * 0.165);
    var hometownGift = Math.floor(Math.min(20000000, hometownDonation) * 0.30);

    var totalCashOut = yellowEligible + pensionEligible + hometownDonation;
    var totalTaxSave = Math.min(beforeProg.totalTax, yellowTaxSave + pensionTaxSave + hometownTaxSave);
    var totalBenefitWithGift = totalTaxSave + hometownGift;
    var effectiveYieldPct = totalCashOut > 0 ? Number((totalBenefitWithGift / totalCashOut * 100).toFixed(2)) : 0;

    return {
      beforeTax: beforeProg.totalTax,
      afterTax: Math.max(0, beforeProg.totalTax - totalTaxSave),
      marginalRate: beforeProg.rate,
      yellowLimit: yellowLimit,
      yellowEligible: yellowEligible,
      yellowTaxSave: yellowTaxSave,
      pensionEligible: pensionEligible,
      pensionRateTotalPct: Number((pensionRateTotal * 100).toFixed(1)),
      pensionTaxSave: pensionTaxSave,
      hometownDonation: hometownDonation,
      hometownTaxSave: hometownTaxSave,
      hometownGift: hometownGift,
      totalCashOut: totalCashOut,
      totalTaxSave: totalTaxSave,
      totalBenefitWithGift: totalBenefitWithGift,
      effectiveYieldPct: effectiveYieldPct
    };
  }

  /**
   * Build UTF-8 BOM CSV for the 3-method comparison table or 3.3% client ledger.
   */
  function buildComparisonCsv(result) {
    var lines = [
      ['신고방식', '적용가능여부', '총수입금액', '필요경비', '경비율(%)', '사업소득금액', '소득공제합계', '과세표준', '적용세율(%)', '결정세액(국세+지방세)', '기납부3.3%', '예상환급(+)/추가납부(-)'].join(',')
    ];
    result.methods.forEach(function (m) {
      lines.push([
        '"' + m.label + '"',
        m.eligible ? '가능' : '불가(직전매출초과)',
        result.grossRevenue,
        m.expense,
        m.expenseRatio,
        m.businessIncome,
        m.totalIncomeDed,
        m.taxableBase,
        Math.round(m.marginalRate * 100),
        m.finalTotalTax,
        m.withheldTotal,
        m.netRefund
      ].join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    TAX_BRACKETS: TAX_BRACKETS,
    INDUSTRY_PRESETS: INDUSTRY_PRESETS,
    calcProgressiveTax: calcProgressiveTax,
    calcSalaryDeduction: calcSalaryDeduction,
    getYellowUmbrellaLimit: getYellowUmbrellaLimit,
    calcSimpleExpense: calcSimpleExpense,
    compareFreelancerMethods: compareFreelancerMethods,
    calcNJobCombinedTax: calcNJobCombinedTax,
    evaluateNhisDependent: evaluateNhisDependent,
    calcTaxSavingLevers: calcTaxSavingLevers,
    buildComparisonCsv: buildComparisonCsv
  };
});
