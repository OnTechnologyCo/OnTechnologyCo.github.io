/**
 * K-Unemployment & Parental Pro v1.0 — Core Calculation Engine (2025/2026 KR Statutory)
 * 100% browser-local deterministic engine for:
 *  1. 실업급여(구직급여) & 조기재취업수당 + 회차별 지급 스케줄
 *  2. 2026 육아휴직급여 (일반 / 6+6 부모육아휴직 / 한부모 특례) + 출산전후·배우자출산·단축근무 + B2B 사업주 장려금
 *  3. 퇴사 후 건강보험 (임의계속가입 vs 지역가입자 vs 피부양자) & 국민연금 실업크레딧
 *  4. CSV 내보내기 (UTF-8 BOM)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KBenefitsEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const YEAR_PARAMS = {
    2026: {
      label: '2026년 기준',
      minWageHourly: 10320,
      unempDailyCap: 68100,
      unempDailyFloor8h: Math.round(10320 * 0.8 * 8), // 66,048원
      nhisRateTotal: 0.0719,
      nhisRateEmployee: 0.03595,
      ltcRateOfNhis: 0.1314,
      pensionRate: 0.095, // 2026 연금개혁 단계적 인상(9.5%) 반영
      maternityMonthlyCap: 2100000,
      regionalPointValue: 208.4,
    },
    2025: {
      label: '2025년 기준',
      minWageHourly: 10030,
      unempDailyCap: 66000,
      unempDailyFloor8h: Math.round(10030 * 0.8 * 8), // 64,192원
      nhisRateTotal: 0.0709,
      nhisRateEmployee: 0.03545,
      ltcRateOfNhis: 0.1295,
      pensionRate: 0.09,
      maternityMonthlyCap: 2100000,
      regionalPointValue: 208.4,
    },
  };

  // 고용보험법 별표1 소정급여일수
  const BENEFIT_DAYS_TABLE = {
    under50: {
      lt1: 120,
      y1to3: 150,
      y3to5: 180,
      y5to10: 210,
      ge10: 240,
    },
    ge50OrDisabled: {
      lt1: 120,
      y1to3: 180,
      y3to5: 210,
      y5to10: 240,
      ge10: 270,
    },
  };

  const SIX_PLUS_SIX_CAPS = [
    2000000, // 1개월
    2500000, // 2개월
    3000000, // 3개월
    3500000, // 4개월
    4000000, // 5개월
    4500000, // 6개월
  ];

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function toNum(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function getYearParams(year) {
    return YEAR_PARAMS[year] || YEAR_PARAMS[2026];
  }

  function resolveTenureBucket(years) {
    const y = toNum(years, 0);
    if (y < 1) return 'lt1';
    if (y < 3) return 'y1to3';
    if (y < 5) return 'y3to5';
    if (y < 10) return 'y5to10';
    return 'ge10';
  }

  /**
   * 1. 실업급여(구직급여) & 조기재취업수당 계산
   */
  function calcUnemployment(input) {
    const year = toNum(input.year, 2026);
    const params = getYearParams(year);

    const age = clamp(toNum(input.age, 35), 15, 80);
    const isDisabled = Boolean(input.isDisabled);
    const insuredYears = Math.max(0, toNum(input.insuredYears, 3));
    const monthlySalary3m = Math.max(0, toNum(input.monthlySalary3m, 3800000));
    const ordinaryMonthlyWage = Math.max(0, toNum(input.ordinaryMonthlyWage, 0));
    const dailyWorkHours = clamp(toNum(input.dailyWorkHours, 8), 1, 8);
    const daysInLast3Months = clamp(toNum(input.daysInLast3Months, 92), 89, 92);
    const earlyReemployAfterDays = Math.max(0, Math.round(toNum(input.earlyReemployAfterDays, 0)));

    const ageGroup = (age >= 50 || isDisabled) ? 'ge50OrDisabled' : 'under50';
    const tenureBucket = resolveTenureBucket(insuredYears);
    const totalDays = BENEFIT_DAYS_TABLE[ageGroup][tenureBucket];

    // 이직 전 3개월 평균임금 일액 vs 통상임금 일액 (30일 기준)
    const avgDailyWage = Math.round((monthlySalary3m * 3) / daysInLast3Months);
    const ordinaryDailyWage = ordinaryMonthlyWage > 0 ? Math.round(ordinaryMonthlyWage / 30) : 0;
    const baseDailyWage = Math.max(avgDailyWage, ordinaryDailyWage);

    const raw60 = Math.round(baseDailyWage * 0.6);
    const dailyFloor = Math.round(params.minWageHourly * 0.8 * dailyWorkHours);
    const dailyCap = params.unempDailyCap;

    // 2026 기준 소정근로시간 8시간 시 하한액이 상한액을 넘지 않도록 방어
    const effectiveFloor = Math.min(dailyFloor, dailyCap);
    const dailyBenefit = clamp(raw60, effectiveFloor, dailyCap);

    let limitStatus = 'normal';
    if (raw60 >= dailyCap) limitStatus = 'capped';
    else if (raw60 <= effectiveFloor) limitStatus = 'floored';

    const totalBenefit = dailyBenefit * totalDays;
    const monthly28d = dailyBenefit * 28;
    const monthly30d = dailyBenefit * 30;

    // 회차별 지급 스케줄 (1차 8일, 2차~ 28일 단위, 마지막 회차 잔여일)
    const schedule = [];
    let remaining = totalDays;
    let round = 1;
    let cumAmount = 0;
    while (remaining > 0) {
      const days = round === 1 ? Math.min(8, remaining) : Math.min(28, remaining);
      const amount = days * dailyBenefit;
      cumAmount += amount;
      schedule.push({
        round,
        days,
        amount,
        cumulative: cumAmount,
        note: round === 1 ? '1차 실업인정 (대기 7일 후 8일분)' : (remaining <= 28 ? '최종 회차 (잔여일 정산)' : `${round}차 실업인정 (28일분)`),
      });
      remaining -= days;
      round += 1;
    }

    // 조기재취업수당 계산 (재취업일 전날 기준 잔여 소정급여일수 >= 총일수 / 2)
    let earlyReemploy = {
      enabled: earlyReemployAfterDays > 0,
      usedDays: 0,
      remainingDays: totalDays,
      requiredMinRemaining: Math.ceil(totalDays / 2),
      eligible: false,
      lumpSumBonus: 0,
      receivedBeforeReemploy: 0,
      combinedTotal: totalBenefit,
      reason: '조기재취업 일수를 입력하면 수당 가능 여부를 판정합니다.',
    };

    if (earlyReemployAfterDays > 0) {
      const usedDays = clamp(earlyReemployAfterDays, 1, totalDays);
      const remDays = Math.max(0, totalDays - usedDays);
      const eligible = remDays >= Math.ceil(totalDays / 2);
      const receivedBefore = usedDays * dailyBenefit;
      const bonus = eligible ? Math.round(remDays * 0.5 * dailyBenefit) : 0;
      earlyReemploy = {
        enabled: true,
        usedDays,
        remainingDays: remDays,
        requiredMinRemaining: Math.ceil(totalDays / 2),
        eligible,
        lumpSumBonus: bonus,
        receivedBeforeReemploy: receivedBefore,
        combinedTotal: receivedBefore + bonus,
        reason: eligible
          ? `잔여 ${remDays}일(≥ ${Math.ceil(totalDays / 2)}일)로 대상 충족! 재취업 후 12개월 이상 계속 근무 시 일시금 지급.`
          : `잔여 ${remDays}일로 소정급여일수의 1/2(${Math.ceil(totalDays / 2)}일) 미만이라 조기재취업수당 대상이 아닙니다.`,
      };
    }

    return {
      year,
      ageGroup,
      tenureBucket,
      totalDays,
      avgDailyWage,
      ordinaryDailyWage,
      baseDailyWage,
      raw60,
      dailyFloor: effectiveFloor,
      dailyCap,
      dailyBenefit,
      limitStatus,
      monthly28d,
      monthly30d,
      totalBenefit,
      schedule,
      earlyReemploy,
    };
  }

  /**
   * 2. 2026 육아휴직급여 (일반 / 6+6 부모육아휴직 / 한부모) + 출산휴가 + 단축근무 + B2B 사업주 장려금
   */
  function calcParentalLeave(input) {
    const year = toNum(input.year, 2026);
    const params = getYearParams(year);

    const ordinaryWage = Math.max(700000, toNum(input.ordinaryWage, 3500000));
    const spouseOrdinaryWage = Math.max(0, toNum(input.spouseOrdinaryWage, 3200000));
    const leaveMonths = clamp(Math.round(toNum(input.leaveMonths, 12)), 1, 18);
    const mode = input.mode || 'standard'; // 'standard' | 'six_plus_six' | 'single_parent'
    const isPrioritySME = input.isPrioritySME !== false; // 우선지원대상기업 여부 (기본 true)
    const isMultipleBirth = Boolean(input.isMultipleBirth);
    const isChildUnder12m = input.isChildUnder12m !== false; // 만 12개월 이내 자녀 여부 (사업주 특례)
    const hireReplacement = Boolean(input.hireReplacement);
    const workShareColleague = Boolean(input.workShareColleague);
    const weeklyReducedHours = clamp(toNum(input.weeklyReducedHours, 10), 0, 25);
    const weeklyStandardHours = clamp(toNum(input.weeklyStandardHours, 40), 15, 40);

    const FLOOR = 700000;

    function calcPersonMonthlySchedule(wage, months, personMode) {
      const rows = [];
      let total = 0;
      for (let m = 1; m <= months; m++) {
        let rate = 0.8;
        let cap = 1600000;
        let tier = '7개월~ (80%, 상한 160만)';

        if (personMode === 'six_plus_six' && m <= 6) {
          rate = 1.0;
          cap = SIX_PLUS_SIX_CAPS[m - 1];
          tier = `6+6 특례 ${m}개월 (100%, 상한 ${(cap / 10000).toFixed(0)}만)`;
        } else if (personMode === 'single_parent' && m <= 3) {
          rate = 1.0;
          cap = 3000000;
          tier = '한부모 특례 1~3개월 (100%, 상한 300만)';
        } else if (m <= 3) {
          rate = 1.0;
          cap = 2500000;
          tier = '1~3개월 (100%, 상한 250만)';
        } else if (m <= 6) {
          rate = 1.0;
          cap = 2000000;
          tier = '4~6개월 (100%, 상한 200만)';
        }

        const raw = Math.round(wage * rate);
        const amount = clamp(raw, FLOOR, cap);
        total += amount;
        rows.push({
          month: m,
          tier,
          ratePct: Math.round(rate * 100),
          cap,
          amount,
          cumulative: total,
        });
      }
      return { rows, total };
    }

    const primary = calcPersonMonthlySchedule(ordinaryWage, leaveMonths, mode);
    let spouse = { rows: [], total: 0 };
    if (mode === 'six_plus_six' && spouseOrdinaryWage > 0) {
      const spouseMonths = Math.min(6, leaveMonths);
      spouse = calcPersonMonthlySchedule(spouseOrdinaryWage, spouseMonths, 'six_plus_six');
    }

    // 출산전후휴가 (단태아 90일 / 다태아 120일)
    const matDays = isMultipleBirth ? 120 : 90;
    const matMonthsEq = matDays / 30;
    const matInsMonths = isPrioritySME ? matMonthsEq : (isMultipleBirth ? 1.5 : 1.0);
    const matEmpObligMonths = isMultipleBirth ? 2.5 : 2.0; // 유급 의무 60일(다태아 75일)

    const matInsMonthly = Math.min(ordinaryWage, params.maternityMonthlyCap);
    const matInsurancePay = Math.round(matInsMonthly * matInsMonths);
    const matEmployerTopUp = isPrioritySME
      ? Math.round(Math.max(0, ordinaryWage - params.maternityMonthlyCap) * matEmpObligMonths)
      : Math.round(ordinaryWage * matEmpObligMonths);
    const matTotalPay = matInsurancePay + matEmployerTopUp;

    // 배우자 출산휴가 20일 (2025.02.23 확대)
    const paternityDays = 20;
    const paternityInsCap20d = Math.round((params.maternityMonthlyCap / 30) * paternityDays); // 약 140만원
    const paternityWage20d = Math.round((ordinaryWage / 30) * paternityDays);
    const paternityInsurancePay = isPrioritySME ? Math.min(paternityWage20d, paternityInsCap20d) : 0;
    const paternityEmployerPay = Math.max(0, paternityWage20d - paternityInsurancePay);

    // 육아기 근로시간 단축급여 (월 기준)
    let reducedWorkMonthly = 0;
    let reducedCompanySalary = ordinaryWage;
    if (weeklyReducedHours > 0) {
      const first10 = Math.min(10, weeklyReducedHours);
      const rest = Math.max(0, weeklyReducedHours - 10);
      const baseFirst10 = clamp(ordinaryWage, 500000, 2200000);
      const baseRest = clamp(Math.round(ordinaryWage * 0.8), 500000, 1500000);
      const payFirst10 = Math.round(baseFirst10 * (first10 / weeklyStandardHours));
      const payRest = Math.round(baseRest * (rest / weeklyStandardHours));
      reducedWorkMonthly = payFirst10 + payRest;
      reducedCompanySalary = Math.round(ordinaryWage * ((weeklyStandardHours - weeklyReducedHours) / weeklyStandardHours));
    }

    // B2B 우선지원대상기업 사업주 출산육아기 고용안정장려금
    let employerGrants = {
      eligible: isPrioritySME,
      parentalGrantTotal: 0,
      replacementGrantTotal: 0,
      workShareGrantTotal: 0,
      grandTotal: 0,
      breakdown: [],
    };
    if (isPrioritySME) {
      // 육아휴직 지원금: 기본 월 30만원, 만 12개월 이내 자녀 특례 시 첫 3개월 월 200만원
      let parentalGrant = 0;
      if (isChildUnder12m) {
        const specialM = Math.min(3, leaveMonths);
        const normalM = Math.max(0, leaveMonths - 3);
        parentalGrant = specialM * 2000000 + normalM * 300000;
      } else {
        parentalGrant = leaveMonths * 300000;
      }
      // 대체인력지원금: 2025~2026 확대 월 최대 120만원 (휴직기간 기준)
      const replacementGrant = hireReplacement ? leaveMonths * 1200000 : 0;
      // 업무분담지원금: 월 최대 20만원 (동료 업무분담 수당 지급 시)
      const workShareGrant = workShareColleague ? leaveMonths * 200000 : 0;

      employerGrants = {
        eligible: true,
        parentalGrantTotal: parentalGrant,
        replacementGrantTotal: replacementGrant,
        workShareGrantTotal: workShareGrant,
        grandTotal: parentalGrant + replacementGrant + workShareGrant,
        breakdown: [
          {
            name: isChildUnder12m ? '육아휴직 지원금 (만 12개월 이내 특례 포함)' : '육아휴직 지원금 (월 30만원)',
            amount: parentalGrant,
          },
          {
            name: '대체인력 지원금 (월 최대 120만원)',
            amount: replacementGrant,
          },
          {
            name: '업무분담 지원금 (월 최대 20만원)',
            amount: workShareGrant,
          },
        ],
      };
    }

    return {
      year,
      mode,
      leaveMonths,
      primary,
      spouse,
      coupleCombinedTotal: primary.total + spouse.total,
      avgMonthlyPrimary: Math.round(primary.total / leaveMonths),
      maternity: {
        days: matDays,
        insurancePay: matInsurancePay,
        employerTopUp: matEmployerTopUp,
        totalPay: matTotalPay,
      },
      paternity: {
        days: paternityDays,
        insurancePay: paternityInsurancePay,
        employerPay: paternityEmployerPay,
        totalPay: paternityWage20d,
      },
      reducedWork: {
        weeklyReducedHours,
        monthlyGovPay: reducedWorkMonthly,
        monthlyCompanyPay: reducedCompanySalary,
        monthlyCombined: reducedWorkMonthly + reducedCompanySalary,
      },
      employerGrants,
    };
  }

  /**
   * 3. 퇴사 후 건강보험 (임의계속가입 vs 지역가입자 vs 피부양자) & 국민연금 실업크레딧
   */
  function calcPostResignationHealth(input) {
    const year = toNum(input.year, 2026);
    const params = getYearParams(year);

    const last12mAvgSalary = Math.max(0, toNum(input.last12mAvgSalary, 4000000));
    const annualOtherIncome = Math.max(0, toNum(input.annualOtherIncome, 0)); // 이자·배당·사업·연금 등
    const hasBusinessReg = Boolean(input.hasBusinessReg);
    const propertyTaxBase = Math.max(0, toNum(input.propertyTaxBase, 250000000)); // 재산세 과세표준 (원)
    const jeonseDeposit = Math.max(0, toNum(input.jeonseDeposit, 0)); // 전월세 보증금 (원)
    const hasSpouseOrFamilyWorker = input.hasSpouseOrFamilyWorker !== false;
    const creditMonths = clamp(Math.round(toNum(input.creditMonths, 6)), 1, 12);

    // A. 임의계속가입 (최대 36개월, 퇴사 전 직장 본인부담금과 동일)
    const voluntaryNhis = Math.round(last12mAvgSalary * params.nhisRateEmployee);
    const voluntaryLtc = Math.round(voluntaryNhis * params.ltcRateOfNhis);
    const voluntaryTotal = voluntaryNhis + voluntaryLtc;

    // B. 지역가입자 간이 추정 (2024.02 개편 반영: 자동차 부과 폐지, 재산 기본공제 1억원)
    // 재산 과표 = 주택/건물 과표 + 전월세 평가액(보증금 * 0.3) - 기본공제 1억원
    const evaluatedJeonse = Math.round(jeonseDeposit * 0.3);
    const taxableProperty = Math.max(0, propertyTaxBase + evaluatedJeonse - 100000000);
    // 간이 재산 등급 점수 근사 (과표 1억당 약 620점 수준, 60등급 구간 근사)
    const propertyScore = taxableProperty > 0 ? Math.min(2500, Math.round((taxableProperty / 1000000) * 6.2)) : 0;
    const propertyNhis = Math.round(propertyScore * params.regionalPointValue);
    // 소득 보험료 (연소득 / 12 * 전체 요율)
    const incomeNhis = Math.round((annualOtherIncome / 12) * params.nhisRateTotal);
    // 지역 최저보험료 (약 19,780원)
    const regionalNhis = Math.max(19780, propertyNhis + incomeNhis);
    const regionalLtc = Math.round(regionalNhis * params.ltcRateOfNhis);
    const regionalTotal = regionalNhis + regionalLtc;

    // C. 가족 피부양자 등재 가능 여부 판정
    let dependentEligible = false;
    const dependentReasons = [];
    if (!hasSpouseOrFamilyWorker) {
      dependentReasons.push('직장가입자인 가족(배우자·부모·자녀 등)이 없어 피부양자 등재 불가');
    } else {
      const incomeOk = annualOtherIncome <= 20000000;
      const bizOk = !(hasBusinessReg && annualOtherIncome > 0);
      const propOk = propertyTaxBase <= 540000000 || (propertyTaxBase <= 900000000 && annualOtherIncome <= 10000000);

      if (!incomeOk) dependentReasons.push('연간 합산소득 2,000만원 초과');
      if (!bizOk) dependentReasons.push('사업자등록 보유 + 사업소득 발생(1원 이상 시 탈락)');
      if (!propOk) dependentReasons.push('재산세 과세표준 기준 초과 (5.4억 초과~9억 이하는 연소득 1,000만원 이하 필요)');

      dependentEligible = incomeOk && bizOk && propOk;
      if (dependentEligible) {
        dependentReasons.push('소득·재산·사업자 요건 모두 충족! 건강보험료 0원 (가장 유리)');
      }
    }

    // 최적 선택 추천
    let bestOption = 'regional';
    let bestMonthlyCost = regionalTotal;
    let monthlySavingsVsWorst = 0;

    if (dependentEligible) {
      bestOption = 'dependent';
      bestMonthlyCost = 0;
    } else if (voluntaryTotal <= regionalTotal) {
      bestOption = 'voluntary';
      bestMonthlyCost = voluntaryTotal;
    } else {
      bestOption = 'regional';
      bestMonthlyCost = regionalTotal;
    }

    const worstPaid = Math.max(voluntaryTotal, regionalTotal);
    monthlySavingsVsWorst = Math.max(0, worstPaid - bestMonthlyCost);

    // D. 국민연금 실업크레딧 (구직급여 수급 중 최대 12개월, 인정소득 상한 70만원, 국가 75% / 본인 25%)
    const recognizedIncome = Math.min(700000, Math.round(last12mAvgSalary * 0.5));
    const totalPensionMonthly = Math.round(recognizedIncome * params.pensionRate);
    const userPensionMonthly = Math.round(totalPensionMonthly * 0.25);
    const govPensionMonthly = totalPensionMonthly - userPensionMonthly;

    return {
      year,
      voluntary: {
        nhis: voluntaryNhis,
        ltc: voluntaryLtc,
        total: voluntaryTotal,
        maxMonths: 36,
      },
      regional: {
        taxableProperty,
        propertyScore,
        nhis: regionalNhis,
        ltc: regionalLtc,
        total: regionalTotal,
      },
      dependent: {
        eligible: dependentEligible,
        reasons: dependentReasons,
        total: 0,
      },
      bestOption,
      bestMonthlyCost,
      monthlySavingsVsWorst,
      annualSavingsVsWorst: monthlySavingsVsWorst * 12,
      unemploymentCredit: {
        recognizedIncome,
        pensionRatePct: +(params.pensionRate * 100).toFixed(2),
        totalMonthly: totalPensionMonthly,
        userMonthly: userPensionMonthly,
        govMonthly: govPensionMonthly,
        months: creditMonths,
        totalGovSupport: govPensionMonthly * creditMonths,
        totalUserPay: userPensionMonthly * creditMonths,
      },
    };
  }

  /**
   * 4. UTF-8 BOM CSV 생성
   */
  function buildSummaryCsv(unemp, parental, health) {
    const lines = [
      ['구분', '항목', '금액(원) / 값', '비고'],
    ];
    if (unemp) {
      lines.push(['실업급여', '기준연도', `${unemp.year}년`, `1일 상한 ${unemp.dailyCap.toLocaleString()}원 / 하한 ${unemp.dailyFloor.toLocaleString()}원`]);
      lines.push(['실업급여', '소정급여일수', `${unemp.totalDays}일`, unemp.ageGroup === 'ge50OrDisabled' ? '50세 이상/장애인' : '50세 미만']);
      lines.push(['실업급여', '1일 구직급여액', String(unemp.dailyBenefit), `28일 기준 ${unemp.monthly28d.toLocaleString()}원`]);
      lines.push(['실업급여', '총 예상 수령액', String(unemp.totalBenefit), '비과세']);
      if (unemp.earlyReemploy && unemp.earlyReemploy.enabled) {
        lines.push(['조기재취업수당', '예상 일시금', String(unemp.earlyReemploy.lumpSumBonus), unemp.earlyReemploy.reason]);
      }
    }
    if (parental) {
      lines.push(['육아휴직', '본인 총 수령액', String(parental.primary.total), `${parental.leaveMonths}개월 (${parental.mode})`]);
      if (parental.spouse && parental.spouse.total > 0) {
        lines.push(['육아휴직', '배우자 6+6 수령액', String(parental.spouse.total), `부부 합산 ${parental.coupleCombinedTotal.toLocaleString()}원`]);
      }
      lines.push(['출산전후휴가', `총 수령액 (${parental.maternity.days}일)`, String(parental.maternity.totalPay), `고용보험 ${parental.maternity.insurancePay.toLocaleString()}원 + 사업주 ${parental.maternity.employerTopUp.toLocaleString()}원`]);
      lines.push(['배우자출산휴가', `총 수령액 (${parental.paternity.days}일)`, String(parental.paternity.totalPay), `고용보험 ${parental.paternity.insurancePay.toLocaleString()}원`]);
      if (parental.employerGrants && parental.employerGrants.eligible) {
        lines.push(['B2B 사업주장려금', '총 예상 지원금', String(parental.employerGrants.grandTotal), `육아휴직+대체인력+업무분담`]);
      }
    }
    if (health) {
      lines.push(['퇴사후 건보료', '임의계속가입 (월)', String(health.voluntary.total), '최대 36개월 유지']);
      lines.push(['퇴사후 건보료', '지역가입자 추정 (월)', String(health.regional.total), '2024+ 재산 1억 공제 반영']);
      lines.push(['퇴사후 건보료', '피부양자 등재', health.dependent.eligible ? '가능 (0원)' : '불가', health.dependent.reasons[0] || '']);
      lines.push(['실업크레딧', `${health.unemploymentCredit.months}개월 국가 지원액`, String(health.unemploymentCredit.totalGovSupport), `본인 월 ${health.unemploymentCredit.userMonthly.toLocaleString()}원 부담`]);
    }

    const escapeCell = (s) => `"${String(s).replace(/"/g, '""')}"`;
    return '\uFEFF' + lines.map((row) => row.map(escapeCell).join(',')).join('\r\n');
  }

  return {
    YEAR_PARAMS,
    BENEFIT_DAYS_TABLE,
    SIX_PLUS_SIX_CAPS,
    calcUnemployment,
    calcParentalLeave,
    calcPostResignationHealth,
    buildSummaryCsv,
  };
});
