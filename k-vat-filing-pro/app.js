(function () {
  'use strict';

  const E = window.KVatEngine;
  if (!E) return;

  function $(id) { return document.getElementById(id); }

  function fmtWon(n) {
    const num = Math.round(Number(n) || 0);
    return num.toLocaleString('ko-KR') + '원';
  }

  function clearNode(node) {
    while (node && node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  // --- Tabs ---
  const tabBtns = document.querySelectorAll('.tab-btn');
  const panels = document.querySelectorAll('.panel');
  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.getAttribute('data-tab');
      tabBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      panels.forEach(function (p) { p.classList.toggle('active', p.id === target); });
    });
  });

  // --- TAB 1: VAT Calculator ---
  const calcFields = [
    'tax-type', 'industry', 'sales-inv', 'sales-card', 'sales-other', 'sales-zero',
    'purch-inv', 'purch-card', 'purch-nonded', 'exempt-agri',
    'prev-sales', 'prepaid-vat', 'used-card-credit', 'use-efiling'
  ];

  function readCalcInput() {
    return {
      taxType: $('tax-type').value,
      industry: $('industry').value,
      salesTaxInvoiceGross: Number($('sales-inv').value) || 0,
      salesCardCashReceiptGross: Number($('sales-card').value) || 0,
      salesOtherCashGross: Number($('sales-other').value) || 0,
      salesZeroRated: Number($('sales-zero').value) || 0,
      purchaseTaxInvoiceGross: Number($('purch-inv').value) || 0,
      purchaseCardCashGross: Number($('purch-card').value) || 0,
      purchaseNonDeductibleGross: Number($('purch-nonded').value) || 0,
      exemptAgriPurchase: Number($('exempt-agri').value) || 0,
      prevYearSalesGross: Number($('prev-sales').value) || 0,
      prepaidEstimatedVat: Number($('prepaid-vat').value) || 0,
      usedCardCreditFirstHalf: Number($('used-card-credit').value) || 0,
      useEFiling: $('use-efiling').value === 'yes'
    };
  }

  function applyCalcInput(cfg) {
    if (!cfg) return;
    if (cfg.taxType) $('tax-type').value = cfg.taxType;
    if (cfg.industry) $('industry').value = cfg.industry;
    if (cfg.salesTaxInvoiceGross !== undefined) $('sales-inv').value = cfg.salesTaxInvoiceGross;
    if (cfg.salesCardCashReceiptGross !== undefined) $('sales-card').value = cfg.salesCardCashReceiptGross;
    if (cfg.salesOtherCashGross !== undefined) $('sales-other').value = cfg.salesOtherCashGross;
    if (cfg.salesZeroRated !== undefined) $('sales-zero').value = cfg.salesZeroRated;
    if (cfg.purchaseTaxInvoiceGross !== undefined) $('purch-inv').value = cfg.purchaseTaxInvoiceGross;
    if (cfg.purchaseCardCashGross !== undefined) $('purch-card').value = cfg.purchaseCardCashGross;
    if (cfg.purchaseNonDeductibleGross !== undefined) $('purch-nonded').value = cfg.purchaseNonDeductibleGross;
    if (cfg.exemptAgriPurchase !== undefined) $('exempt-agri').value = cfg.exemptAgriPurchase;
    if (cfg.prevYearSalesGross !== undefined) $('prev-sales').value = cfg.prevYearSalesGross;
    if (cfg.prepaidEstimatedVat !== undefined) $('prepaid-vat').value = cfg.prepaidEstimatedVat;
    if (cfg.usedCardCreditFirstHalf !== undefined) $('used-card-credit').value = cfg.usedCardCreditFirstHalf;
    if (cfg.useEFiling !== undefined) $('use-efiling').value = cfg.useEFiling ? 'yes' : 'no';
    renderCalc();
  }

  function renderCalc() {
    const res = E.calculateVatReturn(readCalcInput());
    const finalBox = $('kpi-final-box');
    finalBox.classList.toggle('refund', res.isRefund || res.isSimplifiedExempt);
    finalBox.classList.toggle('highlight', !res.isRefund && !res.isSimplifiedExempt);

    if (res.isSimplifiedExempt) {
      $('kpi-final-label').textContent = '간이과세 납부의무 면제 (신고 필수)';
      $('kpi-final-val').textContent = '0원';
      $('kpi-final-sub').textContent = '연매출 4,800만 원 미만 · 2027.01.25 확정신고 필수';
    } else if (res.isRefund) {
      $('kpi-final-label').textContent = '최종 환급받을 부가가치세';
      $('kpi-final-val').textContent = fmtWon(Math.abs(res.finalPayableVat));
      $('kpi-final-sub').textContent = '홈택스 환급계좌 입력 필수 · 마감 후 30일 내 입금';
    } else {
      $('kpi-final-label').textContent = '최종 납부할 부가가치세';
      $('kpi-final-val').textContent = fmtWon(res.finalPayableVat);
      $('kpi-final-sub').textContent = '신고·납부 마감: ' + res.deadline;
    }

    $('kpi-output-val').textContent = fmtWon(res.outputVat);
    $('kpi-period-sub').textContent = res.periodLabel;
    $('kpi-input-val').textContent = fmtWon(res.inputVatCredit + res.deemedCredit.credit);
    $('kpi-deemed-sub').textContent = res.deemedCredit.eligible
      ? ('의제매입 ' + fmtWon(res.deemedCredit.credit) + ' (' + res.deemedCredit.rateLabel + ') 포함')
      : (res.taxType === 'simplified' ? '간이 매입 0.5% 공제 적용' : '의제매입 0원');

    $('kpi-credit-val').textContent = fmtWon(res.cardIssuanceCredit + res.eFilingCreditApplied);
    $('kpi-rate-sub').textContent = '총매출 대비 실효부담 ' + res.effectiveRatePct + '%';

    const tbody = $('hometax-tbody');
    clearNode(tbody);
    const b = res.hometaxBoxes;
    const rows = [
      ['[1] 과세 세금계산서 발급분', b.box1_taxInvoiceSupply, b.box1_taxInvoiceVat, '전자세금계산서 합계표와 일치 여부 확인'],
      ['[3] 신용카드·현금영수증 발행분', b.box3_cardCashSupply, b.box3_cardCashVat, '오픈마켓 PG·배달앱·POS 카드/현금영수증 합산'],
      ['[4] 기타(정규영수증 외) 매출', b.box4_otherSupply, b.box4_otherVat, '현금·계좌이체·오픈마켓 기타매출 누락 주의'],
      ['[5] 영세율 매출 (수출 등)', b.box5_zeroRated, 0, '수출실적명세서 등 영세율 첨부서류 제출'],
      ['[10] 매입 세금계산서 수취분', b.box10_purchaseTaxInvoiceSupply, b.box10_purchaseTaxInvoiceVat, '플랫폼 수수료·임대료·사입 세금계산서'],
      ['[14] 그 밖의 공제매입 (카드·현금영수증)', b.box14_otherDeductibleCardSupply, b.box14_otherDeductibleCardVat, '홈택스 등록 사업용 카드·지출증빙 현금영수증'],
      ['[16] 공제받지 못할 매입세액', res.purchases.nonDeductibleGross, b.box16_nonDeductibleVat, '접대비·비영업용 소형승용차·면세 관련 매입 제외'],
      ['[의제매입] 면세 농·축·수산물 공제', res.deemedCredit.recognizedPurchase, res.deemedCredit.credit, res.deemedCredit.note],
      ['[19] 신용카드매출전표 등 발행세액공제', res.sales.cardCashGross, b.box19_cardIssuanceCredit, '개인 10억 이하 1.3% (연 1,000만 한도, 환급 불가)'],
      ['[경감] 전자신고세액공제', 0, res.eFilingCreditApplied, '홈택스 직접 전자신고 시 10,000원 공제'],
      ['[21] 예정고지세액 차감', 0, b.box21_prepaidVat, '10월(또는 7월) 납부한 예정고지세액 자동 차감']
    ];

    rows.forEach(function (r) {
      const tr = el('tr');
      tr.appendChild(el('td', '', r[0]));
      tr.appendChild(el('td', 'num', fmtWon(r[1])));
      tr.appendChild(el('td', 'num', fmtWon(r[2])));
      tr.appendChild(el('td', '', r[3]));
      tbody.appendChild(tr);
    });

    const alertBox = $('calc-alerts');
    clearNode(alertBox);
    res.warnings.forEach(function (w) {
      alertBox.appendChild(el('div', 'alert alert-warn', '⚠ ' + w));
    });
    res.actions.forEach(function (a) {
      alertBox.appendChild(el('div', 'alert alert-ok', '✓ ' + a));
    });
  }

  calcFields.forEach(function (id) {
    const node = $(id);
    if (node) {
      node.addEventListener('input', renderCalc);
      node.addEventListener('change', renderCalc);
    }
  });

  $('preset-seller').addEventListener('click', function () {
    applyCalcInput({
      taxType: 'general',
      industry: 'retail_ecommerce',
      salesTaxInvoiceGross: 5500000,
      salesCardCashReceiptGross: 66000000,
      salesOtherCashGross: 3300000,
      salesZeroRated: 0,
      purchaseTaxInvoiceGross: 44000000,
      purchaseCardCashGross: 5500000,
      purchaseNonDeductibleGross: 440000,
      exemptAgriPurchase: 0,
      prevYearSalesGross: 140000000,
      prepaidEstimatedVat: 800000,
      usedCardCreditFirstHalf: 450000,
      useEFiling: true
    });
  });

  $('preset-cafe').addEventListener('click', function () {
    applyCalcInput({
      taxType: 'general',
      industry: 'restaurant',
      salesTaxInvoiceGross: 0,
      salesCardCashReceiptGross: 55000000,
      salesOtherCashGross: 3300000,
      salesZeroRated: 0,
      purchaseTaxInvoiceGross: 11000000,
      purchaseCardCashGross: 4400000,
      purchaseNonDeductibleGross: 0,
      exemptAgriPurchase: 12000000,
      prevYearSalesGross: 110000000,
      prepaidEstimatedVat: 400000,
      usedCardCreditFirstHalf: 350000,
      useEFiling: true
    });
  });

  $('preset-simplified').addEventListener('click', function () {
    applyCalcInput({
      taxType: 'simplified',
      industry: 'retail_ecommerce',
      salesTaxInvoiceGross: 0,
      salesCardCashReceiptGross: 41000000,
      salesOtherCashGross: 4000000,
      salesZeroRated: 0,
      purchaseTaxInvoiceGross: 24000000,
      purchaseCardCashGross: 3000000,
      purchaseNonDeductibleGross: 0,
      exemptAgriPurchase: 0,
      prevYearSalesGross: 45000000,
      prepaidEstimatedVat: 0,
      usedCardCreditFirstHalf: 0,
      useEFiling: true
    });
  });

  $('btn-print').addEventListener('click', function () { window.print(); });

  $('btn-save-json').addEventListener('click', function () {
    const payload = JSON.stringify(readCalcInput(), null, 2);
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'k-vat-2026-2nd-draft.json';
    a.click();
    URL.revokeObjectURL(url);
  });

  $('btn-load-json').addEventListener('click', function () { $('file-load-json').click(); });
  $('file-load-json').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        applyCalcInput(JSON.parse(String(reader.result || '{}')));
      } catch (e) {
        alert('JSON 형식을 읽을 수 없습니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // --- TAB 2: Multi-channel Seller Aggregator ---
  const DEFAULT_CHANNELS = [
    { name: '네이버 스마트스토어', cardPgGross: 24200000, cashReceiptGross: 3300000, taxInvoiceGross: 0, otherCashGross: 1100000, platformFeeGross: 1650000 },
    { name: '쿠팡 윙 / 로켓그로스', cardPgGross: 18700000, cashReceiptGross: 1100000, taxInvoiceGross: 0, otherCashGross: 550000, platformFeeGross: 2750000 },
    { name: '11번가 / G마켓·옥션', cardPgGross: 5500000, cashReceiptGross: 550000, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 770000 },
    { name: '배달의민족 / 배민1', cardPgGross: 0, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 0 },
    { name: '쿠팡이츠 / 요기요', cardPgGross: 0, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 0 },
    { name: '자사몰 (PG 결제)', cardPgGross: 3300000, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 550000, platformFeeGross: 110000 },
    { name: '오프라인 POS', cardPgGross: 0, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 0 },
    { name: 'B2B 세금계산서 직발행', cardPgGross: 0, cashReceiptGross: 0, taxInvoiceGross: 5500000, otherCashGross: 0, platformFeeGross: 0 }
  ];

  let channelState = DEFAULT_CHANNELS.map(function (c) { return Object.assign({}, c); });

  function renderChannels() {
    const tbody = $('channel-tbody');
    clearNode(tbody);
    const agg = E.aggregateSellerChannels(channelState);

    channelState.forEach(function (ch, idx) {
      const tr = el('tr');
      tr.appendChild(el('td', '', ch.name));
      ['cardPgGross', 'cashReceiptGross', 'taxInvoiceGross', 'otherCashGross', 'platformFeeGross'].forEach(function (field) {
        const td = el('td', 'num');
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0';
        inp.step = '10000';
        inp.value = String(ch[field] || 0);
        inp.addEventListener('change', function () {
          channelState[idx][field] = Math.max(0, Math.round(Number(inp.value) || 0));
          renderChannels();
        });
        td.appendChild(inp);
        tr.appendChild(td);
      });
      tr.appendChild(el('td', 'num', fmtWon(agg.channels[idx].totalSalesGross)));
      tbody.appendChild(tr);
    });

    $('ch-total-sales').textContent = fmtWon(agg.totals.totalSalesGross);
    $('ch-total-card').textContent = fmtWon(agg.mappedForReturn.salesCardCashReceiptGross);
    $('ch-total-other').textContent = fmtWon(agg.mappedForReturn.salesOtherCashGross);
    $('ch-total-fee').textContent = fmtWon(agg.mappedForReturn.purchaseTaxInvoiceGross);

    const alertBox = $('channel-alerts');
    clearNode(alertBox);
    if (agg.warnings.length === 0) {
      alertBox.appendChild(el('div', 'alert alert-ok', '✓ 채널별 중복계상·수수료 누락 경고가 없습니다. 위 버튼으로 1번 탭에 즉시 반영할 수 있습니다.'));
    } else {
      agg.warnings.forEach(function (w) {
        alertBox.appendChild(el('div', 'alert alert-warn', '⚠ ' + w));
      });
    }
  }

  $('btn-apply-channels').addEventListener('click', function () {
    const agg = E.aggregateSellerChannels(channelState);
    $('sales-inv').value = agg.mappedForReturn.salesTaxInvoiceGross;
    $('sales-card').value = agg.mappedForReturn.salesCardCashReceiptGross;
    $('sales-other').value = agg.mappedForReturn.salesOtherCashGross;
    const curPurch = Number($('purch-inv').value) || 0;
    if (curPurch < agg.mappedForReturn.purchaseTaxInvoiceGross) {
      $('purch-inv').value = agg.mappedForReturn.purchaseTaxInvoiceGross;
    }
    renderCalc();
    tabBtns[0].click();
  });

  $('btn-sample-channels').addEventListener('click', function () {
    channelState = DEFAULT_CHANNELS.map(function (c) { return Object.assign({}, c); });
    renderChannels();
  });

  $('btn-clear-channels').addEventListener('click', function () {
    channelState = DEFAULT_CHANNELS.map(function (c) {
      return { name: c.name, cardPgGross: 0, cashReceiptGross: 0, taxInvoiceGross: 0, otherCashGross: 0, platformFeeGross: 0 };
    });
    renderChannels();
  });

  // --- TAB 3: General vs Simplified Simulator ---
  function renderCompare() {
    const res = E.compareGeneralVsSimplified({
      annualSalesGross: Number($('cmp-sales').value) || 0,
      industry: $('cmp-industry').value,
      purchaseRatioPct: Number($('cmp-purchase-ratio').value) || 0,
      cardSharePct: Number($('cmp-card-share').value) || 0
    });

    $('cmp-simp-val').textContent = res.simplified.isSimplifiedExempt
      ? '0원 (납부면제)'
      : fmtWon(res.simplified.finalPayableVat);
    $('cmp-gen-val').textContent = res.general.isRefund
      ? (fmtWon(Math.abs(res.general.finalPayableVat)) + ' 환급')
      : fmtWon(res.general.finalPayableVat);
    $('cmp-be-val').textContent = res.breakevenPurchaseRatioPct + '%';

    const limit = res.industry.realEstateSpecial
      ? E.CONSTANTS.SIMPLIFIED_REAL_ESTATE_THRESHOLD
      : E.CONSTANTS.SIMPLIFIED_THRESHOLD;
    if (res.annualSalesGross >= limit) {
      $('cmp-winner').textContent = '일반전환 필수';
    } else if (res.general.finalPayableVat < res.simplified.finalPayableVat) {
      $('cmp-winner').textContent = '일반과세 유리';
    } else {
      $('cmp-winner').textContent = '간이과세 유리';
    }

    const alertBox = $('cmp-alert');
    clearNode(alertBox);
    alertBox.appendChild(el(
      'div',
      res.annualSalesGross >= limit ? 'alert alert-warn' : 'alert alert-ok',
      res.recommendation
    ));

    const tbody = $('cmp-tbody');
    clearNode(tbody);
    res.bracketTable.forEach(function (row) {
      const tr = el('tr');
      tr.appendChild(el('td', '', (row.annualSalesGross / 10000).toLocaleString('ko-KR') + '만 원'));
      tr.appendChild(el('td', 'num', row.simplifiedExempt ? '0원 (면제)' : fmtWon(row.simplifiedVat)));
      tr.appendChild(el('td', 'num', row.generalVat < 0 ? (fmtWon(Math.abs(row.generalVat)) + ' 환급') : fmtWon(row.generalVat)));
      const tdBadge = el('td');
      const cls = row.exceedsSimplifiedLimit ? 'pill pill-warn' : (row.betterOption === '일반 유리' ? 'pill pill-ok' : 'pill pill-ok');
      tdBadge.appendChild(el('span', cls, row.betterOption));
      tr.appendChild(tdBadge);
      tbody.appendChild(tr);
    });
  }

  ['cmp-sales', 'cmp-industry', 'cmp-purchase-ratio', 'cmp-card-share'].forEach(function (id) {
    $(id).addEventListener('input', renderCompare);
    $(id).addEventListener('change', renderCompare);
  });

  // --- TAB 4: Bulk CSV & Penalty ---
  const SAMPLE_CSV = [
    '구분,증빙유형,거래처,품목메모,공급대가',
    '매출,신용카드,스마트스토어,2026 하반기 의류 판매,33000000',
    '매출,현금영수증,쿠팡윙,로켓그로스 정산,11000000',
    '매입,세금계산서,동대문도매,상품 사입 원가,19800000',
    '매입,세금계산서,네이버파이낸셜,스마트스토어 판매수수료,1650000',
    '매입,신용카드,한우명가,거래처 접대 식대,440000',
    '매입,신용카드,SK주유소,비영업용 승용차 주유,220000',
    '매입,신용카드,코레일,지방 출장 KTX 승차권,110000',
    '매입,현금영수증,우체국택배,배송 박스 및 택배비,1320000'
  ].join('\n');

  let lastCsvResult = null;

  function renderCsv() {
    const res = E.analyzeVatCsv($('csv-input').value);
    lastCsvResult = res;
    const s = res.summary;
    $('csv-sales-vat').textContent = fmtWon(s.salesVat);
    $('csv-ded-vat').textContent = fmtWon(s.deductiblePurchaseVat);
    $('csv-nonded-vat').textContent = s.flaggedCount + '건 / ' + fmtWon(s.nonDeductiblePurchaseVat);
    $('csv-est-vat').textContent = fmtWon(s.estimatedGeneralVat);

    const tbody = $('csv-tbody');
    clearNode(tbody);
    res.rows.forEach(function (row) {
      const tr = el('tr');
      tr.appendChild(el('td', '', row.kind));
      tr.appendChild(el('td', '', row.evidence));
      tr.appendChild(el('td', '', row.partner));
      tr.appendChild(el('td', '', row.memo));
      tr.appendChild(el('td', 'num', fmtWon(row.gross)));
      tr.appendChild(el('td', 'num', fmtWon(row.vat)));
      const tdStatus = el('td');
      const pillCls = row.kind === '매출' ? 'pill pill-ok' : (row.deductible ? 'pill pill-ok' : 'pill pill-danger');
      tdStatus.appendChild(el('span', pillCls, row.statusLabel));
      tdStatus.appendChild(document.createTextNode(' ' + row.reason));
      tr.appendChild(tdStatus);
      tbody.appendChild(tr);
    });
  }

  $('btn-run-csv').addEventListener('click', renderCsv);
  $('btn-sample-csv').addEventListener('click', function () {
    $('csv-input').value = SAMPLE_CSV;
    renderCsv();
  });

  $('btn-upload-csv').addEventListener('click', function () { $('file-upload-csv').click(); });
  $('file-upload-csv').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      $('csv-input').value = String(reader.result || '');
      renderCsv();
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btn-export-csv').addEventListener('click', function () {
    if (!lastCsvResult || lastCsvResult.rows.length === 0) return;
    const lines = ['구분,증빙유형,거래처,품목메모,공급대가,공급가액,부가세,판정,사유'];
    lastCsvResult.rows.forEach(function (r) {
      lines.push([
        r.kind, r.evidence, r.partner, r.memo,
        r.gross, r.supply, r.vat, r.statusLabel, r.reason
      ].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'k-vat-2026-2nd-verified.csv';
    a.click();
    URL.revokeObjectURL(url);
  });

  function renderPenalty() {
    const res = E.calculateVatPenalty({
      penaltyType: $('pen-type').value,
      unpaidTax: Number($('pen-tax').value) || 0,
      delayDays: Number($('pen-days').value) || 0
    });
    const box = $('pen-result');
    clearNode(box);
    box.appendChild(el(
      'div',
      'alert alert-danger',
      '예상 총 가산세: ' + fmtWon(res.totalPenalty) +
      ' (신고가산세 ' + fmtWon(res.reportPenalty) + ' [' + res.reductionLabel + '] + 납부지연가산세 ' + fmtWon(res.latePaymentPenalty) + ')'
    ));
    box.appendChild(el(
      'div',
      'alert alert-warn',
      '본세 포함 최종 납부총액: ' + fmtWon(res.totalDue) + ' (일 0.022% 가산세는 매일 누적되므로 하루라도 빨리 신고·납부하세요)'
    ));
  }

  ['pen-type', 'pen-tax', 'pen-days'].forEach(function (id) {
    $(id).addEventListener('input', renderPenalty);
    $(id).addEventListener('change', renderPenalty);
  });

  // Initial render
  $('csv-input').value = SAMPLE_CSV;
  renderCalc();
  renderChannels();
  renderCompare();
  renderCsv();
  renderPenalty();
})();
