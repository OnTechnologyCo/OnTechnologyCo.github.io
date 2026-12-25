/**
 * 2026 정책자금 · 정부지원사업 · 신보/기보 보증 · R&D 사업비 예산 프로
 * K-Gov Grant & Policy Loan Pro v1.0 — Pure Calculation Engine
 * 100% browser-local + Node.js testable (UMD export)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KGovGrantEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function roundWon(v) {
    return Math.round(Number(v) || 0);
  }

  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  /**
   * 1. Policy Loan & Interest Subsidy (이차보전) Amortization Engine
   */
  function calcPolicyLoan(input) {
    const principal = Math.max(0, Number(input.principal) || 0);
    const annualRatePct = clamp(input.annualRatePct, 0, 30);
    const subsidyRatePct = clamp(input.subsidyRatePct || 0, 0, annualRatePct);
    const graceMonths = Math.max(0, Math.floor(Number(input.graceMonths) || 0));
    const repayMonths = Math.max(1, Math.floor(Number(input.repayMonths) || 1));
    const totalMonths = graceMonths + repayMonths;
    const subsidyMonths = clamp(
      input.subsidyMonths !== undefined ? Math.floor(Number(input.subsidyMonths)) : totalMonths,
      0,
      totalMonths
    );
    const method = input.method || 'equal_principal'; // equal_principal | equal_installment | bullet
    const marketRatePct = clamp(input.marketRatePct !== undefined ? input.marketRatePct : 6.5, 0, 30);

    const monthlyNominalRate = annualRatePct / 100 / 12;
    const monthlySubsidyRate = subsidyRatePct / 100 / 12;
    const monthlyMarketRate = marketRatePct / 100 / 12;

    let balance = principal;
    let totalGrossInterest = 0;
    let totalSubsidy = 0;
    let totalNetInterest = 0;
    let totalPrincipalPaid = 0;
    const schedule = [];

    // Precompute annuity payment for equal_installment (using nominal rate during repay period)
    let fixedNominalAnnuity = 0;
    if (method === 'equal_installment' && repayMonths > 0) {
      if (monthlyNominalRate === 0) {
        fixedNominalAnnuity = principal / repayMonths;
      } else {
        const factor = Math.pow(1 + monthlyNominalRate, repayMonths);
        fixedNominalAnnuity = (principal * monthlyNominalRate * factor) / (factor - 1);
      }
    }

    for (let m = 1; m <= totalMonths; m++) {
      const isGrace = m <= graceMonths;
      const hasSubsidy = m <= subsidyMonths && subsidyRatePct > 0;
      const grossInterest = balance * monthlyNominalRate;
      const subsidyAmount = hasSubsidy ? balance * monthlySubsidyRate : 0;
      const netInterest = Math.max(0, grossInterest - subsidyAmount);

      let principalPay = 0;
      if (!isGrace) {
        if (method === 'equal_principal') {
          principalPay = m === totalMonths ? balance : principal / repayMonths;
        } else if (method === 'equal_installment') {
          if (m === totalMonths) {
            principalPay = balance;
          } else {
            principalPay = Math.max(0, Math.min(balance, fixedNominalAnnuity - grossInterest));
          }
        } else {
          // bullet
          principalPay = m === totalMonths ? balance : 0;
        }
      }

      const rPrincipal = roundWon(principalPay);
      const rGrossInt = roundWon(grossInterest);
      const rSubsidy = roundWon(subsidyAmount);
      const rNetInt = Math.max(0, rGrossInt - rSubsidy);
      const rNetPayment = rPrincipal + rNetInt;

      balance = Math.max(0, balance - principalPay);
      if (m === totalMonths) balance = 0;

      totalGrossInterest += rGrossInt;
      totalSubsidy += rSubsidy;
      totalNetInterest += rNetInt;
      totalPrincipalPaid += rPrincipal;

      schedule.push({
        month: m,
        phase: isGrace ? '거치' : '상환',
        appliedRatePct: Number((hasSubsidy ? annualRatePct - subsidyRatePct : annualRatePct).toFixed(2)),
        principalPay: rPrincipal,
        grossInterest: rGrossInt,
        subsidy: rSubsidy,
        netInterest: rNetInt,
        netPayment: rNetPayment,
        endingBalance: roundWon(balance)
      });
    }

    // Compare with market commercial loan (same schedule structure, no subsidy)
    let mBalance = principal;
    let marketTotalInterest = 0;
    let marketAnnuity = 0;
    if (method === 'equal_installment' && repayMonths > 0) {
      if (monthlyMarketRate === 0) {
        marketAnnuity = principal / repayMonths;
      } else {
        const f = Math.pow(1 + monthlyMarketRate, repayMonths);
        marketAnnuity = (principal * monthlyMarketRate * f) / (f - 1);
      }
    }
    for (let m = 1; m <= totalMonths; m++) {
      const isGrace = m <= graceMonths;
      const mInt = mBalance * monthlyMarketRate;
      let mPrin = 0;
      if (!isGrace) {
        if (method === 'equal_principal') {
          mPrin = m === totalMonths ? mBalance : principal / repayMonths;
        } else if (method === 'equal_installment') {
          mPrin = m === totalMonths ? mBalance : Math.max(0, Math.min(mBalance, marketAnnuity - mInt));
        } else {
          mPrin = m === totalMonths ? mBalance : 0;
        }
      }
      marketTotalInterest += roundWon(mInt);
      mBalance = Math.max(0, mBalance - mPrin);
    }

    // Weighted average effective annual rate based on average balance
    const avgBalance =
      schedule.length > 0
        ? schedule.reduce((acc, row, idx) => {
            const startBal = idx === 0 ? principal : schedule[idx - 1].endingBalance;
            return acc + startBal;
          }, 0) / schedule.length
        : 0;
    const years = totalMonths / 12;
    const effectiveAnnualRatePct =
      avgBalance > 0 && years > 0 ? Number(((totalNetInterest / (avgBalance * years)) * 100).toFixed(2)) : 0;

    const firstGracePayment = graceMonths > 0 ? schedule[0].netPayment : 0;
    const firstRepayRow = schedule[graceMonths] || schedule[0] || { netPayment: 0 };
    const lastRepayRow = schedule[schedule.length - 1] || { netPayment: 0 };

    return {
      principal: roundWon(principal),
      annualRatePct,
      subsidyRatePct,
      effectiveAnnualRatePct,
      totalMonths,
      graceMonths,
      repayMonths,
      method,
      firstGracePayment,
      firstRepayPayment: firstRepayRow.netPayment,
      lastRepayPayment: lastRepayRow.netPayment,
      totalGrossInterest,
      totalSubsidy,
      totalNetInterest,
      totalRepayment: roundWon(principal) + totalNetInterest,
      marketRatePct,
      marketTotalInterest,
      savingsVsMarket: Math.max(0, marketTotalInterest - totalNetInterest),
      schedule
    };
  }

  /**
   * 2. KODIT / KIBO / Regional Credit Guarantee Fee & All-in APR Calculator
   */
  function calcGuaranteeCost(input) {
    const loanAmount = Math.max(0, Number(input.loanAmount) || 0);
    const guaranteeRatioPct = clamp(input.guaranteeRatioPct || 85, 50, 100);
    const baseFeeRatePct = clamp(input.baseFeeRatePct || 1.0, 0.1, 3.0);
    const bankRatePct = clamp(input.bankRatePct || 4.2, 0, 20);
    const years = clamp(input.years || 5, 1, 15);
    const lumpSum = Boolean(input.lumpSum);
    const marketUnsecuredRatePct = clamp(
      input.marketUnsecuredRatePct !== undefined ? input.marketUnsecuredRatePct : 7.5,
      0,
      25
    );

    const discounts = input.discounts || {};
    let discountPct = 0;
    if (discounts.startup7y) discountPct += 0.2;
    if (discounts.youthWomanDisabled) discountPct += 0.1;
    if (discounts.ventureInnobiz) discountPct += 0.1;
    if (discounts.jobExport) discountPct += 0.1;
    if (discounts.electronic) discountPct += 0.1;

    // Statutory floor typically 0.2% (except special 0.1% programs, we cap floor at 0.2%)
    const appliedFeeRatePct = Number(Math.max(0.2, baseFeeRatePct - discountPct).toFixed(2));
    const guaranteedAmount = roundWon(loanAmount * (guaranteeRatioPct / 100));
    const annualGuaranteeFee = roundWon(guaranteedAmount * (appliedFeeRatePct / 100));
    // Lump-sum upfront payment typically offers ~3% discount on multi-year fee
    const lumpSumDiscountRate = lumpSum && years > 1 ? 0.03 : 0;
    const totalGuaranteeFee = roundWon(annualGuaranteeFee * years * (1 - lumpSumDiscountRate));
    const effectiveAnnualFee = roundWon(totalGuaranteeFee / years);

    const firstYearBankInterest = roundWon(loanAmount * (bankRatePct / 100));
    const totalFirstYearCost = firstYearBankInterest + effectiveAnnualFee;

    // All-in APR = bank rate + (guarantee ratio * applied fee rate * (1 - lumpSumDiscountRate))
    const feeAprAddOn = (guaranteeRatioPct / 100) * appliedFeeRatePct * (1 - lumpSumDiscountRate);
    const allInAprPct = Number((bankRatePct + feeAprAddOn).toFixed(2));

    const annualUnsecuredInterest = roundWon(loanAmount * (marketUnsecuredRatePct / 100));
    const annualSavingsVsUnsecured = Math.max(0, annualUnsecuredInterest - totalFirstYearCost);
    const totalSavingsVsUnsecured = annualSavingsVsUnsecured * years;

    return {
      loanAmount: roundWon(loanAmount),
      guaranteeRatioPct,
      guaranteedAmount,
      baseFeeRatePct,
      discountPct: Number(discountPct.toFixed(2)),
      appliedFeeRatePct,
      bankRatePct,
      years,
      lumpSum,
      annualGuaranteeFee,
      totalGuaranteeFee,
      firstYearBankInterest,
      totalFirstYearCost,
      allInAprPct,
      marketUnsecuredRatePct,
      annualSavingsVsUnsecured,
      totalSavingsVsUnsecured
    };
  }

  /**
   * 3. Government Grant Matching Fund (자부담 현금/현물) & Budget BOM Validator
   */
  function calcGrantBudget(input) {
    const mode = input.mode || 'from_gov'; // from_gov | from_total
    const govPct = clamp(input.govPct !== undefined ? input.govPct : 70, 1, 100);
    const cashPct = clamp(input.cashPct !== undefined ? input.cashPct : 10, 0, 99);
    const inKindPct = clamp(input.inKindPct !== undefined ? input.inKindPct : 20, 0, 99);
    const ratioSum = Number((govPct + cashPct + inKindPct).toFixed(2));
    const isRatioValid = Math.abs(ratioSum - 100) < 0.01;

    const rawAmount = Math.max(0, Number(input.amount) || 0);
    let totalBudget = 0;
    let govGrant = 0;
    let privateCash = 0;
    let privateInKind = 0;

    if (mode === 'from_gov') {
      govGrant = roundWon(rawAmount);
      totalBudget = govPct > 0 ? roundWon((govGrant / govPct) * 100) : 0;
      privateCash = roundWon(totalBudget * (cashPct / 100));
      privateInKind = Math.max(0, totalBudget - govGrant - privateCash);
    } else {
      totalBudget = roundWon(rawAmount);
      govGrant = roundWon(totalBudget * (govPct / 100));
      privateCash = roundWon(totalBudget * (cashPct / 100));
      privateInKind = Math.max(0, totalBudget - govGrant - privateCash);
    }

    const availableCashPool = govGrant + privateCash;

    const items = Array.isArray(input.items) ? input.items : [];
    let plannedCash = 0;
    let plannedInKind = 0;
    let estimatedVatUpfront = 0;
    let outsourcingTotal = 0;
    const categoryTotals = {};

    const normalizedItems = items.map(function (it, idx) {
      const amount = Math.max(0, roundWon(it.amount));
      const fundingType = it.fundingType === 'inkind' ? 'inkind' : 'cash';
      const category = it.category || '기타';
      const vatTaxable = fundingType === 'cash' && it.vatTaxable !== false;
      const vatAmount = vatTaxable ? roundWon(amount * 0.1) : 0;

      if (fundingType === 'cash') {
        plannedCash += amount;
      } else {
        plannedInKind += amount;
      }
      estimatedVatUpfront += vatAmount;
      if (category === '외주용역비') outsourcingTotal += amount;
      categoryTotals[category] = (categoryTotals[category] || 0) + amount;

      return {
        id: it.id || idx + 1,
        name: String(it.name || '항목 ' + (idx + 1)),
        category: category,
        fundingType: fundingType,
        amount: amount,
        vatTaxable: vatTaxable,
        vatAmount: vatAmount
      };
    });

    const totalPlanned = plannedCash + plannedInKind;
    const cashBalance = availableCashPool - plannedCash;
    const inKindBalance = privateInKind - plannedInKind;
    const outsourcingRatioPct = totalBudget > 0 ? Number(((outsourcingTotal / totalBudget) * 100).toFixed(1)) : 0;
    const totalFounderCashNeeded = privateCash + estimatedVatUpfront;

    const warnings = [];
    if (!isRatioValid) {
      warnings.push('정부지원 + 민간현금 + 민간현물 비율 합계가 ' + ratioSum + '%입니다. 100%가 되도록 조정하세요.');
    }
    if (cashBalance < 0) {
      warnings.push('현금 집행 계획이 가용 현금(정부지원+민간현금)을 ' + Math.abs(cashBalance).toLocaleString('ko-KR') + '원 초과했습니다.');
    }
    if (inKindBalance < 0) {
      warnings.push('현물 계상액이 민간 현물 배정액을 ' + Math.abs(inKindBalance).toLocaleString('ko-KR') + '원 초과했습니다.');
    }
    if (outsourcingRatioPct > 50) {
      warnings.push('외주용역비 비중이 ' + outsourcingRatioPct + '%로 50%를 초과합니다. 심사 시 자체개발 역량 보완 설명이 필요합니다.');
    }
    if (estimatedVatUpfront > 0) {
      warnings.push('과세 비목 부가세(VAT 10%) 약 ' + estimatedVatUpfront.toLocaleString('ko-KR') + '원은 사업비에서 집행 불가하므로 기업 별도 자금으로 선납 후 환급받아야 합니다.');
    }

    return {
      mode,
      govPct,
      cashPct,
      inKindPct,
      ratioSum,
      isRatioValid,
      totalBudget,
      govGrant,
      privateCash,
      privateInKind,
      availableCashPool,
      plannedCash,
      plannedInKind,
      totalPlanned,
      cashBalance,
      inKindBalance,
      estimatedVatUpfront,
      totalFounderCashNeeded,
      outsourcingRatioPct,
      categoryTotals,
      items: normalizedItems,
      warnings
    };
  }

  /**
   * 4. Eligibility Matching & Bonus Point Diagnostic Engine
   */
  function diagnoseEligibility(profile) {
    const bizType = profile.bizType || 'sole'; // pre | sole | corp
    const yearsInBiz = Math.max(0, Number(profile.yearsInBiz) || 0);
    const annualRevenueEok = Math.max(0, Number(profile.annualRevenueEok) || 0); // 억원
    const employees = Math.max(0, Math.floor(Number(profile.employees) || 0));
    const industry = profile.industry || 'it_mfg'; // it_mfg | ecommerce | fnb_service | other
    const creditScore = clamp(profile.creditScore !== undefined ? profile.creditScore : 820, 300, 1000);
    const hasTaxArrears = Boolean(profile.hasTaxArrears);
    const hasDelinquency = Boolean(profile.hasDelinquency);

    const bonus = profile.bonus || {};
    let bonusPoints = 0;
    const bonusReasons = [];
    if (bonus.youth) { bonusPoints += 2; bonusReasons.push('청년 대표자 (만 39세 이하) +2점'); }
    if (bonus.woman) { bonusPoints += 2; bonusReasons.push('여성기업 확인서 보유 +2점'); }
    if (bonus.disabled) { bonusPoints += 2; bonusReasons.push('장애인기업 확인서 +2점'); }
    if (bonus.ventureInnobiz) { bonusPoints += 3; bonusReasons.push('벤처·이노비즈·메인비즈 인증 +3점'); }
    if (bonus.ipPatent) { bonusPoints += 2; bonusReasons.push('특허·실용신안·상표권 등록 +2점'); }
    if (bonus.exportTrack) { bonusPoints += 2; bonusReasons.push('수출실적 보유 +2점'); }
    if (bonus.newHire) { bonusPoints += 2; bonusReasons.push('최근 1년 신규 고용 창출 +2점'); }
    if (bonus.nonMetro) { bonusPoints += 1; bonusReasons.push('비수도권 소재 가점 +1점'); }

    const hardBlockers = [];
    if (hasTaxArrears) hardBlockers.push('국세·지방세 체납 시 대부분의 정책자금·지원사업 신청이 즉시 제한됩니다. 완납증명서 발급이 최우선입니다.');
    if (hasDelinquency) hardBlockers.push('금융기관 연체·신용관리대상 등록 시 보증서 및 정책융자 승인이 불가합니다.');

    const isSmallBiz =
      (industry === 'it_mfg' && employees < 10) ||
      (industry !== 'it_mfg' && employees < 5);

    const programs = [];

    // 1. 예비창업패키지
    if (bizType === 'pre') {
      programs.push({
        id: 'pre_startup_pkg',
        name: '예비창업패키지 (창업진흥원)',
        type: '정부지원금 (무상)',
        limit: '평균 5,000만원 (최대 1억원)',
        terms: '정부 100% 지원 · 자부담 0%',
        score: hardBlockers.length ? 30 : Math.min(98, 82 + bonusPoints * 2),
        fit: hardBlockers.length ? '조건 보완 필요' : '최적 추천',
        reason: '사업자등록 전 예비창업자 전용 핵심 무상지원사업 (시제품 제작·마케팅·지재권 활용)'
      });
    }

    // 2. 초기창업패키지
    if (bizType !== 'pre' && yearsInBiz <= 3) {
      programs.push({
        id: 'early_startup_pkg',
        name: '초기창업패키지 (창업진흥원)',
        type: '정부지원금 (무상)',
        limit: '평균 7,000만원 (최대 1억원)',
        terms: '정부 70% + 현금 10% + 현물 20%',
        score: hardBlockers.length ? 25 : Math.min(97, 78 + (industry === 'it_mfg' ? 8 : 2) + bonusPoints * 2),
        fit: hardBlockers.length ? '조건 보완 필요' : '강력 추천',
        reason: '창업 3년 이내 초기기업 대상 사업화 자금 + 특화 프로그램'
      });
    }

    // 3. 창업도약패키지
    if (bizType !== 'pre' && yearsInBiz >= 3 && yearsInBiz <= 7) {
      programs.push({
        id: 'scaleup_pkg',
        name: '창업도약패키지 (창업진흥원)',
        type: '정부지원금 (무상)',
        limit: '평균 1.3억원 (최대 3억원)',
        terms: '정부 70% + 현금 10% + 현물 20%',
        score: hardBlockers.length ? 25 : Math.min(96, 75 + (annualRevenueEok >= 1 ? 8 : 0) + bonusPoints * 2),
        fit: hardBlockers.length ? '조건 보완 필요' : '강력 추천',
        reason: '창업 3~7년 도약기 기업의 매출 스케일업·대기업 협업 트랙'
      });
    }

    // 4. 중진공 청년전용창업자금
    if (bonus.youth && yearsInBiz <= 3) {
      programs.push({
        id: 'kosme_youth',
        name: '중진공 청년전용창업자금',
        type: '정책융자 (저금리)',
        limit: '최대 1억원 (제조/지역특화 2억원)',
        terms: '연 2.5% 고정금리 · 최대 6년 (거치 3년)',
        score: hardBlockers.length ? 20 : Math.min(98, 86 + (creditScore >= 700 ? 6 : 0)),
        fit: hardBlockers.length ? '조건 보완 필요' : '최적 추천',
        reason: '만 39세 이하 창업 3년 미만 대표자 대상 초저금리(2.5% 고정) 직접대출'
      });
    }

    // 5. 소진공 소상공인 정책자금
    if (bizType !== 'pre' && isSmallBiz) {
      programs.push({
        id: 'semas_loan',
        name: '소진공 소상공인 정책자금 (경영안정·성장촉진)',
        type: '정책융자 (직접/대리)',
        limit: '7,000만원 ~ 1억원',
        terms: '기준금리 + 0.6%p 내외 · 거치 2년 + 분할 3년',
        score: hardBlockers.length ? 20 : Math.min(95, 76 + (creditScore >= 744 ? 8 : 2) + bonusPoints),
        fit: hardBlockers.length ? '조건 보완 필요' : '추천',
        reason: '상시근로자 5인 미만(제조 10인 미만) 소상공인 대표 운전자금'
      });
    }

    // 6. 중진공 혁신창업사업화자금
    if (bizType !== 'pre' && yearsInBiz <= 7 && (industry === 'it_mfg' || bonus.ventureInnobiz || bonus.ipPatent)) {
      programs.push({
        id: 'kosme_innov',
        name: '중진공 혁신창업사업화자금',
        type: '정책융자 (직접대출)',
        limit: '운전 5억 / 시설 최대 60억원',
        terms: '정책자금 기준금리 수준 · 최대 8~10년',
        score: hardBlockers.length ? 20 : Math.min(94, 74 + bonusPoints * 2),
        fit: hardBlockers.length ? '조건 보완 필요' : '추천',
        reason: '업력 7년 미만 기술·제조·IT 중소기업의 스케일업 운전자금 및 시설자금'
      });
    }

    // 7. 중소기업 디딤돌 R&D
    if (bizType !== 'pre' && yearsInBiz <= 7 && annualRevenueEok <= 20 && (industry === 'it_mfg' || bonus.ipPatent)) {
      programs.push({
        id: 'didimdol_rd',
        name: '중기부 창업성장기술개발 (디딤돌 R&D)',
        type: 'R&D 출연금',
        limit: '최대 1.2억 ~ 1.5억원 (1년)',
        terms: '정부 80% + 현금 10% + 현물 10%',
        score: hardBlockers.length ? 20 : Math.min(95, 76 + (bonus.ipPatent ? 8 : 0) + bonusPoints),
        fit: hardBlockers.length ? '조건 보완 필요' : '강력 추천',
        reason: '업력 7년·매출 20억 이하 기술창업기업 첫걸음 R&D 과제'
      });
    }

    // 8. 수출바우처 / 글로벌 강소
    if (bizType !== 'pre' && (bonus.exportTrack || industry === 'ecommerce' || industry === 'it_mfg')) {
      programs.push({
        id: 'export_voucher',
        name: '중기부·KOTRA 수출바우처 사업',
        type: '바우처 (무상보조)',
        limit: '3,000만원 ~ 1억원 (수출규모별)',
        terms: '정부 50~70% 지원 (해외마케팅·인증·통번역·물류)',
        score: hardBlockers.length ? 25 : Math.min(92, 70 + (bonus.exportTrack ? 14 : 4) + bonusPoints),
        fit: hardBlockers.length ? '조건 보완 필요' : '추천',
        reason: '글로벌 이커머스·해외 B2B SaaS·수출 중소기업의 해외마케팅·인증비 지원'
      });
    }

    // 9. 신보/기보/지역신보 보증서 대출 (always relevant fallback for active biz)
    if (bizType !== 'pre') {
      programs.push({
        id: 'credit_guarantee',
        name: isSmallBiz ? '지역신용보증재단 + 지자체 이차보전' : '신용보증기금(KODIT) · 기술보증기금(KIBO) 보증',
        type: '보증서 담보 대출',
        limit: isSmallBiz ? '5,000만원 ~ 1억원' : '1억 ~ 30억원',
        terms: isSmallBiz ? '보증료 0.6~0.8% + 이차보전 1.5~2.5%p' : '보증비율 85~90% · 보증료 감면 적용',
        score: hardBlockers.length ? 15 : Math.min(93, 75 + (creditScore >= 750 ? 10 : 0)),
        fit: hardBlockers.length ? '조건 보완 필요' : '추천',
        reason: '담보가 부족한 사업자의 가장 빠른 운전자금 조달 루트'
      });
    }

    programs.sort(function (a, b) {
      return b.score - a.score;
    });

    return {
      bizType,
      isSmallBiz,
      bonusPoints,
      bonusReasons,
      hardBlockers,
      recommendedPrograms: programs
    };
  }

  /**
   * CSV Helpers (UTF-8 with BOM for Korean Excel compatibility)
   */
  function csvCell(v) {
    const s = String(v === undefined || v === null ? '' : v);
    if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0 || s.indexOf('\n') >= 0) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function buildLoanScheduleCsv(result) {
    const header = ['회차(월)', '구간', '적용금리(%)', '월원금(원)', '월명목이자(원)', '이차보전(원)', '실납입이자(원)', '월실납입액(원)', '대출잔액(원)'];
    const lines = [header.map(csvCell).join(',')];
    result.schedule.forEach(function (r) {
      lines.push(
        [
          r.month,
          r.phase,
          r.appliedRatePct,
          r.principalPay,
          r.grossInterest,
          r.subsidy,
          r.netInterest,
          r.netPayment,
          r.endingBalance
        ]
          .map(csvCell)
          .join(',')
      );
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  function buildGrantBudgetCsv(result) {
    const header = ['번호', '비목유형', '세부항목명', '재원구분', '공급가액(원)', '부가세VAT(원)', '총지출현금(원)'];
    const lines = [header.map(csvCell).join(',')];
    result.items.forEach(function (it, i) {
      lines.push(
        [
          i + 1,
          it.category,
          it.name,
          it.fundingType === 'cash' ? '현금' : '현물',
          it.amount,
          it.vatAmount,
          it.amount + it.vatAmount
        ]
          .map(csvCell)
          .join(',')
      );
    });
    lines.push(['합계', '', '총사업비(정부 ' + result.govGrant + ' / 현금 ' + result.privateCash + ' / 현물 ' + result.privateInKind + ')', '', result.totalPlanned, result.estimatedVatUpfront, result.totalPlanned + result.estimatedVatUpfront].map(csvCell).join(','));
    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    calcPolicyLoan: calcPolicyLoan,
    calcGuaranteeCost: calcGuaranteeCost,
    calcGrantBudget: calcGrantBudget,
    diagnoseEligibility: diagnoseEligibility,
    buildLoanScheduleCsv: buildLoanScheduleCsv,
    buildGrantBudgetCsv: buildGrantBudgetCsv
  };
});
