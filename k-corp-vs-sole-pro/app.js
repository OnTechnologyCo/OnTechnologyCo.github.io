(function () {
  'use strict';

  const E = window.KCorpVsSoleEngine;
  if (!E) return;

  const PRESETS = {
    seller: {
      operatingProfit: 120000000,
      annualRevenue: 1100000000,
      sector: 'retail',
      dependents: 2,
      ceoSalary: 60000000,
      ceoDividend: 20000000,
      yellowUmbrella: 3000000,
      propertyTaxBase: 150000000,
      minPersonalCash: 55000000
    },
    it: {
      operatingProfit: 180000000,
      annualRevenue: 550000000,
      sector: 'service',
      dependents: 2,
      ceoSalary: 72000000,
      ceoDividend: 20000000,
      yellowUmbrella: 3000000,
      propertyTaxBase: 200000000,
      minPersonalCash: 65000000
    },
    mfg: {
      operatingProfit: 300000000,
      annualRevenue: 1800000000,
      sector: 'mfg_food',
      dependents: 3,
      ceoSalary: 96000000,
      ceoDividend: 20000000,
      yellowUmbrella: 5000000,
      propertyTaxBase: 350000000,
      minPersonalCash: 85000000
    },
    pro: {
      operatingProfit: 500000000,
      annualRevenue: 1200000000,
      sector: 'service',
      dependents: 3,
      ceoSalary: 120000000,
      ceoDividend: 20000000,
      yellowUmbrella: 5000000,
      propertyTaxBase: 600000000,
      minPersonalCash: 100000000
    }
  };

  function $(id) { return document.getElementById(id); }

  function fmtWon(v) {
    return Math.round(Number(v) || 0).toLocaleString('ko-KR') + '원';
  }

  function fmtMan(v) {
    return (Math.round((Number(v) || 0) / 10000)).toLocaleString('ko-KR') + '만원';
  }

  function readInput() {
    return {
      operatingProfit: Number($('operatingProfit').value) || 0,
      annualRevenue: Number($('annualRevenue').value) || 0,
      sector: $('sector').value,
      dependents: Number($('dependents').value) || 1,
      ceoSalary: Number($('ceoSalary').value) || 0,
      ceoDividend: Number($('ceoDividend').value) || 0,
      yellowUmbrella: Number($('yellowUmbrella').value) || 0,
      propertyTaxBase: Number($('propertyTaxBase').value) || 0,
      includeEmploymentInsurance: $('includeEmploymentInsurance').checked,
      minPersonalCash: Number($('minPersonalCash').value) || 0,
      capital: Number($('capital').value) || 10000000,
      conversionMethod: $('conversionMethod').value,
      soleBookkeepingMonthly: Number($('soleBookkeepingMonthly').value) || 0,
      corpBookkeepingMonthly: Number($('corpBookkeepingMonthly').value) || 0,
      isOverpopulatedZone: $('isOverpopulatedZone').checked,
      isStartupTaxExempt: $('isStartupTaxExempt').checked
    };
  }

  function renderCompare(input, cmp) {
    const isCorpBetter = cmp.annualSavings >= 0;
    const kpis = [
      {
        label: '판정 및 연간 절세액',
        value: (isCorpBetter ? '+' : '') + fmtWon(cmp.annualSavings),
        sub: cmp.recommendation,
        cls: isCorpBetter ? 'highlight' : 'warn'
      },
      {
        label: '5년 누적 예상 절세액',
        value: fmtWon(cmp.fiveYearSavings),
        sub: cmp.breakevenProfit
          ? '예상 손익분기 영업이익: 약 ' + fmtMan(cmp.breakevenProfit)
          : '현재 조건 기준 손익분기 4억 초과'
      },
      {
        label: '개인사업자 총 세부담 (실효율)',
        value: fmtWon(cmp.sole.totalBurden),
        sub: '실효부담률 ' + cmp.sole.effectiveRate + '% · 순수익 ' + fmtMan(cmp.sole.netIncome)
      },
      {
        label: '법인사업자 총 세부담 (실효율)',
        value: fmtWon(cmp.corp.totalBurden),
        sub: '실효부담률 ' + cmp.corp.effectiveRate + '% · 대표실수령 ' + fmtMan(cmp.corp.ceoPersonalNetCash)
      }
    ];

    $('compareKpis').innerHTML = kpis.map(function (k) {
      return '<div class="kpi ' + (k.cls || '') + '">' +
        '<div class="kpi-label">' + k.label + '</div>' +
        '<div class="kpi-value">' + k.value + '</div>' +
        '<div class="kpi-sub">' + k.sub + '</div>' +
      '</div>';
    }).join('');

    const maxBurden = Math.max(cmp.sole.totalBurden, cmp.corp.totalBurden, 1);
    const soleW = Math.round((cmp.sole.totalBurden / maxBurden) * 100);
    const corpW = Math.round((cmp.corp.totalBurden / maxBurden) * 100);
    $('compareBars').innerHTML =
      '<div class="bar-row">' +
        '<div class="bar-head"><span>개인사업자 (종소세 + 지역 4대보험)</span><strong>' + fmtWon(cmp.sole.totalBurden) + ' (' + cmp.sole.effectiveRate + '%)</strong></div>' +
        '<div class="bar-track"><div class="bar-fill sole" style="width:' + soleW + '%"></div></div>' +
      '</div>' +
      '<div class="bar-row">' +
        '<div class="bar-head"><span>법인사업자 (법인세 + 근로소득세 + 배당세 + 직장 4대보험)</span><strong>' + fmtWon(cmp.corp.totalBurden) + ' (' + cmp.corp.effectiveRate + '%)</strong></div>' +
        '<div class="bar-track"><div class="bar-fill corp" style="width:' + corpW + '%"></div></div>' +
      '</div>';

    $('soleDetailTable').innerHTML =
      '<tr><th>항목</th><th>금액 / 비율</th></tr>' +
      '<tr><td>연간 영업이익</td><td>' + fmtWon(cmp.sole.operatingProfit) + '</td></tr>' +
      '<tr><td>종합소득 과세표준</td><td>' + fmtWon(cmp.sole.taxableIncome) + '</td></tr>' +
      '<tr><td>종합소득세 (국세 · 최고구간 ' + Math.round(cmp.sole.marginalRate * 100) + '%)</td><td>' + fmtWon(cmp.sole.nationalTax) + '</td></tr>' +
      '<tr><td>지방소득세 (10%)</td><td>' + fmtWon(cmp.sole.localTax) + '</td></tr>' +
      '<tr><td>지역 국민연금 (연)</td><td>' + fmtWon(cmp.sole.insurance.npsAnnual) + '</td></tr>' +
      '<tr><td>지역 건강보험 + 장기요양 (연)</td><td>' + fmtWon(cmp.sole.insurance.nhisAnnual + cmp.sole.insurance.ltcAnnual) + '</td></tr>' +
      '<tr><td>성실신고확인 대상 여부</td><td>' + (cmp.sole.isFaithfulFiling ? '<span class="tag-bad">대상 (매출 ' + fmtMan(cmp.sole.faithfulThreshold) + ' 이상)</span>' : '<span class="tag-ok">비대상</span>') + '</td></tr>' +
      '<tr class="total-row"><td>총 세금·4대보험 부담</td><td>' + fmtWon(cmp.sole.totalBurden) + ' (' + cmp.sole.effectiveRate + '%)</td></tr>' +
      '<tr><td>세후 개인 순수익</td><td>' + fmtWon(cmp.sole.netIncome) + '</td></tr>';

    $('corpDetailTable').innerHTML =
      '<tr><th>항목</th><th>금액 / 비율</th></tr>' +
      '<tr><td>법인 과세표준 (급여·회사4대보험 차감 후)</td><td>' + fmtWon(cmp.corp.corpTaxableProfit) + '</td></tr>' +
      '<tr><td>법인세 + 법인지방소득세 (' + Math.round(cmp.corp.corpTax.marginalRate * 100) + '% 구간)</td><td>' + fmtWon(cmp.corp.corpTax.total) + '</td></tr>' +
      '<tr><td>대표이사 근로소득세 + 지방세</td><td>' + fmtWon(cmp.corp.salaryTotalTax) + '</td></tr>' +
      '<tr><td>배당소득세 (' + (cmp.corp.isFinancialComprehensive ? '금융소득종합과세' : '15.4% 분리과세') + ')</td><td>' + fmtWon(cmp.corp.dividendTotalTax) + '</td></tr>' +
      '<tr><td>직장 4대보험 (본인부담 + 법인부담)</td><td>' + fmtWon(cmp.corp.insurance.grandTotal) + '</td></tr>' +
      '<tr><td>건보 보수외 소득월액보험료 (배당 2천만 초과)</td><td>' + fmtWon(cmp.corp.extraNhisTotal) + '</td></tr>' +
      '<tr><td>법인 사내유보금 (세후 잉여금)</td><td>' + fmtWon(cmp.corp.retainedEarnings) + '</td></tr>' +
      '<tr class="total-row"><td>총 세금·4대보험 부담</td><td>' + fmtWon(cmp.corp.totalBurden) + ' (' + cmp.corp.effectiveRate + '%)</td></tr>' +
      '<tr><td>대표이사 세후 실수령액 (급여+배당)</td><td>' + fmtWon(cmp.corp.ceoPersonalNetCash) + '</td></tr>';

    const warns = cmp.warnings.length > 0
      ? cmp.warnings
      : ['현재 조건에서 특이 세무 경고가 없습니다. 실제 전환 전 보유 부동산·영업권·차입금 승계 여부를 세무사와 확인하세요.'];
    $('warningList').innerHTML = warns.map(function (w) { return '<li>' + w + '</li>'; }).join('');
  }

  function renderOptimize(input) {
    const opt = E.optimizeSalaryDividend(input);
    if (!opt.topPlans.length) {
      $('optimizeTable').innerHTML = '<tr><td style="text-align:left">최소 실수령액 조건을 충족하는 조합이 없습니다. 최소 실수령액을 낮추거나 영업이익을 확인하세요.</td></tr>';
      return;
    }
    let html = '<tr><th>순위</th><th>대표이사 연봉 (월급)</th><th>연간 배당금</th><th>대표 세후 실수령</th><th>사내유보금</th><th>총 세부담</th><th>실효율</th><th>적용</th></tr>';
    opt.topPlans.forEach(function (p, idx) {
      html += '<tr>' +
        '<td><strong>#' + (idx + 1) + '</strong></td>' +
        '<td>' + fmtMan(p.ceoSalary) + ' (' + fmtMan(p.monthlySalary) + '/월)</td>' +
        '<td>' + fmtMan(p.ceoDividend) + (p.isFinancialComprehensive ? ' <span class="tag-warn">종과</span>' : '') + '</td>' +
        '<td>' + fmtMan(p.ceoPersonalNetCash) + '</td>' +
        '<td>' + fmtMan(p.retainedEarnings) + '</td>' +
        '<td class="tag-ok">' + fmtWon(p.totalBurden) + '</td>' +
        '<td>' + p.effectiveRate + '%</td>' +
        '<td><button type="button" class="pill apply-plan" data-sal="' + p.ceoSalary + '" data-div="' + p.ceoDividend + '">적용</button></td>' +
      '</tr>';
    });
    $('optimizeTable').innerHTML = html;

    document.querySelectorAll('.apply-plan').forEach(function (btn) {
      btn.addEventListener('click', function () {
        $('ceoSalary').value = btn.getAttribute('data-sal');
        $('ceoDividend').value = btn.getAttribute('data-div');
        recalcAll();
      });
    });
  }

  function renderConversion(input, cmp) {
    const conv = E.calcConversionCostAndPayback(Object.assign({}, input, {
      annualTaxSavings: cmp.annualSavings
    }));

    $('conversionKpis').innerHTML =
      '<div class="kpi"><div class="kpi-label">법인전환 초기비용 합계</div><div class="kpi-value">' + fmtWon(conv.totalInitialCost) + '</div><div class="kpi-sub">등록면허세·교육세·법무/세무 수수료</div></div>' +
      '<div class="kpi"><div class="kpi-label">연간 추가 기장·조정 유지비</div><div class="kpi-value">' + fmtWon(conv.annualExtraOperatingCost) + '</div><div class="kpi-sub">법인-개인 월 기장료 차액 + 조정료</div></div>' +
      '<div class="kpi ' + (conv.netAnnualBenefit > 0 ? 'highlight' : 'warn') + '"><div class="kpi-label">유지비 차감 후 순 연간 절세액</div><div class="kpi-value">' + fmtWon(conv.netAnnualBenefit) + '</div><div class="kpi-sub">연간 절세액 - 추가 유지비</div></div>' +
      '<div class="kpi"><div class="kpi-label">초기비용 손익분기 회수기간</div><div class="kpi-value">' + (conv.paybackMonths ? conv.paybackMonths + '개월' : '회수 불가') + '</div><div class="kpi-sub">' + (conv.paybackMonths && conv.paybackMonths <= 12 ? '1년 이내 초기비용 회수' : '절세액 대비 비용 검토 필요') + '</div></div>';

    $('conversionTable').innerHTML =
      '<tr><th>비용 항목</th><th>금액</th></tr>' +
      '<tr><td>등록면허세 (' + (conv.isStartupTaxExempt ? '창업감면 면제' : (conv.isOverpopulatedZone ? '과밀억제권역 3배 중과' : '일반 0.4%')) + ')</td><td>' + fmtWon(conv.regTax) + '</td></tr>' +
      '<tr><td>지방교육세 (등록면허세의 20%)</td><td>' + fmtWon(conv.eduTax) + '</td></tr>' +
      '<tr><td>법원 등기수수료·증지대·인감</td><td>' + fmtWon(conv.govFees) + '</td></tr>' +
      '<tr><td>법무사·세무사 전환 수수료 추정</td><td>' + fmtWon(conv.professionalFee) + '</td></tr>' +
      '<tr class="total-row"><td>초기비용 합계</td><td>' + fmtWon(conv.totalInitialCost) + '</td></tr>';
  }

  function renderSweep(input) {
    const rows = E.buildProfitSweepTable(input);
    let html = '<tr><th>연간 영업이익</th><th>대표 연봉</th><th>배당금</th><th>개인 총부담 (실효율)</th><th>법인 총부담 (실효율)</th><th>연간 절세액</th><th>판정</th></tr>';
    rows.forEach(function (r) {
      const cls = r.annualSavings >= 0 ? 'tag-ok' : 'tag-warn';
      html += '<tr>' +
        '<td><strong>' + fmtMan(r.operatingProfit) + '</strong></td>' +
        '<td>' + fmtMan(r.ceoSalary) + '</td>' +
        '<td>' + fmtMan(r.ceoDividend) + '</td>' +
        '<td>' + fmtMan(r.soleTotalBurden) + ' (' + r.soleEffectiveRate + '%)</td>' +
        '<td>' + fmtMan(r.corpTotalBurden) + ' (' + r.corpEffectiveRate + '%)</td>' +
        '<td class="' + cls + '">' + (r.annualSavings >= 0 ? '+' : '') + fmtMan(r.annualSavings) + '</td>' +
        '<td class="' + cls + '">' + r.winner + '</td>' +
      '</tr>';
    });
    $('sweepTable').innerHTML = html;
    return rows;
  }

  let latestState = null;

  function recalcAll() {
    const input = readInput();
    const cmp = E.compareSoleVsCorp(input);
    renderCompare(input, cmp);
    renderOptimize(input);
    renderConversion(input, cmp);
    const sweepRows = renderSweep(input);
    latestState = { input, cmp, sweepRows };
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // Event bindings
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (t) {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-panel').forEach(function (p) {
        p.classList.remove('active');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      $('tab-' + tab.getAttribute('data-tab')).classList.add('active');
    });
  });

  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const p = PRESETS[btn.getAttribute('data-preset')];
      if (!p) return;
      Object.keys(p).forEach(function (k) {
        const el = $(k);
        if (el) el.value = p[k];
      });
      recalcAll();
    });
  });

  document.querySelectorAll('input, select').forEach(function (el) {
    el.addEventListener('input', recalcAll);
    el.addEventListener('change', recalcAll);
  });

  $('btnRunOptimize').addEventListener('click', recalcAll);
  $('btnPrint').addEventListener('click', function () { window.print(); });
  $('btnDownloadCsv').addEventListener('click', function () {
    if (!latestState) return;
    const csv = E.sweepRowsToCsv(latestState.sweepRows);
    downloadFile('k-corp-vs-sole-2026-simulation.csv', csv, 'text/csv;charset=utf-8;');
  });
  $('btnDownloadJson').addEventListener('click', function () {
    if (!latestState) return;
    downloadFile(
      'k-corp-vs-sole-2026-report.json',
      JSON.stringify(latestState, null, 2),
      'application/json;charset=utf-8;'
    );
  });

  recalcAll();
})();
