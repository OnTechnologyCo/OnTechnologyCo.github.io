(function () {
  'use strict';

  const E = window.KGovGrantEngine;
  const $ = (id) => document.getElementById(id);
  const won = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';

  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const target = $('tab-' + btn.dataset.tab);
      if (target) target.classList.add('active');
    });
  });

  // =========================================================
  // TAB 1: Policy Loan & Interest Subsidy
  // =========================================================
  const LOAN_PRESETS = {
    semas_general: { principal: 70000000, rate: 3.8, subRate: 0, subMonths: 0, grace: 24, repay: 36, method: 'equal_principal', market: 6.5 },
    kosme_youth: { principal: 100000000, rate: 2.5, subRate: 0, subMonths: 0, grace: 36, repay: 36, method: 'equal_principal', market: 6.5 },
    kosme_startup: { principal: 300000000, rate: 3.4, subRate: 0, subMonths: 0, grace: 36, repay: 60, method: 'equal_principal', market: 6.2 },
    local_subsidy: { principal: 50000000, rate: 5.6, subRate: 2.5, subMonths: 36, grace: 12, repay: 48, method: 'equal_installment', market: 6.5 },
    refinance: { principal: 50000000, rate: 4.5, subRate: 0, subMonths: 0, grace: 0, repay: 120, method: 'equal_installment', market: 8.5 }
  };

  let lastLoanResult = null;

  function renderLoan() {
    const res = E.calcPolicyLoan({
      principal: Number($('loan-principal').value),
      annualRatePct: Number($('loan-rate').value),
      subsidyRatePct: Number($('loan-subsidy-rate').value),
      subsidyMonths: Number($('loan-subsidy-months').value),
      graceMonths: Number($('loan-grace').value),
      repayMonths: Number($('loan-repay').value),
      method: $('loan-method').value,
      marketRatePct: Number($('loan-market-rate').value)
    });
    lastLoanResult = res;

    $('kpi-loan-eff').textContent = res.effectiveAnnualRatePct.toFixed(2) + '%';
    $('kpi-loan-eff-sub').textContent = `명목 ${res.annualRatePct}% · 이차보전 총 ${won(res.totalSubsidy)} 지원`;
    $('kpi-loan-save').textContent = won(res.savingsVsMarket);
    $('kpi-loan-save-sub').textContent = `시중금리 ${res.marketRatePct}% (총이자 ${won(res.marketTotalInterest)}) 대비`;
    $('kpi-loan-grace').textContent = res.graceMonths > 0 ? won(res.firstGracePayment) : '거치 없음';
    $('kpi-loan-repay').textContent = `${won(res.firstRepayPayment)} → ${won(res.lastRepayPayment)}`;
    $('kpi-loan-total-int').textContent = `총 실납입 이자 ${won(res.totalNetInterest)} · 총 상환액 ${won(res.totalRepayment)}`;

    $('loan-tip').textContent =
      res.subsidyRatePct > 0
        ? `이차보전(${res.subsidyRatePct}%p) 덕분에 총 ${won(res.totalSubsidy)}의 이자를 지원받아 실효금리가 연 ${res.effectiveAnnualRatePct}%로 낮아집니다. 거치 종료(${res.graceMonths + 1}회차) 시 월 납입금이 ${won(res.firstRepayPayment)}로 증가하므로 현금흐름을 미리 확보하세요.`
        : `시중은행(${res.marketRatePct}%) 대비 총 ${won(res.savingsVsMarket)}의 이자를 절감합니다. 원금균등 상환은 초기 부담이 크지만 총 이자가 가장 적습니다.`;

    const tbody = $('loan-schedule-body');
    tbody.innerHTML = res.schedule
      .map(
        (r) => `<tr>
          <td>${r.month}회</td>
          <td class="left">${r.phase}</td>
          <td>${r.appliedRatePct.toFixed(2)}%</td>
          <td>${won(r.principalPay)}</td>
          <td>${won(r.grossInterest)}</td>
          <td>${r.subsidy > 0 ? '-' + won(r.subsidy) : '0원'}</td>
          <td>${won(r.netInterest)}</td>
          <td><strong>${won(r.netPayment)}</strong></td>
          <td>${won(r.endingBalance)}</td>
        </tr>`
      )
      .join('');
  }

  document.querySelectorAll('[data-loan-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = LOAN_PRESETS[btn.dataset.loanPreset];
      if (!p) return;
      $('loan-principal').value = p.principal;
      $('loan-rate').value = p.rate;
      $('loan-subsidy-rate').value = p.subRate;
      $('loan-subsidy-months').value = p.subMonths;
      $('loan-grace').value = p.grace;
      $('loan-repay').value = p.repay;
      $('loan-method').value = p.method;
      $('loan-market-rate').value = p.market;
      renderLoan();
    });
  });

  ['loan-principal', 'loan-rate', 'loan-subsidy-rate', 'loan-subsidy-months', 'loan-grace', 'loan-repay', 'loan-method', 'loan-market-rate'].forEach(
    (id) => $(id).addEventListener('input', renderLoan)
  );

  $('btn-loan-csv').addEventListener('click', () => {
    if (!lastLoanResult) renderLoan();
    downloadFile('2026_policy_loan_schedule.csv', E.buildLoanScheduleCsv(lastLoanResult), 'text/csv;charset=utf-8;');
  });

  // =========================================================
  // TAB 2: KODIT / KIBO / Regional Guarantee Fee
  // =========================================================
  const GUAR_PRESETS = {
    kodit_startup: { loan: 200000000, ratio: 90, baseFee: 1.0, bankRate: 4.2, years: 5, market: 7.5, startup: true, youth: true, venture: false, job: false, elec: true, lump: false },
    kibo_tech: { loan: 300000000, ratio: 85, baseFee: 1.1, bankRate: 4.0, years: 5, market: 7.5, startup: true, youth: false, venture: true, job: true, elec: true, lump: false },
    local_credit: { loan: 50000000, ratio: 95, baseFee: 0.8, bankRate: 4.5, years: 5, market: 8.0, startup: true, youth: false, venture: false, job: false, elec: true, lump: false },
    youth_full: { loan: 100000000, ratio: 100, baseFee: 0.5, bankRate: 3.8, years: 5, market: 7.5, startup: true, youth: true, venture: false, job: false, elec: true, lump: true }
  };

  function renderGuarantee() {
    const res = E.calcGuaranteeCost({
      loanAmount: Number($('guar-loan').value),
      guaranteeRatioPct: Number($('guar-ratio').value),
      baseFeeRatePct: Number($('guar-base-fee').value),
      bankRatePct: Number($('guar-bank-rate').value),
      years: Number($('guar-years').value),
      marketUnsecuredRatePct: Number($('guar-market').value),
      lumpSum: $('disc-lump').checked,
      discounts: {
        startup7y: $('disc-startup').checked,
        youthWomanDisabled: $('disc-youth').checked,
        ventureInnobiz: $('disc-venture').checked,
        jobExport: $('disc-job').checked,
        electronic: $('disc-elec').checked
      }
    });

    $('kpi-guar-apr').textContent = res.allInAprPct.toFixed(2) + '%';
    $('kpi-guar-apr-sub').textContent = `은행금리 ${res.bankRatePct}% + 보증료 환산 ${(res.allInAprPct - res.bankRatePct).toFixed(2)}%p`;
    $('kpi-guar-save').textContent = won(res.totalSavingsVsUnsecured);
    $('kpi-guar-save-sub').textContent = `연간 ${won(res.annualSavingsVsUnsecured)} 절감 (vs 신용대출 ${res.marketUnsecuredRatePct}%)`;
    $('kpi-guar-amt').textContent = `${won(res.guaranteedAmount)} (${res.appliedFeeRatePct}%)`;
    $('kpi-guar-rate-sub').textContent = `기본 ${res.baseFeeRatePct}% − 감면 ${res.discountPct}%p (하한 0.2%)`;
    $('kpi-guar-fee').textContent = `${won(res.annualGuaranteeFee)} / 년`;
    $('kpi-guar-fee-sub').textContent = `${res.years}년 총 보증료 ${won(res.totalGuaranteeFee)}${res.lumpSum ? ' (일시납 3% 할인)' : ''}`;

    $('guar-summary-box').textContent =
      `초년도 예상 금융비용은 은행이자 ${won(res.firstYearBankInterest)} + 보증료 ${won(res.annualGuaranteeFee)} = 총 ${won(res.totalFirstYearCost)}입니다. 보증서 대출은 무담보 신용대출(${res.marketUnsecuredRatePct}%) 대비 ${res.years}년간 약 ${won(res.totalSavingsVsUnsecured)} 유리합니다.`;
  }

  document.querySelectorAll('[data-guar-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = GUAR_PRESETS[btn.dataset.guarPreset];
      if (!p) return;
      $('guar-loan').value = p.loan;
      $('guar-ratio').value = String(p.ratio);
      $('guar-base-fee').value = p.baseFee;
      $('guar-bank-rate').value = p.bankRate;
      $('guar-years').value = p.years;
      $('guar-market').value = p.market;
      $('disc-startup').checked = p.startup;
      $('disc-youth').checked = p.youth;
      $('disc-venture').checked = p.venture;
      $('disc-job').checked = p.job;
      $('disc-elec').checked = p.elec;
      $('disc-lump').checked = p.lump;
      renderGuarantee();
    });
  });

  ['guar-loan', 'guar-ratio', 'guar-base-fee', 'guar-bank-rate', 'guar-years', 'guar-market', 'disc-startup', 'disc-youth', 'disc-venture', 'disc-job', 'disc-elec', 'disc-lump'].forEach(
    (id) => $(id).addEventListener('input', renderGuarantee)
  );

  // =========================================================
  // TAB 3: Grant Matching Fund & Budget BOM Builder
  // =========================================================
  const GRANT_PRESETS = {
    pre_startup: {
      mode: 'from_gov',
      amount: 50000000,
      gov: 100,
      cash: 0,
      inkind: 0,
      items: [
        { category: '재료비', name: '시제품 개발 클라우드·부품비', fundingType: 'cash', amount: 12000000, vatTaxable: true },
        { category: '외주용역비', name: 'MVP UI/UX 및 백엔드 외주', fundingType: 'cash', amount: 22000000, vatTaxable: true },
        { category: '마케팅·지재권', name: '특허 출원 및 초기 런칭 광고비', fundingType: 'cash', amount: 16000000, vatTaxable: true }
      ]
    },
    early_startup: {
      mode: 'from_gov',
      amount: 70000000,
      gov: 70,
      cash: 10,
      inkind: 20,
      items: [
        { category: '인건비', name: '대표자·기존인력 현물 인건비', fundingType: 'inkind', amount: 20000000, vatTaxable: false },
        { category: '인건비', name: '신규 개발자 채용 인건비 (현금)', fundingType: 'cash', amount: 30000000, vatTaxable: false },
        { category: '외주용역비', name: '고도화 및 보안 검수 용역', fundingType: 'cash', amount: 30000000, vatTaxable: true },
        { category: '마케팅·지재권', name: 'B2B 전시회·검색광고·상표등록', fundingType: 'cash', amount: 20000000, vatTaxable: true }
      ]
    },
    scaleup_startup: {
      mode: 'from_total',
      amount: 200000000,
      gov: 70,
      cash: 10,
      inkind: 20,
      items: [
        { category: '인건비', name: '기존 핵심인력 현물 계상', fundingType: 'inkind', amount: 40000000, vatTaxable: false },
        { category: '인건비', name: '신규 R&D·영업 인력 인건비', fundingType: 'cash', amount: 65000000, vatTaxable: false },
        { category: '외주용역비', name: '해외 현지화·인증·인프라 구축', fundingType: 'cash', amount: 55000000, vatTaxable: true },
        { category: '마케팅·지재권', name: '글로벌 퍼포먼스 마케팅', fundingType: 'cash', amount: 40000000, vatTaxable: true }
      ]
    },
    didimdol_rd: {
      mode: 'from_total',
      amount: 150000000,
      gov: 80,
      cash: 10,
      inkind: 10,
      items: [
        { category: '인건비', name: '기존 연구원 현물 인건비', fundingType: 'inkind', amount: 15000000, vatTaxable: false },
        { category: '인건비', name: '신규 연구원 인건비 (현금)', fundingType: 'cash', amount: 55000000, vatTaxable: false },
        { category: '재료비', name: 'GPU 서버 임차·시험재료·시약', fundingType: 'cash', amount: 45000000, vatTaxable: true },
        { category: '외주용역비', name: '공인시험성적서·위탁연구', fundingType: 'cash', amount: 35000000, vatTaxable: true }
      ]
    },
    smart_store: {
      mode: 'from_total',
      amount: 10000000,
      gov: 70,
      cash: 30,
      inkind: 0,
      items: [
        { category: '재료비', name: '테이블오더·배리어프리 키오스크 도입', fundingType: 'cash', amount: 8000000, vatTaxable: true },
        { category: '임차·기타', name: '설치 및 POS 연동 세팅비', fundingType: 'cash', amount: 2000000, vatTaxable: true }
      ]
    }
  };

  let budgetItems = JSON.parse(JSON.stringify(GRANT_PRESETS.early_startup.items));
  let lastBudgetResult = null;
  const CATEGORIES = ['인건비', '재료비', '외주용역비', '마케팅·지재권', '임차·기타'];

  function renderBudgetTable() {
    const tbody = $('grant-items-body');
    tbody.innerHTML = budgetItems
      .map((it, idx) => {
        const vat = it.fundingType === 'cash' && it.vatTaxable ? Math.round(it.amount * 0.1) : 0;
        return `<tr data-idx="${idx}">
          <td class="left">
            <select data-field="category">
              ${CATEGORIES.map((c) => `<option value="${c}" ${it.category === c ? 'selected' : ''}>${c}</option>`).join('')}
            </select>
          </td>
          <td class="left"><input data-field="name" type="text" value="${String(it.name).replace(/"/g, '&quot;')}" style="width:210px;" /></td>
          <td class="left">
            <select data-field="fundingType">
              <option value="cash" ${it.fundingType === 'cash' ? 'selected' : ''}>현금</option>
              <option value="inkind" ${it.fundingType === 'inkind' ? 'selected' : ''}>현물</option>
            </select>
          </td>
          <td><input data-field="amount" type="number" value="${it.amount}" min="0" step="100000" style="width:120px; text-align:right;" /></td>
          <td style="text-align:center;"><input data-field="vatTaxable" type="checkbox" ${it.vatTaxable ? 'checked' : ''} ${it.fundingType === 'inkind' ? 'disabled' : ''} /></td>
          <td>${won(vat)}</td>
          <td class="no-print"><button class="btn danger" data-del="${idx}" type="button">삭제</button></td>
        </tr>`;
      })
      .join('');

    tbody.querySelectorAll('tr').forEach((tr) => {
      const idx = Number(tr.dataset.idx);
      tr.querySelectorAll('[data-field]').forEach((el) => {
        el.addEventListener('change', () => {
          const f = el.dataset.field;
          if (f === 'amount') budgetItems[idx][f] = Math.max(0, Number(el.value) || 0);
          else if (f === 'vatTaxable') budgetItems[idx][f] = el.checked;
          else budgetItems[idx][f] = el.value;
          if (f === 'fundingType' && el.value === 'inkind') budgetItems[idx].vatTaxable = false;
          renderBudget();
        });
      });
      const delBtn = tr.querySelector('[data-del]');
      if (delBtn) {
        delBtn.addEventListener('click', () => {
          budgetItems.splice(idx, 1);
          renderBudget();
        });
      }
    });
  }

  function renderBudget() {
    const res = E.calcGrantBudget({
      mode: $('grant-mode').value,
      amount: Number($('grant-amount').value),
      govPct: Number($('grant-gov-pct').value),
      cashPct: Number($('grant-cash-pct').value),
      inKindPct: Number($('grant-inkind-pct').value),
      items: budgetItems
    });
    lastBudgetResult = res;

    $('kpi-grant-total').textContent = won(res.totalBudget);
    $('kpi-grant-split').textContent = `정부 ${won(res.govGrant)} · 현금 ${won(res.privateCash)} · 현물 ${won(res.privateInKind)}`;
    $('kpi-grant-founder-cash').textContent = won(res.totalFounderCashNeeded);
    $('kpi-grant-vat-sub').textContent = `자부담 현금 ${won(res.privateCash)} + VAT 선납 ${won(res.estimatedVatUpfront)}`;
    $('kpi-grant-bal').textContent = `${won(res.cashBalance)} / ${won(res.inKindBalance)}`;
    $('kpi-grant-out-sub').textContent = `외주용역비 비중 ${res.outsourcingRatioPct}% (권장 50% 이하)`;

    const warnEl = $('grant-warnings');
    if (res.warnings.length === 0) {
      warnEl.innerHTML = '<div class="alert ok">재원 비율(100%) 및 현금·현물 한도가 정상 범위입니다.</div>';
    } else {
      warnEl.innerHTML = res.warnings
        .map((w) => `<div class="alert ${w.includes('초과') || w.includes('합계') ? 'danger' : 'warn'}">${w}</div>`)
        .join('');
    }
    renderBudgetTable();
  }

  document.querySelectorAll('[data-grant-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = GRANT_PRESETS[btn.dataset.grantPreset];
      if (!p) return;
      $('grant-mode').value = p.mode;
      $('grant-amount').value = p.amount;
      $('grant-gov-pct').value = p.gov;
      $('grant-cash-pct').value = p.cash;
      $('grant-inkind-pct').value = p.inkind;
      budgetItems = JSON.parse(JSON.stringify(p.items));
      renderBudget();
    });
  });

  ['grant-mode', 'grant-amount', 'grant-gov-pct', 'grant-cash-pct', 'grant-inkind-pct'].forEach((id) =>
    $(id).addEventListener('input', renderBudget)
  );

  $('btn-add-item').addEventListener('click', () => {
    budgetItems.push({ category: '재료비', name: '신규 비목 항목', fundingType: 'cash', amount: 5000000, vatTaxable: true });
    renderBudget();
  });

  $('btn-grant-csv').addEventListener('click', () => {
    if (!lastBudgetResult) renderBudget();
    downloadFile('2026_gov_grant_budget_bom.csv', E.buildGrantBudgetCsv(lastBudgetResult), 'text/csv;charset=utf-8;');
  });

  $('btn-grant-json').addEventListener('click', () => {
    if (!lastBudgetResult) renderBudget();
    downloadFile('2026_gov_grant_budget_bom.json', JSON.stringify(lastBudgetResult, null, 2), 'application/json');
  });

  // =========================================================
  // TAB 4: Eligibility Matching & Bonus Points
  // =========================================================
  function renderEligibility() {
    const res = E.diagnoseEligibility({
      bizType: $('elig-biztype').value,
      industry: $('elig-industry').value,
      yearsInBiz: Number($('elig-years').value),
      annualRevenueEok: Number($('elig-rev').value),
      employees: Number($('elig-emp').value),
      creditScore: Number($('elig-credit').value),
      hasTaxArrears: $('elig-tax-arrears').checked,
      hasDelinquency: $('elig-delinq').checked,
      bonus: {
        youth: $('bonus-youth').checked,
        woman: $('bonus-woman').checked,
        disabled: $('bonus-disabled').checked,
        ventureInnobiz: $('bonus-venture').checked,
        ipPatent: $('bonus-ip').checked,
        exportTrack: $('bonus-export').checked,
        newHire: $('bonus-hire').checked,
        nonMetro: $('bonus-nonmetro').checked
      }
    });

    $('kpi-elig-bonus').textContent = `+${res.bonusPoints}점`;
    $('kpi-elig-type').textContent = res.isSmallBiz ? '소상공인 요건 충족 (소진공·지역신보 가능)' : '중소기업 요건 (중진공·기보·신보 중심)';
    $('kpi-elig-count').textContent = `${res.recommendedPrograms.length}개 사업`;

    const blockerEl = $('elig-blockers');
    if (res.hardBlockers.length) {
      blockerEl.innerHTML = res.hardBlockers.map((b) => `<div class="alert danger">${b}</div>`).join('');
    } else if (res.bonusReasons.length) {
      blockerEl.innerHTML = `<div class="alert ok">적용 가점: ${res.bonusReasons.join(' · ')}</div>`;
    } else {
      blockerEl.innerHTML = '<div class="alert warn">가점 항목이 없습니다. 특허/상표 출원 또는 벤처·여성기업 인증을 준비하면 선정 확률이 크게 높아집니다.</div>';
    }

    $('elig-programs').innerHTML = res.recommendedPrograms
      .map(
        (p) => `<div class="prog-card">
          <div class="prog-top">
            <span class="prog-name">${p.name}</span>
            <span class="badge ${p.score >= 85 ? 'green' : p.score < 50 ? 'amber' : ''}">${p.fit} · 적합도 ${p.score}점</span>
          </div>
          <div class="prog-meta">${p.type} | 한도: ${p.limit} | ${p.terms}</div>
          <div class="prog-reason">${p.reason}</div>
        </div>`
      )
      .join('');
  }

  [
    'elig-biztype', 'elig-industry', 'elig-years', 'elig-rev', 'elig-emp', 'elig-credit',
    'elig-tax-arrears', 'elig-delinq',
    'bonus-youth', 'bonus-woman', 'bonus-disabled', 'bonus-venture', 'bonus-ip', 'bonus-export', 'bonus-hire', 'bonus-nonmetro'
  ].forEach((id) => $(id).addEventListener('input', renderEligibility));

  $('btn-print-1').addEventListener('click', () => window.print());
  $('btn-print-all').addEventListener('click', () => window.print());

  // Initial render
  renderLoan();
  renderGuarantee();
  renderBudget();
  renderEligibility();
})();
