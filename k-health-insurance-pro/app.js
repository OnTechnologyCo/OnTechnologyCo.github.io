(function () {
  'use strict';

  const E = window.KHealthInsuranceEngine;
  if (!E) return;

  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  const $ = (id) => document.getElementById(id);
  const val = (id) => Number($(id).value) || 0;
  const chk = (id) => Boolean($(id).checked);

  // Tab switching
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const target = $('panel-' + btn.dataset.tab);
      if (target) target.classList.add('active');
    });
  });

  function downloadCsv(filename, csvText) {
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // 1. Dependent Eligibility
  function renderDependent() {
    const res = E.checkDependentEligibility({
      financialIncome: val('dep-financial'),
      publicPensionIncome: val('dep-pension'),
      businessIncome: val('dep-business'),
      otherIncome: val('dep-other'),
      propertyTaxBase: val('dep-property'),
      hasBusinessReg: chk('dep-hasBizReg'),
      hasRentalIncome: chk('dep-hasRental'),
      hasSpouseDependent: chk('dep-hasSpouse'),
      isDisabledOrVeteran: chk('dep-disabled')
    });

    const banner = $('dep-banner');
    banner.className = 'status-banner ' + (
      res.status === 'ELIGIBLE' ? 'status-ok' :
      res.status === 'CAUTION' ? 'status-warn' : 'status-danger'
    );
    banner.textContent =
      res.status === 'ELIGIBLE' ? '✅ 피부양자 자격 유지 가능 (세이프존)' :
      res.status === 'CAUTION' ? '⚠️ 피부양자 유지 가능하나 한도 임박 (주의 구간)' :
      '🚨 피부양자 탈락 위험 — 지역가입자 전환 예상';

    $('dep-counted-income').textContent = fmt(res.totalCountedIncome);
    $('dep-income-limit-sub').textContent = '적용 한도: ' + fmt(res.applicableIncomeLimit);
    $('dep-income-margin').textContent = (res.incomeMargin >= 0 ? '+' : '') + fmt(res.incomeMargin);

    const marginKpi = $('dep-margin-kpi');
    marginKpi.className = 'kpi ' + (res.incomeMargin < 0 ? 'kpi-danger' : res.incomeMargin <= 3000000 ? 'kpi-warn' : 'kpi-ok');

    $('dep-prop-margin').textContent = (res.propSafeMargin >= 0 ? '+' : '') + fmt(res.propSafeMargin);
    $('dep-shock-monthly').textContent = fmt(res.regionalShockMonthly) + '/월';
    $('dep-shock-annual').textContent = '연간 ' + fmt(res.regionalShockAnnual) + ' (장기요양 포함)';

    const reasonsEl = $('dep-reasons');
    const items = [];
    if (res.failReasons.length === 0) {
      items.push('모든 소득·사업자·재산 요건을 충족하여 피부양자 자격이 유지됩니다.');
    } else {
      res.failReasons.forEach((r) => items.push('탈락 사유: ' + r));
    }
    res.warnings.forEach((w) => items.push('주의: ' + w));
    reasonsEl.innerHTML = items.map((t) => '<li>' + t + '</li>').join('');

    $('dep-actions').innerHTML = res.actionPlans.map((a) => '<li>' + a + '</li>').join('');
  }

  // 2. Regional Calculator
  let lastRegional = null;
  function renderRegional() {
    const res = E.calcRegionalNHIS({
      businessIncome: val('reg-biz'),
      financialIncome: val('reg-fin'),
      publicPensionIncome: val('reg-pension'),
      earnedOtherIncome: val('reg-other'),
      propertyTaxBase: val('reg-prop'),
      rentDeposit: val('reg-rent'),
      housingDebtDeduction: val('reg-debt')
    });
    lastRegional = res;

    $('reg-total-monthly').textContent = fmt(res.totalMonthly);
    $('reg-total-annual').textContent = '연간 ' + fmt(res.totalAnnual);
    $('reg-eff-rate').textContent = res.effectiveBurdenPct.toFixed(2) + '%';
    $('reg-inc-health').textContent = fmt(res.incomeHealthMonthly);
    $('reg-assessed-inc').textContent = '공단 반영 연소득: ' + fmt(res.assessedAnnualIncome);
    $('reg-prop-health').textContent = fmt(res.propertyHealthMonthly);
    $('reg-prop-grade').textContent =
      '1억 공제 후 과표 ' + fmt(res.netPropertyBase) + ' (' + res.propertyGrade + '등급 · ' + res.propertyPoints + '점)';

    const rows = [
      ['소득보험료 (7.09%)', '공단 반영 연소득 ' + fmt(res.assessedAnnualIncome), fmt(res.incomeHealthMonthly)],
      ['재산보험료 (208.4원/점)', '공제 후 과표 ' + fmt(res.netPropertyBase) + ' (' + res.propertyPoints + '점)', fmt(res.propertyHealthMonthly)],
      ['자동차 보험료', '2024.02 이후 완전 폐지', '0원'],
      ['건강보험료 소계', '소득 + 재산 합계', fmt(res.totalHealthMonthly)],
      ['장기요양보험료 (12.95%)', '건강보험료 × 12.95%', fmt(res.ltcMonthly)],
      ['월 총 납부액', '건강보험 + 장기요양', fmt(res.totalMonthly)],
      ['연간 총 납부액 (12개월)', '월 납부액 × 12', fmt(res.totalAnnual)]
    ];
    $('reg-breakdown-body').innerHTML = rows
      .map((r, idx) =>
        '<tr' + (idx >= 5 ? ' class="row-best"' : '') + '><td>' + r[0] + '</td><td class="num">' + r[1] + '</td><td class="num">' + r[2] + '</td></tr>'
      )
      .join('');
  }

  // 3. Post-Job 3-Way Comparator
  let lastPostJob = null;
  function renderPostJob() {
    const res = E.comparePostJobOptions({
      prevAvgMonthlySalary: val('pj-prevSalary'),
      months: val('pj-months'),
      postPensionIncome: val('pj-pension'),
      postBusinessIncome: val('pj-biz'),
      postFinancialIncome: val('pj-fin'),
      propertyTaxBase: val('pj-prop'),
      rentDeposit: val('pj-rent'),
      housingDebtDeduction: val('pj-debt'),
      canBeDependent: chk('pj-canDep')
    });
    lastPostJob = res;

    $('pj-banner').textContent =
      '💡 ' + res.months + '개월 기준 최적 선택은 [' + res.bestOptionName + ']이며, 최대 ' + fmt(res.maxSavings) + ' 절감됩니다.';
    $('pj-best-name').textContent = res.bestOptionName;
    $('pj-max-savings').textContent = res.months + '개월 최대 절감액: ' + fmt(res.maxSavings);

    const diffText = res.voluntaryVsRegionalSavings >= 0
      ? '임의계속 ' + fmt(res.voluntaryVsRegionalSavings) + ' 유리'
      : '지역가입자 ' + fmt(Math.abs(res.voluntaryVsRegionalSavings)) + ' 유리';
    $('pj-vol-diff').textContent = diffText;

    $('pj-table-body').innerHTML = res.options
      .map((o) => {
        const isBest = o.id === res.bestOptionId;
        const mHealth = o.available ? fmt(o.monthlyHealth) : '불가';
        const mLtc = o.available ? fmt(o.monthlyLtc) : '-';
        const mTotal = o.available ? fmt(o.monthlyTotal) : '-';
        const pTotal = o.available ? fmt(o.periodTotal) : '-';
        return '<tr' + (isBest ? ' class="row-best"' : '') + '>' +
          '<td>' + o.name + (isBest ? ' ★' : '') + '<br><small style="color:#64748b">' + o.note + '</small></td>' +
          '<td class="num">' + mHealth + '</td>' +
          '<td class="num">' + mLtc + '</td>' +
          '<td class="num">' + mTotal + '</td>' +
          '<td class="num">' + pTotal + '</td>' +
          '</tr>';
      })
      .join('');
  }

  // 4. Extra Income & 1-Person Corp / ISA Optimization
  function renderExtra() {
    const res = E.calcExtraIncomeAndOptimization({
      annualSalary: val('ex-salary'),
      extraFinancialIncome: val('ex-fin'),
      extraBizRentalIncome: val('ex-biz'),
      extraPensionOtherIncome: val('ex-pension'),
      isaShiftableAmount: val('ex-isa'),
      corpMonthlySalary: val('ex-corpSalary'),
      propertyTaxBase: val('ex-prop')
    });

    $('ex-extra-monthly').textContent = fmt(res.extraTotalMonthly);
    $('ex-extra-annual').textContent = '연간 추가 ' + fmt(res.extraTotalAnnual) + ' (2천만 공제 후)';
    $('ex-combined-monthly').textContent = fmt(res.combinedMonthly);
    $('ex-base-sub').textContent = '급여 본인부담: ' + fmt(res.baseEmpTotalMonthly) + '/월';
    $('ex-isa-savings').textContent = fmt(res.isaAnnualSavings) + '/년';
    $('ex-corp-savings').textContent = (res.corpVsRegionalAnnualSavings >= 0 ? '+' : '') + fmt(res.corpVsRegionalAnnualSavings) + '/년';
    $('ex-corp-sub').textContent = '지역 ' + fmt(res.asRegionalAnnual) + ' vs 1인 법인 ' + fmt(res.corpTotalAnnual) + ' (연간)';

    const rows = [
      ['보수외 합산 연소득', fmt(res.totalExtraIncome)],
      ['보수외 공제 (연 2,000만 원) 후 부과 대상', fmt(res.taxableExtraAnnual)],
      ['보수외 추가 건강보험료 (월, 7.09%)', fmt(res.extraHealthMonthly)],
      ['보수외 추가 장기요양보험료 (월, 12.95%)', fmt(res.extraLtcMonthly)],
      ['직장 급여분 본인부담 (월, 3.545% + 장기요양)', fmt(res.baseEmpTotalMonthly)],
      ['직장 + 보수외 총 연간 납부액', fmt(res.combinedAnnual)],
      ['ISA·연금저축 이전 시 연간 절감액', fmt(res.isaAnnualSavings)],
      ['지역가입자 전환 시 연간 예상 건보료', fmt(res.asRegionalAnnual)],
      ['1인 법인 대표이사 전환 시 연간 건보료(법인+본인)', fmt(res.corpTotalAnnual)]
    ];
    $('ex-table-body').innerHTML = rows
      .map((r, idx) => '<tr' + (idx === 5 ? ' class="row-best"' : '') + '><td>' + r[0] + '</td><td class="num">' + r[1] + '</td></tr>')
      .join('');
  }

  // Bind all inputs
  document.querySelectorAll('#panel-dependent input').forEach((el) => {
    el.addEventListener('input', renderDependent);
    el.addEventListener('change', renderDependent);
  });
  document.querySelectorAll('#panel-regional input').forEach((el) => {
    el.addEventListener('input', renderRegional);
  });
  document.querySelectorAll('#panel-postjob input').forEach((el) => {
    el.addEventListener('input', renderPostJob);
    el.addEventListener('change', renderPostJob);
  });
  document.querySelectorAll('#panel-extra input').forEach((el) => {
    el.addEventListener('input', renderExtra);
  });

  // Export & Print handlers
  $('dep-print').addEventListener('click', () => window.print());

  $('reg-export-csv').addEventListener('click', () => {
    if (!lastRegional) return;
    const csv = E.buildReportCsv([
      ['구분', '금액/수치'],
      ['공단 반영 연소득(원)', lastRegional.assessedAnnualIncome],
      ['재산 1억 공제 후 과세표준(원)', lastRegional.netPropertyBase],
      ['재산 등급', lastRegional.propertyGrade],
      ['재산 점수', lastRegional.propertyPoints],
      ['월 소득보험료(원)', lastRegional.incomeHealthMonthly],
      ['월 재산보험료(원)', lastRegional.propertyHealthMonthly],
      ['월 건강보험료 합계(원)', lastRegional.totalHealthMonthly],
      ['월 장기요양보험료(원)', lastRegional.ltcMonthly],
      ['월 총 납부액(원)', lastRegional.totalMonthly],
      ['연간 총 납부액(원)', lastRegional.totalAnnual]
    ]);
    downloadCsv('2026_지역가입자_건보료_산출표.csv', csv);
  });

  $('pj-export-csv').addEventListener('click', () => {
    if (!lastPostJob) return;
    const rows = [['가입 유형', '가입 가능', '월 건보료(원)', '월 장기요양(원)', '월 합계(원)', lastPostJob.months + '개월 누적(원)']];
    lastPostJob.options.forEach((o) => {
      rows.push([
        o.name,
        o.available ? '가능' : '불가',
        o.available ? o.monthlyHealth : '',
        o.available ? o.monthlyLtc : '',
        o.available ? o.monthlyTotal : '',
        o.available ? o.periodTotal : ''
      ]);
    });
    downloadCsv('2026_퇴사후_건보료_3Way_비교.csv', E.buildReportCsv(rows));
  });

  // Initial render
  renderDependent();
  renderRegional();
  renderPostJob();
  renderExtra();
})();
