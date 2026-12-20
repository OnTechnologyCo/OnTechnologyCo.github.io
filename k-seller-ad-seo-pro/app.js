/* K-Seller Ad ROAS & SEO Pro v1.0 — DOM-API UI Controller (0 innerHTML, 0 eval, 0 fetch) */
(function () {
  'use strict';

  var E = window.KAdSeoEngine;
  if (!E) return;

  var lastRoasResult = null;
  var lastCsvDiag = null;

  function $(id) {
    return document.getElementById(id);
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function fmtWon(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '-';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  function fmtNum(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '-';
    return Math.round(n).toLocaleString('ko-KR');
  }

  function fmtPct(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '불가';
    return n.toFixed(1) + '%';
  }

  function makeKpiCard(label, val, sub, valClass) {
    var card = el('div', 'kpi-card');
    card.appendChild(el('div', 'kpi-label', label));
    card.appendChild(el('div', 'kpi-val' + (valClass ? ' ' + valClass : ''), val));
    if (sub) card.appendChild(el('div', 'kpi-sub', sub));
    return card;
  }

  function copyText(text, statusEl, msg) {
    if (!text) return;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (statusEl) statusEl.textContent = msg;
      }).catch(function () {
        fallbackCopy(text, statusEl, msg);
      });
    } else {
      fallbackCopy(text, statusEl, msg);
    }
  }

  function fallbackCopy(text, statusEl, msg) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* noop */ }
    document.body.removeChild(ta);
    if (statusEl) statusEl.textContent = msg;
  }

  // --- Tabs ---
  function activateTab(tabId) {
    var btns = document.querySelectorAll('.tab-btn');
    var panels = document.querySelectorAll('.tab-panel');
    btns.forEach(function (b) {
      var active = b.getAttribute('data-tab') === tabId;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    panels.forEach(function (p) {
      p.classList.toggle('active', p.id === tabId);
    });
  }

  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      activateTab(btn.getAttribute('data-tab'));
    });
  });

  // --- TAB 1: Break-even ROAS & Max CPC ---
  function readRoasInputs() {
    return {
      sellingPrice: $('roas-price').value,
      cogs: $('roas-cogs').value,
      feeRatePct: $('roas-fee').value,
      shippingCost: $('roas-ship').value,
      packagingCost: $('roas-pack').value,
      returnRatePct: $('roas-ret').value,
      targetMarginPct: $('roas-target-margin').value,
      cvrPct: $('roas-cvr').value,
      taxType: $('roas-tax').value,
      simplifiedVaRatePct: $('roas-va').value
    };
  }

  function renderRoas() {
    var r = E.calcBreakEvenRoas(readRoasInputs());
    lastRoasResult = r;

    var grid = $('roas-kpi-grid');
    clearEl(grid);
    grid.appendChild(makeKpiCard(
      '손익분기 ROAS (최소 방어선)',
      r.breakEvenRoasPct !== null ? fmtPct(r.breakEvenRoasPct) : '판매가 부족',
      '손익분기 ACOS ' + fmtPct(r.breakEvenAcosPct) + ' · 최대 CPA ' + fmtWon(r.maxCpa),
      r.isViable ? 'text-accent' : 'text-red'
    ));
    grid.appendChild(makeKpiCard(
      '목표 순마진(' + r.targetMarginPct + '%) 달성 ROAS',
      r.targetRoasPct !== null ? fmtPct(r.targetRoasPct) : '목표 마진 초과',
      r.targetFeasible ? ('목표 순이익 ' + fmtWon(r.targetNetProfit) + ' · 목표 CPA ' + fmtWon(r.targetCpa)) : '광고 전 마진율이 목표 마진율보다 낮습니다',
      r.targetFeasible ? 'text-green' : 'text-amber'
    ));
    grid.appendChild(makeKpiCard(
      '손익분기 최대 입찰가 (Max CPC)',
      fmtWon(r.maxCpc),
      '현재 전환율 ' + $('roas-cvr').value + '% 기준 적자 방지 상한선',
      r.isViable ? 'text-amber' : 'text-red'
    ));
    grid.appendChild(makeKpiCard(
      '목표 마진 달성 적정 CPC',
      r.targetFeasible ? fmtWon(r.targetCpc) : '0원',
      '광고 전 1건 순마진 ' + fmtWon(r.preAdProfit) + ' (' + fmtPct(r.preAdMarginPct) + ')',
      r.targetFeasible ? 'text-green' : 'text-red'
    ));

    var tbody = $('roas-breakdown-body');
    clearEl(tbody);
    var rows = [
      ['판매가 (VAT 포함)', r.sellingPrice, 100],
      ['매입·제조원가', -r.cogs, (r.cogs / r.sellingPrice) * 100],
      ['마켓 수수료', -r.marketFee, (r.marketFee / r.sellingPrice) * 100],
      ['셀러 부담 배송비 + 포장비', -(r.shippingCost + r.packagingCost), ((r.shippingCost + r.packagingCost) / r.sellingPrice) * 100],
      ['반품·교환 기대 손실', -r.returnLoss, (r.returnLoss / r.sellingPrice) * 100],
      ['예상 부가가치세 (' + (r.taxType === 'general' ? '일반' : '간이') + ')', -r.vatPayable, (r.vatPayable / r.sellingPrice) * 100],
      ['광고 전 공헌이익 (가용 광고예산)', r.preAdProfit, r.preAdMarginPct]
    ];
    rows.forEach(function (item, idx) {
      var tr = document.createElement('tr');
      var td0 = el('td', idx === rows.length - 1 ? 'text-accent' : '', item[0]);
      var td1 = el('td', idx === rows.length - 1 ? (r.preAdProfit >= 0 ? 'text-green' : 'text-red') : '', fmtWon(item[1]));
      var td2 = el('td', '', fmtPct(item[2]));
      tr.appendChild(td0);
      tr.appendChild(td1);
      tr.appendChild(td2);
      tbody.appendChild(tr);
    });

    // Matrix
    var mHead = $('roas-matrix-head');
    var mBody = $('roas-matrix-body');
    clearEl(mHead);
    clearEl(mBody);
    var hTr = document.createElement('tr');
    hTr.appendChild(el('th', '', '전환율(CVR) \\ 클릭단가(CPC)'));
    r.cpcSteps.forEach(function (cpc) {
      hTr.appendChild(el('th', '', fmtWon(cpc)));
    });
    mHead.appendChild(hTr);

    r.matrix.forEach(function (row) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', 'CVR ' + row.cvrPct.toFixed(1) + '%'));
      row.cells.forEach(function (cell) {
        var cls = cell.status === 'target' ? 'cell-target' : (cell.status === 'profit' ? 'cell-profit' : 'cell-loss');
        var td = el('td', cls, fmtWon(cell.netProfit) + ' (ROAS ' + Math.round(cell.roasPct) + '%)');
        tr.appendChild(td);
      });
      mBody.appendChild(tr);
    });
  }

  $('roas-preset').addEventListener('change', function () {
    var p = E.MARKET_PRESETS[$('roas-preset').value];
    if (p) {
      $('roas-fee').value = p.feeRatePct;
      $('roas-ship').value = p.defaultShippingKrw;
      renderRoas();
    }
  });

  ['roas-price', 'roas-cogs', 'roas-fee', 'roas-ship', 'roas-pack', 'roas-ret', 'roas-target-margin', 'roas-cvr', 'roas-tax', 'roas-va'].forEach(function (id) {
    $(id).addEventListener('input', renderRoas);
    $(id).addEventListener('change', renderRoas);
  });

  $('btn-roas-sync-csv').addEventListener('click', function () {
    if (lastRoasResult && lastRoasResult.breakEvenRoasPct) {
      $('csv-be-roas').value = Math.round(lastRoasResult.breakEvenRoasPct);
    }
    if (lastRoasResult && lastRoasResult.targetRoasPct) {
      $('csv-target-roas').value = Math.round(lastRoasResult.targetRoasPct);
    }
    activateTab('tab-csv');
    if ($('csv-input').value.trim()) runCsvAnalysis();
  });

  $('btn-roas-sync-promo').addEventListener('click', function () {
    $('promo-price').value = $('roas-price').value;
    $('promo-cogs').value = $('roas-cogs').value;
    $('promo-fee').value = $('roas-fee').value;
    $('promo-ship').value = $('roas-ship').value;
    $('promo-pack').value = $('roas-pack').value;
    $('promo-tax').value = $('roas-tax').value;
    $('promo-va').value = $('roas-va').value;
    renderPromo();
    activateTab('tab-promo');
  });

  $('btn-print').addEventListener('click', function () {
    window.print();
  });

  // --- TAB 2: Ad CSV Diagnostics ---
  function runCsvAnalysis() {
    var text = $('csv-input').value;
    var diag = E.analyzeAdCsv(text, {
      breakEvenRoasPct: $('csv-be-roas').value,
      targetRoasPct: $('csv-target-roas').value,
      minClicksForStop: $('csv-min-clicks').value
    });
    lastCsvDiag = diag;

    var kpiGrid = $('csv-kpi-grid');
    var tbody = $('csv-result-body');
    clearEl(kpiGrid);
    clearEl(tbody);

    if (!diag.ok) {
      $('csv-status').textContent = diag.error;
      return;
    }

    var s = diag.summary;
    $('csv-status').textContent = s.rowCount + '개 키워드 진단 완료';

    kpiGrid.appendChild(makeKpiCard('총 광고비 / 전환매출', fmtWon(s.totalSpend), '전환매출 ' + fmtWon(s.totalRev) + ' (' + s.totalConv + '건)', 'text-accent'));
    kpiGrid.appendChild(makeKpiCard('전체 평균 ROAS', fmtPct(s.totalRoasPct), '평균 CPC ' + fmtWon(s.avgCpc) + ' · CVR ' + fmtPct(s.avgCvrPct), s.totalRoasPct >= Number($('csv-be-roas').value) ? 'text-green' : 'text-red'));
    kpiGrid.appendChild(makeKpiCard('추정 광고후 총 순이익', fmtWon(s.totalEstNetProfit), '제외(OFF) 추천 ' + s.counts.STOP_LOSS + '건 · 증액 추천 ' + s.counts.SCALE_UP + '건', s.totalEstNetProfit >= 0 ? 'text-green' : 'text-red'));
    kpiGrid.appendChild(makeKpiCard('절감 가능 낭비 광고비', fmtWon(s.wastedSpend), '적자 키워드 정리 시 즉시 방어 가능 손실', s.wastedSpend > 0 ? 'text-red' : 'text-green'));

    var tagClassMap = {
      STOP_LOSS: 'stop',
      REDUCE_BID: 'reduce',
      SCALE_UP: 'scale',
      MAINTAIN: 'maintain',
      LOW_DATA: 'low'
    };

    diag.items.forEach(function (item) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', item.keyword));
      var tdTag = document.createElement('td');
      tdTag.appendChild(el('span', 'tag ' + (tagClassMap[item.action] || 'low'), item.actionLabel));
      tr.appendChild(tdTag);
      tr.appendChild(el('td', '', fmtNum(item.impr)));
      tr.appendChild(el('td', '', fmtNum(item.clicks)));
      tr.appendChild(el('td', '', fmtPct(item.ctrPct)));
      tr.appendChild(el('td', '', fmtWon(item.cpc)));
      tr.appendChild(el('td', '', fmtWon(item.spend)));
      tr.appendChild(el('td', '', fmtNum(item.conv)));
      tr.appendChild(el('td', '', fmtPct(item.cvrPct)));
      tr.appendChild(el('td', '', fmtWon(item.rev)));
      tr.appendChild(el('td', item.roasPct >= Number($('csv-be-roas').value) ? 'text-green' : 'text-red', fmtPct(item.roasPct)));
      tr.appendChild(el('td', item.estNetProfit >= 0 ? 'text-green' : 'text-red', fmtWon(item.estNetProfit)));
      tr.appendChild(el('td', '', item.reason));
      tbody.appendChild(tr);
    });
  }

  $('btn-csv-sample').addEventListener('click', function () {
    $('csv-input').value = E.SAMPLE_AD_CSV;
    runCsvAnalysis();
  });

  $('btn-csv-analyze').addEventListener('click', runCsvAnalysis);

  $('csv-file').addEventListener('change', function (evt) {
    var file = evt.target.files && evt.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      $('csv-input').value = String(e.target.result || '');
      runCsvAnalysis();
    };
    reader.readAsText(file, 'UTF-8');
  });

  $('btn-csv-copy-stop').addEventListener('click', function () {
    if (!lastCsvDiag || !lastCsvDiag.ok || lastCsvDiag.stopLossKeywords.length === 0) {
      $('csv-status').textContent = '제외 추천 키워드가 없습니다.';
      return;
    }
    copyText(lastCsvDiag.stopLossKeywords.join('\n'), $('csv-status'), '제외 키워드 ' + lastCsvDiag.stopLossKeywords.length + '개 복사 완료');
  });

  $('btn-csv-export').addEventListener('click', function () {
    if (!lastCsvDiag || !lastCsvDiag.ok) {
      $('csv-status').textContent = '먼저 진단을 실행해 주세요.';
      return;
    }
    var csvStr = E.exportDiagnosisCsv(lastCsvDiag.items);
    var blob = new Blob([csvStr], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'ad-roas-diagnosis.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    $('csv-status').textContent = 'UTF-8 BOM CSV 다운로드 완료';
  });

  // --- TAB 3: Product Title SEO Auditor ---
  var lastSeoAudit = null;

  function renderSeo() {
    var title = $('seo-title-input').value;
    var plat = $('seo-platform').value;
    var audit = E.auditProductTitle(title, plat);
    lastSeoAudit = audit;

    $('seo-mobile-visible').textContent = audit.mobilePreview;
    $('seo-mobile-cut').textContent = audit.mobileTruncated ? title.trim().slice(25) : '';
    $('seo-cleaned-output').textContent = audit.cleanedTitle || '(정제할 상품명을 입력해 주세요)';

    var kpiGrid = $('seo-kpi-grid');
    clearEl(kpiGrid);
    var scoreCls = audit.score >= 85 ? 'text-green' : (audit.score >= 60 ? 'text-amber' : 'text-red');
    kpiGrid.appendChild(makeKpiCard('SEO 종합 점수', audit.score + '점 (' + audit.grade + '등급)', '권장 85점 이상', scoreCls));
    kpiGrid.appendChild(makeKpiCard('글자수 / 단어수', audit.length + '자 / ' + (audit.tokenCount || 0) + '단어', '권장 25~' + (audit.idealMax || 50) + '자', audit.length >= 25 && audit.length <= (audit.idealMax || 50) ? 'text-green' : 'text-amber'));
    kpiGrid.appendChild(makeKpiCard('위험요소 탐지', (audit.duplicates.length + audit.prohibited.length) + '건', '중복 ' + audit.duplicates.length + ' · 금지어 ' + audit.prohibited.length, (audit.duplicates.length + audit.prohibited.length) === 0 ? 'text-green' : 'text-red'));

    var list = $('seo-issues-list');
    clearEl(list);
    if (audit.issues.length === 0) {
      list.appendChild(el('li', 'issue-item info', '완벽합니다! 중복 키워드, 정책 위반 금지어, 특수문자 남용이 전혀 감지되지 않았습니다.'));
    } else {
      audit.issues.forEach(function (iss) {
        list.appendChild(el('li', 'issue-item ' + iss.level, iss.msg));
      });
    }
  }

  $('seo-title-input').addEventListener('input', renderSeo);
  $('seo-platform').addEventListener('change', renderSeo);

  $('btn-seo-sample-bad').addEventListener('click', function () {
    $('seo-title-input').value = '★초특가★ 무선 청소기 강력흡입 무선 청소기 1위 무료배송 명품스타일!!!';
    renderSeo();
  });

  $('btn-seo-sample-good').addEventListener('click', function () {
    $('seo-title-input').value = '에어라이트 원룸 경량 무선 핸디 진공청소기 헤파필터 C타입충전';
    renderSeo();
  });

  $('btn-seo-apply-clean').addEventListener('click', function () {
    if (lastSeoAudit && lastSeoAudit.cleanedTitle) {
      $('seo-title-input').value = lastSeoAudit.cleanedTitle;
      renderSeo();
      $('seo-status').textContent = '정제 상품명이 적용되었습니다.';
    }
  });

  $('btn-seo-copy-clean').addEventListener('click', function () {
    if (lastSeoAudit && lastSeoAudit.cleanedTitle) {
      copyText(lastSeoAudit.cleanedTitle, $('seo-status'), '정제 상품명 복사 완료');
    }
  });

  function renderCombinator() {
    var cands = E.generateTitleCandidates(
      $('comb-brand').value,
      $('comb-main').value,
      $('comb-attrs').value,
      $('comb-targets').value
    );
    var box = $('comb-results');
    clearEl(box);
    cands.forEach(function (c) {
      var btn = el('button', 'btn', c);
      btn.type = 'button';
      btn.addEventListener('click', function () {
        $('seo-title-input').value = c;
        renderSeo();
      });
      box.appendChild(btn);
    });
  }

  $('btn-comb-gen').addEventListener('click', renderCombinator);

  // --- TAB 4: Promo & Bundle Margin Defense ---
  function renderPromo() {
    var sim = E.simulatePromoBundles({
      sellingPrice: $('promo-price').value,
      cogs: $('promo-cogs').value,
      feeRatePct: $('promo-fee').value,
      shippingCost: $('promo-ship').value,
      packagingCost: $('promo-pack').value,
      giftCost: $('promo-gift').value,
      taxType: $('promo-tax').value,
      simplifiedVaRatePct: $('promo-va').value
    });

    var tbody = $('promo-table-body');
    clearEl(tbody);
    sim.scenarios.forEach(function (sc) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', '', sc.label));
      tr.appendChild(el('td', '', fmtWon(sc.orderPrice)));
      tr.appendChild(el('td', '', sc.qtyDelivered + '개'));
      tr.appendChild(el('td', '', fmtWon(sc.totalCogs)));
      tr.appendChild(el('td', '', fmtWon(sc.fee)));
      tr.appendChild(el('td', '', fmtWon(sc.shipAndPack)));
      tr.appendChild(el('td', '', fmtWon(sc.vat)));
      tr.appendChild(el('td', sc.netProfit > 0 ? 'text-green' : 'text-red', fmtWon(sc.netProfit)));
      tr.appendChild(el('td', sc.marginPct >= 15 ? 'text-green' : (sc.marginPct > 0 ? 'text-amber' : 'text-red'), fmtPct(sc.marginPct)));
      tr.appendChild(el('td', '', sc.beRoas !== null ? fmtPct(sc.beRoas) : '적자'));
      var liftText = sc.requiredVolumeLiftPct === 0
        ? '기준 (0%)'
        : (sc.requiredVolumeLiftPct === null
          ? '회복 불가 (적자)'
          : (sc.requiredVolumeLiftPct < 0 ? sc.requiredVolumeLiftPct.toFixed(1) + '% (이익 증가)' : '+' + sc.requiredVolumeLiftPct.toFixed(1) + '% 필요'));
      var liftCls = sc.requiredVolumeLiftPct === null ? 'text-red' : (sc.requiredVolumeLiftPct < 0 ? 'text-green' : (sc.requiredVolumeLiftPct === 0 ? '' : 'text-amber'));
      tr.appendChild(el('td', liftCls, liftText));
      tbody.appendChild(tr);
    });
  }

  ['promo-price', 'promo-cogs', 'promo-fee', 'promo-ship', 'promo-pack', 'promo-gift', 'promo-tax', 'promo-va'].forEach(function (id) {
    $(id).addEventListener('input', renderPromo);
    $(id).addEventListener('change', renderPromo);
  });

  // Initial render
  renderRoas();
  $('csv-input').value = E.SAMPLE_AD_CSV;
  runCsvAnalysis();
  $('seo-title-input').value = '★초특가★ 무선 청소기 강력흡입 무선 청소기 1위 무료배송 명품스타일!!!';
  renderSeo();
  renderCombinator();
  renderPromo();
})();
