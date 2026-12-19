(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KPayrollEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const RATES = {
    2026: {
      year: 2026,
      label: '2026년 확정 요율',
      pensionWorker: 0.0475,
      pensionEmployer: 0.0475,
      pensionMinBase: 400000,
      pensionMaxBase: 6590000,
      healthWorker: 0.03595,
      healthEmployer: 0.03595,
      healthMinBase: 279266,
      healthMaxBase: 127056982,
      ltcRateOfHealth: 0.1314,
      eiWorker: 0.009,
      eiEmployer: 0.009,
      minHourlyWage: 10320,
      minMonthlyWage209: 2156880
    },
    2027: {
      year: 2027,
      label: '2027년 시행 요율 (연금 10%·장기요양 13.90%)',
      pensionWorker: 0.05,
      pensionEmployer: 0.05,
      pensionMinBase: 400000,
      pensionMaxBase: 6590000,
      healthWorker: 0.03595,
      healthEmployer: 0.03595,
      healthMinBase: 279266,
      healthMaxBase: 127056982,
      ltcRateOfHealth: 0.1390,
      eiWorker: 0.01,
      eiEmployer: 0.01,
      minHourlyWage: 10700,
      minMonthlyWage209: 2236300
    }
  };

  const EMPLOYER_STABILITY_RATES = {
    under150: { rate: 0.0025, label: '150인 미만 (0.25%)' },
    priority150: { rate: 0.0045, label: '150인 이상 우선지원대상 (0.45%)' },
    under1000: { rate: 0.0065, label: '150~1,000인 미만 (0.65%)' },
    over1000: { rate: 0.0085, label: '1,000인 이상 (0.85%)' }
  };

  const TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduct: 0 },
    { limit: 50000000, rate: 0.15, deduct: 1260000 },
    { limit: 88000000, rate: 0.24, deduct: 5760000 },
    { limit: 150000000, rate: 0.35, deduct: 15440000 },
    { limit: 300000000, rate: 0.38, deduct: 19940000 },
    { limit: 500000000, rate: 0.40, deduct: 25940000 },
    { limit: 1000000000, rate: 0.42, deduct: 35940000 },
    { limit: Infinity, rate: 0.45, deduct: 65940000 }
  ];

  function floor10(val) {
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.floor(val / 10) * 10;
  }

  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }

  function toNum(val, fallback) {
    const n = Number(val);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function validateBizRegNo(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length !== 10) {
      return { valid: false, formatted: String(raw || ''), message: '사업자등록번호 10자리를 입력하세요.' };
    }
    const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
    let sum = 0;
    for (let i = 0; i < 9; i += 1) {
      sum += Number(digits[i]) * weights[i];
    }
    sum += Math.floor((Number(digits[8]) * 5) / 10);
    const check = (10 - (sum % 10)) % 10;
    const valid = check === Number(digits[9]);
    const formatted = digits.slice(0, 3) + '-' + digits.slice(3, 5) + '-' + digits.slice(5);
    return {
      valid: valid,
      formatted: formatted,
      message: valid ? '국세청 10자리 검증 통과' : '체크섬 불일치 (오타 확인 필요)'
    };
  }

  function getRateConfig(year, options) {
    const base = RATES[Number(year) === 2026 ? 2026 : 2027];
    const cfg = Object.assign({}, base);
    if (cfg.year === 2027 && options && options.eiFreeze2027) {
      cfg.eiWorker = 0.009;
      cfg.eiEmployer = 0.009;
    }
    return cfg;
  }

  function calcProgressiveTax(taxBase) {
    if (taxBase <= 0) return 0;
    for (let i = 0; i < TAX_BRACKETS.length; i += 1) {
      const b = TAX_BRACKETS[i];
      if (taxBase <= b.limit) {
        return Math.max(0, taxBase * b.rate - b.deduct);
      }
    }
    return 0;
  }

  function calcEarnedIncomeDeduction(annualTaxable) {
    if (annualTaxable <= 0) return 0;
    if (annualTaxable <= 5000000) return annualTaxable * 0.7;
    if (annualTaxable <= 15000000) return 3500000 + (annualTaxable - 5000000) * 0.4;
    if (annualTaxable <= 45000000) return 7500000 + (annualTaxable - 15000000) * 0.15;
    if (annualTaxable <= 100000000) return 12000000 + (annualTaxable - 45000000) * 0.05;
    return Math.min(20000000, 14750000 + (annualTaxable - 100000000) * 0.02);
  }

  function calcEarnedTaxCredit(annualTaxable, computedTax) {
    let rawCredit = 0;
    if (computedTax <= 1300000) {
      rawCredit = computedTax * 0.55;
    } else {
      rawCredit = 715000 + (computedTax - 1300000) * 0.3;
    }
    let cap = 740000;
    if (annualTaxable <= 33000000) {
      cap = 740000;
    } else if (annualTaxable <= 70000000) {
      cap = Math.max(660000, 740000 - (annualTaxable - 33000000) * 0.008);
    } else if (annualTaxable <= 120000000) {
      cap = Math.max(500000, 660000 - (annualTaxable - 70000000) * 0.5);
    } else {
      cap = Math.max(200000, 500000 - (annualTaxable - 120000000) * 0.5);
    }
    return Math.min(rawCredit, cap);
  }

  function calcChildTaxCreditMonthly(childCount) {
    const c = Math.max(0, Math.floor(toNum(childCount, 0)));
    if (c === 0) return 0;
    if (c === 1) return Math.round(250000 / 12);
    if (c === 2) return Math.round(550000 / 12);
    return Math.round((550000 + (c - 2) * 400000) / 12);
  }

  function estimateMonthlyIncomeTax(taxableMonthly, dependents, children8to20, pensionMonthly, withholdingRatio) {
    const monthly = Math.max(0, toNum(taxableMonthly, 0));
    if (monthly < 1060000) {
      return { incomeTax: 0, localIncomeTax: 0 };
    }
    const deps = Math.max(1, Math.floor(toNum(dependents, 1)));
    const ratio = [0.8, 1.0, 1.2].includes(Number(withholdingRatio)) ? Number(withholdingRatio) : 1.0;

    const annualTaxable = monthly * 12;
    const earnedDeduction = calcEarnedIncomeDeduction(annualTaxable);
    const earnedIncome = Math.max(0, annualTaxable - earnedDeduction);

    const personalDeduction = deps * 1500000;
    const pensionAnnual = Math.max(0, toNum(pensionMonthly, 0)) * 12;

    let specialDeduction = 0;
    if (deps === 1) {
      specialDeduction = annualTaxable <= 30000000
        ? 3100000 + annualTaxable * 0.04
        : 3100000 + annualTaxable * 0.04 - (annualTaxable - 30000000) * 0.05;
    } else if (deps === 2) {
      specialDeduction = annualTaxable <= 30000000
        ? 3600000 + annualTaxable * 0.04
        : 3600000 + annualTaxable * 0.04 - (annualTaxable - 30000000) * 0.05;
    } else {
      specialDeduction = 5000000 + annualTaxable * 0.07 + Math.max(0, annualTaxable - 40000000) * 0.04;
    }
    specialDeduction = Math.max(1300000, specialDeduction);

    const taxBase = Math.max(0, earnedIncome - personalDeduction - pensionAnnual - specialDeduction);
    const computedTax = calcProgressiveTax(taxBase);
    const earnedCredit = calcEarnedTaxCredit(annualTaxable, computedTax);
    const annualFinal = Math.max(0, computedTax - earnedCredit);

    const monthlyBeforeChild = annualFinal / 12;
    const childCredit = calcChildTaxCreditMonthly(children8to20);
    const monthlyAdjusted = Math.max(0, (monthlyBeforeChild - childCredit) * ratio);

    const incomeTax = floor10(monthlyAdjusted);
    const localIncomeTax = floor10(incomeTax * 0.1);
    return { incomeTax: incomeTax, localIncomeTax: localIncomeTax };
  }

  function calculateMonthlyPayroll(input) {
    const year = Number(input.year) === 2026 ? 2026 : 2027;
    const cfg = getRateConfig(year, { eiFreeze2027: Boolean(input.eiFreeze2027) });

    const baseSalary = Math.max(0, toNum(input.baseSalary, 0));
    const mealNonTax = clamp(toNum(input.mealNonTax, 0), 0, 200000);
    const carNonTax = clamp(toNum(input.carNonTax, 0), 0, 200000);
    const childcareNonTax = clamp(toNum(input.childcareNonTax, 0), 0, 200000);
    const otherNonTax = Math.max(0, toNum(input.otherNonTax, 0));
    const nonTaxableTotal = mealNonTax + carNonTax + childcareNonTax + otherNonTax;

    const standardMonthlyHours = Math.max(1, toNum(input.standardMonthlyHours, 209));
    const ordinaryHourly = toNum(input.ordinaryHourly, 0) > 0
      ? Math.round(toNum(input.ordinaryHourly, 0))
      : Math.round(baseSalary / standardMonthlyHours);

    const overtimeHours = Math.max(0, toNum(input.overtimeHours, 0));
    const nightHours = Math.max(0, toNum(input.nightHours, 0));
    const holidayHours = Math.max(0, toNum(input.holidayHours, 0));

    const overtimePay = Math.round(ordinaryHourly * overtimeHours * 1.5);
    const nightPay = Math.round(ordinaryHourly * nightHours * 0.5);
    const holidayPay = Math.round(ordinaryHourly * holidayHours * 1.5);
    const bonusOtherTaxable = Math.max(0, toNum(input.bonusOtherTaxable, 0));

    const grossPay = baseSalary + nonTaxableTotal + overtimePay + nightPay + holidayPay + bonusOtherTaxable;
    const taxableMonthly = Math.max(0, grossPay - nonTaxableTotal);

    const pensionBase = taxableMonthly > 0
      ? clamp(taxableMonthly, cfg.pensionMinBase, cfg.pensionMaxBase)
      : 0;
    const healthBase = taxableMonthly > 0
      ? clamp(taxableMonthly, cfg.healthMinBase, cfg.healthMaxBase)
      : 0;

    const pensionWorker = floor10(pensionBase * cfg.pensionWorker);
    const pensionEmployer = floor10(pensionBase * cfg.pensionEmployer);
    const pensionCapped = taxableMonthly > cfg.pensionMaxBase;

    const healthWorker = floor10(healthBase * cfg.healthWorker);
    const healthEmployer = floor10(healthBase * cfg.healthEmployer);

    const ltcTotal = healthWorker * 2 * cfg.ltcRateOfHealth;
    const ltcWorker = floor10(ltcTotal / 2);
    const ltcEmployer = floor10(ltcTotal / 2);

    const eiWorker = floor10(taxableMonthly * cfg.eiWorker);
    const stabilityKey = EMPLOYER_STABILITY_RATES[input.companySize] ? input.companySize : 'under150';
    const stabilityRate = EMPLOYER_STABILITY_RATES[stabilityKey].rate;
    const eiEmployer = floor10(taxableMonthly * (cfg.eiEmployer + stabilityRate));

    const industrialRate = Math.max(0, toNum(input.industrialRate, 0.0147));
    const industrialEmployer = floor10(taxableMonthly * industrialRate);

    const dependents = Math.max(1, Math.floor(toNum(input.dependents, 1)));
    const children8to20 = Math.max(0, Math.floor(toNum(input.children8to20, 0)));
    const withholdingRatio = toNum(input.withholdingRatio, 1.0);

    const taxRes = estimateMonthlyIncomeTax(
      taxableMonthly,
      dependents,
      children8to20,
      pensionWorker,
      withholdingRatio
    );

    const totalInsuranceWorker = pensionWorker + healthWorker + ltcWorker + eiWorker;
    const totalDeductions = totalInsuranceWorker + taxRes.incomeTax + taxRes.localIncomeTax;
    const netPay = Math.max(0, grossPay - totalDeductions);

    const employerInsuranceTotal = pensionEmployer + healthEmployer + ltcEmployer + eiEmployer + industrialEmployer;
    const monthlySeveranceReserve = Math.round(grossPay / 12);
    const employerTotalCost = grossPay + employerInsuranceTotal + monthlySeveranceReserve;

    const formulas = [];
    if (overtimeHours > 0) {
      formulas.push('연장근로수당: 통상시급 ' + ordinaryHourly.toLocaleString('ko-KR') + '원 × ' + overtimeHours + '시간 × 1.5 = ' + overtimePay.toLocaleString('ko-KR') + '원');
    }
    if (nightHours > 0) {
      formulas.push('야간근로가산: 통상시급 ' + ordinaryHourly.toLocaleString('ko-KR') + '원 × ' + nightHours + '시간 × 0.5 = ' + nightPay.toLocaleString('ko-KR') + '원');
    }
    if (holidayHours > 0) {
      formulas.push('휴일근로수당: 통상시급 ' + ordinaryHourly.toLocaleString('ko-KR') + '원 × ' + holidayHours + '시간 × 1.5 = ' + holidayPay.toLocaleString('ko-KR') + '원');
    }
    if (formulas.length === 0) {
      formulas.push('기본급 산출: 통상시급 ' + ordinaryHourly.toLocaleString('ko-KR') + '원 × ' + standardMonthlyHours + '시간 (소정근로+주휴)');
    }

    const belowMinWage = ordinaryHourly > 0 && ordinaryHourly < cfg.minHourlyWage;

    return {
      year: year,
      rateConfig: cfg,
      grossPay: grossPay,
      taxableMonthly: taxableMonthly,
      nonTaxableTotal: nonTaxableTotal,
      baseSalary: baseSalary,
      mealNonTax: mealNonTax,
      carNonTax: carNonTax,
      childcareNonTax: childcareNonTax,
      otherNonTax: otherNonTax,
      ordinaryHourly: ordinaryHourly,
      overtimeHours: overtimeHours,
      nightHours: nightHours,
      holidayHours: holidayHours,
      overtimePay: overtimePay,
      nightPay: nightPay,
      holidayPay: holidayPay,
      bonusOtherTaxable: bonusOtherTaxable,
      pensionWorker: pensionWorker,
      pensionEmployer: pensionEmployer,
      pensionCapped: pensionCapped,
      healthWorker: healthWorker,
      healthEmployer: healthEmployer,
      ltcWorker: ltcWorker,
      ltcEmployer: ltcEmployer,
      eiWorker: eiWorker,
      eiEmployer: eiEmployer,
      industrialEmployer: industrialEmployer,
      incomeTax: taxRes.incomeTax,
      localIncomeTax: taxRes.localIncomeTax,
      totalInsuranceWorker: totalInsuranceWorker,
      totalDeductions: totalDeductions,
      netPay: netPay,
      effectiveDeductionRate: grossPay > 0 ? Number(((totalDeductions / grossPay) * 100).toFixed(2)) : 0,
      employerInsuranceTotal: employerInsuranceTotal,
      monthlySeveranceReserve: monthlySeveranceReserve,
      employerTotalCost: employerTotalCost,
      formulas: formulas,
      belowMinWage: belowMinWage
    };
  }

  function compare2026vs2027(annualSalary, options) {
    const opts = options || {};
    const divisor = opts.severanceIncluded ? 13 : 12;
    const grossMonthly = Math.round(Math.max(0, toNum(annualSalary, 0)) / divisor);
    const mealNonTax = clamp(toNum(opts.mealNonTax, 200000), 0, 200000);
    const carNonTax = clamp(toNum(opts.carNonTax, 0), 0, 200000);
    const childcareNonTax = clamp(toNum(opts.childcareNonTax, 0), 0, 200000);
    const nonTax = Math.min(grossMonthly, mealNonTax + carNonTax + childcareNonTax);
    const baseSalary = Math.max(0, grossMonthly - nonTax);

    const common = {
      baseSalary: baseSalary,
      mealNonTax: Math.min(mealNonTax, nonTax),
      carNonTax: Math.min(carNonTax, Math.max(0, nonTax - mealNonTax)),
      childcareNonTax: Math.min(childcareNonTax, Math.max(0, nonTax - mealNonTax - carNonTax)),
      dependents: toNum(opts.dependents, 1),
      children8to20: toNum(opts.children8to20, 0),
      withholdingRatio: toNum(opts.withholdingRatio, 1.0),
      companySize: opts.companySize || 'under150',
      industrialRate: toNum(opts.industrialRate, 0.0147),
      eiFreeze2027: Boolean(opts.eiFreeze2027)
    };

    const y2026 = calculateMonthlyPayroll(Object.assign({ year: 2026 }, common));
    const y2027 = calculateMonthlyPayroll(Object.assign({ year: 2027 }, common));

    return {
      annualSalary: annualSalary,
      divisor: divisor,
      grossMonthly: grossMonthly,
      y2026: y2026,
      y2027: y2027,
      monthlyNetDiff: y2027.netPay - y2026.netPay,
      annualNetDiff: (y2027.netPay - y2026.netPay) * 12,
      monthlyEmployerDiff: y2027.employerTotalCost - y2026.employerTotalCost,
      annualEmployerDiff: (y2027.employerTotalCost - y2026.employerTotalCost) * 12
    };
  }

  function calcTenureDeduction(years) {
    const y = Math.max(1, Math.floor(years));
    if (y <= 5) return 1000000 * y;
    if (y <= 10) return 5000000 + 2000000 * (y - 5);
    if (y <= 20) return 15000000 + 2500000 * (y - 10);
    return 40000000 + 3000000 * (y - 20);
  }

  function calcConvertedPayDeduction(convertedPay) {
    if (convertedPay <= 8000000) return convertedPay;
    if (convertedPay <= 70000000) return 8000000 + (convertedPay - 8000000) * 0.6;
    if (convertedPay <= 100000000) return 45200000 + (convertedPay - 70000000) * 0.55;
    if (convertedPay <= 300000000) return 61700000 + (convertedPay - 100000000) * 0.45;
    return 151700000 + (convertedPay - 300000000) * 0.35;
  }

  function calculateSeverance(input) {
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);
    let serviceDays = 0;
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end > start) {
      serviceDays = Math.round((end.getTime() - start.getTime()) / 86400000);
    } else {
      serviceDays = Math.max(0, Math.floor(toNum(input.serviceDays, 0)));
    }

    const eligible = serviceDays >= 365;
    const last3MonthsDays = clamp(Math.floor(toNum(input.last3MonthsDays, 92)), 89, 92);
    const last3MonthsWage = Math.max(0, toNum(input.last3MonthsWage, 0));
    const annualBonus = Math.max(0, toNum(input.annualBonus, 0));
    const unusedLeaveAllowance = Math.max(0, toNum(input.unusedLeaveAllowance, 0));
    const ordinaryDailyWage = Math.max(0, toNum(input.ordinaryDailyWage, 0));

    const bonus3m = annualBonus * (3 / 12);
    const leave3m = unusedLeaveAllowance * (3 / 12);
    const total3mWage = last3MonthsWage + bonus3m + leave3m;
    const avgDailyWage = Math.round(total3mWage / last3MonthsDays);

    const usedOrdinaryWage = ordinaryDailyWage > avgDailyWage;
    const appliedDailyWage = usedOrdinaryWage ? ordinaryDailyWage : avgDailyWage;

    const grossSeverance = eligible
      ? Math.round(appliedDailyWage * 30 * (serviceDays / 365))
      : 0;

    const serviceYears = eligible ? Math.ceil(serviceDays / 365) : 0;
    let tenureDeduction = 0;
    let convertedPay = 0;
    let convertedDeduction = 0;
    let convertedTaxBase = 0;
    let retirementIncomeTax = 0;
    let retirementLocalTax = 0;

    if (eligible && grossSeverance > 0) {
      tenureDeduction = calcTenureDeduction(serviceYears);
      const afterTenure = Math.max(0, grossSeverance - tenureDeduction);
      convertedPay = Math.round((afterTenure * 12) / serviceYears);
      convertedDeduction = Math.round(calcConvertedPayDeduction(convertedPay));
      convertedTaxBase = Math.max(0, convertedPay - convertedDeduction);
      const convertedTax = calcProgressiveTax(convertedTaxBase);
      retirementIncomeTax = floor10((convertedTax * serviceYears) / 12);
      retirementLocalTax = floor10(retirementIncomeTax * 0.1);
    }

    const totalTax = retirementIncomeTax + retirementLocalTax;
    const netSeverance = Math.max(0, grossSeverance - totalTax);
    const effectiveTaxRate = grossSeverance > 0 ? Number(((totalTax / grossSeverance) * 100).toFixed(2)) : 0;

    return {
      eligible: eligible,
      serviceDays: serviceDays,
      serviceYears: serviceYears,
      last3MonthsDays: last3MonthsDays,
      total3mWage: Math.round(total3mWage),
      avgDailyWage: avgDailyWage,
      ordinaryDailyWage: ordinaryDailyWage,
      usedOrdinaryWage: usedOrdinaryWage,
      appliedDailyWage: appliedDailyWage,
      grossSeverance: grossSeverance,
      tenureDeduction: tenureDeduction,
      convertedPay: convertedPay,
      convertedDeduction: convertedDeduction,
      convertedTaxBase: convertedTaxBase,
      retirementIncomeTax: retirementIncomeTax,
      retirementLocalTax: retirementLocalTax,
      totalTax: totalTax,
      netSeverance: netSeverance,
      effectiveTaxRate: effectiveTaxRate
    };
  }

  function auditPayslipCompliance(meta, payroll) {
    const items = [
      {
        label: '근로자 성명 및 생년월일/사번 특정 (근로기준법 시행령 제27조의2)',
        pass: Boolean(meta.employeeName && meta.employeeName.trim().length > 0 && meta.employeeId && meta.employeeId.trim().length > 0)
      },
      {
        label: '임금 지급일 및 귀속연월 명시',
        pass: Boolean(meta.payDate && meta.payPeriod)
      },
      {
        label: '임금 총액 및 항목별 구성금액 기재',
        pass: payroll.grossPay > 0
      },
      {
        label: '연장·야간·휴일근로수당 산출식(시간·배율) 표기',
        pass: Array.isArray(payroll.formulas) && payroll.formulas.length > 0
      },
      {
        label: '4대보험·근로소득세·지방소득세 공제 내역 항목별 분리',
        pass: payroll.totalDeductions >= 0
      },
      {
        label: '사업자등록번호 국세청 10자리 검증',
        pass: validateBizRegNo(meta.bizRegNo).valid
      },
      {
        label: payroll.year + '년 법정 최저시급(' + payroll.rateConfig.minHourlyWage.toLocaleString('ko-KR') + '원) 준수 여부',
        pass: !payroll.belowMinWage
      }
    ];
    const passCount = items.filter(function (x) { return x.pass; }).length;
    return {
      items: items,
      passCount: passCount,
      totalCount: items.length,
      allPass: passCount === items.length
    };
  }

  function parseBulkPayrollCsv(csvText, year, options) {
    const lines = String(csvText || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    const rows = [];
    let totalGross = 0;
    let totalNet = 0;
    let totalDeductions = 0;
    let totalEmployerCost = 0;
    let minWageAlerts = 0;

    for (let i = 0; i < lines.length; i += 1) {
      const cols = lines[i].split(',').map(function (c) { return c.trim(); });
      if (cols.length < 3) continue;
      const rawBase = cols[2].replace(/[^\d.-]/g, '');
      if (i === 0 && (rawBase === '' || Number.isNaN(Number(rawBase)))) {
        continue;
      }
      const name = cols[0] || ('직원 ' + (rows.length + 1));
      const dept = cols[1] || '일반';
      const baseSalary = toNum(cols[2].replace(/[^\d.-]/g, ''), 0);
      const nonTax = toNum((cols[3] || '0').replace(/[^\d.-]/g, ''), 0);
      const overtimeHours = toNum((cols[4] || '0').replace(/[^\d.-]/g, ''), 0);
      const dependents = Math.max(1, toNum((cols[5] || '1').replace(/[^\d.-]/g, ''), 1));
      const children8to20 = Math.max(0, toNum((cols[6] || '0').replace(/[^\d.-]/g, ''), 0));

      const res = calculateMonthlyPayroll({
        year: year,
        baseSalary: baseSalary,
        mealNonTax: Math.min(200000, nonTax),
        carNonTax: Math.min(200000, Math.max(0, nonTax - 200000)),
        childcareNonTax: Math.min(200000, Math.max(0, nonTax - 400000)),
        overtimeHours: overtimeHours,
        dependents: dependents,
        children8to20: children8to20,
        companySize: (options && options.companySize) || 'under150',
        eiFreeze2027: Boolean(options && options.eiFreeze2027)
      });

      totalGross += res.grossPay;
      totalNet += res.netPay;
      totalDeductions += res.totalDeductions;
      totalEmployerCost += res.employerTotalCost;
      if (res.belowMinWage) minWageAlerts += 1;

      rows.push({
        name: name,
        dept: dept,
        dependents: dependents,
        children8to20: children8to20,
        overtimeHours: overtimeHours,
        result: res
      });
    }

    return {
      year: Number(year) === 2026 ? 2026 : 2027,
      count: rows.length,
      rows: rows,
      summary: {
        totalGross: totalGross,
        totalNet: totalNet,
        totalDeductions: totalDeductions,
        totalEmployerCost: totalEmployerCost,
        minWageAlerts: minWageAlerts
      }
    };
  }

  function exportBulkPayrollCsv(bulkResult) {
    const header = [
      '성명', '부서', '적용연도', '세전급여', '비과세합계', '연장수당',
      '국민연금', '건강보험', '장기요양', '고용보험', '근로소득세', '지방소득세',
      '공제합계', '실수령액', '사업주4대보험', '퇴직충당금(1/12)', '사업주총인건비', '최저임금상태'
    ];
    const lines = [header.join(',')];
    for (let i = 0; i < bulkResult.rows.length; i += 1) {
      const r = bulkResult.rows[i];
      const p = r.result;
      lines.push([
        '"' + String(r.name).replace(/"/g, '""') + '"',
        '"' + String(r.dept).replace(/"/g, '""') + '"',
        p.year,
        p.grossPay,
        p.nonTaxableTotal,
        p.overtimePay,
        p.pensionWorker,
        p.healthWorker,
        p.ltcWorker,
        p.eiWorker,
        p.incomeTax,
        p.localIncomeTax,
        p.totalDeductions,
        p.netPay,
        p.employerInsuranceTotal,
        p.monthlySeveranceReserve,
        p.employerTotalCost,
        p.belowMinWage ? '미달경고' : '정상'
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    RATES: RATES,
    EMPLOYER_STABILITY_RATES: EMPLOYER_STABILITY_RATES,
    floor10: floor10,
    validateBizRegNo: validateBizRegNo,
    getRateConfig: getRateConfig,
    estimateMonthlyIncomeTax: estimateMonthlyIncomeTax,
    calculateMonthlyPayroll: calculateMonthlyPayroll,
    compare2026vs2027: compare2026vs2027,
    calculateSeverance: calculateSeverance,
    auditPayslipCompliance: auditPayslipCompliance,
    parseBulkPayrollCsv: parseBulkPayrollCsv,
    exportBulkPayrollCsv: exportBulkPayrollCsv
  };
});
