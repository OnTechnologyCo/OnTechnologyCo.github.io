/**
 * K-Interior & Remodeling Quote Pro v1.0 — Core Calculation Engine
 * 100% client-side, zero dependencies, UMD (Browser + Node.js)
 *
 * Modules:
 * 1. Trade BOM & Quote Verification (평당 단가·공종별 벤치마크·기업이윤/공과잡비·자본적지출 자동 태깅)
 * 2. Cash 10% Discount vs Tax Invoice & Capital Gains Tax Deduction (현금할인 vs 양도세 필요경비 / 사업자 매입세액공제·감가상각)
 * 3. Milestone Payment Safety, Warranty Deposit & Delay Penalty (기성금 리스크·하자보수보증금·지체상금)
 * 4. Commercial Interior Depreciation, Restoration Reserve & Payback ROI (5년 감가상각·원상복구·투자회수)
 * 5. Legal & Practical Document Generator (표준 도급계약 특약·증빙요청서·지체상금 통지서·하자보수 청구서)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KInteriorEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PYEONG_TO_SQM = 3.305785;

  // 2026 한국 양도소득세·종합소득세 기본 누진세율표 (과세표준 기준, 원)
  var INCOME_TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0 },
    { limit: 50000000, rate: 0.15, deduction: 1260000 },
    { limit: 88000000, rate: 0.24, deduction: 5760000 },
    { limit: 150000000, rate: 0.35, deduction: 15440000 },
    { limit: 300000000, rate: 0.38, deduction: 19940000 },
    { limit: 500000000, rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity, rate: 0.45, deduction: 65940000 }
  ];

  // 시공 등급 배수
  var GRADE_MULTIPLIERS = {
    budget: { label: '실속형 (가성비)', mult: 0.80 },
    standard: { label: '표준형 (중급)', mult: 1.00 },
    premium: { label: '하이엔드 (고급)', mult: 1.38 }
  };

  // 12개 표준 공종 마스터 (자본적 지출 여부 = 국세청 양도소득세 필요경비 인정 기준)
  var TRADE_CATALOG = [
    {
      id: 'demolition',
      name: '철거 · 폐기물 · 보양',
      capitalExp: false,
      capitalNote: '단순 철거는 원칙적 불인정 (단, 발코니 확장·구조변경 수반 철거는 일부 인정)',
      warrantyYears: 0,
      basePerPyeong: { apt_full: 140000, apt_part: 70000, cafe: 200000, food: 220000, office: 90000, studio: 60000 }
    },
    {
      id: 'plumbing',
      name: '설비 · 방수 · 배관 · 보일러',
      capitalExp: true,
      capitalNote: '자본적 지출 인정 (난방/급수 배관 교체, 보일러 교체, 방수공사)',
      warrantyYears: 3,
      basePerPyeong: { apt_full: 160000, apt_part: 40000, cafe: 320000, food: 420000, office: 50000, studio: 50000 }
    },
    {
      id: 'window',
      name: '샷시 · 창호 · 발코니 확장',
      capitalExp: true,
      capitalNote: '자본적 지출 인정 (외부/내부 샷시 교체, 발코니 확장공사)',
      warrantyYears: 2,
      basePerPyeong: { apt_full: 340000, apt_part: 0, cafe: 220000, food: 180000, office: 120000, studio: 0 }
    },
    {
      id: 'electrical',
      name: '전기 · 조명 · 통신 · 승압',
      capitalExp: false,
      capitalNote: '단순 조명·콘센트 교체 불인정 (단, 상가 전기승압·분전반 신설은 사업자 자산)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 140000, apt_part: 90000, cafe: 300000, food: 280000, office: 220000, studio: 80000 }
    },
    {
      id: 'carpentry',
      name: '목공 · 단열 · 가벽 · 도어',
      capitalExp: false,
      capitalNote: '단순 몰딩·문 교체 불인정 (단, 외벽 단열/결로 구조공사는 자본적 지출 가능)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 240000, apt_part: 110000, cafe: 480000, food: 350000, office: 320000, studio: 70000 }
    },
    {
      id: 'tile',
      name: '타일 · 석재 · 줄눈',
      capitalExp: false,
      capitalNote: '수익적 지출 (단순 타일 교체 불인정)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 150000, apt_part: 110000, cafe: 240000, food: 240000, office: 60000, studio: 80000 }
    },
    {
      id: 'wallpaper',
      name: '도배 · 페인트 · 도장',
      capitalExp: false,
      capitalNote: '수익적 지출 (벽지·도장 양도세 불인정)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 120000, apt_part: 110000, cafe: 160000, food: 120000, office: 120000, studio: 95000 }
    },
    {
      id: 'flooring',
      name: '바닥 · 강마루 · 장판 · 에폭시',
      capitalExp: false,
      capitalNote: '수익적 지출 (마루·장판 교체 양도세 불인정)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 160000, apt_part: 130000, cafe: 170000, food: 160000, office: 150000, studio: 90000 }
    },
    {
      id: 'film',
      name: '인테리어 필름 · 시트지',
      capitalExp: false,
      capitalNote: '수익적 지출 (필름 리폼 양도세 불인정)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 75000, apt_part: 75000, cafe: 60000, food: 40000, office: 50000, studio: 60000 }
    },
    {
      id: 'kitchen',
      name: '주방 · 싱크대 · 붙박이 가구',
      capitalExp: false,
      capitalNote: '싱크대·일반 가구 불인정 (단, 벽체 매립형 붙박이장 일부 사례 주의)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 185000, apt_part: 120000, cafe: 200000, food: 260000, office: 80000, studio: 110000 }
    },
    {
      id: 'bath',
      name: '욕실 · 위생도기 · 악세사리',
      capitalExp: false,
      capitalNote: '수익적 지출 (양변기·세면대·욕실 리모델링 단순교체 불인정)',
      warrantyYears: 1,
      basePerPyeong: { apt_full: 155000, apt_part: 140000, cafe: 110000, food: 120000, office: 40000, studio: 120000 }
    },
    {
      id: 'hvac',
      name: '시스템에어컨 · 덕트 · 간판 · 기타',
      capitalExp: true,
      capitalNote: '자본적 지출 인정 (천장 매립형 시스템에어컨·덕트 설비, 단 이동식 가전 제외)',
      warrantyYears: 2,
      basePerPyeong: { apt_full: 140000, apt_part: 0, cafe: 280000, food: 460000, office: 150000, studio: 0 }
    }
  ];

  // 6대 실무 프리셋
  var PRESETS = {
    apt34: {
      id: 'apt34',
      label: '아파트 34평 올수리',
      projectName: '34평 아파트 전체 리모델링',
      category: 'apt_full',
      mode: 'residential',
      pyeong: 34,
      grade: 'standard',
      overheadRate: 8,
      vendorQuoteSupply: 68500000,
      capitalGainProfit: 250000000,
      holdingYears: 5,
      oneHouseHighPrice: false,
      salePrice: 1100000000,
      delayDays: 10,
      dailyDelayRate: 0.1,
      dailyExtraCost: 120000
    },
    apt25: {
      id: 'apt25',
      label: '아파트 25평 부분수리',
      projectName: '25평 아파트 도배·바닥·욕실·필름 부분수리',
      category: 'apt_part',
      mode: 'residential',
      pyeong: 25,
      grade: 'standard',
      overheadRate: 7,
      vendorQuoteSupply: 26500000,
      capitalGainProfit: 180000000,
      holdingYears: 4,
      oneHouseHighPrice: false,
      salePrice: 850000000,
      delayDays: 5,
      dailyDelayRate: 0.1,
      dailyExtraCost: 100000
    },
    cafe15: {
      id: 'cafe15',
      label: '상가 카페 15평',
      projectName: '15평 상가 카페 신규 인테리어',
      category: 'cafe',
      mode: 'commercial',
      pyeong: 15,
      grade: 'standard',
      overheadRate: 9,
      vendorQuoteSupply: 44500000,
      taxpayerType: 'general',
      bizTaxRate: 24,
      monthlyNetProfit: 4200000,
      restorePerPyeong: 200000,
      delayDays: 12,
      dailyDelayRate: 0.15,
      dailyExtraCost: 150000
    },
    food25: {
      id: 'food25',
      label: '음식점 25평 (덕트·설비)',
      projectName: '25평 일반음식점 주방설비·덕트·홀 인테리어',
      category: 'food',
      mode: 'commercial',
      pyeong: 25,
      grade: 'standard',
      overheadRate: 10,
      vendorQuoteSupply: 79000000,
      taxpayerType: 'general',
      bizTaxRate: 35,
      monthlyNetProfit: 6800000,
      restorePerPyeong: 240000,
      delayDays: 14,
      dailyDelayRate: 0.2,
      dailyExtraCost: 200000
    },
    office30: {
      id: 'office30',
      label: '사무실 30평 (법인)',
      projectName: '30평 법인 오피스 파티션·전기·OA바닥 공사',
      category: 'office',
      mode: 'commercial',
      pyeong: 30,
      grade: 'standard',
      overheadRate: 8,
      vendorQuoteSupply: 46000000,
      taxpayerType: 'corp',
      bizTaxRate: 19,
      monthlyNetProfit: 8500000,
      restorePerPyeong: 170000,
      delayDays: 7,
      dailyDelayRate: 0.1,
      dailyExtraCost: 180000
    },
    studio10: {
      id: 'studio10',
      label: '원룸/오피스텔 10평',
      projectName: '10평 오피스텔 임대용 실속 리모델링',
      category: 'studio',
      mode: 'residential',
      pyeong: 10,
      grade: 'budget',
      overheadRate: 6,
      vendorQuoteSupply: 7200000,
      capitalGainProfit: 45000000,
      holdingYears: 3,
      oneHouseHighPrice: false,
      salePrice: 220000000,
      delayDays: 4,
      dailyDelayRate: 0.1,
      dailyExtraCost: 50000
    }
  };

  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
  }

  function roundWon(v) {
    return Math.round(Number(v) || 0);
  }

  /**
   * 1. 기본 공종별 BOM 생성
   */
  function buildDefaultBom(category, pyeong, grade) {
    var p = clampNum(pyeong, 1, 1000, 30);
    var g = GRADE_MULTIPLIERS[grade] ? GRADE_MULTIPLIERS[grade].mult : 1.0;
    var cat = category || 'apt_full';

    return TRADE_CATALOG.map(function (t) {
      var perP = (t.basePerPyeong[cat] !== undefined ? t.basePerPyeong[cat] : 100000);
      var benchmarkAmount = roundWon(perP * p * g / 10000) * 10000;
      return {
        id: t.id,
        name: t.name,
        included: benchmarkAmount > 0,
        capitalExp: t.capitalExp,
        capitalNote: t.capitalNote,
        warrantyYears: t.warrantyYears,
        benchmarkAmount: benchmarkAmount,
        actualAmount: benchmarkAmount
      };
    });
  }

  /**
   * 1-B. 견적 검증 & 공종별 BOM 분석
   */
  function analyzeQuoteBom(input) {
    var pyeong = clampNum(input.pyeong, 1, 1000, 30);
    var sqm = Number((pyeong * PYEONG_TO_SQM).toFixed(2));
    var overheadRate = clampNum(input.overheadRate, 0, 30, 8);
    var items = Array.isArray(input.items) ? input.items : [];

    var directBenchmark = 0;
    var directActual = 0;
    var capitalExpDirect = 0;
    var revenueExpDirect = 0;

    var evaluated = items.map(function (item) {
      var inc = item.included !== false;
      var bench = inc ? Math.max(0, roundWon(item.benchmarkAmount)) : 0;
      var act = inc ? Math.max(0, roundWon(item.actualAmount)) : 0;
      if (inc) {
        directBenchmark += bench;
        directActual += act;
        if (item.capitalExp) {
          capitalExpDirect += act;
        } else {
          revenueExpDirect += act;
        }
      }
      var diff = act - bench;
      var diffPct = bench > 0 ? Number(((diff / bench) * 100).toFixed(1)) : (act > 0 ? 100 : 0);
      var status = 'ok';
      if (!inc) status = 'excluded';
      else if (bench > 0 && diffPct > 20) status = 'high';
      else if (bench > 0 && diffPct < -25) status = 'low_risk';

      return {
        id: item.id,
        name: item.name,
        included: inc,
        capitalExp: !!item.capitalExp,
        capitalNote: item.capitalNote || '',
        warrantyYears: item.warrantyYears || 1,
        benchmarkAmount: bench,
        actualAmount: act,
        diff: diff,
        diffPct: diffPct,
        status: status
      };
    });

    // 기업이윤·공과잡비 (직접공사비 × 요율)
    var overheadBenchmark = roundWon(directBenchmark * (overheadRate / 100));
    var overheadActual = roundWon(directActual * (overheadRate / 100));

    var supplyBenchmark = directBenchmark + overheadBenchmark;
    var supplyActual = directActual + overheadActual;

    // 외부 업체 총견적(공급가액) 입력 시 비교, 미입력 시 BOM 합계 사용
    var vendorSupply = input.vendorQuoteSupply !== undefined && Number(input.vendorQuoteSupply) > 0
      ? roundWon(input.vendorQuoteSupply)
      : supplyActual;

    var vatActual = roundWon(supplyActual * 0.10);
    var totalInclVat = supplyActual + vatActual;

    var vendorVat = roundWon(vendorSupply * 0.10);
    var vendorTotalInclVat = vendorSupply + vendorVat;

    var perPyeongBenchmark = roundWon(supplyBenchmark / pyeong);
    var perPyeongActual = roundWon(supplyActual / pyeong);
    var perPyeongVendor = roundWon(vendorSupply / pyeong);

    var vendorDiff = vendorSupply - supplyBenchmark;
    var vendorDiffPct = supplyBenchmark > 0 ? Number(((vendorDiff / supplyBenchmark) * 100).toFixed(1)) : 0;

    // 자본적 지출에도 공과잡비 안분 반영 (공급가액 기준)
    var capitalRatio = directActual > 0 ? (capitalExpDirect / directActual) : 0;
    var capitalExpSupply = roundWon(supplyActual * capitalRatio);
    var revenueExpSupply = supplyActual - capitalExpSupply;

    // 진단 판정
    var verdict = '적정 범위';
    var verdictLevel = 'safe';
    var alerts = [];

    if (vendorDiffPct > 18) {
      verdict = '벤치마크 대비 과다 견적 의심';
      verdictLevel = 'danger';
      alerts.push('업체 견적(공급가)이 표준 벤치마크 대비 +' + vendorDiffPct + '% 높습니다. 목공·설비·기업이윤 항목의 세부 자재 스펙(브랜드·두께·모델명)을 반드시 요구하세요.');
    } else if (vendorDiffPct > 8) {
      verdict = '다소 높음 (자재 스펙 확인 권장)';
      verdictLevel = 'warn';
      alerts.push('업체 견적이 표준 대비 +' + vendorDiffPct + '% 높습니다. 고급 자재(예: LX/KCC 창호 등급, 원목마루 등) 포함 여부를 확인하세요.');
    } else if (vendorDiffPct < -20) {
      verdict = '초저가 견적 (부실시공·추가금 주의)';
      verdictLevel = 'danger';
      alerts.push('업체 견적이 표준 대비 ' + vendorDiffPct + '% 낮습니다. 철거·폐기물·양중·보양·전기증설이 누락되어 착공 후 추가금(공사비 폭탄)이 발생할 위험이 큽니다.');
    } else if (vendorDiffPct < -10) {
      verdict = '실속/저가 견적 (누락 공종 점검)';
      verdictLevel = 'warn';
      alerts.push('표준 대비 저렴한 편입니다. 폐기물 처리비, 입주청소, 엘리베이터 보양비, 부가세 포함 여부를 계약서에 명시하세요.');
    } else {
      alerts.push('업체 견적이 표준 벤치마크 범위(±8% 이내)에 들어와 합리적입니다.');
    }

    if (overheadRate > 12) {
      alerts.push('기업이윤·공과잡비율(' + overheadRate + '%)이 업계 통상 범위(5~10%)를 초과했습니다. 8~10% 이하로 협상을 권장합니다.');
    } else if (overheadRate < 3) {
      alerts.push('기업이윤·공과잡비율이 매우 낮습니다(' + overheadRate + '%). 각 공종 단가에 마진이 숨어있지 않은지 교차 확인하세요.');
    }

    // 비중 상위 3개 공종
    var topTrades = evaluated
      .filter(function (x) { return x.included && x.actualAmount > 0; })
      .map(function (x) {
        return {
          id: x.id,
          name: x.name,
          amount: x.actualAmount,
          sharePct: directActual > 0 ? Number(((x.actualAmount / directActual) * 100).toFixed(1)) : 0
        };
      })
      .sort(function (a, b) { return b.amount - a.amount; })
      .slice(0, 3);

    return {
      pyeong: pyeong,
      sqm: sqm,
      overheadRate: overheadRate,
      items: evaluated,
      directBenchmark: directBenchmark,
      directActual: directActual,
      overheadBenchmark: overheadBenchmark,
      overheadActual: overheadActual,
      supplyBenchmark: supplyBenchmark,
      supplyActual: supplyActual,
      vatActual: vatActual,
      totalInclVat: totalInclVat,
      vendorSupply: vendorSupply,
      vendorVat: vendorVat,
      vendorTotalInclVat: vendorTotalInclVat,
      perPyeongBenchmark: perPyeongBenchmark,
      perPyeongActual: perPyeongActual,
      perPyeongVendor: perPyeongVendor,
      vendorDiff: vendorDiff,
      vendorDiffPct: vendorDiffPct,
      capitalExpSupply: capitalExpSupply,
      revenueExpSupply: revenueExpSupply,
      capitalRatioPct: Number((capitalRatio * 100).toFixed(1)),
      verdict: verdict,
      verdictLevel: verdictLevel,
      alerts: alerts,
      topTrades: topTrades
    };
  }

  /**
   * 2026 누진세율표 기반 산출세액 (국세만, 지방소득세 10% 별도)
   */
  function calcProgressiveIncomeTax(taxBase) {
    var base = Math.max(0, roundWon(taxBase));
    if (base <= 0) return { nationalTax: 0, localTax: 0, totalTax: 0, marginalRate: 0.06 };
    for (var i = 0; i < INCOME_TAX_BRACKETS.length; i++) {
      var b = INCOME_TAX_BRACKETS[i];
      if (base <= b.limit) {
        var nat = Math.max(0, roundWon(base * b.rate - b.deduction));
        var loc = roundWon(nat * 0.10);
        return {
          nationalTax: nat,
          localTax: loc,
          totalTax: nat + loc,
          marginalRate: b.rate
        };
      }
    }
    return { nationalTax: 0, localTax: 0, totalTax: 0, marginalRate: 0.45 };
  }

  /**
   * 2. 현금 10% 할인 vs 세금계산서·현금영수증(양도세 필요경비 / 사업자 매입세액공제) 정밀 비교
   */
  function compareCashDiscountVsTax(input) {
    var mode = input.mode === 'commercial' ? 'commercial' : 'residential';
    var totalSupply = Math.max(0, roundWon(input.totalSupply));
    var vatAmount = roundWon(totalSupply * 0.10);
    var cashDiscountRate = clampNum(input.cashDiscountRate, 0, 20, 10);
    var cashDiscountSaving = roundWon(totalSupply * (cashDiscountRate / 100));

    if (mode === 'residential') {
      var capitalExpSupply = Math.min(totalSupply, Math.max(0, roundWon(input.capitalExpSupply)));
      var revenueExpSupply = totalSupply - capitalExpSupply;
      // 세금계산서/현금영수증 발급 시 자본적 지출은 부가세 포함 금액(1.1배)이 양도세 필요경비로 인정됨
      var capitalExpDeductible = roundWon(capitalExpSupply * 1.10);

      var capitalGainBefore = Math.max(0, roundWon(input.capitalGainProfit));
      var holdingYears = clampNum(input.holdingYears, 0, 30, 5);
      var oneHouseHighPrice = !!input.oneHouseHighPrice;
      var salePrice = Math.max(1, roundWon(input.salePrice || 1200000000));

      // 장기보유특별공제 (일반 부동산: 3년 6% ~ 15년 30%, 연 2%; 1주택 고가주택: 보유+거주 최대 80% 중 보수적 보유 4%/년 적용)
      var lthRate = 0;
      if (holdingYears >= 3) {
        lthRate = oneHouseHighPrice
          ? Math.min(0.80, holdingYears * 0.08) // 보유4%+거주4% 기준 예시
          : Math.min(0.30, holdingYears * 0.02);
      }

      // 1세대 1주택 12억 초과분 과세 안분비율
      var taxableRatio = 1.0;
      if (oneHouseHighPrice) {
        taxableRatio = salePrice > 1200000000 ? ((salePrice - 1200000000) / salePrice) : 0;
      }

      // 증빙 미수취(현금할인) 시 양도세
      var taxableGainNoDoc = roundWon(capitalGainBefore * taxableRatio);
      var baseNoDoc = Math.max(0, roundWon(taxableGainNoDoc * (1 - lthRate)) - 2500000);
      var taxNoDoc = calcProgressiveIncomeTax(baseNoDoc);

      // 증빙 수취(부가세 10% 납부 + 자본적 지출 필요경비 공제) 시 양도세
      var gainAfterExp = Math.max(0, capitalGainBefore - capitalExpDeductible);
      var taxableGainWithDoc = roundWon(gainAfterExp * taxableRatio);
      var baseWithDoc = Math.max(0, roundWon(taxableGainWithDoc * (1 - lthRate)) - 2500000);
      var taxWithDoc = calcProgressiveIncomeTax(baseWithDoc);

      var cgtTaxSaved = Math.max(0, taxNoDoc.totalTax - taxWithDoc.totalTax);
      // 전체 증빙 수취 시 순이익 = 양도세 절감액 - 부가세 추가부담(현금할인 포기액)
      var netBenefitFullInvoice = cgtTaxSaved - cashDiscountSaving;

      // 하이브리드 전략: 자본적 지출 공종만 적격증빙(부가세 10%) 수취할 때의 부가세 부담
      var capitalOnlyVat = roundWon(capitalExpSupply * 0.10);
      var netBenefitCapitalOnly = cgtTaxSaved - capitalOnlyVat;

      var recommendation = '';
      var recLevel = 'safe';
      if (taxableRatio === 0) {
        recommendation = '1세대 1주택 12억원 이하 비과세 대상이므로 양도세 절세 효과가 0원입니다. 단, 인테리어 업종(건당 10만원 이상)은 현금영수증 의무발행업종이며, 향후 12억 초과 매도·비과세 요건 미충족(2년 거주 등) 가능성과 하자 분쟁 입증을 위해 최소한 자본적 지출 공종은 적격증빙을 갖추는 것이 안전합니다.';
        recLevel = 'warn';
      } else if (netBenefitFullInvoice > 0) {
        recommendation = '전체 공사비에 대해 세금계산서/현금영수증을 정식 발급받는 것이 현금 ' + cashDiscountRate + '% 할인보다 +' + netBenefitFullInvoice.toLocaleString('ko-KR') + '원 더 유리합니다!';
        recLevel = 'safe';
      } else if (netBenefitCapitalOnly > 0) {
        recommendation = '자본적 지출 항목(' + capitalExpSupply.toLocaleString('ko-KR') + '원)은 부가세(' + capitalOnlyVat.toLocaleString('ko-KR') + '원)를 내고 적격증빙을 수취하는 것이 양도세 절세(' + cgtTaxSaved.toLocaleString('ko-KR') + '원)로 +' + netBenefitCapitalOnly.toLocaleString('ko-KR') + '원 유리합니다. (수익적 지출 항목은 양도세 불인정 대상)';
        recLevel = 'warn';
      } else {
        recommendation = '현재 예상 양도차익·보유공제 기준으로는 양도세 절감액(' + cgtTaxSaved.toLocaleString('ko-KR') + '원)보다 부가세 부담이 큽니다. 단, 인테리어 업종은 10만원 이상 현금영수증 의무발행업종(미발행 시 20% 과태료)이며, 적격증빙 없이는 하자 분쟁·매도 시 세무 입증이 어렵습니다.';
        recLevel = 'warn';
      }

      return {
        mode: 'residential',
        totalSupply: totalSupply,
        vatAmount: vatAmount,
        cashDiscountSaving: cashDiscountSaving,
        capitalExpSupply: capitalExpSupply,
        revenueExpSupply: revenueExpSupply,
        capitalExpDeductible: capitalExpDeductible,
        lthRatePct: Number((lthRate * 100).toFixed(1)),
        taxableRatioPct: Number((taxableRatio * 100).toFixed(1)),
        marginalRatePct: Number((taxNoDoc.marginalRate * 100 * 1.1).toFixed(1)),
        taxNoDoc: taxNoDoc.totalTax,
        taxWithDoc: taxWithDoc.totalTax,
        cgtTaxSaved: cgtTaxSaved,
        netBenefitFullInvoice: netBenefitFullInvoice,
        capitalOnlyVat: capitalOnlyVat,
        netBenefitCapitalOnly: netBenefitCapitalOnly,
        recommendation: recommendation,
        recLevel: recLevel
      };
    }

    // 상가·사업자 모드 (일반과세자 / 법인 / 간이과세자)
    var taxpayerType = input.taxpayerType || 'general'; // 'general' | 'corp' | 'simplified'
    var bizTaxRatePct = clampNum(input.bizTaxRate, 6, 49.5, 24);
    var effectiveTaxRate = (taxpayerType === 'corp')
      ? (bizTaxRatePct / 100) * 1.10 // 법인세 + 지방소득세 10%
      : (bizTaxRatePct / 100) * 1.10; // 종소세 + 지방소득세 10%

    // 부가세 매입세액공제 (일반/법인: 100% 환급·공제, 간이과세자: 공급대가 × 0.5% 수준 매우 낮음)
    var vatCredit = (taxpayerType === 'simplified')
      ? roundWon((totalSupply + vatAmount) * 0.005)
      : vatAmount;

    // 세금계산서 수취 시 5년 감가상각(시설장치) 경비처리 총 절세액
    var depreciableBase = (taxpayerType === 'simplified') ? (totalSupply + vatAmount) : totalSupply;
    var incomeTaxSaved = roundWon(depreciableBase * effectiveTaxRate);

    // 현금결제(증빙 미수취) 시 리스크: 부가세 환급 불가 + 경비처리 불가(또는 적격증빙 미수취 가산세 2% + 소명 리스크)
    var proofPenalty2Pct = roundWon(totalSupply * 0.02);

    // 세금계산서 수취 시 실질 순부담액 = (공급가 + 부가세) - 부가세환급 - 소득/법인세 절세
    var netCostWithInvoice = (totalSupply + vatAmount) - vatCredit - incomeTaxSaved;
    // 현금할인(무증빙) 시 실질 순부담액 = 공급가(할인 반영) - 경비처리 0원
    var cashPaid = totalSupply + vatAmount - cashDiscountSaving;
    var netCostCashNoDoc = cashPaid;

    // 세금계산서 수취가 현금할인보다 유리한 금액
    var invoiceAdvantage = netCostCashNoDoc - netCostWithInvoice;

    var bizRec = '';
    var bizLevel = 'safe';
    if (taxpayerType === 'general' || taxpayerType === 'corp') {
      bizRec = '일반과세자·법인은 부가세 10%(' + vatCredit.toLocaleString('ko-KR') + '원)를 전액 환급/공제받고, 공사비 전액을 5년 감가상각하여 소득/법인세 약 ' + incomeTaxSaved.toLocaleString('ko-KR') + '원을 절감합니다. 세금계산서 수취가 현금 할인보다 +' + invoiceAdvantage.toLocaleString('ko-KR') + '원 압도적으로 유리합니다!';
      bizLevel = 'safe';
    } else {
      bizRec = '간이과세자는 부가세 환급은 미미(' + vatCredit.toLocaleString('ko-KR') + '원)하지만, 종합소득세 경비처리로 약 ' + incomeTaxSaved.toLocaleString('ko-KR') + '원을 절감합니다. 세금계산서/현금영수증 수취 시 현금할인 대비 ' + (invoiceAdvantage >= 0 ? '+' : '') + invoiceAdvantage.toLocaleString('ko-KR') + '원 차이입니다.';
      bizLevel = invoiceAdvantage >= 0 ? 'safe' : 'warn';
    }

    return {
      mode: 'commercial',
      taxpayerType: taxpayerType,
      totalSupply: totalSupply,
      vatAmount: vatAmount,
      cashDiscountSaving: cashDiscountSaving,
      vatCredit: vatCredit,
      incomeTaxSaved: incomeTaxSaved,
      proofPenalty2Pct: proofPenalty2Pct,
      netCostWithInvoice: netCostWithInvoice,
      netCostCashNoDoc: netCostCashNoDoc,
      invoiceAdvantage: invoiceAdvantage,
      recommendation: bizRec,
      recLevel: bizLevel
    };
  }

  /**
   * 3. 기성금 분할지급 안전진단 · 하자보수보증금 · 지체상금 계산기
   */
  function analyzeMilestoneAndRisk(input) {
    var totalContractInclVat = Math.max(0, roundWon(input.totalContractInclVat));
    // 기본 안전 권장안: 계약 10 / 착공 30 / 중도 30 / 잔금 20 / 하자유보금 10
    var p1 = clampNum(input.pctContract, 0, 100, 10);
    var p2 = clampNum(input.pctStart, 0, 100, 30);
    var p3 = clampNum(input.pctMid, 0, 100, 30);
    var p4 = clampNum(input.pctFinal, 0, 100, 20);
    var p5 = clampNum(input.pctRetention, 0, 100, 10);
    var sumPct = Number((p1 + p2 + p3 + p4 + p5).toFixed(1));

    var stages = [
      { key: 'contract', label: '1차 계약금 (도급계약 체결 시)', pct: p1, amount: roundWon(totalContractInclVat * p1 / 100), safeMax: 10 },
      { key: 'start', label: '2차 착공금 (철거·자재 반입 확인 후)', pct: p2, amount: roundWon(totalContractInclVat * p2 / 100), safeMax: 30 },
      { key: 'mid', label: '3차 중도금 (목공·설비 완료 검수 후)', pct: p3, amount: roundWon(totalContractInclVat * p3 / 100), safeMax: 35 },
      { key: 'final', label: '4차 잔금 (준공 검수·하자 체크 완료 후)', pct: p4, amount: roundWon(totalContractInclVat * p4 / 100), safeMax: 30 },
      { key: 'retention', label: '5차 하자유보금 (준공 1~3개월 후 또는 보증증권 대체)', pct: p5, amount: roundWon(totalContractInclVat * p5 / 100), safeMax: 15 }
    ];

    var upfrontPct = p1 + p2; // 착공 전후 선지급 비중
    var postCompletionPct = p4 + p5; // 준공 후 지급 비중

    var riskLevel = 'safe';
    var riskAlerts = [];

    if (Math.abs(sumPct - 100) > 0.05) {
      riskLevel = 'danger';
      riskAlerts.push('지급 비율 합계가 ' + sumPct + '%입니다. 반드시 100%가 되도록 조정하세요.');
    }
    if (upfrontPct > 50) {
      riskLevel = 'danger';
      riskAlerts.push('계약금+착공금 선지급 비중이 ' + upfrontPct + '%로 과도합니다! 인테리어 먹튀·공사중단 분쟁의 대다수가 선급금 50% 초과에서 발생합니다. 40% 이하로 낮추세요.');
    } else if (upfrontPct > 40) {
      if (riskLevel === 'safe') riskLevel = 'warn';
      riskAlerts.push('선지급 비중(' + upfrontPct + '%)이 다소 높습니다. 2차 착공금은 실제 철거 착수 및 자재 반입 확인 후 지급하는 조건을 특약에 넣으세요.');
    }
    if (postCompletionPct < 15) {
      riskLevel = 'danger';
      riskAlerts.push('준공 후 잔금+하자유보금 비중이 ' + postCompletionPct + '%로 너무 낮습니다. 최소 20~30%를 준공 검수 이후로 배정해야 마감 품질과 하자보수를 강제할 수 있습니다.');
    }
    if (p5 === 0) {
      if (riskLevel === 'safe') riskLevel = 'warn';
      riskAlerts.push('하자유보금이 0%입니다. 하자유보금 5~10%를 두거나, 잔금 지급 전 "하자보수이행보증증권(SGI서울보증 등)" 발급을 계약 조건으로 넣으세요.');
    }
    if (riskAlerts.length === 0) {
      riskAlerts.push('공정별 기성금 배분이 안전 권장 기준(선지급 40% 이하, 준공 후 20~30%)에 부합합니다.');
    }

    // 하자보수보증금 (통상 총공사비의 2~10%, 표준 3% 또는 5%)
    var warrantyRatePct = clampNum(input.warrantyRatePct, 0, 15, 5);
    var warrantyDeposit = roundWon(totalContractInclVat * (warrantyRatePct / 100));
    // 서울보증보험(SGI) 하자이행보증증권 연 수수료 추정 (약 0.3~0.6%, 0.45% 기준)
    var suretyBondAnnualFee = Math.max(15000, roundWon(warrantyDeposit * 0.0045));

    // 지체상금 계산 (공정위 표준계약서 기준 1일 0.1% 기본, 상가는 0.1~0.3% 특약 흔함)
    var delayDays = clampNum(input.delayDays, 0, 365, 0);
    var dailyDelayRate = clampNum(input.dailyDelayRate, 0, 2.0, 0.1);
    var dailyDelayPenalty = roundWon(totalContractInclVat * (dailyDelayRate / 100));
    var totalDelayPenalty = roundWon(dailyDelayPenalty * delayDays);

    // 지연 기간 중 추가 피해액 (임시거주비·보관이사·상가 공실 월세 등)
    var dailyExtraCost = Math.max(0, roundWon(input.dailyExtraCost || 0));
    var totalExtraDamage = roundWon(dailyExtraCost * delayDays);
    var totalCombinedDamage = totalDelayPenalty + totalExtraDamage;

    // 1,500만원 이상 전문건설업 면허 여부 경고
    var licenseRequired = totalContractInclVat >= 15000000;

    return {
      totalContractInclVat: totalContractInclVat,
      sumPct: sumPct,
      stages: stages,
      upfrontPct: upfrontPct,
      postCompletionPct: postCompletionPct,
      riskLevel: riskLevel,
      riskAlerts: riskAlerts,
      warrantyRatePct: warrantyRatePct,
      warrantyDeposit: warrantyDeposit,
      suretyBondAnnualFee: suretyBondAnnualFee,
      delayDays: delayDays,
      dailyDelayRate: dailyDelayRate,
      dailyDelayPenalty: dailyDelayPenalty,
      totalDelayPenalty: totalDelayPenalty,
      dailyExtraCost: dailyExtraCost,
      totalExtraDamage: totalExtraDamage,
      totalCombinedDamage: totalCombinedDamage,
      licenseRequired: licenseRequired
    };
  }

  /**
   * 4. 상가 인테리어 5년 감가상각 · 원상복구 적립 · 투자회수(ROI) 분석
   */
  function analyzeCommercialRoi(input) {
    var supplyCost = Math.max(0, roundWon(input.supplyCost));
    var pyeong = clampNum(input.pyeong, 1, 1000, 15);
    var bizTaxRatePct = clampNum(input.bizTaxRate, 6, 49.5, 24);
    var effectiveRate = (bizTaxRatePct / 100) * 1.10; // 지방소득세 포함
    var monthlyNetProfit = Math.max(0, roundWon(input.monthlyNetProfit || 0));
    var restorePerPyeong = Math.max(0, roundWon(input.restorePerPyeong || 200000));
    var leaseMonths = clampNum(input.leaseMonths, 6, 120, 24);
    var includeDemolitionGrant = input.includeDemolitionGrant !== false;

    // 5년 정액법 감가상각 스케줄 (시설장치 기준 내용연수 5년)
    var annualDep = roundWon(supplyCost / 5);
    var schedule = [];
    var remaining = supplyCost;
    var totalTaxShield = 0;
    for (var y = 1; y <= 5; y++) {
      var dep = (y === 5) ? remaining : annualDep;
      remaining = Math.max(0, remaining - dep);
      var shield = roundWon(dep * effectiveRate);
      totalTaxShield += shield;
      schedule.push({
        year: y,
        depreciation: dep,
        taxShield: shield,
        bookValue: remaining
      });
    }

    // 퇴거 시 원상복구 예상비 + 희망리턴패키지 점포철거비 지원(최대 400만원 참고, 평당 20만원 한도)
    var grossRestoreCost = roundWon(pyeong * restorePerPyeong);
    var demolitionGrantEst = includeDemolitionGrant ? Math.min(4000000, grossRestoreCost) : 0;
    var netRestoreCost = Math.max(0, grossRestoreCost - demolitionGrantEst);
    var monthlyRestoreReserve = roundWon(netRestoreCost / leaseMonths);

    // 실질 인테리어 총 부담액 = 공사비(공급가) + 순 원상복구비 - 5년 감가상각 절세액
    var effectiveNetOutlay = Math.max(0, supplyCost + netRestoreCost - totalTaxShield);

    // 투자회수기간 (개월)
    var paybackMonthsGross = monthlyNetProfit > 0 ? Number((supplyCost / monthlyNetProfit).toFixed(1)) : null;
    var paybackMonthsNet = monthlyNetProfit > 0 ? Number((effectiveNetOutlay / monthlyNetProfit).toFixed(1)) : null;

    var roiVerdict = '월 순이익을 입력하면 투자회수기간이 산출됩니다.';
    var roiLevel = 'warn';
    if (paybackMonthsNet !== null) {
      if (paybackMonthsNet <= 12) {
        roiVerdict = '매우 우수 (실질 회수 ' + paybackMonthsNet + '개월 — 1년 이내 회수)';
        roiLevel = 'safe';
      } else if (paybackMonthsNet <= 24) {
        roiVerdict = '양호 (실질 회수 ' + paybackMonthsNet + '개월 — 최초 2년 계약 내 회수)';
        roiLevel = 'safe';
      } else {
        roiVerdict = '투자비 과다 주의 (실질 회수 ' + paybackMonthsNet + '개월 — 2년 초과, 공사비 다이어트 권장)';
        roiLevel = 'danger';
      }
    }

    return {
      supplyCost: supplyCost,
      pyeong: pyeong,
      effectiveTaxRatePct: Number((effectiveRate * 100).toFixed(1)),
      schedule: schedule,
      totalTaxShield: totalTaxShield,
      grossRestoreCost: grossRestoreCost,
      demolitionGrantEst: demolitionGrantEst,
      netRestoreCost: netRestoreCost,
      monthlyRestoreReserve: monthlyRestoreReserve,
      effectiveNetOutlay: effectiveNetOutlay,
      paybackMonthsGross: paybackMonthsGross,
      paybackMonthsNet: paybackMonthsNet,
      roiVerdict: roiVerdict,
      roiLevel: roiLevel
    };
  }

  /**
   * 5. 실무 법적 서식·특약·내용증명 4종 자동 생성기
   */
  function generateLegalTemplate(type, ctx) {
    var fmt = function (n) { return (Number(n) || 0).toLocaleString('ko-KR') + '원'; };
    var clientName = ctx.clientName || '홍길동 (발주자)';
    var vendorName = ctx.vendorName || '(주)OO인테리어 (시공자)';
    var siteAddress = ctx.siteAddress || '서울특별시 OO구 OO로 123, OOO호';
    var projectName = ctx.projectName || '인테리어 리모델링 공사';
    var pyeong = ctx.pyeong || 34;
    var supply = ctx.supplyAmount || 0;
    var vat = ctx.vatAmount || 0;
    var total = supply + vat;
    var startDate = ctx.startDate || '2026-05-01';
    var endDate = ctx.endDate || '2026-05-31';
    var delayDays = ctx.delayDays || 0;
    var dailyDelayRate = ctx.dailyDelayRate || 0.1;
    var totalDelayPenalty = ctx.totalDelayPenalty || 0;
    var warrantyRatePct = ctx.warrantyRatePct || 5;
    var warrantyDeposit = ctx.warrantyDeposit || 0;
    var capitalExpSupply = ctx.capitalExpSupply || 0;
    var defectSummary = ctx.defectSummary || '1) 안방 발코니 창호 주변 누수 및 결로 발생\n2) 거실 강마루 이음부 들뜸 및 단차\n3) 욕실 타일 크랙 및 배수 구배 불량';
    var today = ctx.today || '2026-12-26';

    if (type === 'contract_clauses') {
      return [
        '[인테리어 표준 도급계약서 핵심 특약 조항 (8대 방어 특약)]',
        '공사명: ' + projectName + ' (' + pyeong + '평 / 현장: ' + siteAddress + ')',
        '도급금액: 금 ' + fmt(total) + ' (공급가액 ' + fmt(supply) + ' + 부가가치세 ' + fmt(vat) + ')',
        '공사기간: ' + startDate + ' ~ ' + endDate,
        '',
        '제1조 (세부 견적서 및 자재 스펙 명시)',
        '  시공자(' + vendorName + ')는 공종별 자재의 브랜드·모델명·규격·수량이 기재된 세부 견적서를 계약서에 첨부하며, 발주자(' + clientName + ')의 사전 서면 동의 없이 하위 등급 자재로 변경할 수 없다.',
        '',
        '제2조 (사전 미합의 추가공사비 청구 금지)',
        '  도면 및 견적서에 포함된 공종의 누락·물량 산출 착오로 인한 비용은 시공자가 부담한다. 발주자의 요청에 의한 설계 변경 시에는 시공 전 추가 금액을 서면(문자·카톡 포함)으로 합의한 건에 한하여 정산한다.',
        '',
        '제3조 (기성금 분할지급 및 선지급 제한)',
        '  공사대금은 실제 공정 진척 및 자재 반입을 발주자가 확인한 후 단계별로 지급하며, 잔금은 최종 준공 검수 및 하자 보완 완료 후 지급한다.',
        '',
        '제4조 (지체상금 및 손해배상)',
        '  시공자의 귀책사유로 약정 준공일(' + endDate + ')을 초과할 경우, 지연 1일당 총 공사대금의 ' + dailyDelayRate + '%(' + fmt(roundWon(total * dailyDelayRate / 100)) + '/일)를 지체상금으로 잔금에서 공제한다.',
        '',
        '제5조 (하자담보책임 및 하자보수보증금)',
        '  시공자는 준공일로부터 실내건축 일반공종 1년, 방수·설비·배관·창호 공종 2~3년간 무상 하자보수 책임을 진다. 시공자는 잔금 수령 전 총 공사대금의 ' + warrantyRatePct + '%(' + fmt(warrantyDeposit) + ')에 해당하는 하자보수이행보증증권을 제출하거나 동액을 하자유보금으로 예치한다.',
        '',
        '제6조 (적격증빙 및 자본적 지출 명세서 발급)',
        '  시공자는 공사대금 수령 시 전자세금계산서 또는 현금영수증을 정식 발급하며, 양도소득세 필요경비·세무 증빙을 위해 자본적 지출 공종(샷시·설비·배관·시스템에어컨 등 약 ' + fmt(capitalExpSupply) + ')이 구분된 거래명세서를 교부한다.',
        '',
        '제7조 (전문건설업 면허 및 산재·배상책임)',
        '  공사금액 1,500만원 이상 시 건설산업기본법상 실내건축공사업 등록 여부를 고지하며, 공사 중 발생하는 인접 세대 누수·파손 및 작업자 안전사고에 대한 민·형사상 책임은 시공자가 부담한다.',
        '',
        '제8조 (폐기물 처리 및 입주청소·보양)',
        '  철거 폐기물 적법 처리, 승강기·공용부 보양, 주민 동의서 징구 비용은 별도 명시가 없는 한 본 도급금액에 포함된 것으로 본다.'
      ].join('\n');
    }

    if (type === 'tax_invoice_request') {
      return [
        '[전자세금계산서 · 현금영수증 및 자본적 지출 명세서 발급 요청서]',
        '작성일: ' + today,
        '수신: ' + vendorName + ' 대표자 귀하',
        '발신: ' + clientName,
        '현장: ' + siteAddress + ' (' + projectName + ')',
        '',
        '1. 귀사와 체결한 상기 인테리어 공사(총 도급금액 ' + fmt(total) + ', 공급가액 ' + fmt(supply) + ', 부가가치세 ' + fmt(vat) + ')와 관련하여 세무 증빙을 공식 요청드립니다.',
        '',
        '2. 요청 서류:',
        '  ① 전자세금계산서 또는 지출증빙/소득공제용 현금영수증 (총액 ' + fmt(total) + ')',
        '  ② 공종별 상세 거래명세서 (국세청 양도소득세 필요경비 인정 항목인 자본적 지출 공종 — 샷시·창호·배관·보일러·방수·시스템에어컨 등 약 ' + fmt(capitalExpSupply) + ' 구분 기재)',
        '  ③ 공사대금 계좌이체 입금확인증 및 도급계약서 사본',
        '',
        '3. 안내 사항:',
        '  실내건축 및 건축마무리 공사업은 소득세법상 건당 10만원 이상 거래 시 현금영수증 의무발행업종에 해당합니다. 원활한 세무 처리 및 거래 마무리를 위해 본 요청 수령 후 5영업일 이내 발급을 부탁드립니다.',
        '',
        '발신인: ' + clientName + ' (서명/인)'
      ].join('\n');
    }

    if (type === 'delay_notice') {
      return [
        '[내용증명] 공사 지연에 따른 지체상금 공제 및 조속 준공 촉구 통지서',
        '발송일: ' + today,
        '수신인: ' + vendorName,
        '발신인: ' + clientName,
        '공사현장: ' + siteAddress + ' (' + projectName + ')',
        '',
        '1. 발신인과 수신인은 ' + startDate + '부터 ' + endDate + '까지를 공사기간으로 하는 인테리어 도급계약(총 공사대금 ' + fmt(total) + ')을 체결하였습니다.',
        '',
        '2. 그러나 약정 준공일(' + endDate + ')이 도과하였음에도 현재 기준 ' + delayDays + '일 이상 공사가 완료되지 않아 발신인은 정상적인 입주(또는 영업 개시)를 하지 못하고 막대한 손해를 입고 있습니다.',
        '',
        '3. 이에 도급계약서 지체상금 조항(1일 ' + dailyDelayRate + '%)에 따라 현재까지 발생한 지체상금 ' + fmt(totalDelayPenalty) + ' (' + delayDays + '일 기준) 및 준공 완료일까지 추가 발생하는 지체상금을 잔금에서 정당하게 공제할 예정임을 통지합니다.',
        '',
        '4. 수신인은 본 통지서 수령일로부터 7일 이내에 잔여 공정 일정표 제출 및 공사를 완료하여 주시기 바라며, 기한 내 미이행 시 계약 해제, 타 업체 대체시공 비용 청구 및 손해배상 청구 등 법적 절차에 착수할 수밖에 없음을 엄중히 고지합니다.',
        '',
        today + '  발신인: ' + clientName + ' (서명/인)'
      ].join('\n');
    }

    // defect_claim
    return [
      '[내용증명] 인테리어 준공 후 하자보수 이행 청구 및 하자보증금 청구 예고서',
      '발송일: ' + today,
      '수신인: ' + vendorName,
      '발신인: ' + clientName,
      '공사현장: ' + siteAddress + ' (' + projectName + ', 준공일: ' + endDate + ')',
      '',
      '1. 귀사가 시공한 상기 현장(총 도급금액 ' + fmt(total) + ')에서 아래와 같은 중대한 시공 하자가 확인되어 건설산업기본법 및 도급계약상 하자담보책임에 따라 무상 하자보수를 공식 청구합니다.',
      '',
      '2. 확인된 주요 하자 내역 (사진·동영상 증거 확보 완료):',
      defectSummary,
      '',
      '3. 이행 요청 기한:',
      '  본 통지서 수령일로부터 7일 이내에 현장 방문 점검 및 보수 일정을 서면(문자 포함) 회신하여 주시고, 14일 이내에 하자보수를 완료하여 주시기 바랍니다.',
      '',
      '4. 미이행 시 조치 예고:',
      '  기한 내 정당한 사유 없이 하자보수를 이행하지 않을 경우, 예치된 하자유보금/하자보수이행보증금(' + fmt(warrantyDeposit) + ') 청구, 제3자 보수공사 의뢰 후 구상권 청구, 한국소비자원 분쟁조정 및 민사소송을 제기할 예정임을 통지합니다.',
      '',
      today + '  발신인: ' + clientName + ' (서명/인)'
    ].join('\n');
  }

  /**
   * CSV 생성 (UTF-8 BOM 포함용 문자열 반환)
   */
  function generateBomCsv(analysis, projectName) {
    var headers = ['프로젝트명', '공종명', '포함여부', '자본적지출(양도세인정)', '하자보증기간(년)', '표준벤치마크(원)', '실제견적(원)', '차이(원)', '차이율(%)', '비고'];
    var esc = function (v) {
      var s = String(v === undefined || v === null ? '' : v);
      if (s.indexOf(',') !== -1 || s.indexOf('"') !== -1 || s.indexOf('\n') !== -1) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    };
    var rows = [headers.join(',')];
    analysis.items.forEach(function (it) {
      rows.push([
        esc(projectName || '인테리어 견적'),
        esc(it.name),
        it.included ? '포함' : '제외',
        it.capitalExp ? '인정(자본적지출)' : '불인정(수익적지출)',
        it.warrantyYears,
        it.benchmarkAmount,
        it.actualAmount,
        it.diff,
        it.diffPct,
        esc(it.capitalNote)
      ].join(','));
    });
    rows.push([esc(projectName || ''), '직접공사비 소계', '-', '-', '-', analysis.directBenchmark, analysis.directActual, analysis.directActual - analysis.directBenchmark, '-', ''].join(','));
    rows.push([esc(projectName || ''), '기업이윤·공과잡비(' + analysis.overheadRate + '%)', '-', '-', '-', analysis.overheadBenchmark, analysis.overheadActual, analysis.overheadActual - analysis.overheadBenchmark, '-', ''].join(','));
    rows.push([esc(projectName || ''), '공급가액 합계', '-', '-', '-', analysis.supplyBenchmark, analysis.supplyActual, analysis.supplyActual - analysis.supplyBenchmark, '-', ''].join(','));
    rows.push([esc(projectName || ''), '부가가치세(10%)', '-', '-', '-', roundWon(analysis.supplyBenchmark * 0.1), analysis.vatActual, '-', '-', ''].join(','));
    rows.push([esc(projectName || ''), '총 합계(부가세 포함)', '-', '-', '-', roundWon(analysis.supplyBenchmark * 1.1), analysis.totalInclVat, '-', '-', ''].join(','));
    return '\uFEFF' + rows.join('\r\n');
  }

  return {
    PYEONG_TO_SQM: PYEONG_TO_SQM,
    TRADE_CATALOG: TRADE_CATALOG,
    GRADE_MULTIPLIERS: GRADE_MULTIPLIERS,
    PRESETS: PRESETS,
    buildDefaultBom: buildDefaultBom,
    analyzeQuoteBom: analyzeQuoteBom,
    calcProgressiveIncomeTax: calcProgressiveIncomeTax,
    compareCashDiscountVsTax: compareCashDiscountVsTax,
    analyzeMilestoneAndRisk: analyzeMilestoneAndRisk,
    analyzeCommercialRoi: analyzeCommercialRoi,
    generateLegalTemplate: generateLegalTemplate,
    generateBomCsv: generateBomCsv
  };
});
