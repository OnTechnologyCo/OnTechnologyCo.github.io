/*
 * K-Lease, Rent & Brokerage Pro (임대차·전월세·중개보수·월세세액공제·내용증명 뚝딱 프로)
 * Pure calculation & document generation engine (Zero dependencies, 100% browser-local)
 * Statutory reference: 2026 Korean Housing/Commercial Lease Protection Act, Real Estate Brokerage Act, Tax Special Cases Act
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KLeaseEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DEFAULT_BOK_BASE_RATE = 2.5; // 한국은행 기준금리 (%) - 사용자 조정 가능

  function toNum(v, fallback = 0) {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(String(v).replace(/,/g, '').trim());
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  /**
   * 법정 전월세 전환율 상한 계산
   * - 주택: min(10%, 기준금리 + 2.0%)
   * - 상가: min(12%, 기준금리 * 4.5)
   */
  function getLegalConversionCap(propertyType = 'housing', bokBaseRate = DEFAULT_BOK_BASE_RATE) {
    const base = Math.max(0, toNum(bokBaseRate, DEFAULT_BOK_BASE_RATE));
    if (propertyType === 'commercial') {
      return Number(Math.min(12, base * 4.5).toFixed(2));
    }
    return Number(Math.min(10, base + 2.0).toFixed(2));
  }

  /**
   * 1. 전월세 전환 계산기 (전세→월세 / 월세→전세 + 전세대출 손익비교)
   */
  function calcConversion(input = {}) {
    const mode = input.mode === 'wolse_to_jeonse' ? 'wolse_to_jeonse' : 'jeonse_to_wolse';
    const propertyType = input.propertyType === 'commercial' ? 'commercial' : 'housing';
    const bokBaseRate = Math.max(0, toNum(input.bokBaseRate, DEFAULT_BOK_BASE_RATE));
    const legalCapRate = getLegalConversionCap(propertyType, bokBaseRate);
    const rate = Math.max(0.1, toNum(input.conversionRate, legalCapRate));
    const loanRate = Math.max(0, toNum(input.loanRate, 3.8));

    if (mode === 'jeonse_to_wolse') {
      const currentDeposit = Math.max(0, toNum(input.currentDeposit, 0));
      const newDeposit = clamp(toNum(input.newDeposit, 0), 0, currentDeposit);
      const diffDeposit = currentDeposit - newDeposit;
      const monthlyRent = Math.round((diffDeposit * (rate / 100)) / 12);
      const legalMaxMonthlyRent = Math.round((diffDeposit * (legalCapRate / 100)) / 12);
      const loanMonthlyInterest = Math.round((diffDeposit * (loanRate / 100)) / 12);
      const monthlySavingsWithLoan = monthlyRent - loanMonthlyInterest;

      return {
        mode,
        propertyType,
        bokBaseRate,
        legalCapRate,
        appliedRate: rate,
        exceedsLegalCap: rate > legalCapRate + 1e-9,
        currentDeposit,
        newDeposit,
        diffDeposit,
        monthlyRent,
        annualRent: monthlyRent * 12,
        legalMaxMonthlyRent,
        loanRate,
        loanMonthlyInterest,
        monthlySavingsWithLoan,
        recommendation:
          diffDeposit === 0
            ? '보증금 변동이 없습니다.'
            : monthlySavingsWithLoan > 0
              ? `전세대출(연 ${loanRate}%) 이자가 월세보다 월 ${monthlySavingsWithLoan.toLocaleString('ko-KR')}원 저렴합니다 (전세 유리).`
              : `월세가 전세대출 이자보다 월 ${Math.abs(monthlySavingsWithLoan).toLocaleString('ko-KR')}원 저렴합니다 (월세 유리).`
      };
    }

    // wolse_to_jeonse
    const currentDeposit = Math.max(0, toNum(input.currentDeposit, 0));
    const currentMonthlyRent = Math.max(0, toNum(input.currentMonthlyRent, 0));
    const targetMonthlyRent = clamp(toNum(input.targetMonthlyRent, 0), 0, currentMonthlyRent);
    const reducedMonthlyRent = currentMonthlyRent - targetMonthlyRent;
    const addedDeposit = Math.round((reducedMonthlyRent * 12) / (rate / 100));
    const convertedDeposit = currentDeposit + addedDeposit;
    const loanMonthlyInterest = Math.round((addedDeposit * (loanRate / 100)) / 12);
    const monthlySavingsWithLoan = reducedMonthlyRent - loanMonthlyInterest;

    return {
      mode,
      propertyType,
      bokBaseRate,
      legalCapRate,
      appliedRate: rate,
      exceedsLegalCap: rate > legalCapRate + 1e-9,
      currentDeposit,
      currentMonthlyRent,
      targetMonthlyRent,
      reducedMonthlyRent,
      addedDeposit,
      convertedDeposit,
      loanRate,
      loanMonthlyInterest,
      monthlySavingsWithLoan,
      recommendation:
        reducedMonthlyRent === 0
          ? '월세 변동이 없습니다.'
          : monthlySavingsWithLoan > 0
            ? `보증금 증액분 대출(연 ${loanRate}%) 이자보다 월세 절감액이 월 ${monthlySavingsWithLoan.toLocaleString('ko-KR')}원 더 큽니다.`
            : `월세 유지가 보증금 증액 대출 이자보다 월 ${Math.abs(monthlySavingsWithLoan).toLocaleString('ko-KR')}원 유리합니다.`
    };
  }

  /**
   * 2. 임대료 5% 증액 상한 검증 (주택 제7조 / 상가 제11조)
   */
  function calcRentCap5Pct(input = {}) {
    const propertyType = input.propertyType === 'commercial' ? 'commercial' : 'housing';
    const bokBaseRate = Math.max(0, toNum(input.bokBaseRate, DEFAULT_BOK_BASE_RATE));
    const legalCapRate = getLegalConversionCap(propertyType, bokBaseRate);
    const conversionRate = Math.max(0.1, toNum(input.conversionRate, legalCapRate));

    const prevDeposit = Math.max(0, toNum(input.prevDeposit, 0));
    const prevMonthlyRent = Math.max(0, toNum(input.prevMonthlyRent, 0));
    const nextDeposit = Math.max(0, toNum(input.nextDeposit, prevDeposit));
    const nextMonthlyRent = Math.max(0, toNum(input.nextMonthlyRent, prevMonthlyRent));

    const factor = 12 / (conversionRate / 100);
    const prevConverted = prevDeposit + prevMonthlyRent * factor;
    const nextConverted = nextDeposit + nextMonthlyRent * factor;
    const maxConverted = prevConverted * 1.05;
    const increasePct = prevConverted > 0 ? ((nextConverted - prevConverted) / prevConverted) * 100 : 0;
    const isWithinCap = nextConverted <= maxConverted + 1; // 1원 반올림 허용

    // 보증금 고정(nextDeposit 기준) 시 최대 가능 월세
    const maxMonthlyGivenNextDeposit = Math.max(0, Math.floor((maxConverted - nextDeposit) / factor));
    // 월세 고정(nextMonthlyRent 기준) 시 최대 가능 보증금
    const maxDepositGivenNextMonthly = Math.max(0, Math.floor(maxConverted - nextMonthlyRent * factor));
    // 단순 각각 5% 상한 참고치
    const simpleMaxDeposit = Math.floor(prevDeposit * 1.05);
    const simpleMaxMonthly = Math.floor(prevMonthlyRent * 1.05);

    return {
      propertyType,
      legalCapRate,
      conversionRate,
      prevDeposit,
      prevMonthlyRent,
      nextDeposit,
      nextMonthlyRent,
      prevConverted: Math.round(prevConverted),
      nextConverted: Math.round(nextConverted),
      maxConverted: Math.floor(maxConverted),
      increasePct: Number(increasePct.toFixed(2)),
      isWithinCap,
      excessConverted: Math.max(0, Math.round(nextConverted - maxConverted)),
      maxMonthlyGivenNextDeposit,
      maxDepositGivenNextMonthly,
      simpleMaxDeposit,
      simpleMaxMonthly
    };
  }

  /**
   * 3. 2026 부동산 중개보수(복비) 계산기
   * propertyCategory: 'house_sale' | 'house_lease' | 'officetel_sale' | 'officetel_lease' | 'commercial'
   */
  function calcBrokerageFee(input = {}) {
    const category = input.category || 'house_lease';
    const price = Math.max(0, toNum(input.price, 0)); // 매매가 또는 보증금
    const monthlyRent = Math.max(0, toNum(input.monthlyRent, 0));
    const vatMode = input.vatMode || 'general'; // 'general' (10%) | 'exempt' (0%)
    const customRate = input.customRate !== undefined && input.customRate !== '' ? toNum(input.customRate, null) : null;

    let transactionAmount = price;
    let leaseCalcNote = '';

    if (category === 'house_lease' || category === 'officetel_lease' || (category === 'commercial' && monthlyRent > 0)) {
      const prelim = price + monthlyRent * 100;
      if (prelim < 50_000_000 && monthlyRent > 0) {
        transactionAmount = price + monthlyRent * 70;
        leaseCalcNote = '환산액 5천만원 미만 구간 적용: 보증금 + (월세 × 70)';
      } else {
        transactionAmount = prelim;
        leaseCalcNote = monthlyRent > 0 ? '환산액 5천만원 이상 구간 적용: 보증금 + (월세 × 100)' : '전세 보증금 기준';
      }
    }

    let capRate = 0.4;
    let feeLimit = null;
    let bracketLabel = '';

    if (category === 'house_sale') {
      if (transactionAmount < 50_000_000) {
        capRate = 0.6; feeLimit = 250_000; bracketLabel = '5천만원 미만 (0.6%, 한도 25만원)';
      } else if (transactionAmount < 200_000_000) {
        capRate = 0.5; feeLimit = 800_000; bracketLabel = '5천만~2억원 미만 (0.5%, 한도 80만원)';
      } else if (transactionAmount < 900_000_000) {
        capRate = 0.4; feeLimit = null; bracketLabel = '2억~9억원 미만 (0.4%)';
      } else if (transactionAmount < 1_200_000_000) {
        capRate = 0.5; feeLimit = null; bracketLabel = '9억~12억원 미만 (0.5%)';
      } else if (transactionAmount < 1_500_000_000) {
        capRate = 0.6; feeLimit = null; bracketLabel = '12억~15억원 미만 (0.6%)';
      } else {
        capRate = 0.7; feeLimit = null; bracketLabel = '15억원 이상 (0.7%)';
      }
    } else if (category === 'house_lease') {
      if (transactionAmount < 50_000_000) {
        capRate = 0.5; feeLimit = 200_000; bracketLabel = '5천만원 미만 (0.5%, 한도 20만원)';
      } else if (transactionAmount < 100_000_000) {
        capRate = 0.4; feeLimit = 300_000; bracketLabel = '5천만~1억원 미만 (0.4%, 한도 30만원)';
      } else if (transactionAmount < 600_000_000) {
        capRate = 0.3; feeLimit = null; bracketLabel = '1억~6억원 미만 (0.3%)';
      } else if (transactionAmount < 1_200_000_000) {
        capRate = 0.4; feeLimit = null; bracketLabel = '6억~12억원 미만 (0.4%)';
      } else if (transactionAmount < 1_500_000_000) {
        capRate = 0.5; feeLimit = null; bracketLabel = '12억~15억원 미만 (0.5%)';
      } else {
        capRate = 0.6; feeLimit = null; bracketLabel = '15억원 이상 (0.6%)';
      }
    } else if (category === 'officetel_sale') {
      capRate = 0.5; feeLimit = null; bracketLabel = '주거용 오피스텔(85㎡ 이하) 매매 (상한 0.5%)';
    } else if (category === 'officetel_lease') {
      capRate = 0.4; feeLimit = null; bracketLabel = '주거용 오피스텔(85㎡ 이하) 임대차 (상한 0.4%)';
    } else {
      capRate = 0.9; feeLimit = null; bracketLabel = '상가·토지·비주거용 (상한 0.9% 이내 협의)';
    }

    const appliedRate = customRate !== null && customRate >= 0 ? Math.min(customRate, capRate) : capRate;
    const rawFee = Math.round(transactionAmount * (appliedRate / 100));
    const maxFee = feeLimit !== null ? Math.min(rawFee, feeLimit) : rawFee;
    const capApplied = feeLimit !== null && rawFee > feeLimit;
    const vat = vatMode === 'general' ? Math.round(maxFee * 0.1) : 0;
    const totalFee = maxFee + vat;

    return {
      category,
      transactionAmount,
      leaseCalcNote,
      bracketLabel,
      capRate,
      appliedRate,
      feeLimit,
      capApplied,
      brokerageFee: maxFee,
      vatMode,
      vat,
      totalFee
    };
  }

  /**
   * 4. 월세 세액공제 vs 현금영수증 소득공제 환급 시뮬레이터 (2026 현행)
   */
  function calcRentTaxCredit(input = {}) {
    const annualSalary = Math.max(0, toNum(input.annualSalary, 45_000_000));
    const monthlyRent = Math.max(0, toNum(input.monthlyRent, 600_000));
    const monthsPaid = clamp(Math.round(toNum(input.monthsPaid, 12)), 1, 12);
    const isHomeless = input.isHomeless !== false;
    const meetsHousingSpec = input.meetsHousingSpec !== false; // 85㎡ 이하 또는 기준시가 4억원 이하

    const annualRent = monthlyRent * monthsPaid;
    const cappedRent = Math.min(annualRent, 10_000_000);

    let creditRate = 0;
    let eligible = isHomeless && meetsHousingSpec && annualSalary <= 80_000_000;
    let ineligibleReason = '';

    if (!isHomeless) {
      ineligibleReason = '무주택 세대주(또는 일정 요건 세대원)만 월세 세액공제가 가능합니다.';
    } else if (!meetsHousingSpec) {
      ineligibleReason = '전용 85㎡ 이하 또는 기준시가 4억원 이하 주택(주거용 오피스텔·고시원 포함)만 세액공제 대상입니다.';
    } else if (annualSalary > 80_000_000) {
      ineligibleReason = '총급여 8,000만원 초과자는 월세 세액공제 대신 현금영수증 소득공제(30%)를 활용하세요.';
    } else {
      creditRate = annualSalary <= 55_000_000 ? 0.17 : 0.15;
    }

    const nationalTaxCredit = eligible ? Math.round(cappedRent * creditRate) : 0;
    const localTaxCredit = eligible ? Math.round(nationalTaxCredit * 0.1) : 0;
    const totalTaxCreditRefund = nationalTaxCredit + localTaxCredit;

    // 현금영수증 소득공제(30%) 예상 환급액 비교 (한계세율 근사)
    let marginalRate = 0.06;
    if (annualSalary > 120_000_000) marginalRate = 0.35;
    else if (annualSalary > 75_000_000) marginalRate = 0.24;
    else if (annualSalary > 40_000_000) marginalRate = 0.15;

    const cashReceiptDeductionCap = annualSalary <= 70_000_000 ? 3_000_000 : 2_500_000;
    const cashReceiptDeduction = Math.min(Math.round(annualRent * 0.3), cashReceiptDeductionCap);
    const cashReceiptRefund = Math.round(cashReceiptDeduction * marginalRate * 1.1);

    const betterOption =
      eligible && totalTaxCreditRefund >= cashReceiptRefund ? 'tax_credit' : 'cash_receipt';

    return {
      annualSalary,
      monthlyRent,
      monthsPaid,
      annualRent,
      cappedRent,
      eligible,
      ineligibleReason,
      creditRatePct: Math.round(creditRate * 100),
      nationalTaxCredit,
      localTaxCredit,
      totalTaxCreditRefund,
      marginalRatePct: Math.round(marginalRate * 100),
      cashReceiptDeduction,
      cashReceiptRefund,
      betterOption,
      advantageAmount: Math.abs(totalTaxCreditRefund - cashReceiptRefund)
    };
  }

  /**
   * 5. 묵시적 갱신 · 계약갱신청구권 통지 기한 D-Day 캘린더
   */
  function addMonthsISO(isoDate, monthsDelta) {
    const parts = String(isoDate).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    const targetMonth = d.getUTCMonth() + monthsDelta;
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(targetMonth);
    const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, lastDay));
    return d.toISOString().slice(0, 10);
  }

  function diffDaysISO(fromISO, toISO) {
    const a = new Date(fromISO + 'T00:00:00Z');
    const b = new Date(toISO + 'T00:00:00Z');
    return Math.round((b - a) / 86_400_000);
  }

  function calcLeaseTimeline(input = {}) {
    const propertyType = input.propertyType === 'commercial' ? 'commercial' : 'housing';
    const endDate = input.endDate || '2027-06-30';
    const refDate = input.refDate || new Date().toISOString().slice(0, 10);

    const noticeWindowStart = addMonthsISO(endDate, -6);
    const noticeDeadline = addMonthsISO(endDate, propertyType === 'commercial' ? -1 : -2);
    const terminationEffectiveIfToday = addMonthsISO(refDate, 3);
    const daysToEnd = diffDaysISO(refDate, endDate);
    const daysToNoticeStart = diffDaysISO(refDate, noticeWindowStart);
    const daysToNoticeDeadline = diffDaysISO(refDate, noticeDeadline);

    let status = 'before_window';
    let statusLabel = '통지 기간 도래 전';
    if (daysToEnd < 0) {
      status = 'expired';
      statusLabel = '계약 만료 경과';
    } else if (daysToNoticeDeadline < 0) {
      status = 'implicit_renewal_zone';
      statusLabel = '묵시적 갱신 확정 구간 (통지 기한 경과)';
    } else if (daysToNoticeStart <= 0) {
      status = 'notice_window_open';
      statusLabel = '갱신거절·갱신청구 통지 가능 기간 (지금 발송 가능!)';
    }

    return {
      propertyType,
      refDate,
      endDate,
      noticeWindowStart,
      noticeDeadline,
      terminationEffectiveIfToday,
      daysToEnd,
      daysToNoticeStart,
      daysToNoticeDeadline,
      status,
      statusLabel,
      ruleSummary:
        propertyType === 'commercial'
          ? '상가건물임대차보호법: 만료 6개월 전~1개월 전까지 갱신요구(최대 10년)·거절 통지 가능. 묵시적 갱신 후 임차인 해지통고 시 3개월 뒤 효력 발생.'
          : '주택임대차보호법: 만료 6개월 전~2개월 전까지 갱신거절·계약갱신청구권(1회, 2년, 5% 상한) 행사 가능. 묵시적 갱신 후 임차인 해지통고 시 3개월 뒤 효력 발생.'
    };
  }

  /**
   * 6. 전세사기(깡통전세) 위험도 진단 & HUG 126% 룰 체크
   */
  function analyzeJeonseSafety(input = {}) {
    const marketPrice = Math.max(0, toNum(input.marketPrice, 0));
    const officialPrice = Math.max(0, toNum(input.officialPrice, 0));
    const seniorMortgage = Math.max(0, toNum(input.seniorMortgage, 0));
    const seniorDeposit = Math.max(0, toNum(input.seniorDeposit, 0));
    const myDeposit = Math.max(0, toNum(input.myDeposit, 0));

    const totalEncumbrance = seniorMortgage + seniorDeposit + myDeposit;
    const ltvRatio = marketPrice > 0 ? Number(((totalEncumbrance / marketPrice) * 100).toFixed(1)) : 0;
    const hugCap = officialPrice > 0 ? Math.round(officialPrice * 1.26) : null;
    const hugEligible = hugCap !== null ? totalEncumbrance <= hugCap : null;

    let riskLevel = 'safe';
    let riskLabel = '안전 (70% 이하)';
    if (ltvRatio > 80 || hugEligible === false) {
      riskLevel = 'danger';
      riskLabel = '위험 (깡통전세·보증보험 거절 주의)';
    } else if (ltvRatio > 70) {
      riskLevel = 'caution';
      riskLabel = '주의 (70~80% 구간 — 보증보험 가입 필수)';
    }

    const recommendedClauses = [
      '임대인은 잔금 지급일 익일까지 본 목적물에 근저당권 등 일체의 제한물권을 설정하지 않으며, 위반 시 계약은 무효로 하고 계약금 배액을 배상한다.',
      '임차인의 전세보증금반환보증(HUG/HF/SGI) 가입이 임대인 또는 목적물 하자로 거절될 경우 본 계약은 무효로 하며 임대인은 계약금 전액을 즉시 반환한다.',
      '임대인은 국세·지방세 완납증명서 및 미납국세 열람에 동의하며, 체납 사실 발견 시 계약을 해제하고 계약금을 즉시 반환한다.',
      '계약 만료 시 임대인은 신규 임차인 입주 여부와 무관하게 만료일에 보증금 전액을 반환한다.'
    ];

    return {
      marketPrice,
      officialPrice,
      seniorMortgage,
      seniorDeposit,
      myDeposit,
      totalEncumbrance,
      ltvRatio,
      hugCap,
      hugEligible,
      riskLevel,
      riskLabel,
      recommendedClauses
    };
  }

  /**
   * 금액 한글 표기 변환 (영수증·내용증명용)
   */
  function numberToKoreanWon(num) {
    const n = Math.floor(Math.max(0, toNum(num, 0)));
    if (n === 0) return '영원';
    const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
    const smallUnits = ['', '십', '백', '천'];
    const bigUnits = ['', '만', '억', '조'];
    let result = '';
    let groupIdx = 0;
    let rem = n;
    while (rem > 0) {
      const chunk = rem % 10000;
      if (chunk > 0) {
        let chunkStr = '';
        let c = chunk;
        for (let i = 0; i < 4 && c > 0; i++) {
          const d = c % 10;
          if (d > 0) {
            chunkStr = digits[d] + smallUnits[i] + chunkStr;
          }
          c = Math.floor(c / 10);
        }
        result = chunkStr + bigUnits[groupIdx] + result;
      }
      rem = Math.floor(rem / 10000);
      groupIdx++;
    }
    return result + '원';
  }

  /**
   * 7. 실무 문서 3종 생성기 (영수증 / 보증금반환·갱신거절 내용증명 / 계약갱신청구권 통지서)
   */
  function generateDocument(docType, data = {}) {
    const landlord = (data.landlord || '홍길동').trim();
    const tenant = (data.tenant || '김임차').trim();
    const address = (data.address || '서울특별시 강남구 테헤란로 123, 101동 1001호').trim();
    const deposit = Math.max(0, toNum(data.deposit, 100_000_000));
    const monthlyRent = Math.max(0, toNum(data.monthlyRent, 800_000));
    const maintenanceFee = Math.max(0, toNum(data.maintenanceFee, 100_000));
    const contractEnd = data.contractEnd || '2026-12-31';
    const issueDate = data.issueDate || new Date().toISOString().slice(0, 10);
    const periodLabel = data.periodLabel || issueDate.slice(0, 7) + '분';
    const bankAccount = (data.bankAccount || 'OO은행 123-456-789012 (예금주: ' + tenant + ')').trim();
    const propertyType = data.propertyType === 'commercial' ? '상가건물' : '주택';
    const lawName = data.propertyType === 'commercial' ? '상가건물 임대차보호법' : '주택임대차보호법';

    if (docType === 'receipt') {
      const total = monthlyRent + maintenanceFee;
      return {
        title: '임대료(월세·관리비) 납부 영수증',
        body: [
          `[임대료 납부 영수증]`,
          `발행일자: ${issueDate}`,
          `물건소재지: ${address}`,
          `납부대상기간: ${periodLabel}`,
          `임대인(영수인): ${landlord}`,
          `임차인(납부인): ${tenant}`,
          `----------------------------------------`,
          `월 차임(월세): ${monthlyRent.toLocaleString('ko-KR')}원`,
          `관리비: ${maintenanceFee.toLocaleString('ko-KR')}원`,
          `합계 금액: 일금 ${numberToKoreanWon(total)}정 (₩${total.toLocaleString('ko-KR')})`,
          `----------------------------------------`,
          `위 금액을 ${periodLabel} 임대료(월세 및 관리비)로 정히 영수하였음을 확인합니다.`,
          ``,
          `${issueDate}`,
          `임대인(영수인): ${landlord} (서명 또는 인)`
        ].join('\n')
      };
    }

    if (docType === 'renewal_request') {
      return {
        title: `${propertyType} 계약갱신청구권 행사 통지서`,
        body: [
          `[계약갱신청구권 행사 통지서]`,
          `발신인(임차인): ${tenant}`,
          `수신인(임대인): ${landlord}`,
          `임대차 목적물: ${address}`,
          `현재 계약조건: 보증금 ${deposit.toLocaleString('ko-KR')}원 / 월세 ${monthlyRent.toLocaleString('ko-KR')}원 (만료일: ${contractEnd})`,
          ``,
          `1. 귀하의 건승을 기원합니다.`,
          `2. 본인은 위 임대차 목적물의 임차인으로서, ${lawName}에 보장된 계약갱신요구권을 행사하여 임대차 계약의 갱신을 정식으로 통지합니다.`,
          `3. 갱신 시 차임 또는 보증금의 증액이 필요한 경우, 법정 상한(직전 차임·보증금의 5% 이내) 범위 내에서 협의하여 주시기 바랍니다.`,
          `4. 본 통지에 관한 회신은 수령 후 7일 이내에 서면 또는 문자·연락처로 회신 부탁드립니다.`,
          ``,
          `${issueDate}`,
          `발신인(임차인): ${tenant} (서명 또는 인)`
        ].join('\n')
      };
    }

    // default: deposit_return (갱신거절 및 보증금 반환 요청 내용증명)
    return {
      title: '임대차 계약 갱신거절 및 보증금 반환 요청 내용증명(초안)',
      body: [
        `[내 용 증 명]`,
        `제목: 임대차 계약 갱신거절 및 임차보증금 반환 요청의 건`,
        `발신인(임차인): ${tenant}`,
        `수신인(임대인): ${landlord}`,
        `임대차 목적물: ${address}`,
        `계약 조건: 보증금 일금 ${numberToKoreanWon(deposit)}정 (₩${deposit.toLocaleString('ko-KR')}) / 월세 ${monthlyRent.toLocaleString('ko-KR')}원`,
        `계약 만료일: ${contractEnd}`,
        ``,
        `1. 발신인은 위 임대차 목적물의 임차인으로서, ${lawName}에 따라 계약 만료일(${contractEnd})을 끝으로 본 임대차 계약을 갱신하지 않고 종료할 의사가 있음을 명확히 통지합니다.`,
        `2. 따라서 수신인은 계약 만료일(${contractEnd})에 발신인의 목적물 인도와 동시에 임차보증금 전액(금 ${deposit.toLocaleString('ko-KR')}원)을 아래 계좌로 지체 없이 반환하여 주시기 바랍니다.`,
        `   - 반환 계좌: ${bankAccount}`,
        `3. 만약 정당한 사유 없이 계약 만료일에 보증금이 반환되지 않을 경우, 발신인은 임차권등기명령 신청, 보증금 반환 청구 소송 및 지연손해금(연 12%) 청구 등 법적 절차를 진행할 수밖에 없음을 미리 알려드립니다.`,
        `4. 원만한 계약 종료와 보증금 반환을 위해 만료 전 퇴거 일정 및 정산 협의를 부탁드립니다.`,
        ``,
        `${issueDate}`,
        `발신인(임차인): ${tenant} (서명 또는 인)`
      ].join('\n')
    };
  }

  return {
    DEFAULT_BOK_BASE_RATE,
    getLegalConversionCap,
    calcConversion,
    calcRentCap5Pct,
    calcBrokerageFee,
    calcRentTaxCredit,
    calcLeaseTimeline,
    analyzeJeonseSafety,
    numberToKoreanWon,
    generateDocument
  };
});
