(function () {
  'use strict';

  var E = window.KIncomeTaxEngine;
  var STORAGE_KEY = 'k_income_tax_33_ledger_v1';

  var lastT1Result = null;
  var lastT2Result = null;
  var lastT3Result = null;
  var lastT4Result = null;

  var ledgerItems = loadLedger();

  function loadLedger() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [
      { client: 'A사 (외주 개발 용역)', gross: 18000000, date: '2026-01~06' },
      { client: 'B사 (유지보수·컨설팅)', gross: 12000000, date: '2026-07~10' },
      { client: 'C플랫폼 (콘텐츠 정산)', gross: 6000000, date: '2026-11~12' }
    ];
  }

  function saveLedger() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(ledgerItems)); } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function fmt(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  }

  function fmtSigned(n) {
    var v = Math.round(Number(n) || 0);
    if (v > 0) return '+' + v.toLocaleString('ko-KR') + '원 (환급)';
    if (v < 0) return v.toLocaleString('ko-KR') + '원 (추가납부)';
    return '0원 (정산 완료)';
  }

  function downloadCsv(filename, content) {
    var blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // Tab switching
  document.querySelectorAll('.tab').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      var panel = $(btn.getAttribute('data-tab'));
      if (panel) panel.classList.add('active');
      if (btn.getAttribute('data-tab') === 'tab-ledger') {
        renderReport();
      }
    });
  });

  // TAB 1: Freelancer 3.3% Refund & 3-Method Comparison
  function runTab1() {
    var withheldRaw = $('t1-withheld').value.trim();
    var irpTotal = Number($('t1-irp').value) || 0;
    var pensionPart = Math.min(6000000, irpTotal);
    var irpPart = Math.max(0, irpTotal - pensionPart);

    var res = E.compareFreelancerMethods({
      industryCode: $('t1-industry').value,
      grossRevenue: Number($('t1-revenue').value) || 0,
      prevYearRevenue: Number($('t1-prev-rev').value) || 0,
      isNewBusiness: $('t1-new-biz').value === 'yes',
      majorExpenses: Number($('t1-major-exp').value) || 0,
      actualExpenses: Number($('t1-actual-exp').value) || 0,
      dependents: Number($('t1-dependents').value) || 1,
      nationalPension: Number($('t1-pension').value) || 0,
      yellowUmbrella: Number($('t1-yellow').value) || 0,
      pensionSavings: pensionPart,
      irp: irpPart,
      withheldOverride: withheldRaw !== '' ? Number(withheldRaw) : null,
      doubleEntryCredit: $('t1-double-entry').value === 'yes'
    });
    lastT1Result = res;

    var best = res.bestMethod;
    var refundCls = best.netRefund >= 0 ? 'ok' : 'danger';

    var rowsHtml = res.methods.map(function (m) {
      var isBest = m.key === best.key;
      var statusBadge = !m.eligible
        ? '<span class="pill danger">적용 불가</span>'
        : (isBest ? '<span class="pill ok">최저 세액 추천</span>' : '<span class="pill warn">적용 가능</span>');
      var refCls = m.netRefund >= 0 ? 'ok' : 'danger';
      return '<tr class="' + (isBest ? 'highlight-row' : '') + '">' +
        '<td><strong>' + m.label + '</strong> ' + statusBadge + (m.capApplied ? ' <small>(2.8배 상한)</small>' : '') + '</td>' +
        '<td>' + fmt(m.expense) + ' (' + m.expenseRatio + '%)</td>' +
        '<td>' + fmt(m.businessIncome) + '</td>' +
        '<td>' + fmt(m.taxableBase) + '</td>' +
        '<td>' + Math.round(m.marginalRate * 100) + '%</td>' +
        '<td>' + fmt(m.finalTotalTax) + '</td>' +
        '<td class="kpi-val ' + refCls + '" style="font-size:0.9rem;">' + fmtSigned(m.netRefund) + '</td>' +
      '</tr>';
    }).join('');

    $('t1-result').innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">추천 최적 신고 방식</div><div class="kpi-val ok">' + best.label + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">최적 방식 예상 환급 / 납부</div><div class="kpi-val ' + refundCls + '">' + fmtSigned(best.netRefund) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">기납부 3.3% (국세+지방세)</div><div class="kpi-val">' + fmt(res.withheldTotal) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">신고방식 선택 절세 효과</div><div class="kpi-val ok">' + fmt(res.maxSavingsVsWorst) + '</div></div>' +
      '</div>' +
      '<div class="table-wrap"><table>' +
        '<thead><tr><th>신고 방식</th><th>필요경비 (비율)</th><th>사업소득금액</th><th>과세표준</th><th>세율</th><th>결정세액(국세+지방)</th><th>예상 환급 / 납부</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table></div>' +
      '<p class="note">업종코드 <strong>' + res.preset.name + '</strong> 기준 (단순경비율 기본 ' + (res.preset.simpleBase * 100).toFixed(1) + '% / 4천만원 초과 ' + (res.preset.simpleExcess * 100).toFixed(1) + '% · 기준경비율 ' + (res.preset.standardRate * 100).toFixed(1) + '% · 직전연도 단순경비율 기준 ' + fmt(res.preset.simplePrevLimit) + ' 미만). 전자신고 세액공제 2만원·표준세액공제 7만원 반영.</p>';

    renderReport();
  }

  // TAB 2: N-Job Combined Tax
  function runTab2() {
    var withheldRaw = $('t2-side-withheld').value.trim();
    var res = E.calcNJobCombinedTax({
      grossSalary: Number($('t2-salary').value) || 0,
      salaryDeductionsTotal: Number($('t2-sal-ded').value) || 0,
      salaryPaidTax: Number($('t2-sal-paid').value) || 0,
      sideRevenue: Number($('t2-side-rev').value) || 0,
      sideExpenseRate: Number($('t2-side-exp-rate').value) || 0,
      sideWithheldOverride: withheldRaw !== '' ? Number(withheldRaw) : -1
    });
    lastT2Result = res;

    var mayCls = res.mayNetRefund >= 0 ? 'ok' : 'danger';
    var jumpHtml = res.bracketJumped
      ? '<span class="pill warn">세율 구간 점프 (' + Math.round(res.salaryOnlyRate * 100) + '% → ' + Math.round(res.combinedRate * 100) + '%)</span>'
      : '<span class="pill ok">기존 세율 구간 유지 (' + Math.round(res.combinedRate * 100) + '%)</span>';
    var nhisHtml = res.nhisSurchargeTriggered
      ? '<span class="pill danger">보수외 소득 2,000만원 초과 — 월 ' + fmt(res.extraMonthlyNhisTotal) + ' 추가 부과</span>'
      : '<span class="pill ok">보수외 소득 2,000만원 이하 — 추가 건보료 0원</span>';

    $('t2-result').innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">부업 순소득금액</div><div class="kpi-val">' + fmt(res.sideIncome) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">부업으로 인한 순수 추가 세부담</div><div class="kpi-val warn">' + fmt(res.incrementalTax) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">부업 실효세율 (지방세 포함)</div><div class="kpi-val">' + res.effectiveSideTaxRate + '%</div></div>' +
        '<div class="kpi"><div class="kpi-label">5월 종소세 정산 예상</div><div class="kpi-val ' + mayCls + '">' + fmtSigned(res.mayNetRefund) + '</div></div>' +
      '</div>' +
      '<p class="note">' + jumpHtml + ' &nbsp; ' + nhisHtml + '</p>' +
      '<div class="table-wrap"><table>' +
        '<thead><tr><th>구분</th><th>소득금액</th><th>과세표준</th><th>적용 한계세율</th><th>산출세액 (지방세 포함)</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>근로소득 단독</td><td>' + fmt(res.salaryIncome) + '</td><td>' + fmt(res.salaryOnlyBase) + '</td><td>' + Math.round(res.salaryOnlyRate * 100) + '%</td><td>' + fmt(res.salaryOnlyTax) + '</td></tr>' +
          '<tr class="highlight-row"><td>근로 + 부업 합산</td><td>' + fmt(res.salaryIncome + res.sideIncome) + '</td><td>' + fmt(res.combinedBase) + '</td><td>' + Math.round(res.combinedRate * 100) + '%</td><td>' + fmt(res.combinedTax) + '</td></tr>' +
        '</tbody>' +
      '</table></div>' +
      '<p class="note">부업 3.3% 기납부세액(' + fmt(res.sideWithheld33) + ')과 순수 추가세부담(' + fmt(res.incrementalTax) + ')의 차이로 5월 정산액을 계산했습니다. 직장인 연봉이 높을수록 부업 소득에 높은 한계세율이 적용되므로 경비 증빙·노란우산·IRP 활용이 핵심입니다.</p>';

    renderReport();
  }

  // TAB 3: NHIS Dependent Loss
  function runTab3() {
    var res = E.evaluateNhisDependent({
      hasBusinessReg: $('t3-biz-reg').value === 'yes',
      businessIncome: Number($('t3-biz-inc').value) || 0,
      financialIncome: Number($('t3-fin-inc').value) || 0,
      pensionAndOther: Number($('t3-other-inc').value) || 0,
      propertyTaxBase: Number($('t3-prop-base').value) || 0
    });
    lastT3Result = res;

    var statusPill = res.isDisqualified
      ? '<span class="pill danger">피부양자 탈락 (지역가입자 전환 대상)</span>'
      : '<span class="pill ok">피부양자 자격 유지 가능</span>';

    var reasonsHtml = res.reasons.length
      ? '<ul class="reason-list">' + res.reasons.map(function (r) { return '<li>' + r + '</li>'; }).join('') + '</ul>'
      : '<p class="note">현재 입력 조건에서는 소득·사업자·재산 탈락 요건에 해당하지 않습니다.</p>';

    $('t3-result').innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">피부양자 자격 판정</div><div class="kpi-val ' + (res.isDisqualified ? 'danger' : 'ok') + '">' + (res.isDisqualified ? '탈락 위험' : '유지 가능') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">연간 합산소득</div><div class="kpi-val">' + fmt(res.totalAnnualIncome) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">지역가입자 예상 월 건보료(장기요양 포함)</div><div class="kpi-val warn">' + fmt(res.monthlyTotal) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">지역가입자 예상 연간 부담</div><div class="kpi-val warn">' + fmt(res.annualTotal) + '</div></div>' +
      '</div>' +
      '<p class="note">' + statusPill + '</p>' +
      reasonsHtml +
      '<p class="note">예상 월 내역: 소득보험료 ' + fmt(res.monthlyIncomePremium) + ' + 재산보험료(1억원 공제 후) ' + fmt(res.monthlyPropertyPremium) + ' + 장기요양보험료(12.95%) ' + fmt(res.monthlyLtc) + ' = <strong>월 ' + fmt(res.monthlyTotal) + '</strong></p>';

    renderReport();
  }

  // TAB 4: Tax Saving Levers
  function runTab4() {
    var res = E.calcTaxSavingLevers({
      businessIncome: Number($('t4-biz-inc').value) || 0,
      baseDeductions: Number($('t4-base-ded').value) || 0,
      yellowUmbrella: Number($('t4-yellow').value) || 0,
      pensionSavings: Number($('t4-pension').value) || 0,
      irp: Number($('t4-irp').value) || 0,
      hometownDonation: Number($('t4-hometown').value) || 0
    });
    lastT4Result = res;

    $('t4-result').innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">총 절세액 (국세+지방세)</div><div class="kpi-val ok">' + fmt(res.totalTaxSave) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">답례품 포함 총 혜택</div><div class="kpi-val ok">' + fmt(res.totalBenefitWithGift) + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">납입액 대비 실질 수익률</div><div class="kpi-val ok">' + res.effectiveYieldPct + '%</div></div>' +
        '<div class="kpi"><div class="kpi-label">절세 전 → 절세 후 세액</div><div class="kpi-val">' + fmt(res.beforeTax) + ' → ' + fmt(res.afterTax) + '</div></div>' +
      '</div>' +
      '<div class="table-wrap"><table>' +
        '<thead><tr><th>절세 항목</th><th>공제 인정액 (한도)</th><th>적용 방식</th><th>예상 절세·혜택액</th></tr></thead>' +
        '<tbody>' +
          '<tr><td>노란우산공제 (2026 상향 한도)</td><td>' + fmt(res.yellowEligible) + ' (한도 ' + fmt(res.yellowLimit) + ')</td><td>소득공제 (한계세율 ' + Math.round(res.marginalRate * 100) + '%+지방세)</td><td class="kpi-val ok" style="font-size:0.9rem;">' + fmt(res.yellowTaxSave) + '</td></tr>' +
          '<tr><td>연금저축 + IRP 세액공제</td><td>' + fmt(res.pensionEligible) + ' (한도 900만원)</td><td>세액공제 ' + res.pensionRateTotalPct + '%</td><td class="kpi-val ok" style="font-size:0.9rem;">' + fmt(res.pensionTaxSave) + '</td></tr>' +
          '<tr><td>고향사랑기부제</td><td>' + fmt(res.hometownDonation) + '</td><td>10만 전액 공제 + 30% 답례품</td><td class="kpi-val ok" style="font-size:0.9rem;">' + fmt(res.hometownTaxSave + res.hometownGift) + ' (답례품 ' + fmt(res.hometownGift) + ')</td></tr>' +
        '</tbody>' +
      '</table></div>';

    renderReport();
  }

  // TAB 5: 3.3% Ledger
  function renderLedger() {
    var wrap = $('ledger-rows');
    wrap.innerHTML = '';
    var totalGross = 0;
    var totalNat = 0;
    var totalLoc = 0;

    ledgerItems.forEach(function (item, idx) {
      var g = Math.max(0, Math.floor(Number(item.gross) || 0));
      var nat = Math.floor(g * 0.03);
      var loc = Math.floor(g * 0.003);
      var net = g - nat - loc;
      totalGross += g;
      totalNat += nat;
      totalLoc += loc;

      var row = document.createElement('div');
      row.className = 'ledger-row';
      row.innerHTML =
        '<input type="text" value="' + (item.client || '').replace(/"/g, '&quot;') + '" data-field="client" data-idx="' + idx + '" placeholder="거래처명" />' +
        '<input type="text" value="' + (item.date || '').replace(/"/g, '&quot;') + '" data-field="date" data-idx="' + idx + '" placeholder="지급기간" />' +
        '<input type="number" value="' + g + '" data-field="gross" data-idx="' + idx + '" step="100000" />' +
        '<div class="ledger-meta">3.3%: ' + fmt(nat + loc) + '</div>' +
        '<div class="ledger-meta">실수령: ' + fmt(net) + '</div>' +
        '<button class="btn danger" data-del="' + idx + '">삭제</button>';
      wrap.appendChild(row);
    });

    var sumDiv = document.createElement('div');
    sumDiv.className = 'note';
    sumDiv.innerHTML = '<strong>합계:</strong> 세전 총수입 <strong>' + fmt(totalGross) + '</strong> · 기납부 3.3% <strong>' + fmt(totalNat + totalLoc) + '</strong> (국세 ' + fmt(totalNat) + ' + 지방소득세 ' + fmt(totalLoc) + ') · 실수령 <strong>' + fmt(totalGross - totalNat - totalLoc) + '</strong>';
    wrap.appendChild(sumDiv);

    wrap.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var idx = Number(inp.getAttribute('data-idx'));
        var field = inp.getAttribute('data-field');
        ledgerItems[idx][field] = field === 'gross' ? (Number(inp.value) || 0) : inp.value;
        saveLedger();
        renderLedger();
        renderReport();
      });
    });

    wrap.querySelectorAll('button[data-del]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var idx = Number(btn.getAttribute('data-del'));
        if (ledgerItems.length > 1) {
          ledgerItems.splice(idx, 1);
          saveLedger();
          renderLedger();
          renderReport();
        }
      });
    });
  }

  function renderReport() {
    var today = new Date().toISOString().slice(0, 10);
    var totalGross = 0;
    var total33 = 0;
    var ledgerLines = ledgerItems.map(function (it, i) {
      var g = Math.max(0, Math.floor(Number(it.gross) || 0));
      var w = Math.floor(g * 0.03) + Math.floor(g * 0.003);
      totalGross += g;
      total33 += w;
      return '  ' + (i + 1) + '. ' + (it.client || '거래처') + ' (' + (it.date || '-') + ') | 세전 ' + fmt(g) + ' | 3.3% ' + fmt(w);
    }).join('\n');

    var lines = [
      '====================================================================',
      '  2026 종합소득세 · 프리랜서 3.3% 환급 시뮬레이션 리포트',
      '  작성일: ' + today + '  |  K-Income Tax & 3.3% Refund Pro v1.0',
      '====================================================================',
      ''
    ];

    if (lastT1Result) {
      var b = lastT1Result.bestMethod;
      lines.push('[1. 프리랜서 3.3% 환급 및 3종 신고방식 비교]');
      lines.push('  - 업종코드: ' + lastT1Result.preset.name);
      lines.push('  - 총수입금액: ' + fmt(lastT1Result.grossRevenue) + ' / 기납부 3.3%: ' + fmt(lastT1Result.withheldTotal));
      lines.push('  - 최적 추천 방식: ' + b.label);
      lines.push('  - 최적 방식 결정세액(국세+지방세): ' + fmt(b.finalTotalTax));
      lines.push('  - 예상 환급(+)/추가납부(-): ' + fmtSigned(b.netRefund));
      lines.push('  - 신고방식 선택에 따른 최대 절세액: ' + fmt(lastT1Result.maxSavingsVsWorst));
      lines.push('');
    }

    if (lastT2Result) {
      lines.push('[2. 직장인 N잡 · 부업 합산 시뮬레이션]');
      lines.push('  - 직장 연봉: ' + fmt(lastT2Result.grossSalary) + ' / 부업 순소득: ' + fmt(lastT2Result.sideIncome));
      lines.push('  - 부업 추가 세부담: ' + fmt(lastT2Result.incrementalTax) + ' (실효세율 ' + lastT2Result.effectiveSideTaxRate + '%)');
      lines.push('  - 5월 종소세 정산 예상: ' + fmtSigned(lastT2Result.mayNetRefund));
      lines.push('  - 보수외 건보료 추가 부담: 월 ' + fmt(lastT2Result.extraMonthlyNhisTotal));
      lines.push('');
    }

    if (lastT3Result) {
      lines.push('[3. 건보료 피부양자 자격 진단]');
      lines.push('  - 판정 결과: ' + (lastT3Result.isDisqualified ? '피부양자 탈락 위험 (지역가입자 전환)' : '피부양자 유지 가능'));
      lines.push('  - 지역가입자 전환 시 예상 월 건보료(장기요양 포함): ' + fmt(lastT3Result.monthlyTotal));
      lines.push('');
    }

    if (lastT4Result) {
      lines.push('[4. 절세 레버리지 요약 (노란우산·연금저축/IRP·고향사랑)]');
      lines.push('  - 총 절세액: ' + fmt(lastT4Result.totalTaxSave) + ' / 답례품 포함 총 혜택: ' + fmt(lastT4Result.totalBenefitWithGift) + ' (수익률 ' + lastT4Result.effectiveYieldPct + '%)');
      lines.push('');
    }

    lines.push('[5. 거래처별 3.3% 원천징수 내역장]');
    lines.push(ledgerLines);
    lines.push('  ▶ 합계: 세전 ' + fmt(totalGross) + ' / 기납부 3.3% ' + fmt(total33));
    lines.push('');
    lines.push('[5월 종합소득세 홈택스 신고 체크리스트]');
    lines.push('  [ ] 홈택스 > My홈택스 > 지급명세서 등 제출내역에서 3.3% 원천징수영수증 대조');
    lines.push('  [ ] 단순경비율 대상 여부(신고도움서비스 안내유형 E/F/G/H/S) 확인');
    lines.push('  [ ] 간편장부 신고 시 사업용 카드·현금영수증·통신비·장비 구입 영수증 정리');
    lines.push('  [ ] 국민연금·노란우산공제·연금저축/IRP 납입증명서 자동반영 여부 확인');
    lines.push('  [ ] 환급금 수령 계좌 등록 및 지방소득세(위택스) 동시 신고 완료');

    $('a4-report').textContent = lines.join('\n');
  }

  // Wire buttons
  $('btn-t1-calc').addEventListener('click', runTab1);
  $('btn-t1-csv').addEventListener('click', function () {
    if (!lastT1Result) runTab1();
    downloadCsv('k-income-tax-33-comparison.csv', E.buildComparisonCsv(lastT1Result));
  });
  $('btn-t2-calc').addEventListener('click', runTab2);
  $('btn-t3-calc').addEventListener('click', runTab3);
  $('btn-t4-calc').addEventListener('click', runTab4);

  $('btn-add-client').addEventListener('click', function () {
    ledgerItems.push({ client: '신규 거래처', gross: 3000000, date: '2026' });
    saveLedger();
    renderLedger();
    renderReport();
  });

  $('btn-sync-t1').addEventListener('click', function () {
    var totalGross = 0;
    var total33 = 0;
    ledgerItems.forEach(function (it) {
      var g = Math.max(0, Math.floor(Number(it.gross) || 0));
      totalGross += g;
      total33 += Math.floor(g * 0.03) + Math.floor(g * 0.003);
    });
    $('t1-revenue').value = totalGross;
    $('t1-withheld').value = total33;
    runTab1();
    document.querySelector('.tab[data-tab="tab-refund"]').click();
  });

  $('btn-ledger-csv').addEventListener('click', function () {
    var rows = ['거래처,지급기간,세전금액,소득세(3.0%),지방소득세(0.3%),원천징수합계(3.3%),실수령액'];
    ledgerItems.forEach(function (it) {
      var g = Math.max(0, Math.floor(Number(it.gross) || 0));
      var nat = Math.floor(g * 0.03);
      var loc = Math.floor(g * 0.003);
      rows.push(['"' + (it.client || '').replace(/"/g, '""') + '"', '"' + (it.date || '') + '"', g, nat, loc, nat + loc, g - nat - loc].join(','));
    });
    downloadCsv('k-income-tax-33-ledger.csv', '\uFEFF' + rows.join('\r\n'));
  });

  $('btn-print-report').addEventListener('click', function () {
    renderReport();
    window.print();
  });

  // Initial calculation on load
  runTab1();
  runTab2();
  runTab3();
  runTab4();
  renderLedger();
  renderReport();
})();
