(function () {
  'use strict';
  const E = window.KLeaseEngine;
  const $ = (id) => document.getElementById(id);
  const won = (n) => Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';

  // Tab switching
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      const panel = $('tab-' + btn.dataset.tab);
      if (panel) panel.classList.add('active');
    });
  });

  // Set default ref date = today
  const todayISO = new Date().toISOString().slice(0, 10);
  if ($('tl-ref') && !$('tl-ref').value) $('tl-ref').value = todayISO;

  function renderConversionAndCap() {
    const mode = $('conv-mode').value;
    const isJ2W = mode === 'jeonse_to_wolse';
    $('lbl-new-dep').classList.toggle('hidden', !isJ2W);
    $('lbl-curr-rent').classList.toggle('hidden', isJ2W);
    $('lbl-target-rent').classList.toggle('hidden', isJ2W);

    const res = E.calcConversion({
      mode,
      propertyType: $('conv-type').value,
      bokBaseRate: $('conv-bok').value,
      conversionRate: $('conv-rate').value,
      currentDeposit: $('conv-curr-dep').value,
      newDeposit: $('conv-new-dep').value,
      currentMonthlyRent: $('conv-curr-rent').value,
      targetMonthlyRent: $('conv-target-rent').value,
      loanRate: $('conv-loan-rate').value
    });

    const capPill = res.exceedsLegalCap
      ? `<span class="pill danger">법정 상한(${res.legalCapRate}%) 초과!</span>`
      : `<span class="pill ok">법정 상한(${res.legalCapRate}%) 이내</span>`;

    if (isJ2W) {
      $('conv-result').innerHTML = `
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">전환 월세</div><div class="kpi-val">${won(res.monthlyRent)}</div></div>
          <div class="kpi"><div class="kpi-label">법정 상한 기준 최대 월세</div><div class="kpi-val">${won(res.legalMaxMonthlyRent)}</div></div>
          <div class="kpi"><div class="kpi-label">동일 금액 대출 월이자 (${res.loanRate}%)</div><div class="kpi-val">${won(res.loanMonthlyInterest)}</div></div>
        </div>
        ${capPill}
        <p class="note">${res.recommendation}</p>
      `;
    } else {
      $('conv-result').innerHTML = `
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">전환 후 총 보증금</div><div class="kpi-val">${won(res.convertedDeposit)}</div></div>
          <div class="kpi"><div class="kpi-label">추가 필요 보증금</div><div class="kpi-val">${won(res.addedDeposit)}</div></div>
          <div class="kpi"><div class="kpi-label">증액분 대출 월이자 (${res.loanRate}%)</div><div class="kpi-val">${won(res.loanMonthlyInterest)}</div></div>
        </div>
        ${capPill}
        <p class="note">${res.recommendation}</p>
      `;
    }

    const cap = E.calcRentCap5Pct({
      propertyType: $('conv-type').value,
      bokBaseRate: $('conv-bok').value,
      conversionRate: $('conv-rate').value,
      prevDeposit: $('cap-prev-dep').value,
      prevMonthlyRent: $('cap-prev-rent').value,
      nextDeposit: $('cap-next-dep').value,
      nextMonthlyRent: $('cap-next-rent').value
    });

    $('cap-result').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">환산 증액률</div><div class="kpi-val">${cap.increasePct}%</div></div>
        <div class="kpi"><div class="kpi-label">제안 보증금 기준 최대 월세</div><div class="kpi-val">${won(cap.maxMonthlyGivenNextDeposit)}</div></div>
        <div class="kpi"><div class="kpi-label">제안 월세 기준 최대 보증금</div><div class="kpi-val">${won(cap.maxDepositGivenNextMonthly)}</div></div>
      </div>
      <span class="pill ${cap.isWithinCap ? 'ok' : 'danger'}">${cap.isWithinCap ? '5% 법정 증액 상한 적합' : '5% 상한 초과 (환산 초과액 ' + won(cap.excessConverted) + ')'}</span>
      <p class="note">단순 각 5% 상한 참고: 보증금 ${won(cap.simpleMaxDeposit)} / 월세 ${won(cap.simpleMaxMonthly)}</p>
    `;
  }

  function renderBrokerage() {
    const res = E.calcBrokerageFee({
      category: $('brk-cat').value,
      price: $('brk-price').value,
      monthlyRent: $('brk-rent').value,
      vatMode: $('brk-vat').value,
      customRate: $('brk-custom-rate').value
    });
    $('brk-result').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">환산 거래금액</div><div class="kpi-val">${won(res.transactionAmount)}</div></div>
        <div class="kpi"><div class="kpi-label">적용 요율 (상한 ${res.capRate}%)</div><div class="kpi-val">${res.appliedRate}%</div></div>
        <div class="kpi"><div class="kpi-label">중개보수 (VAT 별도)</div><div class="kpi-val">${won(res.brokerageFee)}</div></div>
        <div class="kpi"><div class="kpi-label">부가세(VAT) 포함 총액</div><div class="kpi-val">${won(res.totalFee)}</div></div>
      </div>
      <span class="pill ok">${res.bracketLabel}</span>
      ${res.capApplied ? `<span class="pill warn">법정 한도액(${won(res.feeLimit)}) 적용됨</span>` : ''}
      ${res.leaseCalcNote ? `<p class="note">${res.leaseCalcNote}</p>` : ''}
    `;
  }

  function renderTaxCredit() {
    const res = E.calcRentTaxCredit({
      annualSalary: $('tax-salary').value,
      monthlyRent: $('tax-rent').value,
      monthsPaid: $('tax-months').value,
      isHomeless: $('tax-homeless').checked,
      meetsHousingSpec: $('tax-spec').checked
    });
    $('tax-result').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">연간 월세 합계 (한도 1,000만)</div><div class="kpi-val">${won(res.annualRent)}</div></div>
        <div class="kpi"><div class="kpi-label">월세 세액공제 환급 (${res.creditRatePct}%+지방세)</div><div class="kpi-val">${won(res.totalTaxCreditRefund)}</div></div>
        <div class="kpi"><div class="kpi-label">현금영수증 소득공제 예상 환급</div><div class="kpi-val">${won(res.cashReceiptRefund)}</div></div>
      </div>
      <span class="pill ${res.betterOption === 'tax_credit' ? 'ok' : 'warn'}">
        추천: ${res.betterOption === 'tax_credit' ? '월세 세액공제 유리 (+' + won(res.advantageAmount) + ')' : '현금영수증 소득공제 선택 권장'}
      </span>
      ${res.ineligibleReason ? `<p class="note">※ ${res.ineligibleReason}</p>` : '<p class="note">※ 확정일자 유무와 무관하게 주민등록 전입 + 임대차계약서 + 이체확인증으로 연말정산/경정청구(5년 이내) 가능합니다.</p>'}
    `;
  }

  function renderTimeline() {
    const res = E.calcLeaseTimeline({
      propertyType: $('tl-type').value,
      endDate: $('tl-end').value,
      refDate: $('tl-ref').value || todayISO
    });
    const pillClass = res.status === 'notice_window_open' ? 'ok' : res.status === 'implicit_renewal_zone' ? 'warn' : 'ok';
    $('tl-result').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">통지 시작 가능일 (6개월 전)</div><div class="kpi-val">${res.noticeWindowStart}</div></div>
        <div class="kpi"><div class="kpi-label">통지 마감일 (${res.propertyType === 'commercial' ? '1개월' : '2개월'} 전)</div><div class="kpi-val">${res.noticeDeadline}</div></div>
        <div class="kpi"><div class="kpi-label">만료일까지 남은 일수</div><div class="kpi-val">D${res.daysToEnd >= 0 ? '-' + res.daysToEnd : '+' + Math.abs(res.daysToEnd)}</div></div>
        <div class="kpi"><div class="kpi-label">오늘 묵시적 해지통고 시 효력일</div><div class="kpi-val">${res.terminationEffectiveIfToday}</div></div>
      </div>
      <span class="pill ${pillClass}">${res.statusLabel}</span>
      <p class="note">${res.ruleSummary}</p>
    `;
  }

  function renderSafety() {
    const res = E.analyzeJeonseSafety({
      marketPrice: $('saf-market').value,
      officialPrice: $('saf-official').value,
      seniorMortgage: $('saf-mortgage').value,
      seniorDeposit: $('saf-senior').value,
      myDeposit: $('saf-deposit').value
    });
    const cls = res.riskLevel === 'safe' ? 'ok' : res.riskLevel === 'caution' ? 'warn' : 'danger';
    $('saf-result').innerHTML = `
      <div class="kpi-grid">
        <div class="kpi"><div class="kpi-label">총 선순위+내 보증금</div><div class="kpi-val">${won(res.totalEncumbrance)}</div></div>
        <div class="kpi"><div class="kpi-label">전세가율 (시세 대비)</div><div class="kpi-val">${res.ltvRatio}%</div></div>
        <div class="kpi"><div class="kpi-label">HUG 126% 기준 한도</div><div class="kpi-val">${res.hugCap !== null ? won(res.hugCap) : '공시가격 미입력'}</div></div>
        <div class="kpi"><div class="kpi-label">HUG 126% 통과 여부</div><div class="kpi-val">${res.hugEligible === null ? '-' : res.hugEligible ? '통과 가능' : '초과(가입 주의)'}</div></div>
      </div>
      <span class="pill ${cls}">${res.riskLabel}</span>
      <ul class="clause-list">${res.recommendedClauses.map((c) => `<li>${c}</li>`).join('')}</ul>
    `;
  }

  function renderDocument() {
    const doc = E.generateDocument($('doc-type').value, {
      propertyType: $('doc-prop-type').value,
      landlord: $('doc-landlord').value,
      tenant: $('doc-tenant').value,
      address: $('doc-address').value,
      deposit: $('doc-deposit').value,
      monthlyRent: $('doc-rent').value,
      maintenanceFee: $('doc-maint').value,
      contractEnd: $('doc-end').value,
      bankAccount: $('doc-bank').value,
      issueDate: todayISO
    });
    $('doc-preview-title').textContent = doc.title;
    $('doc-preview-body').textContent = doc.body;
  }

  // Bind inputs
  ['conv-mode', 'conv-type', 'conv-bok', 'conv-rate', 'conv-curr-dep', 'conv-new-dep', 'conv-curr-rent', 'conv-target-rent', 'conv-loan-rate', 'cap-prev-dep', 'cap-prev-rent', 'cap-next-dep', 'cap-next-rent']
    .forEach((id) => $(id).addEventListener('input', renderConversionAndCap));
  ['brk-cat', 'brk-price', 'brk-rent', 'brk-vat', 'brk-custom-rate']
    .forEach((id) => $(id).addEventListener('input', renderBrokerage));
  ['tax-salary', 'tax-rent', 'tax-months', 'tax-homeless', 'tax-spec']
    .forEach((id) => $(id).addEventListener('input', renderTaxCredit));
  ['tl-type', 'tl-end', 'tl-ref']
    .forEach((id) => $(id).addEventListener('input', renderTimeline));
  ['saf-market', 'saf-official', 'saf-mortgage', 'saf-senior', 'saf-deposit']
    .forEach((id) => $(id).addEventListener('input', renderSafety));
  ['doc-type', 'doc-prop-type', 'doc-landlord', 'doc-tenant', 'doc-address', 'doc-deposit', 'doc-rent', 'doc-maint', 'doc-end', 'doc-bank']
    .forEach((id) => $(id).addEventListener('input', renderDocument));

  $('btn-copy-doc').addEventListener('click', async () => {
    const text = $('doc-preview-body').textContent;
    try {
      await navigator.clipboard.writeText(text);
      $('btn-copy-doc').textContent = '복사 완료!';
      setTimeout(() => { $('btn-copy-doc').textContent = '텍스트 복사'; }, 1500);
    } catch {
      alert('클립보드 복사를 지원하지 않는 환경입니다. 본문을 드래그해 복사하세요.');
    }
  });
  $('btn-print-doc').addEventListener('click', () => window.print());

  // Initial render
  renderConversionAndCap();
  renderBrokerage();
  renderTaxCredit();
  renderTimeline();
  renderSafety();
  renderDocument();
})();
