(function () {
  'use strict';

  var E = window.KBizInvoiceTaxEngine;
  if (!E) return;

  var $ = function (id) { return document.getElementById(id); };

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // Tabs
  var tabButtons = document.querySelectorAll('.tab-btn');
  var panels = document.querySelectorAll('.panel');
  tabButtons.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var target = btn.getAttribute('data-tab');
      tabButtons.forEach(function (b) { b.classList.toggle('active', b === btn); });
      panels.forEach(function (p) { p.classList.toggle('active', p.id === target); });
    });
  });

  // --- SVG Korean Red Company Seal (직인) ---
  function renderSealSVG(container, nameText) {
    clearNode(container);
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '54');
    svg.setAttribute('height', '54');
    svg.setAttribute('viewBox', '0 0 60 60');

    var rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '4');
    rect.setAttribute('y', '4');
    rect.setAttribute('width', '52');
    rect.setAttribute('height', '52');
    rect.setAttribute('rx', '6');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', '#dc2626');
    rect.setAttribute('stroke-width', '2.5');
    svg.appendChild(rect);

    var clean = String(nameText || '대표').replace(/\s+/g, '').slice(0, 4);
    var line1 = clean.slice(0, 2) || '대표';
    var line2 = (clean.slice(2, 4) || '인') + (clean.length <= 2 ? '인' : '');

    var t1 = document.createElementNS(ns, 'text');
    t1.setAttribute('x', '30');
    t1.setAttribute('y', '26');
    t1.setAttribute('text-anchor', 'middle');
    t1.setAttribute('fill', '#dc2626');
    t1.setAttribute('font-size', '14');
    t1.setAttribute('font-weight', '800');
    t1.textContent = line1;
    svg.appendChild(t1);

    var t2 = document.createElementNS(ns, 'text');
    t2.setAttribute('x', '30');
    t2.setAttribute('y', '45');
    t2.setAttribute('text-anchor', 'middle');
    t2.setAttribute('fill', '#dc2626');
    t2.setAttribute('font-size', '14');
    t2.setAttribute('font-weight', '800');
    t2.textContent = line2;
    svg.appendChild(t2);

    container.appendChild(svg);
  }

  // --- TAB 1: Document Generator ---
  var docItems = [
    { name: 'AI 업무 자동화 워크플로우 구축 (n8n)', spec: '식', qty: 1, unitPrice: 1500000 },
    { name: '스마트스토어·쿠팡 정산 대시보드 연동', spec: '식', qty: 1, unitPrice: 800000 },
    { name: '운영 매뉴얼 및 30일 기술지원', spec: '월', qty: 1, unitPrice: 200000 }
  ];

  function updateBizStatus(inputId, msgId) {
    var val = $(inputId).value.trim();
    var msg = $(msgId);
    if (!val) {
      msg.textContent = '';
      msg.className = 'hint';
      return;
    }
    var res = E.validateBizNo(val);
    msg.textContent = (res.valid ? '✓ ' : '✗ ') + res.reason + ' (' + res.formatted + ')';
    msg.className = 'hint ' + (res.valid ? 'ok' : 'err');
  }

  function renderDocItemsEditor() {
    var tbody = $('doc-items-editor');
    clearNode(tbody);
    var calc = E.calculateDocument(docItems, $('doc-tax-mode').value);

    docItems.forEach(function (item, idx) {
      var tr = document.createElement('tr');
      var cItem = calc.items[idx];

      var tdName = document.createElement('td');
      var inName = document.createElement('input');
      inName.type = 'text';
      inName.value = item.name;
      inName.addEventListener('input', function () {
        docItems[idx].name = inName.value;
        renderDocPreviewOnly();
      });
      tdName.appendChild(inName);

      var tdSpec = document.createElement('td');
      var inSpec = document.createElement('input');
      inSpec.type = 'text';
      inSpec.value = item.spec;
      inSpec.addEventListener('input', function () {
        docItems[idx].spec = inSpec.value;
        renderDocPreviewOnly();
      });
      tdSpec.appendChild(inSpec);

      var tdQty = document.createElement('td');
      tdQty.className = 'num';
      var inQty = document.createElement('input');
      inQty.type = 'number';
      inQty.min = '0';
      inQty.value = String(item.qty);
      inQty.addEventListener('input', function () {
        docItems[idx].qty = Number(inQty.value) || 0;
        renderDocPreviewOnly();
        refreshRowAmounts();
      });
      tdQty.appendChild(inQty);

      var tdPrice = document.createElement('td');
      tdPrice.className = 'num';
      var inPrice = document.createElement('input');
      inPrice.type = 'number';
      inPrice.min = '0';
      inPrice.step = '1000';
      inPrice.value = String(item.unitPrice);
      inPrice.addEventListener('input', function () {
        docItems[idx].unitPrice = Number(inPrice.value) || 0;
        renderDocPreviewOnly();
        refreshRowAmounts();
      });
      tdPrice.appendChild(inPrice);

      var tdSup = el('td', 'num', E.formatKRW(cItem.supply));
      tdSup.setAttribute('data-role', 'row-sup-' + idx);
      var tdVat = el('td', 'num', E.formatKRW(cItem.vat));
      tdVat.setAttribute('data-role', 'row-vat-' + idx);

      var tdDel = document.createElement('td');
      var btnDel = el('button', 'btn btn-danger', '삭제');
      btnDel.type = 'button';
      btnDel.addEventListener('click', function () {
        docItems.splice(idx, 1);
        renderDocItemsEditor();
        renderDocPreviewOnly();
      });
      tdDel.appendChild(btnDel);

      tr.appendChild(tdName);
      tr.appendChild(tdSpec);
      tr.appendChild(tdQty);
      tr.appendChild(tdPrice);
      tr.appendChild(tdSup);
      tr.appendChild(tdVat);
      tr.appendChild(tdDel);
      tbody.appendChild(tr);
    });
  }

  function refreshRowAmounts() {
    var calc = E.calculateDocument(docItems, $('doc-tax-mode').value);
    calc.items.forEach(function (c, idx) {
      var supEl = document.querySelector('[data-role="row-sup-' + idx + '"]');
      var vatEl = document.querySelector('[data-role="row-vat-' + idx + '"]');
      if (supEl) supEl.textContent = E.formatKRW(c.supply);
      if (vatEl) vatEl.textContent = E.formatKRW(c.vat);
    });
  }

  function renderDocPreviewOnly() {
    var docType = $('doc-type').value;
    var taxMode = $('doc-tax-mode').value;
    var taxLabel = taxMode === 'exclusive' ? '부가세 별도 (10%)' : (taxMode === 'inclusive' ? '부가세 포함 (역산)' : '면세 (0%)');

    $('pv-title').textContent = docType.split('').join(' ');
    $('pv-number').textContent = $('doc-number').value;
    $('pv-date').textContent = $('doc-date').value;
    $('pv-taxmode').textContent = taxLabel;

    $('pv-cli-name').textContent = $('cli-name').value;
    $('pv-cli-attn').textContent = $('cli-attn').value;
    $('pv-cli-bizno').textContent = E.formatBizNo($('cli-bizno').value);
    $('pv-valid').textContent = $('doc-valid').value;

    $('pv-sup-name').textContent = $('sup-name').value;
    $('pv-sup-ceo').textContent = $('sup-ceo').value;
    $('pv-sup-bizno').textContent = E.formatBizNo($('sup-bizno').value);
    $('pv-sup-addr').textContent = $('sup-addr').value;
    $('pv-sup-contact').textContent = $('sup-contact').value;

    renderSealSVG($('pv-seal'), $('sup-ceo').value);
    updateBizStatus('sup-bizno', 'sup-bizno-msg');
    updateBizStatus('cli-bizno', 'cli-bizno-msg');

    var calc = E.calculateDocument(docItems, taxMode);
    $('pv-korean-words').textContent = calc.koreanWords;
    $('pv-grand-total').textContent = calc.totalGrand.toLocaleString('ko-KR');
    $('pv-sum-supply').textContent = E.formatKRW(calc.totalSupply);
    $('pv-sum-vat').textContent = E.formatKRW(calc.totalVat);
    $('pv-bank').textContent = $('doc-bank').value;
    $('pv-note').textContent = $('doc-note').value;

    var pvBody = $('pv-items-body');
    clearNode(pvBody);
    calc.items.forEach(function (it, idx) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', String(idx + 1)));
      tr.appendChild(el('td', '', it.name));
      tr.appendChild(el('td', '', it.spec));
      tr.appendChild(el('td', 'num', it.qty.toLocaleString('ko-KR')));
      tr.appendChild(el('td', 'num', it.unitPrice.toLocaleString('ko-KR')));
      tr.appendChild(el('td', 'num', it.supply.toLocaleString('ko-KR')));
      tr.appendChild(el('td', 'num', it.vat.toLocaleString('ko-KR')));
      pvBody.appendChild(tr);
    });
  }

  [
    'doc-type', 'doc-tax-mode', 'doc-number', 'doc-date',
    'sup-name', 'sup-ceo', 'sup-bizno', 'sup-contact', 'sup-addr',
    'cli-name', 'cli-attn', 'cli-bizno', 'doc-valid', 'doc-bank', 'doc-note'
  ].forEach(function (id) {
    $(id).addEventListener('input', function () {
      renderDocPreviewOnly();
      if (id === 'doc-tax-mode') refreshRowAmounts();
    });
  });

  $('btn-add-item').addEventListener('click', function () {
    docItems.push({ name: '신규 품목', spec: '개', qty: 1, unitPrice: 100000 });
    renderDocItemsEditor();
    renderDocPreviewOnly();
  });

  $('btn-print-doc').addEventListener('click', function () {
    window.print();
  });

  $('btn-save-json').addEventListener('click', function () {
    var payload = {
      docType: $('doc-type').value,
      taxMode: $('doc-tax-mode').value,
      docNumber: $('doc-number').value,
      docDate: $('doc-date').value,
      supplier: {
        name: $('sup-name').value,
        ceo: $('sup-ceo').value,
        bizNo: $('sup-bizno').value,
        contact: $('sup-contact').value,
        addr: $('sup-addr').value
      },
      client: {
        name: $('cli-name').value,
        attn: $('cli-attn').value,
        bizNo: $('cli-bizno').value
      },
      valid: $('doc-valid').value,
      bank: $('doc-bank').value,
      note: $('doc-note').value,
      items: docItems
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = ($('doc-number').value || 'kbiz-document') + '.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  $('btn-load-json').addEventListener('click', function () {
    $('file-load-json').click();
  });

  $('file-load-json').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var d = JSON.parse(String(reader.result || '{}'));
        if (d.docType) $('doc-type').value = d.docType;
        if (d.taxMode) $('doc-tax-mode').value = d.taxMode;
        if (d.docNumber) $('doc-number').value = d.docNumber;
        if (d.docDate) $('doc-date').value = d.docDate;
        if (d.supplier) {
          $('sup-name').value = d.supplier.name || '';
          $('sup-ceo').value = d.supplier.ceo || '';
          $('sup-bizno').value = d.supplier.bizNo || '';
          $('sup-contact').value = d.supplier.contact || '';
          $('sup-addr').value = d.supplier.addr || '';
        }
        if (d.client) {
          $('cli-name').value = d.client.name || '';
          $('cli-attn').value = d.client.attn || '';
          $('cli-bizno').value = d.client.bizNo || '';
        }
        if (d.valid !== undefined) $('doc-valid').value = d.valid;
        if (d.bank !== undefined) $('doc-bank').value = d.bank;
        if (d.note !== undefined) $('doc-note').value = d.note;
        if (Array.isArray(d.items)) docItems = d.items;
        renderDocItemsEditor();
        renderDocPreviewOnly();
      } catch (err) {
        window.alert('올바른 JSON 문서 파일이 아닙니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // --- TAB 2: VAT Calculator ---
  var indSelect = $('vat-industry');
  E.SIMPLIFIED_INDUSTRIES.forEach(function (ind) {
    var opt = document.createElement('option');
    opt.value = ind.id;
    opt.textContent = ind.label + ' (부가가치율 ' + Math.round(ind.rate * 100) + '%)';
    indSelect.appendChild(opt);
  });

  function renderVAT() {
    var res = E.calculateVAT({
      annualGrossSales: $('vat-sales').value,
      annualGrossPurchases: $('vat-purchases').value,
      industryId: $('vat-industry').value,
      cardSales: $('vat-card').value,
      priorSupplySales: $('vat-prior').value,
      isCorporation: $('vat-corp').value === 'corporation'
    });

    $('vat-gen-final').textContent = res.general.isRefund
      ? '환급 ' + E.formatKRW(Math.abs(res.general.finalPayable))
      : E.formatKRW(res.general.finalPayable);
    $('vat-gen-sub').textContent = '매출세액 ' + E.formatKRW(res.general.salesVat) + ' - 매입세액 ' + E.formatKRW(res.general.purchaseVat);

    if (!res.simplified.eligible) {
      $('vat-simp-final').textContent = '해당 없음';
      $('vat-simp-sub').textContent = '기준 초과 또는 법인 (일반과세 적용)';
      $('vat-saving').textContent = '0원';
      $('vat-saving-sub').textContent = '간이과세 적용 불가 구간';
    } else if (res.simplified.exempt) {
      $('vat-simp-final').textContent = '0원 (납부 면제)';
      $('vat-simp-sub').textContent = '연매출 4,800만 원 미만 납부의무 면제 (신고는 필수)';
      $('vat-saving').textContent = E.formatKRW(res.taxSavingWithSimplified);
      $('vat-saving-sub').textContent = '일반과세 대비 연간 절세액';
    } else {
      $('vat-simp-final').textContent = E.formatKRW(res.simplified.finalPayable);
      $('vat-simp-sub').textContent = '부가가치율 ' + Math.round(res.simplified.valueAddedRate * 100) + '% 적용';
      $('vat-saving').textContent = E.formatKRW(res.taxSavingWithSimplified);
      $('vat-saving-sub').textContent = res.taxSavingWithSimplified >= 0 ? '간이과세 유리' : '일반과세(매입환급) 유리';
    }

    $('vat-card-credit').textContent = E.formatKRW(res.rawCardCredit);
    $('vat-card-sub').textContent = res.cardEligible ? '납부세액 한도 내 자동 차감' : '법인 또는 직전 공급가액 10억 초과 제외';

    var body = $('vat-compare-body');
    clearNode(body);
    var rows = [
      ['매출세액', E.formatKRW(res.general.salesVat), res.simplified.eligible ? E.formatKRW(res.simplified.salesVat) : '-'],
      ['매입세액 공제', '-' + E.formatKRW(res.general.purchaseVat), res.simplified.eligible ? '-' + E.formatKRW(res.simplified.purchaseCredit) + ' (0.5%)' : '-'],
      ['신용카드 발행세액공제', '-' + E.formatKRW(res.general.cardCredit), res.simplified.eligible ? '-' + E.formatKRW(res.simplified.cardCredit) : '-'],
      ['납부의무 면제 여부', '해당 없음', res.simplified.exempt ? '면제 (4,800만 원 미만)' : (res.simplified.eligible ? '과세 대상' : '적용 불가')],
      ['최종 납부(환급)세액', E.formatKRW(res.general.finalPayable), res.simplified.eligible ? E.formatKRW(res.simplified.finalPayable) : '일반과세 적용']
    ];
    rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', r[0]));
      tr.appendChild(el('td', 'num', r[1]));
      tr.appendChild(el('td', 'num', r[2]));
      body.appendChild(tr);
    });
  }

  ['vat-sales', 'vat-purchases', 'vat-industry', 'vat-card', 'vat-prior', 'vat-corp'].forEach(function (id) {
    $(id).addEventListener('input', renderVAT);
    $(id).addEventListener('change', renderVAT);
  });

  // --- TAB 3: Freelancer 3.3% & Income Tax ---
  function renderBracketsTable() {
    var tbody = $('fl-brackets-body');
    clearNode(tbody);
    E.INCOME_TAX_BRACKETS.forEach(function (b) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', b.label));
      tr.appendChild(el('td', 'num', Math.round(b.rate * 100) + '%'));
      tr.appendChild(el('td', 'num', b.deduction > 0 ? E.formatKRW(b.deduction) : '-'));
      tbody.appendChild(tr);
    });
  }

  function renderFreelancer() {
    var res = E.calculateFreelancer33({
      annualGross: $('fl-gross').value,
      expenseRatePct: $('fl-expense').value,
      incomeDeduction: $('fl-deduction').value,
      taxCredit: $('fl-credit').value
    });

    $('fl-net').textContent = E.formatKRW(res.netReceived);
    $('fl-withheld-sub').textContent = '3.3% 기납부세액 ' + E.formatKRW(res.withheldTotal);

    $('fl-base').textContent = E.formatKRW(res.taxableBase);
    $('fl-bracket-sub').textContent = res.bracketLabel + ' · 경비 ' + E.formatKRW(res.expenses);

    $('fl-determined').textContent = E.formatKRW(res.determinedTotal);
    $('fl-det-sub').textContent = '소득세 ' + E.formatKRW(res.determinedNational) + ' + 지방세 ' + E.formatKRW(res.determinedLocal);

    var settleEl = $('fl-settlement');
    if (res.isRefund) {
      settleEl.textContent = '환급 +' + E.formatKRW(res.refundAmount);
      settleEl.className = 'kpi-val ok';
      $('fl-settlement-sub').textContent = '기납부 3.3% 대비 돌려받을 예상 금액';
    } else if (res.additionalPayable > 0) {
      settleEl.textContent = '추가납부 ' + E.formatKRW(res.additionalPayable);
      settleEl.className = 'kpi-val danger';
      $('fl-settlement-sub').textContent = '5월 종소세 신고 시 추가 납부 예상';
    } else {
      settleEl.textContent = '0원 (정산 완료)';
      settleEl.className = 'kpi-val';
      $('fl-settlement-sub').textContent = '기납부세액과 결정세액 일치';
    }
  }

  ['fl-gross', 'fl-expense', 'fl-deduction', 'fl-credit'].forEach(function (id) {
    $(id).addEventListener('input', renderFreelancer);
  });

  // --- TAB 4: Bulk CSV Ledger & BizNo Validator ---
  var SAMPLE_CSV = [
    '거래일,구분,거래처명,사업자번호,품목,공급가액,부가세',
    '2026-12-01,매출,(주)한빛커머스,220-81-62517,AI 자동화 구축,3500000,350000',
    '2026-12-05,매출,스마트셀러상사,120-88-00767,정산 대시보드 커스텀,2200000,220000',
    '2026-12-08,매입,클라우드호스팅코리아,211-87-66642,서버 인프라 이용료,600000,60000',
    '2026-12-12,매입,오피스문구유통,111-11-11111,사무용품(오류번호 테스트),150000,15000',
    '2026-12-15,매출,넥스트리테일,124-81-00998,월간 유지보수,1200000,120000',
    '2026-12-18,매입,디자인스튜디오온,105-87-52823,UI 에셋 외주,800000,80000'
  ].join('\n');

  var lastLedgerResult = null;

  function renderCSV() {
    lastLedgerResult = E.parseLedgerCSV($('csv-input').value);
    var s = lastLedgerResult.summary;

    $('csv-sales-sum').textContent = E.formatKRW(s.salesSupply);
    $('csv-sales-vat').textContent = '매출세액 ' + E.formatKRW(s.salesVat);
    $('csv-purch-sum').textContent = E.formatKRW(s.purchaseSupply);
    $('csv-purch-vat').textContent = '매입세액 ' + E.formatKRW(s.purchaseVat);
    $('csv-net-vat').textContent = s.netVatPayable < 0
      ? '환급 ' + E.formatKRW(Math.abs(s.netVatPayable))
      : E.formatKRW(s.netVatPayable);
    $('csv-net-sub').textContent = '총 ' + s.rowCount + '건 집계 완료';
    $('csv-invalid-cnt').textContent = s.invalidBizCount + '건';
    $('csv-invalid-cnt').className = 'kpi-val ' + (s.invalidBizCount > 0 ? 'danger' : 'ok');

    var tbody = $('csv-result-body');
    clearNode(tbody);
    lastLedgerResult.rows.forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', r.date));
      tr.appendChild(el('td', '', r.type));
      tr.appendChild(el('td', '', r.partner));
      tr.appendChild(el('td', '', r.bizNo));

      var tdValid = document.createElement('td');
      tdValid.appendChild(el('span', 'pill ' + (r.bizValid ? 'pill-ok' : 'pill-err'), r.bizValid ? '정상' : '오류'));
      tr.appendChild(tdValid);

      tr.appendChild(el('td', '', r.item));
      tr.appendChild(el('td', 'num', E.formatKRW(r.supply)));
      tr.appendChild(el('td', 'num', E.formatKRW(r.vat)));
      tr.appendChild(el('td', 'num', E.formatKRW(r.total)));
      tbody.appendChild(tr);
    });
  }

  $('btn-csv-parse').addEventListener('click', renderCSV);
  $('btn-csv-sample').addEventListener('click', function () {
    $('csv-input').value = SAMPLE_CSV;
    renderCSV();
  });
  $('btn-csv-export').addEventListener('click', function () {
    if (!lastLedgerResult) renderCSV();
    var csv = E.exportLedgerBOMCSV(lastLedgerResult);
    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'kbiz-vat-ledger-2026.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  // Initial render
  $('csv-input').value = SAMPLE_CSV;
  renderDocItemsEditor();
  renderDocPreviewOnly();
  renderVAT();
  renderBracketsTable();
  renderFreelancer();
  renderCSV();
})();
