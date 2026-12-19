(function () {
  'use strict';

  const E = window.KPayrollEngine;
  if (!E) return;

  const SAMPLE_CSV = [
    '성명,부서,기본급,비과세합계,연장시간,부양가족,자녀수',
    '김민수,개발팀,3800000,200000,8,1,0',
    '이서연,디자인팀,3200000,200000,4,2,1',
    '박지훈,영업팀,4500000,400000,0,3,2',
    '최유진,운영팀,2250000,200000,10,1,0',
    '정현우,경영지원,6800000,200000,0,2,0'
  ].join('\n');

  let lastBulkResult = null;

  function $(id) {
    return document.getElementById(id);
  }

  function won(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  }

  function signedWon(n) {
    const v = Math.round(Number(n) || 0);
    return (v > 0 ? '+' : '') + v.toLocaleString('ko-KR') + '원';
  }

  function makeEl(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }

  function renderSealSvg(companyName) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '54');
    svg.setAttribute('height', '54');
    svg.setAttribute('viewBox', '0 0 54 54');

    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '3');
    rect.setAttribute('width', '48');
    rect.setAttribute('height', '48');
    rect.setAttribute('rx', '6');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', '#b91c1c');
    rect.setAttribute('stroke-width', '2.5');
    svg.appendChild(rect);

    const clean = String(companyName || '대표인').replace(/\(주\)|주식회사|\s+/g, '').slice(0, 4) || '대표';
    const topTxt = clean.slice(0, 2);
    const botTxt = (clean.slice(2, 4) || '대표') + '인';

    const t1 = document.createElementNS(ns, 'text');
    t1.setAttribute('x', '27');
    t1.setAttribute('y', '24');
    t1.setAttribute('text-anchor', 'middle');
    t1.setAttribute('fill', '#b91c1c');
    t1.setAttribute('font-size', '12');
    t1.setAttribute('font-weight', '800');
    t1.textContent = topTxt;
    svg.appendChild(t1);

    const t2 = document.createElementNS(ns, 'text');
    t2.setAttribute('x', '27');
    t2.setAttribute('y', '41');
    t2.setAttribute('text-anchor', 'middle');
    t2.setAttribute('fill', '#b91c1c');
    t2.setAttribute('font-size', '12');
    t2.setAttribute('font-weight', '800');
    t2.textContent = botTxt.slice(0, 3);
    svg.appendChild(t2);

    const wrap = $('doc-seal');
    if (wrap) wrap.replaceChildren(svg);
  }

  function setupTabs() {
    const btns = document.querySelectorAll('.tab-btn');
    btns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const target = btn.getAttribute('data-tab');
        btns.forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.tab-panel').forEach(function (p) {
          p.classList.toggle('active', p.id === target);
        });
      });
    });
  }

  function readPayslipForm() {
    return {
      meta: {
        payPeriod: $('ps-period').value,
        company: $('ps-company').value,
        ceo: $('ps-ceo').value,
        bizRegNo: $('ps-bizno').value,
        payDate: $('ps-paydate').value,
        employeeName: $('ps-empname').value,
        employeeId: $('ps-empid').value,
        dept: $('ps-dept').value,
        bank: $('ps-bank').value
      },
      calc: {
        year: Number($('ps-year').value),
        baseSalary: Number($('ps-base').value),
        mealNonTax: Number($('ps-meal').value),
        carNonTax: Number($('ps-car').value),
        childcareNonTax: Number($('ps-childcare').value),
        overtimeHours: Number($('ps-ot').value),
        nightHours: Number($('ps-night').value),
        holidayHours: Number($('ps-holiday').value),
        bonusOtherTaxable: Number($('ps-bonus').value),
        dependents: Number($('ps-deps').value),
        children8to20: Number($('ps-children').value),
        withholdingRatio: Number($('ps-wh').value),
        companySize: $('ps-size').value,
        eiFreeze2027: $('ps-eifreeze').checked
      }
    };
  }

  function renderPayslip() {
    const data = readPayslipForm();
    const res = E.calculateMonthlyPayroll(data.calc);
    const biz = E.validateBizRegNo(data.meta.bizRegNo);
    const audit = E.auditPayslipCompliance(data.meta, res);

    $('doc-subtitle').textContent = (data.meta.payPeriod || '2027-01') + ' 귀속 · 지급일 ' + (data.meta.payDate || '-');
    $('doc-company').textContent = data.meta.company || '-';
    $('doc-ceo-biz').textContent = '대표 ' + (data.meta.ceo || '-') + ' · ' + biz.formatted;
    $('doc-empname').textContent = data.meta.employeeName || '-';
    $('doc-empid').textContent = data.meta.employeeId || '-';
    $('doc-dept').textContent = data.meta.dept || '-';
    $('doc-bank').textContent = data.meta.bank || '-';
    $('doc-rate-label').textContent = res.rateConfig.label + (data.calc.eiFreeze2027 && res.year === 2027 ? ' (고용1.8%동결)' : '');
    $('doc-hourly').textContent = won(res.ordinaryHourly);
    renderSealSvg(data.meta.company);

    const payRows = [
      ['기본급 (과세)', res.baseSalary],
      ['식대 (비과세)', res.mealNonTax],
      ['자가운전보조금 (비과세)', res.carNonTax],
      ['육아수당 (비과세)', res.childcareNonTax],
      ['연장근로수당 (' + res.overtimeHours + 'h)', res.overtimePay],
      ['야간근로가산 (' + res.nightHours + 'h)', res.nightPay],
      ['휴일근로수당 (' + res.holidayHours + 'h)', res.holidayPay],
      ['상여·기타수당 (과세)', res.bonusOtherTaxable]
    ];

    const dedRows = [
      ['국민연금' + (res.pensionCapped ? ' (상한적용)' : ''), res.pensionWorker],
      ['건강보험', res.healthWorker],
      ['장기요양보험', res.ltcWorker],
      ['고용보험 (실업급여)', res.eiWorker],
      ['근로소득세 (' + Math.round(data.calc.withholdingRatio * 100) + '%)', res.incomeTax],
      ['지방소득세 (10%)', res.localIncomeTax],
      ['', null],
      ['', null]
    ];

    const tbody = $('doc-pay-deduct-body');
    const frag = document.createDocumentFragment();
    for (let i = 0; i < payRows.length; i += 1) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', payRows[i][0]));
      tr.appendChild(makeEl('td', payRows[i][1] > 0 ? payRows[i][1].toLocaleString('ko-KR') : '-', 'num'));
      tr.appendChild(makeEl('td', dedRows[i][0]));
      tr.appendChild(makeEl('td', dedRows[i][1] !== null ? dedRows[i][1].toLocaleString('ko-KR') : '', 'num'));
      frag.appendChild(tr);
    }
    tbody.replaceChildren(frag);

    $('doc-gross').textContent = res.grossPay.toLocaleString('ko-KR');
    $('doc-deduct').textContent = res.totalDeductions.toLocaleString('ko-KR');
    $('doc-net').textContent = won(res.netPay);
    $('doc-employer-note').textContent = '사업주 4대보험 부담금: ' + won(res.employerInsuranceTotal) + ' · 월 총 인건비(퇴직충당금 포함): ' + won(res.employerTotalCost);

    const formulaUl = $('doc-formulas');
    const fFrag = document.createDocumentFragment();
    res.formulas.forEach(function (line) {
      fFrag.appendChild(makeEl('li', line));
    });
    formulaUl.replaceChildren(fFrag);

    const bizBox = $('ps-biz-status');
    bizBox.className = 'status-box ' + (biz.valid ? 'status-ok' : 'status-bad');
    bizBox.textContent = '사업자등록번호 (' + biz.formatted + '): ' + biz.message + ' · 법정 체크리스트 ' + audit.passCount + '/' + audit.totalCount + ' 통과';

    const clUl = $('ps-checklist');
    const clFrag = document.createDocumentFragment();
    audit.items.forEach(function (item) {
      const li = makeEl('li', (item.pass ? '✔ ' : '✖ ') + item.label, item.pass ? 'pass' : 'fail');
      clFrag.appendChild(li);
    });
    clUl.replaceChildren(clFrag);
  }

  function applyPreset(kind) {
    if (kind === 'office') {
      $('ps-year').value = '2027';
      $('ps-base').value = '3300000';
      $('ps-meal').value = '200000';
      $('ps-car').value = '0';
      $('ps-childcare').value = '0';
      $('ps-ot').value = '8';
      $('ps-night').value = '0';
      $('ps-holiday').value = '0';
      $('ps-bonus').value = '0';
      $('ps-deps').value = '1';
      $('ps-children').value = '0';
    } else if (kind === 'minwage') {
      $('ps-year').value = '2027';
      $('ps-base').value = '2236300';
      $('ps-meal').value = '200000';
      $('ps-car').value = '0';
      $('ps-childcare').value = '0';
      $('ps-ot').value = '12';
      $('ps-night').value = '4';
      $('ps-holiday').value = '0';
      $('ps-bonus').value = '0';
      $('ps-deps').value = '1';
      $('ps-children').value = '0';
    } else if (kind === 'senior') {
      $('ps-year').value = '2027';
      $('ps-base').value = '6600000';
      $('ps-meal').value = '200000';
      $('ps-car').value = '200000';
      $('ps-childcare').value = '0';
      $('ps-ot').value = '0';
      $('ps-night').value = '0';
      $('ps-holiday').value = '0';
      $('ps-bonus').value = '500000';
      $('ps-deps').value = '3';
      $('ps-children').value = '2';
    }
    renderPayslip();
  }

  function renderCompare() {
    const annual = Number($('cmp-annual').value) || 0;
    const opts = {
      mealNonTax: Number($('cmp-nontax').value) || 0,
      dependents: Number($('cmp-deps').value) || 1,
      children8to20: Number($('cmp-children').value) || 0,
      severanceIncluded: $('cmp-sev').value === 'included',
      companySize: $('cmp-size').value,
      industrialRate: (Number($('cmp-ind').value) || 0) / 100,
      eiFreeze2027: $('cmp-eifreeze').checked
    };

    const cmp = E.compare2026vs2027(annual, opts);
    $('cmp-net-2026').textContent = won(cmp.y2026.netPay);
    $('cmp-rate-2026').textContent = '실효공제율 ' + cmp.y2026.effectiveDeductionRate + '%';
    $('cmp-net-2027').textContent = won(cmp.y2027.netPay);
    $('cmp-rate-2027').textContent = '실효공제율 ' + cmp.y2027.effectiveDeductionRate + '%';
    $('cmp-net-diff').textContent = signedWon(cmp.monthlyNetDiff);
    $('cmp-annual-diff').textContent = '연간 ' + signedWon(cmp.annualNetDiff);
    $('cmp-emp-2027').textContent = won(cmp.y2027.employerTotalCost);
    $('cmp-emp-diff').textContent = '전년 대비 ' + signedWon(cmp.monthlyEmployerDiff) + '/월';

    const detailRows = [
      ['월 세전 급여', cmp.y2026.grossPay, cmp.y2027.grossPay],
      ['국민연금 (4.75%→5.0%)', cmp.y2026.pensionWorker, cmp.y2027.pensionWorker],
      ['건강보험 (3.595% 동결)', cmp.y2026.healthWorker, cmp.y2027.healthWorker],
      ['장기요양 (13.14%→13.90%)', cmp.y2026.ltcWorker, cmp.y2027.ltcWorker],
      ['고용보험 (' + (opts.eiFreeze2027 ? '0.9% 동결' : '0.9%→1.0%') + ')', cmp.y2026.eiWorker, cmp.y2027.eiWorker],
      ['근로소득세', cmp.y2026.incomeTax, cmp.y2027.incomeTax],
      ['지방소득세', cmp.y2026.localIncomeTax, cmp.y2027.localIncomeTax],
      ['근로자 공제 합계', cmp.y2026.totalDeductions, cmp.y2027.totalDeductions],
      ['근로자 월 실수령액', cmp.y2026.netPay, cmp.y2027.netPay],
      ['사업주 4대보험 합계', cmp.y2026.employerInsuranceTotal, cmp.y2027.employerInsuranceTotal],
      ['사업주 월 총 인건비', cmp.y2026.employerTotalCost, cmp.y2027.employerTotalCost]
    ];

    const dFrag = document.createDocumentFragment();
    detailRows.forEach(function (r) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', r[0]));
      tr.appendChild(makeEl('td', r[1].toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', r[2].toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', signedWon(r[2] - r[1]), 'num'));
      dFrag.appendChild(tr);
    });
    $('cmp-detail-body').replaceChildren(dFrag);

    const brackets = [30000000, 36000000, 42000000, 50000000, 60000000, 70000000, 80000000, 90000000, 100000000];
    const bFrag = document.createDocumentFragment();
    brackets.forEach(function (sal) {
      const c = E.compare2026vs2027(sal, opts);
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', (sal / 10000).toLocaleString('ko-KR') + '만원'));
      tr.appendChild(makeEl('td', c.grossMonthly.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', c.y2027.netPay.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', signedWon(c.monthlyNetDiff), 'num'));
      tr.appendChild(makeEl('td', c.y2027.employerTotalCost.toLocaleString('ko-KR'), 'num'));
      bFrag.appendChild(tr);
    });
    $('cmp-bracket-body').replaceChildren(bFrag);
  }

  function renderSeverance() {
    const res = E.calculateSeverance({
      startDate: $('sev-start').value,
      endDate: $('sev-end').value,
      last3MonthsWage: Number($('sev-3m-wage').value),
      last3MonthsDays: Number($('sev-3m-days').value),
      annualBonus: Number($('sev-bonus').value),
      unusedLeaveAllowance: Number($('sev-leave').value),
      ordinaryDailyWage: Number($('sev-ordinary').value)
    });

    const st = $('sev-status');
    if (!res.eligible) {
      st.className = 'status-box status-warn';
      st.textContent = '재직일수 ' + res.serviceDays + '일 (1년 365일 미만) — 법정 퇴직금 지급 대상이 아닙니다.';
    } else if (res.usedOrdinaryWage) {
      st.className = 'status-box status-ok';
      st.textContent = '근로기준법 제2조 제2항 보호 적용! 1일 통상임금(' + won(res.ordinaryDailyWage) + ')이 평균임금(' + won(res.avgDailyWage) + ')보다 높아 통상임금으로 산정했습니다.';
    } else {
      st.className = 'status-box status-ok';
      st.textContent = '재직일수 ' + res.serviceDays.toLocaleString('ko-KR') + '일 (세법 근속연수 ' + res.serviceYears + '년) · 1일 평균임금 ' + won(res.avgDailyWage) + ' 기준 산정 완료.';
    }

    $('sev-net').textContent = won(res.netSeverance);

    const rows = [
      ['재직일수 / 세법 근속연수', res.serviceDays.toLocaleString('ko-KR') + '일 / ' + res.serviceYears + '년'],
      ['3개월 산정임금 (급여+상여3/12+연차3/12)', won(res.total3mWage)],
      ['1일 평균임금 vs 1일 통상임금', won(res.avgDailyWage) + ' vs ' + won(res.ordinaryDailyWage)],
      ['최종 적용 1일 임금', won(res.appliedDailyWage) + (res.usedOrdinaryWage ? ' (통상임금 우선)' : ' (평균임금)')],
      ['세전 퇴직금', won(res.grossSeverance)],
      ['근속연수공제 (2023 개정 현행)', won(res.tenureDeduction)],
      ['환산급여 / 환산급여공제', won(res.convertedPay) + ' / ' + won(res.convertedDeduction)],
      ['퇴직소득세 (국세)', won(res.retirementIncomeTax)],
      ['퇴직지방소득세 (10%)', won(res.retirementLocalTax)],
      ['실효 퇴직소득세율', res.effectiveTaxRate + '%']
    ];

    const frag = document.createDocumentFragment();
    rows.forEach(function (r) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('th', r[0]));
      tr.appendChild(makeEl('td', r[1], 'num'));
      frag.appendChild(tr);
    });
    $('sev-result-body').replaceChildren(frag);
  }

  function renderBulk() {
    const csvText = $('bulk-csv').value;
    const year = Number($('bulk-year').value);
    const bulk = E.parseBulkPayrollCsv(csvText, year, {
      companySize: $('bulk-size').value,
      eiFreeze2027: $('bulk-eifreeze').checked
    });
    lastBulkResult = bulk;

    $('bulk-kpi-count').textContent = bulk.count + '명';
    $('bulk-kpi-alerts').textContent = '최저임금 미달 ' + bulk.summary.minWageAlerts + '건';
    $('bulk-kpi-gross').textContent = won(bulk.summary.totalGross);
    $('bulk-kpi-net').textContent = won(bulk.summary.totalNet);
    $('bulk-kpi-deduct').textContent = '공제 합계 ' + won(bulk.summary.totalDeductions);
    $('bulk-kpi-cost').textContent = won(bulk.summary.totalEmployerCost);

    const frag = document.createDocumentFragment();
    bulk.rows.forEach(function (r) {
      const p = r.result;
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', r.name));
      tr.appendChild(makeEl('td', r.dept));
      tr.appendChild(makeEl('td', p.grossPay.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', p.totalInsuranceWorker.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', (p.incomeTax + p.localIncomeTax).toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', p.netPay.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', p.employerTotalCost.toLocaleString('ko-KR'), 'num'));
      tr.appendChild(makeEl('td', p.belowMinWage ? '최저임금 미달' : '정상'));
      frag.appendChild(tr);
    });
    $('bulk-tbody').replaceChildren(frag);
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    ['ps-year', 'ps-period', 'ps-company', 'ps-ceo', 'ps-bizno', 'ps-paydate',
      'ps-empname', 'ps-empid', 'ps-dept', 'ps-bank', 'ps-base', 'ps-meal',
      'ps-car', 'ps-childcare', 'ps-ot', 'ps-night', 'ps-holiday', 'ps-bonus',
      'ps-deps', 'ps-children', 'ps-wh', 'ps-size', 'ps-eifreeze'].forEach(function (id) {
      $(id).addEventListener('input', renderPayslip);
      $(id).addEventListener('change', renderPayslip);
    });

    $('preset-office').addEventListener('click', function () { applyPreset('office'); });
    $('preset-minwage').addEventListener('click', function () { applyPreset('minwage'); });
    $('preset-senior').addEventListener('click', function () { applyPreset('senior'); });

    $('btn-print-pdf').addEventListener('click', function () { window.print(); });
    $('btn-save-json').addEventListener('click', function () {
      const payload = JSON.stringify(readPayslipForm(), null, 2);
      downloadFile(payload, 'payslip-' + ($('ps-period').value || '2027-01') + '.json', 'application/json;charset=utf-8');
    });
    $('btn-load-json').addEventListener('click', function () { $('input-load-json').click(); });
    $('input-load-json').addEventListener('change', function (ev) {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(String(reader.result || '{}'));
          if (parsed.meta) {
            if (parsed.meta.payPeriod) $('ps-period').value = parsed.meta.payPeriod;
            if (parsed.meta.company) $('ps-company').value = parsed.meta.company;
            if (parsed.meta.ceo) $('ps-ceo').value = parsed.meta.ceo;
            if (parsed.meta.bizRegNo) $('ps-bizno').value = parsed.meta.bizRegNo;
            if (parsed.meta.payDate) $('ps-paydate').value = parsed.meta.payDate;
            if (parsed.meta.employeeName) $('ps-empname').value = parsed.meta.employeeName;
            if (parsed.meta.employeeId) $('ps-empid').value = parsed.meta.employeeId;
            if (parsed.meta.dept) $('ps-dept').value = parsed.meta.dept;
            if (parsed.meta.bank) $('ps-bank').value = parsed.meta.bank;
          }
          if (parsed.calc) {
            if (parsed.calc.year) $('ps-year').value = String(parsed.calc.year);
            if (parsed.calc.baseSalary !== undefined) $('ps-base').value = String(parsed.calc.baseSalary);
            if (parsed.calc.mealNonTax !== undefined) $('ps-meal').value = String(parsed.calc.mealNonTax);
            if (parsed.calc.carNonTax !== undefined) $('ps-car').value = String(parsed.calc.carNonTax);
            if (parsed.calc.childcareNonTax !== undefined) $('ps-childcare').value = String(parsed.calc.childcareNonTax);
            if (parsed.calc.overtimeHours !== undefined) $('ps-ot').value = String(parsed.calc.overtimeHours);
            if (parsed.calc.nightHours !== undefined) $('ps-night').value = String(parsed.calc.nightHours);
            if (parsed.calc.holidayHours !== undefined) $('ps-holiday').value = String(parsed.calc.holidayHours);
            if (parsed.calc.bonusOtherTaxable !== undefined) $('ps-bonus').value = String(parsed.calc.bonusOtherTaxable);
            if (parsed.calc.dependents !== undefined) $('ps-deps').value = String(parsed.calc.dependents);
            if (parsed.calc.children8to20 !== undefined) $('ps-children').value = String(parsed.calc.children8to20);
          }
          renderPayslip();
        } catch (err) {
          $('ps-biz-status').className = 'status-box status-bad';
          $('ps-biz-status').textContent = 'JSON 형식 오류: 올바른 급여명세서 저장 파일이 아닙니다.';
        }
      };
      reader.readAsText(file, 'utf-8');
    });

    ['cmp-annual', 'cmp-nontax', 'cmp-deps', 'cmp-children', 'cmp-sev', 'cmp-size', 'cmp-ind', 'cmp-eifreeze'].forEach(function (id) {
      $(id).addEventListener('input', renderCompare);
      $(id).addEventListener('change', renderCompare);
    });

    ['sev-start', 'sev-end', 'sev-3m-wage', 'sev-3m-days', 'sev-bonus', 'sev-leave', 'sev-ordinary'].forEach(function (id) {
      $(id).addEventListener('input', renderSeverance);
      $(id).addEventListener('change', renderSeverance);
    });

    $('btn-bulk-run').addEventListener('click', renderBulk);
    $('btn-bulk-sample').addEventListener('click', function () {
      $('bulk-csv').value = SAMPLE_CSV;
      renderBulk();
    });
    $('btn-bulk-export').addEventListener('click', function () {
      if (!lastBulkResult) renderBulk();
      const csv = E.exportBulkPayrollCsv(lastBulkResult);
      downloadFile(csv, 'payroll-ledger-' + lastBulkResult.year + '.csv', 'text/csv;charset=utf-8');
    });
    ['bulk-year', 'bulk-size', 'bulk-eifreeze'].forEach(function (id) {
      $(id).addEventListener('change', renderBulk);
    });
  }

  setupTabs();
  bindEvents();
  $('bulk-csv').value = SAMPLE_CSV;
  renderPayslip();
  renderCompare();
  renderSeverance();
  renderBulk();
})();
