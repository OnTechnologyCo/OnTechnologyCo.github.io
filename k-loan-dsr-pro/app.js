import {
  analyzeMultiLoanPortfolio,
  buildLoanReportText,
  calcPrepaymentImpact,
  calcRefinanceBreakEven,
  calcRepaymentComparison,
  calcStressDsrLimit,
  fmtKrw,
  scheduleToCsv,
} from './loan-dsr-engine.js';

const $ = (id) => document.getElementById(id);
const numVal = (id) => Number($(id)?.value || 0);

let latestDsr = null;
let latestRepay = null;
let latestRefi = null;
let latestPortfolio = null;

let portfolioLoans = [
  { id: 'l1', name: '주택담보대출 (A은행)', category: '주담대', balance: 280000000, ratePct: 4.15, remainingMonths: 324, method: 'equal_pi' },
  { id: 'l2', name: '직장인 신용대출', category: '신용대출', balance: 25000000, ratePct: 5.9, remainingMonths: 48, method: 'equal_pi' },
  { id: 'l3', name: '자동차 할부', category: '할부/기타', balance: 12000000, ratePct: 6.5, remainingMonths: 30, method: 'equal_pi' },
];

// Tabs
document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    $(btn.dataset.tab).classList.add('active');
  });
});

function renderDsr() {
  const res = calcStressDsrLimit({
    annualIncome: numVal('dsr-income'),
    baseRatePct: numVal('dsr-rate'),
    termYears: numVal('dsr-years'),
    rateType: $('dsr-rate-type').value,
    region: $('dsr-region').value,
    lenderTier: $('dsr-tier').value,
    existingAnnualDebtService: numVal('dsr-existing'),
    propertyPrice: numVal('dsr-price'),
    ltvPct: numVal('dsr-ltv'),
  });
  latestDsr = res;

  const bottleneckBadge =
    res.bottleneck === 'EXISTING_DEBT_EXCEEDS_DSR'
      ? '<span class="pill danger">기존 대출이 DSR 상한 초과 (신규 한도 0원)</span>'
      : res.bottleneck === 'LTV'
        ? '<span class="pill warn">LTV 한도가 DSR 한도보다 낮음 (LTV 병목)</span>'
        : '<span class="pill ok">DSR 기준 최대 한도 적용</span>';

  $('dsr-result').innerHTML = `
    <div style="margin-bottom:10px;">${bottleneckBadge}</div>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">최종 가능 대출한도</div><div class="kpi-val ok">${fmtKrw(res.finalMaxLoan)}</div></div>
      <div class="kpi"><div class="kpi-label">스트레스 DSR 적용 한도</div><div class="kpi-val">${fmtKrw(res.limitWithStress)}</div></div>
      <div class="kpi"><div class="kpi-label">스트레스 미적용 시 한도</div><div class="kpi-val">${fmtKrw(res.limitWithoutStress)}</div></div>
      <div class="kpi"><div class="kpi-label">스트레스 DSR 한도 감소액</div><div class="kpi-val danger">-${fmtKrw(res.limitReduction)} (-${res.limitReductionPct}%)</div></div>
      <div class="kpi"><div class="kpi-label">심사 적용금리 (가산 +${res.appliedStressAddPct}%p)</div><div class="kpi-val warn">${res.stressedRatePct}%</div></div>
      <div class="kpi"><div class="kpi-label">최종 한도 예상 월납입액(기본금리)</div><div class="kpi-val">${fmtKrw(res.estimatedMonthlyPaymentAtMax)}</div></div>
    </div>
    <p class="note">
      연간 DSR 허용 상환액 ${fmtKrw(res.maxAnnualDebtService)} 중 기존 대출 ${fmtKrw(res.existingAnnualDebtService)} (기존 DSR ${res.currentDsrPct}%) 차감 후 잔여 연간 한도 ${fmtKrw(res.availableAnnualDS)}.
      ${res.ltvCap !== null ? `LTV 상한: ${fmtKrw(res.ltvCap)}.` : 'LTV 미적용.'}
    </p>
  `;
  renderReport();
}

function renderRepay() {
  const res = calcRepaymentComparison({
    principal: numVal('repay-principal'),
    annualRatePct: numVal('repay-rate'),
    totalMonths: numVal('repay-months'),
    graceMonths: numVal('repay-grace'),
  });
  latestRepay = res;

  const rowsHtml = res.summary
    .map((s) => {
      const diffText =
        s.interestDiffVsEqualPI === 0
          ? '기준 (0원)'
          : s.interestDiffVsEqualPI < 0
            ? `<span style="color:#86efac;">${fmtKrw(s.interestDiffVsEqualPI)} 절감</span>`
            : `<span style="color:#fca5a5;">+${fmtKrw(s.interestDiffVsEqualPI)} 추가</span>`;
      return `
        <tr class="${s.key === 'equal_principal' ? 'highlight-row' : ''}">
          <td><strong>${s.label}</strong></td>
          <td>${fmtKrw(s.firstMonthPayment)}</td>
          <td>${fmtKrw(s.lastMonthPayment)}</td>
          <td>${fmtKrw(s.maxMonthPayment)}</td>
          <td><strong>${fmtKrw(s.totalInterest)}</strong></td>
          <td>${diffText}</td>
          <td>${fmtKrw(s.totalPayment)}</td>
        </tr>
      `;
    })
    .join('');

  $('repay-comparison').innerHTML = `
    <div class="table-wrap" style="margin-top:0;">
      <table>
        <thead>
          <tr>
            <th>상환 방식</th>
            <th>1회차 납입액</th>
            <th>만기 회차 납입액</th>
            <th>최대 월 납입액</th>
            <th>총 이자액</th>
            <th>원리금균등 대비 이자</th>
            <th>총 상환금액</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;

  const selectedKey = $('repay-method').value;
  const viewMode = $('repay-view').value;
  const sched = res.schedules[selectedKey];
  let displayRows = sched.rows;
  if (viewMode === '12' && sched.rows.length > 15) {
    displayRows = [...sched.rows.slice(0, 12), { separator: true, hiddenCount: sched.rows.length - 15 }, ...sched.rows.slice(-3)];
  } else if (viewMode === '36' && sched.rows.length > 36) {
    displayRows = [...sched.rows.slice(0, 36), { separator: true, hiddenCount: sched.rows.length - 36 }];
  }

  $('repay-schedule').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>회차(월)</th>
          <th>구분</th>
          <th>월 납입액</th>
          <th>납입 원금</th>
          <th>납입 이자</th>
          <th>누적 이자</th>
          <th>잔여 원금</th>
        </tr>
      </thead>
      <tbody>
        ${displayRows
          .map((r) =>
            r.separator
              ? `<tr><td colspan="7" style="text-align:center;color:#94a3b8;">... 중간 ${r.hiddenCount}개월 생략 (전체 내역은 위 CSV 다운로드 또는 '전체 회차 표시' 이용) ...</td></tr>`
              : `<tr>
                  <td>${r.month}회차</td>
                  <td>${r.phase}</td>
                  <td><strong>${fmtKrw(r.payment)}</strong></td>
                  <td>${fmtKrw(r.principal)}</td>
                  <td>${fmtKrw(r.interest)}</td>
                  <td>${fmtKrw(r.cumulativeInterest)}</td>
                  <td>${fmtKrw(r.balance)}</td>
                </tr>`,
          )
          .join('')}
      </tbody>
    </table>
  `;
}

function renderRefi() {
  const res = calcRefinanceBreakEven({
    remainingPrincipal: numVal('refi-principal'),
    remainingMonths: numVal('refi-months'),
    oldRatePct: numVal('refi-old-rate'),
    newRatePct: numVal('refi-new-rate'),
    method: $('refi-method').value,
    prepaymentFeeRatePct: numVal('refi-fee-rate'),
    elapsedMonths: numVal('refi-elapsed'),
    feeFreeAfterMonths: numVal('refi-free-months'),
    extraClosingCost: numVal('refi-extra'),
  });
  latestRefi = res;

  const pillCls =
    res.verdict === 'STRONG_REFINANCE'
      ? 'ok'
      : res.verdict === 'CONDITIONAL_REFINANCE'
        ? 'warn'
        : 'danger';

  $('refi-result').innerHTML = `
    <div style="margin-bottom:10px;"><span class="pill ${pillCls}">${res.verdictLabel}</span></div>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">손익분기점 (본전 회수)</div><div class="kpi-val ${pillCls}">${res.breakEvenMonth ? `${res.breakEvenMonth}개월` : '회수 불가'}</div></div>
      <div class="kpi"><div class="kpi-label">만기까지 순이익 (비용 차감)</div><div class="kpi-val ${res.netSavings > 0 ? 'ok' : 'danger'}">${fmtKrw(res.netSavings)}</div></div>
      <div class="kpi"><div class="kpi-label">월 납입액 절감 (1회차)</div><div class="kpi-val">${fmtKrw(res.firstMonthSavings)}/월</div></div>
      <div class="kpi"><div class="kpi-label">총 대환 부대비용</div><div class="kpi-val warn">${fmtKrw(res.totalSwitchingCost)}</div></div>
      <div class="kpi"><div class="kpi-label">중도상환수수료 (잔여 ${res.remainingFeeRatio}%)</div><div class="kpi-val">${fmtKrw(res.prepaymentFee)}</div></div>
      <div class="kpi"><div class="kpi-label">인지세 고객부담분 (50%)</div><div class="kpi-val">${fmtKrw(res.stampDutyBorrower)}</div></div>
    </div>
    <p class="note">
      기존 총 이자 ${fmtKrw(res.oldTotalInterest)} → 대환 후 총 이자 ${fmtKrw(res.newTotalInterest)} (총 이자 절감 ${fmtKrw(res.grossInterestSavings)}, 금리 차이 ${res.rateSpreadPct}%p).
    </p>
  `;
  renderReport();
}

function renderPrepay() {
  const res = calcPrepaymentImpact({
    remainingPrincipal: numVal('prepay-principal'),
    remainingMonths: numVal('prepay-months'),
    annualRatePct: numVal('prepay-rate'),
    prepayAmount: numVal('prepay-amount'),
    prepaymentFeeRatePct: numVal('prepay-fee-rate'),
    elapsedMonths: numVal('prepay-elapsed'),
  });

  $('prepay-result').innerHTML = `
    <div style="margin-bottom:10px;">
      <span class="pill ok">만기 단축 방식이 기간 유지보다 ${fmtKrw(res.extraSavingsByShortening)} 추가 이자 절감</span>
    </div>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">일할 적용 중도상환수수료</div><div class="kpi-val warn">${fmtKrw(res.prepaymentFee)}</div></div>
      <div class="kpi"><div class="kpi-label">[A. 기간 유지] 월 납입액 감소</div><div class="kpi-val">-${fmtKrw(res.keepTerm.monthlyReduction)}/월</div></div>
      <div class="kpi"><div class="kpi-label">[A. 기간 유지] 순이자 절감</div><div class="kpi-val">${fmtKrw(res.keepTerm.netSavings)}</div></div>
      <div class="kpi"><div class="kpi-label">[B. 만기 단축] 단축 기간</div><div class="kpi-val ok">${Math.floor(res.shortenTerm.monthsSaved / 12)}년 ${res.shortenTerm.monthsSaved % 12}개월 (${res.shortenTerm.monthsSaved}개월)</div></div>
      <div class="kpi"><div class="kpi-label">[B. 만기 단축] 순이자 절감</div><div class="kpi-val ok">${fmtKrw(res.shortenTerm.netSavings)}</div></div>
      <div class="kpi"><div class="kpi-label">상환 후 잔여 원금</div><div class="kpi-val">${fmtKrw(res.newPrincipal)}</div></div>
    </div>
    <p class="note">
      기존 월 납입액 ${fmtKrw(res.baselineMonthlyPayment)} 유지 시 총 상환기간이 ${res.shortenTerm.newMonths}개월로 단축됩니다. 월 현금흐름 여유가 있다면 만기 단축이 유리합니다.
    </p>
  `;
}

function renderPortfolioInputs() {
  const wrap = $('pf-loan-list');
  wrap.innerHTML = portfolioLoans
    .map(
      (loan, idx) => `
      <div class="loan-item-row" data-idx="${idx}">
        <input type="text" data-field="name" value="${loan.name}" placeholder="대출명" />
        <select data-field="category">
          ${['주담대', '전세대출', '신용대출', '카드론', '사업자대출', '할부/기타']
            .map((c) => `<option value="${c}" ${loan.category === c ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select>
        <input type="number" data-field="balance" value="${loan.balance}" step="1000000" title="잔여원금(원)" />
        <input type="number" data-field="ratePct" value="${loan.ratePct}" step="0.1" title="연금리(%)" />
        <input type="number" data-field="remainingMonths" value="${loan.remainingMonths}" min="1" title="잔여개월" />
        <select data-field="method">
          <option value="equal_pi" ${loan.method === 'equal_pi' ? 'selected' : ''}>원리금균등</option>
          <option value="equal_principal" ${loan.method === 'equal_principal' ? 'selected' : ''}>원금균등</option>
          <option value="bullet" ${loan.method === 'bullet' ? 'selected' : ''}>만기일시</option>
        </select>
        <button type="button" class="btn danger" data-remove="${idx}">삭제</button>
      </div>
    `,
    )
    .join('');

  wrap.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('input', () => {
      const idx = Number(el.closest('.loan-item-row').dataset.idx);
      const field = el.dataset.field;
      portfolioLoans[idx][field] = el.type === 'number' ? Number(el.value || 0) : el.value;
      renderPortfolioResult();
    });
  });

  wrap.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      portfolioLoans.splice(Number(btn.dataset.remove), 1);
      renderPortfolioInputs();
      renderPortfolioResult();
    });
  });
}

function renderPortfolioResult() {
  const res = analyzeMultiLoanPortfolio({
    annualIncome: numVal('pf-income'),
    loans: portfolioLoans,
  });
  latestPortfolio = res;

  const pillCls = res.riskLevel === 'SAFE' ? 'ok' : res.riskLevel === 'WARN' ? 'warn' : 'danger';
  $('pf-result').innerHTML = `
    <div style="margin-bottom:10px;"><span class="pill ${pillCls}">${res.riskLabel} (현재 DSR ${res.dsrPct}%)</span></div>
    <div class="kpi-grid">
      <div class="kpi"><div class="kpi-label">총 대출 잔액 (${res.loanCount}건)</div><div class="kpi-val">${fmtKrw(res.totalBalance)}</div></div>
      <div class="kpi"><div class="kpi-label">가중평균 금리</div><div class="kpi-val warn">연 ${res.weightedAvgRatePct}%</div></div>
      <div class="kpi"><div class="kpi-label">월 총 상환액</div><div class="kpi-val">${fmtKrw(res.totalMonthlyPayment)}</div></div>
      <div class="kpi"><div class="kpi-label">연 총 원리금 상환액</div><div class="kpi-val">${fmtKrw(res.totalAnnualDebtService)}</div></div>
      <div class="kpi"><div class="kpi-label">1금융권(40%) 잔여 연간 여력</div><div class="kpi-val ${res.tier1HeadroomAnnual > 0 ? 'ok' : 'danger'}">${fmtKrw(res.tier1HeadroomAnnual)}</div></div>
      <div class="kpi"><div class="kpi-label">고금리 1순위 상환 대상</div><div class="kpi-val">${res.avalancheTop ? `${res.avalancheTop.name} (${res.avalancheTop.ratePct}%)` : '-'}</div></div>
    </div>
    <p class="note">
      남은 기간 총 예상 이자 합계: ${fmtKrw(res.totalRemainingInterest)}.
      ${res.snowballTop ? `소액 완납 우선(눈덩이 전략) 1순위: ${res.snowballTop.name} (${fmtKrw(res.snowballTop.balance)}).` : ''}
    </p>
  `;
  renderReport();
}

function renderReport() {
  const text = buildLoanReportText({
    dsrResult: latestDsr,
    refinanceResult: latestRefi,
    portfolioResult: latestPortfolio,
  });
  $('report-preview').textContent = text;
}

// Wire events
['dsr-income', 'dsr-rate', 'dsr-years', 'dsr-rate-type', 'dsr-region', 'dsr-tier', 'dsr-existing', 'dsr-price', 'dsr-ltv'].forEach((id) => {
  $(id).addEventListener('input', renderDsr);
  $(id).addEventListener('change', renderDsr);
});

['repay-principal', 'repay-rate', 'repay-months', 'repay-grace', 'repay-method', 'repay-view'].forEach((id) => {
  $(id).addEventListener('input', renderRepay);
  $(id).addEventListener('change', renderRepay);
});

['refi-principal', 'refi-months', 'refi-method', 'refi-old-rate', 'refi-new-rate', 'refi-fee-rate', 'refi-elapsed', 'refi-free-months', 'refi-extra'].forEach((id) => {
  $(id).addEventListener('input', renderRefi);
  $(id).addEventListener('change', renderRefi);
});

['prepay-principal', 'prepay-months', 'prepay-rate', 'prepay-amount', 'prepay-fee-rate', 'prepay-elapsed'].forEach((id) => {
  $(id).addEventListener('input', renderPrepay);
  $(id).addEventListener('change', renderPrepay);
});

$('pf-income').addEventListener('input', renderPortfolioResult);

$('btn-add-loan').addEventListener('click', () => {
  portfolioLoans.push({
    id: `l-${Date.now()}`,
    name: `추가 대출 ${portfolioLoans.length + 1}`,
    category: '신용대출',
    balance: 10000000,
    ratePct: 5.5,
    remainingMonths: 36,
    method: 'equal_pi',
  });
  renderPortfolioInputs();
  renderPortfolioResult();
});

$('btn-sync-income').addEventListener('click', () => {
  $('pf-income').value = $('dsr-income').value;
  renderPortfolioResult();
});

$('btn-sync-dsr-from-portfolio').addEventListener('click', () => {
  if (latestPortfolio) {
    $('dsr-existing').value = latestPortfolio.totalAnnualDebtService;
    renderDsr();
  }
});

$('btn-apply-dsr-to-repay').addEventListener('click', () => {
  if (latestDsr) {
    $('repay-principal').value = latestDsr.finalMaxLoan;
    $('repay-rate').value = latestDsr.baseRatePct;
    $('repay-months').value = latestDsr.termYears * 12;
    renderRepay();
    document.querySelector('[data-tab="tab-repay"]').click();
  }
});

$('btn-export-csv').addEventListener('click', () => {
  if (!latestRepay) return;
  const methodKey = $('repay-method').value;
  const sched = latestRepay.schedules[methodKey];
  const csv = scheduleToCsv(sched, true);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `loan-schedule-${methodKey}-${sched.totalMonths}m.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
});

$('btn-print-report').addEventListener('click', () => window.print());

$('btn-copy-report').addEventListener('click', async () => {
  const txt = $('report-preview').textContent;
  try {
    await navigator.clipboard.writeText(txt);
    $('btn-copy-report').textContent = '복사 완료!';
    setTimeout(() => {
      $('btn-copy-report').textContent = '리포트 텍스트 복사';
    }, 1800);
  } catch {
    $('btn-copy-report').textContent = '복사 실패 (직접 선택해 주세요)';
  }
});

// Initial render
renderPortfolioInputs();
renderPortfolioResult();
renderDsr();
renderRepay();
renderRefi();
renderPrepay();
