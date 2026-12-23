/**
 * K-Delivery & Cafe Margin Pro v1.0 — UI Controller
 */
(function () {
  'use strict';

  const E = window.KDeliveryMarginEngine;
  const fmt = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString('ko-KR') : '0');
  const fmtWon = (n) => `${fmt(n)}원`;

  const PRESETS = {
    chicken: {
      menuPrice: 22000,
      items: [
        { name: '신선육 생닭 10호', unit: 'ea', purchasePrice: 5400, purchaseQty: 1, usageQty: 1, lossRatePct: 0, isTaxFree: true },
        { name: '치킨 파우더·염지제', unit: 'g', purchasePrice: 12000, purchaseQty: 2000, usageQty: 160, lossRatePct: 5, isTaxFree: false },
        { name: '전용 식용유 (회전배분)', unit: 'ml', purchasePrice: 48000, purchaseQty: 18000, usageQty: 280, lossRatePct: 10, isTaxFree: false },
        { name: '치킨무·양념소스·콜라', unit: 'ea', purchasePrice: 1500, purchaseQty: 1, usageQty: 1, lossRatePct: 0, isTaxFree: false },
      ],
    },
    cafe: {
      menuPrice: 5000,
      items: [
        { name: '스페셜티 원두 (2샷)', unit: 'g', purchasePrice: 26000, purchaseQty: 1000, usageQty: 20, lossRatePct: 8, isTaxFree: false },
        { name: '우유 (바리스타용)', unit: 'ml', purchasePrice: 2600, purchaseQty: 1000, usageQty: 220, lossRatePct: 5, isTaxFree: true },
        { name: '얼음·시럽·파우더', unit: 'g', purchasePrice: 9000, purchaseQty: 1000, usageQty: 25, lossRatePct: 5, isTaxFree: false },
        { name: '테이크아웃 컵·리드·빨대', unit: 'ea', purchasePrice: 240, purchaseQty: 1, usageQty: 1, lossRatePct: 2, isTaxFree: false },
      ],
    },
    gukbap: {
      menuPrice: 11000,
      items: [
        { name: '돼지 머리고기·수육', unit: 'g', purchasePrice: 14000, purchaseQty: 1000, usageQty: 130, lossRatePct: 22, isTaxFree: true },
        { name: '사골 육수·양념장', unit: 'ml', purchasePrice: 18000, purchaseQty: 5000, usageQty: 400, lossRatePct: 5, isTaxFree: false },
        { name: '국내산 쌀 (공깃밥)', unit: 'g', purchasePrice: 54000, purchaseQty: 20000, usageQty: 110, lossRatePct: 3, isTaxFree: true },
        { name: '배추김치·깍두기·부추', unit: 'g', purchasePrice: 6500, purchaseQty: 1000, usageQty: 120, lossRatePct: 12, isTaxFree: true },
      ],
    },
    bakery: {
      menuPrice: 6800,
      items: [
        { name: '고메 버터 (프랑스산)', unit: 'g', purchasePrice: 19500, purchaseQty: 1000, usageQty: 42, lossRatePct: 4, isTaxFree: false },
        { name: '강력분·박력분·설탕', unit: 'g', purchasePrice: 3800, purchaseQty: 1000, usageQty: 95, lossRatePct: 5, isTaxFree: false },
        { name: '동물성 생크림·계란', unit: 'g', purchasePrice: 8200, purchaseQty: 1000, usageQty: 70, lossRatePct: 8, isTaxFree: true },
        { name: '생과일 토핑 (딸기 등)', unit: 'g', purchasePrice: 18000, purchaseQty: 1000, usageQty: 45, lossRatePct: 15, isTaxFree: true },
      ],
    },
  };

  let bomItems = JSON.parse(JSON.stringify(PRESETS.chicken.items));
  let lastDeliveryResult = null;
  let lastBomResult = null;
  let lastBepResult = null;

  function downloadCsv(filename, rows) {
    const bom = '\uFEFF';
    const csv = rows
      .map((r) => r.map((c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // Tabs
  function initTabs() {
    const btns = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('.tab-panel');
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-tab');
        btns.forEach((b) => b.classList.toggle('active', b === btn));
        panels.forEach((p) => p.classList.toggle('active', p.id === `panel-${target}`));
      });
    });
  }

  // Tab 1: Delivery App Margin Comparator
  function renderDeliveryTab() {
    const input = {
      menuPrice: Number(document.getElementById('d-menuPrice').value),
      foodCost: Number(document.getElementById('d-foodCost').value),
      packagingCost: Number(document.getElementById('d-packagingCost').value),
      couponDiscount: Number(document.getElementById('d-couponDiscount').value),
      winwinTier: document.getElementById('d-winwinTier').value,
      pgFeeRate: Number(document.getElementById('d-pgFeeRate').value) / 100,
      agencyDeliveryFee: Number(document.getElementById('d-agencyDeliveryFee').value),
      cardTier: document.getElementById('d-cardTier').value,
      taxType: document.getElementById('d-taxType').value,
      targetMarginPct: Number(document.getElementById('d-targetMarginPct').value),
    };

    const res = E.compareDeliveryChannels(input);
    lastDeliveryResult = res;

    const bestDel = res.channels.find((c) => c.id === res.bestDeliveryChannelId);
    const baemin1 = res.channels.find((c) => c.id === 'baemin1');
    const hall = res.channels.find((c) => c.id === 'hall_pickup');

    document.getElementById('d-kpi-baemin').textContent = fmtWon(baemin1.netProfit);
    document.getElementById('d-kpi-baemin').className = `kpi-val ${baemin1.netProfit >= 0 ? 'ok' : 'danger'}`;
    document.getElementById('d-kpi-baemin-sub').textContent = `순마진 ${baemin1.netMarginPct}% · 정산액 ${fmtWon(baemin1.settlementAmount)}`;

    document.getElementById('d-kpi-bestdel').textContent = bestDel ? bestDel.name.split(' ')[0] : '-';
    document.getElementById('d-kpi-bestdel-sub').textContent = bestDel
      ? `건당 ${fmtWon(bestDel.netProfit)} (${bestDel.netMarginPct}%)`
      : '';

    document.getElementById('d-kpi-hall').textContent = fmtWon(hall.netProfit);
    document.getElementById('d-kpi-hall-sub').textContent = `순마진 ${hall.netMarginPct}% (배달 대비 +${fmtWon(hall.netProfit - baemin1.netProfit)})`;

    document.getElementById('d-kpi-recprice').textContent = baemin1.recommendedPrice ? fmtWon(baemin1.recommendedPrice) : '계산불가';
    document.getElementById('d-kpi-recprice-sub').textContent = baemin1.priceGapVsCurrent != null
      ? `목표 ${res.targetMarginPct}% 기준 (현재가 대비 ${baemin1.priceGapVsCurrent >= 0 ? '+' : ''}${fmtWon(baemin1.priceGapVsCurrent)})`
      : '목표 마진율이 너무 높습니다';

    const tbody = document.getElementById('d-tbody');
    tbody.innerHTML = res.channels
      .map((c) => {
        const isBestDel = c.id === res.bestDeliveryChannelId;
        const marginClass = c.netProfit < 0 ? 'tag-loss' : c.netMarginPct >= res.targetMarginPct ? 'tag-ok' : '';
        return `<tr class="${isBestDel ? 'highlight-row' : ''}">
          <td><strong>${c.name}</strong>${isBestDel ? '<span class="tag-best">배달 최고마진</span>' : ''}<br><span style="font-size:11.5px;color:#94a3b8">${c.badge}</span></td>
          <td>${fmtWon(c.totalPlatformDeduction)}<br><span style="font-size:11px;color:#94a3b8">(${c.feeRatioPct}%)</span></td>
          <td>${fmtWon(c.settlementAmount)}</td>
          <td>${fmtWon(c.foodCost + c.packagingCost)}</td>
          <td>${fmtWon(c.netVatBurden)}</td>
          <td class="${marginClass}">${fmtWon(c.netProfit)}<br><span style="font-size:11.5px">(${c.netMarginPct}%)</span></td>
          <td><strong>${c.recommendedPrice ? fmtWon(c.recommendedPrice) : '-'}</strong></td>
        </tr>`;
      })
      .join('');
  }

  // Tab 2: Recipe BOM
  function renderBomTable() {
    const tbody = document.getElementById('bom-tbody');
    tbody.innerHTML = bomItems
      .map((item, idx) => `<tr>
        <td><input class="name-in" type="text" data-idx="${idx}" data-field="name" value="${item.name}"></td>
        <td><input type="number" data-idx="${idx}" data-field="purchasePrice" value="${item.purchasePrice}" min="0" step="100"></td>
        <td><input type="number" data-idx="${idx}" data-field="purchaseQty" value="${item.purchaseQty}" min="1" step="1"></td>
        <td><input type="number" data-idx="${idx}" data-field="usageQty" value="${item.usageQty}" min="0" step="1"></td>
        <td><input type="number" data-idx="${idx}" data-field="lossRatePct" value="${item.lossRatePct}" min="0" max="80" step="1"></td>
        <td style="text-align:center"><input type="checkbox" data-idx="${idx}" data-field="isTaxFree" ${item.isTaxFree ? 'checked' : ''} style="width:auto"></td>
        <td id="bom-row-cost-${idx}">-</td>
        <td><button type="button" class="btn btn-danger bom-del" data-idx="${idx}">삭제</button></td>
      </tr>`)
      .join('');

    tbody.querySelectorAll('input').forEach((inp) => {
      inp.addEventListener('input', () => {
        const i = Number(inp.getAttribute('data-idx'));
        const f = inp.getAttribute('data-field');
        if (f === 'isTaxFree') bomItems[i][f] = inp.checked;
        else if (f === 'name') bomItems[i][f] = inp.value;
        else bomItems[i][f] = Number(inp.value);
        recalcBom();
      });
    });

    tbody.querySelectorAll('.bom-del').forEach((btn) => {
      btn.addEventListener('click', () => {
        const i = Number(btn.getAttribute('data-idx'));
        bomItems.splice(i, 1);
        renderBomTable();
        recalcBom();
      });
    });

    recalcBom();
  }

  function recalcBom() {
    const menuPrice = Number(document.getElementById('bom-menuPrice').value);
    const res = E.calculateRecipeBOM(bomItems, menuPrice);
    lastBomResult = res;

    res.items.forEach((it, idx) => {
      const el = document.getElementById(`bom-row-cost-${idx}`);
      if (el) el.textContent = fmtWon(it.effectiveCost);
    });

    document.getElementById('bom-kpi-total').textContent = fmtWon(res.totalEffectiveCost);
    document.getElementById('bom-kpi-loss').textContent = `로스 전 ${fmtWon(res.totalRawCost)} (+${fmtWon(res.totalLossCost)})`;
    document.getElementById('bom-kpi-ratio').textContent = `${res.costRatioPct}%`;
    document.getElementById('bom-kpi-ratio').className = `kpi-val ${res.costRatioPct <= 35 ? 'ok' : res.costRatioPct <= 45 ? 'warn' : 'danger'}`;
    document.getElementById('bom-kpi-taxfree').textContent = `${res.taxFreeSharePct}%`;
    document.getElementById('bom-kpi-taxfree-sub').textContent = `면세 농수축산물 ${fmtWon(res.taxFreeEffectiveSum)}`;
    document.getElementById('bom-kpi-rec').textContent = fmtWon(res.suggestedPrices.at35Pct);
    document.getElementById('bom-kpi-rec-sub').textContent = `30% ${fmtWon(res.suggestedPrices.at30Pct)} / 40% ${fmtWon(res.suggestedPrices.at40Pct)}`;
  }

  // Tab 3: VAT & Deemed Input Tax Credit
  function renderVatTab() {
    const res = E.calculateRestaurantVAT({
      halfYearGrossSales: Number(document.getElementById('v-sales').value),
      halfYearTaxablePurchases: Number(document.getElementById('v-taxable').value),
      halfYearTaxFreePurchases: Number(document.getElementById('v-taxfree').value),
      cardCashReceiptRatioPct: Number(document.getElementById('v-cardRatio').value),
      bizEntity: document.getElementById('v-entity').value,
    });

    document.getElementById('v-kpi-payable').textContent = fmtWon(res.generalPayableVat);
    document.getElementById('v-kpi-payable-sub').textContent = `실효 부가세율 ${res.effectiveGeneralVatRatePct}%`;
    document.getElementById('v-kpi-deemed').textContent = fmtWon(res.deemedInputVat);
    document.getElementById('v-kpi-deemed-sub').textContent = `공제대상 면세매입 ${fmtWon(res.eligibleTaxFreePurchases)}`;
    document.getElementById('v-kpi-card').textContent = fmtWon(res.cardSalesCredit);
    document.getElementById('v-kpi-simp').textContent = res.simplifiedEligible
      ? (res.simplifiedExempt ? '0원 (납부면제)' : fmtWon(res.simplifiedPayableVat))
      : '대상 아님 (연 1.04억↑)';
    document.getElementById('v-rule-note').innerHTML = `<strong>적용 세법 규정:</strong> ${res.deemedRuleNote}<br><strong>전략 제안:</strong> ${res.recommendation}`;

    document.getElementById('v-breakdown').innerHTML = `
      <tr><td>반기 매출 공급대가 (VAT 포함)</td><td>${fmtWon(res.halfYearGrossSales)}</td></tr>
      <tr><td>과세표준 (공급가액)</td><td>${fmtWon(res.supplyValue)}</td></tr>
      <tr><td>① 매출세액 (10%)</td><td>${fmtWon(res.outputVat)}</td></tr>
      <tr><td>② 과세 매입세액 공제 (배달수수료·임대료 등)</td><td>-${fmtWon(res.taxableInputVat)}</td></tr>
      <tr><td>③ 의제매입세액 공제 (면세 농수축산물)</td><td class="tag-ok">-${fmtWon(res.deemedInputVat)}</td></tr>
      <tr><td>④ 신용카드·현금영수증 발행세액공제 (1.3%)</td><td class="tag-ok">-${fmtWon(res.cardSalesCredit)}</td></tr>
      <tr class="highlight-row"><td><strong>일반과세자 반기 예상 납부 부가세</strong></td><td><strong>${fmtWon(res.generalPayableVat)}</strong></td></tr>
    `;
  }

  // Tab 4: Monthly BEP & Ad ROAS
  function renderBepTab() {
    const res = E.calculateStoreBEP({
      monthlyRent: Number(document.getElementById('b-rent').value),
      monthlyLaborBase: Number(document.getElementById('b-labor').value),
      includeWeeklyHolidayPay: document.getElementById('b-holiday').checked,
      monthlyUtilities: Number(document.getElementById('b-util').value),
      monthlyAdSpend: Number(document.getElementById('b-ad').value),
      targetMonthlyProfit: Number(document.getElementById('b-targetProfit').value),
      operatingDays: Number(document.getElementById('b-days').value),
      avgOrderPrice: Number(document.getElementById('b-aov').value),
      variableCostRatioPct: Number(document.getElementById('b-varRatio').value),
    });
    lastBepResult = res;

    document.getElementById('b-kpi-fixed').textContent = fmtWon(res.totalFixedCost);
    document.getElementById('b-kpi-fixed-sub').textContent = `인건비(주휴반영) ${fmtWon(res.monthlyLaborTotal)}`;
    document.getElementById('b-kpi-bep').textContent = fmtWon(res.bepMonthlySales);
    document.getElementById('b-kpi-bep-sub').textContent = `월 ${fmt(res.bepMonthlyOrders)}건 · 일 ${fmt(res.bepDailyOrders)}건`;
    document.getElementById('b-kpi-target').textContent = `일 ${fmt(res.targetDailyOrders)}건`;
    document.getElementById('b-kpi-target-sub').textContent = `목표 월매출 ${fmtWon(res.targetMonthlySales)}`;
    document.getElementById('b-kpi-roas').textContent = `${res.bepAdRoasPct}%`;
    document.getElementById('b-kpi-roas-sub').textContent = `광고 손익분기 매출 ${fmtWon(res.requiredAdSales)}`;

    document.getElementById('b-summary').innerHTML = `
      <tr><td>주문 1건당 공헌이익 (객단가 × ${res.contributionMarginRatioPct}%)</td><td>${fmtWon(res.contributionPerOrder)}</td></tr>
      <tr><td>월 손익분기(BEP) 매출 / 주문건수</td><td>${fmtWon(res.bepMonthlySales)} (${fmt(res.bepMonthlyOrders)}건)</td></tr>
      <tr><td>목표 순이익(${fmtWon(res.targetMonthlyProfit)}) 달성 월 매출</td><td class="tag-ok">${fmtWon(res.targetMonthlySales)} (${fmt(res.targetMonthlyOrders)}건)</td></tr>
      <tr><td>일 평균 필요 주문건수 (${res.operatingDays}일 영업 기준)</td><td><strong>BEP ${fmt(res.bepDailyOrders)}건 / 목표 ${fmt(res.targetDailyOrders)}건</strong></td></tr>
      <tr><td>배달광고(우리가게클릭·울트라콜) 최소 유지 ROAS</td><td class="tag-ok"><strong>${res.bepAdRoasPct}% 이상</strong></td></tr>
    `;
  }

  function init() {
    initTabs();

    // Bind Tab 1
    ['d-menuPrice', 'd-foodCost', 'd-packagingCost', 'd-couponDiscount', 'd-winwinTier', 'd-pgFeeRate', 'd-agencyDeliveryFee', 'd-cardTier', 'd-taxType', 'd-targetMarginPct']
      .forEach((id) => document.getElementById(id).addEventListener('input', renderDeliveryTab));

    document.getElementById('d-export-csv').addEventListener('click', () => {
      if (!lastDeliveryResult) return;
      const rows = [
        ['채널명', '적용구간', '판매가', '플랫폼차감액', '수수료비율(%)', '정산예정액', '식자재+포장원가', '예상부가세', '건당순이익', '순마진율(%)', '목표마진 권장판매가'],
        ...lastDeliveryResult.channels.map((c) => [
          c.name, c.badge, c.menuPrice, c.totalPlatformDeduction, c.feeRatioPct, c.settlementAmount,
          c.foodCost + c.packagingCost, c.netVatBurden, c.netProfit, c.netMarginPct, c.recommendedPrice || '',
        ]),
      ];
      downloadCsv('2026_배달앱_수수료_순마진_비교표.csv', rows);
    });

    // Bind Tab 2
    document.getElementById('bom-menuPrice').addEventListener('input', recalcBom);
    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-preset');
        if (!PRESETS[key]) return;
        bomItems = JSON.parse(JSON.stringify(PRESETS[key].items));
        document.getElementById('bom-menuPrice').value = PRESETS[key].menuPrice;
        renderBomTable();
      });
    });
    document.getElementById('bom-add-row').addEventListener('click', () => {
      bomItems.push({ name: '새 식자재', unit: 'g', purchasePrice: 10000, purchaseQty: 1000, usageQty: 50, lossRatePct: 5, isTaxFree: false });
      renderBomTable();
    });
    document.getElementById('bom-sync-tab1').addEventListener('click', () => {
      if (!lastBomResult) return;
      document.getElementById('d-foodCost').value = lastBomResult.totalEffectiveCost;
      document.getElementById('d-menuPrice').value = document.getElementById('bom-menuPrice').value;
      renderDeliveryTab();
      document.querySelector('.tab-btn[data-tab="delivery"]').click();
    });
    document.getElementById('bom-export-csv').addEventListener('click', () => {
      if (!lastBomResult) return;
      const rows = [
        ['식자재명', '구매단가', '구매용량', '1인분사용량', '로스율(%)', '면세여부', '로스전원가', '실효원가'],
        ...lastBomResult.items.map((it) => [
          it.name, it.purchasePrice, it.purchaseQty, it.usageQty, it.lossRatePct, it.isTaxFree ? '면세' : '과세', it.rawCost, it.effectiveCost,
        ]),
      ];
      downloadCsv('메뉴_레시피_BOM_원가표.csv', rows);
    });

    // Bind Tab 3
    ['v-sales', 'v-taxable', 'v-taxfree', 'v-cardRatio', 'v-entity']
      .forEach((id) => document.getElementById(id).addEventListener('input', renderVatTab));

    // Bind Tab 4
    ['b-rent', 'b-labor', 'b-holiday', 'b-util', 'b-ad', 'b-targetProfit', 'b-days', 'b-aov', 'b-varRatio']
      .forEach((id) => document.getElementById(id).addEventListener('input', renderBepTab));

    document.getElementById('b-export-csv').addEventListener('click', () => {
      if (!lastBepResult) return;
      const r = lastBepResult;
      downloadCsv('외식_카페_월손익분기_BEP_리포트.csv', [
        ['항목', '금액/수치'],
        ['월 고정비 합계', r.totalFixedCost],
        ['월 인건비(주휴수당 반영)', r.monthlyLaborTotal],
        ['건당 공헌이익', r.contributionPerOrder],
        ['월 손익분기(BEP) 매출', r.bepMonthlySales],
        ['일 손익분기 주문건수', r.bepDailyOrders],
        ['목표 월 순이익', r.targetMonthlyProfit],
        ['목표 달성 월 매출', r.targetMonthlySales],
        ['목표 달성 일 주문건수', r.targetDailyOrders],
        ['배달광고 최소 ROAS(%)', r.bepAdRoasPct],
      ]);
    });

    renderDeliveryTab();
    renderBomTable();
    renderVatTab();
    renderBepTab();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
