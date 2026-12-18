(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PayrollEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const YEAR_RATES = {
    2026: {
      year: 2026,
      minHourlyWage: 10320,
      minMonthly209: 2156880,
      pensionEmp: 0.0475,
      pensionEr: 0.0475,
      pensionMinBase: 400000,
      pensionMaxBase: 6370000,
      healthEmp: 0.03595,
      healthEr: 0.03595,
      longTermCareRatio: 0.1314,
      employmentEmp: 0.009,
      employmentEr: 0.009,
      employmentStabilizationEr: 0.0025,
      industrialAccidentEr: 0.009,
      label: "2026년 확정 요율"
    },
    2027: {
      year: 2027,
      minHourlyWage: 10700,
      minMonthly209: 2236300,
      pensionEmp: 0.05,
      pensionEr: 0.05,
      pensionMinBase: 410000,
      pensionMaxBase: 6590000,
      healthEmp: 0.03595,
      healthEr: 0.03595,
      longTermCareRatio: 0.139,
      employmentEmp: 0.009,
      employmentEr: 0.009,
      employmentStabilizationEr: 0.0025,
      industrialAccidentEr: 0.009,
      label: "2027년 적용 요율"
    }
  };

  const WEEKS_PER_MONTH = 4.345;

  function floor10(n) {
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.floor(n / 10) * 10;
  }

  function roundWon(n) {
    if (!Number.isFinite(n)) return 0;
    return Math.round(n);
  }

  function clamp(n, lo, hi) {
    return Math.min(Math.max(n, lo), hi);
  }

  function getRates(year, customOverrides) {
    const base = YEAR_RATES[Number(year)] || YEAR_RATES[2026];
    return Object.assign({}, base, customOverrides || {});
  }

  /**
   * 근로소득 간이세액 근사 계산 (2026~2027 국세청 간이세액표 실무 구간 기반)
   * taxableMonthly: 비과세 제외 월 과세급여
   * dependents: 공제대상 가족 수 (본인 포함 1 이상)
   */
  function estimateIncomeTax(taxableMonthly, dependents) {
    const dep = Math.max(1, Math.floor(Number(dependents) || 1));
    const taxable = Math.max(0, Number(taxableMonthly) || 0);
    if (taxable < 1060000) return 0;

    // 1인 기준 월 과세급여 구간별 실효 간이세액 근사
    let baseTax = 0;
    if (taxable <= 1500000) {
      baseTax = (taxable - 1060000) * 0.022;
    } else if (taxable <= 2500000) {
      baseTax = 9680 + (taxable - 1500000) * 0.032;
    } else if (taxable <= 3500000) {
      baseTax = 41680 + (taxable - 2500000) * 0.068;
    } else if (taxable <= 5000000) {
      baseTax = 109680 + (taxable - 3500000) * 0.118;
    } else if (taxable <= 8000000) {
      baseTax = 286680 + (taxable - 5000000) * 0.175;
    } else {
      baseTax = 811680 + (taxable - 8000000) * 0.24;
    }

    // 부양가족 공제 감면 (2인 이상 단계적 감면)
    const depDiscount = dep > 1 ? Math.min(0.65, (dep - 1) * 0.18) : 0;
    return floor10(Math.max(0, baseTax * (1 - depDiscount)));
  }

  /**
   * 법정 임금명세서 및 사업주 총 인건비 통합 계산
   */
  function calculatePayroll(input) {
    const opts = input || {};
    const year = Number(opts.year) === 2027 ? 2027 : 2026;
    const rates = getRates(year, opts.customRates);
    const payType = opts.payType || "hourly"; // 'hourly' | 'monthly' | 'freelance'
    const isOver5 = opts.isOver5 !== false; // 5인 이상 사업장 여부
    const includeWeeklyHoliday = opts.includeWeeklyHoliday !== false;
    const applyInsurance = opts.applyInsurance !== false;
    const dependents = Math.max(1, Number(opts.dependents) || 1);

    const hourlyWage = Math.max(0, Number(opts.hourlyWage) || 0);
    const weeklyHours = clamp(Number(opts.weeklyHours) || 0, 0, 80);
    const monthlySalary = Math.max(0, Number(opts.monthlySalary) || 0);
    const overtimeHours = Math.max(0, Number(opts.overtimeHours) || 0);
    const nightHours = Math.max(0, Number(opts.nightHours) || 0);
    const holidayHours = Math.max(0, Number(opts.holidayHours) || 0);
    const bonusPay = Math.max(0, Number(opts.bonusPay) || 0);
    const nonTaxMeal = clamp(Number(opts.nonTaxMeal) || 0, 0, 200000);
    const nonTaxCar = clamp(Number(opts.nonTaxCar) || 0, 0, 200000);

    let basePay = 0;
    let weeklyHolidayPay = 0;
    let monthlyWorkHours = 0;
    let monthlyHolidayHours = 0;
    let effectiveHourly = 0;

    if (payType === "hourly") {
      monthlyWorkHours = Math.round(weeklyHours * WEEKS_PER_MONTH * 10) / 10;
      const weeklyHolidayHrs =
        includeWeeklyHoliday && weeklyHours >= 15
          ? Math.min(8, (weeklyHours / 40) * 8)
          : 0;
      monthlyHolidayHours = Math.round(weeklyHolidayHrs * WEEKS_PER_MONTH * 10) / 10;
      basePay = roundWon(hourlyWage * monthlyWorkHours);
      weeklyHolidayPay = roundWon(hourlyWage * monthlyHolidayHours);
      effectiveHourly = hourlyWage;
    } else if (payType === "monthly") {
      monthlyWorkHours = 209;
      basePay = roundWon(monthlySalary);
      weeklyHolidayPay = 0;
      effectiveHourly = monthlyWorkHours > 0 ? roundWon(basePay / monthlyWorkHours) : 0;
    } else {
      // freelance 3.3%
      monthlyWorkHours = 0;
      basePay = roundWon(monthlySalary > 0 ? monthlySalary : hourlyWage * weeklyHours * WEEKS_PER_MONTH);
      weeklyHolidayPay = 0;
      effectiveHourly = hourlyWage || 0;
    }

    const overtimeMult = isOver5 ? 1.5 : 1.0;
    const nightMult = isOver5 ? 0.5 : 0.0; // 야간 가산분 50%
    const holidayMult = isOver5 ? 1.5 : 1.0;

    const overtimePay = payType === "freelance" ? 0 : roundWon(effectiveHourly * overtimeHours * overtimeMult);
    const nightPay = payType === "freelance" ? 0 : roundWon(effectiveHourly * nightHours * nightMult);
    const holidayPay = payType === "freelance" ? 0 : roundWon(effectiveHourly * holidayHours * holidayMult);

    const nonTaxTotal = payType === "freelance" ? 0 : nonTaxMeal + nonTaxCar;
    const grossPay = basePay + weeklyHolidayPay + overtimePay + nightPay + holidayPay + bonusPay + nonTaxTotal;
    const taxablePay = Math.max(0, grossPay - nonTaxTotal);

    let pensionEmp = 0;
    let healthEmp = 0;
    let longTermCareEmp = 0;
    let employmentEmp = 0;
    let incomeTax = 0;
    let localIncomeTax = 0;

    let pensionEr = 0;
    let healthEr = 0;
    let longTermCareEr = 0;
    let employmentEr = 0;
    let industrialAccidentEr = 0;

    if (payType === "freelance") {
      incomeTax = floor10(grossPay * 0.03);
      localIncomeTax = floor10(grossPay * 0.003);
    } else {
      if (applyInsurance && taxablePay > 0) {
        const pensionBase = clamp(taxablePay, rates.pensionMinBase, rates.pensionMaxBase);
        pensionEmp = floor10(pensionBase * rates.pensionEmp);
        healthEmp = floor10(taxablePay * rates.healthEmp);
        longTermCareEmp = floor10(healthEmp * rates.longTermCareRatio);
        employmentEmp = floor10(taxablePay * rates.employmentEmp);

        pensionEr = floor10(pensionBase * rates.pensionEr);
        healthEr = floor10(taxablePay * rates.healthEr);
        longTermCareEr = floor10(healthEr * rates.longTermCareRatio);
        employmentEr = floor10(taxablePay * (rates.employmentEr + rates.employmentStabilizationEr));
        industrialAccidentEr = floor10(taxablePay * rates.industrialAccidentEr);
      }
      incomeTax = estimateIncomeTax(taxablePay, dependents);
      localIncomeTax = floor10(incomeTax * 0.1);
    }

    const totalDeductions =
      pensionEmp + healthEmp + longTermCareEmp + employmentEmp + incomeTax + localIncomeTax;
    const netPay = Math.max(0, grossPay - totalDeductions);

    const employerInsuranceTotal =
      pensionEr + healthEr + longTermCareEr + employmentEr + industrialAccidentEr;
    const monthlySeveranceReserve =
      payType === "freelance" || (payType === "hourly" && weeklyHours < 15)
        ? 0
        : roundWon(grossPay / 12);
    const employerTotalCost = grossPay + employerInsuranceTotal + monthlySeveranceReserve;

    const minWageCompliant =
      payType === "freelance" ? true : effectiveHourly >= rates.minHourlyWage;
    const minWageGap = minWageCompliant ? 0 : rates.minHourlyWage - effectiveHourly;

    const formulas = [];
    if (payType === "hourly") {
      formulas.push(
        `기본급: 시급 ${hourlyWage.toLocaleString("ko-KR")}원 × 월 ${monthlyWorkHours}시간(주 ${weeklyHours}h × 4.345주) = ${basePay.toLocaleString("ko-KR")}원`
      );
      if (weeklyHolidayPay > 0) {
        formulas.push(
          `주휴수당: 시급 ${hourlyWage.toLocaleString("ko-KR")}원 × 월 주휴 ${monthlyHolidayHours}시간 = ${weeklyHolidayPay.toLocaleString("ko-KR")}원`
        );
      }
    } else if (payType === "monthly") {
      formulas.push(`기본급(월급제 209h 기준): ${basePay.toLocaleString("ko-KR")}원 (환산 시급 ${effectiveHourly.toLocaleString("ko-KR")}원)`);
    } else {
      formulas.push(`프리랜서 사업소득(3.3% 원천징수): 총지급액 ${grossPay.toLocaleString("ko-KR")}원`);
    }
    if (overtimePay > 0) {
      formulas.push(`연장근로수당: 통상시급 ${effectiveHourly.toLocaleString("ko-KR")}원 × ${overtimeHours}h × ${overtimeMult}배 = ${overtimePay.toLocaleString("ko-KR")}원`);
    }
    if (nightPay > 0) {
      formulas.push(`야간근로가산: 통상시급 ${effectiveHourly.toLocaleString("ko-KR")}원 × ${nightHours}h × ${nightMult}배 = ${nightPay.toLocaleString("ko-KR")}원`);
    }
    if (holidayPay > 0) {
      formulas.push(`휴일근로수당: 통상시급 ${effectiveHourly.toLocaleString("ko-KR")}원 × ${holidayHours}h × ${holidayMult}배 = ${holidayPay.toLocaleString("ko-KR")}원`);
    }
    if (nonTaxTotal > 0) {
      formulas.push(`비과세 수당(식대 ${nonTaxMeal.toLocaleString("ko-KR")} + 차량 ${nonTaxCar.toLocaleString("ko-KR")}): ${nonTaxTotal.toLocaleString("ko-KR")}원 (4대보험·소득세 과세 제외)`);
    }

    return {
      year,
      rates,
      payType,
      isOver5,
      monthlyWorkHours,
      monthlyHolidayHours,
      effectiveHourly,
      minWageCompliant,
      minWageGap,
      earnings: {
        basePay,
        weeklyHolidayPay,
        overtimePay,
        nightPay,
        holidayPay,
        bonusPay,
        nonTaxMeal,
        nonTaxCar,
        nonTaxTotal,
        grossPay,
        taxablePay
      },
      deductions: {
        pensionEmp,
        healthEmp,
        longTermCareEmp,
        employmentEmp,
        incomeTax,
        localIncomeTax,
        totalDeductions
      },
      employer: {
        pensionEr,
        healthEr,
        longTermCareEr,
        employmentEr,
        industrialAccidentEr,
        employerInsuranceTotal,
        monthlySeveranceReserve,
        employerTotalCost
      },
      netPay,
      formulas
    };
  }

  /**
   * 2026 vs 2027 인건비 변화 비교 시뮬레이터
   * adjustMinWageTo2027: true일 경우 2026년 최저시급(10,320) 입력 시 2027년은 자동으로 10,700원 반영
   */
  function compare2026vs2027(input, headcount, adjustMinWageTo2027) {
    const count = Math.max(1, Math.floor(Number(headcount) || 1));
    const res2026 = calculatePayroll(Object.assign({}, input, { year: 2026 }));

    const input2027 = Object.assign({}, input, { year: 2027 });
    if (adjustMinWageTo2027 !== false) {
      if (input2027.payType === "hourly" && Number(input2027.hourlyWage) < YEAR_RATES[2027].minHourlyWage) {
        input2027.hourlyWage = YEAR_RATES[2027].minHourlyWage;
      } else if (input2027.payType === "monthly" && Number(input2027.monthlySalary) < YEAR_RATES[2027].minMonthly209) {
        input2027.monthlySalary = YEAR_RATES[2027].minMonthly209;
      }
    }
    const res2027 = calculatePayroll(input2027);

    const deltaGross = res2027.earnings.grossPay - res2026.earnings.grossPay;
    const deltaDeductions = res2027.deductions.totalDeductions - res2026.deductions.totalDeductions;
    const deltaNet = res2027.netPay - res2026.netPay;
    const deltaEmployerMonthly = res2027.employer.employerTotalCost - res2026.employer.employerTotalCost;
    const deltaEmployerAnnualPerHead = deltaEmployerMonthly * 12;
    const deltaEmployerAnnualTotal = deltaEmployerAnnualPerHead * count;

    return {
      headcount: count,
      res2026,
      res2027,
      deltaGross,
      deltaDeductions,
      deltaNet,
      deltaEmployerMonthly,
      deltaEmployerAnnualPerHead,
      deltaEmployerAnnualTotal
    };
  }

  /**
   * 대량 CSV 직원 급여대장 파싱 및 일괄 계산
   * CSV 형식: 이름,유형(hourly|monthly|freelance),시급또는월급,주근로시간,연장시간,식대,부양가족수
   */
  function calculateBulkCsv(csvText, year, isOver5) {
    const lines = String(csvText || "")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));

    const rows = [];
    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let totalEmployerCost = 0;
    let violationCount = 0;

    for (let i = 0; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      if (i === 0 && /이름|name|성명/i.test(cols[0])) continue;
      if (cols.length < 3) continue;

      const name = cols[0] || `직원${rows.length + 1}`;
      const rawType = (cols[1] || "monthly").toLowerCase();
      const payType =
        rawType.includes("시급") || rawType === "hourly"
          ? "hourly"
          : rawType.includes("프리") || rawType.includes("3.3") || rawType === "freelance"
          ? "freelance"
          : "monthly";
      const amount = Number(String(cols[2]).replace(/[^\d.]/g, "")) || 0;
      const weeklyHours = Number(cols[3]) || (payType === "hourly" ? 20 : 40);
      const overtimeHours = Number(cols[4]) || 0;
      const nonTaxMeal = Number(cols[5]) || 0;
      const dependents = Number(cols[6]) || 1;

      const calc = calculatePayroll({
        year,
        payType,
        isOver5,
        hourlyWage: payType === "hourly" ? amount : 0,
        monthlySalary: payType !== "hourly" ? amount : 0,
        weeklyHours,
        overtimeHours,
        nonTaxMeal,
        dependents
      });

      totalGross += calc.earnings.grossPay;
      totalDeductions += calc.deductions.totalDeductions;
      totalNet += calc.netPay;
      totalEmployerCost += calc.employer.employerTotalCost;
      if (!calc.minWageCompliant) violationCount += 1;

      rows.push({
        name,
        payType,
        inputAmount: amount,
        weeklyHours,
        calc
      });
    }

    return {
      year: Number(year) === 2027 ? 2027 : 2026,
      count: rows.length,
      violationCount,
      totalGross,
      totalDeductions,
      totalNet,
      totalEmployerCost,
      rows
    };
  }

  /**
   * 퇴직금 & 미사용 연차수당 계산기
   */
  function calculateSeveranceAndLeave(opts) {
    const o = opts || {};
    const serviceDays = Math.max(0, Math.floor(Number(o.serviceDays) || 0));
    const last3MonthsWage = Math.max(0, Number(o.last3MonthsWage) || 0);
    const last3MonthsDays = clamp(Number(o.last3MonthsDays) || 92, 89, 92);
    const annualBonus = Math.max(0, Number(o.annualBonus) || 0);
    const unusedLeaveDays = Math.max(0, Number(o.unusedLeaveDays) || 0);
    const monthlyOrdinaryWage = Math.max(0, Number(o.monthlyOrdinaryWage) || Math.round(last3MonthsWage / 3));

    const hourlyOrdinary = monthlyOrdinaryWage / 209;
    const dailyOrdinaryWage = roundWon(hourlyOrdinary * 8);
    const unusedLeaveAllowance = roundWon(dailyOrdinaryWage * unusedLeaveDays);

    // 평균임금 산정 (최근 3개월 급여 + 상여금 3/12 + 연차수당 3/12)
    const threeMonthTotal = last3MonthsWage + annualBonus * (3 / 12) + unusedLeaveAllowance * (3 / 12);
    const rawDailyAvg = threeMonthTotal / last3MonthsDays;
    // 근로기준법 제2조 제2항: 평균임금이 통상임금보다 적으면 통상임금을 평균임금으로 적용
    const appliedDailyWage = Math.max(rawDailyAvg, dailyOrdinaryWage);
    const usedOrdinaryFloor = dailyOrdinaryWage > rawDailyAvg;

    const eligible = serviceDays >= 365;
    const severancePay = eligible
      ? roundWon(appliedDailyWage * 30 * (serviceDays / 365))
      : 0;

    return {
      serviceDays,
      eligible,
      dailyAverageWage: roundWon(rawDailyAvg),
      dailyOrdinaryWage,
      appliedDailyWage: roundWon(appliedDailyWage),
      usedOrdinaryFloor,
      severancePay,
      unusedLeaveDays,
      unusedLeaveAllowance,
      totalSettlement: severancePay + unusedLeaveAllowance
    };
  }

  function exportBulkLedgerCsv(bulkResult) {
    const header = [
      "성명",
      "고용유형",
      "기준연도",
      "세전급여",
      "국민연금",
      "건강보험",
      "장기요양",
      "고용보험",
      "소득세",
      "지방소득세",
      "공제합계",
      "실수령액",
      "사업주총인건비",
      "최저임금준수"
    ].join(",");

    const lines = [header];
    for (const r of bulkResult.rows || []) {
      const c = r.calc;
      lines.push(
        [
          `"${String(r.name).replace(/"/g, '""')}"`,
          r.payType,
          c.year,
          c.earnings.grossPay,
          c.deductions.pensionEmp,
          c.deductions.healthEmp,
          c.deductions.longTermCareEmp,
          c.deductions.employmentEmp,
          c.deductions.incomeTax,
          c.deductions.localIncomeTax,
          c.deductions.totalDeductions,
          c.netPay,
          c.employer.employerTotalCost,
          c.minWageCompliant ? "준수" : "위반주의"
        ].join(",")
      );
    }
    return "\uFEFF" + lines.join("\r\n");
  }

  return {
    YEAR_RATES,
    WEEKS_PER_MONTH,
    floor10,
    getRates,
    estimateIncomeTax,
    calculatePayroll,
    compare2026vs2027,
    calculateBulkCsv,
    calculateSeveranceAndLeave,
    exportBulkLedgerCsv
  };
});
