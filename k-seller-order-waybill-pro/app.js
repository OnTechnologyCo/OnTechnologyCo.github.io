(function () {
  'use strict';

  const eng = window.OrderWaybillEngine;
  let state = {
    rawOrders: [],
    shipments: [],
    channelDetected: '-',
    trackingResult: null,
    selectedCsId: eng.CS_TEMPLATES[0].id
  };

  const $ = id => document.getElementById(id);

  function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  // -----------------------------
  // Tab Navigation
  // -----------------------------
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      $(btn.dataset.tab).classList.add('active');
    });
  });

  // -----------------------------
  // Tab 1: Orders -> Courier Waybill
  // -----------------------------
  function runOrderParse() {
    const raw = $('order-input').value.trim();
    if (!raw) {
      state.rawOrders = [];
      state.shipments = [];
      renderOrderResults();
      return;
    }
    const parsed = eng.parseDelimited(raw);
    const jejuFee = Number($('inp-jeju-fee').value) || 3000;
    const islandFee = Number($('inp-island-fee').value) || 5000;
    const norm = eng.normalizeOrders(parsed.rows, parsed.headers, { jejuFee, islandFee });
    const enableBundling = $('chk-bundle').checked;
    const shipments = eng.bundleOrders(norm.orders, enableBundling);

    state.rawOrders = norm.orders;
    state.shipments = shipments;
    state.channelDetected = norm.channelDetected;
    renderOrderResults();
  }

  function renderOrderResults() {
    const sum = eng.summarizeShipments(state.rawOrders, state.shipments);
    $('kpi-channel').textContent = state.rawOrders.length ? state.channelDetected : '-';
    $('kpi-raw').textContent = `${sum.totalRawOrders.toLocaleString()}건`;
    $('kpi-ship').textContent = `${sum.totalShipments.toLocaleString()}건`;
    $('kpi-saved').textContent = `${sum.savedBoxes.toLocaleString()}박스`;
    $('kpi-remote').textContent = `${sum.jejuCount} / ${sum.islandCount}건`;
    $('kpi-extra').textContent = `${sum.extraShippingTotal.toLocaleString()}원`;

    const tbody = $('shipment-tbody');
    if (state.shipments.length === 0) {
      tbody.innerHTML = '<tr><td colspan="10" class="empty-cell">주문서를 입력하거나 샘플 버튼을 눌러 분석을 실행하세요.</td></tr>';
      return;
    }

    tbody.innerHTML = state.shipments.map((s, idx) => {
      const pills = s.warnings.length === 0
        ? '<span class="pill pill-ok">정상</span>'
        : s.warnings.map(w => {
            if (w.startsWith('합포장')) return `<span class="pill pill-bundle">${escapeHtml(w)}</span>`;
            if (w.includes('누락') || w.includes('중복') || w.includes('확인')) return `<span class="pill pill-err">${escapeHtml(w)}</span>`;
            return `<span class="pill pill-warn">${escapeHtml(w)}</span>`;
          }).join('');
      return `<tr>
        <td>${idx + 1}</td>
        <td>${pills}</td>
        <td>${escapeHtml(s.receiver)}</td>
        <td>${escapeHtml(s.phone1)}${s.phone2 ? '<br><small>' + escapeHtml(s.phone2) + '</small>' : ''}</td>
        <td>${escapeHtml(s.zip)}</td>
        <td>${escapeHtml(s.address)}</td>
        <td>${escapeHtml(s.itemSummary)}</td>
        <td><strong>${s.totalQty}</strong></td>
        <td>${escapeHtml(s.memo)}</td>
        <td><small>${escapeHtml(s.orderId)}</small></td>
      </tr>`;
    }).join('');
  }

  $('btn-sample-ss').addEventListener('click', () => {
    $('order-input').value = eng.SAMPLE_SMARTSTORE_CSV;
    runOrderParse();
    showToast('스마트스토어 샘플 주문 5건(합포장·제주·울릉도 포함)을 불러왔습니다.');
  });

  $('btn-sample-cp').addEventListener('click', () => {
    $('order-input').value = eng.SAMPLE_COUPANG_CSV;
    runOrderParse();
    showToast('쿠팡 Wing 샘플 주문 3건(합포장·신안 도서산간 포함)을 불러왔습니다.');
  });

  $('btn-clear-orders').addEventListener('click', () => {
    $('order-input').value = '';
    runOrderParse();
    showToast('주문서 입력을 초기화했습니다.');
  });

  $('order-file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      $('order-input').value = ev.target.result;
      runOrderParse();
      showToast(`파일 [${file.name}] 로드 완료`);
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btn-parse-orders').addEventListener('click', () => {
    runOrderParse();
    if (state.shipments.length) showToast(`${state.shipments.length}건 송장 변환 완료!`);
  });
  $('chk-bundle').addEventListener('change', runOrderParse);
  $('inp-jeju-fee').addEventListener('change', runOrderParse);
  $('inp-island-fee').addEventListener('change', runOrderParse);

  $('btn-download-courier').addEventListener('click', () => {
    if (!state.shipments.length) {
      showToast('먼저 주문서를 분석해주세요.');
      return;
    }
    const presetKey = $('sel-courier').value;
    const csv = eng.exportCourierCsv(state.shipments, presetKey);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(`waybill_${presetKey}_${today}.csv`, csv);
    showToast(`${eng.COURIER_PRESETS[presetKey].name} CSV 다운로드 완료!`);
  });

  $('btn-copy-courier').addEventListener('click', async () => {
    if (!state.shipments.length) {
      showToast('먼저 주문서를 분석해주세요.');
      return;
    }
    const presetKey = $('sel-courier').value;
    const preset = eng.COURIER_PRESETS[presetKey];
    const tsv = [preset.headers.join('\t'), ...state.shipments.map(s => preset.mapRow(s).join('\t'))].join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      showToast('엑셀 붙여넣기용 TSV를 클립보드에 복사했습니다.');
    } catch {
      showToast('클립보드 복사 권한을 확인해주세요.');
    }
  });

  // -----------------------------
  // Tab 2: Tracking Reverse Matcher
  // -----------------------------
  function runTrackingMatch() {
    if (!state.rawOrders.length) {
      showToast('먼저 1번 탭에서 원본 주문서를 불러와주세요.');
      return;
    }
    const text = $('tracking-input').value.trim();
    if (!text) {
      showToast('송장번호 데이터를 입력해주세요.');
      return;
    }
    const defaultCourier = $('sel-default-courier').value;
    const res = eng.matchTrackingNumbers(state.rawOrders, text, defaultCourier);
    state.trackingResult = res;

    $('tk-total').textContent = `${res.totalOrders}건`;
    $('tk-matched').textContent = `${res.matchedCount}건`;
    $('tk-unmatched').textContent = `${res.unmatchedCount}건`;
    $('tk-rate').textContent = `${res.matchRate}%`;

    const tbody = $('tracking-tbody');
    const rowsHtml = [
      ...res.matched.map(r => `<tr>
        <td><span class="pill pill-ok">${escapeHtml(r.matchType)}</span></td>
        <td>${escapeHtml(r.orderId)}</td>
        <td>${escapeHtml(r.receiver)}</td>
        <td>${escapeHtml(r.phone1)}</td>
        <td>${escapeHtml(r.courier)}</td>
        <td><strong>${escapeHtml(r.trackingNo)}</strong></td>
        <td>${escapeHtml(r.productName)}</td>
      </tr>`),
      ...res.unmatched.map(r => `<tr>
        <td><span class="pill pill-err">미매칭</span></td>
        <td>${escapeHtml(r.orderId)}</td>
        <td>${escapeHtml(r.receiver)}</td>
        <td>${escapeHtml(r.phone1)}</td>
        <td>-</td>
        <td>-</td>
        <td>${escapeHtml(r.productName)}</td>
      </tr>`)
    ].join('');

    tbody.innerHTML = rowsHtml || '<tr><td colspan="7" class="empty-cell">매칭 결과가 없습니다.</td></tr>';
    showToast(`송장 매칭 완료 (${res.matchedCount}/${res.totalOrders}건, ${res.matchRate}%)`);
  }

  $('btn-sample-tracking').addEventListener('click', () => {
    if (!state.rawOrders.length) {
      $('order-input').value = eng.SAMPLE_SMARTSTORE_CSV;
      runOrderParse();
    }
    $('tracking-input').value = eng.SAMPLE_TRACKING_CSV;
    runTrackingMatch();
  });

  $('tracking-file-input').addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      $('tracking-input').value = ev.target.result;
      runTrackingMatch();
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btn-match-tracking').addEventListener('click', runTrackingMatch);

  $('btn-download-dispatch').addEventListener('click', () => {
    if (!state.trackingResult || !state.trackingResult.matched.length) {
      showToast('먼저 송장번호 역매칭을 실행해주세요.');
      return;
    }
    const market = $('sel-dispatch-market').value;
    const csv = eng.exportMarketDispatchCsv(state.trackingResult.matched, market);
    const today = new Date().toISOString().slice(0, 10);
    downloadCsv(`dispatch_${market}_${today}.csv`, csv);
    showToast(`${market === 'coupang' ? '쿠팡 Wing' : '스마트스토어'} 발송처리 CSV 다운로드 완료!`);
  });

  // -----------------------------
  // Tab 3: Return / Exchange Calculator
  // -----------------------------
  function runReturnCalc() {
    const res = eng.calculateReturnImpact({
      salePrice: $('ret-sale').value,
      productCost: $('ret-cost').value,
      marketFeeRate: $('ret-fee').value,
      reason: $('ret-reason').value,
      isFreeShipping: $('ret-free-ship').value === 'true',
      buyerPaidInitialShipping: $('ret-init-ship').value,
      sellerRealShipOutCost: $('ret-real-out').value,
      sellerRealReturnCost: $('ret-real-in').value,
      buyerChargedReturnFee: $('ret-buyer-fee').value,
      zoneExtraShip: $('ret-zone-extra').value,
      isResellable: $('ret-resell').value === 'true',
      repackagingCost: $('ret-repack').value
    });

    const netEl = $('res-net-impact');
    netEl.textContent = `${res.sellerNetImpact >= 0 ? '+' : ''}${res.sellerNetImpact.toLocaleString()}원`;
    netEl.className = res.sellerNetImpact >= 0 ? 'pos' : 'neg';

    $('res-verdict').textContent = res.verdict;
    $('res-paid').textContent = `${res.totalPaidByBuyer.toLocaleString()}원`;
    $('res-deduct').textContent = `-${res.shippingDeductedFromBuyer.toLocaleString()}원`;
    $('res-refund').textContent = `${res.customerRefund.toLocaleString()}원`;
    $('res-logistics').textContent = `${res.totalSellerLogisticsCost.toLocaleString()}원`;
    $('res-recovered').textContent = `${res.recoveredShippingFromBuyer.toLocaleString()}원`;
    $('res-net-logi').textContent = `${res.netLogisticsLoss.toLocaleString()}원`;
    $('res-inv-loss').textContent = `${res.inventoryLoss.toLocaleString()}원`;
    $('res-fee-refund').textContent = `${res.marketFeeRefunded.toLocaleString()}원`;
  }

  $('btn-calc-return').addEventListener('click', runReturnCalc);
  ['ret-sale','ret-cost','ret-fee','ret-reason','ret-free-ship','ret-init-ship','ret-real-out','ret-real-in','ret-buyer-fee','ret-zone-extra','ret-resell','ret-repack'].forEach(id => {
    $(id).addEventListener('change', runReturnCalc);
  });

  // -----------------------------
  // Tab 4: CS Macro Studio
  // -----------------------------
  function renderCsChips() {
    const container = $('cs-template-list');
    container.innerHTML = eng.CS_TEMPLATES.map(t => `
      <button type="button" class="cs-chip ${t.id === state.selectedCsId ? 'active' : ''}" data-cs-id="${t.id}">
        <span class="cat">${escapeHtml(t.category)}</span>
        ${escapeHtml(t.title)}
      </button>
    `).join('');

    container.querySelectorAll('.cs-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedCsId = btn.dataset.csId;
        renderCsChips();
        renderCsOutput();
      });
    });
  }

  function renderCsOutput() {
    const tpl = eng.CS_TEMPLATES.find(t => t.id === state.selectedCsId) || eng.CS_TEMPLATES[0];
    $('cs-preview-title').textContent = `[${tpl.category}] ${tpl.title}`;
    const text = eng.renderCsTemplate(state.selectedCsId, $('cs-tone').value, {
      스토어명: $('cs-store').value,
      고객명: $('cs-customer').value,
      상품명: $('cs-product').value,
      주문번호: $('cs-orderid').value,
      택배사: $('cs-courier').value,
      송장번호: $('cs-tracking').value,
      예상출고일: $('cs-shipdate').value,
      추가배송비: $('cs-extra').value,
      반품배송비: $('cs-returnfee').value
    });
    $('cs-output').value = text;
  }

  ['cs-store','cs-customer','cs-product','cs-orderid','cs-courier','cs-tracking','cs-shipdate','cs-extra','cs-returnfee','cs-tone'].forEach(id => {
    $(id).addEventListener('input', renderCsOutput);
    $(id).addEventListener('change', renderCsOutput);
  });

  $('btn-copy-cs').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('cs-output').value);
      showToast('CS 응대 문구를 클립보드에 복사했습니다!');
    } catch {
      $('cs-output').select();
      document.execCommand('copy');
      showToast('CS 응대 문구를 복사했습니다!');
    }
  });

  // -----------------------------
  // Initial Boot
  // -----------------------------
  $('order-input').value = eng.SAMPLE_SMARTSTORE_CSV;
  runOrderParse();
  runReturnCalc();
  renderCsChips();
  renderCsOutput();
})();
