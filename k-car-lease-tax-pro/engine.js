(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KCarTaxEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const VEHICLE_TYPES = {
    passenger_ice: {
      label: '일반 승용 (가솔린·디젤)',
      acqRate: 0.07,
      acqExemptionCap: 0,
      vatEligible: false,
      isEv: false,
      isCargo: false
    },
    passenger_hev: {
      label: '하이브리드 승용 (HEV)',
      acqRate: 0.07,
      acqExemptionCap: 400000,
      vatEligible: false,
      isEv: false,
      isCargo: false
    },
    passenger_ev: {
      label: '전기·수소 승용 (EV/FCEV)',
      acqRate: 0.07,
      acqExemptionCap: 1400000,
      vatEligible: false,
      isEv: true,
      isCargo: false
    },
    compact_car: {
      label: '경차 (1,000cc 이하)',
      acqRate: 0.04,
      acqExemptionCap: 750000,
      vatEligible: true,
      isEv: false,
      isCargo: false
    },
    van_9plus: {
      label: '9~10인승 승합 (카니발 등)',
      acqRate: 0.07,
      acqExemptionCap: 0,
      vatEligible: true,
      isEv: false,
      isCargo: false
    },
    cargo_van: {
      label: '화물차·11인승 이상 승합',
      acqRate: 0.05,
      acqExemptionCap: 0,
      vatEligible: true,
      isEv: false,
      isCargo: true
    }
  };

  function toNum(v, fallback = 0) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function roundWon(v) {
    return Math.round(toNum(v, 0));
  }

  /**
   * 1. 2026 한국 취득세 + 공채할인 + 연간 자동차세 계산
   * 취득세 과세표준 = 차량가액(VAT포함) / 1.1 (공급가액)
   */
  function calcVehicleTaxes(input) {
    const vehiclePrice = Math.max(0, toNum(input.vehiclePrice, 45000000));
    const vehicleType = VEHICLE_TYPES[input.vehicleType] ? input.vehicleType : 'passenger_ice';
    const meta = VEHICLE_TYPES[vehicleType];
    const displacementCc = Math.max(0, toNum(input.displacementCc, 1998));
    const bondDiscountRate = Math.max(0, toNum(input.bondDiscountRate, 0.012)); // 지역별 평균 공채할인 실부담률 약 1.2%
    const carAgeYear = Math.max(1, Math.floor(toNum(input.carAgeYear, 1)));
    const annualPrepay = Boolean(input.annualPrepay); // 1월 연납 공제 (~4.58%)

    const supplyPrice = vehiclePrice / 1.1;
    const rawAcqTax = Math.floor(supplyPrice * meta.acqRate);
    const acqExemption = Math.min(rawAcqTax, meta.acqExemptionCap);
    const acquisitionTax = Math.max(0, rawAcqTax - acqExemption);
    const bondDiscount = roundWon(supplyPrice * bondDiscountRate);
    const registrationTotal = acquisitionTax + bondDiscount;

    // 자동차세 (비영업용 승용 / 전기차 / 화물차)
    let annualBaseAutoTax = 0;
    let annualEduTax = 0;
    let ageDiscountRate = 0;

    if (meta.isCargo) {
      annualBaseAutoTax = 28500;
      annualEduTax = 0;
    } else if (meta.isEv) {
      annualBaseAutoTax = 100000;
      annualEduTax = 30000;
    } else {
      let perCc = 200;
      if (displacementCc <= 1000) perCc = 80;
      else if (displacementCc <= 1600) perCc = 140;
      const ageDiscountPct = carAgeYear <= 2 ? 0 : Math.min(50, (carAgeYear - 2) * 5);
      ageDiscountRate = ageDiscountPct / 100;
      annualBaseAutoTax = Math.floor((displacementCc * perCc * (100 - ageDiscountPct)) / 100);
      annualEduTax = Math.floor(annualBaseAutoTax * 0.3);
    }

    const annualAutoTaxBeforePrepay = annualBaseAutoTax + annualEduTax;
    // 1월 연납 시 2~12월분(11/12)의 5% 공제 = 연 4.5833% 할인
    const prepayDiscount = annualPrepay ? Math.floor(annualAutoTaxBeforePrepay * (11 / 12) * 0.05) : 0;
    const annualAutoTax = Math.max(0, annualAutoTaxBeforePrepay - prepayDiscount);

    return {
      vehicleType,
      vehicleTypeLabel: meta.label,
      vehiclePrice,
      supplyPrice: roundWon(supplyPrice),
      rawAcqTax,
      acqExemption,
      acquisitionTax,
      bondDiscount,
      registrationTotal,
      ageDiscountRate,
      annualBaseAutoTax,
      annualEduTax,
      annualAutoTaxBeforePrepay,
      prepayDiscount,
      annualAutoTax,
      vatEligibleByVehicle: meta.vatEligible
    };
  }

  /**
   * 다년(N년) 누적 자동차세 합계 (차령 경감 3년차부터 연 5% 반영)
   */
  function calcMultiYearAutoTax(input, years) {
    const yCount = Math.max(1, Math.ceil(toNum(years, 4)));
    let total = 0;
    for (let y = 1; y <= yCount; y++) {
      total += calcVehicleTaxes(Object.assign({}, input, { carAgeYear: y })).annualAutoTax;
    }
    return total;
  }

  /**
   * 월 원리금균등 할부금 계산 (PMT)
   */
  function calcMonthlyPmt(principal, annualRatePct, months) {
    const p = Math.max(0, toNum(principal, 0));
    const n = Math.max(1, Math.floor(toNum(months, 48)));
    const r = Math.max(0, toNum(annualRatePct, 0)) / 100 / 12;
    if (p === 0) return 0;
    if (r === 0) return p / n;
    const factor = Math.pow(1 + r, n);
    return (p * r * factor) / (factor - 1);
  }

  /**
   * 2. 2026 법인·개인사업자 업무용 승용차 비용처리 & 절세 한도 계산기
   * - 감가상각비(또는 임차료 감가상각 상당액) 연 800만 원 한도, 초과분 이월공제
   * - 운행기록부 미작성 시 총 비용 연 1,500만 원 한도 (업무사용비율 = min(1, 1500만 / 총비용))
   * - 운행기록부 작성 시 업무사용비율(%) 적용
   * - 법인 8,000만 원 이상 연두색 번호판 / 전용보험 가입 의무 체크
   */
  function calcBusinessCarTax(input) {
    const entityType = input.entityType === 'sole' ? 'sole' : 'corp';
    const vehicleType = VEHICLE_TYPES[input.vehicleType] ? input.vehicleType : 'passenger_ice';
    const meta = VEHICLE_TYPES[vehicleType];
    const isCommercial = Boolean(input.isCommercial);
    const vehiclePrice = Math.max(0, toNum(input.vehiclePrice, 55000000));
    const acquisitionMode = input.acquisitionMode || 'purchase'; // purchase | lease | rent

    // 연간 감가상각비 또는 임차료 중 감가상각비 상당액
    // 자가구매(현금/할부): 5년 정액법 (차량가액 / 5)
    // 리스: 연간 리스료에서 보험/자동차세/유지비 제외(약 93%)
    // 장기렌트: 연간 렌트료의 70%
    let annualDepreciation = Math.max(0, toNum(input.annualDepreciation, 0));
    const annualLeaseOrRentFee = Math.max(0, toNum(input.annualLeaseOrRentFee, 0));
    let annualOperatingCost = Math.max(0, toNum(input.annualOperatingCost, 4800000));

    if (acquisitionMode === 'purchase' && annualDepreciation === 0) {
      annualDepreciation = roundWon(vehiclePrice / 5);
    } else if (acquisitionMode === 'lease') {
      const leaseDepPortion = roundWon(annualLeaseOrRentFee * 0.93);
      const leaseMaintPortion = Math.max(0, annualLeaseOrRentFee - leaseDepPortion);
      annualDepreciation = leaseDepPortion;
      annualOperatingCost += leaseMaintPortion;
    } else if (acquisitionMode === 'rent') {
      const rentDepPortion = roundWon(annualLeaseOrRentFee * 0.70);
      const rentMaintPortion = Math.max(0, annualLeaseOrRentFee - rentDepPortion);
      annualDepreciation = rentDepPortion;
      annualOperatingCost += rentMaintPortion;
    }

    const totalCarExpense = annualDepreciation + annualOperatingCost;
    const hasDrivingLog = Boolean(input.hasDrivingLog);
    const hasBizInsurance = input.hasBizInsurance !== false; // default true
    const isSoleDoubleEntryExtraCar = Boolean(input.isSoleDoubleEntryExtraCar);
    const marginalTaxRatePct = Math.max(0, Math.min(60, toNum(input.marginalTaxRatePct, entityType === 'corp' ? 20.9 : 26.4)));

    // 전용보험 미가입 패널티
    let insuranceFactor = 1.0;
    let insuranceWarning = '';
    if (!hasBizInsurance) {
      if (entityType === 'corp') {
        insuranceFactor = 0.0;
        insuranceWarning = '법인은 임직원 전용 자동차보험 미가입 시 업무용 승용차 관련 비용 전액(100%)이 손금불산입됩니다.';
      } else if (isSoleDoubleEntryExtraCar) {
        insuranceFactor = 0.5;
        insuranceWarning = '성실신고확인대상자·전문직·복식부기의무자(2대 이상 추가차량)는 업무전용보험 미가입 시 비용의 50%만 인정됩니다.';
      }
    }

    // 업무사용비율 산정
    let effectiveBizRatio = 1.0;
    if (totalCarExpense === 0) {
      effectiveBizRatio = 0;
    } else if (hasDrivingLog) {
      effectiveBizRatio = Math.max(0, Math.min(1, toNum(input.businessUseRatioPct, 85) / 100));
    } else {
      effectiveBizRatio = Math.min(1, 15000000 / totalCarExpense);
    }

    const businessDepreciation = roundWon(annualDepreciation * effectiveBizRatio * insuranceFactor);
    const businessOperating = roundWon(annualOperatingCost * effectiveBizRatio * insuranceFactor);

    // 감가상각비(상당액) 연 800만 원 한도
    const DEP_CAP = 8000000;
    const deductibleDepreciation = Math.min(businessDepreciation, DEP_CAP);
    const carryoverDepreciation = Math.max(0, businessDepreciation - DEP_CAP);
    const deductibleOperating = businessOperating;
    const totalDeductible = deductibleDepreciation + deductibleOperating;
    const disallowedPersonal = Math.max(0, totalCarExpense - (businessDepreciation + businessOperating));

    // 부가세 매입세액공제 (경차/9인승+/화물/영업용)
    const vatCreditEligible = meta.vatEligible || isCommercial;
    const annualVatCredit = vatCreditEligible ? roundWon((totalCarExpense / 1.1) * 0.1 * effectiveBizRatio) : 0;

    // 소득세/법인세 절세액
    const incomeOrCorpTaxSaving = roundWon(totalDeductible * (marginalTaxRatePct / 100));
    const totalAnnualTaxSaving = incomeOrCorpTaxSaving + annualVatCredit;
    const afterTaxAnnualCost = Math.max(0, totalCarExpense - totalAnnualTaxSaving);

    // 연두색 번호판 판정 (2024년 1월 이후 법인 8,000만 원 이상)
    const greenPlateRequired = entityType === 'corp' && vehiclePrice >= 80000000 && !meta.isCargo;

    return {
      entityType,
      acquisitionMode,
      vehicleType,
      vehiclePrice,
      annualDepreciation,
      annualOperatingCost,
      totalCarExpense,
      hasDrivingLog,
      hasBizInsurance,
      insuranceFactor,
      insuranceWarning,
      effectiveBizRatioPct: Math.round(effectiveBizRatio * 1000) / 10,
      deductibleDepreciation,
      carryoverDepreciation,
      deductibleOperating,
      totalDeductible,
      disallowedPersonal,
      vatCreditEligible,
      annualVatCredit,
      marginalTaxRatePct,
      incomeOrCorpTaxSaving,
      totalAnnualTaxSaving,
      afterTaxAnnualCost,
      greenPlateRequired
    };
  }

  /**
   * 3. 구매방식 4종 총비용(TCO) 비교: 현금 일시불 vs 할부 vs 운용리스 vs 장기렌트
   */
  function compareAcquisitionModes(input) {
    const vehiclePrice = Math.max(5000000, toNum(input.vehiclePrice, 48000000));
    const termMonths = Math.max(12, Math.min(72, Math.floor(toNum(input.termMonths, 48))));
    const years = termMonths / 12;
    const downPayment = Math.max(0, Math.min(vehiclePrice * 0.8, toNum(input.downPayment, 10000000)));
    const residualRatePct = Math.max(10, Math.min(75, toNum(input.residualRatePct, 48)));
    const residualValue = roundWon(vehiclePrice * (residualRatePct / 100));

    const installmentAprPct = Math.max(0, toNum(input.installmentAprPct, 5.2));
    const leaseAprPct = Math.max(0, toNum(input.leaseAprPct, 5.9));
    const rentMarginPct = Math.max(0, toNum(input.rentMarginPct, 6.8));
    const opportunityRatePct = Math.max(0, toNum(input.opportunityRatePct, 3.5));

    const annualInsurance = Math.max(0, toNum(input.annualInsurance, 1100000));
    const annualMaintenance = Math.max(0, toNum(input.annualMaintenance, 600000));
    const isBusiness = Boolean(input.isBusiness);
    const entityType = input.entityType === 'sole' ? 'sole' : 'corp';
    const marginalTaxRatePct = Math.max(0, toNum(input.marginalTaxRatePct, 20.9));
    const hasDrivingLog = Boolean(input.hasDrivingLog);
    const businessUseRatioPct = Math.max(0, Math.min(100, toNum(input.businessUseRatioPct, 85)));

    const taxInfo = calcVehicleTaxes(input);
    const totalAutoTax = calcMultiYearAutoTax(input, years);
    const totalInsurance = roundWon(annualInsurance * years);
    const totalMaintenance = roundWon(annualMaintenance * years);

    // (1) 현금 일시불
    const cashOpportunityCost = roundWon((vehiclePrice + taxInfo.registrationTotal) * (opportunityRatePct / 100) * years);
    const cashTotalOutflow = vehiclePrice + taxInfo.registrationTotal + totalInsurance + totalAutoTax + totalMaintenance;
    const cashGrossTco = cashTotalOutflow - residualValue + cashOpportunityCost;

    // (2) 신차 할부
    const loanPrincipal = Math.max(0, vehiclePrice - downPayment);
    const installmentMonthly = roundWon(calcMonthlyPmt(loanPrincipal, installmentAprPct, termMonths));
    const installmentTotalInterest = Math.max(0, installmentMonthly * termMonths - loanPrincipal);
    const installmentTotalOutflow = downPayment + (installmentMonthly * termMonths) + taxInfo.registrationTotal + totalInsurance + totalAutoTax + totalMaintenance;
    const installmentGrossTco = installmentTotalOutflow - residualValue;

    // (3) 운용리스 (반납 기준, 보증금/선납금 반영 표준 리스료 산식)
    const leaseCapCost = Math.max(0, vehiclePrice + taxInfo.registrationTotal - downPayment);
    const leaseMonthlyDep = (leaseCapCost - residualValue) / termMonths;
    const leaseMonthlyFin = (leaseCapCost + residualValue) * (leaseAprPct / 100 / 12 / 2);
    const leaseMonthlyOverride = toNum(input.customLeaseMonthly, 0);
    const leaseMonthly = leaseMonthlyOverride > 0 ? roundWon(leaseMonthlyOverride) : Math.max(0, roundWon(leaseMonthlyDep + leaseMonthlyFin));
    const leaseTotalOutflow = downPayment + (leaseMonthly * termMonths) + totalInsurance + totalAutoTax + totalMaintenance;
    const leaseGrossTco = leaseTotalOutflow; // 반납 기준 잔가 미회수

    // (4) 장기렌트 (보험·자동차세·기본정비 포함, 취득세 렌트사 부담, 건보료 재산 미반영)
    const rentCapCost = Math.max(0, vehiclePrice * 0.96 - downPayment); // 렌트사 특판할인 약 4% 반영
    const rentMonthlyDep = (rentCapCost - residualValue) / termMonths;
    const rentMonthlyFin = (rentCapCost + residualValue) * (rentMarginPct / 100 / 12 / 2);
    const rentMonthlyBundled = (annualInsurance * 0.85 + taxInfo.annualAutoTax * 0.75 + annualMaintenance * 0.7) / 12;
    const rentMonthlyOverride = toNum(input.customRentMonthly, 0);
    const rentMonthly = rentMonthlyOverride > 0 ? roundWon(rentMonthlyOverride) : Math.max(0, roundWon(rentMonthlyDep + rentMonthlyFin + rentMonthlyBundled));
    const rentTotalOutflow = downPayment + (rentMonthly * termMonths);
    const rentGrossTco = rentTotalOutflow;

    // 사업자 절세 효과 계산 (기간 전체)
    function calcPeriodTaxSaving(mode, annualFee) {
      if (!isBusiness) return 0;
      const res = calcBusinessCarTax({
        entityType,
        vehicleType: input.vehicleType,
        vehiclePrice,
        acquisitionMode: mode,
        annualDepreciation: mode === 'purchase' ? roundWon(vehiclePrice / 5) : 0,
        annualLeaseOrRentFee: annualFee,
        annualOperatingCost: mode === 'rent' ? 0 : (annualInsurance + taxInfo.annualAutoTax + annualMaintenance),
        hasDrivingLog,
        businessUseRatioPct,
        marginalTaxRatePct,
        hasBizInsurance: true
      });
      return roundWon(res.totalAnnualTaxSaving * years);
    }

    const cashTaxSaving = calcPeriodTaxSaving('purchase', 0);
    const instTaxSaving = calcPeriodTaxSaving('purchase', 0);
    const leaseTaxSaving = calcPeriodTaxSaving('lease', leaseMonthly * 12 + downPayment / years);
    const rentTaxSaving = calcPeriodTaxSaving('rent', rentMonthly * 12 + downPayment / years);

    const modes = [
      {
        id: 'cash',
        name: '현금 일시불',
        monthlyPayment: 0,
        upfront: vehiclePrice + taxInfo.registrationTotal,
        totalOutflow: cashTotalOutflow,
        resaleCredit: residualValue,
        opportunityCost: cashOpportunityCost,
        grossTco: cashGrossTco,
        taxSaving: cashTaxSaving,
        netTco: cashGrossTco - cashTaxSaving,
        monthlyNetTco: roundWon((cashGrossTco - cashTaxSaving) / termMonths),
        note: '이자 0원 · 매각 시 잔가 회수 · 초기 목돈 기회비용 반영'
      },
      {
        id: 'installment',
        name: '신차 할부',
        monthlyPayment: installmentMonthly,
        upfront: downPayment + taxInfo.registrationTotal,
        totalOutflow: installmentTotalOutflow,
        resaleCredit: residualValue,
        interestCost: installmentTotalInterest,
        grossTco: installmentGrossTco,
        taxSaving: instTaxSaving,
        netTco: installmentGrossTco - instTaxSaving,
        monthlyNetTco: roundWon((installmentGrossTco - instTaxSaving) / termMonths),
        note: `연 ${installmentAprPct}% 원리금균등 · 총이자 ${installmentTotalInterest.toLocaleString()}원`
      },
      {
        id: 'lease',
        name: '운용리스 (반납)',
        monthlyPayment: leaseMonthly,
        upfront: downPayment,
        totalOutflow: leaseTotalOutflow,
        resaleCredit: 0,
        grossTco: leaseGrossTco,
        taxSaving: leaseTaxSaving,
        netTco: leaseGrossTco - leaseTaxSaving,
        monthlyNetTco: roundWon((leaseGrossTco - leaseTaxSaving) / termMonths),
        note: '일반 번호판 · 초기 취득세 부담 분산 · 개인 보험경력 유지'
      },
      {
        id: 'rent',
        name: '장기렌트 (반납)',
        monthlyPayment: rentMonthly,
        upfront: downPayment,
        totalOutflow: rentTotalOutflow,
        resaleCredit: 0,
        grossTco: rentGrossTco,
        taxSaving: rentTaxSaving,
        netTco: rentGrossTco - rentTaxSaving,
        monthlyNetTco: roundWon((rentGrossTco - rentTaxSaving) / termMonths),
        note: '보험·자동차세·정비 포함 · 지역건보 재산점수 미반영 · 하/허/호 번호판'
      }
    ];

    const sorted = modes.slice().sort((a, b) => a.netTco - b.netTco);
    const best = sorted[0];
    const worst = sorted[sorted.length - 1];

    return {
      termMonths,
      years,
      residualValue,
      taxInfo,
      modes,
      bestModeId: best.id,
      bestModeName: best.name,
      maxSpread: Math.max(0, worst.netTco - best.netTco)
    };
  }

  /**
   * 4. 내연기관(ICE) vs 하이브리드(HEV) vs 전기차(EV) N년 유지비 & 손익분기 시뮬레이터
   */
  function comparePowertrains(input) {
    const annualKm = Math.max(1000, toNum(input.annualKm, 15000));
    const years = Math.max(1, Math.min(15, Math.floor(toNum(input.years, 5))));

    const icePrice = Math.max(0, toNum(input.icePrice, 38000000));
    const iceCc = Math.max(0, toNum(input.iceCc, 1998));
    const iceEff = Math.max(1, toNum(input.iceEff, 11.5)); // km/L
    const fuelPrice = Math.max(100, toNum(input.fuelPrice, 1680)); // 원/L

    const hevPrice = Math.max(0, toNum(input.hevPrice, 43000000));
    const hevCc = Math.max(0, toNum(input.hevCc, 1598));
    const hevEff = Math.max(1, toNum(input.hevEff, 17.5)); // km/L

    const evPrice = Math.max(0, toNum(input.evPrice, 51000000));
    const evSubsidy = Math.max(0, toNum(input.evSubsidy, 7500000));
    const evEff = Math.max(1, toNum(input.evEff, 5.2)); // km/kWh
    const kwhPrice = Math.max(50, toNum(input.kwhPrice, 330)); // 원/kWh

    function buildRow(id, label, vehicleType, price, subsidy, cc, eff, unitPrice, annualMaint) {
      const tx = calcVehicleTaxes({ vehiclePrice: price, vehicleType, displacementCc: cc, bondDiscountRate: 0.012 });
      const totalAutoTax = calcMultiYearAutoTax({ vehiclePrice: price, vehicleType, displacementCc: cc }, years);
      const annualEnergy = roundWon((annualKm / eff) * unitPrice);
      const totalEnergy = annualEnergy * years;
      const totalMaint = annualMaint * years;
      const netInitial = Math.max(0, price - subsidy) + tx.registrationTotal;
      const totalCost = netInitial + totalEnergy + totalAutoTax + totalMaint;
      return {
        id,
        label,
        price,
        subsidy,
        registrationTotal: tx.registrationTotal,
        netInitial,
        annualEnergy,
        annualAutoTaxYear1: tx.annualAutoTax,
        annualMaint,
        annualRunning: annualEnergy + roundWon(totalAutoTax / years) + annualMaint,
        totalEnergy,
        totalAutoTax,
        totalMaint,
        totalCost
      };
    }

    const ice = buildRow('ice', '내연기관 (가솔린)', 'passenger_ice', icePrice, 0, iceCc, iceEff, fuelPrice, 750000);
    const hev = buildRow('hev', '하이브리드 (HEV)', 'passenger_hev', hevPrice, 0, hevCc, hevEff, fuelPrice, 650000);
    const ev = buildRow('ev', '전기차 (EV)', 'passenger_ev', evPrice, evSubsidy, 0, evEff, kwhPrice, 400000);

    function calcBreakEven(challenger, baseline) {
      const initialDiff = challenger.netInitial - baseline.netInitial;
      const annualSaving = baseline.annualRunning - challenger.annualRunning;
      if (initialDiff <= 0 && annualSaving >= 0) return 0; // 즉시 유리
      if (annualSaving <= 0) return null; // 회수 불가
      return Math.round((initialDiff / annualSaving) * 10) / 10;
    }

    const rows = [ice, hev, ev];
    const best = rows.slice().sort((a, b) => a.totalCost - b.totalCost)[0];

    return {
      annualKm,
      years,
      rows,
      bestId: best.id,
      bestLabel: best.label,
      hevBreakEvenYears: calcBreakEven(hev, ice),
      evBreakEvenYears: calcBreakEven(ev, ice)
    };
  }

  /**
   * 5. 국세청 표준 업무용승용차 운행기록부 집계 & CSV 생성
   */
  function buildDrivingLogSummary(entries) {
    const list = Array.isArray(entries) ? entries : [];
    let totalKm = 0;
    let commuteKm = 0;
    let generalBizKm = 0;
    let personalKm = 0;

    const normalized = list.map((row, idx) => {
      const startOdo = Math.max(0, toNum(row.startOdo, 0));
      const endOdo = Math.max(startOdo, toNum(row.endOdo, startOdo));
      const tripKm = endOdo - startOdo;
      const purpose = row.purpose === 'commute' || row.purpose === 'personal' ? row.purpose : 'business';

      totalKm += tripKm;
      if (purpose === 'commute') commuteKm += tripKm;
      else if (purpose === 'business') generalBizKm += tripKm;
      else personalKm += tripKm;

      return {
        index: idx + 1,
        date: String(row.date || ''),
        dept: String(row.dept || ''),
        driver: String(row.driver || ''),
        startOdo,
        endOdo,
        tripKm,
        purpose,
        commuteKm: purpose === 'commute' ? tripKm : 0,
        generalBizKm: purpose === 'business' ? tripKm : 0,
        personalKm: purpose === 'personal' ? tripKm : 0,
        note: String(row.note || '')
      };
    });

    const businessKm = commuteKm + generalBizKm;
    const businessUseRatioPct = totalKm > 0 ? Math.round((businessKm / totalKm) * 1000) / 10 : 0;

    return {
      rows: normalized,
      totalKm,
      commuteKm,
      generalBizKm,
      businessKm,
      personalKm,
      businessUseRatioPct
    };
  }

  function escapeCsvCell(v) {
    const s = String(v == null ? '' : v);
    if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function exportDrivingLogCsv(meta, entries) {
    const summary = buildDrivingLogSummary(entries);
    const carModel = (meta && meta.carModel) || '업무용 승용차';
    const plateNumber = (meta && meta.plateNumber) || '123가4567';
    const lines = [
      ['국세청 표준 업무용승용차 운행기록부', '차종: ' + carModel, '차량번호: ' + plateNumber, '업무사용비율: ' + summary.businessUseRatioPct + '%'].map(escapeCsvCell).join(','),
      ['사용일자', '부서', '성명', '주행전 계기판(km)', '주행후 계기판(km)', '주행거리(km)', '출퇴근용(km)', '일반업무용(km)', '비업무용(km)', '비고(방문처/목적)'].map(escapeCsvCell).join(',')
    ];

    summary.rows.forEach((r) => {
      lines.push([
        r.date, r.dept, r.driver, r.startOdo, r.endOdo, r.tripKm,
        r.commuteKm, r.generalBizKm, r.personalKm, r.note
      ].map(escapeCsvCell).join(','));
    });

    lines.push([
      '합계', '', '', '', '', summary.totalKm,
      summary.commuteKm, summary.generalBizKm, summary.personalKm,
      '업무사용거리 ' + summary.businessKm + 'km (' + summary.businessUseRatioPct + '%)'
    ].map(escapeCsvCell).join(','));

    return '\uFEFF' + lines.join('\r\n');
  }

  return {
    VEHICLE_TYPES,
    calcVehicleTaxes,
    calcMultiYearAutoTax,
    calcMonthlyPmt,
    calcBusinessCarTax,
    compareAcquisitionModes,
    comparePowertrains,
    buildDrivingLogSummary,
    exportDrivingLogCsv
  };
}));
