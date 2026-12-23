/**
 * K-Health Insurance & NHIS Pro v1.0 — 2026 Korean NHIS Calculation Engine
 * 100% client-side pure JS (browser global + CommonJS/ESM compatible)
 *
 * 2026 Statutory Reference Parameters (국민건강보험공단):
 * - Health Insurance Rate: 7.09% (Employee 3.545% + Employer 3.545%; Regional/Extra-Income 7.09%)
 * - Long-Term Care (장기요양보험) Rate: 12.95% of Health Insurance Premium
 * - Regional Property Score Unit Price: 208.4 KRW / point (60-grade property table)
 * - Regional Property Basic Deduction: 100,000,000 KRW (1억 원 정액 공제, 자동차 보험료 완전 폐지)
 * - Extra-Income (보수외소득월액) Threshold: 20,000,000 KRW / year
 * - Dependent (피부양자) Thresholds:
 *     - Annual Income <= 20,000,000 KRW
 *     - Registered Business Income == 0 KRW (5,000,000 KRW for disabled/veteran)
 *     - Unregistered Business Income <= 5,000,000 KRW
 *     - Property Tax Base <= 540,000,000 KRW (or 540M~900M with Income <= 10,000,000 KRW)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KHealthInsuranceEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CONSTANTS_2026 = {
    HEALTH_RATE: 0.0709,
    EMPLOYEE_HEALTH_RATE: 0.03545,
    LTC_RATIO_OF_HEALTH: 0.1295,
    PROPERTY_POINT_UNIT_KRW: 208.4,
    PROPERTY_BASIC_DEDUCTION: 100000000, // 1억 원
    HOUSING_DEBT_DEDUCTION_CAP: 50000000, // 실거주 주택금융부채 공제 상한 5천만 원 (평가액 기준)
    RENT_DEPOSIT_RATIO: 0.30, // 전월세 보증금 30% 평가
    REGIONAL_MIN_MONTHLY_HEALTH: 19780, // 지역가입자 최저 월 건강보험료
    EMPLOYEE_MAX_MONTHLY_HEALTH: 4504170, // 직장가입자 본인부담 월 건보료 상한 (보수월액 상한 기준)
    EXTRA_INCOME_THRESHOLD: 20000000, // 보수외소득월액 연 2,000만 원 공제
    DEPENDENT_INCOME_LIMIT: 20000000, // 피부양자 연 합산소득 한도
    DEPENDENT_MID_PROP_INCOME_LIMIT: 10000000, // 재산과표 5.4억~9억 구간 소득 한도
    DEPENDENT_PROP_SAFE_LIMIT: 540000000, // 재산과표 5억 4천만 원
    DEPENDENT_PROP_HARD_LIMIT: 900000000, // 재산과표 9억 원
    DEPENDENT_UNREG_BIZ_LIMIT: 5000000, // 미등록 사업자 사업소득 한도
    DEPENDENT_DISABLED_BIZ_LIMIT: 5000000, // 장애인·국가유공자 등록 사업소득 한도
    VOLUNTARY_CONTINUATION_MAX_MONTHS: 36, // 임의계속가입 최대 36개월
    PENSION_REGIONAL_WEIGHT: 0.50, // 지역가입자 공적연금·근로소득 반영비율 50%
    WON_TRUNC: 10 // 건강보험료 10원 미만 절사
  };

  // Simplified 2026 NHIS 60-grade Property Score Table (과세표준 공제 후 금액 상한 -> 점수)
  // Closely tracks official 국민건강보험법 시행령 [별표 4] 재산등급별 점수표
  const PROPERTY_SCORE_BRACKETS = [
    { max: 4500000, points: 22 },
    { max: 9000000, points: 44 },
    { max: 13500000, points: 68 },
    { max: 18000000, points: 93 },
    { max: 22500000, points: 118 },
    { max: 27000000, points: 143 },
    { max: 31500000, points: 168 },
    { max: 36000000, points: 193 },
    { max: 40500000, points: 218 },
    { max: 45000000, points: 243 },
    { max: 50000000, points: 270 },
    { max: 60000000, points: 318 },
    { max: 70000000, points: 365 },
    { max: 80000000, points: 412 },
    { max: 90000000, points: 458 },
    { max: 100000000, points: 502 },
    { max: 120000000, points: 560 },
    { max: 140000000, points: 615 },
    { max: 160000000, points: 668 },
    { max: 180000000, points: 718 },
    { max: 200000000, points: 765 },
    { max: 230000000, points: 820 },
    { max: 260000000, points: 872 },
    { max: 300000000, points: 935 },
    { max: 350000000, points: 1005 },
    { max: 400000000, points: 1072 },
    { max: 450000000, points: 1135 },
    { max: 500000000, points: 1195 },
    { max: 600000000, points: 1295 },
    { max: 700000000, points: 1388 },
    { max: 800000000, points: 1472 },
    { max: 900000000, points: 1550 },
    { max: 1000000000, points: 1622 },
    { max: 1200000000, points: 1735 },
    { max: 1500000000, points: 1875 },
    { max: 2000000000, points: 2060 },
    { max: 3000000000, points: 2320 },
    { max: 4500000000, points: 2620 },
    { max: Infinity, points: 2950 }
  ];

  function toNum(v, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) return fallback || 0;
    return n;
  }

  function trunc10(v) {
    return Math.floor(Math.max(0, v) / 10) * 10;
  }

  /**
   * Look up regional property points from net taxable property base (after 1억 deduction & debt deduction)
   */
  function getPropertyPoints(netPropertyTaxBase) {
    const base = toNum(netPropertyTaxBase, 0);
    if (base <= 0) return { grade: 0, points: 0 };
    for (let i = 0; i < PROPERTY_SCORE_BRACKETS.length; i++) {
      if (base <= PROPERTY_SCORE_BRACKETS[i].max) {
        return { grade: i + 1, points: PROPERTY_SCORE_BRACKETS[i].points };
      }
    }
    const last = PROPERTY_SCORE_BRACKETS[PROPERTY_SCORE_BRACKETS.length - 1];
    return { grade: PROPERTY_SCORE_BRACKETS.length, points: last.points };
  }

  /**
   * 1. Regional Subscriber (지역가입자) Monthly & Annual NHIS Calculation
   */
  function calcRegionalNHIS(input) {
    const businessIncome = toNum(input.businessIncome, 0);
    const financialIncome = toNum(input.financialIncome, 0);
    const publicPensionIncome = toNum(input.publicPensionIncome, 0);
    const earnedOtherIncome = toNum(input.earnedOtherIncome, 0);
    const propertyTaxBase = toNum(input.propertyTaxBase, 0);
    const rentDeposit = toNum(input.rentDeposit, 0);
    const housingDebtDeduction = Math.min(
      toNum(input.housingDebtDeduction, 0),
      CONSTANTS_2026.HOUSING_DEBT_DEDUCTION_CAP
    );

    // Regional NHIS income valuation:
    // Business & financial (over 10M or reported) = 100%, Public pension & earned = 50%
    const assessedFinancial = financialIncome > 10000000 ? financialIncome : 0;
    const assessedAnnualIncome =
      businessIncome +
      assessedFinancial +
      publicPensionIncome * CONSTANTS_2026.PENSION_REGIONAL_WEIGHT +
      earnedOtherIncome * CONSTANTS_2026.PENSION_REGIONAL_WEIGHT;

    const monthlyAssessedIncome = assessedAnnualIncome / 12;
    const rawIncomeHealth = monthlyAssessedIncome * CONSTANTS_2026.HEALTH_RATE;
    const incomeHealthMonthly = Math.max(
      CONSTANTS_2026.REGIONAL_MIN_MONTHLY_HEALTH,
      trunc10(rawIncomeHealth)
    );

    // Property valuation: propertyTaxBase + rentDeposit * 30% - 1억 basic deduction - housing debt deduction
    const assessedRent = rentDeposit * CONSTANTS_2026.RENT_DEPOSIT_RATIO;
    const grossPropertyBase = propertyTaxBase + assessedRent;
    const netPropertyBase = Math.max(
      0,
      grossPropertyBase - CONSTANTS_2026.PROPERTY_BASIC_DEDUCTION - housingDebtDeduction
    );

    const propInfo = getPropertyPoints(netPropertyBase);
    const propertyHealthMonthly = trunc10(propInfo.points * CONSTANTS_2026.PROPERTY_POINT_UNIT_KRW);

    const totalHealthMonthly = Math.min(
      CONSTANTS_2026.EMPLOYEE_MAX_MONTHLY_HEALTH * 2,
      incomeHealthMonthly + propertyHealthMonthly
    );
    const ltcMonthly = trunc10(totalHealthMonthly * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const totalMonthly = totalHealthMonthly + ltcMonthly;
    const totalAnnual = totalMonthly * 12;

    const rawTotalAnnualIncome = businessIncome + financialIncome + publicPensionIncome + earnedOtherIncome;
    const effectiveBurdenPct = rawTotalAnnualIncome > 0
      ? Number(((totalAnnual / rawTotalAnnualIncome) * 100).toFixed(2))
      : 0;

    return {
      assessedAnnualIncome: Math.round(assessedAnnualIncome),
      assessedFinancial: Math.round(assessedFinancial),
      grossPropertyBase: Math.round(grossPropertyBase),
      netPropertyBase: Math.round(netPropertyBase),
      propertyGrade: propInfo.grade,
      propertyPoints: propInfo.points,
      incomeHealthMonthly,
      propertyHealthMonthly,
      totalHealthMonthly,
      ltcMonthly,
      totalMonthly,
      totalAnnual,
      effectiveBurdenPct
    };
  }

  /**
   * 2. Dependent Eligibility & Safe-Zone Check (피부양자 자격 유지·탈락 판정)
   */
  function checkDependentEligibility(input) {
    const financialIncome = toNum(input.financialIncome, 0);
    const publicPensionIncome = toNum(input.publicPensionIncome, 0);
    const businessIncome = toNum(input.businessIncome, 0);
    const otherIncome = toNum(input.otherIncome, 0);
    const hasBusinessReg = Boolean(input.hasBusinessReg);
    const hasRentalIncome = Boolean(input.hasRentalIncome);
    const isDisabledOrVeteran = Boolean(input.isDisabledOrVeteran);
    const propertyTaxBase = toNum(input.propertyTaxBase, 0);
    const hasSpouseDependent = Boolean(input.hasSpouseDependent);

    // Note: For dependent check, public pension is counted at 100% (unlike regional 50%)!
    // Financial income > 10M is included in full; <= 10M is excluded from NHIS dependent income test.
    const countedFinancial = financialIncome > 10000000 ? financialIncome : 0;
    const totalCountedIncome = countedFinancial + publicPensionIncome + businessIncome + otherIncome;

    const failReasons = [];
    const warnings = [];
    const actionPlans = [];

    // Rule 1: Income limit (20M)
    if (totalCountedIncome > CONSTANTS_2026.DEPENDENT_INCOME_LIMIT) {
      failReasons.push(
        '연 합산소득 ' + Math.round(totalCountedIncome).toLocaleString('ko-KR') +
        '원이 피부양자 기준(2,000만 원)을 ' +
        Math.round(totalCountedIncome - CONSTANTS_2026.DEPENDENT_INCOME_LIMIT).toLocaleString('ko-KR') +
        '원 초과합니다.'
      );
    }

    // Rule 2: Business income
    const regBizLimit = isDisabledOrVeteran ? CONSTANTS_2026.DEPENDENT_DISABLED_BIZ_LIMIT : 0;
    if (hasBusinessReg && businessIncome > regBizLimit) {
      failReasons.push(
        isDisabledOrVeteran
          ? '사업자등록 보유(장애인·유공자 특례) 사업소득이 500만 원을 초과했습니다.'
          : '사업자등록이 있는 상태에서 사업소득이 1원 이상 발생해 피부양자 자격이 탈락합니다.'
      );
    } else if (!hasBusinessReg && businessIncome > CONSTANTS_2026.DEPENDENT_UNREG_BIZ_LIMIT) {
      failReasons.push(
        '미등록 프리랜서 사업소득(' + Math.round(businessIncome).toLocaleString('ko-KR') +
        '원)이 연간 500만 원 한도를 초과했습니다.'
      );
    }

    // Rule 3: Rental income
    if (hasRentalIncome) {
      failReasons.push(
        '주택임대소득은 사업자등록 여부와 무관하게 과세 대상 소득 발생 시 피부양자 탈락 사유가 됩니다.'
      );
    }

    // Rule 4: Property tax base
    let applicableIncomeLimit = CONSTANTS_2026.DEPENDENT_INCOME_LIMIT;
    if (propertyTaxBase > CONSTANTS_2026.DEPENDENT_PROP_HARD_LIMIT) {
      failReasons.push(
        '재산세 과세표준(' + Math.round(propertyTaxBase).toLocaleString('ko-KR') +
        '원)이 9억 원을 초과하여 소득과 무관하게 탈락합니다.'
      );
    } else if (propertyTaxBase > CONSTANTS_2026.DEPENDENT_PROP_SAFE_LIMIT) {
      applicableIncomeLimit = CONSTANTS_2026.DEPENDENT_MID_PROP_INCOME_LIMIT;
      if (totalCountedIncome > CONSTANTS_2026.DEPENDENT_MID_PROP_INCOME_LIMIT) {
        failReasons.push(
          '재산세 과세표준이 5.4억~9억 원 구간이므로 연 합산소득이 1,000만 원 이하여야 하나, 현재 ' +
          Math.round(totalCountedIncome).toLocaleString('ko-KR') + '원으로 초과했습니다.'
        );
      } else {
        warnings.push('재산과표 5.4억~9억 원 구간입니다. 연 합산소득이 1,000만 원을 넘지 않도록 주의하세요.');
      }
    }

    const eligible = failReasons.length === 0;
    const incomeMargin = applicableIncomeLimit - totalCountedIncome;
    const propSafeMargin = CONSTANTS_2026.DEPENDENT_PROP_SAFE_LIMIT - propertyTaxBase;
    const propHardMargin = CONSTANTS_2026.DEPENDENT_PROP_HARD_LIMIT - propertyTaxBase;

    if (eligible && incomeMargin <= 3000000) {
      warnings.push('소득 여유 한도가 300만 원 이하입니다. 이자·배당 만기 분산이나 연금 개시 시점 조정을 권장합니다.');
    }
    if (!eligible && hasSpouseDependent) {
      warnings.push('부부 중 1명이 소득/사업자 요건으로 피부양자에서 탈락하면 배우자도 동반 탈락할 수 있습니다.');
    }

    // Estimate regional shock if disqualified
    const regionalEst = calcRegionalNHIS({
      businessIncome,
      financialIncome,
      publicPensionIncome,
      earnedOtherIncome: otherIncome,
      propertyTaxBase,
      rentDeposit: 0,
      housingDebtDeduction: 0
    });

    // Actionable tax/NHIS tips
    if (financialIncome > 10000000) {
      actionPlans.push('금융소득이 1,000만 원을 초과해 전액 합산됩니다. ISA(중개형) 계좌나 연금저축·IRP로 배당/채권 자산을 이전해 과세이연·분리과세하세요.');
    }
    if (hasBusinessReg && businessIncome > 0) {
      actionPlans.push('매출이 적은 개인사업자는 폐업 또는 필요경비 정산으로 사업소득금액 0원 이하 유지 여부를 세무사와 검토하세요.');
    }
    if (propertyTaxBase > CONSTANTS_2026.DEPENDENT_PROP_SAFE_LIMIT) {
      actionPlans.push('공시가격 상승으로 재산과표 5.4억 원 초과 시 배우자 공동명의(10년 6억 증여공제)로 인별 과세표준을 분산할 수 있습니다.');
    }
    if (!eligible) {
      actionPlans.push('퇴사 직후라면 지역가입자 전환 대신 임의계속가입(최대 36개월)과 비교해 더 저렴한 쪽을 선택하세요.');
    }
    if (actionPlans.length === 0) {
      actionPlans.push('현재 피부양자 세이프존입니다. 매년 5월 종합소득세 신고 전 금융·임대·프리랜서 합산소득이 한도 내에 있는지 점검하세요.');
    }

    let status = 'ELIGIBLE';
    if (!eligible) {
      status = 'DISQUALIFIED';
    } else if (warnings.length > 0) {
      status = 'CAUTION';
    }

    return {
      eligible,
      status,
      totalCountedIncome: Math.round(totalCountedIncome),
      countedFinancial: Math.round(countedFinancial),
      applicableIncomeLimit,
      incomeMargin: Math.round(incomeMargin),
      propSafeMargin: Math.round(propSafeMargin),
      propHardMargin: Math.round(propHardMargin),
      failReasons,
      warnings,
      actionPlans,
      regionalShockMonthly: regionalEst.totalMonthly,
      regionalShockAnnual: regionalEst.totalAnnual
    };
  }

  /**
   * 3. Retirement / Resignation 3-Way Comparison:
   *    Voluntary Continuation (임의계속가입, max 36m) vs Regional (지역가입자) vs Dependent (피부양자)
   */
  function comparePostJobOptions(input) {
    const prevAvgMonthlySalary = toNum(input.prevAvgMonthlySalary, 0);
    const months = Math.min(
      CONSTANTS_2026.VOLUNTARY_CONTINUATION_MAX_MONTHS,
      Math.max(1, Math.round(toNum(input.months, 36)))
    );
    const canBeDependent = Boolean(input.canBeDependent);

    // Voluntary continuation: pays employee-share only (3.545% + LTC 12.95%)
    const volHealth = Math.min(
      CONSTANTS_2026.EMPLOYEE_MAX_MONTHLY_HEALTH,
      trunc10(prevAvgMonthlySalary * CONSTANTS_2026.EMPLOYEE_HEALTH_RATE)
    );
    const volLtc = trunc10(volHealth * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const volMonthly = volHealth + volLtc;
    const volTotal = volMonthly * months;

    // Regional conversion
    const regional = calcRegionalNHIS({
      businessIncome: input.postBusinessIncome,
      financialIncome: input.postFinancialIncome,
      publicPensionIncome: input.postPensionIncome,
      earnedOtherIncome: 0,
      propertyTaxBase: input.propertyTaxBase,
      rentDeposit: input.rentDeposit,
      housingDebtDeduction: input.housingDebtDeduction
    });
    const regMonthly = regional.totalMonthly;
    const regTotal = regMonthly * months;

    // Dependent option
    const depMonthly = canBeDependent ? 0 : null;
    const depTotal = canBeDependent ? 0 : null;

    const options = [
      {
        id: 'voluntary',
        name: '임의계속가입 (최대 36개월)',
        available: prevAvgMonthlySalary > 0,
        monthlyHealth: volHealth,
        monthlyLtc: volLtc,
        monthlyTotal: volMonthly,
        periodTotal: volTotal,
        note: '퇴사 전 12개월 평균 보수 기준 근로자 본인부담분(3.545%)만 납부'
      },
      {
        id: 'regional',
        name: '지역가입자 전환',
        available: true,
        monthlyHealth: regional.totalHealthMonthly,
        monthlyLtc: regional.ltcMonthly,
        monthlyTotal: regMonthly,
        periodTotal: regTotal,
        note: '소득(7.09%) + 재산(1억 공제 후 점수) 전액 본인 부담'
      },
      {
        id: 'dependent',
        name: '가족 피부양자 등재',
        available: canBeDependent,
        monthlyHealth: 0,
        monthlyLtc: 0,
        monthlyTotal: depMonthly,
        periodTotal: depTotal,
        note: canBeDependent ? '소득·재산 요건 충족 시 건보료 0원' : '소득/재산/가족 요건 미충족으로 불가'
      }
    ];

    const availableOptions = options.filter((o) => o.available && o.periodTotal !== null);
    availableOptions.sort((a, b) => a.periodTotal - b.periodTotal);
    const best = availableOptions[0];
    const worst = availableOptions[availableOptions.length - 1];
    const maxSavings = worst && best ? worst.periodTotal - best.periodTotal : 0;
    const voluntaryVsRegionalSavings = regTotal - volTotal;

    return {
      months,
      options,
      bestOptionId: best ? best.id : 'regional',
      bestOptionName: best ? best.name : '지역가입자 전환',
      maxSavings,
      voluntaryVsRegionalSavings,
      regionalDetail: regional
    };
  }

  /**
   * 4. Employee Extra-Income Premium (보수외소득월액보험료) & 1-Person Corp / ISA Optimization
   */
  function calcExtraIncomeAndOptimization(input) {
    const annualSalary = toNum(input.annualSalary, 0);
    const extraFinancialIncome = toNum(input.extraFinancialIncome, 0);
    const extraBizRentalIncome = toNum(input.extraBizRentalIncome, 0);
    const extraPensionOtherIncome = toNum(input.extraPensionOtherIncome, 0);
    const isaShiftableAmount = Math.min(extraFinancialIncome, toNum(input.isaShiftableAmount, 0));
    const corpMonthlySalary = toNum(input.corpMonthlySalary, 2000000);
    const propertyTaxBase = toNum(input.propertyTaxBase, 0);

    // Base employee salary premium (employee share 3.545%)
    const monthlySalary = annualSalary / 12;
    const baseEmpHealth = Math.min(
      CONSTANTS_2026.EMPLOYEE_MAX_MONTHLY_HEALTH,
      trunc10(monthlySalary * CONSTANTS_2026.EMPLOYEE_HEALTH_RATE)
    );
    const baseEmpLtc = trunc10(baseEmpHealth * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const baseEmpTotalMonthly = baseEmpHealth + baseEmpLtc;

    // Extra-income premium (> 20M/yr excess taxed at 7.09% + LTC 12.95%)
    const totalExtraIncome = extraFinancialIncome + extraBizRentalIncome + extraPensionOtherIncome;
    const taxableExtraAnnual = Math.max(0, totalExtraIncome - CONSTANTS_2026.EXTRA_INCOME_THRESHOLD);
    const taxableExtraMonthly = taxableExtraAnnual / 12;
    const extraHealthMonthly = trunc10(taxableExtraMonthly * CONSTANTS_2026.HEALTH_RATE);
    const extraLtcMonthly = trunc10(extraHealthMonthly * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const extraTotalMonthly = extraHealthMonthly + extraLtcMonthly;
    const extraTotalAnnual = extraTotalMonthly * 12;

    // After ISA / Pension shift optimization
    const optimizedExtraIncome = Math.max(0, totalExtraIncome - isaShiftableAmount);
    const optTaxableAnnual = Math.max(0, optimizedExtraIncome - CONSTANTS_2026.EXTRA_INCOME_THRESHOLD);
    const optExtraHealth = trunc10((optTaxableAnnual / 12) * CONSTANTS_2026.HEALTH_RATE);
    const optExtraLtc = trunc10(optExtraHealth * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const optExtraTotalAnnual = (optExtraHealth + optExtraLtc) * 12;
    const isaAnnualSavings = Math.max(0, extraTotalAnnual - optExtraTotalAnnual);

    // 1-Person Corp CEO vs Regional Subscriber comparison (for high-property/high-income individuals)
    // Regional pays on totalExtraIncome + propertyTaxBase
    const asRegional = calcRegionalNHIS({
      businessIncome: extraBizRentalIncome,
      financialIncome: extraFinancialIncome,
      publicPensionIncome: extraPensionOtherIncome,
      earnedOtherIncome: 0,
      propertyTaxBase,
      rentDeposit: 0,
      housingDebtDeduction: 0
    });

    // As 1-person corp CEO: company + employee share combined = 7.09% of corpMonthlySalary (+ LTC 12.95%),
    // NO property premium, plus extra-income premium only if outside income > 20M
    const corpSalaryHealthTotal = trunc10(corpMonthlySalary * CONSTANTS_2026.HEALTH_RATE);
    const corpSalaryLtcTotal = trunc10(corpSalaryHealthTotal * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const corpSalaryAnnual = (corpSalaryHealthTotal + corpSalaryLtcTotal) * 12;
    // Assume business income is retained in corp, only financial+pension remains personal extra income
    const corpPersonalExtra = Math.max(0, (extraFinancialIncome + extraPensionOtherIncome) - CONSTANTS_2026.EXTRA_INCOME_THRESHOLD);
    const corpExtraHealth = trunc10((corpPersonalExtra / 12) * CONSTANTS_2026.HEALTH_RATE);
    const corpExtraLtc = trunc10(corpExtraHealth * CONSTANTS_2026.LTC_RATIO_OF_HEALTH);
    const corpTotalAnnual = corpSalaryAnnual + (corpExtraHealth + corpExtraLtc) * 12;
    const corpVsRegionalAnnualSavings = asRegional.totalAnnual - corpTotalAnnual;

    return {
      baseEmpHealth,
      baseEmpLtc,
      baseEmpTotalMonthly,
      totalExtraIncome: Math.round(totalExtraIncome),
      taxableExtraAnnual: Math.round(taxableExtraAnnual),
      extraHealthMonthly,
      extraLtcMonthly,
      extraTotalMonthly,
      extraTotalAnnual,
      combinedMonthly: baseEmpTotalMonthly + extraTotalMonthly,
      combinedAnnual: (baseEmpTotalMonthly + extraTotalMonthly) * 12,
      isaAnnualSavings,
      asRegionalAnnual: asRegional.totalAnnual,
      corpTotalAnnual,
      corpVsRegionalAnnualSavings
    };
  }

  /**
   * Generate UTF-8 BOM CSV string for regional or comparison report
   */
  function buildReportCsv(rows) {
    const bom = '\uFEFF';
    const escapeCell = (val) => {
      const s = String(val == null ? '' : val);
      if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    return bom + rows.map((r) => r.map(escapeCell).join(',')).join('\r\n');
  }

  return {
    CONSTANTS_2026,
    PROPERTY_SCORE_BRACKETS,
    getPropertyPoints,
    calcRegionalNHIS,
    checkDependentEligibility,
    comparePostJobOptions,
    calcExtraIncomeAndOptimization,
    buildReportCsv
  };
}));
