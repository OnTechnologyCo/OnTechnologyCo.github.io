(function () {
  'use strict';

  const E = window.KStockTaxEngine;
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  const fmtMan = (n) => {
    const v = Math.round(Number(n) || 0);
    if (Math.abs(v) >= 100000000) return (v / 100000000).toFixed(2) + '억 원';
    if (Math.abs(v) >= 10000) return Math.round(v / 10000).toLocaleString('ko-KR') + '만 원';
    return v.toLocaleString('ko-KR') + '원';
  };

  let trades = [
    { ticker: 'NVDA', buyAmountKrw: 26000000, sellAmountKrw: 50000000, feesKrw: 120000, status: 'realized' },
    { ticker: 'MSFT', buyAmountKrw: 15000000, sellAmountKrw: 18500000, feesKrw: 50000, status: 'realized' },
    { ticker: 'INTC', buyAmountKrw: 18000000, sellAmountKrw: 10000000, feesKrw: 40000, status: 'unrealized' },
    { ticker: 'BABA', buyAmountKrw: 12000000, sellAmountKrw: 8500000, feesKrw: 30000, status: 'unrealized' }
  ];

  let lastReport = {};

  function renderTradesTable() {
    const tbody = $('tradeTableBody');
    tbody.innerHTML = '';
    trades.forEach((t, idx) => {
      const net = Math.round((Number(t.sellAmountKrw) || 0) - (Number(t.buyAmountKrw) || 0) - (Number(t.feesKrw) || 0));
      const tr = document.createElement('tr');
      tr.innerHTML =
        '<td><input type="text" data-field="ticker" data-idx="' + idx + '" value="' + escapeHtml(t.ticker) + '" /></td>' +
        '<td><select data-field="status" data-idx="' + idx + '">' +
          '<option value="realized"' + (t.status === 'realized' ? ' selected' : '') + '>실현(매도완료)</option>' +
          '<option value="unrealized"' + (t.status === 'unrealized' ? ' selected' : '') + '>미실현(보유중)</option>' +
        '</select></td>' +
        '<td><input type="number" data-field="buyAmountKrw" data-idx="' + idx + '" value="' + t.buyAmountKrw + '" step="500000" min="0" /></td>' +
        '<td><input type="number" data-field="sellAmountKrw" data-idx="' + idx + '" value="' + t.sellAmountKrw + '" step="500000" min="0" /></td>' +
        '<td><input type="number" data-field="feesKrw" data-idx="' + idx + '" value="' + t.feesKrw + '" step="10000" min="0" /></td>' +
        '<td class="' + (net >= 0 ? 'tag-ok' : 'tag-danger') + '">' + (net >= 0 ? '+' : '') + fmt(net) + '</td>' +
        '<td class="no-print"><button class="btn danger sm" type="button" data-del="' + idx + '">삭제</button></td>';
      tbody.appendChild(tr);
    });

    tbody.querySelectorAll('input, select').forEach((inp) => {
      inp.addEventListener('change', (ev) => {
        const idx = Number(ev.target.dataset.idx);
        const f = ev.target.dataset.field;
        trades[idx][f] = (f === 'ticker' || f === 'status') ? ev.target.value : Number(ev.target.value || 0);
        recalcAll();
      });
    });

    tbody.querySelectorAll('button[data-del]').forEach((btn) => {
      btn.addEventListener('click', (ev) => {
        const idx = Number(ev.target.dataset.del);
        trades.splice(idx, 1);
        recalcAll();
      });
    });
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function kpiHtml(label, value, sub, cls) {
    return '<div class="kpi ' + (cls || '') + '"><div class="kpi-label">' + label + '</div><div class="kpi-value">' + value + '</div><div class="kpi-sub">' + sub + '</div></div>';
  }

  function recalcCapGain() {
    const applyHarvesting = $('chkApplyHarvest').checked;
    const res = E.calculateOverseasCapGain(trades, { applyHarvesting });
    lastReport.capGain = res;

    $('capGainKpis').innerHTML = [
      kpiHtml('실현 순양도차익', fmt(res.netRealizedProfit), '실현이익 ' + fmtMan(res.realizedGainSum) + ' / 실현손실 ' + fmtMan(res.realizedLossSum)),
      kpiHtml('기본 납부세액 (손절 전)', fmt(res.baseTotalTax), '과세표준 ' + fmtMan(res.baseTaxable) + ' · 실효세율 ' + res.effectiveTaxRatePct + '%', res.baseTotalTax > 0 ? 'warn' : 'highlight'),
      kpiHtml('연말 손절매 반영 후 세액', fmt(res.harvestedTotalTax), '미실현 손실 가용 ' + fmtMan(res.unrealizedLossAvailable) + ' 중 ' + fmtMan(res.actualHarvestLossUsed) + ' 상계', res.harvestedTotalTax < res.baseTotalTax ? 'highlight' : ''),
      kpiHtml('최대 손익통산 절세액', fmt(res.potentialTaxSavings), '세금 0원 달성에 필요한 추가 손실: ' + fmtMan(res.optimalHarvestLossNeeded), res.potentialTaxSavings > 0 ? 'highlight' : '')
    ].join('');

    const box = $('capGainAlert');
    if (res.potentialTaxSavings > 0) {
      box.className = 'alert-box ok';
      box.innerHTML = '<strong>연말 절세 전략 제안:</strong> 현재 미실현 평가손실 종목 중 <strong>' + fmt(res.actualHarvestLossUsed) + '</strong> 규모의 손실을 올해 결제일(미국 T+1 기준 12월 29일 전후) 내에 매도해 손익통산하면 내년 5월 해외주식 양도소득세를 <strong>' + fmt(res.potentialTaxSavings) + '</strong> 즉시 절감할 수 있습니다. (매도 후 재매수 가능, 미국 세법상 Wash Sale은 한국 거주자 양도세에 미적용)';
    } else if (res.baseTotalTax === 0) {
      box.className = 'alert-box ok';
      box.innerHTML = '<strong>비과세 구간:</strong> 실현 순이익이 연간 기본공제 250만 원 이하로 내년 5월 납부할 해외주식 양도소득세가 0원입니다.';
    } else {
      box.className = 'alert-box warn';
      box.innerHTML = '<strong>손익통산 여력 부족:</strong> 미실현 손실 종목이 없어 기본 납부세액 <strong>' + fmt(res.baseTotalTax) + '</strong>이 예상됩니다. 탭 2(배우자·자녀 증여 절세) 시뮬레이션을 확인해 보세요.';
    }
  }

  function recalcGift() {
    const res = E.calculateGiftTaxStrategy({
      relation: $('giftRelation').value,
      buyAmountKrw: Number($('giftBuyAmount').value || 0),
      currentValueKrw: Number($('giftCurrentValue').value || 0),
      priorGifts10YKrw: Number($('giftPrior10Y').value || 0),
      holdMonthsAfterGift: Number($('giftHoldMonths').value || 0),
      alreadyUsedBasicDeduction: $('giftBasicUsed').checked
    });
    lastReport.gift = res;

    $('giftKpis').innerHTML = [
      kpiHtml('본인 직접 매도 시 양도세', fmt(res.directCapGainTax), '양도차익 ' + fmtMan(res.capitalGain) + ' 기준 (22%)', 'warn'),
      kpiHtml('증여세 (3% 신고공제 후)', fmt(res.netGiftTax), '잔여 공제한도 ' + fmtMan(res.remainingExemption) + ' / 과표 ' + fmtMan(res.giftTaxBase), res.netGiftTax === 0 ? 'highlight' : ''),
      kpiHtml('증여 후 매도 시 총 세부담', fmt(res.totalTaxViaGift), res.carryoverApplies ? '1년 미만 매도 → 이월과세 적용!' : '1년 경과 → 취득가액 상향 인정', res.carryoverApplies ? 'danger' : 'highlight'),
      kpiHtml('증여 전략 순 절세액', (res.netTaxSavings >= 0 ? '+' : '') + fmt(res.netTaxSavings), res.recommended ? '증여 후 1년 보유 매도 유리' : '직접 매도 또는 보유기간 연장 필요', res.recommended ? 'highlight' : 'danger')
    ].join('');

    const box = $('giftAlert');
    if (res.carryoverApplies) {
      box.className = 'alert-box danger';
      box.innerHTML = '<strong>2025+ 해외주식 이월과세 경고:</strong> 증여일로부터 <strong>1년(12개월) 미만</strong>에 매도하면 증여자의 원래 취득가액(' + fmt(res.buyAmount) + ')으로 양도세가 과세되어 절세 효과가 사라집니다. 최소 <strong>12개월 이상 보유</strong> 후 매도해야 취득가액 상향 절세 효과를 얻을 수 있습니다.';
    } else if (res.recommended) {
      box.className = 'alert-box ok';
      box.innerHTML = '<strong>증여 절세 추천:</strong> 증여 후 1년 이상 보유하고 매도하면 본인 직접 매도 대비 <strong>' + fmt(res.netTaxSavings) + '</strong>의 세금을 절감할 수 있습니다. (단, 증여가액은 증여일 전후 2개월 종가 평균으로 평가되며 수증자 계좌로 자금이 실질 귀속되어야 합니다.)';
    } else {
      box.className = 'alert-box warn';
      box.innerHTML = '<strong>직접 매도 유리:</strong> 증여 공제한도 초과로 발생하는 증여세(' + fmt(res.netGiftTax) + ')가 양도세보다 크거나 같아 증여 절세 실익이 없습니다.';
    }
  }

  function recalcDiv() {
    const res = E.calculateDividendAndCompTax({
      domesticDividendKrw: Number($('divDomestic').value || 0),
      foreignDividendKrw: Number($('divForeign').value || 0),
      foreignWithholdRatePct: Number($('divForeignRate').value || 15),
      interestIncomeKrw: Number($('divInterest').value || 0),
      otherTaxableIncomeKrw: Number($('divOtherIncome').value || 0),
      subscriberType: $('divNhiType').value
    });
    lastReport.dividend = res;

    $('divKpis').innerHTML = [
      kpiHtml('총 금융소득 (이자+배당)', fmt(res.totalFinancialIncome), res.isComprehensiveTarget ? '2,000만 초과 → 종합과세 대상' : '2,000만 이하 → 분리과세 종결', res.isComprehensiveTarget ? 'warn' : 'highlight'),
      kpiHtml('5월 종합소득세 추가 납부액', fmt(res.additionalMayTax), '적용 한계세율 ' + res.marginalRatePct + '% (기납부 원천징수·외국납부세액 공제 반영)', res.additionalMayTax > 0 ? 'danger' : 'highlight'),
      kpiHtml('금융소득 총 세부담', fmt(res.totalFinancialTaxBurden), '실효세율 ' + res.effectiveFinTaxRatePct + '% (국내원천징수 ' + fmtMan(res.domesticWithheldTotal) + ' + 해외 ' + fmtMan(res.foreignWithheldTax) + ')'),
      kpiHtml('건강보험료 리스크 판정', res.nhiStatus, '연간 추가 건보료 추정: ' + fmt(res.estimatedExtraNhiAnnual), res.dependentDisqualified || res.estimatedExtraNhiAnnual > 0 ? 'danger' : 'highlight')
    ].join('');

    const box = $('divAlert');
    box.className = 'alert-box ' + (res.dependentDisqualified || res.additionalMayTax > 0 ? 'danger' : 'ok');
    box.innerHTML = '<strong>건보료 &amp; 절세 진단:</strong> ' + res.nhiMessage + (res.isComprehensiveTarget ? ' 또한 금융소득 2,000만 원 초과분(' + fmt(res.excessFinancialIncome) + ')을 중개형 ISA·연금저축·비과세/분리과세 상품으로 분산하면 5월 추가 세금과 건보료 부담을 동시에 줄일 수 있습니다.' : '');
  }

  function recalcAcct() {
    const res = E.compareInvestmentAccounts({
      principalKrw: Number($('acctPrincipal').value || 100000000),
      years: Number($('acctYears').value || 15),
      annualPriceReturnPct: Number($('acctPriceReturn').value || 7.5),
      annualDivYieldPct: Number($('acctDivYield').value || 2.5),
      isaType: $('acctIsaType').value,
      pensionWithdrawRatePct: Number($('acctPensionRate').value || 5.5)
    });
    lastReport.accounts = res;

    const best = res.accounts.reduce((a, b) => (b.netValue > a.netValue ? b : a), res.accounts[0]);
    const usDirect = res.accounts[0];

    $('acctKpis').innerHTML = [
      kpiHtml('최적 절세 계좌', res.bestAccount, res.years + '년 후 세후 ' + fmtMan(best.netValue), 'highlight'),
      kpiHtml('최대 세후 자산 격차', '+' + fmt(res.maxAfterTaxAdvantage), '최적 계좌 vs 최하위 계좌 차이', 'highlight'),
      kpiHtml('미국 직투 세후 평가액', fmt(usDirect.netValue), '총 세부담 ' + fmtMan(usDirect.totalTax) + ' (실효 ' + usDirect.effectiveTaxRatePct + '%)', 'warn'),
      kpiHtml('투자 원금 대비 세후 수익률', '+' + (((best.netValue - res.principal) / res.principal) * 100).toFixed(1) + '%', '최적 계좌 기준 (배당 재투자 가정)')
    ].join('');

    const maxVal = Math.max(...res.accounts.map((a) => a.netValue), 1);
    const colors = ['c1', 'c2', 'c3', 'c4'];
    $('acctBars').innerHTML = res.accounts.map((a, i) => {
      const pct = Math.max(4, Math.round((a.netValue / maxVal) * 100));
      return '<div class="bar-row">' +
        '<div class="bar-head"><span><strong>' + a.label + '</strong> (' + a.note + ')</span><span><strong>' + fmt(a.netValue) + '</strong> (세금 ' + fmtMan(a.totalTax) + ')</span></div>' +
        '<div class="bar-track"><div class="bar-fill ' + colors[i % colors.length] + '" style="width:' + pct + '%"></div></div>' +
      '</div>';
    }).join('');

    $('acctTableBody').innerHTML = res.accounts.map((a) => {
      const isBest = a.label === res.bestAccount;
      return '<tr class="' + (isBest ? 'total-row' : '') + '">' +
        '<td>' + a.label + (isBest ? ' ★' : '') + '</td>' +
        '<td style="text-align:left;">' + a.note + '</td>' +
        '<td>' + fmt(a.grossValue) + '</td>' +
        '<td>' + fmt(a.totalTax) + '</td>' +
        '<td>' + fmt(a.netValue) + '</td>' +
        '<td>' + a.effectiveTaxRatePct + '%</td>' +
      '</tr>';
    }).join('');
  }

  function recalcAll() {
    renderTradesTable();
    recalcCapGain();
    recalcGift();
    recalcDiv();
    recalcAcct();
  }

  function activateTab(tabId) {
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabId));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === tabId));
  }

  function applyPreset(name) {
    if (name === 'harvest') {
      trades = [
        { ticker: 'NVDA', buyAmountKrw: 26000000, sellAmountKrw: 50000000, feesKrw: 120000, status: 'realized' },
        { ticker: 'MSFT', buyAmountKrw: 15000000, sellAmountKrw: 18500000, feesKrw: 50000, status: 'realized' },
        { ticker: 'INTC', buyAmountKrw: 18000000, sellAmountKrw: 10000000, feesKrw: 40000, status: 'unrealized' },
        { ticker: 'BABA', buyAmountKrw: 12000000, sellAmountKrw: 8500000, feesKrw: 30000, status: 'unrealized' }
      ];
      $('chkApplyHarvest').checked = true;
      activateTab('tab-capgain');
    } else if (name === 'spouseGift') {
      $('giftRelation').value = 'spouse';
      $('giftBuyAmount').value = 60000000;
      $('giftCurrentValue').value = 180000000;
      $('giftPrior10Y').value = 0;
      $('giftHoldMonths').value = 13;
      $('giftBasicUsed').checked = true;
      activateTab('tab-gift');
    } else if (name === 'dividendRetiree') {
      $('divDomestic').value = 14000000;
      $('divForeign').value = 9000000;
      $('divForeignRate').value = 15;
      $('divInterest').value = 5000000;
      $('divOtherIncome').value = 12000000;
      $('divNhiType').value = 'dependent';
      activateTab('tab-div');
    } else if (name === 'longTermEtf') {
      $('acctPrincipal').value = 100000000;
      $('acctYears').value = 15;
      $('acctPriceReturn').value = 8.0;
      $('acctDivYield').value = 2.5;
      $('acctIsaType').value = 'seomin';
      $('acctPensionRate').value = '4.4';
      activateTab('tab-acct');
    }
    recalcAll();
  }

  function downloadFile(filename, content, mime) {
    const blob = new Blob(['\uFEFF' + content], { type: mime });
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
    document.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => activateTab(btn.dataset.tab));
    });
    document.querySelectorAll('.pill[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    $('btnAddTrade').addEventListener('click', () => {
      trades.push({ ticker: 'AAPL', buyAmountKrw: 10000000, sellAmountKrw: 12000000, feesKrw: 30000, status: 'realized' });
      recalcAll();
    });

    $('chkApplyHarvest').addEventListener('change', recalcCapGain);

    ['giftRelation', 'giftBuyAmount', 'giftCurrentValue', 'giftPrior10Y', 'giftHoldMonths', 'giftBasicUsed'].forEach((id) => {
      $(id).addEventListener('input', recalcGift);
      $(id).addEventListener('change', recalcGift);
    });

    ['divDomestic', 'divForeign', 'divForeignRate', 'divInterest', 'divOtherIncome', 'divNhiType'].forEach((id) => {
      $(id).addEventListener('input', recalcDiv);
      $(id).addEventListener('change', recalcDiv);
    });

    ['acctPrincipal', 'acctYears', 'acctPriceReturn', 'acctDivYield', 'acctIsaType', 'acctPensionRate'].forEach((id) => {
      $(id).addEventListener('input', recalcAcct);
      $(id).addEventListener('change', recalcAcct);
    });

    $('csvImportInput').addEventListener('change', (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const lines = String(reader.result || '').split(/\r?\n/).filter((l) => l.trim());
        const parsed = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((s) => s.trim());
          if (cols.length >= 4) {
            parsed.push({
              ticker: cols[0] || ('STOCK-' + i),
              status: cols[1] === 'unrealized' ? 'unrealized' : 'realized',
              buyAmountKrw: Number(cols[2]) || 0,
              sellAmountKrw: Number(cols[3]) || 0,
              feesKrw: Number(cols[4]) || 0
            });
          }
        }
        if (parsed.length > 0) {
          trades = parsed;
          recalcAll();
        }
      };
      reader.readAsText(file, 'utf-8');
      ev.target.value = '';
    });

    $('btnExportCsv').addEventListener('click', () => {
      const header = 'ticker,status,buyAmountKrw,sellAmountKrw,feesKrw,netProfitKrw';
      const rows = (lastReport.capGain ? lastReport.capGain.rows : []).map((r) =>
        [r.ticker, r.status, r.buyAmountKrw, r.sellAmountKrw, r.feesKrw, r.netProfit].join(',')
      );
      downloadFile('k-stock-tax-trades-2026.csv', [header].concat(rows).join('\n'), 'text/csv;charset=utf-8');
    });

    $('btnExportJson').addEventListener('click', () => {
      downloadFile('k-stock-dividend-tax-report-2026.json', JSON.stringify(lastReport, null, 2), 'application/json;charset=utf-8');
    });

    $('btnPrintPdf').addEventListener('click', () => window.print());
  }

  bindEvents();
  recalcAll();
})();
