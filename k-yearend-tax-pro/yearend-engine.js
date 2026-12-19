// K-YearEnd Tax Refund Pro 2026-2027 (연말정산 뚝딱 2026·2027)
// Pure client-side Korean 2026 Income Tax Year-End Settlement Engine (2027.01 Filing)
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KYearEndEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function num(v) {
    var n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // 1. 근로소득공제 (최대 2,000만 원)
  function calcEarnedIncomeDeduction(gross) {
    var g = num(gross);
    if (g <= 5000000) return Math.floor(g * 0.7);
    if (g <= 15000000) return Math.floor(3500000 + (g - 5000000) * 0.4);
    if (g <= 45000000) return Math.floor(7500000 + (g - 15000000) * 0.15);
    if (g <= 100000000) return Math.floor(12000000 + (g - 45000000) * 0.05);
    return Math.min(20000000, Math.floor(14750000 + (g - 100000000) * 0.02));
  }

  // 2. 2026년 4대보험 근로자 연간 부담액 자동 추정 (건강3.595% + 장교0.4724% + 국민4.75% + 고용0.9%)
  function estimateAnnualFourInsurance(gross) {
    var g = num(gross);
    var monthly = g / 12;
    var pensionBase = clamp(monthly, 400000, 6370000);
    var pension = Math.floor(pensionBase * 0.0475) * 12;
    var health = Math.floor(monthly * 0.03595) * 12;
    var ltc = Math.floor(health * 0.1314);
    var ei = Math.floor(monthly * 0.009) * 12;
    return {
      pension: pension,
      health: health,
      ltc: ltc,
      ei: ei,
      total: pension + health + ltc + ei
    };
  }

  // 3. 2026년 개정 신용카드 등 소득공제 (자녀 수별 기본한도 확대 반영)
  // 총급여 7,000만 이하: 자녀0=300만, 1=350만, 2+=400만 / 초과: 자녀0=250만, 1=275만, 2+=300만
  function calcCardDeduction(opts) {
    var gross = num(opts.gross);
    var children = clamp(num(opts.childrenCount), 0, 10);
    var credit = num(opts.creditCard);
    var debit = num(opts.debitCard);
    var market = num(opts.traditionalMarket);
    var transit = num(opts.publicTransit);

    var threshold = Math.floor(gross * 0.25);
    var totalSpend = credit + debit + market + transit;
    var isUnder70M = gross <= 70000000;
    var baseCap = isUnder70M
      ? 3000000 + Math.min(children, 2) * 500000
      : 2500000 + Math.min(children, 2) * 250000;
    var extraCap = isUnder70M ? 3000000 : 2000000;

    if (totalSpend <= threshold) {
      return {
        threshold: threshold,
        totalSpend: totalSpend,
        excessSpend: 0,
        baseCap: baseCap,
        extraCap: extraCap,
        baseDeduction: 0,
        extraDeduction: 0,
        totalDeduction: 0,
        remainingToThreshold: threshold - totalSpend,
        remainingBaseCap: baseCap
      };
    }

    // 최저사용액(25%)은 공제율이 낮은 항목부터 차감 (신용카드 -> 체크/현금 -> 전통시장/대중교통)
    var rem = threshold;
    var cNet = Math.max(0, credit - rem);
    rem = Math.max(0, rem - credit);
    var dNet = Math.max(0, debit - rem);
    rem = Math.max(0, rem - debit);
    var mtTotal = market + transit;
    var mtNet = Math.max(0, mtTotal - rem);

    var rawBase = Math.floor(cNet * 0.15 + dNet * 0.30);
    var baseDeduction = Math.min(baseCap, rawBase);
    var overflowBase = Math.max(0, rawBase - baseCap);
    var rawExtra = Math.floor(mtNet * 0.40);
    // 추가한도(전통시장·대중교통) 적용
    var extraDeduction = Math.min(extraCap, rawExtra);
    // 기본한도 미달 시 추가항목 일부가 기본한도로 흡수되는 경우까지 반영
    var totalDeduction = Math.min(baseCap + extraCap, baseDeduction + extraDeduction);

    return {
      threshold: threshold,
      totalSpend: totalSpend,
      excessSpend: totalSpend - threshold,
      baseCap: baseCap,
      extraCap: extraCap,
      baseDeduction: baseDeduction,
      extraDeduction: extraDeduction,
      totalDeduction: totalDeduction,
      overflowBase: overflowBase,
      remainingToThreshold: 0,
      remainingBaseCap: Math.max(0, baseCap - baseDeduction)
    };
  }

  // 4. 종합소득세 8단계 누진세율표 (지방소득세 10% 별도)
  var TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, progressive: 0, label: '1,400만 원 이하 (6%)' },
    { limit: 50000000, rate: 0.15, progressive: 1260000, label: '1,400만~5,000만 원 (15%)' },
    { limit: 88000000, rate: 0.24, progressive: 5760000, label: '5,000만~8,800만 원 (24%)' },
    { limit: 150000000, rate: 0.35, progressive: 15440000, label: '8,800만~1.5억 원 (35%)' },
    { limit: 300000000, rate: 0.38, progressive: 19940000, label: '1.5억~3억 원 (38%)' },
    { limit: 500000000, rate: 0.40, progressive: 25940000, label: '3억~5억 원 (40%)' },
    { limit: 1000000000, rate: 0.42, progressive: 35940000, label: '5억~10억 원 (42%)' },
    { limit: Infinity, rate: 0.45, progressive: 65940000, label: '10억 원 초과 (45%)' }
  ];

  function calcIncomeTaxBracket(taxBase) {
    var base = num(taxBase);
    if (base <= 0) {
      return { tax: 0, rate: 0.06, label: TAX_BRACKETS[0].label };
    }
    for (var i = 0; i < TAX_BRACKETS.length; i++) {
      var b = TAX_BRACKETS[i];
      if (base <= b.limit) {
        var tax = Math.max(0, Math.floor(base * b.rate - b.progressive));
        return { tax: tax, rate: b.rate, label: b.label };
      }
    }
    return { tax: 0, rate: 0.06, label: TAX_BRACKETS[0].label };
  }

  // 5. 근로소득세액공제 및 한도
  function calcEarnedIncomeTaxCredit(gross, calculatedTax) {
    var g = num(gross);
    var t = num(calculatedTax);
    var raw = t <= 1300000
      ? Math.floor(t * 0.55)
      : Math.floor(715000 + (t - 1300000) * 0.30);

    var cap;
    if (g <= 33000000) {
      cap = 740000;
    } else if (g <= 70000000) {
      cap = Math.max(660000, Math.floor(740000 - (g - 33000000) * 0.008));
    } else if (g <= 120000000) {
      cap = Math.max(500000, Math.floor(660000 - (g - 70000000) * 0.5));
    } else {
      cap = Math.max(200000, Math.floor(500000 - (g - 120000000) * 0.5));
    }
    return Math.min(raw, cap);
  }

  // 6. 자녀세액공제 (2025~2026 확대: 첫째 25만, 둘째 30만, 셋째 이상 1인당 40만)
  function calcChildTaxCredit(childrenCount) {
    var n = num(childrenCount);
    if (n === 0) return 0;
    if (n === 1) return 250000;
    if (n === 2) return 550000;
    return 550000 + (n - 2) * 400000;
  }

  // 7. 연금계좌 세액공제 (연금저축 최대 600만 + IRP 합산 최대 900만)
  function calcPensionTaxCredit(gross, pensionSavings, irp) {
    var g = num(gross);
    var psEligible = Math.min(6000000, num(pensionSavings));
    var totalEligible = Math.min(9000000, psEligible + num(irp));
    var rate = g <= 55000000 ? 0.15 : 0.12; // 지방세 포함 시 16.5% / 13.2%
    return {
      eligibleAmount: totalEligible,
      remainingCap: Math.max(0, 9000000 - totalEligible),
      rate: rate,
      credit: Math.floor(totalEligible * rate)
    };
  }

  // 8. 월세 세액공제 (총급여 8,000만 이하, 한도 1,000만 원, 2026 주말부부 각각 허용/다자녀 100m2)
  function calcRentTaxCredit(gross, annualRent) {
    var g = num(gross);
    var r = Math.min(10000000, num(annualRent));
    if (g > 80000000 || r === 0) {
      return { eligible: false, rate: 0, credit: 0, eligibleRent: 0 };
    }
    var rate = g <= 55000000 ? 0.17 : 0.15;
    return {
      eligible: true,
      rate: rate,
      eligibleRent: r,
      credit: Math.floor(r * rate)
    };
  }

  // 9. 특별세액공제(보장성보험·의료비·교육비) + 표준세액공제(13만) + 고향사랑기부금 + 결혼세액공제
  function calcOtherTaxCredits(opts) {
    var gross = num(opts.gross);
    var insurance = Math.min(1000000, num(opts.insurance));
    var insuranceCredit = Math.floor(insurance * 0.12);

    var medical = num(opts.medical);
    var medicalExcess = Math.max(0, medical - Math.floor(gross * 0.03));
    var medicalCredit = Math.floor(Math.min(7000000, medicalExcess) * 0.15);

    var education = num(opts.education);
    var educationCredit = Math.floor(education * 0.15);

    var specialTotal = insuranceCredit + medicalCredit + educationCredit;
    var usedStandard = specialTotal < 130000;
    var appliedSpecialOrStandard = usedStandard ? 130000 : specialTotal;

    // 고향사랑기부금 (10만 이하 100/110 = 90,909원 국세 + 9,090원 지방세 = 10만 원 전액 환급)
    var hometown = num(opts.hometownDonation);
    var hometownCredit = 0;
    if (hometown > 0) {
      var upTo100k = Math.min(100000, hometown);
      var over100k = Math.max(0, hometown - 100000);
      hometownCredit = Math.floor(upTo100k * (100 / 110)) + Math.floor(over100k * 0.15);
    }

    // 결혼세액공제 (혼인신고 생애 1회 50만 원)
    var marriageCredit = opts.marriageCredit ? 500000 : 0;

    return {
      insuranceCredit: insuranceCredit,
      medicalCredit: medicalCredit,
      educationCredit: educationCredit,
      specialTotal: specialTotal,
      usedStandard: usedStandard,
      appliedSpecialOrStandard: appliedSpecialOrStandard,
      hometownCredit: hometownCredit,
      marriageCredit: marriageCredit,
      totalOtherCredits: appliedSpecialOrStandard + hometownCredit + marriageCredit
    };
  }

  // 10. 종합 2026년 귀속 연말정산 정밀 계산
  function calcYearEndSettlement(input) {
    var gross = num(input.grossSalary);
    var withheldNational = num(input.withheldNationalTax);
    var withheldLocal = input.withheldLocalTax !== undefined && input.withheldLocalTax !== ''
      ? num(input.withheldLocalTax)
      : Math.floor(withheldNational * 0.1);

    var earnedIncomeDeduction = calcEarnedIncomeDeduction(gross);
    var earnedIncome = Math.max(0, gross - earnedIncomeDeduction);

    // 인적공제 (본인 1 + 배우자 + 부양자녀 + 기타부양가족 각 150만, 경로우대 100만, 장애인 200만)
    var spouseCount = input.hasSpouse ? 1 : 0;
    var childrenCount = clamp(num(input.childrenCount), 0, 10);
    var otherDependents = clamp(num(input.otherDependents), 0, 10);
    var seniorCount = clamp(num(input.seniorCount), 0, 10);
    var disabledCount = clamp(num(input.disabledCount), 0, 10);
    var basicPeople = 1 + spouseCount + childrenCount + otherDependents;
    var personalDeduction = basicPeople * 1500000 + seniorCount * 1000000 + disabledCount * 2000000;

    // 4대보험 소득공제 (미입력 시 자동 추정)
    var insAuto = estimateAnnualFourInsurance(gross);
    var fourInsuranceDeduction = input.fourInsuranceDeduction !== undefined && input.fourInsuranceDeduction !== ''
      ? num(input.fourInsuranceDeduction)
      : insAuto.total;

    // 신용카드 등 소득공제 (2026 자녀 수별 확대 한도)
    var card = calcCardDeduction({
      gross: gross,
      childrenCount: childrenCount,
      creditCard: input.creditCard,
      debitCard: input.debitCard,
      traditionalMarket: input.traditionalMarket,
      publicTransit: input.publicTransit
    });

    var housingSavingsDeduction = Math.min(1200000, Math.floor(Math.min(3000000, num(input.housingSavings)) * 0.4));
    var totalIncomeDeductions = personalDeduction + fourInsuranceDeduction + card.totalDeduction + housingSavingsDeduction;
    var taxBase = Math.max(0, earnedIncome - totalIncomeDeductions);

    var bracket = calcIncomeTaxBracket(taxBase);
    var calculatedTax = bracket.tax;

    var earnedCredit = calcEarnedIncomeTaxCredit(gross, calculatedTax);
    var childCredit = calcChildTaxCredit(childrenCount);
    var pension = calcPensionTaxCredit(gross, input.pensionSavings, input.irp);
    var rent = calcRentTaxCredit(gross, input.annualRent);
    var others = calcOtherTaxCredits({
      gross: gross,
      insurance: input.insurance,
      medical: input.medical,
      education: input.education,
      hometownDonation: input.hometownDonation,
      marriageCredit: Boolean(input.marriageCredit)
    });

    var totalTaxCredits = earnedCredit + childCredit + pension.credit + rent.credit + others.totalOtherCredits;
    var determinedNationalTax = Math.max(0, calculatedTax - totalTaxCredits);
    var determinedLocalTax = Math.floor(determinedNationalTax * 0.1);
    var determinedTotalTax = determinedNationalTax + determinedLocalTax;

    var withheldTotalTax = withheldNational + withheldLocal;
    var refundOrPayable = withheldTotalTax - determinedTotalTax; // + 환급 / - 추가납부

    // 2026년 신규 개정 혜택 적용 여부
    var year2026Highlights = [];
    if (childrenCount >= 1) {
      var extraLimit = gross <= 70000000 ? Math.min(childrenCount, 2) * 500000 : Math.min(childrenCount, 2) * 250000;
      year2026Highlights.push('2026 자녀 수 신용카드 공제한도 +' + (extraLimit / 10000) + '만 원 확대 적용 (기본한도 ' + (card.baseCap / 10000) + '만 원)');
    }
    if (childrenCount >= 1) {
      year2026Highlights.push('자녀세액공제 확대 적용 (' + childrenCount + '명 -> ' + (childCredit / 10000) + '만 원)');
    }
    if (input.marriageCredit) {
      year2026Highlights.push('결혼세액공제 50만 원 적용 (지방세 포함 55만 원 절세)');
    }
    if (rent.eligible && rent.credit > 0) {
      year2026Highlights.push('월세 세액공제 연 1,000만 한도 적용 (주말부부 맞벌이 각각·다자녀 100㎡ 완화)');
    }
    if (num(input.education) > 0) {
      year2026Highlights.push('초등 저학년 예체능 학원비·대학생 소득요건 폐지 교육비 공제 반영 가능');
    }

    return {
      grossSalary: gross,
      earnedIncomeDeduction: earnedIncomeDeduction,
      earnedIncome: earnedIncome,
      personalDeduction: personalDeduction,
      fourInsuranceDeduction: fourInsuranceDeduction,
      housingSavingsDeduction: housingSavingsDeduction,
      card: card,
      totalIncomeDeductions: totalIncomeDeductions,
      taxBase: taxBase,
      bracket: bracket,
      calculatedTax: calculatedTax,
      credits: {
        earnedCredit: earnedCredit,
        childCredit: childCredit,
        pension: pension,
        rent: rent,
        others: others,
        totalTaxCredits: totalTaxCredits
      },
      determinedNationalTax: determinedNationalTax,
      determinedLocalTax: determinedLocalTax,
      determinedTotalTax: determinedTotalTax,
      withheldNationalTax: withheldNational,
      withheldLocalTax: withheldLocal,
      withheldTotalTax: withheldTotalTax,
      refundOrPayable: refundOrPayable,
      effectiveTaxRate: gross > 0 ? Number(((determinedTotalTax / gross) * 100).toFixed(2)) : 0,
      year2026Highlights: year2026Highlights
    };
  }

  // 11. 12월 31일 전 막판 절세 액션 플랜 (D-12 골든타임 최적화)
  function buildDec31ActionPlan(input) {
    var res = calcYearEndSettlement(input);
    var actions = [];
    var marginalWithLocal = res.bracket.rate * 1.1;
    var maxTaxRecoverable = res.determinedTotalTax;

    // Action 1: 연금저축·IRP 잔여 한도 추가 납입
    if (res.credits.pension.remainingCap > 0 && maxTaxRecoverable > 0) {
      var addNeeded = res.credits.pension.remainingCap;
      var rateWithLocal = res.credits.pension.rate * 1.1; // 16.5% or 13.2%
      var potentialSave = Math.min(maxTaxRecoverable, Math.floor(addNeeded * rateWithLocal));
      actions.push({
        id: 'pension-irp',
        priority: 'HIGH',
        title: '연금저축·IRP 900만 원 한도 잔여액 추가 납입',
        detail: '현재 ' + Math.floor(res.credits.pension.eligibleAmount / 10000) + '만 원 납입됨. 12월 31일 전 ' + Math.floor(addNeeded / 10000) + '만 원 추가 납입 시 ' + (rateWithLocal * 100).toFixed(1) + '% 세액공제.',
        additionalSavings: potentialSave
      });
    }

    // Action 2: 고향사랑기부금 10만 원
    var hometown = num(input.hometownDonation);
    if (hometown < 100000 && maxTaxRecoverable > 0) {
      var needDonate = 100000 - hometown;
      var saveHometown = Math.min(maxTaxRecoverable, needDonate);
      actions.push({
        id: 'hometown-100k',
        priority: 'HIGH',
        title: '고향사랑기부금 10만 원 채우기 (전액 환급 + 3만 원 답례품)',
        detail: '12월 31일 전 ' + needDonate.toLocaleString('ko-KR') + '원 기부 시 국세+지방세 100% 세액공제에 30% 지역 답례품까지 순이익 발생.',
        additionalSavings: saveHometown
      });
    }

    // Action 3: 신용카드 vs 체크카드 25% 문턱 & 잔여 한도
    if (res.card.remainingToThreshold > 0) {
      actions.push({
        id: 'card-threshold',
        priority: 'MEDIUM',
        title: '카드 사용액이 총급여 25%(' + Math.floor(res.card.threshold / 10000).toLocaleString('ko-KR') + '만 원) 미달',
        detail: '아직 ' + Math.floor(res.card.remainingToThreshold / 10000).toLocaleString('ko-KR') + '만 원 부족합니다. 25%까지는 혜택 좋은 신용카드를 쓰고, 초과분부터 체크카드(30%)·전통시장(40%)으로 결제하세요.',
        additionalSavings: 0
      });
    } else if (res.card.remainingBaseCap > 0 && maxTaxRecoverable > 0) {
      var debitSpendForMax = Math.ceil(res.card.remainingBaseCap / 0.30);
      var cardSave = Math.min(maxTaxRecoverable, Math.floor(res.card.remainingBaseCap * marginalWithLocal));
      actions.push({
        id: 'card-debit-switch',
        priority: 'MEDIUM',
        title: '남은 연말 결제는 체크카드·현금영수증(30%)으로 전환',
        detail: '2026 기본한도(' + (res.card.baseCap / 10000) + '만 원) 중 ' + Math.floor(res.card.remainingBaseCap / 10000).toLocaleString('ko-KR') + '만 원 여력 남음. 체크카드 ' + Math.floor(debitSpendForMax / 10000).toLocaleString('ko-KR') + '만 원 사용 시 한도 100% 달성.',
        additionalSavings: cardSave
      });
    }

    // Action 4: 월세 세액공제 누락 점검
    if (res.grossSalary <= 80000000 && num(input.annualRent) === 0 && maxTaxRecoverable > 0) {
      actions.push({
        id: 'rent-check',
        priority: 'LOW',
        title: '무주택 월세 거주자라면 임대차계약서·이체확인증 준비',
        detail: '총급여 8,000만 원 이하(주말부부 맞벌이 각각 허용, 다자녀 100㎡) 연 1,000만 원 한도 15~17% 세액공제 가능.',
        additionalSavings: 0
      });
    }

    var totalPotentialExtraSavings = actions.reduce(function (acc, a) {
      return acc + a.additionalSavings;
    }, 0);
    totalPotentialExtraSavings = Math.min(maxTaxRecoverable, totalPotentialExtraSavings);

    return {
      baseResult: res,
      actions: actions,
      totalPotentialExtraSavings: totalPotentialExtraSavings
    };
  }

  // 12. 맞벌이 부부 공제 몰아주기 시뮬레이터
  function optimizeDualIncome(spouseA, spouseB, shared) {
    function runPair(allocToA) {
      var aIn = Object.assign({}, spouseA, {
        childrenCount: allocToA.children ? num(shared.childrenCount) : 0,
        otherDependents: allocToA.dependents ? num(shared.otherDependents) : 0,
        medical: allocToA.medical ? num(shared.medical) : 0,
        education: allocToA.education ? num(shared.education) : 0
      });
      var bIn = Object.assign({}, spouseB, {
        childrenCount: allocToA.children ? 0 : num(shared.childrenCount),
        otherDependents: allocToA.dependents ? 0 : num(shared.otherDependents),
        medical: allocToA.medical ? 0 : num(shared.medical),
        education: allocToA.education ? 0 : num(shared.education)
      });
      var rA = calcYearEndSettlement(aIn);
      var rB = calcYearEndSettlement(bIn);
      return {
        spouseA: rA,
        spouseB: rB,
        combinedTax: rA.determinedTotalTax + rB.determinedTotalTax,
        combinedRefund: rA.refundOrPayable + rB.refundOrPayable
      };
    }

    var allToA = runPair({ children: true, dependents: true, medical: true, education: true });
    var allToB = runPair({ children: false, dependents: false, medical: false, education: false });

    // 16가지 조합(자녀/기타부양/의료비/교육비 각각 A 또는 B) 완전 탐색으로 진짜 최적 분산 도출
    var best = null;
    var bestAlloc = null;
    for (var mask = 0; mask < 16; mask++) {
      var alloc = {
        children: Boolean(mask & 1),
        dependents: Boolean(mask & 2),
        medical: Boolean(mask & 4),
        education: Boolean(mask & 8)
      };
      var res = runPair(alloc);
      if (!best || res.combinedTax < best.combinedTax) {
        best = res;
        bestAlloc = alloc;
      }
    }

    var worstTax = Math.max(allToA.combinedTax, allToB.combinedTax);
    return {
      allToA: allToA,
      allToB: allToB,
      optimal: best,
      optimalAllocation: bestAlloc,
      savingsVsWorst: Math.max(0, worstTax - best.combinedTax),
      savingsVsA: Math.max(0, allToA.combinedTax - best.combinedTax),
      savingsVsB: Math.max(0, allToB.combinedTax - best.combinedTax)
    };
  }

  // 13. 중소기업 HR 임직원 대량 CSV 일괄 시뮬레이터
  // 헤더: 이름,총급여,기납부소득세,배우자(0/1),자녀수,신용카드,체크카드,연금IRP,월세,기부금
  function parseBulkCsv(csvText) {
    var lines = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(function (l) {
      return l.trim().length > 0;
    });
    if (lines.length === 0) return { rows: [], summary: { count: 0, totalRefund: 0, totalPayable: 0, netCashflow: 0 } };

    var startIdx = /이름|name|총급여|gross/i.test(lines[0]) ? 1 : 0;
    var rows = [];
    var totalRefund = 0;
    var totalPayable = 0;

    for (var i = startIdx; i < lines.length; i++) {
      var cols = lines[i].split(',').map(function (c) { return c.trim(); });
      if (cols.length < 2) continue;
      var name = cols[0] || ('직원 ' + (rows.length + 1));
      var res = calcYearEndSettlement({
        grossSalary: num(cols[1]),
        withheldNationalTax: num(cols[2]),
        hasSpouse: cols[3] === '1' || cols[3] === 'Y' || cols[3] === 'true',
        childrenCount: num(cols[4]),
        creditCard: num(cols[5]),
        debitCard: num(cols[6]),
        irp: num(cols[7]),
        annualRent: num(cols[8]),
        hometownDonation: num(cols[9])
      });
      if (res.refundOrPayable >= 0) totalRefund += res.refundOrPayable;
      else totalPayable += Math.abs(res.refundOrPayable);

      rows.push({
        name: name,
        grossSalary: res.grossSalary,
        taxBase: res.taxBase,
        determinedTotalTax: res.determinedTotalTax,
        withheldTotalTax: res.withheldTotalTax,
        refundOrPayable: res.refundOrPayable,
        effectiveTaxRate: res.effectiveTaxRate
      });
    }

    return {
      rows: rows,
      summary: {
        count: rows.length,
        totalRefund: totalRefund,
        totalPayable: totalPayable,
        netCashflow: totalRefund - totalPayable
      }
    };
  }

  function exportBulkCsv(rows) {
    var header = ['이름', '총급여(원)', '과세표준(원)', '결정세액합계(원)', '기납부세액합계(원)', '예상환급/추가납부(원)', '실효세율(%)'];
    var lines = [header.join(',')];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      lines.push([
        '"' + String(r.name).replace(/"/g, '""') + '"',
        r.grossSalary,
        r.taxBase,
        r.determinedTotalTax,
        r.withheldTotalTax,
        r.refundOrPayable,
        r.effectiveTaxRate
      ].join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    calcEarnedIncomeDeduction: calcEarnedIncomeDeduction,
    estimateAnnualFourInsurance: estimateAnnualFourInsurance,
    calcCardDeduction: calcCardDeduction,
    calcIncomeTaxBracket: calcIncomeTaxBracket,
    calcEarnedIncomeTaxCredit: calcEarnedIncomeTaxCredit,
    calcChildTaxCredit: calcChildTaxCredit,
    calcPensionTaxCredit: calcPensionTaxCredit,
    calcRentTaxCredit: calcRentTaxCredit,
    calcOtherTaxCredits: calcOtherTaxCredits,
    calcYearEndSettlement: calcYearEndSettlement,
    buildDec31ActionPlan: buildDec31ActionPlan,
    optimizeDualIncome: optimizeDualIncome,
    parseBulkCsv: parseBulkCsv,
    exportBulkCsv: exportBulkCsv
  };
});
