/**
 * K-Quote, Invoice & 3.3% Pro Engine (v1.0)
 * 100% browser-local Korean B2B quotation, transaction statement,
 * VAT reverse, 3.3%/8.8% withholding, volume pricing & tax-invoice deadline engine.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KQuoteInvoiceEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function roundByMode(value, mode) {
    const n = Number(value) || 0;
    if (mode === 'floor') return Math.floor(n);
    if (mode === 'ceil') return Math.ceil(n);
    return Math.round(n);
  }

  /**
   * Truncate to nearest 10 KRW (국고금 관리법 원단위 절사)
   */
  function floorTo10(value) {
    const n = Number(value) || 0;
    return Math.floor(n / 10) * 10;
  }

  /**
   * Format 10-digit Korean business registration number as XXX-XX-XXXXX
   */
  function formatBizNo(raw) {
    const digits = String(raw || '').replace(/\D/g, '').slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 5) return digits.slice(0, 3) + '-' + digits.slice(3);
    return digits.slice(0, 3) + '-' + digits.slice(3, 5) + '-' + digits.slice(5);
  }

  /**
   * Validate Korean 10-digit Business Registration Number (국세청 체크섬)
   */
  function validateBizNo(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (digits.length !== 10) {
      return { valid: false, formatted: formatBizNo(digits), reason: '10자리 숫자여야 합니다.' };
    }
    const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += Number(digits[i]) * weights[i];
    }
    sum += Math.floor((Number(digits[8]) * 5) / 10);
    const check = (10 - (sum % 10)) % 10;
    const ok = check === Number(digits[9]);
    return {
      valid: ok,
      formatted: formatBizNo(digits),
      reason: ok ? '유효한 사업자등록번호 형식입니다.' : '체크섬이 일치하지 않습니다.'
    };
  }

  /**
   * Convert integer KRW amount to formal Korean Hangul currency text
   * e.g., 1234500 -> "일백이십삼만사천오백원"
   */
  function numberToKoreanCurrency(amount) {
    const num = Math.trunc(Number(amount) || 0);
    if (num === 0) return '영원';
    const isNeg = num < 0;
    let abs = Math.abs(num);

    const digits = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
    const smallUnits = ['', '십', '백', '천'];
    const bigUnits = ['', '만', '억', '조', '경'];

    const parts = [];
    let bigIdx = 0;
    while (abs > 0) {
      const chunk = abs % 10000;
      if (chunk > 0) {
        let chunkStr = '';
        let temp = chunk;
        for (let i = 0; i < 4 && temp > 0; i++) {
          const d = temp % 10;
          if (d > 0) {
            chunkStr = digits[d] + smallUnits[i] + chunkStr;
          }
          temp = Math.floor(temp / 10);
        }
        parts.unshift(chunkStr + bigUnits[bigIdx]);
      }
      abs = Math.floor(abs / 10000);
      bigIdx++;
    }

    return (isNeg ? '마이너스 ' : '') + parts.join('') + '원';
  }

  /**
   * Calculate line items and grand totals for Quotation / Transaction Statement / Receipt
   * taxMode: 'vat_separate' | 'vat_included' | 'tax_exempt'
   */
  function calculateDocumentTotals(items, options) {
    const opts = options || {};
    const taxMode = opts.taxMode || 'vat_separate';
    const roundMode = opts.roundMode || 'round';
    const vatRate = taxMode === 'tax_exempt' ? 0 : 0.1;

    let supplyTotal = 0;
    let vatTotal = 0;
    let grandTotal = 0;

    const computedItems = (items || []).map(function (item, idx) {
      const qty = Math.max(0, Number(item.qty) || 0);
      const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
      const rawAmount = qty * unitPrice;

      let supply = 0;
      let vat = 0;
      let total = 0;

      if (taxMode === 'vat_included') {
        total = roundByMode(rawAmount, roundMode);
        supply = roundByMode(total / 1.1, roundMode);
        vat = total - supply;
      } else if (taxMode === 'tax_exempt') {
        supply = roundByMode(rawAmount, roundMode);
        vat = 0;
        total = supply;
      } else {
        supply = roundByMode(rawAmount, roundMode);
        vat = roundByMode(supply * vatRate, roundMode);
        total = supply + vat;
      }

      supplyTotal += supply;
      vatTotal += vat;
      grandTotal += total;

      return {
        index: idx + 1,
        name: String(item.name || '').trim(),
        spec: String(item.spec || '').trim(),
        qty: qty,
        unit: String(item.unit || '식').trim() || '식',
        unitPrice: unitPrice,
        supply: supply,
        vat: vat,
        total: total,
        note: String(item.note || '').trim()
      };
    });

    return {
      taxMode: taxMode,
      items: computedItems,
      supplyTotal: supplyTotal,
      vatTotal: vatTotal,
      grandTotal: grandTotal,
      koreanTotal: '일금 ' + numberToKoreanCurrency(grandTotal) + ' 정'
    };
  }

  /**
   * Reverse-calculate supply price & 10% VAT from VAT-included total
   */
  function calculateVatReverse(totalAmount, roundMode) {
    const total = Math.max(0, Math.round(Number(totalAmount) || 0));
    const mode = roundMode || 'round';
    const supply = roundByMode(total / 1.1, mode);
    const vat = total - supply;
    return {
      total: total,
      supply: supply,
      vat: vat,
      effectiveVatRate: supply > 0 ? Number(((vat / supply) * 100).toFixed(2)) : 0
    };
  }

  /**
   * Freelancer 3.3% Withholding Tax Calculator (사업소득 원천징수)
   * - Income tax: 3% (10원 미만 절사)
   * - Local income tax: 10% of income tax = 0.3% (10원 미만 절사)
   * - 소액부징수: 소득세 < 1,000원 (지급액 <= 33,330원) -> 세액 0원
   */
  function calculateWithholding33(amount, direction) {
    const val = Math.max(0, Math.round(Number(amount) || 0));
    const dir = direction || 'forward';

    function forward(gross) {
      const rawIncomeTax = floorTo10(gross * 0.03);
      const smallExempt = rawIncomeTax < 1000;
      const incomeTax = smallExempt ? 0 : rawIncomeTax;
      const localTax = smallExempt ? 0 : floorTo10(incomeTax * 0.1);
      const totalTax = incomeTax + localTax;
      const net = gross - totalTax;
      return {
        gross: gross,
        incomeTax: incomeTax,
        localTax: localTax,
        totalTax: totalTax,
        net: net,
        smallExempt: smallExempt,
        effectiveRate: gross > 0 ? Number(((totalTax / gross) * 100).toFixed(3)) : 0
      };
    }

    if (dir === 'forward') {
      return forward(val);
    }

    // Reverse: target net -> minimum gross such that forward(gross).net >= targetNet
    if (val <= 33330) {
      return forward(val);
    }
    let est = Math.round(val / 0.967);
    let low = Math.max(0, est - 500);
    let high = est + 500;
    while (forward(high).net < val) high += 500;
    let best = forward(high);
    for (let g = low; g <= high; g++) {
      const r = forward(g);
      if (r.net >= val) {
        best = r;
        break;
      }
    }
    return best;
  }

  /**
   * Other Income 8.8% Withholding Tax Calculator (기타소득 원천징수)
   * - 필요경비 60% 인정 (강연·원고·자문 등) -> 과세표준 = 지급액 * 40%
   * - 과세최저한: 기타소득금액(40%) <= 50,000원 (즉 지급액 <= 125,000원) -> 비과세
   * - 소득세 = 소득금액 * 20% (실효 8%), 지방소득세 = 소득세 * 10% (실효 0.8%)
   */
  function calculateOtherIncome88(grossAmount, expenseRatePct) {
    const gross = Math.max(0, Math.round(Number(grossAmount) || 0));
    const expRate = expenseRatePct === undefined ? 60 : Math.min(100, Math.max(0, Number(expenseRatePct)));
    const expenseAmount = Math.floor((gross * expRate) / 100);
    const taxableIncome = gross - expenseAmount;
    const minExempt = taxableIncome <= 50000;
    const incomeTax = minExempt ? 0 : floorTo10(taxableIncome * 0.2);
    const localTax = minExempt ? 0 : floorTo10(incomeTax * 0.1);
    const totalTax = incomeTax + localTax;
    const net = gross - totalTax;

    return {
      gross: gross,
      expenseRatePct: expRate,
      expenseAmount: expenseAmount,
      taxableIncome: taxableIncome,
      minExempt: minExempt,
      incomeTax: incomeTax,
      localTax: localTax,
      totalTax: totalTax,
      net: net,
      effectiveRate: gross > 0 ? Number(((totalTax / gross) * 100).toFixed(3)) : 0
    };
  }

  /**
   * Compare 3.3% Freelancer vs 8.8% Other Income vs Tax Invoice (10% VAT)
   */
  function compareTaxMethods(contractAmount) {
    const base = Math.max(0, Math.round(Number(contractAmount) || 0));
    const w33 = calculateWithholding33(base, 'forward');
    const o88 = calculateOtherIncome88(base, 60);
    const invVat = Math.round(base * 0.1);
    return {
      baseAmount: base,
      freelancer33: w33,
      otherIncome88: o88,
      taxInvoice: {
        supply: base,
        vat: invVat,
        totalBilled: base + invVat,
        netBeforeIncomeTax: base
      }
    };
  }

  /**
   * B2B Volume Pricing & Tiered Discount Margin Simulator
   */
  function calculateVolumePricing(params) {
    const unitCost = Math.max(0, Number(params.unitCost) || 0);
    const extraUnitCost = Math.max(0, Number(params.extraUnitCost) || 0);
    const totalUnitCost = unitCost + extraUnitCost;
    const targetMarginPct = Math.min(95, Math.max(0, Number(params.targetMarginPct) || 30));
    const recommendedPrice = totalUnitCost > 0
      ? Math.ceil((totalUnitCost / (1 - targetMarginPct / 100)) / 100) * 100
      : 0;
    const basePrice = Number(params.basePrice) > 0 ? Number(params.basePrice) : recommendedPrice;

    const tiers = (params.tiers || [
      { label: '기본 (1~9개)', qty: 1, discountPct: 0 },
      { label: '소량 (10개↑)', qty: 10, discountPct: 5 },
      { label: '중량 (50개↑)', qty: 50, discountPct: 10 },
      { label: '대량 (100개↑)', qty: 100, discountPct: 15 },
      { label: '특판 (500개↑)', qty: 500, discountPct: 20 }
    ]).map(function (t) {
      const qty = Math.max(1, Math.round(Number(t.qty) || 1));
      const disc = Math.min(90, Math.max(0, Number(t.discountPct) || 0));
      const unitSupply = Math.round(basePrice * (1 - disc / 100));
      const unitVat = Math.round(unitSupply * 0.1);
      const unitInclVat = unitSupply + unitVat;
      const unitProfit = unitSupply - totalUnitCost;
      const marginPct = unitSupply > 0 ? Number(((unitProfit / unitSupply) * 100).toFixed(1)) : 0;
      const orderSupply = unitSupply * qty;
      const orderVat = Math.round(orderSupply * 0.1);
      const orderTotal = orderSupply + orderVat;
      const orderProfit = unitProfit * qty;
      let status = 'healthy';
      if (unitProfit <= 0) status = 'loss';
      else if (marginPct < 10) status = 'danger';
      else if (marginPct < targetMarginPct * 0.7) status = 'caution';

      return {
        label: t.label || (qty + '개'),
        qty: qty,
        discountPct: disc,
        unitSupply: unitSupply,
        unitVat: unitVat,
        unitInclVat: unitInclVat,
        unitProfit: unitProfit,
        marginPct: marginPct,
        orderSupply: orderSupply,
        orderVat: orderVat,
        orderTotal: orderTotal,
        orderProfit: orderProfit,
        status: status
      };
    });

    return {
      totalUnitCost: totalUnitCost,
      targetMarginPct: targetMarginPct,
      recommendedPrice: recommendedPrice,
      basePrice: basePrice,
      tiers: tiers
    };
  }

  /**
   * Calculate Korean Electronic Tax Invoice Issuance Deadline (익월 10일) & Penalties
   * supplyDateStr: 'YYYY-MM-DD', referenceDateStr: 'YYYY-MM-DD'
   */
  function calculateTaxInvoiceDeadline(supplyDateStr, supplyAmount, referenceDateStr) {
    const m = String(supplyDateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) {
      return { valid: false, reason: '올바른 공급일자(YYYY-MM-DD)를 입력하세요.' };
    }
    const year = Number(m[1]);
    const month = Number(m[2]); // 1-12
    const nextYear = month === 12 ? year + 1 : year;
    const nextMonth = month === 12 ? 1 : month + 1;

    // Next month 10th (UTC to avoid timezone drift)
    const deadline = new Date(Date.UTC(nextYear, nextMonth - 1, 10));
    const dow = deadline.getUTCDay(); // 0=Sun, 6=Sat
    let weekendShifted = false;
    if (dow === 6) {
      deadline.setUTCDate(12);
      weekendShifted = true;
    } else if (dow === 0) {
      deadline.setUTCDate(11);
      weekendShifted = true;
    }

    const pad = function (n) { return String(n).padStart(2, '0'); };
    const deadlineStr = deadline.getUTCFullYear() + '-' + pad(deadline.getUTCMonth() + 1) + '-' + pad(deadline.getUTCDate());

    let refDate;
    const rm = String(referenceDateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (rm) {
      refDate = new Date(Date.UTC(Number(rm[1]), Number(rm[2]) - 1, Number(rm[3])));
    } else {
      const now = new Date();
      refDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    }

    const diffDays = Math.round((deadline.getTime() - refDate.getTime()) / 86400000);
    const supply = Math.max(0, Math.round(Number(supplyAmount) || 0));

    return {
      valid: true,
      supplyDate: supplyDateStr,
      deadline: deadlineStr,
      weekendShifted: weekendShifted,
      daysRemaining: diffDays,
      isOverdue: diffDays < 0,
      lateIssuancePenalty: Math.round(supply * 0.01),   // 지연발급 1%
      nonIssuancePenalty: Math.round(supply * 0.02),    // 미발급 2%
      lateReceiptPenalty: Math.round(supply * 0.005)    // 매입자 지연수취 0.5%
    };
  }

  /**
   * Analyze Accounts Receivable (미수금) list
   */
  function analyzeReceivables(rows, referenceDateStr) {
    let refDate;
    const rm = String(referenceDateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (rm) {
      refDate = new Date(Date.UTC(Number(rm[1]), Number(rm[2]) - 1, Number(rm[3])));
    } else {
      const now = new Date();
      refDate = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    }

    let totalUnpaid = 0;
    let overdueAmount = 0;
    let overdueCount = 0;
    let dueSoonCount = 0;
    let paidAmount = 0;

    const items = (rows || []).map(function (r, idx) {
      const amount = Math.max(0, Math.round(Number(r.amount) || 0));
      const paid = Boolean(r.paid);
      let daysDiff = 0;
      const dm = String(r.dueDate || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (dm) {
        const due = new Date(Date.UTC(Number(dm[1]), Number(dm[2]) - 1, Number(dm[3])));
        daysDiff = Math.round((due.getTime() - refDate.getTime()) / 86400000);
      }

      let status = 'normal';
      if (paid) {
        status = 'paid';
        paidAmount += amount;
      } else {
        totalUnpaid += amount;
        if (daysDiff < 0) {
          status = 'overdue';
          overdueAmount += amount;
          overdueCount++;
        } else if (daysDiff <= 5) {
          status = 'due_soon';
          dueSoonCount++;
        }
      }

      return {
        id: r.id || ('ar-' + (idx + 1)),
        client: String(r.client || '').trim(),
        project: String(r.project || '').trim(),
        amount: amount,
        dueDate: String(r.dueDate || ''),
        paid: paid,
        daysDiff: daysDiff,
        status: status
      };
    });

    return {
      items: items,
      totalUnpaid: totalUnpaid,
      overdueAmount: overdueAmount,
      overdueCount: overdueCount,
      dueSoonCount: dueSoonCount,
      paidAmount: paidAmount
    };
  }

  /**
   * Generate polite Korean B2B email / KakaoTalk templates
   */
  function generateBusinessMessage(type, ctx) {
    const c = ctx || {};
    const supplier = c.supplierName || '(공급자 상호)';
    const client = c.clientName || '(거래처명)';
    const project = c.projectName || '요청하신 건';
    const amount = Number(c.amount || 0).toLocaleString('ko-KR') + '원';
    const dueDate = c.dueDate || '협의된 기일';
    const bank = c.bankInfo || '(입금 계좌번호)';

    if (type === 'quote_send') {
      return (
        '안녕하세요, ' + client + ' 담당자님.\n' +
        supplier + '입니다.\n\n' +
        '요청해주신 [' + project + '] 견적서를 송부드립니다.\n' +
        '- 견적 총액: ' + amount + ' (부가세 포함 기준)\n' +
        '- 유효기간: 발행일로부터 14일\n\n' +
        '검토 후 세부 조건이나 일정 조율이 필요하시면 언제든 회신 부탁드립니다.\n' +
        '감사합니다.\n' + supplier + ' 드림'
      );
    }
    if (type === 'invoice_notice') {
      return (
        '안녕하세요, ' + client + ' 담당자님.\n' +
        supplier + '입니다.\n\n' +
        '[' + project + '] 건에 대한 전자세금계산서 발행을 완료하였습니다.\n' +
        '- 발행 금액: ' + amount + '\n' +
        '- 입금 예정일: ' + dueDate + '\n' +
        '- 입금 계좌: ' + bank + '\n\n' +
        '국세청 홈택스(또는 수신 이메일)에서 확인 부탁드리며, 이상이 있으시면 말씀해 주세요.\n' +
        '감사합니다.'
      );
    }
    if (type === 'payment_remind_1') {
      return (
        '안녕하세요, ' + client + ' 담당자님. ' + supplier + '입니다.\n\n' +
        '바쁘신 업무 중에 연락드려 죄송합니다.\n' +
        '[' + project + '] 건 대금(' + amount + ', 예정일: ' + dueDate + ') 입금 확인이 아직 되지 않아 일정 확인차 연락드렸습니다.\n' +
        '- 입금 계좌: ' + bank + '\n\n' +
        '혹시 이미 이체해주셨거나 정산 일정에 변동이 있다면 편히 회신 부탁드립니다.\n' +
        '감사합니다.'
      );
    }
    return (
      '안녕하세요, ' + client + ' 담당자님. ' + supplier + '입니다.\n\n' +
      '지난번 안내드렸던 [' + project + '] 건 미수 대금(' + amount + ', 당초 예정일: ' + dueDate + ')이 아직 입금 확인되지 않아 재안내드립니다.\n' +
      '내부 회계 마감 일정상 정확한 입금 예정일 회신을 부탁드립니다.\n' +
      '- 입금 계좌: ' + bank + '\n\n' +
      '원활한 협업이 이어질 수 있도록 빠른 확인 부탁드립니다. 감사합니다.'
    );
  }

  /**
   * Parse CSV text into quote line items (handles quoted commas & Korean headers)
   */
  function parseCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseItemsCsv(csvText) {
    const lines = String(csvText || '')
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map(function (l) { return l.trim(); })
      .filter(Boolean);
    if (lines.length === 0) return [];

    const firstCols = parseCsvLine(lines[0]).map(function (c) { return c.toLowerCase(); });
    const hasHeader = firstCols.some(function (c) {
      return c.indexOf('품목') >= 0 || c.indexOf('name') >= 0 || c.indexOf('단가') >= 0 || c.indexOf('price') >= 0;
    });
    const startIdx = hasHeader ? 1 : 0;

    const items = [];
    for (let i = startIdx; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (!cols[0]) continue;
      const qty = Number(String(cols[2] || '1').replace(/[^0-9.-]/g, '')) || 1;
      const unitPrice = Number(String(cols[4] || cols[3] || '0').replace(/[^0-9.-]/g, '')) || 0;
      const unit = cols.length >= 5 ? (cols[3] || '식') : '식';
      const note = cols.length >= 6 ? cols[5] : '';
      items.push({
        name: cols[0],
        spec: cols[1] || '',
        qty: qty,
        unit: unit,
        unitPrice: unitPrice,
        note: note
      });
    }
    return items;
  }

  function exportItemsCsv(computedItems) {
    const header = ['품목명', '규격', '수량', '단위', '단가', '공급가액', '부가세', '합계', '비고'];
    const escapeCell = function (v) {
      const s = String(v === undefined || v === null ? '' : v);
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const rows = [header.join(',')];
    (computedItems || []).forEach(function (it) {
      rows.push([
        it.name, it.spec, it.qty, it.unit, it.unitPrice, it.supply, it.vat, it.total, it.note
      ].map(escapeCell).join(','));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  return {
    formatBizNo: formatBizNo,
    validateBizNo: validateBizNo,
    numberToKoreanCurrency: numberToKoreanCurrency,
    calculateDocumentTotals: calculateDocumentTotals,
    calculateVatReverse: calculateVatReverse,
    calculateWithholding33: calculateWithholding33,
    calculateOtherIncome88: calculateOtherIncome88,
    compareTaxMethods: compareTaxMethods,
    calculateVolumePricing: calculateVolumePricing,
    calculateTaxInvoiceDeadline: calculateTaxInvoiceDeadline,
    analyzeReceivables: analyzeReceivables,
    generateBusinessMessage: generateBusinessMessage,
    parseItemsCsv: parseItemsCsv,
    exportItemsCsv: exportItemsCsv
  };
});
