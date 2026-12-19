(function () {
  'use strict';
  var E = window.KYearEndEngine;
  var lastCsvRows = [];

  function $(id) { return document.getElementById(id); }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원'; }
  function clearEl(el) { while (el.firstChild) el.removeChild(el.firstChild); }

  function mk(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function readMainInput() {
    return {
      grossSalary: $('grossSalary').value,
      withheldNationalTax: $('withheldNationalTax').value,
      fourInsuranceDeduction: $('fourInsuranceDeduction').value,
      housingSavings: $('housingSavings').value,
      hasSpouse: $('hasSpouse').checked,
      childrenCount: $('childrenCount').value,
      otherDependents: $('otherDependents').value,
      seniorCount: $('seniorCount').value,
      disabledCount: $('disabledCount').value,
      marriageCredit: $('marriageCredit').checked,
      creditCard: $('creditCard').value,
      debitCard: $('debitCard').value,
      traditionalMarket: $('traditionalMarket').value,
      publicTransit: $('publicTransit').value,
      pensionSavings: $('pensionSavings').value,
      irp: $('irp').value,
      annualRent: $('annualRent').value,
      hometownDonation: $('hometownDonation').value,
      insurance: $('insurance').value,
      medical: $('medical').value,
      education: $('education').value
    };
  }

  function applyPreset(data) {
    Object.keys(data).forEach(function (k) {
      var el = $(k);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = Boolean(data[k]);
      else el.value = data[k];
    });
    renderAll();
  }

  function addRow(tbody, label, valText) {
    var tr = mk('tr');
    tr.appendChild(mk('td', '', label));
    tr.appendChild(mk('td', 'num', valText));
    tbody.appendChild(tr);
  }

  function renderMainAndDec31() {
    var input = readMainInput();
    var r = E.calcYearEndSettlement(input);

    var hero = $('kpi-hero');
    var isRefund = r.refundOrPayable >= 0;
    hero.className = 'kpi-hero ' + (isRefund ? 'refund' : 'payable');
    $('kpi-status-label').textContent = isRefund
      ? '예상 환급액 (지방소득세 포함)'
      : '예상 추가납부액 (지방소득세 포함)';
    $('kpi-refund-amount').textContent = (isRefund ? '+' : '-') + won(Math.abs(r.refundOrPayable));
    $('kpi-sub-text').textContent = '실효세율 ' + r.effectiveTaxRate.toFixed(2) + '% · 적용 구간: ' + r.bracket.label;

    $('val-taxbase').textContent = won(r.taxBase);
    $('val-calctax').textContent = won(r.calculatedTax);
    $('val-determined').textContent = won(r.determinedTotalTax);
    $('val-withheld').textContent = won(r.withheldTotalTax);

    var tbody = $('breakdown-tbody');
    clearEl(tbody);
    addRow(tbody, '총급여액', won(r.grossSalary));
    addRow(tbody, '(-) 근로소득공제', '-' + won(r.earnedIncomeDeduction));
    addRow(tbody, '근로소득금액', won(r.earnedIncome));
    addRow(tbody, '(-) 인적공제', '-' + won(r.personalDeduction));
    addRow(tbody, '(-) 4대보험 소득공제', '-' + won(r.fourInsuranceDeduction));
    addRow(tbody, '(-) 신용·체크카드 소득공제 (기본한도 ' + (r.card.baseCap / 10000) + '만)', '-' + won(r.card.totalDeduction));
    addRow(tbody, '(-) 주택청약 소득공제', '-' + won(r.housingSavingsDeduction));
    addRow(tbody, '과세표준', won(r.taxBase));
    addRow(tbody, '산출세액 (국세)', won(r.calculatedTax));
    addRow(tbody, '(-) 근로소득세액공제', '-' + won(r.credits.earnedCredit));
    addRow(tbody, '(-) 자녀세액공제', '-' + won(r.credits.childCredit));
    addRow(tbody, '(-) 연금저축·IRP 세액공제', '-' + won(r.credits.pension.credit));
    addRow(tbody, '(-) 월세 세액공제', '-' + won(r.credits.rent.credit));
    addRow(tbody, '(-) 특별/표준·기부금·결혼 세액공제', '-' + won(r.credits.others.totalOtherCredits));
    addRow(tbody, '결정세액 (국세 / 지방소득세)', won(r.determinedNationalTax) + ' / ' + won(r.determinedLocalTax));

    var hlBox = $('highlights-list');
    clearEl(hlBox);
    if (r.year2026Highlights.length === 0) {
      hlBox.appendChild(mk('div', 'badge-item', '2026 개정세법 기본 세율·공제 기준이 적용되었습니다. (자녀·월세·결혼 항목 입력 시 추가 혜택 자동 진단)'));
    } else {
      r.year2026Highlights.forEach(function (txt) {
        hlBox.appendChild(mk('div', 'badge-item', txt));
      });
    }

    // Tab 2: Dec 31 Action Plan
    var plan = E.buildDec31ActionPlan(input);
    $('dec31-total-save').textContent = '+' + won(plan.totalPotentialExtraSavings);
    $('dec31-sub').textContent = plan.actions.length > 0
      ? '총 ' + plan.actions.length + '개의 12월 31일 전 절세 액션이 탐지되었습니다.'
      : '이미 주요 세액·소득공제 한도를 최적 수준으로 채우셨습니다!';

    var actionsBox = $('dec31-actions');
    clearEl(actionsBox);
    plan.actions.forEach(function (a) {
      var card = mk('div', 'action-card ' + a.priority.toLowerCase());
      card.appendChild(mk('div', 'action-title', '[' + a.priority + '] ' + a.title));
      card.appendChild(mk('div', 'action-detail', a.detail));
      if (a.additionalSavings > 0) {
        card.appendChild(mk('div', 'action-save', '추가 예상 환급/절세액: +' + won(a.additionalSavings)));
      }
      actionsBox.appendChild(card);
    });
  }

  function renderDualIncome() {
    var spouseA = {
      grossSalary: $('dual-a-gross').value,
      withheldNationalTax: 0,
      creditCard: $('dual-a-card').value
    };
    var spouseB = {
      grossSalary: $('dual-b-gross').value,
      withheldNationalTax: 0,
      creditCard: $('dual-b-card').value
    };
    var shared = {
      childrenCount: $('dual-children').value,
      otherDependents: $('dual-deps').value,
      medical: $('dual-medical').value,
      education: $('dual-edu').value
    };
    var res = E.optimizeDualIncome(spouseA, spouseB, shared);
    var box = $('dual-result-box');
    clearEl(box);

    var hero = mk('div', 'kpi-hero refund');
    hero.appendChild(mk('div', 'kpi-label', '최적 분산 적용 시 최악 조합 대비 부부 합산 절세액'));
    hero.appendChild(mk('div', 'kpi-amount', '+' + won(res.savingsVsWorst)));
    hero.appendChild(mk('div', 'kpi-sub',
      '최적 부부 합산 결정세액: ' + won(res.optimal.combinedTax) +
      ' (A 몰아주기: ' + won(res.allToA.combinedTax) + ' / B 몰아주기: ' + won(res.allToB.combinedTax) + ')'
    ));
    box.appendChild(hero);

    var alloc = res.optimalAllocation;
    var tbl = mk('table');
    var thead = mk('thead');
    var htr = mk('tr');
    htr.appendChild(mk('th', '', '공통 공제 항목'));
    htr.appendChild(mk('th', '', '최적 배분 대상'));
    thead.appendChild(htr);
    tbl.appendChild(thead);

    var tb = mk('tbody');
    var items = [
      ['부양자녀 (인적·자녀세액·2026 카드한도)', alloc.children ? '배우자 A' : '배우자 B'],
      ['기타 부양가족 (부모님 등)', alloc.dependents ? '배우자 A' : '배우자 B'],
      ['가족 의료비 (총급여 3% 문턱 적용)', alloc.medical ? '배우자 A' : '배우자 B'],
      ['가족 교육비·예체능 학원비', alloc.education ? '배우자 A' : '배우자 B']
    ];
    items.forEach(function (pair) {
      var tr = mk('tr');
      tr.appendChild(mk('td', '', pair[0]));
      tr.appendChild(mk('td', '', pair[1]));
      tb.appendChild(tr);
    });
    tbl.appendChild(tb);
    box.appendChild(tbl);
  }

  function renderCsv() {
    var parsed = E.parseBulkCsv($('csv-input').value);
    lastCsvRows = parsed.rows;
    var s = parsed.summary;

    var grid = $('csv-summary-grid');
    clearEl(grid);
    [
      ['정산 대상 인원', s.count + '명'],
      ['총 환급 예정액', '+' + won(s.totalRefund)],
      ['총 추가납부 징수액', '-' + won(s.totalPayable)],
      ['회사 순환급 유출/유입', (s.netCashflow >= 0 ? '환급 우위 ' : '징수 우위 ') + won(Math.abs(s.netCashflow))]
    ].forEach(function (pair) {
      var m = mk('div', 'kpi-mini');
      m.appendChild(mk('div', 'k', pair[0]));
      m.appendChild(mk('div', 'v', pair[1]));
      grid.appendChild(m);
    });

    var tbody = $('csv-tbody');
    clearEl(tbody);
    parsed.rows.forEach(function (r) {
      var tr = mk('tr');
      tr.appendChild(mk('td', '', r.name));
      tr.appendChild(mk('td', 'num', won(r.grossSalary)));
      tr.appendChild(mk('td', 'num', won(r.taxBase)));
      tr.appendChild(mk('td', 'num', won(r.determinedTotalTax)));
      tr.appendChild(mk('td', 'num', won(r.withheldTotalTax)));
      var rp = mk('td', 'num', (r.refundOrPayable >= 0 ? '+' : '-') + won(Math.abs(r.refundOrPayable)));
      rp.style.fontWeight = '800';
      rp.style.color = r.refundOrPayable >= 0 ? '#059669' : '#dc2626';
      tr.appendChild(rp);
      tr.appendChild(mk('td', 'num', r.effectiveTaxRate.toFixed(2) + '%'));
      tbody.appendChild(tr);
    });
  }

  function renderAll() {
    renderMainAndDec31();
  }

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      $(btn.getAttribute('data-tab')).classList.add('active');
    });
  });

  // Live bindings
  document.querySelectorAll('#tab-sim input').forEach(function (inp) {
    inp.addEventListener('input', renderMainAndDec31);
    inp.addEventListener('change', renderMainAndDec31);
  });

  $('preset-single').addEventListener('click', function () {
    applyPreset({
      grossSalary: 52000000, withheldNationalTax: 2800000, fourInsuranceDeduction: '',
      housingSavings: 1200000, hasSpouse: false, childrenCount: 0, otherDependents: 0,
      seniorCount: 0, disabledCount: 0, marriageCredit: false,
      creditCard: 13000000, debitCard: 6000000, traditionalMarket: 500000, publicTransit: 800000,
      pensionSavings: 4000000, irp: 2000000, annualRent: 6000000, hometownDonation: 100000,
      insurance: 1000000, medical: 500000, education: 0
    });
  });

  $('preset-family').addEventListener('click', function () {
    applyPreset({
      grossSalary: 68000000, withheldNationalTax: 4800000, fourInsuranceDeduction: '',
      housingSavings: 2400000, hasSpouse: true, childrenCount: 2, otherDependents: 0,
      seniorCount: 0, disabledCount: 0, marriageCredit: false,
      creditCard: 18000000, debitCard: 12000000, traditionalMarket: 1500000, publicTransit: 1000000,
      pensionSavings: 6000000, irp: 3000000, annualRent: 0, hometownDonation: 100000,
      insurance: 1000000, medical: 2800000, education: 3500000
    });
  });

  $('preset-high').addEventListener('click', function () {
    applyPreset({
      grossSalary: 110000000, withheldNationalTax: 14500000, fourInsuranceDeduction: '',
      housingSavings: 0, hasSpouse: true, childrenCount: 1, otherDependents: 1,
      seniorCount: 1, disabledCount: 0, marriageCredit: false,
      creditCard: 30000000, debitCard: 12000000, traditionalMarket: 1000000, publicTransit: 600000,
      pensionSavings: 6000000, irp: 3000000, annualRent: 0, hometownDonation: 100000,
      insurance: 1000000, medical: 4000000, education: 3000000
    });
  });

  $('btn-auto-ins').addEventListener('click', function () {
    var est = E.estimateAnnualFourInsurance($('grossSalary').value);
    $('fourInsuranceDeduction').value = est.total;
    renderMainAndDec31();
  });

  $('btn-print').addEventListener('click', function () { window.print(); });

  $('btn-save-json').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(readMainInput(), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'k-yearend-tax-2026.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('btn-load-json').addEventListener('click', function () { $('json-file-input').click(); });
  $('json-file-input').addEventListener('change', function (ev) {
    var f = ev.target.files && ev.target.files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () {
      try { applyPreset(JSON.parse(String(reader.result))); } catch (_) { /* ignore invalid json */ }
    };
    reader.readAsText(f);
  });

  $('btn-run-dual').addEventListener('click', renderDualIncome);

  var SAMPLE_CSV = [
    '이름,총급여,기납부소득세,배우자,자녀수,신용카드,체크카드,연금IRP,월세,기부금',
    '김민수,52000000,2800000,0,0,13000000,6000000,6000000,6000000,100000',
    '이서연,68000000,4800000,1,2,18000000,12000000,9000000,0,100000',
    '박준호,42000000,1650000,0,0,11000000,4500000,3000000,4800000,100000',
    '최지우,96000000,10800000,1,1,26000000,8000000,9000000,0,100000',
    '정현우,36000000,980000,0,0,9500000,3000000,0,4200000,0'
  ].join('\n');

  $('btn-csv-sample').addEventListener('click', function () {
    $('csv-input').value = SAMPLE_CSV;
    renderCsv();
  });
  $('btn-csv-run').addEventListener('click', renderCsv);
  $('btn-csv-export').addEventListener('click', function () {
    if (lastCsvRows.length === 0) renderCsv();
    var csvOut = E.exportBulkCsv(lastCsvRows);
    var blob = new Blob([csvOut], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'k-yearend-hr-batch-2026.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // Initial render
  $('csv-input').value = SAMPLE_CSV;
  renderMainAndDec31();
  renderDualIncome();
  renderCsv();
})();
