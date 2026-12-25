/**
 * K-Commercial Lease & Key-Money Pro v1.0 — XSS-Safe Pure DOM Controller
 */
(function () {
  'use strict';

  const E = window.KCommercialLeaseEngine;
  if (!E) return;

  const FIELD_IDS = [
    'region', 'deposit', 'monthlyRent', 'proposedDeposit', 'proposedMonthlyRent',
    'bokBaseRatePct', 'usedYears', 'contractEndDate',
    'floorKeyMoney', 'facilityKeyMoney', 'businessKeyMoney', 'appraisalKeyMoney',
    'isComprehensiveTransfer', 'interiorCost', 'interiorUsedMonths', 'areaPyeong',
    'maintenanceFee', 'monthlyRevenue', 'brokerageRatePct', 'deemedInterestRatePct',
    'brokerVatApplicable', 'tenantPaysDeemedVat',
    'landlordName', 'tenantName', 'propertyAddress',
  ];

  const CHECKBOX_IDS = new Set([
    'isComprehensiveTransfer', 'brokerVatApplicable', 'tenantPaysDeemedVat',
  ]);

  const TEXT_IDS = new Set([
    'region', 'contractEndDate', 'landlordName', 'tenantName', 'propertyAddress',
  ]);

  let currentSim = null;
  let activePresetId = 'seoul_cafe';

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function won(n) {
    return Number(n || 0).toLocaleString('ko-KR') + '원';
  }

  function readInputState() {
    const state = {};
    for (const id of FIELD_IDS) {
      const node = document.getElementById(id);
      if (!node) continue;
      if (CHECKBOX_IDS.has(id)) {
        state[id] = Boolean(node.checked);
      } else if (TEXT_IDS.has(id)) {
        state[id] = node.value;
      } else {
        state[id] = Number(node.value || 0);
      }
    }
    return state;
  }

  function writeInputState(preset) {
    for (const id of FIELD_IDS) {
      const node = document.getElementById(id);
      if (!node || preset[id] === undefined) continue;
      if (CHECKBOX_IDS.has(id)) {
        node.checked = Boolean(preset[id]);
      } else {
        node.value = String(preset[id]);
      }
    }
  }

  function renderResultRows(container, rows) {
    const frag = document.createDocumentFragment();
    for (const r of rows) {
      const row = el('div', 'result-row');
      row.appendChild(el('span', 'result-key', r.label));
      row.appendChild(el('span', 'result-val ' + (r.tone || ''), r.value));
      frag.appendChild(row);
    }
    container.replaceChildren(frag);
  }

  function renderKpis(sim) {
    const p = sim.protection;
    const k = sim.keyMoney;
    const c = sim.costs;
    const grid = document.getElementById('kpiGrid');
    const items = [
      {
        label: '현재 환산보증금 (' + p.region.label.split('(')[0].trim() + ')',
        value: won(p.conversionDeposit),
        sub: p.isWithinCap
          ? '법정 상한(' + won(p.conversionCap) + ') 이내 · 5% 상한 적용'
          : '법정 상한 초과 (+' + won(p.capGap) + ') · 10년 갱신권/권리금은 유지',
        tone: p.isWithinCap ? 'kpi-safe' : 'kpi-warn',
      },
      {
        label: '갱신 제안 인상률 판정',
        value: p.effectiveIncreasePct + '%',
        sub: p.exceeds5PctCap
          ? '법정 5% 초과! 월 ' + won(p.monthlyExcessOverCap) + ' 감액 조정 가능'
          : (p.isWithinCap ? '법정 5% 상한 이내 적정' : '환산보증금 초과 (당사자 협의)'),
        tone: p.exceeds5PctCap ? 'kpi-danger' : 'kpi-safe',
      },
      {
        label: '권리금 양도 실수령 (8.8% 원천징수 후)',
        value: won(k.netSellerProceedsAfterWithholding),
        sub: '총 ' + won(k.totalKeyMoney) + ' · 세금 ' + won(k.totalWithholdingTax) + (k.isComprehensiveTransfer ? ' · 부가세 면제' : ' · 부가세 ' + won(k.vatAmount)),
        tone: 'kpi-info',
      },
      {
        label: '월 고정비 부담률 (Rent-to-Sales)',
        value: c.rentToSalesPct + '%',
        sub: '월 ' + won(c.monthlyFixedExVat) + ' (부가세 포함 ' + won(c.monthlyFixedIncVat) + ') · ' + c.rentBurdenGrade,
        tone: c.rentBurdenLevel === 'danger' ? 'kpi-danger' : (c.rentBurdenLevel === 'warn' ? 'kpi-warn' : 'kpi-safe'),
      },
    ];

    const frag = document.createDocumentFragment();
    for (const item of items) {
      const card = el('div', 'kpi-card ' + item.tone);
      card.appendChild(el('div', 'kpi-label', item.label));
      card.appendChild(el('div', 'kpi-value', item.value));
      card.appendChild(el('div', 'kpi-sub', item.sub));
      frag.appendChild(card);
    }
    grid.replaceChildren(frag);
  }

  function renderProtectionTab(sim) {
    const p = sim.protection;
    renderResultRows(document.getElementById('protectionSummary'), [
      { label: '현재 환산보증금 (보증금 + 월세×100)', value: won(p.conversionDeposit), tone: p.isWithinCap ? 'safe' : 'warn' },
      { label: '지역 법정 환산보증금 상한', value: won(p.conversionCap), tone: 'info' },
      { label: '법정 보증금↔월세 전환율 상한', value: '연 ' + p.statutoryConversionRatePct + '% (min 12%, 기준금리×4.5)', tone: 'info' },
      { label: '기존 보증금 유지 시 5% 최대 월세', value: won(p.maxRentAt5Pct), tone: 'safe' },
      { label: '제안 보증금 기준 5% 상한 최대 월세', value: won(p.maxRentGivenProposedDeposit), tone: p.exceeds5PctCap ? 'danger' : 'safe' },
      { label: '임대인 제안 대비 연간 초과 부담액', value: p.exceeds5PctCap ? won(p.annualExcessOverCap) + ' 초과' : '초과 없음 (0원)', tone: p.exceeds5PctCap ? 'danger' : 'safe' },
      { label: '10년 계약갱신요구권 잔여 기간', value: p.hasRenewalRight ? p.remainingRenewalYears + '년 남음' : '10년 만료 (신규 협의 필요)', tone: p.hasRenewalRight ? 'safe' : 'warn' },
      { label: '갱신요구 통지 법정 기간 (만료 6~1개월 전)', value: (p.renewalNoticeStart || '-') + ' ~ ' + (p.renewalNoticeEnd || '-'), tone: 'info' },
      { label: '소액임차인 최우선변제 가능액', value: p.isSmallTenant ? won(p.topPriorityAmount) + ' (해당)' : '해당 없음 (기준 ' + won(p.smallTenantDepositCap) + ' 이하)', tone: p.isSmallTenant ? 'safe' : '' },
    ]);

    const matrix = document.getElementById('protectionMatrix');
    const pills = [
      { label: '10년 계약갱신요구권', yes: p.protections.tenYearRenewal },
      { label: '권리금 회수기회 보호', yes: p.protections.keyMoneyProtection },
      { label: '대항력 (인도+사업자등록)', yes: p.protections.opposingPower },
      { label: '3기 차임연체 해지 기준', yes: p.protections.threeMonthArrearsRule },
      { label: '5% 차임·보증금 증액 상한', yes: p.protections.fivePercentRentCap },
      { label: '법정 월차임 전환율 제한', yes: p.protections.statutoryConversionRate },
      { label: '확정일자 우선변제권', yes: p.protections.priorityRepayment },
      { label: '소액임차인 최우선변제권', yes: p.protections.topPriorityRepayment },
    ];
    const frag = document.createDocumentFragment();
    for (const item of pills) {
      const tag = el('div', 'pill ' + (item.yes ? 'pill-yes' : 'pill-no'), (item.yes ? '✓ 적용: ' : '✕ 미적용: ') + item.label);
      frag.appendChild(tag);
    }
    matrix.replaceChildren(frag);
  }

  function renderKeyMoneyTab(sim) {
    const k = sim.keyMoney;
    renderResultRows(document.getElementById('keyMoneySummary'), [
      { label: '총 권리금 (바닥+시설+영업)', value: won(k.totalKeyMoney), tone: 'info' },
      { label: '법정 필요경비 공제 (60%)', value: won(k.deemedExpense60) },
      { label: '기타소득금액 (과세표준 40%)', value: won(k.otherIncomeAmount) },
      { label: '원천징수 세액 (소득세 8% + 지방세 0.8% = 8.8%)', value: won(k.totalWithholdingTax), tone: 'warn' },
      { label: '양도인 실수령액 (원천징수 차감 후)', value: won(k.netSellerProceedsAfterWithholding), tone: 'safe' },
      { label: '권리금 부가가치세 (10%)', value: k.isComprehensiveTransfer ? '0원 (포괄양수도 면제)' : won(k.vatAmount), tone: k.isComprehensiveTransfer ? 'safe' : 'warn' },
      { label: '임대인 방해 시 손해배상 청구 상한', value: won(k.damagesClaimCap), tone: 'info' },
      { label: '인테리어 월 감가상각액 (5년 정액법)', value: won(k.monthlyDepreciation) + ' / 월' },
      { label: '인테리어 미상각 잔액 (중도 폐업·양도 시 비용처리)', value: won(k.remainingBookValue), tone: 'safe' },
      { label: '희망리턴패키지 점포철거비 지원 (전용 평당 20만)', value: won(k.demolitionSupportBase400) + ' (확대한도 시 ' + won(k.demolitionSupportExpanded600) + ')', tone: 'info' },
    ]);

    const note = document.getElementById('keyMoneyNote');
    note.textContent = k.requiresComprehensiveTaxFiling
      ? '주의: 권리금 기타소득금액(' + won(k.otherIncomeAmount) + ')이 연 300만 원을 초과하므로, 양수인이 8.8% 원천징수한 뒤 양도인은 다음해 5월 종합소득세 확정신고 시 다른 소득과 합산 신고해야 합니다.'
      : '안내: 권리금 기타소득금액(' + won(k.otherIncomeAmount) + ')이 연 300만 원 이하이므로 8.8% 원천징수로 분리과세 종결을 선택할 수 있습니다.';
  }

  function renderCostsTab(sim) {
    const c = sim.costs;
    renderResultRows(document.getElementById('costsSummary'), [
      { label: '중개보수 산정 거래금액' + (c.isUnder50M ? ' (5천만 미만 ×70 적용)' : ' (보증금+월세×100)'), value: won(c.brokerageDealAmount), tone: 'info' },
      { label: '법정 중개보수 최대 상한 (0.9%)', value: won(c.maxStatutoryBrokerageFee) },
      { label: '협의 중개보수 (' + c.brokerageRatePct + '%) + 부가세', value: won(c.totalBrokeragePayable) + ' (부가세 ' + won(c.brokerageVat) + ')', tone: 'warn' },
      { label: '연간 보증금 간주임대료 (이자율 ' + c.deemedInterestRatePct + '%)', value: won(c.annualDeemedRent) },
      { label: '보증금 간주임대료 부가가치세 (연 / 반기 / 월)', value: won(c.annualDeemedVat) + ' / ' + won(c.halfYearDeemedVat) + ' / ' + won(c.monthlyDeemedVat), tone: c.tenantPaysDeemedVat ? 'warn' : 'safe' },
      { label: '월 점포 고정비 (월세+관리비 공급가액)', value: won(c.monthlyFixedExVat), tone: 'info' },
      { label: '월 점포 고정비 (부가세·특약 포함 실지출)', value: won(c.monthlyFixedIncVat), tone: 'warn' },
      { label: '매출 대비 임대료 부담률 진단', value: c.rentToSalesPct + '% — ' + c.rentBurdenGrade, tone: c.rentBurdenLevel === 'danger' ? 'danger' : (c.rentBurdenLevel === 'warn' ? 'warn' : 'safe') },
      { label: '1년 / 2년 누적 고정비 (부가세 포함)', value: won(c.cost1YIncVat) + ' / ' + won(c.cost2YIncVat) },
      { label: '5년(60개월) 누적 고정비 (부가세 포함)', value: won(c.cost5YIncVat), tone: 'danger' },
    ]);
  }

  function renderDocPreview() {
    if (!currentSim) return;
    const docType = document.getElementById('docType').value;
    const text = E.generateNoticeDocument(
      docType,
      currentSim.input,
      currentSim.protection,
      currentSim.keyMoney,
      currentSim.costs
    );
    document.getElementById('docPreview').textContent = text;
  }

  function recalculate() {
    const input = readInputState();
    currentSim = E.runFullSimulation(input);
    renderKpis(currentSim);
    renderProtectionTab(currentSim);
    renderKeyMoneyTab(currentSim);
    renderCostsTab(currentSim);
    renderDocPreview();
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function initPresets() {
    const holder = document.getElementById('presetButtons');
    const frag = document.createDocumentFragment();
    Object.keys(E.PRESETS).forEach((key) => {
      const preset = E.PRESETS[key];
      const btn = el('button', 'preset-btn' + (key === activePresetId ? ' active' : ''), preset.label);
      btn.type = 'button';
      btn.dataset.preset = key;
      btn.addEventListener('click', () => {
        activePresetId = key;
        writeInputState(preset);
        holder.querySelectorAll('.preset-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.preset === key);
        });
        recalculate();
      });
      frag.appendChild(btn);
    });
    holder.replaceChildren(frag);
  }

  function initTabs() {
    const buttons = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('.tab-panel');
    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        buttons.forEach((b) => {
          const isActive = b.dataset.tab === target;
          b.classList.toggle('active', isActive);
          b.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        panels.forEach((p) => p.classList.toggle('active', p.id === target));
      });
    });
  }

  function init() {
    initPresets();
    initTabs();
    writeInputState(E.PRESETS[activePresetId]);

    for (const id of FIELD_IDS) {
      const node = document.getElementById(id);
      if (!node) continue;
      node.addEventListener('input', recalculate);
      node.addEventListener('change', recalculate);
    }

    document.getElementById('docType').addEventListener('change', renderDocPreview);

    document.getElementById('btnCopyDoc').addEventListener('click', async () => {
      const txt = document.getElementById('docPreview').textContent || '';
      const status = document.getElementById('copyStatus');
      try {
        await navigator.clipboard.writeText(txt);
        status.textContent = '클립보드에 복사되었습니다.';
      } catch (_) {
        status.textContent = '자동 복사 권한이 제한되어 본문을 직접 선택해 복사해 주세요.';
      }
      setTimeout(() => { status.textContent = ''; }, 3000);
    });

    document.getElementById('btnExportCsv').addEventListener('click', () => {
      if (!currentSim) return;
      downloadFile('k-commercial-lease-report-2026.csv', E.buildSummaryCsv(currentSim), 'text/csv;charset=utf-8;');
    });

    document.getElementById('btnExportJson').addEventListener('click', () => {
      if (!currentSim) return;
      downloadFile('k-commercial-lease-report-2026.json', JSON.stringify(currentSim, null, 2), 'application/json;charset=utf-8;');
    });

    document.getElementById('btnPrint').addEventListener('click', () => window.print());

    recalculate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
