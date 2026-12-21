// K-Loan, Stress DSR & Refinance Pro v1.0 — Pure Deterministic Engine (100% Browser-Local)

export const STAMP_DUTY_BRACKETS = [
  { max: 50_000_000, total: 0, label: '5천만원 이하 (비과세)' },
  { max: 100_000_000, total: 70_000, label: '5천만원 초과 ~ 1억원 이하 (총 7만원 / 고객 3.5만원)' },
  { max: 1_000_000_000, total: 150_000, label: '1억원 초과 ~ 10억원 이하 (총 15만원 / 고객 7.5만원)' },
  { max: Infinity, total: 350_000, label: '10억원 초과 (총 35만원 / 고객 17.5만원)' },
];

export const STRESS_RATE_WEIGHTS = {
  variable: { weight: 1.0, label: '변동형 (스트레스 금리 100% 반영)' },
  mixed: { weight: 0.6, label: '혼합형 (5년 고정 후 변동, 60% 반영)' },
  periodic: { weight: 0.3, label: '주기형 (5년 주기 변동, 30% 반영)' },
  fixed: { weight: 0.0, label: '순수고정형 (0% 반영)' },
};

function clampNum(v, min = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, n);
}

/**
 * Standard monthly payment for Equal Principal & Interest (원리금균등)
 */
export function calcMonthlyEqualPI(principal, annualRatePct, months) {
  const P = clampNum(principal, 0);
  const n = Math.max(1, Math.round(clampNum(months, 1)));
  const r = clampNum(annualRatePct, 0) / 100 / 12;
  if (P <= 0) return 0;
  if (r === 0) return P / n;
  const factor = Math.pow(1 + r, n);
  return (P * r * factor) / (factor - 1);
}

/**
 * Max principal affordable for a given monthly payment under Equal P&I
 */
export function calcMaxPrincipalFromMonthly(monthlyPayment, annualRatePct, months) {
  const pmt = clampNum(monthlyPayment, 0);
  const n = Math.max(1, Math.round(clampNum(months, 1)));
  const r = clampNum(annualRatePct, 0) / 100 / 12;
  if (pmt <= 0) return 0;
  if (r === 0) return pmt * n;
  const factor = Math.pow(1 + r, n);
  return (pmt * (factor - 1)) / (r * factor);
}

/**
 * Build full monthly amortization schedule for 4 repayment methods with optional grace period.
 * methods: 'equal_pi' | 'equal_principal' | 'graduated' | 'bullet'
 */
export function buildAmortizationSchedule({
  principal,
  annualRatePct,
  totalMonths,
  graceMonths = 0,
  method = 'equal_pi',
}) {
  const P = Math.round(clampNum(principal, 0));
  const nTotal = Math.max(1, Math.round(clampNum(totalMonths, 1)));
  const nGrace = Math.min(nTotal - 1, Math.max(0, Math.round(clampNum(graceMonths, 0))));
  const nRepay = Math.max(1, nTotal - nGrace);
  const r = clampNum(annualRatePct, 0) / 100 / 12;

  const rows = [];
  let balance = P;
  let totalInterest = 0;
  let totalPayment = 0;

  if (P <= 0) {
    return {
      method,
      principal: 0,
      annualRatePct: clampNum(annualRatePct, 0),
      totalMonths: nTotal,
      graceMonths: nGrace,
      rows: [],
      firstMonthPayment: 0,
      firstRepayPayment: 0,
      lastMonthPayment: 0,
      maxMonthPayment: 0,
      totalInterest: 0,
      totalPayment: 0,
    };
  }

  // Precompute parameters per method
  const fixedMonthlyPI = method === 'equal_pi' ? calcMonthlyEqualPI(P, annualRatePct, nRepay) : 0;
  const fixedPrincipal = method === 'equal_principal' ? P / nRepay : 0;
  // Graduated (체증식): principal increases linearly by step d: principal_k = k * d where sum(1..nRepay)*d = P
  const gradSum = (nRepay * (nRepay + 1)) / 2;
  const gradStep = method === 'graduated' ? P / gradSum : 0;

  for (let m = 1; m <= nTotal; m += 1) {
    const interest = Math.round(balance * r);
    let principalPay = 0;

    if (m <= nGrace) {
      principalPay = 0;
    } else if (method === 'bullet') {
      principalPay = m === nTotal ? balance : 0;
    } else if (method === 'equal_pi') {
      if (m === nTotal) {
        principalPay = balance;
      } else {
        principalPay = Math.max(0, Math.min(balance, Math.round(fixedMonthlyPI - interest)));
      }
    } else if (method === 'equal_principal') {
      if (m === nTotal) {
        principalPay = balance;
      } else {
        principalPay = Math.max(0, Math.min(balance, Math.round(fixedPrincipal)));
      }
    } else if (method === 'graduated') {
      const k = m - nGrace;
      if (m === nTotal) {
        principalPay = balance;
      } else {
        principalPay = Math.max(0, Math.min(balance, Math.round(k * gradStep)));
      }
    }

    const payment = principalPay + interest;
    balance = Math.max(0, balance - principalPay);
    totalInterest += interest;
    totalPayment += payment;

    rows.push({
      month: m,
      phase: m <= nGrace ? '거치' : '상환',
      payment,
      principal: principalPay,
      interest,
      balance,
      cumulativeInterest: totalInterest,
    });
  }

  const maxMonthPayment = rows.reduce((mx, row) => Math.max(mx, row.payment), 0);
  const firstMonthPayment = rows[0]?.payment ?? 0;
  const firstRepayPayment = rows[nGrace]?.payment ?? firstMonthPayment;
  const lastMonthPayment = rows[rows.length - 1]?.payment ?? 0;

  return {
    method,
    principal: P,
    annualRatePct: clampNum(annualRatePct, 0),
    totalMonths: nTotal,
    graceMonths: nGrace,
    rows,
    firstMonthPayment,
    firstRepayPayment,
    lastMonthPayment,
    maxMonthPayment,
    totalInterest,
    totalPayment,
  };
}

/**
 * Compare all 4 repayment methods side-by-side
 */
export function calcRepaymentComparison({
  principal,
  annualRatePct,
  totalMonths,
  graceMonths = 0,
}) {
  const methods = [
    { key: 'equal_pi', label: '원리금균등상환' },
    { key: 'equal_principal', label: '원금균등상환' },
    { key: 'graduated', label: '체증식상환' },
    { key: 'bullet', label: '만기일시상환' },
  ];

  const schedules = {};
  for (const m of methods) {
    schedules[m.key] = {
      ...buildAmortizationSchedule({
        principal,
        annualRatePct,
        totalMonths,
        graceMonths,
        method: m.key,
      }),
      label: m.label,
    };
  }

  const baseInterest = schedules.equal_pi.totalInterest;
  const summary = methods.map((m) => {
    const s = schedules[m.key];
    return {
      key: m.key,
      label: m.label,
      firstMonthPayment: s.firstMonthPayment,
      firstRepayPayment: s.firstRepayPayment,
      lastMonthPayment: s.lastMonthPayment,
      maxMonthPayment: s.maxMonthPayment,
      totalInterest: s.totalInterest,
      totalPayment: s.totalPayment,
      interestDiffVsEqualPI: s.totalInterest - baseInterest,
    };
  });

  return { summary, schedules };
}

/**
 * Export amortization schedule rows to Excel-friendly UTF-8 CSV (with BOM optional)
 */
export function scheduleToCsv(schedule, includeBom = true) {
  const header = ['회차(월)', '구분', '월납입액(원)', '납입원금(원)', '납입이자(원)', '누적이자(원)', '잔여원금(원)'];
  const lines = [header.join(',')];
  for (const r of schedule.rows) {
    lines.push([r.month, r.phase, r.payment, r.principal, r.interest, r.cumulativeInterest, r.balance].join(','));
  }
  const csv = lines.join('\r\n');
  return includeBom ? `\uFEFF${csv}` : csv;
}

/**
 * 2026 Stress DSR Stage 3 & LTV combined limit calculator
 */
export function calcStressDsrLimit({
  annualIncome,
  baseRatePct,
  termYears = 30,
  rateType = 'mixed', // 'variable' | 'mixed' | 'periodic' | 'fixed'
  region = 'metro', // 'metro' (1.50%p) | 'non_metro' (0.75%p)
  customStressRatePct = null,
  lenderTier = 'tier1', // 'tier1' (40%) | 'tier2' (50%)
  existingAnnualDebtService = 0,
  propertyPrice = 0,
  ltvPct = 70,
}) {
  const income = clampNum(annualIncome, 0);
  const baseRate = clampNum(baseRatePct, 0);
  const years = Math.max(1, Math.min(50, Math.round(clampNum(termYears, 30))));
  const months = years * 12;

  const dsrCapPct = lenderTier === 'tier2' ? 50 : 40;
  const baseStressPct =
    customStressRatePct !== null && customStressRatePct !== '' && Number.isFinite(Number(customStressRatePct))
      ? clampNum(customStressRatePct, 0)
      : region === 'non_metro'
        ? 0.75
        : 1.5;

  const weightInfo = STRESS_RATE_WEIGHTS[rateType] || STRESS_RATE_WEIGHTS.mixed;
  const appliedStressAddPct = Number((baseStressPct * weightInfo.weight).toFixed(3));
  const stressedRatePct = Number((baseRate + appliedStressAddPct).toFixed(3));

  const maxAnnualDebtService = Math.round(income * (dsrCapPct / 100));
  const existingDS = Math.round(clampNum(existingAnnualDebtService, 0));
  const availableAnnualDS = Math.max(0, maxAnnualDebtService - existingDS);
  const availableMonthlyDS = availableAnnualDS / 12;

  const limitWithoutStress = Math.round(calcMaxPrincipalFromMonthly(availableMonthlyDS, baseRate, months));
  const limitWithStress = Math.round(calcMaxPrincipalFromMonthly(availableMonthlyDS, stressedRatePct, months));
  const limitReduction = Math.max(0, limitWithoutStress - limitWithStress);
  const limitReductionPct = limitWithoutStress > 0 ? Number(((limitReduction / limitWithoutStress) * 100).toFixed(2)) : 0;

  const propPrice = clampNum(propertyPrice, 0);
  const ltvCap = propPrice > 0 ? Math.round(propPrice * (clampNum(ltvPct, 0) / 100)) : null;
  const finalMaxLoan = ltvCap !== null ? Math.min(limitWithStress, ltvCap) : limitWithStress;

  let bottleneck = 'DSR';
  if (availableAnnualDS <= 0) {
    bottleneck = 'EXISTING_DEBT_EXCEEDS_DSR';
  } else if (ltvCap !== null && ltvCap < limitWithStress) {
    bottleneck = 'LTV';
  }

  const currentDsrPct = income > 0 ? Number(((existingDS / income) * 100).toFixed(2)) : 0;
  const estimatedMonthlyPaymentAtMax = Math.round(calcMonthlyEqualPI(finalMaxLoan, baseRate, months));

  return {
    annualIncome: income,
    dsrCapPct,
    baseRatePct: baseRate,
    baseStressPct,
    rateType,
    rateTypeLabel: weightInfo.label,
    stressWeight: weightInfo.weight,
    appliedStressAddPct,
    stressedRatePct,
    termYears: years,
    maxAnnualDebtService,
    existingAnnualDebtService: existingDS,
    availableAnnualDS,
    currentDsrPct,
    limitWithoutStress,
    limitWithStress,
    limitReduction,
    limitReductionPct,
    ltvCap,
    finalMaxLoan,
    bottleneck,
    estimatedMonthlyPaymentAtMax,
  };
}

/**
 * Korean Loan Stamp Duty (인지세) — split 50/50 between bank and borrower
 */
export function calcStampDuty(loanAmount) {
  const amt = clampNum(loanAmount, 0);
  const bracket = STAMP_DUTY_BRACKETS.find((b) => amt <= b.max) || STAMP_DUTY_BRACKETS[STAMP_DUTY_BRACKETS.length - 1];
  return {
    total: bracket.total,
    borrowerShare: Math.round(bracket.total / 2),
    bankShare: Math.round(bracket.total / 2),
    label: bracket.label,
  };
}

/**
 * Refinance (대환대출·갈아타기) Break-Even & Net Savings Simulator
 */
export function calcRefinanceBreakEven({
  remainingPrincipal,
  remainingMonths,
  oldRatePct,
  newRatePct,
  method = 'equal_pi',
  prepaymentFeeRatePct = 0.65,
  elapsedMonths = 12,
  feeFreeAfterMonths = 36,
  extraClosingCost = 0,
}) {
  const P = Math.round(clampNum(remainingPrincipal, 0));
  const n = Math.max(1, Math.round(clampNum(remainingMonths, 1)));
  const oldRate = clampNum(oldRatePct, 0);
  const newRate = clampNum(newRatePct, 0);

  const oldSched = buildAmortizationSchedule({
    principal: P,
    annualRatePct: oldRate,
    totalMonths: n,
    method,
  });
  const newSched = buildAmortizationSchedule({
    principal: P,
    annualRatePct: newRate,
    totalMonths: n,
    method,
  });

  // Pro-rated prepayment fee (잔여기간 일할 감면, 3년 경과 시 면제)
  const feeFreeM = Math.max(1, Math.round(clampNum(feeFreeAfterMonths, 36)));
  const elapsedM = Math.max(0, clampNum(elapsedMonths, 0));
  const remainingFeeRatio = elapsedM >= feeFreeM ? 0 : (feeFreeM - elapsedM) / feeFreeM;
  const prepaymentFee = Math.round(P * (clampNum(prepaymentFeeRatePct, 0) / 100) * remainingFeeRatio);

  const stampDuty = calcStampDuty(P);
  const extraCost = Math.round(clampNum(extraClosingCost, 0));
  const totalSwitchingCost = prepaymentFee + stampDuty.borrowerShare + extraCost;

  const grossInterestSavings = oldSched.totalInterest - newSched.totalInterest;
  const netSavings = grossInterestSavings - totalSwitchingCost;
  const firstMonthSavings = oldSched.firstMonthPayment - newSched.firstMonthPayment;

  // Exact break-even month where cumulative interest savings >= totalSwitchingCost
  let breakEvenMonth = null;
  if (totalSwitchingCost === 0 && grossInterestSavings > 0) {
    breakEvenMonth = 1;
  } else if (grossInterestSavings > 0) {
    for (let i = 0; i < n; i += 1) {
      const cumOld = oldSched.rows[i].cumulativeInterest;
      const cumNew = newSched.rows[i].cumulativeInterest;
      if (cumOld - cumNew >= totalSwitchingCost) {
        breakEvenMonth = i + 1;
        break;
      }
    }
  }

  let verdict = 'KEEP_CURRENT';
  let verdictLabel = '현행 유지 권장 (부대비용이 이자 절감액 초과)';
  if (netSavings > 0 && breakEvenMonth !== null) {
    if (breakEvenMonth <= 12) {
      verdict = 'STRONG_REFINANCE';
      verdictLabel = `즉시 갈아타기 강력 추천 (${breakEvenMonth}개월 만에 본전 회수)`;
    } else if (breakEvenMonth <= Math.min(36, Math.floor(n * 0.5))) {
      verdict = 'CONDITIONAL_REFINANCE';
      verdictLabel = `${breakEvenMonth}개월 이상 보유 예정이라면 갈아타기 유리`;
    } else {
      verdict = 'LONG_HORIZON_ONLY';
      verdictLabel = `본전 회수까지 ${breakEvenMonth}개월 소요 (장기 보유 시에만 유리)`;
    }
  }

  return {
    remainingPrincipal: P,
    remainingMonths: n,
    oldRatePct: oldRate,
    newRatePct: newRate,
    rateSpreadPct: Number((oldRate - newRate).toFixed(3)),
    oldFirstMonthPayment: oldSched.firstMonthPayment,
    newFirstMonthPayment: newSched.firstMonthPayment,
    firstMonthSavings,
    oldTotalInterest: oldSched.totalInterest,
    newTotalInterest: newSched.totalInterest,
    grossInterestSavings,
    prepaymentFee,
    remainingFeeRatio: Number((remainingFeeRatio * 100).toFixed(1)),
    stampDutyBorrower: stampDuty.borrowerShare,
    extraClosingCost: extraCost,
    totalSwitchingCost,
    netSavings,
    breakEvenMonth,
    verdict,
    verdictLabel,
  };
}

/**
 * Partial Prepayment (중도상환) Impact: Compare Keep-Term vs Shorten-Term
 */
export function calcPrepaymentImpact({
  remainingPrincipal,
  remainingMonths,
  annualRatePct,
  prepayAmount,
  prepaymentFeeRatePct = 0.65,
  elapsedMonths = 12,
  feeFreeAfterMonths = 36,
}) {
  const P = Math.round(clampNum(remainingPrincipal, 0));
  const n = Math.max(1, Math.round(clampNum(remainingMonths, 1)));
  const rate = clampNum(annualRatePct, 0);
  const prepay = Math.min(P, Math.round(clampNum(prepayAmount, 0)));
  const newPrincipal = Math.max(0, P - prepay);

  const baseline = buildAmortizationSchedule({
    principal: P,
    annualRatePct: rate,
    totalMonths: n,
    method: 'equal_pi',
  });

  const feeFreeM = Math.max(1, Math.round(clampNum(feeFreeAfterMonths, 36)));
  const elapsedM = Math.max(0, clampNum(elapsedMonths, 0));
  const remainingFeeRatio = elapsedM >= feeFreeM ? 0 : (feeFreeM - elapsedM) / feeFreeM;
  const prepaymentFee = Math.round(prepay * (clampNum(prepaymentFeeRatePct, 0) / 100) * remainingFeeRatio);

  // Strategy A: Keep remaining term, reduce monthly payment
  const keepTerm = buildAmortizationSchedule({
    principal: newPrincipal,
    annualRatePct: rate,
    totalMonths: n,
    method: 'equal_pi',
  });
  const keepTermGrossSavings = baseline.totalInterest - keepTerm.totalInterest;
  const keepTermNetSavings = keepTermGrossSavings - prepaymentFee;
  const monthlyReduction = baseline.firstMonthPayment - keepTerm.firstMonthPayment;

  // Strategy B: Keep same monthly payment, shorten loan term
  let shortenMonths = 0;
  let shortenInterest = 0;
  if (newPrincipal > 0) {
    const r = rate / 100 / 12;
    const targetPmt = baseline.firstMonthPayment;
    let bal = newPrincipal;
    let m = 0;
    while (bal > 0 && m < n) {
      m += 1;
      const interest = Math.round(bal * r);
      const prin = m === n ? bal : Math.min(bal, Math.max(1, targetPmt - interest));
      bal = Math.max(0, bal - prin);
      shortenInterest += interest;
    }
    shortenMonths = m;
  }

  const monthsSaved = Math.max(0, n - shortenMonths);
  const shortenGrossSavings = baseline.totalInterest - shortenInterest;
  const shortenNetSavings = shortenGrossSavings - prepaymentFee;

  return {
    remainingPrincipal: P,
    prepayAmount: prepay,
    newPrincipal,
    prepaymentFee,
    remainingFeeRatio: Number((remainingFeeRatio * 100).toFixed(1)),
    baselineMonthlyPayment: baseline.firstMonthPayment,
    baselineTotalInterest: baseline.totalInterest,
    keepTerm: {
      newMonthlyPayment: keepTerm.firstMonthPayment,
      monthlyReduction,
      newTotalInterest: keepTerm.totalInterest,
      grossInterestSavings: keepTermGrossSavings,
      netSavings: keepTermNetSavings,
    },
    shortenTerm: {
      newMonths: shortenMonths,
      monthsSaved,
      newTotalInterest: shortenInterest,
      grossInterestSavings: shortenGrossSavings,
      netSavings: shortenNetSavings,
    },
    extraSavingsByShortening: shortenNetSavings - keepTermNetSavings,
  };
}

/**
 * Multi-loan Portfolio DSR & Payoff Priority Diagnostics
 */
export function analyzeMultiLoanPortfolio({ annualIncome, loans = [] }) {
  const income = clampNum(annualIncome, 0);
  const normalized = loans
    .filter((l) => clampNum(l.balance, 0) > 0)
    .map((l, idx) => {
      const balance = Math.round(clampNum(l.balance, 0));
      const ratePct = clampNum(l.ratePct, 0);
      const remainingMonths = Math.max(1, Math.round(clampNum(l.remainingMonths, 12)));
      const method = l.method || 'equal_pi';
      const sched = buildAmortizationSchedule({
        principal: balance,
        annualRatePct: ratePct,
        totalMonths: remainingMonths,
        method,
      });
      const monthlyPayment = sched.firstMonthPayment;
      const annualDebtService = Math.round(monthlyPayment * 12);
      return {
        id: l.id || `loan-${idx + 1}`,
        name: String(l.name || `대출 ${idx + 1}`),
        category: String(l.category || '기타'),
        balance,
        ratePct,
        remainingMonths,
        method,
        monthlyPayment,
        annualDebtService,
        remainingInterest: sched.totalInterest,
      };
    });

  const totalBalance = normalized.reduce((s, l) => s + l.balance, 0);
  const totalMonthlyPayment = normalized.reduce((s, l) => s + l.monthlyPayment, 0);
  const totalAnnualDebtService = normalized.reduce((s, l) => s + l.annualDebtService, 0);
  const totalRemainingInterest = normalized.reduce((s, l) => s + l.remainingInterest, 0);
  const weightedAvgRatePct =
    totalBalance > 0
      ? Number((normalized.reduce((s, l) => s + l.balance * l.ratePct, 0) / totalBalance).toFixed(2))
      : 0;

  const dsrPct = income > 0 ? Number(((totalAnnualDebtService / income) * 100).toFixed(2)) : 0;
  const tier1HeadroomAnnual = Math.max(0, Math.round(income * 0.4) - totalAnnualDebtService);
  const tier2HeadroomAnnual = Math.max(0, Math.round(income * 0.5) - totalAnnualDebtService);

  let riskLevel = 'SAFE';
  let riskLabel = '안정 구간 (1금융권 DSR 40% 이내)';
  if (dsrPct > 50) {
    riskLevel = 'CRITICAL';
    riskLabel = '위험 구간 (DSR 50% 초과 — 신규 가계대출 제한 가능)';
  } else if (dsrPct > 40) {
    riskLevel = 'WARN';
    riskLabel = '주의 구간 (1금융권 DSR 40% 초과, 2금융권 50% 이내)';
  }

  // Avalanche priority: highest interest rate first
  const avalancheOrder = [...normalized].sort((a, b) => b.ratePct - a.ratePct || b.balance - a.balance);
  // Snowball priority: smallest balance first
  const snowballOrder = [...normalized].sort((a, b) => a.balance - b.balance || b.ratePct - a.ratePct);

  return {
    annualIncome: income,
    loanCount: normalized.length,
    loans: normalized,
    totalBalance,
    totalMonthlyPayment,
    totalAnnualDebtService,
    totalRemainingInterest,
    weightedAvgRatePct,
    dsrPct,
    tier1HeadroomAnnual,
    tier2HeadroomAnnual,
    riskLevel,
    riskLabel,
    avalancheTop: avalancheOrder[0] || null,
    snowballTop: snowballOrder[0] || null,
    avalancheOrder,
    snowballOrder,
  };
}

/**
 * Format KRW cleanly for printable reports
 */
export function fmtKrw(n) {
  return `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`;
}

/**
 * Build printable A4 text report summarizing user's loan & DSR simulation
 */
export function buildLoanReportText({ dsrResult, refinanceResult, portfolioResult, generatedAt }) {
  const dateStr = generatedAt || new Date().toISOString().slice(0, 10);
  const lines = [
    '====================================================================',
    '  대출 · 2026 스트레스 DSR 3단계 · 대환 갈아타기 종합 진단 리포트',
    `  작성일: ${dateStr} | 생성도구: K-Loan & Stress DSR Pro (100% 로컬 계산)`,
    '====================================================================',
    '',
  ];

  if (dsrResult) {
    lines.push(
      '[1. 2026 스트레스 DSR 3단계 대출 한도 시뮬레이션]',
      `- 연소득: ${fmtKrw(dsrResult.annualIncome)} | 적용 DSR 상한: ${dsrResult.dsrCapPct}%`,
      `- 기본금리: ${dsrResult.baseRatePct}% | 스트레스 가산금리: +${dsrResult.appliedStressAddPct}%p (${dsrResult.rateTypeLabel})`,
      `- 심사 적용금리: ${dsrResult.stressedRatePct}% | 만기: ${dsrResult.termYears}년`,
      `- 기존 대출 연 원리금: ${fmtKrw(dsrResult.existingAnnualDebtService)} (기존 DSR ${dsrResult.currentDsrPct}%)`,
      `- 스트레스 미적용 한도: ${fmtKrw(dsrResult.limitWithoutStress)}`,
      `- 스트레스 DSR 3단계 한도: ${fmtKrw(dsrResult.limitWithStress)} (감소액: -${fmtKrw(dsrResult.limitReduction)}, -${dsrResult.limitReductionPct}%)`,
      dsrResult.ltvCap !== null
        ? `- LTV 적용 한도: ${fmtKrw(dsrResult.ltvCap)} -> 최종 가능 한도: ${fmtKrw(dsrResult.finalMaxLoan)} (병목: ${dsrResult.bottleneck})`
        : `- 최종 가능 한도: ${fmtKrw(dsrResult.finalMaxLoan)}`,
      `- 최종 한도 실행 시 예상 월 납입액(기본금리 기준): ${fmtKrw(dsrResult.estimatedMonthlyPaymentAtMax)}`,
      '',
    );
  }

  if (refinanceResult) {
    lines.push(
      '[2. 대환대출(갈아타기) 손익분기점 진단]',
      `- 잔여원금: ${fmtKrw(refinanceResult.remainingPrincipal)} | 잔여기간: ${refinanceResult.remainingMonths}개월`,
      `- 금리 변화: ${refinanceResult.oldRatePct}% -> ${refinanceResult.newRatePct}% (${refinanceResult.rateSpreadPct > 0 ? '-' : '+'}${Math.abs(refinanceResult.rateSpreadPct)}%p)`,
      `- 총 부대비용: ${fmtKrw(refinanceResult.totalSwitchingCost)} (중도상환수수료 ${fmtKrw(refinanceResult.prepaymentFee)} + 인지세 고객부담 ${fmtKrw(refinanceResult.stampDutyBorrower)} + 기타 ${fmtKrw(refinanceResult.extraClosingCost)})`,
      `- 총 이자 절감액(세전): ${fmtKrw(refinanceResult.grossInterestSavings)} | 부대비용 차감 순이익: ${fmtKrw(refinanceResult.netSavings)}`,
      `- 손익분기점: ${refinanceResult.breakEvenMonth ? `${refinanceResult.breakEvenMonth}개월` : '회수 불가'} | 판정: ${refinanceResult.verdictLabel}`,
      '',
    );
  }

  if (portfolioResult && portfolioResult.loanCount > 0) {
    lines.push(
      '[3. 보유 다중채무 DSR 및 상환 우선순위 진단]',
      `- 보유 대출 건수: ${portfolioResult.loanCount}건 | 총 잔액: ${fmtKrw(portfolioResult.totalBalance)}`,
      `- 가중평균 금리: 연 ${portfolioResult.weightedAvgRatePct}% | 월 총 상환액: ${fmtKrw(portfolioResult.totalMonthlyPayment)}`,
      `- 연 총 원리금: ${fmtKrw(portfolioResult.totalAnnualDebtService)} | 현재 DSR: ${portfolioResult.dsrPct}% (${portfolioResult.riskLabel})`,
      `- 1금융권(40%) 잔여 연간 DSR 여유분: ${fmtKrw(portfolioResult.tier1HeadroomAnnual)}`,
      portfolioResult.avalancheTop
        ? `- 이자 절감 최우선 상환 대상(고금리 우선): ${portfolioResult.avalancheTop.name} (연 ${portfolioResult.avalancheTop.ratePct}%, 잔액 ${fmtKrw(portfolioResult.avalancheTop.balance)})`
        : '',
      '',
      '  [보유 대출 상세 내역]',
      ...portfolioResult.loans.map(
        (l, i) => `  ${i + 1}. ${l.name} (${l.category}) | 잔액 ${fmtKrw(l.balance)} | 연 ${l.ratePct}% | 잔여 ${l.remainingMonths}개월 | 월 ${fmtKrw(l.monthlyPayment)}`,
      ),
      '',
    );
  }

  lines.push(
    '--------------------------------------------------------------------',
    '※ 본 리포트는 입력값 기준의 시뮬레이션 참고자료이며, 실제 대출 한도 및',
    '  금리는 금융기관별 내부 심사·신용점수·정책상품 요건에 따라 달라질 수 있습니다.',
    '====================================================================',
  );

  return lines.filter((line) => line !== undefined).join('\n');
}
