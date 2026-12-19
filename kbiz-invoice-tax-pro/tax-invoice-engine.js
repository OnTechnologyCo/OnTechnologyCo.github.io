(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KBizInvoiceTaxEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SIMPLIFIED_LIMIT_GENERAL = 104000000; // 2026·2027 간이과세자 기준 (연 매출 1억 400만 원 미만)
  var SIMPLIFIED_LIMIT_RENTAL = 48000000;   // 부동산임대업·과세유흥장소 (4,800만 원 미만)
  var SIMPLIFIED_EXEMPT_LIMIT = 48000000;   // 간이과세자 부가세 납부의무 면제 기준 (4,800만 원 미만)
  var CARD_DEDUCTION_RATE = 0.013;          // 신용카드·현금영수증 발행세액공제율 1.3%
  var CARD_DEDUCTION_CAP = 10000000;        // 연간 공제 한도 1,000만 원
  var CARD_ELIGIBLE_PRIOR_SALES = 1000000000; // 직전 연도 공급가액 10억 원 이하 개인사업자
  var SIMPLIFIED_PURCHASE_CREDIT_RATE = 0.005; // 간이과세자 세금계산서 수취 매입세액공제 (공급대가 × 0.5%)

  var SIMPLIFIED_INDUSTRIES = [
    { id: 'retail', label: '소매업 · 온라인 셀러 · 음식점업', rate: 0.15, limit: SIMPLIFIED_LIMIT_GENERAL },
    { id: 'manufacturing', label: '제조업 · 농림어업 · 소화물 운송업', rate: 0.20, limit: SIMPLIFIED_LIMIT_GENERAL },
    { id: 'lodging', label: '숙박업', rate: 0.25, limit: SIMPLIFIED_LIMIT_GENERAL },
    { id: 'service', label: '정보통신업 · 서비스업 · 건설업 · 운수업', rate: 0.30, limit: SIMPLIFIED_LIMIT_GENERAL },
    { id: 'rental', label: '부동산임대업 (기준 4,800만 원)', rate: 0.30, limit: SIMPLIFIED_LIMIT_RENTAL },
    { id: 'professional', label: '금융·보험·기타 고부가가치 업종', rate: 0.40, limit: SIMPLIFIED_LIMIT_GENERAL }
  ];

  // 국세청 공식 종합소득세 과세표준 8구간 (2026·2027)
  var INCOME_TAX_BRACKETS = [
    { limit: 14000000, rate: 0.06, deduction: 0, label: '1,400만 원 이하 (6%)' },
    { limit: 50000000, rate: 0.15, deduction: 1260000, label: '1,400만~5,000만 원 (15%)' },
    { limit: 88000000, rate: 0.24, deduction: 5760000, label: '5,000만~8,800만 원 (24%)' },
    { limit: 150000000, rate: 0.35, deduction: 15440000, label: '8,800만~1.5억 원 (35%)' },
    { limit: 300000000, rate: 0.38, deduction: 19940000, label: '1.5억~3억 원 (38%)' },
    { limit: 500000000, rate: 0.40, deduction: 25940000, label: '3억~5억 원 (40%)' },
    { limit: 1000000000, rate: 0.42, deduction: 35940000, label: '5억~10억 원 (42%)' },
    { limit: Infinity, rate: 0.45, deduction: 65940000, label: '10억 원 초과 (45%)' }
  ];

  function toNum(v) {
    var n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  function formatKRW(amount) {
    var n = Math.round(toNum(amount));
    return n.toLocaleString('ko-KR') + '원';
  }

  function formatBizNo(raw) {
    var digits = String(raw || '').replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 5) return digits.slice(0, 3) + '-' + digits.slice(3);
    return digits.slice(0, 3) + '-' + digits.slice(3, 5) + '-' + digits.slice(5);
  }

  /**
   * 대한민국 국세청 사업자등록번호 10자리 체크섬 검증
   * 가중치 [1, 3, 7, 1, 3, 7, 1, 3, 5] + floor((d[8] * 5) / 10)
   */
  function validateBizNo(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (digits.length !== 10) {
      return { valid: false, formatted: formatBizNo(raw), reason: '10자리 숫자가 아닙니다.' };
    }
    var weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
    var sum = 0;
    for (var i = 0; i < 9; i++) {
      sum += Number(digits[i]) * weights[i];
    }
    sum += Math.floor((Number(digits[8]) * 5) / 10);
    var checkDigit = (10 - (sum % 10)) % 10;
    var ok = checkDigit === Number(digits[9]);
    return {
      valid: ok,
      formatted: formatBizNo(digits),
      reason: ok ? '유효한 사업자등록번호 형식입니다.' : '체크섬 불일치 (국세청 검증번호 오류)'
    };
  }

  /**
   * 금액을 한국어 한자/한글 표기('일금 일백이십삼만사천오백원정')로 변환
   */
  function numberToKoreanWords(amount) {
    var n = Math.floor(Math.abs(toNum(amount)));
    if (n === 0) return '영원정';
    var digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
    var smallUnits = ['', '십', '백', '천'];
    var bigUnits = ['', '만', '억', '조', '경'];

    var parts = [];
    var groupIdx = 0;
    while (n > 0) {
      var chunk = n % 10000;
      if (chunk > 0) {
        var chunkStr = '';
        for (var i = 0; i < 4; i++) {
          var d = Math.floor(chunk / Math.pow(10, i)) % 10;
          if (d > 0) {
            chunkStr = digits[d] + smallUnits[i] + chunkStr;
          }
        }
        parts.unshift(chunkStr + bigUnits[groupIdx]);
      }
      n = Math.floor(n / 10000);
      groupIdx++;
    }
    return (toNum(amount) < 0 ? '마이너스 ' : '') + parts.join('') + '원정';
  }

  /**
   * 견적서 · 거래명세서 · 영수증 품목 합계 계산
   * taxMode: 'exclusive' (부가세 별도 10%), 'inclusive' (부가세 포함 역산), 'exempt' (면세 0%)
   */
  function calculateDocument(items, taxMode) {
    var mode = taxMode || 'exclusive';
    var list = Array.isArray(items) ? items : [];
    var computed = [];
    var totalSupply = 0;
    var totalVat = 0;
    var totalGrand = 0;

    for (var i = 0; i < list.length; i++) {
      var it = list[i] || {};
      var qty = Math.max(0, toNum(it.qty));
      var unitPrice = Math.max(0, toNum(it.unitPrice));
      var rawAmt = Math.round(qty * unitPrice);
      var supply = 0;
      var vat = 0;
      var total = 0;

      if (mode === 'exempt') {
        supply = rawAmt;
        vat = 0;
        total = rawAmt;
      } else if (mode === 'inclusive') {
        total = rawAmt;
        supply = Math.round(rawAmt / 1.1);
        vat = total - supply;
      } else {
        supply = rawAmt;
        vat = Math.round(supply * 0.1);
        total = supply + vat;
      }

      totalSupply += supply;
      totalVat += vat;
      totalGrand += total;

      computed.push({
        name: String(it.name || ''),
        spec: String(it.spec || ''),
        qty: qty,
        unitPrice: unitPrice,
        supply: supply,
        vat: vat,
        total: total,
        note: String(it.note || '')
      });
    }

    return {
      taxMode: mode,
      items: computed,
      totalSupply: totalSupply,
      totalVat: totalVat,
      totalGrand: totalGrand,
      koreanWords: '일금 ' + numberToKoreanWords(totalGrand)
    };
  }

  /**
   * 2026·2027 부가가치세 계산 (일반과세자 vs 간이과세자 비교)
   */
  function calculateVAT(params) {
    var p = params || {};
    var annualGrossSales = Math.max(0, toNum(p.annualGrossSales)); // 부가세 포함 총 매출(공급대가)
    var annualGrossPurchases = Math.max(0, toNum(p.annualGrossPurchases)); // 부가세 포함 매입액(세금계산서·카드 등)
    var cardSales = Math.max(0, Math.min(annualGrossSales, toNum(p.cardSales))); // 신용카드·현금영수증 매출(부가세 포함)
    var priorSupplySales = Math.max(0, toNum(p.priorSupplySales)); // 직전 연도 공급가액
    var isCorporation = Boolean(p.isCorporation);
    var industryId = p.industryId || 'retail';

    var industry = SIMPLIFIED_INDUSTRIES[0];
    for (var i = 0; i < SIMPLIFIED_INDUSTRIES.length; i++) {
      if (SIMPLIFIED_INDUSTRIES[i].id === industryId) {
        industry = SIMPLIFIED_INDUSTRIES[i];
        break;
      }
    }

    // 1. 일반과세자
    var genSalesSupply = Math.round(annualGrossSales / 1.1);
    var genSalesVat = annualGrossSales - genSalesSupply;
    var genPurchaseSupply = Math.round(annualGrossPurchases / 1.1);
    var genPurchaseVat = annualGrossPurchases - genPurchaseSupply;
    var genBeforeCredit = genSalesVat - genPurchaseVat;

    var cardEligible = !isCorporation && priorSupplySales <= CARD_ELIGIBLE_PRIOR_SALES;
    var rawCardCredit = cardEligible ? Math.min(CARD_DEDUCTION_CAP, Math.round(cardSales * CARD_DEDUCTION_RATE)) : 0;
    var genCardCredit = genBeforeCredit > 0 ? Math.min(genBeforeCredit, rawCardCredit) : 0;
    var genFinalPayable = genBeforeCredit - genCardCredit; // 음수면 환급

    // 2. 간이과세자
    var simplifiedEligible = !isCorporation && annualGrossSales < industry.limit;
    var simplifiedExempt = simplifiedEligible && annualGrossSales < SIMPLIFIED_EXEMPT_LIMIT;
    var simpSalesVat = Math.round(annualGrossSales * industry.rate * 0.1);
    var simpPurchaseCredit = Math.round(annualGrossPurchases * SIMPLIFIED_PURCHASE_CREDIT_RATE);
    var simpBeforeCard = Math.max(0, simpSalesVat - simpPurchaseCredit);
    var simpCardCredit = cardEligible ? Math.min(simpBeforeCard, rawCardCredit) : 0;
    var simpCalculatedPayable = Math.max(0, simpBeforeCard - simpCardCredit);
    var simpFinalPayable = simplifiedExempt ? 0 : simpCalculatedPayable;

    var taxSavingWithSimplified = simplifiedEligible ? (genFinalPayable - simpFinalPayable) : 0;

    return {
      industry: industry,
      cardEligible: cardEligible,
      rawCardCredit: rawCardCredit,
      general: {
        salesSupply: genSalesSupply,
        salesVat: genSalesVat,
        purchaseSupply: genPurchaseSupply,
        purchaseVat: genPurchaseVat,
        beforeCredit: genBeforeCredit,
        cardCredit: genCardCredit,
        finalPayable: genFinalPayable,
        isRefund: genFinalPayable < 0
      },
      simplified: {
        eligible: simplifiedEligible,
        exempt: simplifiedExempt,
        valueAddedRate: industry.rate,
        salesVat: simpSalesVat,
        purchaseCredit: simpPurchaseCredit,
        cardCredit: simpCardCredit,
        calculatedPayable: simpCalculatedPayable,
        finalPayable: simpFinalPayable
      },
      taxSavingWithSimplified: taxSavingWithSimplified
    };
  }

  /**
   * 3.3% 프리랜서 원천징수 & 2026 종합소득세 8구간(6%~45%) 환급/납부 시뮬레이터
   */
  function calculateIncomeTax(taxableBase) {
    var base = Math.max(0, Math.round(toNum(taxableBase)));
    var bracket = INCOME_TAX_BRACKETS[0];
    for (var i = 0; i < INCOME_TAX_BRACKETS.length; i++) {
      if (base <= INCOME_TAX_BRACKETS[i].limit) {
        bracket = INCOME_TAX_BRACKETS[i];
        break;
      }
    }
    var nationalTax = Math.max(0, Math.round(base * bracket.rate - bracket.deduction));
    var localTax = Math.round(nationalTax * 0.1);
    return {
      taxableBase: base,
      bracketLabel: bracket.label,
      marginalRate: bracket.rate,
      progressiveDeduction: bracket.deduction,
      nationalTax: nationalTax,
      localTax: localTax,
      totalTax: nationalTax + localTax
    };
  }

  function calculateFreelancer33(params) {
    var p = params || {};
    var annualGross = Math.max(0, Math.round(toNum(p.annualGross)));
    var expenseRatePct = Math.max(0, Math.min(95, toNum(p.expenseRatePct))); // 단순경비율 또는 필요경비율 (%)
    var incomeDeduction = Math.max(0, Math.round(toNum(p.incomeDeduction !== undefined ? p.incomeDeduction : 1500000))); // 기본공제 150만 등
    var taxCredit = Math.max(0, Math.round(toNum(p.taxCredit !== undefined ? p.taxCredit : 70000))); // 표준세액공제 7만 원

    var withheldNational = Math.round(annualGross * 0.03);
    var withheldLocal = Math.round(annualGross * 0.003);
    var withheldTotal = withheldNational + withheldLocal;
    var netReceived = annualGross - withheldTotal;

    var expenses = Math.round(annualGross * (expenseRatePct / 100));
    var businessIncome = Math.max(0, annualGross - expenses);
    var taxableBase = Math.max(0, businessIncome - incomeDeduction);

    var calc = calculateIncomeTax(taxableBase);
    var determinedNational = Math.max(0, calc.nationalTax - taxCredit);
    var determinedLocal = Math.round(determinedNational * 0.1);
    var determinedTotal = determinedNational + determinedLocal;

    var settlementDiff = determinedTotal - withheldTotal; // 음수 = 환급, 양수 = 추가납부

    return {
      annualGross: annualGross,
      withheldNational: withheldNational,
      withheldLocal: withheldLocal,
      withheldTotal: withheldTotal,
      netReceived: netReceived,
      expenseRatePct: expenseRatePct,
      expenses: expenses,
      businessIncome: businessIncome,
      incomeDeduction: incomeDeduction,
      taxableBase: taxableBase,
      bracketLabel: calc.bracketLabel,
      marginalRate: calc.marginalRate,
      calculatedNational: calc.nationalTax,
      taxCredit: taxCredit,
      determinedNational: determinedNational,
      determinedLocal: determinedLocal,
      determinedTotal: determinedTotal,
      settlementDiff: settlementDiff,
      isRefund: settlementDiff < 0,
      refundAmount: settlementDiff < 0 ? Math.abs(settlementDiff) : 0,
      additionalPayable: settlementDiff > 0 ? settlementDiff : 0
    };
  }

  /**
   * 대량 거래처 CSV 파싱 · 사업자번호 일괄 검증 · 매출/매입/부가세 합계표 산출
   * 형식: 거래일,구분(매출|매입),거래처명,사업자번호,품목,공급가액,부가세
   */
  function parseLedgerCSV(csvText) {
    var lines = String(csvText || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(function (l) { return l.length > 0; });

    if (lines.length === 0) {
      return { rows: [], summary: { salesSupply: 0, salesVat: 0, purchaseSupply: 0, purchaseVat: 0, netVatPayable: 0, invalidBizCount: 0 } };
    }

    var startIdx = 0;
    if (/거래일|date|구분|거래처/i.test(lines[0])) {
      startIdx = 1;
    }

    var rows = [];
    var salesSupply = 0;
    var salesVat = 0;
    var purchaseSupply = 0;
    var purchaseVat = 0;
    var invalidBizCount = 0;

    for (var i = startIdx; i < lines.length; i++) {
      var cols = lines[i].split(',').map(function (c) { return c.trim().replace(/^"|"$/g, ''); });
      if (cols.length < 6) continue;
      var date = cols[0];
      var type = cols[1].indexOf('매입') !== -1 || /purchase|buy/i.test(cols[1]) ? '매입' : '매출';
      var partner = cols[2];
      var bizCheck = validateBizNo(cols[3]);
      if (!bizCheck.valid) invalidBizCount++;
      var item = cols[4];
      var supply = Math.round(toNum(cols[5].replace(/,/g, '')));
      var vat = cols[6] !== undefined && cols[6] !== ''
        ? Math.round(toNum(cols[6].replace(/,/g, '')))
        : Math.round(supply * 0.1);
      var total = supply + vat;

      if (type === '매출') {
        salesSupply += supply;
        salesVat += vat;
      } else {
        purchaseSupply += supply;
        purchaseVat += vat;
      }

      rows.push({
        date: date,
        type: type,
        partner: partner,
        bizNo: bizCheck.formatted || cols[3],
        bizValid: bizCheck.valid,
        item: item,
        supply: supply,
        vat: vat,
        total: total
      });
    }

    return {
      rows: rows,
      summary: {
        rowCount: rows.length,
        salesSupply: salesSupply,
        salesVat: salesVat,
        purchaseSupply: purchaseSupply,
        purchaseVat: purchaseVat,
        netVatPayable: salesVat - purchaseVat,
        invalidBizCount: invalidBizCount
      }
    };
  }

  function exportLedgerBOMCSV(ledgerResult) {
    var rows = (ledgerResult && ledgerResult.rows) ? ledgerResult.rows : [];
    var header = ['거래일', '구분', '거래처명', '사업자등록번호', '번호검증', '품목', '공급가액', '부가세', '합계금액'];
    var esc = function (v) {
      var s = String(v == null ? '' : v);
      if (/[",\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    var out = [header.join(',')];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      out.push([
        esc(r.date),
        esc(r.type),
        esc(r.partner),
        esc(r.bizNo),
        esc(r.bizValid ? '정상' : '오류'),
        esc(r.item),
        r.supply,
        r.vat,
        r.total
      ].join(','));
    }
    return '\uFEFF' + out.join('\r\n');
  }

  return {
    SIMPLIFIED_LIMIT_GENERAL: SIMPLIFIED_LIMIT_GENERAL,
    SIMPLIFIED_LIMIT_RENTAL: SIMPLIFIED_LIMIT_RENTAL,
    SIMPLIFIED_EXEMPT_LIMIT: SIMPLIFIED_EXEMPT_LIMIT,
    SIMPLIFIED_INDUSTRIES: SIMPLIFIED_INDUSTRIES,
    INCOME_TAX_BRACKETS: INCOME_TAX_BRACKETS,
    formatKRW: formatKRW,
    formatBizNo: formatBizNo,
    validateBizNo: validateBizNo,
    numberToKoreanWords: numberToKoreanWords,
    calculateDocument: calculateDocument,
    calculateVAT: calculateVAT,
    calculateIncomeTax: calculateIncomeTax,
    calculateFreelancer33: calculateFreelancer33,
    parseLedgerCSV: parseLedgerCSV,
    exportLedgerBOMCSV: exportLedgerBOMCSV
  };
});
