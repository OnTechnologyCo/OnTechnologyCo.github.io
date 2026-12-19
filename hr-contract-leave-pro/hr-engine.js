/**
 * K-HR Contract & Leave Pro Engine (2026-2027)
 * Pure calculation & legal compliance engine (UMD: Browser + Node.js)
 * Zero external dependencies. Verified against MOEL 2026 (10,320 KRW) & 2027 (10,700 KRW) minimum wage
 * and Labor Standards Act Articles 17, 54, 55, 60 & Minimum Wage Act Article 5(2).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KHREngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MIN_WAGE = {
    2026: {
      year: 2026,
      hourly: 10320,
      monthly209: 2156880,
      yoyPct: 2.9,
      effectiveFrom: '2026-01-01',
      source: '고용노동부 2026년 적용 최저임금 고시'
    },
    2027: {
      year: 2027,
      hourly: 10700,
      monthly209: 2236300,
      yoyPct: 3.7,
      effectiveFrom: '2027-01-01',
      source: '고용노동부 2027년 적용 최저임금 고시'
    }
  };

  const WEEKS_PER_MONTH = 365 / 12 / 7; // 4.345238...

  function clampNumber(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
  }

  /**
   * Calculate monthly contractual paid hours (including weekly holiday hours if weeklyHours >= 15)
   * 주 40시간 -> 주휴 8시간 -> Math.ceil(48 * 4.345238) = 209시간
   */
  function calcMonthlyPaidHours(weeklyHours) {
    const wh = clampNumber(weeklyHours, 0, 52, 40);
    const weeklyHolidayHours = wh >= 15 ? Math.min(8, (wh / 40) * 8) : 0;
    const totalWeeklyPaid = wh + weeklyHolidayHours;
    const monthlyHours = totalWeeklyPaid > 0 ? Math.ceil(totalWeeklyPaid * WEEKS_PER_MONTH) : 0;
    return {
      weeklyHours: wh,
      weeklyHolidayEligible: wh >= 15,
      weeklyHolidayHours: Number(weeklyHolidayHours.toFixed(2)),
      monthlyPaidHours: monthlyHours
    };
  }

  /**
   * Required statutory break minutes per day (Labor Standards Act Art. 54)
   * 4h+ -> 30m+, 8h+ -> 60m+
   */
  function calcRequiredBreakMinutes(dailyWorkHours) {
    const dh = clampNumber(dailyWorkHours, 0, 24, 8);
    if (dh >= 8) return 60;
    if (dh >= 4) return 30;
    return 0;
  }

  /**
   * Audit wage compliance, probation 10% reduction legality, and 2026->2027 delta.
   */
  function auditWageCompliance(params) {
    const p = params || {};
    const year = p.year === 2026 ? 2026 : 2027;
    const mw = MIN_WAGE[year];
    const contractType = p.contractType || 'regular'; // regular | fixed | parttime | freelancer
    const payType = p.payType || 'monthly'; // monthly | hourly
    const amount = clampNumber(p.amount, 0, 1000000000, 0);
    const weeklyHours = clampNumber(p.weeklyHours, 0, 52, 40);
    const dailyHours = clampNumber(p.dailyHours, 0, 16, Math.min(8, weeklyHours / 5));
    const breakMinutes = clampNumber(p.breakMinutes, 0, 240, 60);
    const contractMonths = clampNumber(p.contractMonths, 0, 600, 12);
    const isProbation = Boolean(p.isProbation);
    const probationMonths = clampNumber(p.probationMonths, 0, 12, isProbation ? 3 : 0);
    const isSimpleLabor = Boolean(p.isSimpleLabor);

    const hoursInfo = calcMonthlyPaidHours(weeklyHours);
    const requiredBreakMinutes = calcRequiredBreakMinutes(dailyHours);
    const breakCompliant = contractType === 'freelancer' ? true : breakMinutes >= requiredBreakMinutes;

    // Probation 10% reduction legality (Minimum Wage Act Art. 5(2))
    let probationReductionAllowed = false;
    const probationIssues = [];
    if (isProbation && contractType !== 'freelancer') {
      if (contractMonths > 0 && contractMonths < 12) {
        probationIssues.push('계약기간이 1년 미만인 경우 수습기간 최저임금 10% 감액이 불가합니다(최저임금법 제5조 제2항).');
      }
      if (isSimpleLabor) {
        probationIssues.push('단순노무종사자(서빙·배달·편의점·청소 등)는 수습기간이라도 최저임금 10% 감액이 불가합니다.');
      }
      if (probationMonths > 3) {
        probationIssues.push('수습기간 감액은 최대 3개월까지만 허용됩니다(3개월 초과 기간은 100% 지급 필수).');
      }
      probationReductionAllowed = probationIssues.length === 0;
    }

    const applicableMinHourly = (isProbation && probationReductionAllowed)
      ? Math.round(mw.hourly * 0.9)
      : mw.hourly;

    let effectiveHourly = 0;
    let monthlyTotal = 0;
    let weeklyHolidayPayMonthly = 0;

    if (payType === 'hourly') {
      effectiveHourly = amount;
      const baseMonthly = Math.round(amount * weeklyHours * WEEKS_PER_MONTH);
      weeklyHolidayPayMonthly = hoursInfo.weeklyHolidayEligible
        ? Math.round(amount * hoursInfo.weeklyHolidayHours * WEEKS_PER_MONTH)
        : 0;
      monthlyTotal = Math.round(amount * hoursInfo.monthlyPaidHours);
    } else {
      monthlyTotal = Math.round(amount);
      effectiveHourly = hoursInfo.monthlyPaidHours > 0
        ? Math.round(monthlyTotal / hoursInfo.monthlyPaidHours)
        : 0;
      weeklyHolidayPayMonthly = hoursInfo.weeklyHolidayEligible
        ? Math.round(effectiveHourly * hoursInfo.weeklyHolidayHours * WEEKS_PER_MONTH)
        : 0;
    }

    const minMonthlyRequired = Math.round(applicableMinHourly * hoursInfo.monthlyPaidHours);
    const isMinimumWageCompliant = contractType === 'freelancer'
      ? true
      : (hoursInfo.monthlyPaidHours === 0 ? true : effectiveHourly >= applicableMinHourly);

    const monthlyShortfall = isMinimumWageCompliant
      ? 0
      : Math.max(0, minMonthlyRequired - monthlyTotal);

    // Compare against 2027 full minimum wage for year-end planning
    const minMonthly2027Full = Math.round(MIN_WAGE[2027].hourly * hoursInfo.monthlyPaidHours);
    const monthlyIncreaseFor2027 = contractType === 'freelancer'
      ? 0
      : Math.max(0, minMonthly2027Full - monthlyTotal);

    const warnings = [];
    if (!isMinimumWageCompliant) {
      warnings.push(
        `${year}년 적용 최저시급(${applicableMinHourly.toLocaleString('ko-KR')}원) 미달: 환산 시급 ${effectiveHourly.toLocaleString('ko-KR')}원 (월 부족액 ${monthlyShortfall.toLocaleString('ko-KR')}원)`
      );
    }
    if (!breakCompliant) {
      warnings.push(
        `근로기준법 제54조 휴게시간 부족: 1일 ${dailyHours}시간 근무 시 최소 ${requiredBreakMinutes}분 이상 부여 필요 (현재 ${breakMinutes}분)`
      );
    }
    probationIssues.forEach(function (msg) {
      warnings.push(msg);
    });
    if (contractType !== 'freelancer' && weeklyHours > 40) {
      warnings.push('주 40시간 초과 근로 시 상시 5인 이상 사업장은 연장근로 50% 가산수당(1.5배) 별도 지급이 필요합니다.');
    }

    return {
      year: year,
      minWageStandard: mw.hourly,
      applicableMinHourly: applicableMinHourly,
      effectiveHourly: effectiveHourly,
      monthlyTotal: monthlyTotal,
      minMonthlyRequired: minMonthlyRequired,
      monthlyShortfall: monthlyShortfall,
      weeklyHolidayPayMonthly: weeklyHolidayPayMonthly,
      minMonthly2027Full: minMonthly2027Full,
      monthlyIncreaseFor2027: monthlyIncreaseFor2027,
      hoursInfo: hoursInfo,
      requiredBreakMinutes: requiredBreakMinutes,
      breakCompliant: breakCompliant,
      probationReductionAllowed: probationReductionAllowed,
      probationIssues: probationIssues,
      isMinimumWageCompliant: isMinimumWageCompliant,
      overallCompliant: isMinimumWageCompliant && breakCompliant && probationIssues.length === 0,
      warnings: warnings
    };
  }

  /**
   * Parse YYYY-MM-DD safely in UTC to avoid timezone drift.
   */
  function parseUtcDate(str) {
    if (!str || typeof str !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return dt;
  }

  function diffDaysUtc(startDt, endDt) {
    return Math.floor((endDt.getTime() - startDt.getTime()) / 86400000);
  }

  function completedMonthsBetween(startDt, endDt) {
    let months = (endDt.getUTCFullYear() - startDt.getUTCFullYear()) * 12
      + (endDt.getUTCMonth() - startDt.getUTCMonth());
    if (endDt.getUTCDate() < startDt.getUTCDate()) {
      months -= 1;
    }
    return Math.max(0, months);
  }

  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || (y % 400 === 0);
  }

  /**
   * Calculate annual leave (Labor Standards Act Art. 60) — Hire-date vs Fiscal-year (Jan 1)
   * plus unused annual leave allowance.
   */
  function calculateAnnualLeave(params) {
    const p = params || {};
    const hireDate = parseUtcDate(p.hireDate || '2025-03-02');
    const refDate = parseUtcDate(p.refDate || '2026-12-31');
    if (!hireDate || !refDate || refDate < hireDate) {
      return { error: '입사일과 기준일을 올바르게 입력해 주세요(기준일은 입사일 이후여야 합니다).' };
    }

    const companySize5Plus = p.companySize5Plus !== false;
    const weeklyHours = clampNumber(p.weeklyHours, 1, 52, 40);
    const dailyHours = clampNumber(p.dailyHours, 1, 12, Math.min(8, weeklyHours / 5));
    const monthlyOrdinaryWage = clampNumber(p.monthlyOrdinaryWage, 0, 500000000, 2500000);
    const usedDays = clampNumber(p.usedDays, 0, 40, 0);
    const attendance80Plus = p.attendance80Plus !== false;

    const statutoryEligible = companySize5Plus && weeklyHours >= 15;
    const totalDaysWorked = diffDaysUtc(hireDate, refDate) + 1;
    const completedMonths = completedMonthsBetween(hireDate, refDate);
    const completedYears = Math.floor(completedMonths / 12);

    // 1. Hire-date basis (법정 원칙)
    let hireBasisDays = 0;
    let hireBasisRule = '';
    if (!statutoryEligible) {
      hireBasisDays = 0;
      hireBasisRule = !companySize5Plus
        ? '상시근로자 5인 미만 사업장(근로기준법 제60조 법정 연차 미적용)'
        : '주 15시간 미만 초단시간 근로자(법정 연차 미적용)';
    } else if (completedYears < 1) {
      hireBasisDays = Math.min(11, completedMonths);
      hireBasisRule = `1년 미만 근로자: 1개월 개근 시 1일 (만 ${completedMonths}개월 → 최대 11일)`;
    } else if (!attendance80Plus) {
      hireBasisDays = Math.min(11, completedMonths % 12 === 0 ? 11 : completedMonths % 12);
      hireBasisRule = '출근율 80% 미만: 1개월 개근 시 1일 적용';
    } else {
      const bonus = completedYears >= 3 ? Math.floor((completedYears - 1) / 2) : 0;
      hireBasisDays = Math.min(25, 15 + bonus);
      hireBasisRule = `만 ${completedYears}년 근속 (기본 15일 + 가산 ${bonus}일, 상한 25일)`;
    }

    // Part-time proportional adjustment (주 15~39시간)
    const isPartTimeProRata = statutoryEligible && weeklyHours < 40;
    const partTimeRatio = isPartTimeProRata ? (weeklyHours / 40) : 1;
    const hireBasisHours = Number((hireBasisDays * partTimeRatio * 8).toFixed(1));
    const hireBasisEffectiveDays = isPartTimeProRata
      ? Number((hireBasisHours / Math.max(1, dailyHours)).toFixed(1))
      : hireBasisDays;

    // 2. Fiscal-year basis (회계연도 1월 1일 기준 — 실무 다수 기업)
    const hireYear = hireDate.getUTCFullYear();
    const refYear = refDate.getUTCFullYear();
    const fiscalYearDiff = refYear - hireYear;
    let fiscalBasisDays = 0;
    let fiscalBasisRule = '';

    if (!statutoryEligible) {
      fiscalBasisDays = 0;
      fiscalBasisRule = hireBasisRule;
    } else if (fiscalYearDiff === 0) {
      // 입사 당해연도: 1개월 개근 시 1일
      fiscalBasisDays = Math.min(11, completedMonths);
      fiscalBasisRule = `입사 당해연도(${hireYear}년): 매월 개근 1일 (누적 ${fiscalBasisDays}일)`;
    } else if (fiscalYearDiff === 1) {
      // 이듬해 1월 1일: 전년도 재직일수 비례연차 = 15 * (재직일수 / 365)
      const endOfHireYear = new Date(Date.UTC(hireYear, 11, 31));
      const daysInHireYear = diffDaysUtc(hireDate, endOfHireYear) + 1;
      const yearLength = isLeapYear(hireYear) ? 366 : 365;
      fiscalBasisDays = Number((15 * (daysInHireYear / yearLength)).toFixed(1));
      fiscalBasisRule = `${refYear}년 1월 1일 비례연차: 15 × (${daysInHireYear}/${yearLength}일) = ${fiscalBasisDays}일`;
    } else {
      const fBonus = fiscalYearDiff >= 4 ? Math.floor((fiscalYearDiff - 2) / 2) : 0;
      fiscalBasisDays = Math.min(25, 15 + fBonus);
      fiscalBasisRule = `${refYear}년 회계연도 기준 (기본 15일 + 가산 ${fBonus}일, 상한 25일)`;
    }

    // 3. Unused leave allowance (통상임금 기반)
    const hoursInfo = calcMonthlyPaidHours(weeklyHours);
    const hourlyOrdinaryWage = hoursInfo.monthlyPaidHours > 0
      ? Math.round(monthlyOrdinaryWage / hoursInfo.monthlyPaidHours)
      : 0;
    const dailyOrdinaryWage = Math.round(hourlyOrdinaryWage * dailyHours);
    const remainingHireDays = Math.max(0, Number((hireBasisEffectiveDays - usedDays).toFixed(1)));
    const unusedAllowance = Math.round(remainingHireDays * dailyOrdinaryWage);

    // Build 5-year projection table (hire-date basis)
    const schedule = [];
    for (let yr = 0; yr <= 5; yr++) {
      let grant = 0;
      let note = '';
      if (!statutoryEligible) {
        grant = 0;
        note = '미적용';
      } else if (yr === 0) {
        grant = 11;
        note = '1년 미만 매월 1일 (최대 11일)';
      } else {
        const b = yr >= 3 ? Math.floor((yr - 1) / 2) : 0;
        grant = Math.min(25, 15 + b);
        note = yr === 1 ? '1년 만근 15일' : `기본 15일 + 가산 ${b}일`;
      }
      schedule.push({
        serviceYear: yr === 0 ? '1년 미만' : `만 ${yr}년`,
        calendarYear: hireYear + yr,
        days: isPartTimeProRata ? Number(((grant * partTimeRatio * 8) / Math.max(1, dailyHours)).toFixed(1)) : grant,
        hours: Number((grant * partTimeRatio * 8).toFixed(1)),
        note: note
      });
    }

    return {
      statutoryEligible: statutoryEligible,
      totalDaysWorked: totalDaysWorked,
      completedMonths: completedMonths,
      completedYears: completedYears,
      isPartTimeProRata: isPartTimeProRata,
      hireBasisDays: hireBasisEffectiveDays,
      hireBasisHours: hireBasisHours,
      hireBasisRule: hireBasisRule,
      fiscalBasisDays: fiscalBasisDays,
      fiscalBasisRule: fiscalBasisRule,
      favorableDifference: Number((hireBasisEffectiveDays - fiscalBasisDays).toFixed(1)),
      hourlyOrdinaryWage: hourlyOrdinaryWage,
      dailyOrdinaryWage: dailyOrdinaryWage,
      usedDays: usedDays,
      remainingDays: remainingHireDays,
      unusedAllowance: unusedAllowance,
      schedule: schedule
    };
  }

  /**
   * Validate Labor Standards Act Art. 17 mandatory written contract items
   */
  function validateContractFields(doc) {
    const d = doc || {};
    const checks = [
      { key: 'employerName', label: '사업체명(사업주)', ok: Boolean((d.employerName || '').trim()) },
      { key: 'employeeName', label: '근로자 성명', ok: Boolean((d.employeeName || '').trim()) },
      { key: 'startDate', label: '근로개시일(계약기간)', ok: Boolean(parseUtcDate(d.startDate || '')) },
      { key: 'workplace', label: '근무장소', ok: Boolean((d.workplace || '').trim()) },
      { key: 'jobDuty', label: '업무내용', ok: Boolean((d.jobDuty || '').trim()) },
      { key: 'workHours', label: '소정근로시간 및 휴게시간', ok: Number(d.weeklyHours) > 0 },
      { key: 'payAmount', label: '임금(구성항목·계산방법·지급일)', ok: Number(d.payAmount) > 0 && Boolean((d.payDay || '').trim()) },
      { key: 'weeklyHolidayDay', label: '주휴일(유급휴일)', ok: Boolean((d.weeklyHolidayDay || '').trim()) }
    ];
    const missing = checks.filter(function (c) { return !c.ok; });
    return {
      passed: missing.length === 0,
      completedCount: checks.length - missing.length,
      totalCount: checks.length,
      checks: checks,
      missing: missing
    };
  }

  /**
   * Bulk CSV HR Compliance & 2027 Minimum Wage Impact Analyzer
   * Columns: 직원명,고용형태,입사일,주근로시간,급여유형,급여액,수습여부,단순노무여부,미사용연차
   */
  function analyzeBulkHrCsv(csvText, targetYear) {
    const year = targetYear === 2026 ? 2026 : 2027;
    const raw = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!raw) {
      return { rows: [], summary: { total: 0, compliant: 0, nonCompliant: 0, monthlyShortfallTotal: 0, unusedLeaveAllowanceTotal: 0, increase2027Total: 0 } };
    }

    const lines = raw.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    const rows = [];
    let compliant = 0;
    let nonCompliant = 0;
    let monthlyShortfallTotal = 0;
    let unusedLeaveAllowanceTotal = 0;
    let increase2027Total = 0;

    lines.forEach(function (line, idx) {
      const cols = line.split(',').map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
      // Skip header line
      if (idx === 0 && (cols[0].includes('직원') || cols[0].toLowerCase().includes('name'))) {
        return;
      }
      if (cols.length < 6) return;

      const name = cols[0] || `직원_${idx}`;
      const rawType = (cols[1] || '정규직').toLowerCase();
      let contractType = 'regular';
      if (rawType.includes('단시간') || rawType.includes('알바') || rawType.includes('part')) contractType = 'parttime';
      else if (rawType.includes('기간') || rawType.includes('계약') || rawType.includes('fixed')) contractType = 'fixed';
      else if (rawType.includes('프리') || rawType.includes('용역') || rawType.includes('free')) contractType = 'freelancer';

      const hireDate = cols[2] || '2025-01-02';
      const weeklyHours = clampNumber(cols[3], 1, 52, 40);
      const rawPayType = (cols[4] || '월급').toLowerCase();
      const payType = (rawPayType.includes('시급') || rawPayType.includes('hour')) ? 'hourly' : 'monthly';
      const amount = clampNumber(String(cols[5] || '0').replace(/[^0-9.]/g, ''), 0, 1000000000, 0);
      const isProbation = /^(y|yes|true|1|수습|예)$/i.test(cols[6] || '');
      const isSimpleLabor = /^(y|yes|true|1|단순|예)$/i.test(cols[7] || '');
      const unusedLeave = clampNumber(cols[8], 0, 35, 0);

      const dailyHours = Math.min(8, Math.max(1, Number((weeklyHours / 5).toFixed(1))));
      const audit = auditWageCompliance({
        year: year,
        contractType: contractType,
        payType: payType,
        amount: amount,
        weeklyHours: weeklyHours,
        dailyHours: dailyHours,
        breakMinutes: dailyHours >= 8 ? 60 : (dailyHours >= 4 ? 30 : 0),
        contractMonths: contractType === 'parttime' ? 6 : 12,
        isProbation: isProbation,
        probationMonths: isProbation ? 3 : 0,
        isSimpleLabor: isSimpleLabor
      });

      const dailyOrdinary = Math.round(audit.effectiveHourly * dailyHours);
      const leaveAllowance = contractType === 'freelancer' ? 0 : Math.round(unusedLeave * dailyOrdinary);

      if (audit.overallCompliant) compliant += 1;
      else nonCompliant += 1;

      monthlyShortfallTotal += audit.monthlyShortfall;
      unusedLeaveAllowanceTotal += leaveAllowance;
      increase2027Total += audit.monthlyIncreaseFor2027;

      rows.push({
        name: name,
        contractType: contractType,
        hireDate: hireDate,
        weeklyHours: weeklyHours,
        payType: payType,
        amount: amount,
        effectiveHourly: audit.effectiveHourly,
        monthlyTotal: audit.monthlyTotal,
        applicableMinHourly: audit.applicableMinHourly,
        monthlyShortfall: audit.monthlyShortfall,
        monthlyIncreaseFor2027: audit.monthlyIncreaseFor2027,
        unusedLeave: unusedLeave,
        leaveAllowance: leaveAllowance,
        compliant: audit.overallCompliant,
        issueText: audit.warnings.length > 0 ? audit.warnings[0] : '정상(적법)'
      });
    });

    return {
      year: year,
      rows: rows,
      summary: {
        total: rows.length,
        compliant: compliant,
        nonCompliant: nonCompliant,
        monthlyShortfallTotal: monthlyShortfallTotal,
        unusedLeaveAllowanceTotal: unusedLeaveAllowanceTotal,
        increase2027Total: increase2027Total
      }
    };
  }

  return {
    MIN_WAGE: MIN_WAGE,
    WEEKS_PER_MONTH: WEEKS_PER_MONTH,
    calcMonthlyPaidHours: calcMonthlyPaidHours,
    calcRequiredBreakMinutes: calcRequiredBreakMinutes,
    auditWageCompliance: auditWageCompliance,
    calculateAnnualLeave: calculateAnnualLeave,
    validateContractFields: validateContractFields,
    analyzeBulkHrCsv: analyzeBulkHrCsv
  };
});
