(function () {
  'use strict';

  const E = window.StoreBepEngine;
  if (!E) return;

  function $(id) { return document.getElementById(id); }
  function fmtW(n) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '-';
    return Math.round(Number(n)).toLocaleString('ko-KR') + '원';
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '-';
    return Number(n).toFixed(1) + '%';
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function statusBadge(st) {
    const map = {
      loss: '<span class="pill loss">적자</span>',
      danger: '<span class="pill danger">위험(≤10%)</span>',
      caution: '<span class="pill caution">주의(≤20%)</span>',
      healthy: '<span class="pill healthy">양호</span>'
    };
    return map[st] || esc(st);
  }

  // ---- Tab Navigation ----
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
      document.querySelectorAll('.tab-panel').forEach(function (p) { p.classList.remove('active'); });
      btn.classList.add('active');
      const target = $(btn.getAttribute('data-tab'));
      if (target) target.classList.add('active');
    });
  });

  // ==========================================================
  // TAB 1: Delivery App Real Margin & Reverse Price
  // ==========================================================
  function renderDelivery() {
    const baseInput = {
      menuPrice: Number($('d-price').value) || 0,
      foodCost: Number($('d-food').value) || 0,
      packagingCost: Number($('d-pack').value) || 0,
      storeCouponDiscount: Number($('d-coupon').value) || 0,
      includeSalesVat: $('d-include-vat').checked,
      taxableInputRatio: Number($('d-taxable-ratio').value) || 70
    };
    const targetMargin = Number($('d-target-margin').value) || 25;
    const rows = E.compareAllChannels(baseInput);
    const baeminTop = rows.find(function (r) { return r.channelId === 'baemin_top35'; }) || rows[0];
    const hall = rows.find(function (r) { return r.channelId === 'hall'; }) || rows[rows.length - 1];

    const baeminPreset = E.DELIVERY_PRESETS.baemin_top35;
    const recTop = E.recommendPriceForTargetMargin({
      channelType: 'delivery',
      foodCost: baseInput.foodCost,
      packagingCost: baseInput.packagingCost,
      storeCouponDiscount: baseInput.storeCouponDiscount,
      brokerageRatePct: baeminPreset.brokerageRatePct,
      paymentRatePct: baeminPreset.paymentRatePct,
      storeDeliveryFee: baeminPreset.storeDeliveryFee,
      vatOnFeePct: baeminPreset.vatOnFeePct,
      includeSalesVat: baseInput.includeSalesVat,
      taxableInputRatio: baseInput.taxableInputRatio
    }, targetMargin);

    const kpiCls = baeminTop.contributionMargin <= 0 ? 'danger' : (baeminTop.marginRatePct <= 10 ? 'warn' : 'ok');
    $('d-kpis').innerHTML = [
      '<div class="kpi"><div class="kpi-label">배민1플러스(상위35%) 건당 순수익</div><div class="kpi-val ' + kpiCls + '">' + fmtW(baeminTop.contributionMargin) + '</div><div class="kpi-sub">순마진율 ' + fmtPct(baeminTop.marginRatePct) + ' · 플랫폼 차감 ' + fmtPct(baeminTop.platformTakeRatePct) + '</div></div>',
      '<div class="kpi"><div class="kpi-label">홀 매장 식사 건당 순수익</div><div class="kpi-val ok">' + fmtW(hall.contributionMargin) + '</div><div class="kpi-sub">순마진율 ' + fmtPct(hall.marginRatePct) + ' (배달 대비 +' + fmtW(hall.contributionMargin - baeminTop.contributionMargin) + ')</div></div>',
      '<div class="kpi"><div class="kpi-label">목표 마진(' + targetMargin + '%) 배달 권장가</div><div class="kpi-val">' + (recTop.achievable ? fmtW(recTop.recommendedPrice) : '달성 불가') + '</div><div class="kpi-sub">' + (recTop.achievable ? '현재가 대비 ' + (recTop.recommendedPrice - baseInput.menuPrice >= 0 ? '+' : '') + fmtW(recTop.recommendedPrice - baseInput.menuPrice) : '원가/쿠폰 조정 필요') + '</div></div>',
      '<div class="kpi"><div class="kpi-label">식자재 원가율 (실결제 기준)</div><div class="kpi-val ' + (baeminTop.foodCostRatePct > 38 ? 'warn' : '') + '">' + fmtPct(baeminTop.foodCostRatePct) + '</div><div class="kpi-sub">식자재 ' + fmtW(baseInput.foodCost) + ' + 포장 ' + fmtW(baseInput.packagingCost) + '</div></div>'
    ].join('');

    $('d-table-body').innerHTML = rows.map(function (r) {
      const p = E.DELIVERY_PRESETS[r.channelId];
      const rec = E.recommendPriceForTargetMargin({
        channelType: p.channelType,
        foodCost: baseInput.foodCost,
        packagingCost: p.channelType === 'hall' ? 0 : baseInput.packagingCost,
        storeCouponDiscount: baseInput.storeCouponDiscount,
        brokerageRatePct: p.brokerageRatePct,
        paymentRatePct: p.paymentRatePct,
        storeDeliveryFee: p.storeDeliveryFee,
        vatOnFeePct: p.vatOnFeePct,
        includeSalesVat: baseInput.includeSalesVat,
        taxableInputRatio: baseInput.taxableInputRatio
      }, targetMargin);
      const profitColor = r.contributionMargin <= 0 ? 'color:#f87171;font-weight:700;' : 'color:#34d399;font-weight:700;';
      return '<tr>' +
        '<td><strong>' + esc(r.channelName) + '</strong></td>' +
        '<td>' + fmtW(r.effectiveSales) + '</td>' +
        '<td>' + fmtW(r.feeSubtotal) + '</td>' +
        '<td>' + fmtW(r.feeVat) + '</td>' +
        '<td>' + fmtPct(r.platformTakeRatePct) + '</td>' +
        '<td>' + fmtW(r.salesVatNet) + '</td>' +
        '<td style="' + profitColor + '">' + fmtW(r.contributionMargin) + '</td>' +
        '<td>' + fmtPct(r.marginRatePct) + '</td>' +
        '<td>' + (rec.achievable ? fmtW(rec.recommendedPrice) : '-') + '</td>' +
        '<td>' + statusBadge(r.status) + '</td>' +
        '</tr>';
    }).join('');
  }

  ['d-price', 'd-food', 'd-pack', 'd-coupon', 'd-target-margin', 'd-taxable-ratio', 'd-include-vat'].forEach(function (id) {
    $(id).addEventListener('input', renderDelivery);
    $(id).addEventListener('change', renderDelivery);
  });

  // ==========================================================
  // TAB 2: Recipe BOM & Food Cost %
  // ==========================================================
  let ingredients = E.SAMPLE_RECIPE_INGREDIENTS.map(function (x) { return Object.assign({}, x); });

  function renderRecipe() {
    const res = E.calculateRecipeCost({
      servings: Number($('r-servings').value) || 1,
      sellingPrice: Number($('r-selling').value) || 0,
      packagingCost: Number($('r-pack').value) || 0,
      targetFoodCostPct: Number($('r-target-fc').value) || 30,
      ingredients: ingredients
    });

    $('r-body').innerHTML = ingredients.map(function (item, idx) {
      const calc = res.items[idx] || { effectiveUsage: 0, cost: 0, sharePct: 0 };
      return '<tr>' +
        '<td><input class="inline-input wide" data-r-idx="' + idx + '" data-r-key="name" value="' + esc(item.name) + '" /></td>' +
        '<td><input class="inline-input" type="number" min="0" step="100" data-r-idx="' + idx + '" data-r-key="purchasePrice" value="' + item.purchasePrice + '" /></td>' +
        '<td><input class="inline-input" type="number" min="1" step="1" data-r-idx="' + idx + '" data-r-key="purchaseQty" value="' + item.purchaseQty + '" /></td>' +
        '<td><input class="inline-input" style="width:54px;text-align:center;" data-r-idx="' + idx + '" data-r-key="unit" value="' + esc(item.unit) + '" /></td>' +
        '<td><input class="inline-input" type="number" min="0" step="1" data-r-idx="' + idx + '" data-r-key="usageQty" value="' + item.usageQty + '" /></td>' +
        '<td><input class="inline-input" style="width:68px;" type="number" min="0" max="90" step="1" data-r-idx="' + idx + '" data-r-key="lossRatePct" value="' + item.lossRatePct + '" /></td>' +
        '<td>' + calc.effectiveUsage + ' ' + esc(item.unit) + '</td>' +
        '<td><strong>' + fmtW(calc.cost) + '</strong></td>' +
        '<td>' + fmtPct(calc.sharePct) + '</td>' +
        '<td><button class="btn sm danger" data-r-del="' + idx + '">삭제</button></td>' +
        '</tr>';
    }).join('');

    const fcCls = res.foodCostRatePct > 38 ? 'danger' : (res.foodCostRatePct > 32 ? 'warn' : 'ok');
    $('r-kpis').innerHTML = [
      '<div class="kpi"><div class="kpi-label">1인분 순수 식자재 원가</div><div class="kpi-val">' + fmtW(res.foodCostPerServing) + '</div><div class="kpi-sub">총 배치 원가 ' + fmtW(res.batchFoodCost) + ' ÷ ' + res.servings + '인분</div></div>',
      '<div class="kpi"><div class="kpi-label">식자재 원가율 (Food Cost %)</div><div class="kpi-val ' + fcCls + '">' + fmtPct(res.foodCostRatePct) + '</div><div class="kpi-sub">포장비 포함 원가율 ' + fmtPct(res.primeCostRatePct) + '</div></div>',
      '<div class="kpi"><div class="kpi-label">1인분 원가 + 포장재비</div><div class="kpi-val">' + fmtW(res.totalPrimeCost) + '</div><div class="kpi-sub">포장·부자재비 ' + fmtW(res.packagingCost) + '</div></div>',
      '<div class="kpi"><div class="kpi-label">목표 원가율 기준 권장 판매가</div><div class="kpi-val ok">' + fmtW(res.recommendedPriceByFoodCost) + '</div><div class="kpi-sub">목표 Food Cost ' + ($('r-target-fc').value || 30) + '% 기준</div></div>'
    ].join('');

    $('r-shock-box').innerHTML =
      '<strong>식자재 물가 상승 스트레스 테스트:</strong> 식자재 단가가 <strong>+10%</strong> 오르면 1인분 원가는 <strong>' +
      fmtW(res.inflationShock.plus10FoodCost) + '</strong>(원가율 ' + fmtPct(res.inflationShock.plus10FoodCostRatePct) +
      '), <strong>+20%</strong> 오르면 <strong>' + fmtW(res.inflationShock.plus20FoodCost) + '</strong>(원가율 ' +
      fmtPct(res.inflationShock.plus20FoodCostRatePct) + ')로 상승합니다.';
  }

  $('r-body').addEventListener('change', function (ev) {
    const el = ev.target;
    if (el.hasAttribute('data-r-idx')) {
      const idx = Number(el.getAttribute('data-r-idx'));
      const key = el.getAttribute('data-r-key');
      if (ingredients[idx]) {
        ingredients[idx][key] = (key === 'name' || key === 'unit') ? el.value : (Number(el.value) || 0);
        renderRecipe();
      }
    }
  });
  $('r-body').addEventListener('click', function (ev) {
    const del = ev.target.getAttribute('data-r-del');
    if (del !== null) {
      ingredients.splice(Number(del), 1);
      renderRecipe();
    }
  });
  $('r-add-row').addEventListener('click', function () {
    ingredients.push({ name: '신규 재료', purchasePrice: 10000, purchaseQty: 1000, unit: 'g', usageQty: 100, lossRatePct: 5 });
    renderRecipe();
  });
  $('r-load-sample').addEventListener('click', function () {
    ingredients = E.SAMPLE_RECIPE_INGREDIENTS.map(function (x) { return Object.assign({}, x); });
    renderRecipe();
  });
  $('r-send-delivery').addEventListener('click', function () {
    const res = E.calculateRecipeCost({
      servings: Number($('r-servings').value) || 1,
      sellingPrice: Number($('r-selling').value) || 0,
      packagingCost: Number($('r-pack').value) || 0,
      targetFoodCostPct: Number($('r-target-fc').value) || 30,
      ingredients: ingredients
    });
    $('d-price').value = res.sellingPrice;
    $('d-food').value = res.foodCostPerServing;
    $('d-pack').value = res.packagingCost;
    renderDelivery();
    document.querySelector('[data-tab="tab-delivery"]').click();
  });
  ['r-servings', 'r-selling', 'r-pack', 'r-target-fc'].forEach(function (id) {
    $(id).addEventListener('input', renderRecipe);
  });

  // ==========================================================
  // TAB 3: Store Fixed Cost, Labor (2026 Min Wage) & BEP
  // ==========================================================
  let workers = [
    { role: '주방 정직원 (주40h)', hourlyWage: 12000, hoursPerWeek: 40, count: 1, includeInsurance: true },
    { role: '평일 피크 알바 (주20h)', hourlyWage: E.MIN_WAGE_2026, hoursPerWeek: 20, count: 1, includeInsurance: true },
    { role: '주말 단시간 알바 (주12h)', hourlyWage: E.MIN_WAGE_2026, hoursPerWeek: 12, count: 1, includeInsurance: false }
  ];

  function renderBEP() {
    const labor = E.calculateLaborCost(workers);

    $('w-body').innerHTML = workers.map(function (w, idx) {
      const d = labor.details[idx];
      const wageWarn = d.belowMinWage ? ' style="border-color:#ef4444;color:#fca5a5;" title="2026 최저시급(10,320원) 미만!"' : '';
      return '<tr>' +
        '<td><input class="inline-input wide" data-w-idx="' + idx + '" data-w-key="role" value="' + esc(w.role) + '" /></td>' +
        '<td><input class="inline-input" type="number" min="0" step="100" data-w-idx="' + idx + '" data-w-key="hourlyWage" value="' + w.hourlyWage + '"' + wageWarn + ' /></td>' +
        '<td><input class="inline-input" style="width:70px;" type="number" min="0" max="52" step="1" data-w-idx="' + idx + '" data-w-key="hoursPerWeek" value="' + w.hoursPerWeek + '" /></td>' +
        '<td><input class="inline-input" style="width:56px;" type="number" min="0" max="50" step="1" data-w-idx="' + idx + '" data-w-key="count" value="' + w.count + '" /></td>' +
        '<td style="text-align:center;"><input type="checkbox" data-w-idx="' + idx + '" data-w-key="includeInsurance"' + (w.includeInsurance ? ' checked' : '') + ' /></td>' +
        '<td>' + d.weeklyHolidayHours + 'h</td>' +
        '<td>' + fmtW(d.monthlyBasePay) + '</td>' +
        '<td>' + fmtW(d.monthlyHolidayPay) + '</td>' +
        '<td><strong>' + fmtW(d.totalCost) + '</strong></td>' +
        '<td><button class="btn sm danger" data-w-del="' + idx + '">삭제</button></td>' +
        '</tr>';
    }).join('');

    const bep = E.calculateStoreBEP({
      fixedCosts: {
        rent: Number($('b-rent').value) || 0,
        maintenance: Number($('b-maint').value) || 0,
        utilities: Number($('b-util').value) || 0,
        loanInterest: Number($('b-loan').value) || 0,
        marketing: Number($('b-mkt').value) || 0,
        otherFixed: Number($('b-other').value) || 0,
        laborCost: labor.totalMonthlyLabor
      },
      operatingDays: Number($('b-days').value) || 26,
      avgOrderValue: Number($('b-aov').value) || 22000,
      expectedDailyOrders: Number($('b-exp-orders').value) || 40,
      targetMonthlyProfit: Number($('b-target-profit').value) || 5000000,
      deliverySharePct: Number($('b-share-del').value) || 0,
      pickupSharePct: Number($('b-share-pick').value) || 0,
      hallSharePct: Number($('b-share-hall').value) || 0,
      deliveryCmrPct: Number($('b-cmr-del').value) || 0,
      pickupCmrPct: Number($('b-cmr-pick').value) || 0,
      hallCmrPct: Number($('b-cmr-hall').value) || 0
    });

    const pCls = bep.projection.projectedNetProfit >= 0 ? 'ok' : 'danger';
    $('b-kpis').innerHTML = [
      '<div class="kpi"><div class="kpi-label">월 총 고정비 (인건비 포함)</div><div class="kpi-val">' + fmtW(bep.totalFixedCost) + '</div><div class="kpi-sub">인건비 ' + fmtW(labor.totalMonthlyLabor) + ' (주휴 ' + fmtW(labor.totalHolidayPayMonthly) + ')</div></div>',
      '<div class="kpi"><div class="kpi-label">월 손익분기점(BEP) 매출</div><div class="kpi-val warn">' + (bep.bepPossible ? fmtW(bep.bepMonthlySales) : '계산 불가') + '</div><div class="kpi-sub">일 ' + (bep.bepPossible ? fmtW(bep.bepDailySales) + ' / ' + bep.bepDailyOrders + '건' : '-') + '</div></div>',
      '<div class="kpi"><div class="kpi-label">목표 순수익 달성 필요 매출</div><div class="kpi-val">' + (bep.bepPossible ? fmtW(bep.targetMonthlySales) : '계산 불가') + '</div><div class="kpi-sub">일 ' + (bep.bepPossible ? fmtW(bep.targetDailySales) + ' / ' + bep.targetDailyOrders + '건' : '-') + '</div></div>',
      '<div class="kpi"><div class="kpi-label">예상 월 순수익 (일 ' + bep.projection.expectedDailyOrders + '건)</div><div class="kpi-val ' + pCls + '">' + fmtW(bep.projection.projectedNetProfit) + '</div><div class="kpi-sub">예상 매출 ' + fmtW(bep.projection.projectedMonthlySales) + ' (순이익률 ' + fmtPct(bep.projection.projectedNetMarginPct) + ')</div></div>'
    ].join('');

    $('b-pnl-box').innerHTML =
      '<h2>월간 예상 손익계산서(P&amp;L) 요약</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>항목</th><th>금액 / 수치</th><th>비고</th></tr></thead><tbody>' +
      '<tr><td>채널 가중 공헌이익률 (CMR)</td><td><strong>' + fmtPct(bep.weightedCmrPct) + '</strong></td><td>배달 ' + bep.channelMix.deliverySharePct + '% · 포장 ' + bep.channelMix.pickupSharePct + '% · 홀 ' + bep.channelMix.hallSharePct + '%</td></tr>' +
      '<tr><td>월 예상 총매출</td><td>' + fmtW(bep.projection.projectedMonthlySales) + '</td><td>월 ' + bep.projection.projectedMonthlyOrders.toLocaleString('ko-KR') + '건 × 객단가 ' + fmtW(bep.avgOrderValue) + '</td></tr>' +
      '<tr><td>월 공헌이익 (변동비·수수료 차감 후)</td><td>' + fmtW(bep.projection.projectedContribution) + '</td><td>고정비 회수 재원</td></tr>' +
      '<tr><td>월 총 고정비 (임대료·인건비·광고 등)</td><td>-' + fmtW(bep.totalFixedCost) + '</td><td>매출 대비 임대료 ' + fmtPct(bep.projection.rentToSalesPct) + ' · 인건비 ' + fmtPct(bep.projection.laborToSalesPct) + '</td></tr>' +
      '<tr><td><strong>예상 월 영업순수익 (세전)</strong></td><td><strong style="color:' + (bep.projection.projectedNetProfit >= 0 ? '#34d399' : '#f87171') + ';">' + fmtW(bep.projection.projectedNetProfit) + '</strong></td><td>순이익률 ' + fmtPct(bep.projection.projectedNetMarginPct) + '</td></tr>' +
      '</tbody></table></div>';
  }

  $('w-body').addEventListener('change', function (ev) {
    const el = ev.target;
    if (el.hasAttribute('data-w-idx')) {
      const idx = Number(el.getAttribute('data-w-idx'));
      const key = el.getAttribute('data-w-key');
      if (workers[idx]) {
        if (key === 'includeInsurance') workers[idx][key] = el.checked;
        else if (key === 'role') workers[idx][key] = el.value;
        else workers[idx][key] = Number(el.value) || 0;
        renderBEP();
      }
    }
  });
  $('w-body').addEventListener('click', function (ev) {
    const del = ev.target.getAttribute('data-w-del');
    if (del !== null) {
      workers.splice(Number(del), 1);
      renderBEP();
    }
  });
  $('w-add-row').addEventListener('click', function () {
    workers.push({ role: '추가 알바', hourlyWage: E.MIN_WAGE_2026, hoursPerWeek: 15, count: 1, includeInsurance: true });
    renderBEP();
  });
  [
    'b-rent', 'b-maint', 'b-util', 'b-loan', 'b-mkt', 'b-other',
    'b-days', 'b-aov', 'b-exp-orders', 'b-target-profit',
    'b-share-del', 'b-share-pick', 'b-share-hall',
    'b-cmr-del', 'b-cmr-pick', 'b-cmr-hall'
  ].forEach(function (id) {
    $(id).addEventListener('input', renderBEP);
  });

  // ==========================================================
  // TAB 4: Menu CSV Batch Audit & Price Hike Simulator
  // ==========================================================
  let menuRows = E.SAMPLE_MENUS.map(function (m) { return Object.assign({}, m); });
  let lastAudit = null;

  function renderCsvAudit() {
    const audit = E.auditMenuBatch(menuRows, {
      presetId: $('c-preset').value,
      includeSalesVat: $('c-include-vat').checked,
      priceDeltaW: Number($('c-price-delta-w').value) || 0,
      priceDeltaPct: Number($('c-price-delta-pct').value) || 0,
      costCutPct: Number($('c-cost-cut-pct').value) || 0
    });
    lastAudit = audit;
    const s = audit.summary;

    $('c-kpis').innerHTML = [
      '<div class="kpi"><div class="kpi-label">현재 월 배달 순수익 (' + audit.menuCount + '개 메뉴)</div><div class="kpi-val ' + (s.totalMonthlyProfit <= 0 ? 'danger' : 'ok') + '">' + fmtW(s.totalMonthlyProfit) + '</div><div class="kpi-sub">월 매출 ' + fmtW(s.totalMonthlySales) + ' · 평균 마진 ' + fmtPct(s.avgMarginRatePct) + '</div></div>',
      '<div class="kpi"><div class="kpi-label">적자 / 위험 메뉴 경고</div><div class="kpi-val ' + (s.lossCount + s.dangerCount > 0 ? 'danger' : 'ok') + '">' + s.lossCount + '개 적자 · ' + s.dangerCount + '개 위험</div><div class="kpi-sub">주의 ' + s.cautionCount + '개 · 양호 ' + s.healthyCount + '개</div></div>',
      '<div class="kpi"><div class="kpi-label">시뮬레이션 후 월 순수익</div><div class="kpi-val ok">' + fmtW(s.simulatedMonthlyProfit) + '</div><div class="kpi-sub">월 순익 개선 ' + (s.monthlyUplift >= 0 ? '+' : '') + fmtW(s.monthlyUplift) + '</div></div>',
      '<div class="kpi"><div class="kpi-label">연간 순수익 개선 효과</div><div class="kpi-val ' + (s.annualUplift >= 0 ? 'ok' : 'danger') + '">' + (s.annualUplift >= 0 ? '+' : '') + fmtW(s.annualUplift) + '</div><div class="kpi-sub">가격/원가 시뮬레이션 12개월 환산</div></div>'
    ].join('');

    $('c-body').innerHTML = audit.rows.map(function (r) {
      const dColor = r.deliveryMargin <= 0 ? 'color:#f87171;font-weight:700;' : '';
      const uColor = r.monthlyProfitDelta >= 0 ? 'color:#34d399;font-weight:700;' : 'color:#f87171;font-weight:700;';
      return '<tr>' +
        '<td><strong>' + esc(r.name) + '</strong></td>' +
        '<td>' + r.monthlyQty.toLocaleString('ko-KR') + '</td>' +
        '<td>' + fmtW(r.menuPrice) + '</td>' +
        '<td>' + fmtW(r.foodCost) + '</td>' +
        '<td style="' + dColor + '">' + fmtW(r.deliveryMargin) + '</td>' +
        '<td>' + fmtPct(r.deliveryMarginRatePct) + '</td>' +
        '<td>' + fmtPct(r.hallMarginRatePct) + '</td>' +
        '<td>' + statusBadge(r.status) + '</td>' +
        '<td>' + fmtW(r.simPrice) + '</td>' +
        '<td>' + fmtPct(r.simMarginRatePct) + '</td>' +
        '<td style="' + uColor + '">' + (r.monthlyProfitDelta >= 0 ? '+' : '') + fmtW(r.monthlyProfitDelta) + '</td>' +
        '</tr>';
    }).join('');
  }

  $('c-file').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const buf = reader.result;
      let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
      if (text.indexOf('\uFFFD') !== -1) {
        try {
          text = new TextDecoder('euc-kr', { fatal: false }).decode(buf);
        } catch (_) {}
      }
      const parsed = E.parseCsvText(text);
      if (parsed.length > 0) {
        menuRows = parsed;
        renderCsvAudit();
      } else {
        alert('CSV에서 유효한 메뉴 행을 찾지 못했습니다. 헤더(메뉴명,판매가,식자재원가,포장비,월판매수량)를 확인해주세요.');
      }
    };
    reader.readAsArrayBuffer(file);
  });

  $('c-load-sample').addEventListener('click', function () {
    menuRows = E.SAMPLE_MENUS.map(function (m) { return Object.assign({}, m); });
    renderCsvAudit();
  });

  $('c-export-csv').addEventListener('click', function () {
    if (!lastAudit) return;
    const csv = E.exportAuditCsv(lastAudit);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'k-store-menu-margin-audit.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  ['c-preset', 'c-price-delta-w', 'c-price-delta-pct', 'c-cost-cut-pct', 'c-include-vat'].forEach(function (id) {
    $(id).addEventListener('input', renderCsvAudit);
    $(id).addEventListener('change', renderCsvAudit);
  });

  // Initial render
  renderDelivery();
  renderRecipe();
  renderBEP();
  renderCsvAudit();
})();
