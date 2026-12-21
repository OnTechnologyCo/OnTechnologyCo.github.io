(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCorpVsSoleEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 2026 Korean Tax & Social Insurance Constants
  const CONSTANTS = {
    YEAR: 2026,
    LOCAL_TAX_RATE: 0.10,
    // 2026 국민연금 기준소득월액 (월 40만원 ~ 637만원 추정 반영)
    NPS_MIN_MONTHLY: 400000,
    NPS_MAX_MONTHLY: 6370000,
    NPS_TOTAL_RATE: 0.09,       // 지역가입자 9%, 직장가입자 각 4.5%
    NPS_EMP_RATE: 0.045,
    // 건강보험료율 7.09% (직장 각 3.545%), 장기요양보험료율 건보료의 12.95%
    NHIS_TOTAL_RATE: 0.0709,
    NHIS_EMP_RATE: 0.03545,
    NHIS_MAX_MONTHLY_EMP: 4504170, // 보수월액 상한(본인부담 기준 대략 상한)
    LTC_RATE_OF_NHIS: 0.1295,
    // 산재보험(대표이사 일반 사무/서비스 평균 0.7%, 회사부담), 고용보험(선택)
    WORKERS_COMP_RATE: 0.007,
    EMP_INS_EMP_RATE: 0.009,
    EMP_INS_CORP_RATE: 0.0115,
    // 금융소득종합과세 & 건보 보수외 소득월액보험료 기준
    DIVIDEND_SEPARATE_LIMIT: 20000000,
    DIVIDEND_WITHHOLD_NAT: 0.14,
    DIVIDEND_GROSS_UP_RATE: 0.10, // 2024~2026 귀속 배당가산율 10%
    NHIS_EXTRA_INCOME_THRESHOLD: 20000000,
    // 성실신고확인대상 기준 수입금액
    FAITHFUL_FILING_THRESHOLDS: {
      retail: 1500000000,   // 도소매·이커머스 15억
      mfg_food: 750000000,  // 제조·음식·숙박·건설 7.5억
      service: 500000000    // 서비스·IT·프리랜서·부동산임대 5억
    }
  };

  function clamp(val, min, max) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return Math.min(Math.max(n, min), max);
  }

  function roundWon(v) {
    return Math.round(Number(v) || 0);
  }

  // 2026 종합소득세 8구간 누진세율
  function calcProgressiveIncomeTax(taxableIncome) {
    const base = Math.max(0, Number(taxableIncome) || 0);
    let national = 0;
    let marginalRate = 0.06;

    if (base <= 14000000) {
      national = base * 0.06;
      marginalRate = 0.06;
    } else if (base <= 50000000) {
      national = base * 0.15 - 1260000;
      marginalRate = 0.15;
    } else if (base <= 88000000) {
      national = base * 0.24 - 5760000;
      marginalRate = 0.24;
    } else if (base <= 150000000) {
      national = base * 0.35 - 15440000;
      marginalRate = 0.35;
    } else if (base <= 300000000) {
      national = base * 0.38 - 19940000;
      marginalRate = 0.38;
    } else if (base <= 500000000) {
      national = base * 0.40 - 25940000;
      marginalRate = 0.40;
    } else if (base <= 1000000000) {
      national = base * 0.42 - 35940000;
      marginalRate = 0.42;
    } else {
      national = base * 0.45 - 65940000;
      marginalRate = 0.45;
    }

    national = Math.max(0, roundWon(national));
    const local = roundWon(national * CONSTANTS.LOCAL_TAX_RATE);
    return {
      taxableIncome: roundWon(base),
      national,
      local,
      total: national + local,
      marginalRate
    };
  }

  // 2026 법인세 4구간 누진세율 (2억 이하 9%, 2억~200억 19%, 200억~3,000억 21%, 3,000억 초과 24%)
  function calcCorporateTax(taxableProfit) {
    const base = Math.max(0, Number(taxableProfit) || 0);
    let national = 0;
    let marginalRate = 0.09;

    if (base <= 200000000) {
      national = base * 0.09;
      marginalRate = 0.09;
    } else if (base <= 20000000000) {
      national = 18000000 + (base - 200000000) * 0.19;
      marginalRate = 0.19;
    } else if (base <= 300000000000) {
      national = 18000000 + 19800000000 * 0.19 + (base - 20000000000) * 0.21;
      marginalRate = 0.21;
    } else {
      national = 18000000 + 19800000000 * 0.19 + 280000000000 * 0.21 + (base - 300000000000) * 0.24;
      marginalRate = 0.24;
    }

    national = Math.max(0, roundWon(national));
    const local = roundWon(national * CONSTANTS.LOCAL_TAX_RATE);
    return {
      taxableProfit: roundWon(base),
      national,
      local,
      total: national + local,
      marginalRate
    };
  }

  // 근로소득공제 (소득세법 제47조, 2천만원 한도)
  function calcEarnedIncomeDeduction(grossSalary) {
    const g = Math.max(0, Number(grossSalary) || 0);
    let d = 0;
    if (g <= 5000000) {
      d = g * 0.7;
    } else if (g <= 15000000) {
      d = 3500000 + (g - 5000000) * 0.4;
    } else if (g <= 45000000) {
      d = 7500000 + (g - 15000000) * 0.15;
    } else if (g <= 100000000) {
      d = 12000000 + (g - 45000000) * 0.05;
    } else {
      d = 14750000 + (g - 100000000) * 0.02;
    }
    return roundWon(Math.min(d, 20000000));
  }

  // 근로소득세액공제 (소득세법 제59조)
  function calcEarnedIncomeTaxCredit(calculatedTax, grossSalary) {
    const tax = Math.max(0, Number(calculatedTax) || 0);
    const g = Math.max(0, Number(grossSalary) || 0);
    let credit = tax <= 1300000
      ? tax * 0.55
      : 715000 + (tax - 1300000) * 0.30;

    let limit = 740000;
    if (g <= 33000000) {
      limit = 740000;
    } else if (g <= 70000000) {
      limit = Math.max(660000, 740000 - (g - 33000000) * 0.008);
    } else if (g <= 120000000) {
      limit = Math.max(500000, 660000 - (g - 70000000) * 0.5);
    } else {
      limit = Math.max(200000, 500000 - (g - 120000000) * 0.5);
    }
    return roundWon(Math.min(credit, limit, tax));
  }

  // 지역가입자 국민연금 + 건강보험(재산분 포함 추정)
  function calcRegionalInsurance(annualIncome, propertyTaxBase) {
    const income = Math.max(0, Number(annualIncome) || 0);
    const propBase = Math.max(0, Number(propertyTaxBase) || 0);
    const monthlyIncome = income / 12;

    // 국민연금: 기준소득월액 상하한 적용
    const npsMonthlyBase = monthlyIncome > 0
      ? clamp(monthlyIncome, CONSTANTS.NPS_MIN_MONTHLY, CONSTANTS.NPS_MAX_MONTHLY)
      : 0;
    const npsAnnual = roundWon(npsMonthlyBase * CONSTANTS.NPS_TOTAL_RATE * 12);

    // 건강보험(소득분)
    const nhisIncomeMonthly = Math.min(
      monthlyIncome * CONSTANTS.NHIS_TOTAL_RATE,
      CONSTANTS.NHIS_MAX_MONTHLY_EMP * 2
    );
    // 재산보험료: 과세표준 1억원 기본공제 후 초과분 구간 추정 (간이 실효율 약 0.14%/월 수준)
    const excessProp = Math.max(0, propBase - 100000000);
    const nhisPropMonthly = excessProp > 0 ? Math.min(excessProp * 0.00055, 650000) : 0;

    const nhisAnnual = roundWon((nhisIncomeMonthly + nhisPropMonthly) * 12);
    const ltcAnnual = roundWon(nhisAnnual * CONSTANTS.LTC_RATE_OF_NHIS);

    return {
      npsAnnual,
      nhisAnnual,
      ltcAnnual,
      totalAnnual: npsAnnual + nhisAnnual + ltcAnnual
    };
  }

  // 직장가입자 4대보험 (대표이사 본인부담 + 법인부담)
  function calcEmployeeInsurance(annualSalary, includeEmploymentInsurance) {
    const salary = Math.max(0, Number(annualSalary) || 0);
    const monthly = salary / 12;

    const npsBase = monthly > 0
      ? clamp(monthly, CONSTANTS.NPS_MIN_MONTHLY, CONSTANTS.NPS_MAX_MONTHLY)
      : 0;
    const npsEmp = roundWon(npsBase * CONSTANTS.NPS_EMP_RATE * 12);
    const npsCorp = npsEmp;

    const nhisEmpMonthly = Math.min(monthly * CONSTANTS.NHIS_EMP_RATE, CONSTANTS.NHIS_MAX_MONTHLY_EMP);
    const nhisEmp = roundWon(nhisEmpMonthly * 12);
    const nhisCorp = nhisEmp;

    const ltcEmp = roundWon(nhisEmp * CONSTANTS.LTC_RATE_OF_NHIS);
    const ltcCorp = ltcEmp;

    const empInsEmp = includeEmploymentInsurance ? roundWon(salary * CONSTANTS.EMP_INS_EMP_RATE) : 0;
    const empInsCorp = includeEmploymentInsurance ? roundWon(salary * CONSTANTS.EMP_INS_CORP_RATE) : 0;
    const workersCompCorp = roundWon(salary * CONSTANTS.WORKERS_COMP_RATE);

    const employeeTotal = npsEmp + nhisEmp + ltcEmp + empInsEmp;
    const companyTotal = npsCorp + nhisCorp + ltcCorp + empInsCorp + workersCompCorp;

    return {
      npsEmp,
      npsCorp,
      nhisEmp,
      nhisCorp,
      ltcEmp,
      ltcCorp,
      empInsEmp,
      empInsCorp,
      workersCompCorp,
      employeeTotal,
      companyTotal,
      grandTotal: employeeTotal + companyTotal
    };
  }

  // 개인사업자 종합소득세 + 지역가입자 4대보험 + 순수익 계산
  function calcSoleProprietor(input) {
    const operatingProfit = Math.max(0, Number(input.operatingProfit) || 0);
    const annualRevenue = Math.max(operatingProfit, Number(input.annualRevenue) || operatingProfit * 3);
    const sector = input.sector || 'retail';
    const dependents = Math.max(1, Math.floor(Number(input.dependents) || 1));
    const yellowUmbrella = clamp(input.yellowUmbrella || 0, 0, 6000000);
    const propertyTaxBase = Math.max(0, Number(input.propertyTaxBase) || 0);
    const extraDeductions = Math.max(0, Number(input.extraDeductions) || 0);

    // 성실신고확인대상 판정
    const faithfulThreshold = CONSTANTS.FAITHFUL_FILING_THRESHOLDS[sector] || 1500000000;
    const isFaithfulFiling = annualRevenue >= faithfulThreshold;

    // 지역가입자 4대보험 (사업소득 기준)
    const insurance = calcRegionalInsurance(operatingProfit, propertyTaxBase);

    // 소득공제: 기본공제(150만×인원) + 국민연금 전액 + 노란우산공제 + 기타공제
    // (건강보험료는 사업자 필요경비 산입 가능하나, 여기서는 영업이익에서 건보·장기요양을 소득공제/경비 반영)
    const personalDeduction = dependents * 1500000;
    const taxableIncome = Math.max(
      0,
      operatingProfit - personalDeduction - insurance.npsAnnual - yellowUmbrella - extraDeductions
    );

    const incomeTax = calcProgressiveIncomeTax(taxableIncome);
    // 표준세액공제 7만원 적용
    const standardCredit = Math.min(70000, incomeTax.national);
    const nationalTax = Math.max(0, incomeTax.national - standardCredit);
    const localTax = roundWon(nationalTax * CONSTANTS.LOCAL_TAX_RATE);
    const totalTax = nationalTax + localTax;

    const totalBurden = totalTax + insurance.totalAnnual;
    const netIncome = operatingProfit - totalBurden;
    const effectiveRate = operatingProfit > 0 ? (totalBurden / operatingProfit) * 100 : 0;

    return {
      operatingProfit: roundWon(operatingProfit),
      annualRevenue: roundWon(annualRevenue),
      sector,
      faithfulThreshold,
      isFaithfulFiling,
      taxableIncome: roundWon(taxableIncome),
      nationalTax,
      localTax,
      totalTax,
      marginalRate: incomeTax.marginalRate,
      insurance,
      totalBurden: roundWon(totalBurden),
      netIncome: roundWon(netIncome),
      effectiveRate: Number(effectiveRate.toFixed(2))
    };
  }

  // 법인사업자(법인세 + 대표이사 급여 근로소득세 + 직장 4대보험 + 배당소득세 + 사내유보금) 계산
  function calcCorporation(input) {
    const operatingProfit = Math.max(0, Number(input.operatingProfit) || 0);
    const ceoSalary = clamp(input.ceoSalary || 0, 0, operatingProfit);
    const requestedDividend = Math.max(0, Number(input.ceoDividend) || 0);
    const dependents = Math.max(1, Math.floor(Number(input.dependents) || 1));
    const includeEmploymentInsurance = Boolean(input.includeEmploymentInsurance);
    const extraDeductions = Math.max(0, Number(input.extraDeductions) || 0);

    // 1. 직장가입자 4대보험 (대표이사 급여 기준)
    const insurance = calcEmployeeInsurance(ceoSalary, includeEmploymentInsurance);

    // 2. 법인 과세표준 = 영업이익 - 대표이사 급여 - 법인부담 4대보험
    const corpTaxableProfit = Math.max(0, operatingProfit - ceoSalary - insurance.companyTotal);
    const corpTax = calcCorporateTax(corpTaxableProfit);
    const corpNetProfitAfterTax = Math.max(0, corpTaxableProfit - corpTax.total);

    // 실제 배당가능이익 한도 내 배당
    const actualDividend = Math.min(requestedDividend, corpNetProfitAfterTax);
    const retainedEarnings = Math.max(0, corpNetProfitAfterTax - actualDividend);

    // 3. 대표이사 근로소득 과세표준
    const earnedDeduction = calcEarnedIncomeDeduction(ceoSalary);
    const earnedIncomeAmount = Math.max(0, ceoSalary - earnedDeduction);
    const personalDeduction = dependents * 1500000;
    const salaryTaxableBase = Math.max(
      0,
      earnedIncomeAmount - personalDeduction - insurance.employeeTotal - extraDeductions
    );

    const salaryOnlyTaxRaw = calcProgressiveIncomeTax(salaryTaxableBase);
    const earnedCredit = calcEarnedIncomeTaxCredit(salaryOnlyTaxRaw.national, ceoSalary);
    const salaryNationalTax = Math.max(0, salaryOnlyTaxRaw.national - earnedCredit);
    const salaryLocalTax = roundWon(salaryNationalTax * CONSTANTS.LOCAL_TAX_RATE);
    const salaryTotalTax = salaryNationalTax + salaryLocalTax;

    // 4. 배당소득세 (2,000만원 이하 15.4% 분리과세, 초과 시 금융소득종합과세 + 10% Gross-up 배당세액공제)
    const isFinancialComprehensive = actualDividend > CONSTANTS.DIVIDEND_SEPARATE_LIMIT;
    let dividendNationalTax = 0;
    let dividendLocalTax = 0;

    if (!isFinancialComprehensive) {
      dividendNationalTax = roundWon(actualDividend * CONSTANTS.DIVIDEND_WITHHOLD_NAT);
      dividendLocalTax = roundWon(dividendNationalTax * CONSTANTS.LOCAL_TAX_RATE);
    } else {
      const excessDiv = actualDividend - CONSTANTS.DIVIDEND_SEPARATE_LIMIT;
      const grossUp = roundWon(excessDiv * CONSTANTS.DIVIDEND_GROSS_UP_RATE);
      const separatePartNat = roundWon(CONSTANTS.DIVIDEND_SEPARATE_LIMIT * CONSTANTS.DIVIDEND_WITHHOLD_NAT);

      // 비교과세: Max(종합과세 산출세액 - 배당세액공제, 전체 14% 분리과세)
      const combinedBase = salaryTaxableBase + excessDiv + grossUp;
      const combinedTaxRaw = calcProgressiveIncomeTax(combinedBase);
      const combinedEarnedCredit = calcEarnedIncomeTaxCredit(salaryOnlyTaxRaw.national, ceoSalary);
      const methodA = Math.max(0, combinedTaxRaw.national - combinedEarnedCredit - grossUp) + separatePartNat;
      const methodB = salaryNationalTax + roundWon(actualDividend * CONSTANTS.DIVIDEND_WITHHOLD_NAT);

      const totalPersonalNat = Math.max(methodA, methodB);
      dividendNationalTax = Math.max(0, totalPersonalNat - salaryNationalTax);
      dividendLocalTax = roundWon(dividendNationalTax * CONSTANTS.LOCAL_TAX_RATE);
    }
    const dividendTotalTax = dividendNationalTax + dividendLocalTax;

    // 5. 건강보험 보수외 소득월액보험료 (배당 2,000만원 초과분)
    const extraNhisBase = Math.max(0, actualDividend - CONSTANTS.NHIS_EXTRA_INCOME_THRESHOLD);
    const extraNhis = roundWon(extraNhisBase * CONSTANTS.NHIS_TOTAL_RATE);
    const extraLtc = roundWon(extraNhis * CONSTANTS.LTC_RATE_OF_NHIS);
    const extraNhisTotal = extraNhis + extraLtc;

    // 6. 집계
    const ceoPersonalNetCash = ceoSalary - salaryTotalTax - insurance.employeeTotal
      + actualDividend - dividendTotalTax - extraNhisTotal;
    const totalTaxesOnly = corpTax.total + salaryTotalTax + dividendTotalTax;
    const totalInsuranceAll = insurance.grandTotal + extraNhisTotal;
    const totalBurden = totalTaxesOnly + totalInsuranceAll;
    const totalWealthRetained = ceoPersonalNetCash + retainedEarnings;
    const effectiveRate = operatingProfit > 0 ? (totalBurden / operatingProfit) * 100 : 0;

    return {
      operatingProfit: roundWon(operatingProfit),
      ceoSalary: roundWon(ceoSalary),
      actualDividend: roundWon(actualDividend),
      corpTaxableProfit: roundWon(corpTaxableProfit),
      corpTax,
      corpNetProfitAfterTax: roundWon(corpNetProfitAfterTax),
      retainedEarnings: roundWon(retainedEarnings),
      salaryTaxableBase: roundWon(salaryTaxableBase),
      salaryNationalTax,
      salaryLocalTax,
      salaryTotalTax,
      dividendNationalTax,
      dividendLocalTax,
      dividendTotalTax,
      isFinancialComprehensive,
      extraNhisTotal,
      insurance,
      totalTaxesOnly: roundWon(totalTaxesOnly),
      totalInsuranceAll: roundWon(totalInsuranceAll),
      totalBurden: roundWon(totalBurden),
      ceoPersonalNetCash: roundWon(ceoPersonalNetCash),
      totalWealthRetained: roundWon(totalWealthRetained),
      effectiveRate: Number(effectiveRate.toFixed(2))
    };
  }

  // 개인 vs 법인 손익분기 영업이익 자동 탐색
  function findBreakevenProfit(baseInput) {
    const salaryRatio = baseInput.operatingProfit > 0
      ? clamp((baseInput.ceoSalary || 60000000) / baseInput.operatingProfit, 0.2, 0.85)
      : 0.5;
    let breakeven = null;

    for (let p = 30000000; p <= 400000000; p += 5000000) {
      const s = calcSoleProprietor(Object.assign({}, baseInput, { operatingProfit: p }));
      const testSalary = Math.min(Math.max(36000000, roundWon(p * salaryRatio)), p);
      const c = calcCorporation(Object.assign({}, baseInput, {
        operatingProfit: p,
        ceoSalary: testSalary,
        ceoDividend: Math.min(baseInput.ceoDividend || 0, 20000000)
      }));
      if (c.totalBurden < s.totalBurden) {
        breakeven = p;
        break;
      }
    }
    return breakeven;
  }

  // 개인 vs 법인 종합 비교
  function compareSoleVsCorp(input) {
    const sole = calcSoleProprietor(input);
    const corp = calcCorporation(input);
    const annualSavings = sole.totalBurden - corp.totalBurden;
    const fiveYearSavings = annualSavings * 5;
    const breakevenProfit = findBreakevenProfit(input);

    const warnings = [];
    if (sole.isFaithfulFiling) {
      warnings.push('매출액이 업종별 성실신고확인 대상 기준 이상입니다. 개인사업자 유지 시 세무검증 비용 및 세무조사 리스크가 높아 법인전환 우선 검토 대상입니다.');
    }
    if (corp.isFinancialComprehensive) {
      warnings.push('대표이사 배당금이 연 2,000만원을 초과하여 금융소득종합과세 및 건강보험 보수외 소득월액보험료가 추가 부과됩니다.');
    }
    if (corp.ceoSalary < 24000000 && input.operatingProfit >= 80000000) {
      warnings.push('대표이사 급여가 너무 낮으면 생활비 조달을 위한 가지급금(연 4.6% 인정이자) 리스크가 발생할 수 있습니다.');
    }
    if (corp.retainedEarnings > 0) {
      warnings.push('사내유보금(' + Math.round(corp.retainedEarnings / 10000).toLocaleString('ko-KR') + '만원)은 법인 자금이며, 향후 배당·퇴직금·자사주 등으로 인출 시 추가 과세가 발생합니다.');
    }

    let recommendation = '법인전환 검토 권장';
    if (annualSavings >= 10000000) {
      recommendation = '법인전환 강력 추천 (연 1,000만원 이상 절세)';
    } else if (annualSavings >= 3000000) {
      recommendation = '법인전환 유리 (기장료·자금인출 계획 병행 검토)';
    } else if (annualSavings > 0) {
      recommendation = '근소한 법인 우위 (초기비용·관리부담 고려 시 신중 검토)';
    } else {
      recommendation = '개인사업자 유지 유리 (현재 영업이익·급여 구조 기준)';
    }

    return {
      sole,
      corp,
      annualSavings: roundWon(annualSavings),
      fiveYearSavings: roundWon(fiveYearSavings),
      breakevenProfit,
      recommendation,
      warnings
    };
  }

  // 대표이사 급여 vs 배당 황금비율 그리드 최적화
  function optimizeSalaryDividend(input) {
    const operatingProfit = Math.max(0, Number(input.operatingProfit) || 0);
    const minPersonalCash = Math.max(0, Number(input.minPersonalCash) || 0);
    const candidates = [];

    const maxSal = Math.min(operatingProfit, 240000000);
    const salStep = operatingProfit >= 150000000 ? 12000000 : 6000000;
    const dividendOptions = [0, 10000000, 15000000, 20000000, 30000000, 50000000];

    for (let sal = 24000000; sal <= maxSal; sal += salStep) {
      for (let i = 0; i < dividendOptions.length; i++) {
        const div = dividendOptions[i];
        const res = calcCorporation(Object.assign({}, input, {
          ceoSalary: sal,
          ceoDividend: div
        }));
        if (res.actualDividend !== div && div > 0) continue;
        if (minPersonalCash > 0 && res.ceoPersonalNetCash < minPersonalCash) continue;
        candidates.push({
          ceoSalary: res.ceoSalary,
          monthlySalary: roundWon(res.ceoSalary / 12),
          ceoDividend: res.actualDividend,
          ceoPersonalNetCash: res.ceoPersonalNetCash,
          retainedEarnings: res.retainedEarnings,
          totalBurden: res.totalBurden,
          effectiveRate: res.effectiveRate,
          isFinancialComprehensive: res.isFinancialComprehensive
        });
      }
    }

    candidates.sort(function (a, b) {
      return a.totalBurden - b.totalBurden;
    });

    return {
      operatingProfit: roundWon(operatingProfit),
      minPersonalCash: roundWon(minPersonalCash),
      totalTested: candidates.length,
      topPlans: candidates.slice(0, 5)
    };
  }

  // 법인전환 초기비용 + 등록면허세(과밀억제권역 3배 중과) + 회수기간
  function calcConversionCostAndPayback(input) {
    const capital = Math.max(1000000, Number(input.capital) || 10000000);
    const isOverpopulatedZone = Boolean(input.isOverpopulatedZone);
    const isStartupTaxExempt = Boolean(input.isStartupTaxExempt);
    const method = input.conversionMethod || 'comprehensive'; // general | comprehensive | inkind
    const soleBookkeepingMonthly = Math.max(0, Number(input.soleBookkeepingMonthly) || 110000);
    const corpBookkeepingMonthly = Math.max(0, Number(input.corpBookkeepingMonthly) || 220000);
    const annualAdjustmentDiff = Math.max(0, Number(input.annualAdjustmentDiff) || 550000);
    const annualTaxSavings = Number(input.annualTaxSavings) || 0;

    // 등록면허세: 자본금의 0.4% (최소 112,500원), 과밀억제권역 3배 중과 (창업중소기업 감면 시 면제)
    let regTaxBase = Math.max(112500, roundWon(capital * 0.004));
    let regTax = isOverpopulatedZone ? regTaxBase * 3 : regTaxBase;
    if (isStartupTaxExempt) {
      regTax = 0;
    }
    const eduTax = roundWon(regTax * 0.20);
    const govFees = 50000; // 등기수수료·증지대·인감

    // 법무사/세무사 전환 수수료 추정
    const professionalFeeMap = {
      general: 1200000,       // 일반사업양수도
      comprehensive: 1800000, // 포괄양수도
      inkind: 4500000         // 현물출자(감정평가 포함)
    };
    const professionalFee = professionalFeeMap[method] || 1800000;
    const totalInitialCost = regTax + eduTax + govFees + professionalFee;

    const annualExtraOperatingCost = (corpBookkeepingMonthly - soleBookkeepingMonthly) * 12 + annualAdjustmentDiff;
    const netAnnualBenefit = annualTaxSavings - annualExtraOperatingCost;
    const paybackMonths = netAnnualBenefit > 0
      ? Number(((totalInitialCost / netAnnualBenefit) * 12).toFixed(1))
      : null;

    return {
      capital: roundWon(capital),
      isOverpopulatedZone,
      isStartupTaxExempt,
      method,
      regTax: roundWon(regTax),
      eduTax: roundWon(eduTax),
      govFees,
      professionalFee,
      totalInitialCost: roundWon(totalInitialCost),
      annualExtraOperatingCost: roundWon(annualExtraOperatingCost),
      netAnnualBenefit: roundWon(netAnnualBenefit),
      paybackMonths
    };
  }

  // 영업이익 구간별 시뮬레이션 테이블 (5천만 ~ 5억)
  function buildProfitSweepTable(baseInput) {
    const profits = [
      50000000, 80000000, 100000000, 120000000, 150000000,
      200000000, 250000000, 300000000, 400000000, 500000000
    ];
    const ratio = baseInput.operatingProfit > 0
      ? clamp((baseInput.ceoSalary || 60000000) / baseInput.operatingProfit, 0.25, 0.75)
      : 0.45;

    return profits.map(function (p) {
      const s = calcSoleProprietor(Object.assign({}, baseInput, { operatingProfit: p }));
      const sal = Math.min(p, Math.max(36000000, roundWon((p * ratio) / 1000000) * 1000000));
      const div = Math.min(baseInput.ceoDividend || 20000000, 20000000);
      const c = calcCorporation(Object.assign({}, baseInput, {
        operatingProfit: p,
        ceoSalary: sal,
        ceoDividend: div
      }));
      const savings = s.totalBurden - c.totalBurden;
      return {
        operatingProfit: p,
        ceoSalary: c.ceoSalary,
        ceoDividend: c.actualDividend,
        soleTotalBurden: s.totalBurden,
        soleEffectiveRate: s.effectiveRate,
        corpTotalBurden: c.totalBurden,
        corpEffectiveRate: c.effectiveRate,
        annualSavings: savings,
        winner: savings >= 0 ? '법인 유리' : '개인 유리'
      };
    });
  }

  function escapeCsvCell(v) {
    const str = String(v == null ? '' : v);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function sweepRowsToCsv(rows) {
    const header = [
      '연간영업이익(원)',
      '대표이사급여(원)',
      '대표이사배당(원)',
      '개인총세부담(원)',
      '개인실효부담률(%)',
      '법인총세부담(원)',
      '법인실효부담률(%)',
      '연간절세액(원)',
      '판정'
    ];
    const lines = [header.map(escapeCsvCell).join(',')];
    (rows || []).forEach(function (r) {
      lines.push([
        r.operatingProfit,
        r.ceoSalary,
        r.ceoDividend,
        r.soleTotalBurden,
        r.soleEffectiveRate,
        r.corpTotalBurden,
        r.corpEffectiveRate,
        r.annualSavings,
        r.winner
      ].map(escapeCsvCell).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    CONSTANTS,
    calcProgressiveIncomeTax,
    calcCorporateTax,
    calcEarnedIncomeDeduction,
    calcEarnedIncomeTaxCredit,
    calcRegionalInsurance,
    calcEmployeeInsurance,
    calcSoleProprietor,
    calcCorporation,
    findBreakevenProfit,
    compareSoleVsCorp,
    optimizeSalaryDividend,
    calcConversionCostAndPayback,
    buildProfitSweepTable,
    sweepRowsToCsv
  };
}));
