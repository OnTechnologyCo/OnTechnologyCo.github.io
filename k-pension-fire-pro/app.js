(function () {
  'use strict';
  const E = window.KPensionFireEngine;
  const $ = (id) => document.getElementById(id);

  const fmtW = (n) => `${Math.round(n || 0).toLocaleString('ko-KR')}원`;
  const fmtMan = (n) => {
    const abs = Math.abs(n || 0);
    const sign = n < 0 ? '-' : '';
    if (abs >= 100000000) {
      return `${sign}${(abs / 100000000).toFixed(2)}억 원`;
    }
    return `${sign}${Math.round(abs / 10000).toLocaleString('ko-KR')}만 원`;
  };
  const fmtPct = (r) => `${((r || 0) * 100).toFixed(1)}%`;

  const PRESETS = {
    worker30: {
      npBirthYear: 1992, npBaseMonthly: 1350000, npEarlyYears: 5, npDeferYears: 5, npInflation: 2.0, npLifeExp: 90,
      tcIncomeType: 'salary', tcAnnualIncome: 52000000, tcPensionContrib: 6000000, tcIrpContrib: 3000000, tcIsaTransfer: 20000000, tcIsaType: 'seomin', tcIsaProfit: 6000000,
      sevPay: 60000000, sevYears: 7, sevIrpYears: 10, privAnnual: 12000000, privAge: 55, privOtherIncome: 10000000,
      nhisPublicPension: 14000000, nhisFinancial: 5000000, nhisBusiness: 0, nhisPropertyBase: 350000000, nhisHasBizReg: false,
      fireCurAge: 34, fireRetAge: 55, fireLifeAge: 90, fireAssets: 90000000, fireMonthlySave: 2200000, fireMonthlyExp: 3200000, firePreRet: 6.5, firePostRet: 4.5, fireNpAge: 65, fireNpMonthly: 1350000, firePrivAge: 55, firePrivMonthly: 900000, firePrivYears: 15, fireInfl: 2.0
    },
    fire40: {
      npBirthYear: 1984, npBaseMonthly: 1550000, npEarlyYears: 5, npDeferYears: 5, npInflation: 2.0, npLifeExp: 90,
      tcIncomeType: 'salary', tcAnnualIncome: 85000000, tcPensionContrib: 6000000, tcIrpContrib: 3000000, tcIsaTransfer: 30000000, tcIsaType: 'general', tcIsaProfit: 12000000,
      sevPay: 180000000, sevYears: 15, sevIrpYears: 12, privAnnual: 15000000, privAge: 55, privOtherIncome: 12000000,
      nhisPublicPension: 18600000, nhisFinancial: 9000000, nhisBusiness: 0, nhisPropertyBase: 520000000, nhisHasBizReg: false,
      fireCurAge: 42, fireRetAge: 55, fireLifeAge: 90, fireAssets: 350000000, fireMonthlySave: 3800000, fireMonthlyExp: 4000000, firePreRet: 6.5, firePostRet: 4.5, fireNpAge: 65, fireNpMonthly: 1550000, firePrivAge: 55, firePrivMonthly: 1200000, firePrivYears: 15, fireInfl: 2.0
    },
    retire50: {
      npBirthYear: 1968, npBaseMonthly: 1650000, npEarlyYears: 5, npDeferYears: 5, npInflation: 2.0, npLifeExp: 88,
      tcIncomeType: 'salary', tcAnnualIncome: 95000000, tcPensionContrib: 6000000, tcIrpContrib: 3000000, tcIsaTransfer: 30000000, tcIsaType: 'general', tcIsaProfit: 8000000,
      sevPay: 250000000, sevYears: 22, sevIrpYears: 15, privAnnual: 18000000, privAge: 60, privOtherIncome: 20000000,
      nhisPublicPension: 19800000, nhisFinancial: 12000000, nhisBusiness: 0, nhisPropertyBase: 620000000, nhisHasBizReg: false,
      fireCurAge: 58, fireRetAge: 60, fireLifeAge: 90, fireAssets: 600000000, fireMonthlySave: 2500000, fireMonthlyExp: 4200000, firePreRet: 5.0, firePostRet: 4.0, fireNpAge: 64, fireNpMonthly: 1650000, firePrivAge: 60, firePrivMonthly: 1500000, firePrivYears: 15, fireInfl: 2.0
    },
    senior60: {
      npBirthYear: 1962, npBaseMonthly: 1400000, npEarlyYears: 3, npDeferYears: 3, npInflation: 2.0, npLifeExp: 90,
      tcIncomeType: 'business', tcAnnualIncome: 38000000, tcPensionContrib: 6000000, tcIrpContrib: 3000000, tcIsaTransfer: 0, tcIsaType: 'seomin', tcIsaProfit: 5000000,
      sevPay: 150000000, sevYears: 18, sevIrpYears: 12, privAnnual: 14000000, privAge: 65, privOtherIncome: 16000000,
      nhisPublicPension: 16800000, nhisFinancial: 8500000, nhisBusiness: 0, nhisPropertyBase: 580000000, nhisHasBizReg: false,
      fireCurAge: 64, fireRetAge: 65, fireLifeAge: 92, fireAssets: 450000000, fireMonthlySave: 1000000, fireMonthlyExp: 3200000, firePreRet: 4.5, firePostRet: 4.0, fireNpAge: 63, fireNpMonthly: 1400000, firePrivAge: 65, firePrivMonthly: 1100000, firePrivYears: 15, fireInfl: 2.0
    }
  };

  let latestSnapshot = {};

  function renderAll() {
    // 1. National Pension
    const npRes = E.analyzeNationalPensionTiming({
      birthYear: Number($('npBirthYear').value),
      baseMonthlyPension: Number($('npBaseMonthly').value),
      earlyYears: Number($('npEarlyYears').value),
      deferYears: Number($('npDeferYears').value),
      inflationRate: Number($('npInflation').value) / 100,
      lifeExpectancy: Number($('npLifeExp').value)
    });

    $('npKpis').innerHTML = `
      <div class="kpi highlight">
        <div class="kpi-label">기대수명(${npRes.lifeExpectancy}세) 최유리 전략</div>
        <div class="kpi-value">${npRes.bestStrategy}</div>
        <div class="kpi-sub">누적 ${fmtMan(npRes.bestAmount)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">정상수령 (${npRes.normalAge}세 개시)</div>
        <div class="kpi-value">${fmtW(npRes.normalMonthly)}/월</div>
        <div class="kpi-sub">조기 역전 손익분기: ${npRes.normalBeatsEarlyAge || '-'}세</div>
      </div>
      <div class="kpi warn">
        <div class="kpi-label">조기수령 (${npRes.earlyAge}세 · ${fmtPct(npRes.earlyFactor)})</div>
        <div class="kpi-value">${fmtW(npRes.earlyMonthly)}/월</div>
        <div class="kpi-sub">${npRes.earlyYears}년 앞당김 (${Math.round((1 - npRes.earlyFactor) * 100)}% 감액)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">연기수령 (${npRes.deferAge}세 · ${fmtPct(npRes.deferFactor)})</div>
        <div class="kpi-value">${fmtW(npRes.deferMonthly)}/월</div>
        <div class="kpi-sub">정상 역전 손익분기: ${npRes.deferBeatsNormalAge || '-'}세</div>
      </div>
    `;

    const maxNp = Math.max(1, npRes.cumulativeAtLifeExpectancy.early, npRes.cumulativeAtLifeExpectancy.normal, npRes.cumulativeAtLifeExpectancy.defer);
    $('npBars').innerHTML = [
      { label: `조기수령 (${npRes.earlyAge}세 개시)`, val: npRes.cumulativeAtLifeExpectancy.early, cls: 'early' },
      { label: `정상수령 (${npRes.normalAge}세 개시)`, val: npRes.cumulativeAtLifeExpectancy.normal, cls: 'normal' },
      { label: `연기수령 (${npRes.deferAge}세 개시)`, val: npRes.cumulativeAtLifeExpectancy.defer, cls: 'defer' }
    ].map((b) => `
      <div class="bar-row">
        <div class="bar-head"><span>${b.label}</span><strong>${fmtMan(b.val)} (${fmtW(b.val)})</strong></div>
        <div class="bar-track"><div class="bar-fill ${b.cls}" style="width:${Math.round((b.val / maxNp) * 100)}%"></div></div>
      </div>
    `).join('');

    $('npTableBody').innerHTML = npRes.checkpoints.map((c) => {
      const winner = c.deferCumulative >= c.normalCumulative && c.deferCumulative >= c.earlyCumulative
        ? '연기수령'
        : c.normalCumulative >= c.earlyCumulative ? '정상수령' : '조기수령';
      return `<tr>
        <td>${c.age}세 누적</td>
        <td>${fmtMan(c.earlyCumulative)}</td>
        <td>${fmtMan(c.normalCumulative)}</td>
        <td>${fmtMan(c.deferCumulative)}</td>
        <td class="tag-ok">${winner}</td>
      </tr>`;
    }).join('');

    // 2. Tax Credit & ISA
    const tcRes = E.analyzeTaxCreditAndIsa({
      incomeType: $('tcIncomeType').value,
      annualIncome: Number($('tcAnnualIncome').value),
      pensionSavingsContrib: Number($('tcPensionContrib').value),
      irpContrib: Number($('tcIrpContrib').value),
      isaTransferAmount: Number($('tcIsaTransfer').value),
      isaType: $('tcIsaType').value,
      isaNetProfit: Number($('tcIsaProfit').value)
    });

    $('tcKpis').innerHTML = `
      <div class="kpi highlight">
        <div class="kpi-label">연금계좌 예상 세액공제 환급액</div>
        <div class="kpi-value">${fmtW(tcRes.totalTaxRefund)}</div>
        <div class="kpi-sub">적용 세액공제율 ${fmtPct(tcRes.creditRate)} (지방세 포함)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">중개형 ISA 절세액 (일반계좌 대비)</div>
        <div class="kpi-value">${fmtW(tcRes.isaTaxSaved)}</div>
        <div class="kpi-sub">ISA 세금 ${fmtW(tcRes.isaTax)} vs 일반 ${fmtW(tcRes.generalAccountTax)}</div>
      </div>
      <div class="kpi highlight">
        <div class="kpi-label">연금 + ISA 통합 절세 효과</div>
        <div class="kpi-value">${fmtW(tcRes.combinedBenefit)}</div>
        <div class="kpi-sub">공제대상 합계 ${fmtMan(tcRes.totalEligibleBase)}</div>
      </div>
      <div class="kpi ${tcRes.unusedBaseLimit > 0 ? 'warn' : ''}">
        <div class="kpi-label">미사용 기본 세액공제 한도</div>
        <div class="kpi-value">${fmtMan(tcRes.unusedBaseLimit)}</div>
        <div class="kpi-sub">추가 납입 시 최대 ${fmtW(tcRes.potentialAdditionalRefund)} 더 환급</div>
      </div>
    `;

    $('tcTableBody').innerHTML = `
      <tr><td>연금저축 세액공제 대상 (한도 600만)</td><td>${fmtW(tcRes.eligiblePensionSavings)}</td><td>${fmtW(Math.round(tcRes.eligiblePensionSavings * tcRes.creditRate))}</td></tr>
      <tr><td>IRP 추가 공제 대상 (합산 한도 900만)</td><td>${fmtW(tcRes.eligibleIrp)}</td><td>${fmtW(Math.round(tcRes.eligibleIrp * tcRes.creditRate))}</td></tr>
      <tr><td>ISA 만기 연금전환 추가 공제 (10%, 최대 300만)</td><td>${fmtW(tcRes.eligibleIsaTransfer)}</td><td>${fmtW(tcRes.isaTransferRefund)}</td></tr>
      <tr><td>일반계좌 과세 (순이익 × 15.4%)</td><td>${fmtW(tcRes.isaNetProfit)}</td><td>${fmtW(tcRes.generalAccountTax)}</td></tr>
      <tr><td>중개형 ISA 과세 (비과세 ${fmtMan(tcRes.isaTaxFreeLimit)} 후 9.9%)</td><td>과세이익 ${fmtW(tcRes.isaTaxableProfit)}</td><td class="tag-ok">${fmtW(tcRes.isaTax)} (절세 ${fmtW(tcRes.isaTaxSaved)})</td></tr>
      <tr class="total-row"><td>통합 절세 합계 (환급 + ISA 절세)</td><td>—</td><td>${fmtW(tcRes.combinedBenefit)}</td></tr>
    `;

    // 3. Severance & Private Pension
    const sevRes = E.analyzeSeveranceAndPrivatePension({
      severancePay: Number($('sevPay').value),
      serviceYears: Number($('sevYears').value),
      irpPayoutYears: Number($('sevIrpYears').value),
      annualPrivateWithdrawal: Number($('privAnnual').value),
      withdrawalAge: Number($('privAge').value),
      otherTaxableIncome: Number($('privOtherIncome').value)
    });

    $('sevKpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">퇴직금 일시금 수령 시 퇴직소득세</div>
        <div class="kpi-value">${fmtW(sevRes.severance.totalTax)}</div>
        <div class="kpi-sub">실효세율 ${fmtPct(sevRes.severance.effectiveRate)} · 실수령 ${fmtMan(sevRes.severance.netLumpSum)}</div>
      </div>
      <div class="kpi highlight">
        <div class="kpi-label">IRP ${sevRes.irpPayoutYears}년 연금수령 절세액</div>
        <div class="kpi-value">${fmtW(sevRes.irpTaxSaved)}</div>
        <div class="kpi-sub">IRP 총세액 ${fmtW(sevRes.irpTotalTax)} (10년차 30% · 11년차↑ 40% 감면)</div>
      </div>
      <div class="kpi ${sevRes.privatePension.within15mLimit ? 'highlight' : 'warn'}">
        <div class="kpi-label">사적연금 1,500만 원 한도 판정</div>
        <div class="kpi-value">${sevRes.privatePension.within15mLimit ? '저율과세 통과' : '1,500만 초과'}</div>
        <div class="kpi-sub">${sevRes.privatePension.recommendedMethod}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">사적연금 예상 연간 세액 (최적)</div>
        <div class="kpi-value">${fmtW(sevRes.privatePension.bestPrivateTax)}</div>
        <div class="kpi-sub">1년차 IRP 연금수령한도: ${fmtMan(sevRes.firstYearLimit)}</div>
      </div>
    `;

    $('sevTableBody').innerHTML = `
      <tr><td>퇴직급여 근속연수공제 (${sevRes.severance.serviceYears}년)</td><td>2023~2026 현행 공제표</td><td>${fmtW(sevRes.severance.serviceDeduction)}</td></tr>
      <tr><td>환산급여 / 환산급여공제</td><td>${fmtW(sevRes.severance.convertedPay)} / ${fmtW(sevRes.severance.convertedDeduction)}</td><td>과표 ${fmtW(sevRes.severance.convertedTaxBase)}</td></tr>
      <tr><td>일시금 퇴직소득세 (국세 + 지방세 10%)</td><td>${fmtW(sevRes.severance.nationalTax)} + ${fmtW(sevRes.severance.localTax)}</td><td>${fmtW(sevRes.severance.totalTax)}</td></tr>
      <tr><td>IRP ${sevRes.irpPayoutYears}년 연금수령 세액</td><td>1~10년차 30% · 11년차↑ 40% 감면</td><td class="tag-ok">${fmtW(sevRes.irpTotalTax)} (절세 ${fmtW(sevRes.irpTaxSaved)})</td></tr>
      <tr><td>사적연금 저율 연금소득세 (${sevRes.privatePension.withdrawalAge}세)</td><td>${fmtPct(sevRes.privatePension.lowPensionRate)} (연 1,500만 이하 시)</td><td>${fmtW(sevRes.privatePension.lowRateTax)}</td></tr>
      <tr><td>사적연금 16.5% 분리과세 vs 종합과세 증분</td><td>1,500만 초과 시 선택 비교</td><td>16.5%: ${fmtW(sevRes.privatePension.separate165Tax)} / 종합: ${fmtW(sevRes.privatePension.comprehensiveIncrementalTax)}</td></tr>
    `;

    // 4. NHIS Dependent & FIRE
    const nhisRes = E.analyzeNhisDependent({
      publicPensionAnnual: Number($('nhisPublicPension').value),
      financialIncomeAnnual: Number($('nhisFinancial').value),
      businessIncomeAnnual: Number($('nhisBusiness').value),
      hasBusinessReg: $('nhisHasBizReg').checked,
      propertyTaxBase: Number($('nhisPropertyBase').value)
    });

    $('nhisResultBox').innerHTML = `
      <div class="kpi ${nhisRes.eligible ? 'highlight' : 'danger'}">
        <div class="kpi-label">건강보험 피부양자 자격 판정</div>
        <div class="kpi-value">${nhisRes.eligible ? '자격 유지 가능 (통과)' : '피부양자 탈락 위험'}</div>
        <div class="kpi-sub">
          건보 합산소득: ${fmtMan(nhisRes.totalCountedIncome)} · 재산과표: ${fmtMan(nhisRes.propertyTaxBase)}
          ${nhisRes.eligible ? ` · 소득 여유분 ${fmtMan(nhisRes.headroomIncome)}` : ` · 예상 지역건보료 월 약 ${fmtW(nhisRes.estimatedMonthlyLocalPremium)} (연 ${fmtMan(nhisRes.estimatedAnnualLocalPremium)})`}
        </div>
        ${nhisRes.reasons.length ? `<ul class="alert-list">${nhisRes.reasons.map((r) => `<li class="tag-danger">${r}</li>`).join('')}</ul>` : '<p class="muted" style="margin:6px 0 0;">팁: 사적연금(IRP·연금저축) 저율 분리과세 수령액과 ISA 비과세·분리과세 수익은 건보료 소득에 합산되지 않습니다.</p>'}
      </div>
    `;

    const fireRes = E.simulateFireCashflow({
      currentAge: Number($('fireCurAge').value),
      retireAge: Number($('fireRetAge').value),
      lifeExpectancy: Number($('fireLifeAge').value),
      currentAssets: Number($('fireAssets').value),
      monthlySavings: Number($('fireMonthlySave').value),
      monthlyExpenseToday: Number($('fireMonthlyExp').value),
      preRetireReturn: Number($('firePreRet').value) / 100,
      postRetireReturn: Number($('firePostRet').value) / 100,
      nationalPensionAge: Number($('fireNpAge').value),
      nationalPensionMonthlyToday: Number($('fireNpMonthly').value),
      privatePensionStartAge: Number($('firePrivAge').value),
      privatePensionMonthlyToday: Number($('firePrivMonthly').value),
      privatePensionYears: Number($('firePrivYears').value),
      inflationRate: Number($('fireInfl').value) / 100
    });

    $('fireKpis').innerHTML = `
      <div class="kpi ${fireRes.isSustainable ? 'highlight' : 'danger'}">
        <div class="kpi-label">노후 자산 지속성 (${fireRes.lifeExpectancy}세 기준)</div>
        <div class="kpi-value">${fireRes.isSustainable ? '고갈 없음 (유지)' : `${fireRes.depletionAge}세 고갈`}</div>
        <div class="kpi-sub">${fireRes.isSustainable ? `${fireRes.lifeExpectancy}세 잔여자산 ${fmtMan(fireRes.finalBalance)}` : '저축액 상향 또는 은퇴연령·지출 조정 필요'}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">은퇴 시점(${fireRes.retireAge}세) 예상 자산</div>
        <div class="kpi-value">${fmtMan(fireRes.assetsAtRetirement)}</div>
        <div class="kpi-sub">${fmtW(fireRes.assetsAtRetirement)}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">순수 4% 룰 FIRE 목표 자산</div>
        <div class="kpi-value">${fmtMan(fireRes.fireTargetPure4Pct)}</div>
        <div class="kpi-sub">연간 생활비 × 25배 (현재가치)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">국민연금 보정 FIRE 목표 자산</div>
        <div class="kpi-value">${fmtMan(fireRes.fireTargetPensionAdjusted)}</div>
        <div class="kpi-sub">국민연금 보전 반영 실질 목표</div>
      </div>
    `;

    $('fireTableBody').innerHTML = fireRes.rows.map((r) => `
      <tr class="${r.endBalance === 0 && r.phase === '은퇴기' ? 'tag-danger' : ''}">
        <td>${r.age}세</td>
        <td>${r.phase}</td>
        <td>${fmtMan(r.startBalance)}</td>
        <td>${r.contribution ? fmtMan(r.contribution) : '-'}</td>
        <td>${r.pensionInflow ? fmtMan(r.pensionInflow) : '-'}</td>
        <td>${r.expense ? fmtMan(r.expense) : '-'}</td>
        <td>${fmtMan(r.investmentReturn)}</td>
        <td><strong>${fmtMan(r.endBalance)}</strong></td>
      </tr>
    `).join('');

    latestSnapshot = {
      generatedAt: new Date().toISOString(),
      nationalPension: npRes,
      taxCreditAndIsa: tcRes,
      severanceAndPrivatePension: sevRes,
      nhisDependent: nhisRes,
      fireSimulation: fireRes
    };
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // Tabs
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.tab).classList.add('active');
    });
  });

  // Presets
  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      Object.entries(p).forEach(([k, v]) => {
        const el = $(k);
        if (!el) return;
        if (el.type === 'checkbox') el.checked = Boolean(v);
        else el.value = v;
      });
      renderAll();
    });
  });

  // Inputs
  document.querySelectorAll('input, select').forEach((el) => {
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  // Exports
  $('btnExportCsv').addEventListener('click', () => {
    if (!latestSnapshot.fireSimulation) return;
    downloadFile(E.toCsv(latestSnapshot.fireSimulation.rows), 'k-pension-fire-cashflow.csv', 'text/csv;charset=utf-8');
  });
  $('btnExportJson').addEventListener('click', () => {
    downloadFile(JSON.stringify(latestSnapshot, null, 2), 'k-pension-fire-report.json', 'application/json;charset=utf-8');
  });
  $('btnPrintPdf').addEventListener('click', () => window.print());

  renderAll();
})();
