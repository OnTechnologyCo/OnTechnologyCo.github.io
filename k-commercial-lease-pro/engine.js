/**
 * K-Commercial Lease & Key-Money Pro v1.0 — 2026 Statutory Calculation Engine
 * 100% local, zero dependencies, pure deterministic functions.
 * Covers:
 *  1) 2026 상가건물 임대차보호법 환산보증금·5% 증액 상한·월차임 전환율·10년 갱신권·최우선변제금
 *  2) 권리금 기타소득세(필요경비 60%, 실효 8.8%)·부가세·포괄양수도·인테리어 5년 감가상각·철거비 지원
 *  3) 상가 중개보수(0.9% 상한)·보증금 간주임대료 부가세·임대료 부담률(Rent-to-Sales)·5년 누적 고정비
 *  4) 실무 특약사항·계약갱신요구서·5% 초과 증액 거절서·권리금 회수 협조 요청서 자동 생성
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCommercialLeaseEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const REGIONS = {
    seoul: {
      id: 'seoul',
      label: '서울특별시',
      conversionCap: 900000000, // 9억 원
      smallTenantDepositCap: 65000000, // 6,500만 원
      topPriorityCap: 22000000, // 2,200만 원
    },
    metro_overcrowded: {
      id: 'metro_overcrowded',
      label: '수도권 과밀억제권역(서울 제외) · 부산광역시',
      conversionCap: 690000000, // 6억 9,000만 원
      smallTenantDepositCap: 55000000, // 5,500만 원
      topPriorityCap: 19000000, // 1,900만 원
    },
    metro_major: {
      id: 'metro_major',
      label: '광역시(부산 제외) · 세종 · 파주 · 화성 · 안산 · 용인 · 김포 · 경기 광주',
      conversionCap: 540000000, // 5억 4,000만 원
      smallTenantDepositCap: 38000000, // 3,800만 원
      topPriorityCap: 13000000, // 1,300만 원
    },
    other: {
      id: 'other',
      label: '그 밖의 지역 (지방 시·군)',
      conversionCap: 370000000, // 3억 7,000만 원
      smallTenantDepositCap: 30000000, // 3,000만 원
      topPriorityCap: 10000000, // 1,000만 원
    },
  };

  const PRESETS = {
    seoul_cafe: {
      id: 'seoul_cafe',
      label: '서울 홍대·성수 카페 (15평)',
      region: 'seoul',
      deposit: 50000000,
      monthlyRent: 3500000,
      maintenanceFee: 250000,
      proposedDeposit: 55000000,
      proposedMonthlyRent: 3850000,
      bokBaseRatePct: 2.5,
      usedYears: 2,
      contractEndDate: '2026-10-31',
      floorKeyMoney: 25000000,
      facilityKeyMoney: 20000000,
      businessKeyMoney: 15000000,
      appraisalKeyMoney: 55000000,
      isComprehensiveTransfer: false,
      interiorCost: 45000000,
      interiorUsedMonths: 24,
      areaPyeong: 15,
      brokerageRatePct: 0.9,
      brokerVatApplicable: true,
      deemedInterestRatePct: 3.1,
      tenantPaysDeemedVat: false,
      monthlyRevenue: 32000000,
      landlordName: '김건물',
      tenantName: '박사장',
      propertyAddress: '서울특별시 마포구 양화로 123, 1층 102호',
    },
    bundang_restaurant: {
      id: 'bundang_restaurant',
      label: '경기 분당 음식점 (25평)',
      region: 'metro_overcrowded',
      deposit: 80000000,
      monthlyRent: 4500000,
      maintenanceFee: 400000,
      proposedDeposit: 90000000,
      proposedMonthlyRent: 4950000,
      bokBaseRatePct: 2.5,
      usedYears: 4,
      contractEndDate: '2026-12-31',
      floorKeyMoney: 30000000,
      facilityKeyMoney: 35000000,
      businessKeyMoney: 25000000,
      appraisalKeyMoney: 85000000,
      isComprehensiveTransfer: true,
      interiorCost: 70000000,
      interiorUsedMonths: 36,
      areaPyeong: 25,
      brokerageRatePct: 0.7,
      brokerVatApplicable: true,
      deemedInterestRatePct: 3.1,
      tenantPaysDeemedVat: true,
      monthlyRevenue: 45000000,
      landlordName: '이임대',
      tenantName: '최셰프',
      propertyAddress: '경기도 성남시 분당구 정자일로 88, 1층 105호',
    },
    busan_retail: {
      id: 'busan_retail',
      label: '부산 해운대 소매점 (18평)',
      region: 'metro_overcrowded',
      deposit: 40000000,
      monthlyRent: 2800000,
      maintenanceFee: 200000,
      proposedDeposit: 42000000,
      proposedMonthlyRent: 2940000,
      bokBaseRatePct: 2.5,
      usedYears: 6,
      contractEndDate: '2026-09-30',
      floorKeyMoney: 15000000,
      facilityKeyMoney: 12000000,
      businessKeyMoney: 13000000,
      appraisalKeyMoney: 38000000,
      isComprehensiveTransfer: false,
      interiorCost: 30000000,
      interiorUsedMonths: 48,
      areaPyeong: 18,
      brokerageRatePct: 0.8,
      brokerVatApplicable: true,
      deemedInterestRatePct: 3.1,
      tenantPaysDeemedVat: false,
      monthlyRevenue: 30000000,
      landlordName: '정빌딩',
      tenantName: '한대표',
      propertyAddress: '부산광역시 해운대구 해운대로 456, 1층 101호',
    },
    regional_office: {
      id: 'regional_office',
      label: '지방 소형 사무실·스튜디오 (12평)',
      region: 'other',
      deposit: 20000000,
      monthlyRent: 1100000,
      maintenanceFee: 120000,
      proposedDeposit: 22000000,
      proposedMonthlyRent: 1250000,
      bokBaseRatePct: 2.5,
      usedYears: 1,
      contractEndDate: '2026-11-30',
      floorKeyMoney: 0,
      facilityKeyMoney: 8000000,
      businessKeyMoney: 4000000,
      appraisalKeyMoney: 10000000,
      isComprehensiveTransfer: false,
      interiorCost: 18000000,
      interiorUsedMonths: 12,
      areaPyeong: 12,
      brokerageRatePct: 0.6,
      brokerVatApplicable: false,
      deemedInterestRatePct: 3.1,
      tenantPaysDeemedVat: false,
      monthlyRevenue: 16000000,
      landlordName: '윤소유',
      tenantName: '강스튜디오',
      propertyAddress: '강원특별자치도 춘천시 중앙로 77, 3층 302호',
    },
  };

  function clampNum(v, minVal, maxVal) {
    const n = Number(v);
    if (!Number.isFinite(n)) return minVal;
    if (maxVal !== undefined) return Math.min(maxVal, Math.max(minVal, n));
    return Math.max(minVal, n);
  }

  function roundWon(v) {
    return Math.round(Number(v) || 0);
  }

  /**
   * Shift YYYY-MM-DD date string by deltaMonths (clamped to valid day of month).
   */
  function addMonthsISO(dateStr, deltaMonths) {
    if (!dateStr || typeof dateStr !== 'string') return '';
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
    if (!m) return '';
    const y = Number(m[1]);
    const mo = Number(m[2]) - 1;
    const d = Number(m[3]);
    const targetMonthIndex = mo + deltaMonths;
    const targetYear = y + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
    const clampedDay = Math.min(d, lastDay);
    const mm = String(normalizedMonth + 1).padStart(2, '0');
    const dd = String(clampedDay).padStart(2, '0');
    return `${targetYear}-${mm}-${dd}`;
  }

  /**
   * 1. 환산보증금 · 5% 증액 상한 · 법정 전환율 · 10년 갱신권 · 최우선변제금 판정
   */
  function analyzeLeaseProtection(input) {
    const region = REGIONS[input.region] || REGIONS.seoul;
    const deposit = clampNum(input.deposit, 0);
    const monthlyRent = clampNum(input.monthlyRent, 0);
    const proposedDeposit = clampNum(
      input.proposedDeposit !== undefined ? input.proposedDeposit : deposit,
      0
    );
    const proposedMonthlyRent = clampNum(
      input.proposedMonthlyRent !== undefined ? input.proposedMonthlyRent : monthlyRent,
      0
    );
    const bokBaseRatePct = clampNum(
      input.bokBaseRatePct !== undefined ? input.bokBaseRatePct : 2.5,
      0,
      20
    );
    const usedYears = clampNum(input.usedYears !== undefined ? input.usedYears : 2, 0, 30);

    // 환산보증금 = 보증금 + 월세 * 100
    const conversionDeposit = roundWon(deposit + monthlyRent * 100);
    const isWithinCap = conversionDeposit <= region.conversionCap;
    const capGap = conversionDeposit - region.conversionCap;

    // 상임법 제12조, 시행령 제5조: min(12%, 한국은행 기준금리 * 4.5)
    const statutoryConversionRatePct = Math.min(12.0, Number((bokBaseRatePct * 4.5).toFixed(4)));

    // 5% 증액 상한 계산
    const maxDepositAt5Pct = roundWon(deposit * 1.05);
    const maxRentAt5Pct = roundWon(monthlyRent * 1.05);
    const maxConversionAt5Pct = roundWon(conversionDeposit * 1.05);

    // 제안된 보증금/월세의 환산보증금 및 실제 인상률 (법정 전환율 기준 등가 월세 비교 포함)
    const proposedConversionDeposit = roundWon(proposedDeposit + proposedMonthlyRent * 100);
    const depositIncreasePct = deposit > 0 ? ((proposedDeposit - deposit) / deposit) * 100 : (proposedDeposit > 0 ? 100 : 0);
    const rentIncreasePct = monthlyRent > 0 ? ((proposedMonthlyRent - monthlyRent) / monthlyRent) * 100 : (proposedMonthlyRent > 0 ? 100 : 0);

    // 법정 전환율 기반 총 월 부담 환산 인상률 (보증금 증감분을 월세로 환산해 합산)
    const currentEquivalentMonthly = monthlyRent + (deposit * (statutoryConversionRatePct / 100)) / 12;
    const proposedEquivalentMonthly = proposedMonthlyRent + (proposedDeposit * (statutoryConversionRatePct / 100)) / 12;
    const effectiveIncreasePct = currentEquivalentMonthly > 0
      ? ((proposedEquivalentMonthly - currentEquivalentMonthly) / currentEquivalentMonthly) * 100
      : 0;

    // 5% 상한 초과 판정 (환산보증금 이내 계약만 강행 적용)
    const exceeds5PctCap = isWithinCap && (
      proposedDeposit > maxDepositAt5Pct ||
      proposedMonthlyRent > maxRentAt5Pct ||
      effectiveIncreasePct > 5.0001
    );

    // 보증금을 제안 보증금으로 고정했을 때 법정 5% 상한 내 최대 가능 월세
    const allowedEquivalentMonthly = currentEquivalentMonthly * 1.05;
    const maxRentGivenProposedDeposit = Math.max(
      0,
      roundWon(allowedEquivalentMonthly - (proposedDeposit * (statutoryConversionRatePct / 100)) / 12)
    );
    const monthlyExcessOverCap = isWithinCap
      ? Math.max(0, roundWon(proposedMonthlyRent - maxRentGivenProposedDeposit))
      : 0;
    const annualExcessOverCap = monthlyExcessOverCap * 12;

    // 10년 계약갱신요구권 (환산보증금 초과 여부와 무관하게 적용)
    const remainingRenewalYears = Math.max(0, Number((10 - usedYears).toFixed(2)));
    const hasRenewalRight = usedYears < 10;
    const renewalNoticeStart = addMonthsISO(input.contractEndDate, -6);
    const renewalNoticeEnd = addMonthsISO(input.contractEndDate, -1);

    // 최우선변제 소액임차인 여부 (환산보증금 기준)
    const isSmallTenant = conversionDeposit > 0 && conversionDeposit <= region.smallTenantDepositCap;
    const topPriorityAmount = isSmallTenant ? Math.min(deposit, region.topPriorityCap) : 0;

    // 권리 보호 요약 매트릭스
    const protections = {
      tenYearRenewal: true, // 환산보증금 무관 적용
      keyMoneyProtection: true, // 환산보증금 무관 적용
      threeMonthArrearsRule: true, // 3기 차임연체 해지 (환산보증금 무관)
      opposingPower: true, // 대항력 (인도+사업자등록, 환산보증금 무관)
      fivePercentRentCap: isWithinCap,
      statutoryConversionRate: isWithinCap,
      priorityRepayment: isWithinCap,
      topPriorityRepayment: isSmallTenant,
    };

    return {
      region,
      deposit,
      monthlyRent,
      conversionDeposit,
      conversionCap: region.conversionCap,
      isWithinCap,
      capGap,
      statutoryConversionRatePct,
      maxDepositAt5Pct,
      maxRentAt5Pct,
      maxConversionAt5Pct,
      proposedDeposit,
      proposedMonthlyRent,
      proposedConversionDeposit,
      depositIncreasePct: Number(depositIncreasePct.toFixed(2)),
      rentIncreasePct: Number(rentIncreasePct.toFixed(2)),
      effectiveIncreasePct: Number(effectiveIncreasePct.toFixed(2)),
      exceeds5PctCap,
      maxRentGivenProposedDeposit,
      monthlyExcessOverCap,
      annualExcessOverCap,
      usedYears,
      remainingRenewalYears,
      hasRenewalRight,
      renewalNoticeStart,
      renewalNoticeEnd,
      isSmallTenant,
      smallTenantDepositCap: region.smallTenantDepositCap,
      topPriorityCap: region.topPriorityCap,
      topPriorityAmount,
      protections,
    };
  }

  /**
   * 2. 권리금 세금(기타소득 필요경비 60% → 실효 8.8%) · 손해배상 · 인테리어 5년 감가상각 · 철거비 지원
   */
  function analyzeKeyMoneyAndInterior(input) {
    const floorKeyMoney = clampNum(input.floorKeyMoney, 0);
    const facilityKeyMoney = clampNum(input.facilityKeyMoney, 0);
    const businessKeyMoney = clampNum(input.businessKeyMoney, 0);
    const totalKeyMoney = roundWon(floorKeyMoney + facilityKeyMoney + businessKeyMoney);
    const appraisalKeyMoney = clampNum(
      input.appraisalKeyMoney !== undefined ? input.appraisalKeyMoney : totalKeyMoney,
      0
    );
    const isComprehensiveTransfer = Boolean(input.isComprehensiveTransfer);

    // 기타소득세 원천징수 (영업권/권리금 필요경비 60% 인정, 소득금액 40%)
    const deemedExpense60 = roundWon(totalKeyMoney * 0.6);
    const otherIncomeAmount = roundWon(totalKeyMoney - deemedExpense60); // 40%
    const incomeTaxWithheld = roundWon(otherIncomeAmount * 0.2); // 8%
    const localTaxWithheld = roundWon(incomeTaxWithheld * 0.1); // 0.8%
    const totalWithholdingTax = incomeTaxWithheld + localTaxWithheld; // 8.8%
    const requiresComprehensiveTaxFiling = otherIncomeAmount > 3000000; // 기타소득금액 연 300만 원 초과 시 종소세 합산

    // 부가가치세 (일반과세자 개별 양도 시 10% 발행, 포괄양수도 시 0원)
    const vatAmount = isComprehensiveTransfer ? 0 : roundWon(totalKeyMoney * 0.1);
    const netSellerProceedsAfterWithholding = roundWon(totalKeyMoney - totalWithholdingTax);
    const buyerUpfrontCashNeeded = roundWon(totalKeyMoney + vatAmount); // 양수인은 원천징수분(8.8%)을 세무서 납부, 잔액 양도인 지급 (+부가세)

    // 임대인 권리금 회수 방해 시 법정 손해배상 청구 한도 (상임법 제10조의4 제3항)
    // min(신규임차인이 지급하기로 한 권리금, 임대차 종료 당시 감정평가 권리금)
    const damagesClaimCap = roundWon(Math.min(totalKeyMoney, appraisalKeyMoney));

    // 인테리어·시설투자비 5년(60개월) 정액법 감가상각
    const interiorCost = clampNum(input.interiorCost, 0);
    const interiorUsedMonths = clampNum(input.interiorUsedMonths, 0, 120);
    const usefulLifeMonths = 60;
    const monthlyDepreciation = roundWon(interiorCost / usefulLifeMonths);
    const effectiveDepMonths = Math.min(interiorUsedMonths, usefulLifeMonths);
    const accumulatedDepreciation = roundWon((interiorCost * effectiveDepMonths) / usefulLifeMonths);
    const remainingBookValue = Math.max(0, roundWon(interiorCost - accumulatedDepreciation));

    // 소상공인 희망리턴패키지 점포철거비 지원 시뮬레이션 (전용 평당 20만 원, 최대 400만~600만 원)
    const areaPyeong = clampNum(input.areaPyeong, 0, 500);
    const demolitionSupportBase400 = Math.min(4000000, roundWon(areaPyeong * 200000));
    const demolitionSupportExpanded600 = Math.min(6000000, roundWon(areaPyeong * 200000));

    return {
      floorKeyMoney,
      facilityKeyMoney,
      businessKeyMoney,
      totalKeyMoney,
      appraisalKeyMoney,
      isComprehensiveTransfer,
      deemedExpense60,
      otherIncomeAmount,
      incomeTaxWithheld,
      localTaxWithheld,
      totalWithholdingTax,
      effectiveWithholdingRatePct: totalKeyMoney > 0 ? Number(((totalWithholdingTax / totalKeyMoney) * 100).toFixed(2)) : 0,
      requiresComprehensiveTaxFiling,
      vatAmount,
      netSellerProceedsAfterWithholding,
      buyerUpfrontCashNeeded,
      damagesClaimCap,
      interiorCost,
      interiorUsedMonths,
      usefulLifeMonths,
      monthlyDepreciation,
      accumulatedDepreciation,
      remainingBookValue,
      areaPyeong,
      demolitionSupportBase400,
      demolitionSupportExpanded600,
    };
  }

  /**
   * 3. 상가 중개보수 · 보증금 간주임대료 부가세 · 월 고정비 부담률(Rent-to-Sales) · 5년 누적 비용
   */
  function analyzeBrokerageAndCosts(input) {
    const deposit = clampNum(input.deposit, 0);
    const monthlyRent = clampNum(input.monthlyRent, 0);
    const maintenanceFee = clampNum(input.maintenanceFee, 0);
    const brokerageRatePct = clampNum(
      input.brokerageRatePct !== undefined ? input.brokerageRatePct : 0.9,
      0,
      0.9
    );
    const brokerVatApplicable = input.brokerVatApplicable !== false;
    const deemedInterestRatePct = clampNum(
      input.deemedInterestRatePct !== undefined ? input.deemedInterestRatePct : 3.1,
      0,
      15
    );
    const tenantPaysDeemedVat = Boolean(input.tenantPaysDeemedVat);
    const monthlyRevenue = clampNum(input.monthlyRevenue, 0);

    // 상가 임대차 중개보수 거래금액: 보증금 + 월세*100 (5천만 원 미만이면 보증금 + 월세*70)
    const rawDealAmount = roundWon(deposit + monthlyRent * 100);
    const isUnder50M = rawDealAmount < 50000000;
    const brokerageDealAmount = isUnder50M ? roundWon(deposit + monthlyRent * 70) : rawDealAmount;
    const maxStatutoryBrokerageFee = roundWon(brokerageDealAmount * 0.009);
    const negotiatedBrokerageFee = roundWon(brokerageDealAmount * (brokerageRatePct / 100));
    const brokerageVat = brokerVatApplicable ? roundWon(negotiatedBrokerageFee * 0.1) : 0;
    const totalBrokeragePayable = negotiatedBrokerageFee + brokerageVat;

    // 보증금 간주임대료 부가세 (연간 / 반기 / 월 환산)
    const annualDeemedRent = roundWon(deposit * (deemedInterestRatePct / 100));
    const annualDeemedVat = roundWon(annualDeemedRent * 0.1);
    const halfYearDeemedVat = roundWon(annualDeemedVat / 2);
    const monthlyDeemedVat = roundWon(annualDeemedVat / 12);

    // 월 점포 고정비 (월세 + 관리비 + 월세/관리비 부가세 10% + 임차인 부담 특약 시 간주임대료 부가세)
    const monthlyRentVat = roundWon(monthlyRent * 0.1);
    const monthlyMaintenanceVat = roundWon(maintenanceFee * 0.1);
    const monthlyFixedExVat = roundWon(monthlyRent + maintenanceFee);
    const monthlyFixedIncVat = roundWon(
      monthlyFixedExVat + monthlyRentVat + monthlyMaintenanceVat + (tenantPaysDeemedVat ? monthlyDeemedVat : 0)
    );

    // 임대료 부담률 (Rent-to-Sales Ratio, 공급가액 기준)
    const rentToSalesPct = monthlyRevenue > 0
      ? Number(((monthlyFixedExVat / monthlyRevenue) * 100).toFixed(2))
      : 0;

    let rentBurdenGrade = '안전 (8% 이하)';
    let rentBurdenLevel = 'safe';
    if (monthlyRevenue <= 0) {
      rentBurdenGrade = '매출 미입력';
      rentBurdenLevel = 'neutral';
    } else if (rentToSalesPct > 15) {
      rentBurdenGrade = '위험 (15% 초과 — 고정비 과다)';
      rentBurdenLevel = 'danger';
    } else if (rentToSalesPct > 12) {
      rentBurdenGrade = '주의 (12~15% — 수익성 압박)';
      rentBurdenLevel = 'warn';
    } else if (rentToSalesPct > 8) {
      rentBurdenGrade = '적정 (8~12% — 일반 상권)';
      rentBurdenLevel = 'ok';
    }

    // 1년 / 2년 / 5년 누적 점포 고정비 (공급가액 및 부가세 포함)
    const cost1YExVat = monthlyFixedExVat * 12;
    const cost2YExVat = monthlyFixedExVat * 24;
    const cost5YExVat = monthlyFixedExVat * 60;
    const cost1YIncVat = monthlyFixedIncVat * 12;
    const cost2YIncVat = monthlyFixedIncVat * 24;
    const cost5YIncVat = monthlyFixedIncVat * 60;

    return {
      rawDealAmount,
      isUnder50M,
      brokerageDealAmount,
      brokerageRatePct,
      maxStatutoryBrokerageFee,
      negotiatedBrokerageFee,
      brokerVatApplicable,
      brokerageVat,
      totalBrokeragePayable,
      deemedInterestRatePct,
      annualDeemedRent,
      annualDeemedVat,
      halfYearDeemedVat,
      monthlyDeemedVat,
      tenantPaysDeemedVat,
      monthlyRentVat,
      monthlyMaintenanceVat,
      monthlyFixedExVat,
      monthlyFixedIncVat,
      monthlyRevenue,
      rentToSalesPct,
      rentBurdenGrade,
      rentBurdenLevel,
      cost1YExVat,
      cost2YExVat,
      cost5YExVat,
      cost1YIncVat,
      cost2YIncVat,
      cost5YIncVat,
    };
  }

  /**
   * 4. 실무 문서·내용증명·특약 패키지 생성기
   */
  function generateNoticeDocument(docType, input, protection, keyMoney, costs) {
    const landlord = (input.landlordName || '임대인').trim();
    const tenant = (input.tenantName || '임차인').trim();
    const address = (input.propertyAddress || '임차 목적물 주소').trim();
    const endDate = input.contractEndDate || '2026-12-31';
    const fmt = (n) => Number(n || 0).toLocaleString('ko-KR') + '원';

    if (docType === 'special_clauses') {
      return [
        '[상가건물 임대차계약 필수 특약사항 패키지]',
        `목적물: ${address}`,
        `임대조건: 보증금 ${fmt(protection.deposit)} / 월 차임 ${fmt(protection.monthlyRent)} (부가세 별도) / 관리비 ${fmt(costs.monthlyFixedExVat - protection.monthlyRent)}`,
        '',
        '1. [원상복구 범위 명시] 임차인의 원상복구 의무는 본 계약 체결 당시 인도받은 현황(입주 시 촬영한 사진 기준)을 기준으로 하며, 이전 임차인이 설치한 시설물 및 통상적 사용에 따른 마모·노후화는 원상복구 범위에서 제외한다.',
        '2. [누수·설비 하자 보수] 건물 구조체(외벽·옥상·배관·방수·전기 메인선로 등)의 누수 및 중대한 하자는 임대인의 비용으로 지체 없이 수선하며, 수선 지연으로 영업이 중단된 기간의 차임은 일할 감액한다.',
        `3. [보증금 간주임대료 부가세] 보증금 ${fmt(protection.deposit)}에 대한 간주임대료 부가가치세(연 약 ${fmt(costs.annualDeemedVat)})는 원칙대로 임대인이 부담한다. (임차인 부담으로 합의 시 별도 명시)`,
        '4. [권리금 회수 협조] 임대인은 상가건물 임대차보호법 제10조의4에 따라 임대차기간 만료 6개월 전부터 종료 시까지 임차인이 주선한 신규 임차인과의 계약 체결에 정당한 사유 없이 방해하지 않고 적극 협조한다.',
        '5. [인허가 불가 시 해제] 임차인이 본 목적물에서 영위하고자 하는 업종의 영업신고·인허가가 건축물대장 위반 또는 건물 자체 하자로 불가한 경우, 본 계약은 위약금 없이 해제하고 임대인은 계약금 전액을 즉시 반환한다.',
      ].join('\n');
    }

    if (docType === 'renewal_notice') {
      return [
        '[내용증명] 상가건물 임대차 계약갱신요구권 행사 통지서',
        '',
        `수신인(임대인): ${landlord} 귀하`,
        `발신인(임차인): ${tenant}`,
        `임차 목적물: ${address}`,
        `현재 계약 만료일: ${endDate}`,
        '',
        '1. 발신인은 귀하와 위 임차 목적물에 관하여 보증금 ' + fmt(protection.deposit) + ', 월 차임 ' + fmt(protection.monthlyRent) + '으로 임대차계약을 체결하여 현재까지 성실히 차임을 지급하며 영업하고 있습니다.',
        `2. 상가건물 임대차보호법 제10조 제1항 및 제2항에 따라, 본 통지일 현재 전체 임대차기간은 ${protection.usedYears}년으로 법정 10년 갱신요구권(잔여 ${protection.remainingRenewalYears}년) 행사 대상에 해당합니다.`,
        `3. 이에 계약만료 6개월 전(${protection.renewalNoticeStart || '기한 확인'})부터 1개월 전(${protection.renewalNoticeEnd || '기한 확인'})까지의 법정 통지 기간 내에 본 서면으로 임대차계약의 갱신을 정식으로 요구합니다.`,
        protection.isWithinCap
          ? `4. 본 계약의 환산보증금은 ${fmt(protection.conversionDeposit)}으로 ${protection.region.label} 기준(${fmt(protection.conversionCap)}) 이하이므로, 차임·보증금 증액 시 법정 5% 상한(월세 기준 최대 ${fmt(protection.maxRentAt5Pct)})이 적용됨을 안내드립니다.`
          : `4. 본 계약의 환산보증금은 ${fmt(protection.conversionDeposit)}으로 ${protection.region.label} 기준을 초과하나, 상임법 제10조의 10년 계약갱신요구권은 환산보증금과 무관하게 적용되므로 합리적 조건 협의를 요청드립니다.`,
        '',
        '위와 같이 통지하오니 원만한 계약 갱신 절차를 진행하여 주시기 바랍니다.',
      ].join('\n');
    }

    if (docType === 'rent_cap_objection') {
      return [
        '[내용증명] 법정 5% 초과 차임 증액 거절 및 상한 조정 요청서',
        '',
        `수신인(임대인): ${landlord} 귀하`,
        `발신인(임차인): ${tenant}`,
        `임차 목적물: ${address}`,
        '',
        `1. 귀하께서 요청하신 갱신 임대조건(보증금 ${fmt(protection.proposedDeposit)} / 월세 ${fmt(protection.proposedMonthlyRent)})을 확인하였습니다.`,
        `2. 현재 계약의 환산보증금은 ${fmt(protection.conversionDeposit)}으로 ${protection.region.label} 환산보증금 상한(${fmt(protection.conversionCap)}) 이하에 해당합니다.`,
        `3. 상가건물 임대차보호법 제11조 및 시행령 제4조·제5조에 따라 차임·보증금 증액은 5%를 초과할 수 없으며, 보증금·월세 전환 시 법정 전환율 상한(연 ${protection.statutoryConversionRatePct}%)이 적용됩니다.`,
        `4. 귀하의 제안은 법정 전환율 기준 실효 인상률 ${protection.effectiveIncreasePct}%로 법정 상한(5%)을 초과(월 ${fmt(protection.monthlyExcessOverCap)}, 연 ${fmt(protection.annualExcessOverCap)} 초과)합니다.`,
        `5. 따라서 보증금 ${fmt(protection.proposedDeposit)} 기준 법정 5% 상한 내 최대 월세인 ${fmt(protection.maxRentGivenProposedDeposit)} 이하(또는 기존 보증금 유지 시 최대 월세 ${fmt(protection.maxRentAt5Pct)})로 조정하여 갱신계약을 체결할 것을 정중히 요청드립니다.`,
      ].join('\n');
    }

    // key_money_request
    return [
      '[내용증명] 신규 임차인 주선 및 권리금 회수 협조 요청서',
      '',
      `수신인(임대인): ${landlord} 귀하`,
      `발신인(임차인): ${tenant}`,
      `임차 목적물: ${address}`,
      `계약 만료 예정일: ${endDate}`,
      '',
      '1. 발신인은 임대차기간 종료를 앞두고 상가건물 임대차보호법 제10조의4에 따라 권리금 회수기회를 보장받기 위하여 신규 임차인이 되려는 자를 주선하고자 합니다.',
      `2. 현재 본 점포의 시설·영업·바닥 권리금 합계는 약 ${fmt(keyMoney.totalKeyMoney)}(감정평가 참고액 ${fmt(keyMoney.appraisalKeyMoney)}) 수준이며, 신규 임차인 후보의 보증금·차임 지급 능력 및 업종 정보를 서면으로 제공할 예정입니다.`,
      '3. 귀하께서 신규 임차인과 임대차계약 체결을 진행할 임대조건(보증금·월세·관리비 등)을 회신하여 주시면, 신규 임차인과의 권리금 계약 및 임대차계약 승계가 원활히 이루어질 수 있도록 협조하겠습니다.',
      '4. 상임법 제10조의4에 따라 정당한 사유 없이 신규 임차인과의 계약 체결을 거절하거나 현저히 고액의 차임·보증금을 요구하여 권리금 회수를 방해하는 경우 손해배상 책임이 발생할 수 있으므로, 원만한 협의를 정중히 요청드립니다.',
    ].join('\n');
  }

  function runFullSimulation(rawInput) {
    const input = Object.assign({}, PRESETS.seoul_cafe, rawInput || {});
    const protection = analyzeLeaseProtection(input);
    const keyMoney = analyzeKeyMoneyAndInterior(input);
    const costs = analyzeBrokerageAndCosts(input);
    return {
      input,
      protection,
      keyMoney,
      costs,
    };
  }

  function buildSummaryCsv(sim) {
    const p = sim.protection;
    const k = sim.keyMoney;
    const c = sim.costs;
    const rows = [
      ['구분', '항목', '값', '비고'],
      ['환산보증금', '지역 기준', p.region.label, `법정 상한 ${p.conversionCap.toLocaleString('ko-KR')}원`],
      ['환산보증금', '현재 환산보증금', p.conversionDeposit, p.isWithinCap ? '상한 이내 (5% 상한 적용)' : '상한 초과 (5% 상한 미적용)'],
      ['증액상한', '법정 전환율 상한(%)', p.statutoryConversionRatePct, `min(12%, 기준금리×4.5)`],
      ['증액상한', '5% 상한 최대 월세(제안 보증금 기준)', p.maxRentGivenProposedDeposit, p.exceeds5PctCap ? `월 ${p.monthlyExcessOverCap.toLocaleString('ko-KR')}원 초과` : '법정 상한 이내'],
      ['갱신권', '10년 갱신권 잔여기간(년)', p.remainingRenewalYears, `통지기간 ${p.renewalNoticeStart} ~ ${p.renewalNoticeEnd}`],
      ['소액임차인', '최우선변제 가능액', p.topPriorityAmount, p.isSmallTenant ? '소액임차인 해당' : '기준 초과'],
      ['권리금', '총 권리금', k.totalKeyMoney, `기타소득 원천징수(8.8%) ${k.totalWithholdingTax.toLocaleString('ko-KR')}원`],
      ['권리금', '양도인 실수령액(원천징수 후)', k.netSellerProceedsAfterWithholding, k.requiresComprehensiveTaxFiling ? '5월 종소세 합산신고 대상' : '분리과세 선택 가능'],
      ['권리금', '권리금 부가가치세(10%)', k.vatAmount, k.isComprehensiveTransfer ? '포괄양수도 면제' : '세금계산서 발행'],
      ['인테리어', '5년 감가상각 미상각 잔액', k.remainingBookValue, `월 상각액 ${k.monthlyDepreciation.toLocaleString('ko-KR')}원`],
      ['중개보수', '중개보수 총액(부가세 포함)', c.totalBrokeragePayable, `요율 ${c.brokerageRatePct}% (상한 0.9%)`],
      ['간주임대료', '연간 보증금 간주임대료 부가세', c.annualDeemedVat, `이자율 ${c.deemedInterestRatePct}%`],
      ['고정비', '월 고정비(공급가액)', c.monthlyFixedExVat, `매출 대비 ${c.rentToSalesPct}% (${c.rentBurdenGrade})`],
      ['고정비', '월 고정비(부가세 포함)', c.monthlyFixedIncVat, `5년 누적 ${c.cost5YIncVat.toLocaleString('ko-KR')}원`],
    ];
    return '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  }

  return {
    REGIONS,
    PRESETS,
    addMonthsISO,
    analyzeLeaseProtection,
    analyzeKeyMoneyAndInterior,
    analyzeBrokerageAndCosts,
    generateNoticeDocument,
    runFullSimulation,
    buildSummaryCsv,
  };
});
