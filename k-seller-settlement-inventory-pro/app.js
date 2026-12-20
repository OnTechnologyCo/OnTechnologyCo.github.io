(function () {
  'use strict';

  const E = window.KSellerSettlementEngine;
  let lastSettleResult = null;
  let lastInvResult = null;

  const fmtKRW = (n) => {
    const v = Math.round(Number(n) || 0);
    return v.toLocaleString('ko-KR') + '원';
  };

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2600);
  }

  function downloadCsv(filename, content) {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function escapeHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      const target = document.getElementById(btn.dataset.tab);
      if (target) target.classList.add('active');
    });
  });

  // -----------------------------
  // Sample Data
  // -----------------------------
  const SAMPLE_SETTLE_CSV = [
    '주문번호,마켓,상품명,결제금액,수수료,배송비,할인,정산금액,매입원가',
    'NS-20261220-01,스마트스토어,맥세이프 고속 무선충전기,"34,900","1,980","3,000","0","35,920","12,500"',
    'NS-20261220-02,스마트스토어,스테인리스 진공 텀블러 600ml,"24,500","1,390","0","2,000","21,110","8,900"',
    'CP-20261220-03,쿠팡 로켓그로스,실리콘 주방 매트 대형,"21,900","4,850","-2,650","1,500","12,900","6,800"',
    'CP-20261220-04,쿠팡 윙,알루미늄 노트북 거치대(반품차감),"29,800","3,200","-6,000","25,000","-4,400","9,500"',
    'NS-20261220-05,스마트스토어,차량용 공기청정기 HEPA,"48,000","2,750","0","0","0","19,000"',
    '11ST-20261220-06,11번가,접이식 캠핑 테이블 경량,"52,000","6,760","0","3,000","42,240","22,000"',
    'NS-20261220-01,스마트스토어,맥세이프 고속 무선충전기(중복의심),"34,900","1,980","0","0","32,920","12,500"',
  ].join('\n');

  const SAMPLE_ORDER_CSV = [
    '주문번호,마켓,상품명,결제금액',
    'NS-20261220-01,스마트스토어,맥세이프 고속 무선충전기,34900',
    'NS-20261220-02,스마트스토어,스테인리스 진공 텀블러 600ml,24500',
    'CP-20261220-03,쿠팡 로켓그로스,실리콘 주방 매트 대형,21900',
    'CP-20261220-07,쿠팡 윙,프리미엄 캠핑 랜턴(미정산누락),39800',
  ].join('\n');

  const SAMPLE_INV_CSV = [
    'SKU,상품명,거래처,현재재고,입고예정,일평균판매,리드타임,MOQ,매입단가,판매가',
    'SKU-CHG01,맥세이프 고속 무선충전기,선전테크A,42,0,12,10,50,12500,34900',
    'SKU-TMB02,진공 텀블러 600ml 블랙,국내도매B,145,50,8,14,100,8900,24500',
    'SKU-MAT03,실리콘 주방매트 대형,이우사입C,260,0,7,18,100,6800,21900',
    'SKU-STD04,알루미늄 노트북 거치대,선전테크A,320,0,4,10,50,9500,29800',
    'SKU-CAS05,구형 스마트폰 투명케이스,국내도매B,740,0,3,5,100,1500,8900',
    'SKU-OLD06,시즌오프 휴대용 미니선풍기,이우사입C,190,0,0,15,50,4200,15900',
  ].join('\n');

  // -----------------------------
  // Tab 1: Settlement Reconciliation
  // -----------------------------
  const FLAG_LABELS = {
    NEGATIVE_PAYOUT: ['마이너스정산', 'pill-danger'],
    MISSING_PAYOUT: ['정산0원(보류)', 'pill-danger'],
    HIGH_FEE_RATE: ['고수수료주의', 'pill-warn'],
    CALC_MISMATCH: ['계산불일치', 'pill-warn'],
    DUPLICATE_ORDER_NO: ['중복주문번호', 'pill-danger'],
  };

  function renderSettlement() {
    const csv = document.getElementById('input-settle-csv').value;
    const orderCsv = document.getElementById('input-order-csv').value;
    const feeThreshold = Number(document.getElementById('opt-fee-threshold').value) || 18;
    const mismatchTol = Number(document.getElementById('opt-mismatch-tol').value) || 100;
    const filter = document.getElementById('opt-settle-filter').value;

    const res = E.reconcileSettlements(csv, {
      highFeeRateThresholdPct: feeThreshold,
      mismatchToleranceKRW: mismatchTol,
      orderListCsv: orderCsv,
    });
    lastSettleResult = res;
    const s = res.summary;

    document.getElementById('settle-kpi').innerHTML = `
      <div class="kpi"><div class="label">총 결제매출 (${s.totalRows}건)</div><div class="val">${fmtKRW(s.totalGross)}</div><div class="sub">실정산액 ${fmtKRW(s.totalNetPayout)}</div></div>
      <div class="kpi ${s.overallEffectiveFeeRatePct > feeThreshold ? 'warn' : ''}"><div class="label">실효 차감율 (수수료+배송+할인)</div><div class="val">${s.overallEffectiveFeeRatePct}%</div><div class="sub">플랫폼수수료 ${fmtKRW(s.totalPlatformFee)}</div></div>
      <div class="kpi ${s.totalNetProfit >= 0 ? 'safe' : 'danger'}"><div class="label">원가 차감 추정 순이익</div><div class="val">${fmtKRW(s.totalNetProfit)}</div><div class="sub">순마진율 ${s.overallNetMarginPct}%</div></div>
      <div class="kpi ${s.anomalyCount > 0 ? 'danger' : 'safe'}"><div class="label">이상 정산 감지</div><div class="val">${s.anomalyCount}건</div><div class="sub">마이너스·중복·고수수료·불일치</div></div>
      <div class="kpi ${s.unsettledCount > 0 ? 'danger' : 'safe'}"><div class="label">미정산 누락 주문</div><div class="val">${s.unsettledCount}건</div><div class="sub">누락매출 ${fmtKRW(s.unsettledGross)}</div></div>
    `;

    document.querySelector('#tbl-market-summary tbody').innerHTML = res.marketSummary
      .map(
        (m) => `
      <tr>
        <td><strong>${escapeHtml(m.market)}</strong></td>
        <td class="num">${m.orders}</td>
        <td class="num">${fmtKRW(m.grossSales)}</td>
        <td class="num">${fmtKRW(m.platformFee)}</td>
        <td class="num">${fmtKRW(m.netPayout)}</td>
        <td class="num">${m.effectiveFeeRatePct}%</td>
        <td class="num">${fmtKRW(m.netProfit)}</td>
        <td class="num">${m.anomalies > 0 ? `<span class="pill pill-danger">${m.anomalies}건</span>` : '<span class="pill pill-safe">정상</span>'}</td>
      </tr>`
      )
      .join('');

    const unsettledCard = document.getElementById('unsettled-card');
    if (res.unsettledOrders.length > 0) {
      unsettledCard.style.display = 'block';
      document.querySelector('#tbl-unsettled tbody').innerHTML = res.unsettledOrders
        .map(
          (u) => `
        <tr class="row-danger">
          <td><strong>${escapeHtml(u.orderId)}</strong></td>
          <td>${escapeHtml(u.market)}</td>
          <td>${escapeHtml(u.productName)}</td>
          <td class="num">${fmtKRW(u.grossSales)}</td>
        </tr>`
        )
        .join('');
    } else {
      unsettledCard.style.display = 'none';
    }

    const visibleItems = filter === 'anomaly' ? res.items.filter((x) => x.flags.length > 0) : res.items;
    document.querySelector('#tbl-settle-items tbody').innerHTML = visibleItems
      .map((it) => {
        const hasDanger = it.flags.some((f) => ['NEGATIVE_PAYOUT', 'MISSING_PAYOUT', 'DUPLICATE_ORDER_NO'].includes(f));
        const rowCls = hasDanger ? 'row-danger' : it.flags.length > 0 ? 'row-warn' : '';
        const badges =
          it.flags.length === 0
            ? '<span class="pill pill-safe">정상</span>'
            : it.flags
                .map((f) => {
                  const [lbl, cls] = FLAG_LABELS[f] || [f, 'pill-muted'];
                  return `<span class="pill ${cls}">${lbl}</span>`;
                })
                .join(' ');
        return `
        <tr class="${rowCls}">
          <td>${escapeHtml(it.orderId)}</td>
          <td>${escapeHtml(it.market)}</td>
          <td>${escapeHtml(it.productName)}</td>
          <td class="num">${fmtKRW(it.grossSales)}</td>
          <td class="num">${fmtKRW(it.platformFee)}</td>
          <td class="num">${fmtKRW(it.shippingFee)}</td>
          <td class="num"><strong>${fmtKRW(it.netPayout)}</strong></td>
          <td class="num">${it.effectiveFeeRatePct}%</td>
          <td class="num">${fmtKRW(it.netProfit)}</td>
          <td>${badges}</td>
        </tr>`;
      })
      .join('');
  }

  document.getElementById('btn-settle-sample').addEventListener('click', () => {
    document.getElementById('input-settle-csv').value = SAMPLE_SETTLE_CSV;
    document.getElementById('input-order-csv').value = SAMPLE_ORDER_CSV;
    renderSettlement();
    showToast('스마트스토어·쿠팡·11번가 샘플 정산서를 불러왔습니다.');
  });

  document.getElementById('btn-settle-run').addEventListener('click', () => {
    renderSettlement();
    showToast('정산 대사가 완료되었습니다.');
  });

  document.getElementById('opt-settle-filter').addEventListener('change', renderSettlement);

  document.getElementById('btn-settle-export').addEventListener('click', () => {
    if (!lastSettleResult) renderSettlement();
    const csv = E.exportAnomaliesCsv(lastSettleResult);
    downloadCsv('k-seller-settlement-anomalies.csv', csv);
    showToast('이상·미정산 리포트 CSV(UTF-8 BOM)를 다운로드했습니다.');
  });

  document.getElementById('file-settle').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('input-settle-csv').value = reader.result;
      renderSettlement();
      showToast(`파일(${file.name})을 로컬에서 불러와 대사했습니다.`);
    };
    reader.readAsText(file, 'utf-8');
  });

  // -----------------------------
  // Tab 2: Inventory ROP & Purchase Order
  // -----------------------------
  const INV_STATUS_UI = {
    CRITICAL: ['긴급발주', 'pill-danger', 'row-danger'],
    REORDER: ['발주권장', 'pill-warn', 'row-warn'],
    HEALTHY: ['정상', 'pill-safe', ''],
    OVERSTOCK: ['과잉재고', 'pill-info', ''],
    DEAD_STOCK: ['악성(무판매)', 'pill-muted', 'row-warn'],
  };

  function renderInventory() {
    const csv = document.getElementById('input-inv-csv').value;
    const res = E.analyzeInventoryReorder(csv, {
      serviceLevel: document.getElementById('opt-service-level').value,
      targetCoverDays: Number(document.getElementById('opt-cover-days').value) || 30,
      demandCv: Number(document.getElementById('opt-demand-cv').value) || 0.35,
      overstockDays: Number(document.getElementById('opt-overstock-days').value) || 90,
    });
    lastInvResult = res;
    const s = res.summary;

    document.getElementById('inv-kpi').innerHTML = `
      <div class="kpi"><div class="label">분석 SKU 수</div><div class="val">${s.totalSkus}종</div><div class="sub">현재 재고자산 ${fmtKRW(s.totalStockAssetValue)}</div></div>
      <div class="kpi ${s.criticalCount > 0 ? 'danger' : 'safe'}"><div class="label">긴급발주 (품절임박)</div><div class="val">${s.criticalCount}종</div><div class="sub">리드타임 내 품절 예상</div></div>
      <div class="kpi ${s.reorderCount > 0 ? 'warn' : 'safe'}"><div class="label">발주권장 (ROP 도달)</div><div class="val">${s.reorderCount}종</div><div class="sub">안전재고 포함 발주점 이하</div></div>
      <div class="kpi"><div class="label">과잉 · 악성재고</div><div class="val">${s.overstockCount}종</div><div class="sub">할인·번들 소진 검토</div></div>
      <div class="kpi safe"><div class="label">총 권장 발주예산</div><div class="val">${fmtKRW(s.totalOrderBudget)}</div><div class="sub">총 발주수량 ${s.totalOrderQty.toLocaleString('ko-KR')}개</div></div>
    `;

    document.querySelector('#tbl-inv-items tbody').innerHTML = res.items
      .map((it) => {
        const [lbl, pillCls, rowCls] = INV_STATUS_UI[it.status] || [it.status, 'pill-muted', ''];
        const dday = it.daysOfSupply >= 999 ? '∞ (무판매)' : `${it.daysOfSupply}일`;
        return `
        <tr class="${rowCls}">
          <td><span class="pill ${pillCls}">${lbl}</span></td>
          <td><strong>${it.abcGrade}</strong></td>
          <td>${escapeHtml(it.supplier)}</td>
          <td><strong>${escapeHtml(it.sku)}</strong><br /><span style="color:#64748b;font-size:12px;">${escapeHtml(it.name)}</span></td>
          <td class="num">${it.currentStock.toLocaleString('ko-KR')}${it.incomingStock > 0 ? ` (+${it.incomingStock})` : ''}</td>
          <td class="num">${it.dailySales}개</td>
          <td class="num"><strong>${dday}</strong></td>
          <td class="num">${it.safetyStock}개</td>
          <td class="num">${it.reorderPoint}개</td>
          <td class="num"><strong>${it.recommendedOrderQty > 0 ? it.recommendedOrderQty.toLocaleString('ko-KR') + '개' : '-'}</strong></td>
          <td class="num">${it.orderAmount > 0 ? fmtKRW(it.orderAmount) : '-'}</td>
        </tr>`;
      })
      .join('');
  }

  document.getElementById('btn-inv-sample').addEventListener('click', () => {
    document.getElementById('input-inv-csv').value = SAMPLE_INV_CSV;
    renderInventory();
    showToast('6종 SKU 샘플 재고 데이터를 불러왔습니다.');
  });

  document.getElementById('btn-inv-run').addEventListener('click', () => {
    renderInventory();
    showToast('안전재고·발주점(ROP) 계산이 완료되었습니다.');
  });

  document.getElementById('btn-inv-export').addEventListener('click', () => {
    if (!lastInvResult) renderInventory();
    const csv = E.exportPurchaseOrderCsv(lastInvResult);
    downloadCsv('k-seller-purchase-order.csv', csv);
    showToast('거래처별 발주서 CSV(UTF-8 BOM)를 다운로드했습니다.');
  });

  document.getElementById('file-inv').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      document.getElementById('input-inv-csv').value = reader.result;
      renderInventory();
      showToast(`재고 파일(${file.name})을 로컬에서 불러왔습니다.`);
    };
    reader.readAsText(file, 'utf-8');
  });

  // -----------------------------
  // Tab 3: Coupang Rocket Growth Simulator
  // -----------------------------
  function renderRocket() {
    const res = E.simulateRocketGrowthFees({
      lengthCm: document.getElementById('rk-len').value,
      widthCm: document.getElementById('rk-wid').value,
      heightCm: document.getElementById('rk-hei').value,
      weightKg: document.getElementById('rk-kg').value,
      salePrice: document.getElementById('rk-price').value,
      unitCost: document.getElementById('rk-cost').value,
      categoryFeePct: document.getElementById('rk-fee').value,
      adCostPerUnit: document.getElementById('rk-ad').value,
      stockUnits: document.getElementById('rk-stock').value,
      holdingDays: document.getElementById('rk-days').value,
    });

    const profitCls = res.unitNetProfit <= 0 ? 'danger' : res.marginPct < 10 ? 'warn' : 'safe';
    document.getElementById('rocket-kpi').innerHTML = `
      <div class="kpi"><div class="label">크기 구간 (삼변 합 ${res.tier.sumCm}cm)</div><div class="val">${res.tier.label} (${res.tier.id})</div><div class="sub">부피 ${res.volumeCbm} CBM</div></div>
      <div class="kpi"><div class="label">입출고·배송비 (VAT포함)</div><div class="val">${fmtKRW(res.fulfillmentFeeWithVat)}</div><div class="sub">카테고리수수료 ${fmtKRW(res.categoryFeeWithVat)}</div></div>
      <div class="kpi ${res.longTermSurcharge > 0 ? 'warn' : ''}"><div class="label">개당 누적 보관료</div><div class="val">${fmtKRW(res.unitStorageTotal)}</div><div class="sub">장기보관 할증 ${fmtKRW(res.longTermSurcharge)}</div></div>
      <div class="kpi"><div class="label">입고 재고 총 보관료</div><div class="val">${fmtKRW(res.totalStockStorageCost)}</div><div class="sub">적자전환 한계보관 ${res.breakEvenHoldingDays}일</div></div>
      <div class="kpi ${profitCls}"><div class="label">개당 최종 순이익</div><div class="val">${fmtKRW(res.unitNetProfit)}</div><div class="sub">순마진율 ${res.marginPct}%</div></div>
    `;

    const alertEl = document.getElementById('rocket-alert');
    if (res.riskLevel === 'LOSS') {
      alertEl.innerHTML = `<div class="alert-box alert-danger"><strong>🚨 적자 경고:</strong> 현재 판매가·보관일수 기준 개당 ${fmtKRW(Math.abs(res.unitNetProfit))} 손실이 발생합니다. 판매가 인상, 포장 크기 축소(하위 구간 이동), 또는 재고 반출/소진 할인을 검토하세요.</div>`;
    } else if (res.riskLevel === 'LONG_TERM_BOMB') {
      alertEl.innerHTML = `<div class="alert-box alert-danger"><strong>🔥 90일 초과 장기보관료 폭탄 구간:</strong> 개당 장기보관 할증만 ${fmtKRW(res.longTermSurcharge)} 발생 중입니다. 입고 수량을 30~45일 회전분으로 분할 입고하세요.</div>`;
    } else if (res.riskLevel === 'WARNING') {
      alertEl.innerHTML = `<div class="alert-box alert-warn"><strong>⚠️ 60일 초과 보관 주의:</strong> 장기보관료 할증이 시작되었습니다. 최대 ${res.breakEvenHoldingDays}일 보관 시 마진이 전액 소진됩니다.</div>`;
    } else {
      alertEl.innerHTML = `<div class="alert-box alert-safe"><strong>✅ 정상 회전 구간:</strong> 현재 조건에서 개당 ${fmtKRW(res.unitNetProfit)} (${res.marginPct}%) 순이익을 확보하고 있습니다.</div>`;
    }
  }

  document.getElementById('btn-rocket-run').addEventListener('click', renderRocket);
  ['rk-len', 'rk-wid', 'rk-hei', 'rk-kg', 'rk-price', 'rk-cost', 'rk-fee', 'rk-ad', 'rk-stock', 'rk-days'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderRocket);
  });

  // -----------------------------
  // Tab 4: Monthly P&L & Cashflow
  // -----------------------------
  function renderPnl() {
    const res = E.simulateMonthlyPnlCashflow({
      monthlyRevenue: document.getElementById('pnl-rev').value,
      cogsPct: document.getElementById('pnl-cogs').value,
      marketFeePct: document.getElementById('pnl-fee').value,
      adSpend: document.getElementById('pnl-ad').value,
      shippingPackCost: document.getElementById('pnl-ship').value,
      returnLossPct: document.getElementById('pnl-ret').value,
      fixedOverhead: document.getElementById('pnl-fix').value,
      isSimplifiedTax: document.getElementById('pnl-tax-type').value === 'simplified',
      inventoryDays: document.getElementById('pnl-inv-days').value,
      settlementDelayDays: document.getElementById('pnl-settle-days').value,
      supplierCreditDays: document.getElementById('pnl-credit-days').value,
      factoringFeePct: document.getElementById('pnl-factor-fee').value,
    });

    const opCls = res.operatingProfit <= 0 ? 'danger' : res.operatingMarginPct < 10 ? 'warn' : 'safe';
    document.getElementById('pnl-kpi').innerHTML = `
      <div class="kpi ${opCls}"><div class="label">월 영업이익 (부가세 전)</div><div class="val">${fmtKRW(res.operatingProfit)}</div><div class="sub">영업이익률 ${res.operatingMarginPct}%</div></div>
      <div class="kpi"><div class="label">월 부가세 적립 권장액</div><div class="val">${fmtKRW(res.vatReserve)}</div><div class="sub">부가세 적립 후 ${fmtKRW(res.netCashProfitAfterVat)}</div></div>
      <div class="kpi"><div class="label">손익분기 월매출 (BEP)</div><div class="val">${fmtKRW(res.breakEvenMonthlyRevenue)}</div><div class="sub">공헌이익률 ${res.contributionMarginPct}%</div></div>
      <div class="kpi ${res.cashConversionCycleDays > 45 ? 'warn' : ''}"><div class="label">현금전환주기 (CCC)</div><div class="val">${res.cashConversionCycleDays}일</div><div class="sub">필요 운전자본 ${fmtKRW(res.requiredWorkingCapital)}</div></div>
      <div class="kpi ${res.annualizedFactoringAprPct > 15 ? 'warn' : ''}"><div class="label">선정산 연환산 금리(APR)</div><div class="val">연 ${res.annualizedFactoringAprPct}%</div><div class="sub">월 선정산 비용 ${fmtKRW(res.monthlyFactoringCost)}</div></div>
    `;

    document.getElementById('pnl-breakdown').innerHTML = `
      <table>
        <thead>
          <tr><th>월간 손익계산서 항목</th><th class="num">금액</th><th class="num">매출 비중</th></tr>
        </thead>
        <tbody>
          <tr><td><strong>월 총매출액</strong></td><td class="num"><strong>${fmtKRW(res.monthlyRevenue)}</strong></td><td class="num">100.0%</td></tr>
          <tr><td>(-) 상품 매입원가 (COGS)</td><td class="num">-${fmtKRW(res.cogs)}</td><td class="num">${((res.cogs / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr><td>(-) 마켓 판매·결제 수수료</td><td class="num">-${fmtKRW(res.marketFee)}</td><td class="num">${((res.marketFee / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr><td>(-) 광고·마케팅비</td><td class="num">-${fmtKRW(res.adSpend)}</td><td class="num">${((res.adSpend / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr><td>(-) 택배·포장·물류비</td><td class="num">-${fmtKRW(res.shippingPackCost)}</td><td class="num">${((res.shippingPackCost / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr><td>(-) 반품·파손 손실</td><td class="num">-${fmtKRW(res.returnLoss)}</td><td class="num">${((res.returnLoss / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr style="background:#f8fafc;"><td><strong>공헌이익 (변동비 차감 후)</strong></td><td class="num"><strong>${fmtKRW(res.contributionMargin)}</strong></td><td class="num"><strong>${res.contributionMarginPct}%</strong></td></tr>
          <tr><td>(-) 월 고정비 (임대·인건·SaaS)</td><td class="num">-${fmtKRW(res.fixedOverhead)}</td><td class="num">${((res.fixedOverhead / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr style="background:#ecfdf5;"><td><strong>월 영업이익</strong></td><td class="num"><strong>${fmtKRW(res.operatingProfit)}</strong></td><td class="num"><strong>${res.operatingMarginPct}%</strong></td></tr>
          <tr><td>(-) 월 부가세 적립 권장액</td><td class="num">-${fmtKRW(res.vatReserve)}</td><td class="num">${((res.vatReserve / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</td></tr>
          <tr style="background:#f0fdfa;"><td><strong>부가세 적립 후 가용 현금이익</strong></td><td class="num"><strong>${fmtKRW(res.netCashProfitAfterVat)}</strong></td><td class="num"><strong>${((res.netCashProfitAfterVat / Math.max(1, res.monthlyRevenue)) * 100).toFixed(1)}%</strong></td></tr>
        </tbody>
      </table>
    `;
  }

  document.getElementById('btn-pnl-run').addEventListener('click', renderPnl);
  document.getElementById('btn-print').addEventListener('click', () => window.print());
  ['pnl-rev', 'pnl-cogs', 'pnl-fee', 'pnl-ad', 'pnl-ship', 'pnl-ret', 'pnl-fix', 'pnl-tax-type', 'pnl-inv-days', 'pnl-settle-days', 'pnl-credit-days', 'pnl-factor-fee'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderPnl);
    document.getElementById(id).addEventListener('change', renderPnl);
  });

  // Initial load with sample data so users immediately see live results
  document.getElementById('input-settle-csv').value = SAMPLE_SETTLE_CSV;
  document.getElementById('input-order-csv').value = SAMPLE_ORDER_CSV;
  document.getElementById('input-inv-csv').value = SAMPLE_INV_CSV;
  renderSettlement();
  renderInventory();
  renderRocket();
  renderPnl();
})();
