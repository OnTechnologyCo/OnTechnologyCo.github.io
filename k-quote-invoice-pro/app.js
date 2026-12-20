(function () {
  'use strict';

  const E = window.KQuoteInvoiceEngine;
  const STORAGE_PROFILE_KEY = 'kqi_supplier_profile_v1';
  const STORAGE_AR_KEY = 'kqi_ar_rows_v1';

  const todayIso = new Date().toISOString().slice(0, 10);

  let quoteItems = [
    { name: '브랜드 리뉴얼 기획 및 시안', spec: '시안 2종 / 수정 2회', qty: 1, unit: '식', unitPrice: 1200000, note: '' },
    { name: '스마트스토어 상세페이지 제작', spec: '가로 860px / 10섹션', qty: 2, unit: '건', unitPrice: 350000, note: '' },
    { name: '제품 누끼·배너 이미지 패키지', spec: '대표이미지 5종 + 배너 3종', qty: 1, unit: '식', unitPrice: 250000, note: '' }
  ];

  let volumeTiers = [
    { label: '기본 (1~9개)', qty: 1, discountPct: 0 },
    { label: '소량 (10개↑)', qty: 10, discountPct: 5 },
    { label: '중량 (50개↑)', qty: 50, discountPct: 10 },
    { label: '대량 (100개↑)', qty: 100, discountPct: 15 },
    { label: '특판 (500개↑)', qty: 500, discountPct: 22 }
  ];

  let arRows = loadArRows();

  function fmt(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR');
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function $(id) {
    return document.getElementById(id);
  }

  function loadArRows() {
    try {
      const raw = localStorage.getItem(STORAGE_AR_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    const d1 = new Date(Date.now() - 4 * 86400000).toISOString().slice(0, 10);
    const d2 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
    const d3 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    return [
      { id: 'ar-1', client: '(주)한빛커머스', project: '상세페이지 1차 잔금', amount: 1100000, dueDate: d1, paid: false },
      { id: 'ar-2', client: '블루웨이브 스튜디오', project: '월간 유지보수 정산', amount: 550000, dueDate: d2, paid: false },
      { id: 'ar-3', client: '네오리테일', project: 'B2B 특판 100개 납품', amount: 1402500, dueDate: d3, paid: false }
    ];
  }

  function saveArRows() {
    try { localStorage.setItem(STORAGE_AR_KEY, JSON.stringify(arRows)); } catch (_) {}
  }

  function loadSupplierProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.bizno) $('sup-bizno').value = p.bizno;
      if (p.name) $('sup-name').value = p.name;
      if (p.ceo) $('sup-ceo').value = p.ceo;
      if (p.type) $('sup-type').value = p.type;
      if (p.addr) $('sup-addr').value = p.addr;
      if (p.bank) $('sup-bank').value = p.bank;
    } catch (_) {}
  }

  function saveSupplierProfile() {
    const p = {
      bizno: $('sup-bizno').value,
      name: $('sup-name').value,
      ceo: $('sup-ceo').value,
      type: $('sup-type').value,
      addr: $('sup-addr').value,
      bank: $('sup-bank').value
    };
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(p));
      alert('공급자 사업자 정보가 브라우저에 안전하게 저장되었습니다.');
    } catch (_) {
      alert('브라우저 저장소 접근이 제한되어 있습니다.');
    }
  }

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      $(btn.dataset.tab).classList.add('active');
      if (btn.dataset.tab === 'tab-ar') renderMessageTemplate();
    });
  });

  // Stamp SVG Generator
  function buildStampSvg(name, style) {
    if (style === 'none') return '';
    const clean = (name || '직인').replace(/\(주\)|주식회사|\s+/g, '').slice(0, 4) || '직인';
    const top = clean.slice(0, 2);
    const bot = clean.slice(2, 4) || '지인';
    if (style === 'square') {
      return (
        '<svg viewBox="0 0 64 64" width="58" height="58" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="3" y="3" width="58" height="58" rx="4" fill="none" stroke="#dc2626" stroke-width="3"/>' +
        '<text x="32" y="28" text-anchor="middle" fill="#dc2626" font-size="16" font-weight="700">' + esc(top) + '</text>' +
        '<text x="32" y="49" text-anchor="middle" fill="#dc2626" font-size="16" font-weight="700">' + esc(bot) + '</text>' +
        '</svg>'
      );
    }
    return (
      '<svg viewBox="0 0 64 64" width="58" height="58" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="32" cy="32" r="29" fill="none" stroke="#dc2626" stroke-width="3"/>' +
      '<circle cx="32" cy="32" r="24" fill="none" stroke="#dc2626" stroke-width="1"/>' +
      '<text x="32" y="29" text-anchor="middle" fill="#dc2626" font-size="14" font-weight="700">' + esc(top) + '</text>' +
      '<text x="32" y="46" text-anchor="middle" fill="#dc2626" font-size="14" font-weight="700">' + esc(bot) + '</text>' +
      '</svg>'
    );
  }

  // Render Tab 1: Document Builder & A4 Preview
  function renderDocument() {
    const bizCheck = E.validateBizNo($('sup-bizno').value);
    const hintEl = $('sup-bizno-hint');
    if ($('sup-bizno').value.trim()) {
      hintEl.textContent = (bizCheck.valid ? '✓ ' : '⚠ ') + bizCheck.reason + ' (' + bizCheck.formatted + ')';
      hintEl.className = 'hint ' + (bizCheck.valid ? 'ok' : 'danger');
    } else {
      hintEl.textContent = '';
    }

    const taxMode = $('doc-tax-mode').value;
    const calc = E.calculateDocumentTotals(quoteItems, { taxMode: taxMode });

    // Editable table
    const tbody = $('items-tbody');
    tbody.innerHTML = calc.items.map(function (it, idx) {
      return (
        '<tr>' +
        '<td><input type="text" data-idx="' + idx + '" data-field="name" value="' + esc(it.name) + '"/></td>' +
        '<td><input type="text" data-idx="' + idx + '" data-field="spec" value="' + esc(it.spec) + '"/></td>' +
        '<td><input type="number" min="0" step="1" data-idx="' + idx + '" data-field="qty" value="' + it.qty + '" style="text-align:right"/></td>' +
        '<td><input type="text" data-idx="' + idx + '" data-field="unit" value="' + esc(it.unit) + '"/></td>' +
        '<td><input type="number" min="0" step="100" data-idx="' + idx + '" data-field="unitPrice" value="' + it.unitPrice + '" style="text-align:right"/></td>' +
        '<td class="num">' + fmt(it.supply) + '</td>' +
        '<td class="num">' + fmt(it.vat) + '</td>' +
        '<td><button type="button" class="btn sm danger" data-del="' + idx + '">삭제</button></td>' +
        '</tr>'
      );
    }).join('');

    // Preview sheet
    $('p-doc-type').textContent = $('doc-type').value;
    $('p-doc-no').textContent = $('doc-no').value;
    $('p-doc-date').textContent = $('doc-date').value;
    $('p-doc-valid').textContent = $('doc-valid').value;

    $('p-client-name').textContent = $('client-name').value;
    $('p-client-contact').textContent = $('client-contact').value;
    $('p-client-project').textContent = $('client-project').value;
    $('p-client-bizno').textContent = $('client-bizno').value || '-';

    $('p-sup-bizno').textContent = bizCheck.formatted || $('sup-bizno').value;
    $('p-sup-name').textContent = $('sup-name').value;
    $('p-sup-ceo').textContent = $('sup-ceo').value;
    $('p-sup-type').textContent = $('sup-type').value;
    $('p-sup-addr').textContent = $('sup-addr').value;
    $('p-sup-bank').textContent = $('sup-bank').value;
    $('p-stamp-box').innerHTML = buildStampSvg($('sup-name').value, $('doc-stamp-style').value);

    const taxLabel = taxMode === 'tax_exempt' ? '면세' : '부가세 포함';
    $('p-tax-mode-label').textContent = taxLabel;
    $('p-korean-total').textContent = calc.koreanTotal;
    $('p-grand-total').textContent = '₩' + fmt(calc.grandTotal);
    $('p-supply-total').textContent = fmt(calc.supplyTotal);
    $('p-vat-total').textContent = fmt(calc.vatTotal);
    $('p-doc-notes').textContent = $('doc-notes').value;

    $('p-items-tbody').innerHTML = calc.items.map(function (it) {
      return (
        '<tr>' +
        '<td class="ctr">' + it.index + '</td>' +
        '<td>' + esc(it.name) + '</td>' +
        '<td>' + esc(it.spec) + '</td>' +
        '<td class="num">' + fmt(it.qty) + '</td>' +
        '<td class="ctr">' + esc(it.unit) + '</td>' +
        '<td class="num">' + fmt(it.unitPrice) + '</td>' +
        '<td class="num">' + fmt(it.supply) + '</td>' +
        '<td class="num">' + fmt(it.vat) + '</td>' +
        '</tr>'
      );
    }).join('');
  }

  $('items-tbody').addEventListener('input', function (e) {
    const t = e.target;
    if (!t.dataset || t.dataset.idx === undefined) return;
    const idx = Number(t.dataset.idx);
    const field = t.dataset.field;
    quoteItems[idx][field] = (field === 'qty' || field === 'unitPrice') ? Number(t.value) || 0 : t.value;
    renderDocument();
  });

  $('items-tbody').addEventListener('click', function (e) {
    const del = e.target.dataset && e.target.dataset.del;
    if (del !== undefined) {
      quoteItems.splice(Number(del), 1);
      if (quoteItems.length === 0) {
        quoteItems.push({ name: '', spec: '', qty: 1, unit: '식', unitPrice: 0, note: '' });
      }
      renderDocument();
    }
  });

  [
    'doc-type', 'doc-no', 'doc-date', 'doc-valid', 'doc-tax-mode', 'doc-stamp-style',
    'client-name', 'client-contact', 'client-project', 'client-bizno',
    'sup-bizno', 'sup-name', 'sup-ceo', 'sup-type', 'sup-addr', 'sup-bank', 'doc-notes'
  ].forEach(function (id) {
    $(id).addEventListener('input', renderDocument);
    $(id).addEventListener('change', renderDocument);
  });

  $('btn-add-item').addEventListener('click', function () {
    quoteItems.push({ name: '추가 품목', spec: '', qty: 1, unit: '식', unitPrice: 100000, note: '' });
    renderDocument();
  });

  $('btn-save-profile').addEventListener('click', saveSupplierProfile);
  $('btn-print-doc').addEventListener('click', function () { window.print(); });

  $('btn-copy-summary').addEventListener('click', function () {
    const calc = E.calculateDocumentTotals(quoteItems, { taxMode: $('doc-tax-mode').value });
    const text = [
      '[' + $('doc-type').value.replace(/\s+/g, '') + ' 요약] ' + $('client-project').value,
      '수신: ' + $('client-name').value + ' / 발행: ' + $('sup-name').value,
      '공급가액: ' + fmt(calc.supplyTotal) + '원 | 부가세: ' + fmt(calc.vatTotal) + '원',
      '최종 합계: ' + fmt(calc.grandTotal) + '원 (' + calc.koreanTotal + ')',
      '품목: ' + calc.items.map(function (i) { return i.name + '(' + i.qty + i.unit + ')'; }).join(', ')
    ].join('\n');
    navigator.clipboard.writeText(text).then(function () {
      alert('견적 요약 텍스트가 클립보드에 복사되었습니다.');
    });
  });

  $('btn-export-items-csv').addEventListener('click', function () {
    const calc = E.calculateDocumentTotals(quoteItems, { taxMode: $('doc-tax-mode').value });
    const csv = E.exportItemsCsv(calc.items);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ($('doc-no').value || 'quote') + '_items.csv';
    a.click();
  });

  $('input-items-csv').addEventListener('change', function (e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const buf = new Uint8Array(reader.result);
      let text = '';
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (_) {
        text = new TextDecoder('euc-kr').decode(buf);
      }
      const parsed = E.parseItemsCsv(text);
      if (parsed.length > 0) {
        quoteItems = parsed;
        renderDocument();
      } else {
        alert('CSV에서 유효한 품목 행을 찾지 못했습니다.');
      }
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  });

  $('btn-export-json').addEventListener('click', function () {
    const payload = {
      docType: $('doc-type').value,
      docNo: $('doc-no').value,
      docDate: $('doc-date').value,
      docValid: $('doc-valid').value,
      taxMode: $('doc-tax-mode').value,
      client: {
        name: $('client-name').value,
        contact: $('client-contact').value,
        project: $('client-project').value,
        bizno: $('client-bizno').value
      },
      supplier: {
        bizno: $('sup-bizno').value,
        name: $('sup-name').value,
        ceo: $('sup-ceo').value,
        type: $('sup-type').value,
        addr: $('sup-addr').value,
        bank: $('sup-bank').value
      },
      notes: $('doc-notes').value,
      items: quoteItems
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = ($('doc-no').value || 'quote') + '.json';
    a.click();
  });

  $('input-import-json').addEventListener('change', function (e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const d = JSON.parse(reader.result);
        if (d.docType) $('doc-type').value = d.docType;
        if (d.docNo) $('doc-no').value = d.docNo;
        if (d.docDate) $('doc-date').value = d.docDate;
        if (d.docValid) $('doc-valid').value = d.docValid;
        if (d.taxMode) $('doc-tax-mode').value = d.taxMode;
        if (d.client) {
          $('client-name').value = d.client.name || '';
          $('client-contact').value = d.client.contact || '';
          $('client-project').value = d.client.project || '';
          $('client-bizno').value = d.client.bizno || '';
        }
        if (d.supplier) {
          $('sup-bizno').value = d.supplier.bizno || '';
          $('sup-name').value = d.supplier.name || '';
          $('sup-ceo').value = d.supplier.ceo || '';
          $('sup-type').value = d.supplier.type || '';
          $('sup-addr').value = d.supplier.addr || '';
          $('sup-bank').value = d.supplier.bank || '';
        }
        if (d.notes !== undefined) $('doc-notes').value = d.notes;
        if (Array.isArray(d.items) && d.items.length > 0) quoteItems = d.items;
        renderDocument();
      } catch (_) {
        alert('올바른 견적서 JSON 파일이 아닙니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  });

  $('btn-load-sample').addEventListener('click', function () {
    quoteItems = [
      { name: 'B2B 쇼핑몰 기능 고도화 개발', spec: '반응형 웹 + 관리자 대시보드', qty: 1, unit: '식', unitPrice: 3500000, note: '' },
      { name: '결제·정산 API 연동 및 테스트', spec: 'PG사 표준 모듈 연동', qty: 1, unit: '식', unitPrice: 1200000, note: '' },
      { name: '초기 운영 안정화 기술지원', spec: '납품 후 2개월', qty: 2, unit: '개월', unitPrice: 300000, note: '' }
    ];
    $('client-project').value = 'B2B 주문·정산 시스템 고도화 구축';
    renderDocument();
  });

  // Render Tab 2: VAT Reverse & 3.3% / 8.8%
  function renderTaxTab() {
    const vr = E.calculateVatReverse($('vat-total-input').value, $('vat-round-mode').value);
    $('res-vat-supply').textContent = fmt(vr.supply) + '원';
    $('res-vat-tax').textContent = fmt(vr.vat) + '원';
    $('res-vat-total').textContent = fmt(vr.total) + '원';
    $('res-vat-korean').textContent = '한글 표기: 일금 ' + E.numberToKoreanCurrency(vr.total) + ' 정 (공급가 ' + fmt(vr.supply) + '원 + 세액 ' + fmt(vr.vat) + '원)';

    const w33 = E.calculateWithholding33($('w33-amount').value, $('w33-dir').value);
    $('res-w33-gross').textContent = fmt(w33.gross) + '원';
    $('res-w33-tax').textContent = fmt(w33.totalTax) + '원';
    $('res-w33-tax-detail').textContent = '소득세 ' + fmt(w33.incomeTax) + '원 + 지방세 ' + fmt(w33.localTax) + '원';
    $('res-w33-net').textContent = fmt(w33.net) + '원';
    $('res-w33-note').textContent = w33.smallExempt
      ? '✓ 소액부징수 해당 (소득세 1,000원 미만 / 계약금 33,330원 이하) → 원천징수세액 0원!'
      : '실효 원천징수율 ' + w33.effectiveRate + '% (원단위 절사 적용). 다음 해 5월 종합소득세 신고 시 기납부세액으로 정산됩니다.';

    const baseAmt = Number($('cmp-amount').value) || 0;
    const expRate = Number($('cmp-exp-rate').value);
    const c33 = E.calculateWithholding33(baseAmt, 'forward');
    const c88 = E.calculateOtherIncome88(baseAmt, expRate);
    const invVat = Math.round(baseAmt * 0.1);

    $('cmp-tbody').innerHTML = [
      '<tr><td><strong>프리랜서 3.3% (사업소득)</strong></td><td class="num">' + fmt(c33.gross) + '원</td><td class="num">-' + fmt(c33.totalTax) + '원</td><td class="num"><strong>' + fmt(c33.net) + '원</strong></td><td>' + (c33.smallExempt ? '소액부징수 면제' : '지속·반복 용역, 5월 종소세 정산') + '</td></tr>',
      '<tr><td><strong>기타소득 (' + (expRate === 60 ? '8.8%' : '22%') + ')</strong></td><td class="num">' + fmt(c88.gross) + '원</td><td class="num">-' + fmt(c88.totalTax) + '원</td><td class="num"><strong>' + fmt(c88.net) + '원</strong></td><td>' + (c88.minExempt ? '과세최저한(소득금액 5만원 이하) 비과세' : '일시적 강연·자문, 연 300만원 이하 분리과세 선택 가능') + '</td></tr>',
      '<tr><td><strong>전자세금계산서 (사업자 10%)</strong></td><td class="num">' + fmt(baseAmt + invVat) + '원</td><td class="num">+' + fmt(invVat) + '원 (VAT)</td><td class="num"><strong>' + fmt(baseAmt + invVat) + '원</strong></td><td>부가세 ' + fmt(invVat) + '원은 부가세 신고 시 납부 (실매출 ' + fmt(baseAmt) + '원)</td></tr>'
    ].join('');
  }

  ['vat-total-input', 'vat-round-mode', 'w33-dir', 'w33-amount', 'cmp-amount', 'cmp-exp-rate'].forEach(function (id) {
    $(id).addEventListener('input', renderTaxTab);
    $(id).addEventListener('change', renderTaxTab);
  });

  // Render Tab 3: B2B Volume Pricing
  function renderPricingTab() {
    const res = E.calculateVolumePricing({
      unitCost: $('vp-unit-cost').value,
      extraUnitCost: $('vp-extra-cost').value,
      targetMarginPct: $('vp-target-margin').value,
      basePrice: $('vp-base-price').value,
      tiers: volumeTiers
    });

    $('vp-kpi-cost').textContent = fmt(res.totalUnitCost) + '원';
    $('vp-kpi-rec').textContent = fmt(res.recommendedPrice) + '원';
    $('vp-kpi-base').textContent = fmt(res.basePrice) + '원';

    $('vp-tbody').innerHTML = res.tiers.map(function (t, idx) {
      const pillCls = t.status === 'loss' ? 'danger' : (t.status === 'danger' ? 'danger' : (t.status === 'caution' ? 'warn' : 'ok'));
      const pillTxt = t.status === 'loss' ? '적자 경고' : (t.status === 'danger' ? '저마진 위험' : (t.status === 'caution' ? '마진 주의' : '정상'));
      return (
        '<tr>' +
        '<td>' + esc(t.label) + '</td>' +
        '<td class="num"><input type="number" min="1" data-vp-idx="' + idx + '" data-vp-field="qty" value="' + t.qty + '" style="width:76px;text-align:right"/></td>' +
        '<td class="num"><input type="number" min="0" max="90" data-vp-idx="' + idx + '" data-vp-field="discountPct" value="' + t.discountPct + '" style="width:68px;text-align:right"/></td>' +
        '<td class="num">' + fmt(t.unitSupply) + '원</td>' +
        '<td class="num">' + fmt(t.unitInclVat) + '원</td>' +
        '<td class="num" style="color:' + (t.unitProfit <= 0 ? '#f87171' : '#4ade80') + '">' + fmt(t.unitProfit) + '원</td>' +
        '<td class="num">' + t.marginPct + '%</td>' +
        '<td class="num">' + fmt(t.orderTotal) + '원</td>' +
        '<td><span class="pill ' + pillCls + '">' + pillTxt + '</span> <button type="button" class="btn sm" data-send-quote="' + idx + '">견적서 추가</button></td>' +
        '</tr>'
      );
    }).join('');
  }

  $('vp-tbody').addEventListener('input', function (e) {
    const t = e.target;
    if (t.dataset && t.dataset.vpIdx !== undefined) {
      const idx = Number(t.dataset.vpIdx);
      volumeTiers[idx][t.dataset.vpField] = Number(t.value) || 0;
      renderPricingTab();
    }
  });

  $('vp-tbody').addEventListener('click', function (e) {
    const idx = e.target.dataset && e.target.dataset.sendQuote;
    if (idx !== undefined) {
      const res = E.calculateVolumePricing({
        unitCost: $('vp-unit-cost').value,
        extraUnitCost: $('vp-extra-cost').value,
        targetMarginPct: $('vp-target-margin').value,
        basePrice: $('vp-base-price').value,
        tiers: volumeTiers
      });
      const tier = res.tiers[Number(idx)];
      quoteItems.push({
        name: $('vp-item-name').value || 'B2B 납품 품목',
        spec: tier.label + ' (' + tier.discountPct + '% 할인)',
        qty: tier.qty,
        unit: '개',
        unitPrice: tier.unitSupply,
        note: ''
      });
      renderDocument();
      document.querySelector('[data-tab="tab-doc"]').click();
    }
  });

  ['vp-item-name', 'vp-unit-cost', 'vp-extra-cost', 'vp-target-margin', 'vp-base-price'].forEach(function (id) {
    $(id).addEventListener('input', renderPricingTab);
  });

  // Render Tab 4: Deadline, AR & Messages
  function renderDeadline() {
    const dl = E.calculateTaxInvoiceDeadline($('dl-supply-date').value, $('dl-supply-amount').value, todayIso);
    if (!dl.valid) return;
    $('dl-deadline').textContent = dl.deadline;
    $('dl-status-sub').textContent = dl.isOverdue
      ? '기한 경과 (' + Math.abs(dl.daysRemaining) + '일 지남)'
      : '마감까지 D-' + dl.daysRemaining + (dl.weekendShifted ? ' (주말 보정)' : '');
    $('dl-late-pen').textContent = fmt(dl.lateIssuancePenalty) + '원';
    $('dl-non-pen').textContent = fmt(dl.nonIssuancePenalty) + '원';
    $('dl-hint').textContent =
      '공급일(' + dl.supplyDate + ') 기준 다음 달 10일까지 발급해야 가산세가 없습니다. ' +
      '기한 초과 후 해당 과세기간 확정신고기한 내 발급 시 지연발급 1%(' + fmt(dl.lateIssuancePenalty) + '원), 미발급 시 2%(' + fmt(dl.nonIssuancePenalty) + '원)가 부과됩니다.';
  }

  function renderMessageTemplate() {
    const calc = E.calculateDocumentTotals(quoteItems, { taxMode: $('doc-tax-mode').value });
    $('msg-output').value = E.generateBusinessMessage($('msg-type').value, {
      supplierName: $('sup-name').value,
      clientName: $('client-name').value.replace(/\s*귀하\s*$/, ''),
      projectName: $('client-project').value,
      amount: calc.grandTotal,
      dueDate: $('msg-due').value,
      bankInfo: $('sup-bank').value
    });
  }

  function renderArTable() {
    const summary = E.analyzeReceivables(arRows, todayIso);
    $('ar-total-unpaid').textContent = fmt(summary.totalUnpaid) + '원';
    $('ar-overdue-amt').textContent = fmt(summary.overdueAmount) + '원';
    $('ar-overdue-cnt').textContent = summary.overdueCount + '건 연체';
    $('ar-soon-cnt').textContent = summary.dueSoonCount + '건';
    $('ar-paid-amt').textContent = fmt(summary.paidAmount) + '원';

    $('ar-tbody').innerHTML = summary.items.map(function (it, idx) {
      let badge = '<span class="pill ok">정상</span>';
      if (it.status === 'paid') badge = '<span class="pill muted">입금완료</span>';
      else if (it.status === 'overdue') badge = '<span class="pill danger">연체 ' + Math.abs(it.daysDiff) + '일</span>';
      else if (it.status === 'due_soon') badge = '<span class="pill warn">임박 D-' + it.daysDiff + '</span>';

      return (
        '<tr>' +
        '<td><input type="text" data-ar-idx="' + idx + '" data-ar-field="client" value="' + esc(it.client) + '"/></td>' +
        '<td><input type="text" data-ar-idx="' + idx + '" data-ar-field="project" value="' + esc(it.project) + '"/></td>' +
        '<td><input type="number" min="0" step="1000" data-ar-idx="' + idx + '" data-ar-field="amount" value="' + it.amount + '" style="text-align:right"/></td>' +
        '<td><input type="date" data-ar-idx="' + idx + '" data-ar-field="dueDate" value="' + esc(it.dueDate) + '"/></td>' +
        '<td>' + badge + '</td>' +
        '<td><input type="checkbox" data-ar-idx="' + idx + '" data-ar-field="paid" ' + (it.paid ? 'checked' : '') + ' style="width:auto"/></td>' +
        '<td><button type="button" class="btn sm danger" data-ar-del="' + idx + '">삭제</button></td>' +
        '</tr>'
      );
    }).join('');
  }

  $('ar-tbody').addEventListener('input', function (e) {
    const t = e.target;
    if (t.dataset && t.dataset.arIdx !== undefined) {
      const idx = Number(t.dataset.arIdx);
      const f = t.dataset.arField;
      arRows[idx][f] = f === 'paid' ? t.checked : (f === 'amount' ? Number(t.value) || 0 : t.value);
      saveArRows();
      renderArTable();
    }
  });

  $('ar-tbody').addEventListener('change', function (e) {
    const t = e.target;
    if (t.dataset && t.dataset.arField === 'paid') {
      arRows[Number(t.dataset.arIdx)].paid = t.checked;
      saveArRows();
      renderArTable();
    }
  });

  $('ar-tbody').addEventListener('click', function (e) {
    const del = e.target.dataset && e.target.dataset.arDel;
    if (del !== undefined) {
      arRows.splice(Number(del), 1);
      saveArRows();
      renderArTable();
    }
  });

  $('btn-add-ar').addEventListener('click', function () {
    arRows.push({ id: 'ar-' + Date.now(), client: '신규 거래처', project: '용역/납품 건', amount: 1100000, dueDate: todayIso, paid: false });
    saveArRows();
    renderArTable();
  });

  ['dl-supply-date', 'dl-supply-amount'].forEach(function (id) {
    $(id).addEventListener('input', renderDeadline);
    $(id).addEventListener('change', renderDeadline);
  });

  ['msg-type', 'msg-due'].forEach(function (id) {
    $(id).addEventListener('input', renderMessageTemplate);
    $(id).addEventListener('change', renderMessageTemplate);
  });

  $('btn-copy-msg').addEventListener('click', function () {
    navigator.clipboard.writeText($('msg-output').value).then(function () {
      alert('비즈니스 안내문이 클립보드에 복사되었습니다.');
    });
  });

  // Init defaults
  $('doc-date').value = todayIso;
  $('dl-supply-date').value = todayIso;
  $('msg-due').value = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  loadSupplierProfile();
  renderDocument();
  renderTaxTab();
  renderPricingTab();
  renderDeadline();
  renderArTable();
  renderMessageTemplate();
})();
