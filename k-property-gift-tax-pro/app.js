(function () {
  'use strict';

  const E = window.KPropertyTaxEngine;
  const STORAGE_KEY = 'k_property_gift_tax_pro_v1';

  const $ = (id) => document.getElementById(id);
  const fmtWon = (n) => `${Math.round(Number(n) || 0).toLocaleString('ko-KR')}원`;
  const fmtPct = (r) => `${((Number(r) || 0) * 100).toFixed(2)}%`;

  function fmtManEok(n) {
    const v = Math.round(Number(n) || 0);
    if (v === 0) return '0원';
    const eok = Math.floor(Math.abs(v) / 100000000);
    const man = Math.round((Math.abs(v) % 100000000) / 10000);
    const sign = v < 0 ? '-' : '';
    if (eok > 0 && man > 0) return `${sign}${eok}억 ${man.toLocaleString('ko-KR')}만원`;
    if (eok > 0) return `${sign}${eok}억원`;
    return `${sign}${man.toLocaleString('ko-KR')}만원`;
  }

  function readState() {
    return {
      acqPrice: Number($('acqPrice').value) || 0,
      acqType: $('acqType').value,
      acqHouseCount: Number($('acqHouseCount').value) || 1,
      acqBenefit: $('acqBenefit').value,
      acqBondRate: Number($('acqBondRate').value) || 12,
      acqAdjusted: $('acqAdjusted').checked,
      acqOver85: $('acqOver85').checked,
      acqCorp: $('acqCorp').checked,

      cgtSalePrice: Number($('cgtSalePrice').value) || 0,
      cgtBuyPrice: Number($('cgtBuyPrice').value) || 0,
      cgtExpenses: Number($('cgtExpenses').value) || 0,
      cgtType: $('cgtType').value,
      cgtHoldYears: Number($('cgtHoldYears').value) || 0,
      cgtLiveYears: Number($('cgtLiveYears').value) || 0,
      cgtHouseCount: Number($('cgtHouseCount').value) || 1,
      cgtOneHouseExempt: $('cgtOneHouseExempt').checked,
      cgtApplyHeavy: $('cgtApplyHeavy').checked,
      cgtBasicDed: $('cgtBasicDed').checked,

      giftAmount: Number($('giftAmount').value) || 0,
      giftRel: $('giftRel').value,
      giftMarriage: Number($('giftMarriage').value) || 0,
      giftPrior: Number($('giftPrior').value) || 0,
      giftPriorTax: Number($('giftPriorTax').value) || 0,
      giftSkipGen: $('giftSkipGen').checked,
      giftReportCredit: $('giftReportCredit').checked,
      giftDebt: Number($('giftDebt').value) || 0,
      giftOrigBuy: Number($('giftOrigBuy').value) || 0,
      giftHoldYears: Number($('giftHoldYears').value) || 0,

      inhAssets: Number($('inhAssets').value) || 0,
      inhPriorGifts: Number($('inhPriorGifts').value) || 0,
      inhDebts: Number($('inhDebts').value) || 0,
      inhSpouseActual: Number($('inhSpouseActual').value) || 0,
      inhChildren: Number($('inhChildren').value) || 0,
      inhFinancial: Number($('inhFinancial').value) || 0,
      inhCohabit: Number($('inhCohabit').value) || 0,
      inhPriorTax: Number($('inhPriorTax').value) || 0,
      inhHasSpouse: $('inhHasSpouse').checked,
      inhReportCredit: $('inhReportCredit').checked,
    };
  }

  function applyState(s) {
    if (!s || typeof s !== 'object') return;
    Object.keys(s).forEach((k) => {
      const el = $(k);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = Boolean(s[k]);
      else el.value = s[k];
    });
  }

  let lastComputed = { acq: null, cgt: null, gift: null, cmp: null, inh: null };

  function renderAll() {
    const s = readState();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch (_) {}

    // 1. 취득세
    const acq = E.calculateAcquisitionTax({
      price: s.acqPrice,
      propertyType: s.acqType,
      houseCountAfter: s.acqHouseCount,
      isAdjustedArea: s.acqAdjusted,
      isCorporate: s.acqCorp,
      areaOver85: s.acqOver85,
      benefitType: s.acqBenefit,
      bondDiscountRate: s.acqBondRate,
    });
    lastComputed.acq = acq;
    $('acqResult').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">총 취득세금 합계</div><div class="kpi-val warn">${fmtWon(acq.totalTax)}</div></div>
        <div class="kpi"><div class="kpi-label">실효 취득세율</div><div class="kpi-val">${fmtPct(acq.combinedTaxRate)}</div></div>
        <div class="kpi"><div class="kpi-label">부대비용 (채권·인지·법무사)</div><div class="kpi-val">${fmtWon(acq.totalExtraCosts)}</div></div>
        <div class="kpi"><div class="kpi-label">총 필요자금 (매매가+세금+비용)</div><div class="kpi-val ok">${fmtManEok(acq.totalCashNeeded)}</div></div>
      </div>
      <span class="pill ${acq.acqRate >= 0.08 ? 'danger' : 'ok'}">${acq.regimeLabel}</span>
      <span class="pill ok" style="margin-left:6px">${acq.benefitNote} (${fmtWon(acq.benefitApplied)} 절감)</span>
      <div class="table-wrap">
        <table>
          <thead><tr><th>세목 / 비용 항목</th><th>적용률 / 기준</th><th>금액</th></tr></thead>
          <tbody>
            <tr><td>취득세 (감면 후)</td><td>${fmtPct(acq.acqRate)} (감면 -${fmtWon(acq.benefitApplied)})</td><td>${fmtWon(acq.acquisitionTax)}</td></tr>
            <tr><td>지방교육세</td><td>${fmtPct(acq.eduRate)}</td><td>${fmtWon(acq.localEduTax)}</td></tr>
            <tr><td>농어촌특별세</td><td>${fmtPct(acq.ruralRate)}</td><td>${fmtWon(acq.ruralSpecialTax)}</td></tr>
            <tr><td>인지세 (전자계약 제외 기준)</td><td>구간 정액</td><td>${fmtWon(acq.stampTax)}</td></tr>
            <tr><td>국민주택채권 할인비용 (추정)</td><td>매입액 ${fmtWon(acq.bondPurchaseAmount)} × ${s.acqBondRate}%</td><td>${fmtWon(acq.estBondDiscountCost)}</td></tr>
            <tr><td>법무사 보수 + 등기수수료 (추정)</td><td>구간 추정</td><td>${fmtWon(acq.estLawyerFee)}</td></tr>
          </tbody>
        </table>
      </div>
    `;

    // 2. 양도소득세 + 중과유예 vs 중과 비교
    const cgt = E.calculateCapitalGainsTax({
      salePrice: s.cgtSalePrice,
      buyPrice: s.cgtBuyPrice,
      expenses: s.cgtExpenses,
      propertyType: s.cgtType,
      isOneHouseExempt: s.cgtOneHouseExempt,
      holdYears: s.cgtHoldYears,
      liveYears: s.cgtLiveYears,
      houseCount: s.cgtHouseCount,
      applyHeavyTax: s.cgtApplyHeavy,
      applyBasicDeduction: s.cgtBasicDed,
    });
    const cgtDefer = E.calculateCapitalGainsTax({
      salePrice: s.cgtSalePrice,
      buyPrice: s.cgtBuyPrice,
      expenses: s.cgtExpenses,
      propertyType: s.cgtType,
      isOneHouseExempt: s.cgtOneHouseExempt,
      holdYears: s.cgtHoldYears,
      liveYears: s.cgtLiveYears,
      houseCount: Math.max(2, s.cgtHouseCount),
      applyHeavyTax: false,
      applyBasicDeduction: s.cgtBasicDed,
    });
    const cgtHeavy = E.calculateCapitalGainsTax({
      salePrice: s.cgtSalePrice,
      buyPrice: s.cgtBuyPrice,
      expenses: s.cgtExpenses,
      propertyType: s.cgtType,
      isOneHouseExempt: false,
      holdYears: s.cgtHoldYears,
      liveYears: s.cgtLiveYears,
      houseCount: Math.max(2, s.cgtHouseCount),
      applyHeavyTax: true,
      applyBasicDeduction: s.cgtBasicDed,
    });
    lastComputed.cgt = cgt;
    $('cgtResult').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">총 양도차익</div><div class="kpi-val">${fmtWon(cgt.totalGain)}</div></div>
        <div class="kpi"><div class="kpi-label">총 납부세액 (국세+지방세)</div><div class="kpi-val ${cgt.totalTax === 0 ? 'ok' : 'warn'}">${fmtWon(cgt.totalTax)}</div></div>
        <div class="kpi"><div class="kpi-label">장기보유특별공제 (${fmtPct(cgt.lthRate)})</div><div class="kpi-val ok">${fmtWon(cgt.lthDeduction)}</div></div>
        <div class="kpi"><div class="kpi-label">세후 순수익</div><div class="kpi-val ok">${fmtManEok(cgt.netProfitAfterTax)}</div></div>
      </div>
      <span class="pill ${cgt.totalTax === 0 ? 'ok' : 'warn'}">${cgt.exemptNote}</span>
      <span class="pill" style="margin-left:6px; background:rgba(148,163,184,0.16); color:#e2e8f0;">${cgt.appliedRateLabel}</span>
      <div class="table-wrap">
        <table>
          <thead><tr><th>계산 단계</th><th>비고</th><th>금액</th></tr></thead>
          <tbody>
            <tr><td>전체 양도차익 (매도가-매수가-경비)</td><td>필요경비 ${fmtWon(cgt.expenses)} 차감</td><td>${fmtWon(cgt.totalGain)}</td></tr>
            <tr><td>1주택 비과세 차익</td><td>12억 이하 비과세 / 초과 안분</td><td>-${fmtWon(cgt.exemptGain)}</td></tr>
            <tr><td>과세대상 양도차익</td><td>장특공제 전</td><td>${fmtWon(cgt.taxableGain)}</td></tr>
            <tr><td>장기보유특별공제</td><td>보유 ${s.cgtHoldYears}년 / 거주 ${s.cgtLiveYears}년 (${fmtPct(cgt.lthRate)})</td><td>-${fmtWon(cgt.lthDeduction)}</td></tr>
            <tr><td>양도소득 과세표준</td><td>기본공제 -${fmtWon(cgt.basicDeduction)}</td><td>${fmtWon(cgt.taxBase)}</td></tr>
            <tr><td>양도소득세 (국세) + 지방소득세 (10%)</td><td>실효세율 ${fmtPct(cgt.effectiveRate)}</td><td>${fmtWon(cgt.nationalTax)} + ${fmtWon(cgt.localIncomeTax)} = <strong>${fmtWon(cgt.totalTax)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      ${s.cgtType === 'house' ? `
      <p class="note"><strong>다주택 중과 유예 vs 중과 시뮬레이션 (${Math.max(2, s.cgtHouseCount)}주택 기준):</strong>
        중과유예(일반세율+장특공제) <strong>${fmtWon(cgtDefer.totalTax)}</strong> vs 중과적용(장특배제+${Math.max(2, s.cgtHouseCount) === 2 ? 20 : 30}%p) <strong>${fmtWon(cgtHeavy.totalTax)}</strong>
        → 중과유예 기간 매도 시 <strong style="color:#86efac">${fmtWon(Math.max(0, cgtHeavy.totalTax - cgtDefer.totalTax))} 절세</strong>
      </p>` : ''}
    `;

    // 3. 증여세 & 부담부증여 비교
    const gift = E.calculateGiftTax({
      giftAmount: s.giftAmount,
      relationship: s.giftRel,
      marriageBirthDeduction: s.giftMarriage,
      priorGifts10y: s.giftPrior,
      priorTaxPaid: s.giftPriorTax,
      skipGeneration: s.giftSkipGen,
      applyReportCredit: s.giftReportCredit,
    });
    const cmp = E.compareBurdenedGift({
      propertyValue: s.giftAmount,
      debtAmount: s.giftDebt,
      originalBuyPrice: s.giftOrigBuy,
      relationship: s.giftRel,
      marriageBirthDeduction: s.giftMarriage,
      priorGifts10y: s.giftPrior,
      priorTaxPaid: s.giftPriorTax,
      skipGeneration: s.giftSkipGen,
      applyReportCredit: s.giftReportCredit,
      holdYears: s.giftHoldYears,
      houseCount: 2,
    });
    lastComputed.gift = gift;
    lastComputed.cmp = cmp;
    $('giftResult').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">단순증여 최종 납부세액</div><div class="kpi-val ${gift.finalTax === 0 ? 'ok' : 'warn'}">${fmtWon(gift.finalTax)}</div></div>
        <div class="kpi"><div class="kpi-label">총 증여재산공제</div><div class="kpi-val ok">${fmtWon(gift.totalDeduction)}</div></div>
        <div class="kpi"><div class="kpi-label">과세표준 / 한계세율</div><div class="kpi-val">${fmtWon(gift.taxBase)} (${fmtPct(gift.marginalRate)})</div></div>
        <div class="kpi"><div class="kpi-label">부담부증여 합산세액</div><div class="kpi-val ${cmp.savingsWithBurdened > 0 ? 'ok' : 'danger'}">${fmtWon(cmp.burdenedTotalTax)}</div></div>
      </div>
      <span class="pill ${cmp.savingsWithBurdened > 0 ? 'ok' : 'warn'}">${cmp.recommendation}</span>
      <div class="table-wrap">
        <table>
          <thead><tr><th>증여 방식 비교</th><th>증여세 (수증자)</th><th>양도세 (증여자)</th><th>총 합산 세액</th></tr></thead>
          <tbody>
            <tr><td>단순증여 (${fmtManEok(cmp.propertyValue)} 전액)</td><td>${fmtWon(cmp.simpleGiftTax)}</td><td>0원</td><td><strong>${fmtWon(cmp.simpleGiftTax)}</strong></td></tr>
            <tr><td>부담부증여 (순증여 ${fmtManEok(cmp.netGiftValue)} + 채무 ${fmtManEok(cmp.debtAmount)})</td><td>${fmtWon(cmp.burdenedGiftTax)}</td><td>${fmtWon(cmp.burdenedCgtTax)}</td><td><strong>${fmtWon(cmp.burdenedTotalTax)}</strong></td></tr>
          </tbody>
        </table>
      </div>
      <p class="note">기본공제 ${fmtWon(gift.baseDeduction)} + 혼인·출산 추가공제 ${fmtWon(gift.marriageBirthDeduction)} | 세대생략 할증 ${fmtWon(gift.skipSurcharge)} | 자진신고 공제 -${fmtWon(gift.reportCredit)}</p>
    `;

    // 4. 상속세
    const inh = E.calculateInheritanceTax({
      totalAssets: s.inhAssets,
      priorGifts10y: s.inhPriorGifts,
      debtsAndFuneral: s.inhDebts,
      hasSpouse: s.inhHasSpouse,
      spouseActualInherited: s.inhSpouseActual,
      childCount: s.inhChildren,
      netFinancialAssets: s.inhFinancial,
      cohabitingHouseValue: s.inhCohabit,
      priorGiftTaxPaid: s.inhPriorTax,
      applyReportCredit: s.inhReportCredit,
    });
    lastComputed.inh = inh;
    $('inheritResult').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">상속세 과세가액</div><div class="kpi-val">${fmtManEok(inh.taxableEstate)}</div></div>
        <div class="kpi"><div class="kpi-label">총 상속공제 합계</div><div class="kpi-val ok">${fmtManEok(inh.totalDeduction)}</div></div>
        <div class="kpi"><div class="kpi-label">과세표준 / 한계세율</div><div class="kpi-val">${fmtWon(inh.taxBase)} (${fmtPct(inh.marginalRate)})</div></div>
        <div class="kpi"><div class="kpi-label">최종 납부 상속세</div><div class="kpi-val ${inh.finalTax === 0 ? 'ok' : 'warn'}">${fmtWon(inh.finalTax)}</div></div>
      </div>
      <span class="pill ok">${inh.basicChoiceLabel}</span>
      <span class="pill" style="margin-left:6px; background:rgba(148,163,184,0.16); color:#e2e8f0;">실효세율 ${fmtPct(inh.effectiveRate)}</span>
      <div class="table-wrap">
        <table>
          <thead><tr><th>상속공제 및 세액 항목</th><th>비고</th><th>금액</th></tr></thead>
          <tbody>
            <tr><td>기초+인적 vs 일괄공제</td><td>${inh.basicChoiceLabel}</td><td>-${fmtWon(inh.basicOrLumpDeduction)}</td></tr>
            <tr><td>배우자 상속공제</td><td>법정상속분 한도 ${fmtWon(inh.spouseLegalLimit)}</td><td>-${fmtWon(inh.spouseDeduction)}</td></tr>
            <tr><td>금융재산 상속공제</td><td>순금융재산 20% (최대 2억)</td><td>-${fmtWon(inh.financialDeduction)}</td></tr>
            <tr><td>동거주택 상속공제</td><td>10년 무주택 동거 (최대 6억)</td><td>-${fmtWon(inh.cohabitingDeduction)}</td></tr>
            <tr><td>산출세액 (5단계 누진)</td><td>과세표준 ${fmtWon(inh.taxBase)}</td><td>${fmtWon(inh.calculatedTax)}</td></tr>
            <tr><td>자진신고 세액공제 (3%) 및 기납부세액</td><td>기납부 -${fmtWon(inh.priorGiftTaxPaid)}</td><td>-${fmtWon(inh.reportCredit + inh.priorGiftTaxPaid)}</td></tr>
            <tr><td><strong>최종 납부 상속세</strong></td><td>6개월 이내 신고 기준</td><td><strong>${fmtWon(inh.finalTax)}</strong></td></tr>
          </tbody>
        </table>
      </div>
    `;
  }

  // 탭 전환
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      $(`panel-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // 프리셋 버튼
  const PRESETS = {
    'acq-first': { acqPrice: 750000000, acqType: 'house', acqHouseCount: 1, acqBenefit: 'first_time', acqAdjusted: false, acqOver85: false, acqCorp: false },
    'acq-newborn': { acqPrice: 1000000000, acqType: 'house', acqHouseCount: 1, acqBenefit: 'newborn', acqAdjusted: true, acqOver85: false, acqCorp: false },
    'acq-multi': { acqPrice: 1000000000, acqType: 'house', acqHouseCount: 2, acqBenefit: 'none', acqAdjusted: true, acqOver85: true, acqCorp: false },
    'cgt-1house': { cgtSalePrice: 1500000000, cgtBuyPrice: 1000000000, cgtExpenses: 35000000, cgtType: 'house', cgtHoldYears: 10, cgtLiveYears: 10, cgtHouseCount: 1, cgtOneHouseExempt: true, cgtApplyHeavy: false, cgtBasicDed: true },
    'cgt-multi': { cgtSalePrice: 1300000000, cgtBuyPrice: 900000000, cgtExpenses: 30000000, cgtType: 'house', cgtHoldYears: 6, cgtLiveYears: 0, cgtHouseCount: 2, cgtOneHouseExempt: false, cgtApplyHeavy: false, cgtBasicDed: true },
    'gift-marriage': { giftAmount: 150000000, giftRel: 'adult_child', giftMarriage: 100000000, giftPrior: 0, giftPriorTax: 0, giftSkipGen: false, giftReportCredit: true, giftDebt: 0, giftOrigBuy: 0 },
    'gift-burden': { giftAmount: 800000000, giftRel: 'adult_child', giftMarriage: 100000000, giftPrior: 0, giftPriorTax: 0, giftSkipGen: false, giftReportCredit: true, giftDebt: 300000000, giftOrigBuy: 600000000, giftHoldYears: 6 },
    'gift-spouse': { giftAmount: 700000000, giftRel: 'spouse', giftMarriage: 0, giftPrior: 0, giftPriorTax: 0, giftSkipGen: false, giftReportCredit: true, giftDebt: 0, giftOrigBuy: 0 },
    'inh-std': { inhAssets: 2200000000, inhPriorGifts: 0, inhDebts: 100000000, inhSpouseActual: 500000000, inhChildren: 2, inhFinancial: 1000000000, inhCohabit: 600000000, inhPriorTax: 0, inhHasSpouse: true, inhReportCredit: true },
    'inh-single': { inhAssets: 1000000000, inhPriorGifts: 0, inhDebts: 50000000, inhSpouseActual: 0, inhChildren: 2, inhFinancial: 200000000, inhCohabit: 0, inhPriorTax: 0, inhHasSpouse: false, inhReportCredit: true },
  };

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyState(PRESETS[btn.dataset.preset]);
      renderAll();
    });
  });

  // 입력 바인딩
  document.querySelectorAll('input, select').forEach((el) => {
    if (el.type === 'file') return;
    el.addEventListener('input', renderAll);
    el.addEventListener('change', renderAll);
  });

  // CSV 내보내기
  $('btnExportCsv').addEventListener('click', () => {
    const { acq, cgt, gift, cmp, inh } = lastComputed;
    const rows = [
      { section: '취득세', label: '총 취득세금 합계', amount: acq.totalTax, note: acq.regimeLabel },
      { section: '취득세', label: '취득 부대비용 추정', amount: acq.totalExtraCosts, note: '채권할인+인지세+법무사' },
      { section: '취득세', label: '총 필요자금', amount: acq.totalCashNeeded, note: acq.benefitNote },
      { section: '양도소득세', label: '총 양도차익', amount: cgt.totalGain, note: cgt.exemptNote },
      { section: '양도소득세', label: '장기보유특별공제', amount: cgt.lthDeduction, note: fmtPct(cgt.lthRate) },
      { section: '양도소득세', label: '총 납부 양도소득세', amount: cgt.totalTax, note: cgt.appliedRateLabel },
      { section: '증여세', label: '단순증여 최종세액', amount: gift.finalTax, note: `공제 ${fmtWon(gift.totalDeduction)}` },
      { section: '증여세', label: '부담부증여 합산세액', amount: cmp.burdenedTotalTax, note: cmp.recommendation },
      { section: '상속세', label: '상속세 과세가액', amount: inh.taxableEstate, note: inh.basicChoiceLabel },
      { section: '상속세', label: '총 상속공제', amount: inh.totalDeduction, note: `배우자 ${fmtWon(inh.spouseDeduction)}` },
      { section: '상속세', label: '최종 납부 상속세', amount: inh.finalTax, note: `실효세율 ${fmtPct(inh.effectiveRate)}` },
    ];
    const csv = E.buildSummaryCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'k-property-gift-tax-2026-summary.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // JSON 저장/불러오기
  $('btnExportJson').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(readState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'k-property-gift-tax-scenario.json';
    a.click();
    URL.revokeObjectURL(a.href);
  });
  $('btnImportJson').addEventListener('click', () => $('fileImportJson').click());
  $('fileImportJson').addEventListener('change', (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        applyState(JSON.parse(String(reader.result)));
        renderAll();
      } catch (_) {
        alert('올바른 시나리오 JSON 파일이 아닙니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btnPrint').addEventListener('click', () => window.print());

  // 초기 복원 및 렌더링
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) applyState(JSON.parse(saved));
  } catch (_) {}
  renderAll();
})();
