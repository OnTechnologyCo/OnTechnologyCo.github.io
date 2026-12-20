(function () {
  'use strict';

  const E = window.KImportEngine;
  const krwFmt = new Intl.NumberFormat('ko-KR');

  function fmtKrw(n) {
    return krwFmt.format(Math.round(Number(n) || 0)) + '원';
  }

  function $(id) {
    return document.getElementById(id);
  }

  function makeCell(text) {
    const td = document.createElement('td');
    td.textContent = text;
    return td;
  }

  // --- Tabs ---
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      document.querySelectorAll('.panel').forEach(function (p) {
        p.classList.toggle('active', p.id === target);
      });
    });
  });

  // --- Populate selects ---
  const curSel = $('biz-currency');
  Object.keys(E.CURRENCIES).forEach(function (code) {
    const opt = document.createElement('option');
    opt.value = code;
    opt.textContent = E.CURRENCIES[code].name;
    curSel.appendChild(opt);
  });

  const hsSel = $('biz-hs-preset');
  E.HS_PRESETS.forEach(function (p) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label + ' [HS ' + p.hsCode + ']';
    hsSel.appendChild(opt);
  });

  curSel.addEventListener('change', function () {
    const info = E.CURRENCIES[curSel.value];
    if (info) {
      $('biz-fx').value = String(info.defaultFx);
      renderBiz();
    }
  });

  hsSel.addEventListener('change', function () {
    const preset = E.HS_PRESETS.find(function (p) { return p.id === hsSel.value; });
    if (preset) {
      $('biz-base-tariff').value = String(preset.baseTariffPct);
      $('biz-fta-tariff').value = String(preset.ftaTariffPct);
      $('biz-kc-notice').textContent = '통관·인증 체크 (' + preset.hsCode + '): ' + preset.kcNotice;
      renderBiz();
    }
  });

  // --- TAB 1: Business Import ---
  function renderBiz() {
    const preset = E.HS_PRESETS.find(function (p) { return p.id === hsSel.value; }) || E.HS_PRESETS[0];
    $('biz-kc-notice').textContent = '통관·인증 체크 (' + preset.hsCode + '): ' + preset.kcNotice;

    const r = E.calcBusinessImport({
      unitPriceForeign: $('biz-unit-price').value,
      quantity: $('biz-qty').value,
      fxRate: $('biz-fx').value,
      inlandForeign: $('biz-inland').value,
      paymentFeePct: $('biz-pay-fee').value,
      intlFreightKrw: $('biz-intl-freight').value,
      agencyFeeKrw: $('biz-agency').value,
      customsBrokerageKrw: $('biz-broker').value,
      domesticLogisticsKrw: $('biz-domestic').value,
      kcCertCostKrw: $('biz-kc').value,
      baseTariffPct: $('biz-base-tariff').value,
      ftaTariffPct: $('biz-fta-tariff').value,
      useFtaCo: $('biz-use-fta').checked,
      coFeeKrw: $('biz-co-fee').value,
      taxpayerType: $('biz-taxpayer').value,
      targetMarginPct: $('biz-margin').value
    });

    $('res-unit-effective').textContent = fmtKrw(r.unitEffectiveCostKrw);
    $('res-multiplier').textContent =
      '현지 물품가 대비 ' + r.landedMultiplier.toFixed(2) + '배 · 총 실원가 ' + fmtKrw(r.totalEffectiveCostKrw);
    $('res-unit-cash').textContent = fmtKrw(r.unitCashCostKrw);
    $('res-total-cash').textContent = '총 현금투입 ' + fmtKrw(r.totalCashOutKrw);
    $('res-cif').textContent = fmtKrw(r.cifKrw);
    $('res-goods-krw').textContent = '물품가 ' + fmtKrw(r.goodsKrw) + ' + 내륙/국제운임';
    $('res-tax-sum').textContent = fmtKrw(r.appliedTariffKrw + r.importVatKrw);
    $('res-tax-detail').textContent =
      '관세(' + r.appliedTariffPct + '%) ' + fmtKrw(r.appliedTariffKrw) + ' + 부가세 ' + fmtKrw(r.importVatKrw);

    const ftaBox = $('res-fta-verdict');
    if (r.ftaTariffSavingKrw <= 0) {
      ftaBox.className = 'notice';
      ftaBox.textContent = '한·중 FTA 세율과 기본 세율이 동일하여 원산지증명서(C/O) 발급 실익이 없습니다.';
    } else if (r.ftaRecommended) {
      ftaBox.className = 'notice ok';
      ftaBox.textContent =
        '한·중 FTA 원산지증명서 발급 추천! 관세 절감 ' + fmtKrw(r.ftaTariffSavingKrw) +
        ' - 발급비 ' + fmtKrw(r.coFeeKrw) + ' = 순절감 +' + fmtKrw(r.ftaNetBenefitKrw);
    } else {
      ftaBox.className = 'notice warn';
      ftaBox.textContent =
        '일반통관 유리: FTA 관세 절감액(' + fmtKrw(r.ftaTariffSavingKrw) +
        ')이 C/O 발급비(' + fmtKrw(r.coFeeKrw) + ')보다 ' + fmtKrw(Math.abs(r.ftaNetBenefitKrw)) + ' 적습니다.';
    }

    const chBody = $('res-channel-tbody');
    chBody.replaceChildren();
    r.channelPricing.forEach(function (ch) {
      const tr = document.createElement('tr');
      tr.appendChild(makeCell(ch.name));
      tr.appendChild(makeCell(ch.feePct.toFixed(1) + '%'));
      tr.appendChild(makeCell(fmtKrw(ch.shipKrw)));
      tr.appendChild(makeCell(ch.feasible ? fmtKrw(ch.recommendedPriceKrw) : '목표마진 과다'));
      tr.appendChild(makeCell(ch.feasible ? fmtKrw(ch.netProfitKrw) : '-'));
      tr.appendChild(makeCell(ch.feasible ? ch.marginPct.toFixed(1) + '%' : '-'));
      chBody.appendChild(tr);
    });

    const bdBody = $('res-breakdown-tbody');
    bdBody.replaceChildren();
    const breakdownRows = [
      ['현지 물품가 (FOB)', r.goodsKrw],
      ['현지 내륙운송비', r.inlandKrw],
      ['국제운임 (해운/항공)', r.intlFreightKrw],
      ['결제·송금 수수료', r.paymentFeeKrw],
      ['관세 (' + r.appliedTariffPct + '%)', r.appliedTariffKrw],
      ['수입 부가가치세 (10%)', r.importVatKrw],
      ['부대비용 (배대지·통관·국내배송·KC·C/O)', r.extraLocalCostsKrw - r.paymentFeeKrw],
      ['일반과세자 매입세액 공제 (-)', -r.recoverableVatKrw],
      ['최종 실부담 수입원가 합계', r.totalEffectiveCostKrw]
    ];
    breakdownRows.forEach(function (item) {
      const tr = document.createElement('tr');
      tr.appendChild(makeCell(item[0]));
      tr.appendChild(makeCell(fmtKrw(item[1])));
      tr.appendChild(makeCell(fmtKrw(item[1] / r.quantity)));
      bdBody.appendChild(tr);
    });
  }

  [
    'biz-fx', 'biz-unit-price', 'biz-qty', 'biz-inland', 'biz-pay-fee',
    'biz-base-tariff', 'biz-fta-tariff', 'biz-co-fee', 'biz-intl-freight',
    'biz-agency', 'biz-broker', 'biz-domestic', 'biz-kc', 'biz-taxpayer',
    'biz-margin', 'biz-use-fta'
  ].forEach(function (id) {
    $(id).addEventListener('input', renderBiz);
    $(id).addEventListener('change', renderBiz);
  });

  // --- TAB 2: Multi-SKU Allocator ---
  let multiSkus = [
    { name: '실리콘 주방매트 대형', qty: 150, unitForeign: 18, cbm: 0.45, tariffPct: 8 },
    { name: '접이식 캠핑 수납박스', qty: 80, unitForeign: 42, cbm: 1.10, tariffPct: 6.5 },
    { name: '기계식 키보드 손목받침대', qty: 120, unitForeign: 24, cbm: 0.35, tariffPct: 0 }
  ];
  let lastMultiResult = null;

  function renderMulti() {
    const res = E.allocateMultiSku({
      skus: multiSkus,
      fxRate: $('multi-fx').value,
      sharedIntlFreightKrw: $('multi-freight').value,
      sharedCustomsKrw: $('multi-customs').value,
      sharedDomesticKrw: $('multi-domestic').value,
      method: $('multi-method').value,
      targetMarginPct: $('multi-margin').value
    });
    lastMultiResult = res;

    const tbody = $('multi-tbody');
    tbody.replaceChildren();

    res.rows.forEach(function (row, idx) {
      const tr = document.createElement('tr');

      function makeInputCell(field, type, step, val) {
        const td = document.createElement('td');
        const inp = document.createElement('input');
        inp.className = 'sku-input';
        inp.type = type;
        if (step) inp.step = step;
        inp.value = String(val);
        inp.addEventListener('change', function () {
          multiSkus[idx][field] = type === 'text' ? inp.value : Number(inp.value);
          renderMulti();
        });
        td.appendChild(inp);
        return td;
      }

      tr.appendChild(makeInputCell('name', 'text', null, multiSkus[idx].name));
      tr.appendChild(makeInputCell('qty', 'number', '1', multiSkus[idx].qty));
      tr.appendChild(makeInputCell('unitForeign', 'number', '0.1', multiSkus[idx].unitForeign));
      tr.appendChild(makeInputCell('cbm', 'number', '0.01', multiSkus[idx].cbm));
      tr.appendChild(makeInputCell('tariffPct', 'number', '0.5', multiSkus[idx].tariffPct));
      tr.appendChild(makeCell(row.sharePct.toFixed(1) + '%'));
      tr.appendChild(makeCell(fmtKrw(row.allocFreightKrw)));
      tr.appendChild(makeCell(fmtKrw(row.tariffKrw + row.vatKrw)));
      tr.appendChild(makeCell(fmtKrw(row.unitLandedKrw)));
      tr.appendChild(makeCell(fmtKrw(row.recommendedSmartStoreKrw)));

      const delTd = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn sm';
      delBtn.textContent = '삭제';
      delBtn.addEventListener('click', function () {
        if (multiSkus.length > 1) {
          multiSkus.splice(idx, 1);
          renderMulti();
        }
      });
      delTd.appendChild(delBtn);
      tr.appendChild(delTd);

      tbody.appendChild(tr);
    });

    $('multi-summary').textContent =
      '합계 — 물품가 ' + fmtKrw(res.totals.goodsKrw) +
      ' · 배분 국제운임 ' + fmtKrw(res.totals.freightKrw) +
      ' · 관세 ' + fmtKrw(res.totals.tariffKrw) +
      ' · 수입부가세 ' + fmtKrw(res.totals.vatKrw) +
      ' · 총 실수입원가(부가세 공제 후) ' + fmtKrw(res.totals.totalCostKrw);
  }

  $('btn-add-sku').addEventListener('click', function () {
    multiSkus.push({ name: '신규 품목 ' + (multiSkus.length + 1), qty: 50, unitForeign: 20, cbm: 0.25, tariffPct: 8 });
    renderMulti();
  });

  $('btn-sample-sku').addEventListener('click', function () {
    multiSkus = [
      { name: '실리콘 주방매트 대형', qty: 150, unitForeign: 18, cbm: 0.45, tariffPct: 8 },
      { name: '접이식 캠핑 수납박스', qty: 80, unitForeign: 42, cbm: 1.10, tariffPct: 6.5 },
      { name: '기계식 키보드 손목받침대', qty: 120, unitForeign: 24, cbm: 0.35, tariffPct: 0 }
    ];
    renderMulti();
  });

  $('btn-export-csv').addEventListener('click', function () {
    if (!lastMultiResult) return;
    const csv = E.buildMultiSkuCsv(lastMultiResult);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'k-import-multi-sku-cost.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  ['multi-fx', 'multi-freight', 'multi-customs', 'multi-domestic', 'multi-method', 'multi-margin'].forEach(function (id) {
    $(id).addEventListener('input', renderMulti);
    $(id).addEventListener('change', renderMulti);
  });

  // --- TAB 3: Personal Direct Import ---
  function renderPersonal() {
    const r = E.calcPersonalDirectImport({
      origin: $('per-origin').value,
      isExcludedItem: $('per-excluded').checked,
      itemUsd: $('per-item-usd').value,
      intlFreightUsd: $('per-freight-usd').value,
      fxUsdKrw: $('per-fx').value,
      tariffRatePct: $('per-tariff').value
    });

    const kpi = $('per-status-kpi');
    if (r.isDutyFree) {
      kpi.className = 'kpi ok';
      $('per-status-val').textContent = '관부가세 면세 (0원)';
      $('per-limit-sub').textContent = '면세 한도 $' + r.thresholdUsd + ' (약 ' + fmtKrw(r.safeLimitKrw) + ') 이내';
      $('per-advice').className = 'notice ok';
      $('per-advice').textContent =
        '자가사용 소액면세 기준($' + r.thresholdUsd + ') 이내입니다. 단, 같은 날 입항하는 다른 해외직구 주문과 합산과세되지 않도록 입항일 분산에 주의하세요.';
    } else {
      kpi.className = 'kpi danger';
      $('per-status-val').textContent = '과세 대상 (+$' + r.overThresholdUsd.toFixed(2) + ' 초과)';
      $('per-limit-sub').textContent = '면세 한도 $' + r.thresholdUsd + ' 초과 → 전액 과세';
      $('per-advice').className = 'notice danger';
      $('per-advice').textContent =
        '면세 한도($' + r.thresholdUsd + ')를 초과하여 초과분이 아닌 전체 과세가격(' + fmtKrw(r.taxableCifKrw) +
        ')에 관세와 부가세 10%가 부과됩니다.';
    }

    $('per-tax-total').textContent = fmtKrw(r.totalTaxKrw);
    $('per-tax-breakdown').textContent = '관세 ' + fmtKrw(r.tariffKrw) + ' + 부가세 ' + fmtKrw(r.vatKrw);
    $('per-cif-val').textContent = fmtKrw(r.taxableCifKrw);
    $('per-grand-total').textContent = fmtKrw(r.totalOutOfPocketKrw);
  }

  ['per-origin', 'per-fx', 'per-item-usd', 'per-freight-usd', 'per-tariff', 'per-excluded'].forEach(function (id) {
    $(id).addEventListener('input', renderPersonal);
    $(id).addEventListener('change', renderPersonal);
  });

  // --- TAB 4: Sea CBM vs Air Freight ---
  let lastFreight = null;
  function renderFreight() {
    const r = E.calcFreight({
      lengthCm: $('fr-len').value,
      widthCm: $('fr-wid').value,
      heightCm: $('fr-hei').value,
      weightKg: $('fr-weight').value,
      boxes: $('fr-boxes').value,
      cbmRateKrw: $('fr-cbm-rate').value,
      minCbm: $('fr-min-cbm').value,
      airRatePerKgKrw: $('fr-air-rate').value
    });
    lastFreight = r;

    $('fr-sea-cost').textContent = fmtKrw(r.seaCostKrw);
    $('fr-sea-sub').textContent =
      '실부피 ' + r.totalCbm.toFixed(3) + ' CBM (청구 ' + r.billedCbm.toFixed(3) + ' CBM)';

    $('fr-air-cost').textContent = fmtKrw(r.airCostKrw);
    $('fr-air-sub').textContent =
      '청구무게 ' + r.billedAirKg.toFixed(1) + 'kg (' +
      (r.volumetricDominant ? '부피무게 적용' : '실중량 적용') +
      ': 실 ' + r.totalActualWeightKg.toFixed(1) + 'kg / 부피 ' + r.totalVolWeightKg.toFixed(1) + 'kg)';

    $('fr-verdict').textContent =
      (r.recommendedMode === 'sea' ? '해운 LCL 추천: ' : '항공 특송 추천: ') +
      '상대 운송 대비 ' + fmtKrw(r.savingsKrw) + ' 절감됩니다.' +
      (r.volumetricDominant ? ' (항공 시 부피무게가 실중량보다 커서 박스 다이어트 권장)' : '');

    function setBar(pctId, barId, pct) {
      $(pctId).textContent = pct.toFixed(1) + '%';
      $(barId).style.width = Math.min(100, pct).toFixed(1) + '%';
    }
    setBar('fr-c20-pct', 'fr-c20-bar', r.container20ftPct);
    setBar('fr-c40-pct', 'fr-c40-bar', r.container40ftPct);
    setBar('fr-c40hq-pct', 'fr-c40hq-bar', r.container40hqPct);
  }

  $('btn-apply-freight').addEventListener('click', function () {
    if (!lastFreight) return;
    const bestCost = lastFreight.recommendedMode === 'sea' ? lastFreight.seaCostKrw : lastFreight.airCostKrw;
    $('biz-intl-freight').value = String(bestCost);
    renderBiz();
    document.querySelector('[data-tab="tab-biz"]').click();
  });

  ['fr-len', 'fr-wid', 'fr-hei', 'fr-weight', 'fr-boxes', 'fr-cbm-rate', 'fr-min-cbm', 'fr-air-rate'].forEach(function (id) {
    $(id).addEventListener('input', renderFreight);
    $(id).addEventListener('change', renderFreight);
  });

  // Initial render
  renderBiz();
  renderMulti();
  renderPersonal();
  renderFreight();
})();
