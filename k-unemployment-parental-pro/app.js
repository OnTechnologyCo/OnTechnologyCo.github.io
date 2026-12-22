(function () {
  'use strict';

  const E = window.KBenefitsEngine;
  const $ = (id) => document.getElementById(id);
  const fmtWon = (n) => `${Math.round(n || 0).toLocaleString('ko-KR')}원`;

  let lastUnemp = null;
  let lastParental = null;
  let lastHealth = null;

  const CHECKLIST_KEY = 'k_unemp_parental_checklist_v1';
  const WORKER_ITEMS = [
    '회사에 이직확인서 발급 요청 (요청일로부터 10일 이내 발급 의무)',
    '고용보험 피보험자격 상실신고 처리 여부 확인 (고용24)',
    '고용24(work24.go.kr) 구직등록 및 수급자격 신청자 온라인 교육 수강',
    '거주지 관할 고용센터 방문하여 수급자격 인정 신청 (퇴사 후 12개월 이내)',
    '퇴사 후 건강보험: 가족 피부양자 등재 또는 임의계속가입(최초 고지서 납부기한+2개월 내) 신청',
    '국민연금 실업크레딧 신청 (구직급여 신청 시 동시 신청 가능, 국가 75% 지원)',
    '육아휴직: 휴직 개시 30일 전 회사 신청 → 개시 1개월 후부터 매월 고용24에서 급여 신청',
  ];
  const HR_ITEMS = [
    '근로자 퇴사 시 4대보험 상실신고서(다음달 15일까지) 및 이직확인서 제출',
    '출산전후휴가·배우자 출산휴가(20일)·육아휴직 확인서 고용24 발급',
    '우선지원대상기업: 육아휴직 지원금(월 30만원 / 만 12개월 이내 첫 3개월 월 200만원 특례) 신청',
    '대체인력 채용 시 출산육아기 대체인력지원금(월 최대 120만원) 신청 요건 확인',
    '동료 업무분담 수당 지급 시 업무분담지원금(월 최대 20만원) 증빙 보관 및 신청',
    '육아기 근로시간 단축 사용 시 단축 확인서 및 장려금 신청',
  ];

  function setupTabs() {
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-btn').forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        const target = $(btn.dataset.tab);
        if (target) target.classList.add('active');
      });
    });
  }

  function renderUnemployment() {
    const res = E.calcUnemployment({
      year: Number($('uYear').value),
      age: Number($('uAge').value),
      insuredYears: Number($('uInsuredYears').value),
      isDisabled: $('uDisabled').value === 'true',
      monthlySalary3m: Number($('uMonthlySalary').value),
      ordinaryMonthlyWage: Number($('uOrdinaryWage').value),
      dailyWorkHours: Number($('uDailyHours').value),
      daysInLast3Months: Number($('uDays3m').value),
      earlyReemployAfterDays: Number($('uEarlyDays').value),
    });
    lastUnemp = res;

    $('uOutTotal').textContent = fmtWon(res.totalBenefit);
    $('uOutDays').textContent = `소정급여일수 ${res.totalDays}일 (${res.ageGroup === 'ge50OrDisabled' ? '50세 이상/장애인' : '50세 미만'})`;
    $('uOutDaily').textContent = fmtWon(res.dailyBenefit);

    const statusMap = {
      capped: `상한액(${fmtWon(res.dailyCap)}) 적용`,
      floored: `하한액(${fmtWon(res.dailyFloor)}) 적용`,
      normal: `평균임금 60% 정상 적용`,
    };
    $('uOutLimitNote').textContent = `${statusMap[res.limitStatus]} · 기초일액 ${fmtWon(res.baseDailyWage)}`;
    $('uOutMonthly28').textContent = fmtWon(res.monthly28d);
    $('uOutMonthly30').textContent = `30일 환산 ${fmtWon(res.monthly30d)}`;

    if (res.earlyReemploy.enabled) {
      $('uOutEarlyBonus').textContent = res.earlyReemploy.eligible ? fmtWon(res.earlyReemploy.lumpSumBonus) : '대상 아님 (0원)';
      $('uOutEarlyNote').textContent = res.earlyReemploy.reason;
    } else {
      $('uOutEarlyBonus').textContent = '미시뮬레이션';
      $('uOutEarlyNote').textContent = `잔여일수 ${res.earlyReemploy.requiredMinRemaining}일 이상 남기고 재취업 시 대상`;
    }

    $('uScheduleBody').innerHTML = res.schedule
      .map(
        (r) => `<tr>
          <td>${r.round}차</td>
          <td class="num">${r.days}일</td>
          <td class="num">${fmtWon(r.amount)}</td>
          <td class="num">${fmtWon(r.cumulative)}</td>
          <td>${r.note}</td>
        </tr>`
      )
      .join('');
  }

  function renderParental() {
    const res = E.calcParentalLeave({
      year: Number($('uYear').value),
      mode: $('pMode').value,
      leaveMonths: Number($('pMonths').value),
      ordinaryWage: Number($('pWage').value),
      spouseOrdinaryWage: Number($('pSpouseWage').value),
      isPrioritySME: $('pIsSME').value === 'true',
      isMultipleBirth: $('pMultiple').value === 'true',
      weeklyReducedHours: Number($('pReducedHours').value),
      isChildUnder12m: $('pChildUnder12m').value === 'true',
      hireReplacement: $('pHireReplacement').checked,
      workShareColleague: $('pWorkShare').checked,
    });
    lastParental = res;

    $('pOutPrimaryTotal').textContent = fmtWon(res.primary.total);
    $('pOutPrimaryAvg').textContent = `${res.leaveMonths}개월 평균 월 ${fmtWon(res.avgMonthlyPrimary)} (사후지급금 없음)`;

    if (res.mode === 'six_plus_six' && res.spouse.total > 0) {
      $('pOutCoupleTotal').textContent = fmtWon(res.coupleCombinedTotal);
      $('pOutSpouseNote').textContent = `배우자 6+6 수령액 ${fmtWon(res.spouse.total)} 포함`;
    } else {
      $('pOutCoupleTotal').textContent = fmtWon(res.primary.total);
      $('pOutSpouseNote').textContent = '6+6 모드 선택 시 부부 합산 자동 계산';
    }

    $('pOutMaternity').textContent = fmtWon(res.maternity.totalPay);
    $('pOutPaternity').textContent = `출산 ${res.maternity.days}일 (고용보험 ${fmtWon(res.maternity.insurancePay)}) · 배우자 20일 ${fmtWon(res.paternity.totalPay)}`;

    if (res.employerGrants.eligible) {
      $('pOutEmployerGrant').textContent = fmtWon(res.employerGrants.grandTotal);
      $('pOutEmployerSub').textContent = `육아 ${fmtWon(res.employerGrants.parentalGrantTotal)} + 대체 ${fmtWon(res.employerGrants.replacementGrantTotal)} + 분담 ${fmtWon(res.employerGrants.workShareGrantTotal)}`;
    } else {
      $('pOutEmployerGrant').textContent = '대규모기업 비대상';
      $('pOutEmployerSub').textContent = '우선지원대상기업(중소기업) 대상 지원금';
    }

    if (res.reducedWork.weeklyReducedHours > 0) {
      $('pReducedBox').innerHTML = `<strong>육아기 근로시간 단축 (주 ${res.reducedWork.weeklyReducedHours}시간 단축):</strong> 고용보험 단축급여 월 <strong>${fmtWon(res.reducedWork.monthlyGovPay)}</strong> + 회사 급여 월 <strong>${fmtWon(res.reducedWork.monthlyCompanyPay)}</strong> = <strong>월 합계 ${fmtWon(res.reducedWork.monthlyCombined)}</strong>`;
    } else {
      $('pReducedBox').textContent = '육아기 근로시간 단축 시간을 입력하면 고용보험 단축급여 + 회사 급여 합계가 자동 계산됩니다.';
    }

    $('pScheduleBody').innerHTML = res.primary.rows
      .map(
        (r) => `<tr>
          <td>${r.month}개월차</td>
          <td>${r.tier}</td>
          <td class="num">${fmtWon(r.amount)}</td>
          <td class="num">${fmtWon(r.cumulative)}</td>
        </tr>`
      )
      .join('');
  }

  function renderHealth() {
    const res = E.calcPostResignationHealth({
      year: Number($('uYear').value),
      last12mAvgSalary: Number($('hAvgSalary').value),
      annualOtherIncome: Number($('hOtherIncome').value),
      propertyTaxBase: Number($('hPropertyBase').value),
      jeonseDeposit: Number($('hJeonse').value),
      hasSpouseOrFamilyWorker: $('hHasFamilyWorker').value === 'true',
      hasBusinessReg: $('hHasBiz').value === 'true',
      creditMonths: Number($('hCreditMonths').value),
    });
    lastHealth = res;

    const bestLabelMap = {
      dependent: '③ 가족 피부양자 등재 (월 0원)',
      voluntary: `① 임의계속가입 유지 (월 ${fmtWon(res.voluntary.total)})`,
      regional: `② 지역가입자 전환 (월 ${fmtWon(res.regional.total)})`,
    };
    $('hRecommendationBanner').textContent = `최적 추천: ${bestLabelMap[res.bestOption]} — 최악 선택 대비 월 ${fmtWon(res.monthlySavingsVsWorst)} (연 ${fmtWon(res.annualSavingsVsWorst)}) 절약!`;

    $('hOutVoluntary').textContent = fmtWon(res.voluntary.total);
    $('hOutVoluntarySub').textContent = `건보 ${fmtWon(res.voluntary.nhis)} + 장기요양 ${fmtWon(res.voluntary.ltc)}`;

    $('hOutRegional').textContent = fmtWon(res.regional.total);
    $('hOutRegionalSub').textContent = `건보 ${fmtWon(res.regional.nhis)} + 장기요양 ${fmtWon(res.regional.ltc)} (재산점수 ${res.regional.propertyScore}점)`;

    $('hOutDependent').textContent = res.dependent.eligible ? '등재 가능 (0원)' : '등재 불가';
    $('hOutDependentSub').textContent = res.dependent.reasons[0] || '';

    $('hOutCreditGov').textContent = fmtWon(res.unemploymentCredit.totalGovSupport);
    $('hOutCreditUser').textContent = `${res.unemploymentCredit.months}개월간 국가 75% 지원 · 본인 월 ${fmtWon(res.unemploymentCredit.userMonthly)}만 부담`;
  }

  function renderChecklist() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '{}');
    } catch (_) {
      saved = {};
    }

    function fillList(elId, prefix, items) {
      const ul = $(elId);
      ul.innerHTML = '';
      items.forEach((text, i) => {
        const key = `${prefix}_${i}`;
        const li = document.createElement('li');
        if (saved[key]) li.classList.add('done');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = Boolean(saved[key]);
        cb.addEventListener('change', () => {
          saved[key] = cb.checked;
          li.classList.toggle('done', cb.checked);
          try {
            localStorage.setItem(CHECKLIST_KEY, JSON.stringify(saved));
          } catch (_) {}
        });
        const span = document.createElement('span');
        span.textContent = text;
        li.appendChild(cb);
        li.appendChild(span);
        ul.appendChild(li);
      });
    }

    fillList('workerChecklist', 'w', WORKER_ITEMS);
    fillList('hrChecklist', 'hr', HR_ITEMS);
  }

  function bindPresets() {
    const presets = {
      junior: { age: 30, years: 2, sal: 3000000, early: 45 },
      mid: { age: 38, years: 6, sal: 4500000, early: 70 },
      senior: { age: 52, years: 12, sal: 5500000, early: 90 },
    };
    document.querySelectorAll('[data-upreset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = presets[btn.dataset.upreset];
        if (!p) return;
        $('uAge').value = p.age;
        $('uInsuredYears').value = p.years;
        $('uMonthlySalary').value = p.sal;
        $('uEarlyDays').value = p.early;
        renderAll();
      });
    });
  }

  function renderAll() {
    renderUnemployment();
    renderParental();
    renderHealth();
  }

  function bindExports() {
    $('btnExportCsv').addEventListener('click', () => {
      const csv = E.buildSummaryCsv(lastUnemp, lastParental, lastHealth);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `k-unemployment-parental-pro-2026.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });
    $('btnPrint').addEventListener('click', () => window.print());
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupTabs();
    bindPresets();
    bindExports();
    renderChecklist();
    document.querySelectorAll('input, select').forEach((el) => {
      if (el.closest('.checklist')) return;
      el.addEventListener('input', renderAll);
      el.addEventListener('change', renderAll);
    });
    renderAll();
  });
})();
