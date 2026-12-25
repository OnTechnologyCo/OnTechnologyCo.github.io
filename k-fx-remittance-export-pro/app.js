import {
  CURRENCIES,
  PLATFORM_PROFILES,
  compareRemittanceChannels,
  calculatePlatformSettlement,
  calculateExportZeroRatedVat,
  buildFxLedgerAndCsv,
} from './engine.js';

const fmtKrw = (n) => `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`;
const fmtNum = (n, d = 2) => Number(n || 0).toLocaleString('ko-KR', { minimumFractionDigits: d, maximumFractionDigits: d });

let remDirection = 'receive';
let ledgerEntries = [
  { date: '2026-10-21', source: 'Google AdSense (YouTube)', currency: 'USD', foreignAmount: 1650, feeForeign: 10, fxRate: 1442, zeroRated: true },
  { date: '2026-11-05', source: 'Apple App Store', currency: 'USD', foreignAmount: 2100, feeForeign: 0, fxRate: 1455, zeroRated: true },
  { date: '2026-11-21', source: 'Google AdSense (YouTube)', currency: 'USD', foreignAmount: 1820, feeForeign: 10, fxRate: 1460, zeroRated: true },
  { date: '2026-12-10', source: 'US SaaS B2B Invoice #2026-12', currency: 'USD', foreignAmount: 3500, feeForeign: 15, fxRate: 1450, zeroRated: true },
];

// Tabs
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
  });
});

// --- TAB 1: Remittance ---
const remCurrencyEl = document.getElementById('rem-currency');
const remAmountEl = document.getElementById('rem-amount');
const remRateEl = document.getElementById('rem-rate');
const remAnnualEl = document.getElementById('rem-annual');
const remSpreadEl = document.getElementById('rem-spread');

function renderRemittance() {
  const res = compareRemittanceChannels({
    direction: remDirection,
    currency: remCurrencyEl.value,
    foreignAmount: Number(remAmountEl.value),
    baseRate: Number(remRateEl.value),
    usdRate: CURRENCIES.USD.defaultRate,
    annualCount: Number(remAnnualEl.value),
    customSpreadPct: Number(remSpreadEl.value),
  });

  document.getElementById('kpi-best-label').textContent =
    remDirection === 'receive' ? '최적 채널 실수령액 (1위)' : '최적 채널 총 송금비용 (1위)';
  document.getElementById('th-net-krw').textContent =
    remDirection === 'receive' ? '최종 실수령(KRW)' : '총 필요원화(KRW)';

  document.getElementById('kpi-best-val').textContent = fmtKrw(res.best.netKrw);
  document.getElementById('kpi-best-sub').textContent = `${res.best.name} (실효 수수료 ${res.best.effectiveFeePct}%)`;
  document.getElementById('kpi-diff-val').textContent = fmtKrw(res.bestVsWorstDiffKrw);
  document.getElementById('kpi-diff-sub').textContent = `최하위(${res.worst.category}) 대비 1회 절감`;
  document.getElementById('kpi-annual-val').textContent = fmtKrw(res.annualSavingsKrw);
  document.getElementById('kpi-annual-sub').textContent = `연 ${res.annualCount}회 반복 기준 절감액`;

  const maxFee = Math.max(...res.results.map((r) => r.totalFeeKrw), 1);
  const tbody = document.getElementById('rem-tbody');
  tbody.innerHTML = res.results
    .map((r, idx) => {
      const cls = idx === 0 ? 'best-row' : idx === res.results.length - 1 ? 'worst-row' : '';
      const pctBar = Math.max(4, Math.min(100, (1 - r.totalFeeKrw / (maxFee * 1.15)) * 100));
      return `<tr class="${cls}">
        <td>
          <div><span class="rank-pill ${idx === 0 ? 'rank-1' : 'rank-other'}">${idx + 1}위</span><strong>${r.name}</strong></div>
          <div style="font-size:0.76rem;color:#94a3b8;margin-top:2px;">${r.note}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${pctBar.toFixed(1)}%"></div></div>
        </td>
        <td>${fmtKrw(r.fxSpreadKrw)}<div style="font-size:0.75rem;color:#94a3b8;">(${r.effectiveSpreadPct}%)</div></td>
        <td>${fmtKrw(r.fixedAndIntermediaryKrw + r.pctFeeKrw)}</td>
        <td><strong>${fmtKrw(r.totalFeeKrw)}</strong><div style="font-size:0.75rem;color:#94a3b8;">(${r.effectiveFeePct}%)</div></td>
        <td><strong style="font-size:0.98rem;">${fmtKrw(r.netKrw)}</strong><div style="font-size:0.75rem;color:#94a3b8;">실효 ${fmtNum(r.effectiveRate, 2)}원</div></td>
      </tr>`;
    })
    .join('');
}

document.getElementById('dir-receive').addEventListener('click', () => {
  remDirection = 'receive';
  document.getElementById('dir-receive').classList.add('active');
  document.getElementById('dir-send').classList.remove('active');
  renderRemittance();
});
document.getElementById('dir-send').addEventListener('click', () => {
  remDirection = 'send';
  document.getElementById('dir-send').classList.add('active');
  document.getElementById('dir-receive').classList.remove('active');
  renderRemittance();
});
remCurrencyEl.addEventListener('change', () => {
  const c = CURRENCIES[remCurrencyEl.value];
  if (c) {
    remRateEl.value = c.defaultRate;
    remSpreadEl.value = c.bankSpreadPct;
  }
  renderRemittance();
});
[remAmountEl, remRateEl, remAnnualEl, remSpreadEl].forEach((el) => el.addEventListener('input', renderRemittance));

const REM_PRESETS = {
  adsense: { dir: 'receive', curr: 'USD', amt: 1500, annual: 12 },
  freelance: { dir: 'receive', curr: 'USD', amt: 5000, annual: 12 },
  tuition: { dir: 'send', curr: 'USD', amt: 3000, annual: 4 },
  jpy: { dir: 'send', curr: 'JPY', amt: 500000, annual: 6 },
  eur: { dir: 'receive', curr: 'EUR', amt: 2500, annual: 12 },
};
document.querySelectorAll('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = REM_PRESETS[btn.dataset.preset];
    if (!p) return;
    remDirection = p.dir;
    document.getElementById('dir-receive').classList.toggle('active', p.dir === 'receive');
    document.getElementById('dir-send').classList.toggle('active', p.dir === 'send');
    remCurrencyEl.value = p.curr;
    remRateEl.value = CURRENCIES[p.curr].defaultRate;
    remSpreadEl.value = CURRENCIES[p.curr].bankSpreadPct;
    remAmountEl.value = p.amt;
    remAnnualEl.value = p.annual;
    renderRemittance();
  });
});

// --- TAB 2: Platform Settlement ---
const platIdEl = document.getElementById('plat-id');
const platGrossEl = document.getElementById('plat-gross');
const platUsShareEl = document.getElementById('plat-us-share');
const platW8benEl = document.getElementById('plat-w8ben');
const platFeePctEl = document.getElementById('plat-fee-pct');
const platDepRateEl = document.getElementById('plat-dep-rate');
const platConvRateEl = document.getElementById('plat-conv-rate');
const platWireEl = document.getElementById('plat-wire');

function renderPlatform() {
  const res = calculatePlatformSettlement({
    platformId: platIdEl.value,
    grossForeign: Number(platGrossEl.value),
    usSharePct: Number(platUsShareEl.value),
    hasW8ben: platW8benEl.value === 'yes',
    receiveFeePct: Number(platFeePctEl.value),
    wireFeeForeign: Number(platWireEl.value),
    depositRate: Number(platDepRateEl.value),
    convertRate: Number(platConvRateEl.value),
  });

  document.getElementById('plat-net-krw').textContent = fmtKrw(res.netKrwAtConvert);
  document.getElementById('plat-net-usd').textContent = `순 외화 $${fmtNum(res.netForeign)} (총 공제율 ${res.totalDeductionPct}%)`;
  document.getElementById('plat-w8ben-save').textContent = fmtKrw(res.w8benSavingsKrw);
  document.getElementById('plat-w8ben-sub').textContent =
    res.hasW8ben ? `W-8BEN 제출로 $${fmtNum(res.w8benSavingsForeign)} 절세 중` : `미제출 손실! 제출 시 $${fmtNum(res.w8benSavingsForeign)} 즉시 절감`;

  const sign = res.fxGainLossKrw >= 0 ? '+' : '';
  document.getElementById('plat-fx-gain').textContent = `${sign}${fmtKrw(res.fxGainLossKrw)}`;
  document.getElementById('plat-tax-basis').textContent = `종소세 신고기준(입금일): ${fmtKrw(res.taxReportableKrw)}`;

  const rows = [
    ['1. 플랫폼 총 매출', `$${fmtNum(res.grossForeign)}`, fmtKrw(res.grossKrwAtDeposit), '입금일 기준환율 환산'],
    ['2. 플랫폼 수수료 (-)', `-$${fmtNum(res.platformFeeForeign)}`, `-${fmtKrw(res.platformFeeForeign * res.depositRate)}`, res.platformName],
    ['3. 미국 원천징수세 (-)', `-$${fmtNum(res.withholdingTaxForeign)}`, `-${fmtKrw(res.withholdingTaxForeign * res.depositRate)}`, res.hasW8ben ? 'W-8BEN 조세조약 적용' : 'W-8BEN 미제출 패널티'],
    ['4. 외화수취·중개·환전 수수료 (-)', `-$${fmtNum(res.fxAndWireFeeForeign)}`, `-${fmtKrw(res.fxAndWireFeeForeign * res.depositRate)}`, '은행/핀테크 수취비용'],
    ['5. 입금일 기준 실수령액', `$${fmtNum(res.netForeign)}`, fmtKrw(res.netKrwAtDeposit), `환율 ${res.depositRate}원 기준`],
    ['6. 환전일 적용 최종 실수령액', `$${fmtNum(res.netForeign)}`, fmtKrw(res.netKrwAtConvert), `환차손익 ${sign}${fmtKrw(res.fxGainLossKrw)}`],
  ];

  document.getElementById('plat-tbody').innerHTML = rows
    .map((r, i) => `<tr class="${i === 5 ? 'best-row' : ''}"><td><strong>${r[0]}</strong></td><td>${r[1]}</td><td><strong>${r[2]}</strong></td><td style="color:#94a3b8;">${r[3]}</td></tr>`)
    .join('');

  document.getElementById('plat-note-box').innerHTML = `<strong>플랫폼 세무 포인트:</strong> ${res.platformNote}`;
}

platIdEl.addEventListener('change', () => {
  const prof = PLATFORM_PROFILES[platIdEl.value];
  if (prof) platUsShareEl.value = prof.defaultUsSharePct;
  renderPlatform();
});
[platGrossEl, platUsShareEl, platW8benEl, platFeePctEl, platDepRateEl, platConvRateEl, platWireEl].forEach((el) =>
  el.addEventListener('input', renderPlatform)
);

// --- TAB 3: Export Zero-Rated VAT ---
const vatExportEl = document.getElementById('vat-export');
const vatDomesticEl = document.getElementById('vat-domestic');
const vatPurchaseEl = document.getElementById('vat-purchase');
const vatIndustryEl = document.getElementById('vat-industry');

function renderVat() {
  const res = calculateExportZeroRatedVat({
    zeroRatedExportKrw: Number(vatExportEl.value),
    domesticSalesKrw: Number(vatDomesticEl.value),
    deductiblePurchasesKrw: Number(vatPurchaseEl.value),
    simplifiedIndustryRatePct: Number(vatIndustryEl.value),
    isEarlyRefund: true,
  });

  if (res.generalRefundKrw > 0) {
    document.getElementById('vat-gen-val').textContent = `+${fmtKrw(res.generalRefundKrw)} 환급`;
    document.getElementById('vat-gen-sub').textContent = res.earlyRefundEligible
      ? '영세율 조기환급 대상 (신고 후 15일 내 입금)'
      : '일반 환급 대상 (신고 후 30일 내 입금)';
  } else {
    document.getElementById('vat-gen-val').textContent = `${fmtKrw(res.generalPayableKrw)} 납부`;
    document.getElementById('vat-gen-sub').textContent = '국내 매출세액이 매입세액보다 큼';
  }

  document.getElementById('vat-rec-val').textContent = res.recommendedType;
  document.getElementById('vat-rec-sub').textContent =
    res.generalAdvantageKrw >= 0
      ? `일반과세자가 연 ${fmtKrw(res.generalAdvantageKrw)} 유리`
      : `간이과세자가 연 ${fmtKrw(Math.abs(res.generalAdvantageKrw))} 유리`;

  document.getElementById('vat-simp-val').textContent = res.simplifiedExempt
    ? '0원 (납부면제)'
    : `${fmtKrw(res.simplifiedPayableKrw)} 납부`;

  document.getElementById('vat-tbody').innerHTML = `
    <tr><td>총 매출액 (수출 비중 ${res.exportSharePct}%)</td><td>${fmtKrw(res.totalSalesKrw)}</td><td>${fmtKrw(res.totalSalesKrw)}</td></tr>
    <tr><td>수출 영세율 매출세액 (0%)</td><td>0원</td><td>0원</td></tr>
    <tr><td>국내 매출세액</td><td>${fmtKrw(res.generalOutputVatKrw)} (10%)</td><td>${res.simplifiedExempt ? '0원 (4,800만 미만 면제)' : fmtKrw(res.simplifiedPayableKrw)}</td></tr>
    <tr><td>국내 매입세액 공제/환급</td><td style="color:#4ade80;">-${fmtKrw(res.generalInputVatKrw)} (100% 공제·환급)</td><td style="color:#fca5a5;">환급 불가 (최대 0.5% 공제만)</td></tr>
    <tr class="best-row"><td><strong>최종 부가세 현금흐름</strong></td><td><strong>${res.generalRefundKrw > 0 ? '+' + fmtKrw(res.generalRefundKrw) + ' 환급' : '-' + fmtKrw(res.generalPayableKrw) + ' 납부'}</strong></td><td><strong>${res.simplifiedPayableKrw === 0 ? '0원' : '-' + fmtKrw(res.simplifiedPayableKrw) + ' 납부'}</strong></td></tr>
  `;

  document.getElementById('vat-tip-box').innerHTML =
    `<strong>과세유형 전환 손익분기점:</strong> 현재 국내 매출(${fmtKrw(res.domesticSalesKrw)}) 기준, 공제 가능한 국내 매입액이 <strong>${fmtKrw(res.breakEvenPurchaseKrw)}</strong>을 초과하면 <strong>일반과세자(간이과세 포기 포함)</strong>로 전환해 영세율 매입세액 10% 전액 환급을 받는 것이 유리합니다.`;
}

[vatExportEl, vatDomesticEl, vatPurchaseEl, vatIndustryEl].forEach((el) => el.addEventListener('input', renderVat));
const VAT_PRESETS = {
  youtuber: { exp: 60000000, dom: 5000000, pur: 15000000, ind: 30 },
  saas: { exp: 120000000, dom: 0, pur: 32000000, ind: 30 },
  hybrid: { exp: 15000000, dom: 30000000, pur: 4000000, ind: 30 },
};
document.querySelectorAll('[data-vat-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = VAT_PRESETS[btn.dataset.vatPreset];
    if (!p) return;
    vatExportEl.value = p.exp;
    vatDomesticEl.value = p.dom;
    vatPurchaseEl.value = p.pur;
    vatIndustryEl.value = p.ind;
    renderVat();
  });
});

// --- TAB 4: FX Deposit Ledger & CSV/JSON ---
function renderLedger() {
  const ledger = buildFxLedgerAndCsv(ledgerEntries);
  document.getElementById('led-gross-krw').textContent = fmtKrw(ledger.totals.grossKrw);
  document.getElementById('led-count-sub').textContent = `총 ${ledger.rows.length}건 (영세율 ${fmtKrw(ledger.totals.zeroRatedKrw)})`;
  document.getElementById('led-fee-krw').textContent = fmtKrw(ledger.totals.feeKrw);
  document.getElementById('led-net-krw').textContent = fmtKrw(ledger.totals.netKrw);

  const tbody = document.getElementById('ledger-tbody');
  tbody.innerHTML = ledgerEntries
    .map((e, i) => {
      const row = ledger.rows[i];
      return `<tr>
        <td><input type="date" value="${e.date}" data-idx="${i}" data-field="date" style="width:130px;background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px 6px;" /></td>
        <td><input type="text" value="${e.source.replace(/"/g, '&quot;')}" data-idx="${i}" data-field="source" style="width:185px;background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px 6px;" /></td>
        <td>
          <select data-idx="${i}" data-field="currency" style="background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px;">
            ${Object.keys(CURRENCIES).map((c) => `<option value="${c}" ${e.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </td>
        <td><input type="number" value="${e.foreignAmount}" data-idx="${i}" data-field="foreignAmount" step="any" style="width:92px;background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px 6px;text-align:right;" /></td>
        <td><input type="number" value="${e.feeForeign}" data-idx="${i}" data-field="feeForeign" step="any" style="width:72px;background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px 6px;text-align:right;" /></td>
        <td><input type="number" value="${e.fxRate}" data-idx="${i}" data-field="fxRate" step="0.01" style="width:86px;background:#0f172a;color:#f1f5f9;border:1px solid #263449;border-radius:6px;padding:4px 6px;text-align:right;" /></td>
        <td><strong>${fmtKrw(row.grossKrw)}</strong></td>
        <td><input type="checkbox" ${e.zeroRated ? 'checked' : ''} data-idx="${i}" data-field="zeroRated" /></td>
        <td class="no-print"><button class="btn danger" data-del="${i}" type="button">삭제</button></td>
      </tr>`;
    })
    .join('');

  tbody.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.idx);
      const field = el.dataset.field;
      if (field === 'zeroRated') ledgerEntries[idx][field] = el.checked;
      else if (['foreignAmount', 'feeForeign', 'fxRate'].includes(field)) ledgerEntries[idx][field] = Number(el.value) || 0;
      else ledgerEntries[idx][field] = el.value;
      renderLedger();
    });
  });
  tbody.querySelectorAll('[data-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ledgerEntries.splice(Number(btn.dataset.del), 1);
      renderLedger();
    });
  });
}

document.getElementById('btn-add-row').addEventListener('click', () => {
  const today = new Date().toISOString().slice(0, 10);
  ledgerEntries.push({ date: today, source: '신규 해외 입금', currency: 'USD', foreignAmount: 1000, feeForeign: 10, fxRate: 1450, zeroRated: true });
  renderLedger();
});
document.getElementById('btn-load-sample').addEventListener('click', () => {
  ledgerEntries = [
    { date: '2026-10-21', source: 'Google AdSense (YouTube)', currency: 'USD', foreignAmount: 1650, feeForeign: 10, fxRate: 1442, zeroRated: true },
    { date: '2026-11-05', source: 'Apple App Store', currency: 'USD', foreignAmount: 2100, feeForeign: 0, fxRate: 1455, zeroRated: true },
    { date: '2026-11-21', source: 'Google AdSense (YouTube)', currency: 'USD', foreignAmount: 1820, feeForeign: 10, fxRate: 1460, zeroRated: true },
    { date: '2026-12-10', source: 'US SaaS B2B Invoice #2026-12', currency: 'USD', foreignAmount: 3500, feeForeign: 15, fxRate: 1450, zeroRated: true },
  ];
  renderLedger();
});

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

document.getElementById('btn-export-csv').addEventListener('click', () => {
  const { csvWithBom } = buildFxLedgerAndCsv(ledgerEntries);
  downloadBlob(csvWithBom, '외화획득명세서_영세율_정산표_2026.csv', 'text/csv;charset=utf-8;');
});
document.getElementById('btn-export-json').addEventListener('click', () => {
  const payload = {
    tool: 'K-FX & Export Settlement Pro v1.0 (2026)',
    exportedAt: new Date().toISOString(),
    ledger: buildFxLedgerAndCsv(ledgerEntries).rows,
    totals: buildFxLedgerAndCsv(ledgerEntries).totals,
  };
  downloadBlob(JSON.stringify(payload, null, 2), 'k-fx-export-settlement-backup.json', 'application/json;charset=utf-8;');
});
document.getElementById('btn-print').addEventListener('click', () => window.print());

// Initial render
renderRemittance();
renderPlatform();
renderVat();
renderLedger();
