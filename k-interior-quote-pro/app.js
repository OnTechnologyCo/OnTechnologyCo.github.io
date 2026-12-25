(function () {
  'use strict';

  var E = window.KInteriorEngine;
  var state = {
    presetId: 'apt34',
    bomItems: [],
    activeDocType: 'contract_clauses',
    lastBomAnalysis: null,
    lastTaxAnalysis: null,
    lastRiskAnalysis: null,
    lastRoiAnalysis: null
  };

  function $(id) { return document.getElementById(id); }
  function fmtWon(n) { return (Math.round(Number(n) || 0)).toLocaleString('ko-KR') + '원'; }
  function fmtMan(n) {
    var v = Math.round((Number(n) || 0) / 10000);
    return v.toLocaleString('ko-KR') + '만원';
  }

  function showToast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function applyPreset(presetId) {
    var p = E.PRESETS[presetId] || E.PRESETS.apt34;
    state.presetId = p.id;

    document.querySelectorAll('.preset-bar .preset-btn').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-preset') === p.id);
    });

    $('projectName').value = p.projectName;
    $('category').value = p.category;
    $('pyeong').value = p.pyeong;
    $('grade').value = p.grade;
    $('overheadRate').value = p.overheadRate;
    $('vendorQuoteSupply').value = p.vendorQuoteSupply;

    state.bomItems = E.buildDefaultBom(p.category, p.pyeong, p.grade);

    // Sync Tab 2
    $('taxMode').value = p.mode || 'residential';
    $('taxTotalSupply').value = p.vendorQuoteSupply;
    if (p.mode === 'residential') {
      $('capitalGainProfit').value = p.capitalGainProfit || 200000000;
      $('holdingYears').value = p.holdingYears || 5;
      $('oneHouseHighPrice').value = p.oneHouseHighPrice ? 'true' : 'false';
      $('salePrice').value = p.salePrice || 1000000000;
    } else {
      $('taxpayerType').value = p.taxpayerType || 'general';
      $('bizTaxRate').value = String(p.bizTaxRate || 24);
    }

    // Sync Tab 3
    $('riskContractTotal').value = Math.round(p.vendorQuoteSupply * 1.1);
    $('delayDays').value = p.delayDays || 0;
    $('dailyDelayRate').value = p.dailyDelayRate || 0.1;
    $('dailyExtraCost').value = p.dailyExtraCost || 100000;

    // Sync Tab 4
    $('roiSupplyCost').value = p.vendorQuoteSupply;
    $('roiPyeong').value = p.pyeong;
    $('roiTaxRate').value = p.bizTaxRate || 24;
    $('monthlyNetProfit').value = p.monthlyNetProfit || 4000000;
    $('restorePerPyeong').value = p.restorePerPyeong || 200000;

    toggleTaxModeFields();
    recalcAll(true);
  }

  function toggleTaxModeFields() {
    var mode = $('taxMode').value;
    document.querySelectorAll('.res-only').forEach(function (el) {
      el.style.display = mode === 'residential' ? 'flex' : 'none';
    });
    document.querySelectorAll('.com-only').forEach(function (el) {
      el.style.display = mode === 'commercial' ? 'flex' : 'none';
    });
  }

  function recalcBom(syncCapitalExp) {
    var pyeong = Number($('pyeong').value) || 30;
    var overheadRate = Number($('overheadRate').value) || 0;
    var vendorQuoteSupply = Number($('vendorQuoteSupply').value) || 0;

    var res = E.analyzeQuoteBom({
      pyeong: pyeong,
      overheadRate: overheadRate,
      items: state.bomItems,
      vendorQuoteSupply: vendorQuoteSupply
    });
    state.lastBomAnalysis = res;

    $('sqmHint').textContent = '(' + res.sqm + ' ㎡)';

    if (syncCapitalExp) {
      $('capitalExpSupply').value = res.capitalExpSupply;
    }

    var diffSign = res.vendorDiff >= 0 ? '+' : '';
    var verdictCls = res.verdictLevel === 'safe' ? 'text-safe' : (res.verdictLevel === 'warn' ? 'text-warn' : 'text-danger');

    $('bomKpis').innerHTML = [
      '<div class="kpi-card"><div class="kpi-label">표준 벤치마크 (공급가)</div><div class="kpi-value">' + fmtWon(res.supplyBenchmark) + '</div><div class="kpi-sub">평당 ' + fmtMan(res.perPyeongBenchmark) + ' (잡비 ' + res.overheadRate + '% 포함)</div></div>',
      '<div class="kpi-card"><div class="kpi-label">업체 견적 vs 표준 차이</div><div class="kpi-value ' + verdictCls + '">' + diffSign + res.vendorDiffPct + '%</div><div class="kpi-sub">' + res.verdict + ' (' + diffSign + fmtWon(res.vendorDiff) + ')</div></div>',
      '<div class="kpi-card"><div class="kpi-label">부가세 포함 총 예산 (업체기준)</div><div class="kpi-value text-primary">' + fmtWon(res.vendorTotalInclVat) + '</div><div class="kpi-sub">공급가 ' + fmtMan(res.vendorSupply) + ' + 부가세 ' + fmtMan(res.vendorVat) + '</div></div>',
      '<div class="kpi-card"><div class="kpi-label">자본적 지출 (양도세 인정 공종)</div><div class="kpi-value text-safe">' + fmtWon(res.capitalExpSupply) + '</div><div class="kpi-sub">전체 BOM의 ' + res.capitalRatioPct + '% (증빙 필수 권장)</div></div>'
    ].join('');

    var alertEl = $('bomAlertBox');
    alertEl.className = 'alert-box alert-' + res.verdictLevel;
    alertEl.innerHTML = '<strong>견적 진단 리포트 (' + res.verdict + ')</strong><ul>' +
      res.alerts.map(function (a) { return '<li>' + a + '</li>'; }).join('') +
      '<li>핵심 비중 Top 3 공종: ' + res.topTrades.map(function (t) { return t.name + ' (' + t.sharePct + '%)'; }).join(' · ') + '</li></ul>';

    var tbody = $('bomTableBody');
    tbody.innerHTML = res.items.map(function (it, idx) {
      var badge = '<span class="tag tag-ok">적정</span>';
      if (!it.included) badge = '<span class="tag tag-rev">제외</span>';
      else if (it.status === 'high') badge = '<span class="tag tag-high">과다 +' + it.diffPct + '%</span>';
      else if (it.status === 'low_risk') badge = '<span class="tag tag-low">저가 ' + it.diffPct + '%</span>';

      var diffText = it.included ? ((it.diff >= 0 ? '+' : '') + it.diffPct + '%') : '-';
      return '<tr>' +
        '<td class="center"><input type="checkbox" data-bom-inc="' + idx + '"' + (it.included ? ' checked' : '') + '></td>' +
        '<td><strong>' + it.name + '</strong><div style="font-size:11px;color:var(--muted);">' + it.capitalNote + '</div></td>' +
        '<td class="center"><button type="button" class="btn btn-outline btn-sm" data-bom-cap="' + idx + '">' + (it.capitalExp ? '<span class="tag tag-cap">자본적(인정)</span>' : '<span class="tag tag-rev">수익적(불인정)</span>') + '</button></td>' +
        '<td class="center">' + (it.warrantyYears > 0 ? it.warrantyYears + '년' : '-') + '</td>' +
        '<td class="num">' + fmtWon(it.benchmarkAmount) + '</td>' +
        '<td class="num"><input class="inline-input" type="number" step="100000" min="0" data-bom-amt="' + idx + '" value="' + it.actualAmount + '"' + (it.included ? '' : ' disabled') + '></td>' +
        '<td class="num">' + diffText + '</td>' +
        '<td class="center">' + badge + '</td>' +
      '</tr>';
    }).join('') +
    '<tr style="background:rgba(56,189,248,0.08);font-weight:700;">' +
      '<td colspan="4">BOM 합계 (직접비 + 기업이윤·공과잡비 ' + res.overheadRate + '% = 공급가액 / 부가세 포함)</td>' +
      '<td class="num">' + fmtWon(res.supplyBenchmark) + '</td>' +
      '<td class="num">' + fmtWon(res.supplyActual) + '</td>' +
      '<td class="num" colspan="2">부가세 포함 ' + fmtWon(res.totalInclVat) + '</td>' +
    '</tr>';
  }

  function recalcTax() {
    var mode = $('taxMode').value;
    var res = E.compareCashDiscountVsTax({
      mode: mode,
      totalSupply: Number($('taxTotalSupply').value) || 0,
      cashDiscountRate: Number($('cashDiscountRate').value) || 10,
      capitalExpSupply: Number($('capitalExpSupply').value) || 0,
      capitalGainProfit: Number($('capitalGainProfit').value) || 0,
      holdingYears: Number($('holdingYears').value) || 0,
      oneHouseHighPrice: $('oneHouseHighPrice').value === 'true',
      salePrice: Number($('salePrice').value) || 0,
      taxpayerType: $('taxpayerType').value,
      bizTaxRate: Number($('bizTaxRate').value) || 24
    });
    state.lastTaxAnalysis = res;

    if (mode === 'residential') {
      var fullCls = res.netBenefitFullInvoice >= 0 ? 'text-safe' : 'text-warn';
      var capCls = res.netBenefitCapitalOnly >= 0 ? 'text-safe' : 'text-warn';
      $('taxKpis').innerHTML = [
        '<div class="kpi-card"><div class="kpi-label">현금 할인 시 즉시 절감액</div><div class="kpi-value">' + fmtWon(res.cashDiscountSaving) + '</div><div class="kpi-sub">부가세 ' + fmtWon(res.vatAmount) + ' 미부담 조건</div></div>',
        '<div class="kpi-card"><div class="kpi-label">양도소득세 절감액 (지방세 포함)</div><div class="kpi-value text-primary">' + fmtWon(res.cgtTaxSaved) + '</div><div class="kpi-sub">한계세율 ' + res.marginalRatePct + '% · 장특공제 ' + res.lthRatePct + '%</div></div>',
        '<div class="kpi-card"><div class="kpi-label">전체 증빙 수취 순손익</div><div class="kpi-value ' + fullCls + '">' + (res.netBenefitFullInvoice >= 0 ? '+' : '') + fmtWon(res.netBenefitFullInvoice) + '</div><div class="kpi-sub">양도세 절세 − 전체 현금할인 포기액</div></div>',
        '<div class="kpi-card"><div class="kpi-label">자본적 지출만 증빙 시 순손익</div><div class="kpi-value ' + capCls + '">' + (res.netBenefitCapitalOnly >= 0 ? '+' : '') + fmtWon(res.netBenefitCapitalOnly) + '</div><div class="kpi-sub">자본적 지출 부가세 ' + fmtWon(res.capitalOnlyVat) + ' 기준</div></div>'
      ].join('');
    } else {
      var advCls = res.invoiceAdvantage >= 0 ? 'text-safe' : 'text-warn';
      $('taxKpis').innerHTML = [
        '<div class="kpi-card"><div class="kpi-label">부가세 매입세액공제 (환급)</div><div class="kpi-value text-primary">' + fmtWon(res.vatCredit) + '</div><div class="kpi-sub">일반·법인 100% 환급 / 간이 0.5%</div></div>',
        '<div class="kpi-card"><div class="kpi-label">5년 감가상각 소득·법인세 절감</div><div class="kpi-value text-safe">' + fmtWon(res.incomeTaxSaved) + '</div><div class="kpi-sub">시설장치 5년 경비처리 합계</div></div>',
        '<div class="kpi-card"><div class="kpi-label">세금계산서 수취 순유리액</div><div class="kpi-value ' + advCls + '">' + (res.invoiceAdvantage >= 0 ? '+' : '') + fmtWon(res.invoiceAdvantage) + '</div><div class="kpi-sub">현금할인 실질비용 대비 절감</div></div>',
        '<div class="kpi-card"><div class="kpi-label">무증빙 시 적격증빙불비가산세</div><div class="kpi-value text-danger">' + fmtWon(res.proofPenalty2Pct) + '</div><div class="kpi-sub">공급가액의 2% 가산세 리스크</div></div>'
      ].join('');
    }

    var alertEl = $('taxAlertBox');
    alertEl.className = 'alert-box alert-' + res.recLevel;
    alertEl.innerHTML = '<strong>세무 전략 결론:</strong> ' + res.recommendation;
  }

  function recalcRisk() {
    var res = E.analyzeMilestoneAndRisk({
      totalContractInclVat: Number($('riskContractTotal').value) || 0,
      pctContract: Number($('pctContract').value) || 0,
      pctStart: Number($('pctStart').value) || 0,
      pctMid: Number($('pctMid').value) || 0,
      pctFinal: Number($('pctFinal').value) || 0,
      pctRetention: Number($('pctRetention').value) || 0,
      warrantyRatePct: Number($('warrantyRatePct').value) || 5,
      delayDays: Number($('delayDays').value) || 0,
      dailyDelayRate: Number($('dailyDelayRate').value) || 0.1,
      dailyExtraCost: Number($('dailyExtraCost').value) || 0
    });
    state.lastRiskAnalysis = res;

    var upCls = res.upfrontPct > 50 ? 'text-danger' : (res.upfrontPct > 40 ? 'text-warn' : 'text-safe');
    $('riskKpis').innerHTML = [
      '<div class="kpi-card"><div class="kpi-label">선지급 비중 (계약+착공)</div><div class="kpi-value ' + upCls + '">' + res.upfrontPct + '%</div><div class="kpi-sub">안전 권장: 40% 이하 (50% 초과 먹튀 위험)</div></div>',
      '<div class="kpi-card"><div class="kpi-label">하자보수보증금 (' + res.warrantyRatePct + '%)</div><div class="kpi-value text-primary">' + fmtWon(res.warrantyDeposit) + '</div><div class="kpi-sub">이행보증증권 연 수수료 약 ' + fmtWon(res.suretyBondAnnualFee) + '</div></div>',
      '<div class="kpi-card"><div class="kpi-label">예상 지체상금 (' + res.delayDays + '일 지연)</div><div class="kpi-value text-warn">' + fmtWon(res.totalDelayPenalty) + '</div><div class="kpi-sub">1일 ' + fmtWon(res.dailyDelayPenalty) + ' (' + res.dailyDelayRate + '%/일)</div></div>',
      '<div class="kpi-card"><div class="kpi-label">지연 총 손해 (지체상금+추가비)</div><div class="kpi-value text-danger">' + fmtWon(res.totalCombinedDamage) + '</div><div class="kpi-sub">' + (res.licenseRequired ? '1,500만원 이상: 실내건축 면허 확인 필수' : '1,500만원 미만 경미공사') + '</div></div>'
    ].join('');

    var alertEl = $('riskAlertBox');
    alertEl.className = 'alert-box alert-' + res.riskLevel;
    alertEl.innerHTML = '<strong>기성금 · 계약 안전 진단 (합계 ' + res.sumPct + '%)</strong><ul>' +
      res.riskAlerts.map(function (a) { return '<li>' + a + '</li>'; }).join('') + '</ul>';

    $('milestoneTableBody').innerHTML = res.stages.map(function (s) {
      var ok = s.pct <= s.safeMax;
      return '<tr>' +
        '<td>' + s.label + '</td>' +
        '<td class="num">' + s.pct + '%</td>' +
        '<td class="num">' + fmtWon(s.amount) + '</td>' +
        '<td class="num">' + s.safeMax + '% 이하</td>' +
        '<td class="center">' + (ok ? '<span class="tag tag-ok">안전</span>' : '<span class="tag tag-high">초과 주의</span>') + '</td>' +
      '</tr>';
    }).join('');
  }

  function recalcRoi() {
    var res = E.analyzeCommercialRoi({
      supplyCost: Number($('roiSupplyCost').value) || 0,
      pyeong: Number($('roiPyeong').value) || 15,
      bizTaxRate: Number($('roiTaxRate').value) || 24,
      monthlyNetProfit: Number($('monthlyNetProfit').value) || 0,
      restorePerPyeong: Number($('restorePerPyeong').value) || 200000,
      leaseMonths: Number($('leaseMonths').value) || 24,
      includeDemolitionGrant: $('includeDemolitionGrant').value === 'true'
    });
    state.lastRoiAnalysis = res;

    var roiCls = res.roiLevel === 'safe' ? 'text-safe' : (res.roiLevel === 'warn' ? 'text-warn' : 'text-danger');
    $('roiKpis').innerHTML = [
      '<div class="kpi-card"><div class="kpi-label">5년 감가상각 누적 절세액</div><div class="kpi-value text-safe">' + fmtWon(res.totalTaxShield) + '</div><div class="kpi-sub">실효세율 ' + res.effectiveTaxRatePct + '% (지방세 포함)</div></div>',
      '<div class="kpi-card"><div class="kpi-label">퇴거 시 순 원상복구비</div><div class="kpi-value text-warn">' + fmtWon(res.netRestoreCost) + '</div><div class="kpi-sub">총 ' + fmtWon(res.grossRestoreCost) + ' − 철거지원 ' + fmtWon(res.demolitionGrantEst) + '</div></div>',
      '<div class="kpi-card"><div class="kpi-label">매월 원상복구 적립 권장액</div><div class="kpi-value">' + fmtWon(res.monthlyRestoreReserve) + '/월</div><div class="kpi-sub">임대차 계약기간 기준 균등 적립</div></div>',
      '<div class="kpi-card"><div class="kpi-label">실질 투자회수기간 (Payback)</div><div class="kpi-value ' + roiCls + '">' + (res.paybackMonthsNet !== null ? res.paybackMonthsNet + '개월' : '-') + '</div><div class="kpi-sub">실질 순부담 ' + fmtWon(res.effectiveNetOutlay) + ' 기준</div></div>'
    ].join('');

    var alertEl = $('roiAlertBox');
    alertEl.className = 'alert-box alert-' + res.roiLevel;
    alertEl.innerHTML = '<strong>상가 투자회수 진단:</strong> ' + res.roiVerdict;

    $('roiTableBody').innerHTML = res.schedule.map(function (row) {
      return '<tr>' +
        '<td class="center">' + row.year + '년차</td>' +
        '<td class="num">' + fmtWon(row.depreciation) + '</td>' +
        '<td class="num text-safe">' + fmtWon(row.taxShield) + '</td>' +
        '<td class="num">' + fmtWon(row.bookValue) + '</td>' +
      '</tr>';
    }).join('');
  }

  function renderLegalDoc() {
    var bom = state.lastBomAnalysis || {};
    var risk = state.lastRiskAnalysis || {};
    var text = E.generateLegalTemplate(state.activeDocType, {
      clientName: $('docClientName').value,
      vendorName: $('docVendorName').value,
      siteAddress: $('docSiteAddress').value,
      projectName: $('projectName').value,
      pyeong: Number($('pyeong').value) || 34,
      supplyAmount: bom.vendorSupply || 0,
      vatAmount: bom.vendorVat || 0,
      startDate: $('docStartDate').value,
      endDate: $('docEndDate').value,
      delayDays: risk.delayDays || 0,
      dailyDelayRate: risk.dailyDelayRate || 0.1,
      totalDelayPenalty: risk.totalDelayPenalty || 0,
      warrantyRatePct: risk.warrantyRatePct || 5,
      warrantyDeposit: risk.warrantyDeposit || 0,
      capitalExpSupply: bom.capitalExpSupply || 0,
      defectSummary: $('docDefectSummary').value
    });
    $('docPreview').value = text;
  }

  function recalcAll(syncCap) {
    recalcBom(!!syncCap);
    recalcTax();
    recalcRisk();
    recalcRoi();
    renderLegalDoc();
  }

  function downloadBlob(content, filename, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    // Tabs
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.toggle('active', b === btn); });
        document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.toggle('active', p.id === target); });
      });
    });

    // Presets
    document.querySelectorAll('.preset-bar .preset-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPreset(btn.getAttribute('data-preset'));
        showToast('프리셋이 적용되었습니다: ' + btn.textContent);
      });
    });

    // Rebuild BOM when category/pyeong/grade changes
    ['category', 'pyeong', 'grade'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        state.bomItems = E.buildDefaultBom($('category').value, Number($('pyeong').value) || 30, $('grade').value);
        recalcAll(true);
      });
    });

    $('btnResetBom').addEventListener('click', function () {
      state.bomItems = E.buildDefaultBom($('category').value, Number($('pyeong').value) || 30, $('grade').value);
      recalcAll(true);
      showToast('표준 공종별 단가로 초기화되었습니다.');
    });

    // BOM table delegation
    $('bomTableBody').addEventListener('input', function (e) {
      var idx = e.target.getAttribute('data-bom-amt');
      if (idx !== null) {
        state.bomItems[Number(idx)].actualAmount = Math.max(0, Number(e.target.value) || 0);
        recalcBom(true);
        recalcTax();
        renderLegalDoc();
      }
    });

    $('bomTableBody').addEventListener('change', function (e) {
      var inc = e.target.getAttribute('data-bom-inc');
      if (inc !== null) {
        state.bomItems[Number(inc)].included = e.target.checked;
        recalcBom(true);
        recalcTax();
        renderLegalDoc();
      }
    });

    $('bomTableBody').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-bom-cap]');
      if (btn) {
        var idx = Number(btn.getAttribute('data-bom-cap'));
        state.bomItems[idx].capitalExp = !state.bomItems[idx].capitalExp;
        recalcBom(true);
        recalcTax();
        renderLegalDoc();
      }
    });

    // General inputs
    ['projectName', 'overheadRate', 'vendorQuoteSupply'].forEach(function (id) {
      $(id).addEventListener('input', function () { recalcAll(false); });
    });

    $('taxMode').addEventListener('change', function () {
      toggleTaxModeFields();
      recalcTax();
    });

    ['taxTotalSupply', 'cashDiscountRate', 'capitalExpSupply', 'capitalGainProfit', 'holdingYears', 'oneHouseHighPrice', 'salePrice', 'taxpayerType', 'bizTaxRate'].forEach(function (id) {
      $(id).addEventListener('input', recalcTax);
      $(id).addEventListener('change', recalcTax);
    });

    ['riskContractTotal', 'pctContract', 'pctStart', 'pctMid', 'pctFinal', 'pctRetention', 'warrantyRatePct', 'delayDays', 'dailyDelayRate', 'dailyExtraCost'].forEach(function (id) {
      $(id).addEventListener('input', function () { recalcRisk(); renderLegalDoc(); });
    });

    ['roiSupplyCost', 'roiPyeong', 'roiTaxRate', 'monthlyNetProfit', 'restorePerPyeong', 'leaseMonths', 'includeDemolitionGrant'].forEach(function (id) {
      $(id).addEventListener('input', recalcRoi);
      $(id).addEventListener('change', recalcRoi);
    });

    // Legal templates
    document.querySelectorAll('[data-doc]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.activeDocType = btn.getAttribute('data-doc');
        document.querySelectorAll('[data-doc]').forEach(function (b) { b.classList.toggle('active', b === btn); });
        renderLegalDoc();
      });
    });

    ['docClientName', 'docVendorName', 'docSiteAddress', 'docStartDate', 'docEndDate', 'docDefectSummary'].forEach(function (id) {
      $(id).addEventListener('input', renderLegalDoc);
    });

    $('btnCopyDoc').addEventListener('click', function () {
      var text = $('docPreview').value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { showToast('서식 본문이 클립보드에 복사되었습니다.'); });
      } else {
        $('docPreview').select();
        document.execCommand('copy');
        showToast('서식 본문이 복사되었습니다.');
      }
    });

    $('btnExportCsv').addEventListener('click', function () {
      if (!state.lastBomAnalysis) return;
      var csv = E.generateBomCsv(state.lastBomAnalysis, $('projectName').value);
      downloadBlob(csv, 'k-interior-bom-2026.csv', 'text/csv;charset=utf-8;');
      showToast('UTF-8 BOM CSV 파일이 다운로드되었습니다.');
    });

    $('btnExportJson').addEventListener('click', function () {
      var payload = {
        exportedAt: new Date().toISOString(),
        projectName: $('projectName').value,
        bom: state.lastBomAnalysis,
        tax: state.lastTaxAnalysis,
        risk: state.lastRiskAnalysis,
        roi: state.lastRoiAnalysis
      };
      downloadBlob(JSON.stringify(payload, null, 2), 'k-interior-report-2026.json', 'application/json;charset=utf-8;');
      showToast('JSON 리포트가 저장되었습니다.');
    });

    $('btnPrint').addEventListener('click', function () { window.print(); });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    applyPreset('apt34');
  });
})();
