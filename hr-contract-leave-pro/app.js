(function () {
  'use strict';

  const E = window.KHREngine;
  if (!E) return;

  function $(id) {
    return document.getElementById(id);
  }

  function clearEl(el) {
    while (el && el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function fmtWon(n) {
    return Math.round(Number(n) || 0).toLocaleString('ko-KR') + '원';
  }

  function makeEl(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined && text !== null) el.textContent = String(text);
    if (className) el.className = className;
    return el;
  }

  function makeKpi(label, val, sub) {
    const box = makeEl('div', null, 'kpi');
    box.appendChild(makeEl('div', label, 'k-label'));
    box.appendChild(makeEl('div', val, 'k-val'));
    if (sub) box.appendChild(makeEl('div', sub, 'k-sub'));
    return box;
  }

  function createSealSvg(nameText) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 80 80');
    svg.setAttribute('width', '54');
    svg.setAttribute('height', '54');

    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '40');
    circle.setAttribute('cy', '40');
    circle.setAttribute('r', '34');
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', '#dc2626');
    circle.setAttribute('stroke-width', '3.5');
    svg.appendChild(circle);

    const inner = document.createElementNS(ns, 'circle');
    inner.setAttribute('cx', '40');
    inner.setAttribute('cy', '40');
    inner.setAttribute('r', '28');
    inner.setAttribute('fill', 'none');
    inner.setAttribute('stroke', '#dc2626');
    inner.setAttribute('stroke-width', '1');
    svg.appendChild(inner);

    const cleaned = (nameText || '대표').replace(/\s+/g, '').slice(0, 4);
    const line1 = cleaned.slice(0, 2) || '대표';
    const line2 = cleaned.slice(2, 4) || '직인';

    const t1 = document.createElementNS(ns, 'text');
    t1.setAttribute('x', '40');
    t1.setAttribute('y', '36');
    t1.setAttribute('text-anchor', 'middle');
    t1.setAttribute('fill', '#dc2626');
    t1.setAttribute('font-size', '15');
    t1.setAttribute('font-weight', '800');
    t1.textContent = line1;
    svg.appendChild(t1);

    const t2 = document.createElementNS(ns, 'text');
    t2.setAttribute('x', '40');
    t2.setAttribute('y', '54');
    t2.setAttribute('text-anchor', 'middle');
    t2.setAttribute('fill', '#dc2626');
    t2.setAttribute('font-size', '15');
    t2.setAttribute('font-weight', '800');
    t2.textContent = line2;
    svg.appendChild(t2);

    return svg;
  }

  // Tabs
  const tabBtns = document.querySelectorAll('.tab-btn');
  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.getAttribute('data-tab');
      tabBtns.forEach(function (b) {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('.panel').forEach(function (p) {
        p.classList.toggle('active', p.id === 'panel-' + target);
      });
    });
  });

  // Presets for Tab 1
  const PRESETS = {
    regular: {
      year: '2027', type: 'regular', employer: '온테크 커피 스튜디오', ceo: '홍길동',
      workplace: '서울특별시 강남구 테헤란로 123, 2층', employee: '김민수', phone: '010-1234-5678',
      start: '2027-01-01', end: '', duty: '매장 운영, 고객 응대 및 재고 관리',
      weeklyHours: 40, dailyHours: 8, breakMin: 60,
      schedule: '월~금 09:00~18:00 (휴게 12:00~13:00)', holiday: '매주 일요일',
      payType: 'monthly', payAmount: 2400000, payDay: '매월 10일 (근로자 명의 예금통장 입금)',
      probation: false, simple: false
    },
    parttime: {
      year: '2027', type: 'parttime', employer: '온테크 베이커리', ceo: '홍길동',
      workplace: '서울특별시 마포구 양화로 45, 1층', employee: '박지연', phone: '010-9876-5432',
      start: '2027-01-01', end: '2027-06-30', duty: '음료 제조, 홀 서빙 및 마감 정리',
      weeklyHours: 20, dailyHours: 4, breakMin: 30,
      schedule: '월~금 13:00~17:30 (휴게 30분 포함)', holiday: '매주 일요일 (주 15시간 이상 주휴수당 별도/포함)',
      payType: 'hourly', payAmount: 10700, payDay: '매월 5일 (근로자 명의 계좌 입금)',
      probation: false, simple: true
    },
    fixed: {
      year: '2027', type: 'fixed', employer: '주식회사 온테크솔루션', ceo: '홍길동',
      workplace: '경기도 성남시 분당구 판교역로 200', employee: '이준호', phone: '010-5555-7777',
      start: '2027-01-01', end: '2027-06-30', duty: '쇼핑몰 CS 및 주문·물류 정산 보조',
      weeklyHours: 40, dailyHours: 8, breakMin: 60,
      schedule: '월~금 09:30~18:30 (휴게 12:30~13:30)', holiday: '매주 일요일',
      payType: 'monthly', payAmount: 2300000, payDay: '매월 25일 (계좌 이체)',
      probation: false, simple: false
    },
    freelancer: {
      year: '2027', type: 'freelancer', employer: '주식회사 온테크스튜디오', ceo: '홍길동',
      workplace: '원격지(수급인 지정 장소) 및 협의 장소', employee: '최서윤', phone: '010-2222-3333',
      start: '2027-01-01', end: '2027-03-31', duty: '상세페이지 디자인 및 SNS 콘텐츠 제작 위탁',
      weeklyHours: 30, dailyHours: 6, breakMin: 0,
      schedule: '업무 수행 시간·장소는 수급인이 자율 결정 (지휘·감독 없음)', holiday: '자율 휴무',
      payType: 'monthly', payAmount: 3000000, payDay: '검수 완료 후 익월 10일 (사업소득 3.3% 원천징수)',
      probation: false, simple: false
    }
  };

  function readContractForm() {
    const startVal = $('c-start').value;
    const endVal = $('c-end').value;
    let contractMonths = 12;
    if (startVal && endVal) {
      const s = new Date(startVal + 'T00:00:00Z');
      const e = new Date(endVal + 'T00:00:00Z');
      if (e >= s) {
        contractMonths = Math.max(1, Math.round((e - s) / (86400000 * 30.4375)));
      }
    }
    return {
      year: Number($('c-year').value),
      contractType: $('c-type').value,
      employerName: $('c-employer').value.trim(),
      ceoName: $('c-ceo').value.trim(),
      workplace: $('c-workplace').value.trim(),
      employeeName: $('c-employee').value.trim(),
      phone: $('c-phone').value.trim(),
      startDate: startVal,
      endDate: endVal,
      contractMonths: contractMonths,
      jobDuty: $('c-duty').value.trim(),
      weeklyHours: Number($('c-weekly-hours').value) || 0,
      dailyHours: Number($('c-daily-hours').value) || 0,
      breakMinutes: Number($('c-break-min').value) || 0,
      schedule: $('c-schedule').value.trim(),
      weeklyHolidayDay: $('c-holiday').value.trim(),
      payType: $('c-pay-type').value,
      payAmount: Number($('c-pay-amount').value) || 0,
      payDay: $('c-pay-day').value.trim(),
      signDate: $('c-sign-date').value,
      isProbation: $('c-probation').checked,
      isSimpleLabor: $('c-simple').checked,
      showSeal: $('c-seal').checked
    };
  }

  function renderContract() {
    const f = readContractForm();
    const audit = E.auditWageCompliance({
      year: f.year,
      contractType: f.contractType,
      payType: f.payType,
      amount: f.payAmount,
      weeklyHours: f.weeklyHours,
      dailyHours: f.dailyHours,
      breakMinutes: f.breakMinutes,
      contractMonths: f.contractMonths,
      isProbation: f.isProbation,
      probationMonths: f.isProbation ? 3 : 0,
      isSimpleLabor: f.isSimpleLabor
    });

    const checklist = E.validateContractFields(f);

    // Audit banner
    const banner = $('contract-audit-banner');
    if (f.contractType === 'freelancer') {
      banner.className = 'status-box status-warn';
      banner.textContent = '프리랜서 업무위탁(3.3%) 계약서 모드: 실질적 출퇴근 통제·지휘감독 시 근로자로 인정될 수 있으므로 자율 수행 조항을 준수하세요.';
    } else if (audit.overallCompliant && checklist.passed) {
      banner.className = 'status-box status-ok';
      banner.textContent =
        `[적법 확인] ${f.year}년 최저시급(${fmtWon(audit.applicableMinHourly)}) 충족 · 환산 시급 ${fmtWon(audit.effectiveHourly)} · 월 환산 ${fmtWon(audit.monthlyTotal)} (월 ${audit.hoursInfo.monthlyPaidHours}시간 기준)`;
    } else {
      banner.className = 'status-box status-bad';
      const firstWarn = audit.warnings[0] || '근로기준법 제17조 필수 기재항목이 누락되었습니다.';
      banner.textContent = `[주의 · 수정 필요] ${firstWarn}`;
    }

    // Checklist pills
    const clWrap = $('contract-checklist');
    clearEl(clWrap);
    checklist.checks.forEach(function (c) {
      const span = makeEl('span', (c.ok ? '✓ ' : '✗ ') + c.label, 'tag ' + (c.ok ? 'tag-ok' : 'tag-bad'));
      clWrap.appendChild(span);
    });

    // Preview title & intro
    const titleMap = {
      regular: '표 준 근 로 계 약 서 (기간의 정함이 없는 경우)',
      fixed: '표 준 근 로 계 약 서 (기간의 정함이 있는 경우)',
      parttime: '단시간근로자 표준근로계약서',
      freelancer: '프리랜서 업무위탁(용역) 계약서'
    };
    $('pv-title').textContent = titleMap[f.contractType] || '표 준 근 로 계 약 서';

    const partyA = f.contractType === 'freelancer' ? '위탁자(갑)' : '사업주(갑)';
    const partyB = f.contractType === 'freelancer' ? '수급인(을)' : '근로자(을)';
    $('pv-intro').textContent =
      `${f.employerName || '(사업체명)'}(이하 "${partyA}"이라 함)과(와) ${f.employeeName || '(성명)'}(이하 "${partyB}"이라 함)은(는) 다음과 같이 계약을 체결한다.`;

    // Preview table rows
    const tbody = $('pv-tbody');
    clearEl(tbody);

    const periodText = f.endDate
      ? `${f.startDate || '미정'} ~ ${f.endDate} (기간의 정함이 있는 계약)`
      : `${f.startDate || '미정'} ~ 기간의 정함이 없음`;

    const wageText = f.payType === 'hourly'
      ? `시급 ${fmtWon(f.payAmount)} (월 환산 약 ${fmtWon(audit.monthlyTotal)} · 주휴수당 ${audit.hoursInfo.weeklyHolidayEligible ? '포함/별도 적용' : '주 15시간 미만 미적용'})`
      : `월급 ${fmtWon(f.payAmount)} (월 ${audit.hoursInfo.monthlyPaidHours}시간 기준 환산 시급 ${fmtWon(audit.effectiveHourly)})`;

    const rows = [
      ['1. 계약기간', periodText],
      ['2. 근무장소', f.workplace || '-'],
      ['3. 업무의 내용', f.jobDuty || '-'],
      ['4. 소정근로시간 및 휴게시간', `주 ${f.weeklyHours}시간 / 1일 ${f.dailyHours}시간 · 휴게 ${f.breakMinutes}분 (${f.schedule || '-'})`],
      ['5. 근무일 / 주휴일', f.weeklyHolidayDay || '-'],
      ['6. 임금(보수) 및 지급방법', `${wageText} / 지급일: ${f.payDay || '-'}`],
      ['7. 수습 및 특약', f.isProbation ? '수습기간 3개월 적용(최저임금법 제5조 제2항 적법 요건 충족 시 90% 적용)' : '해당 없음 (초일부터 100% 지급)']
    ];

    if (f.contractType !== 'freelancer') {
      rows.push(['8. 연차유급휴가', '근로기준법 제60조에서 정하는 바에 따라 부여함 (상시 5인 이상 · 주 15시간 이상)']);
      rows.push(['9. 사회보험 적용', '국민연금 · 건강보험 · 고용보험 · 산재보험 법정 가입 기준 적용']);
    } else {
      rows.push(['8. 세무 및 독립성', '사업소득세 3.3%(소득세 3% + 지방소득세 0.3%) 원천징수, 4대보험 미가입, 수급인 자율 수행']);
    }

    rows.forEach(function (pair) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('th', pair[0]));
      tr.appendChild(makeEl('td', pair[1]));
      tbody.appendChild(tr);
    });

    // Standard clauses
    const clausesEl = $('pv-clauses');
    clearEl(clausesEl);
    const clauses = f.contractType === 'freelancer'
      ? [
          '수급인(을)은 위탁받은 업무의 완성을 위하여 독립적인 지위에서 자율적으로 업무를 수행하며, 위탁자(갑)의 구체적 출퇴근·근태 지휘를 받지 않는다.',
          '본 계약의 산출물에 대한 지식재산권 및 비밀유지 의무는 상호 합의 및 관련 법령에 따른다.',
          '본 계약서에 명시되지 않은 사항은 민법 및 상관례에 따라 상호 협의하여 결정한다.'
        ]
      : [
          '사업주(갑)는 근로계약 체결 즉시 본 계약서를 사본하여 근로자(을)에게 교부한다(근로기준법 제17조).',
          '사업주(갑)와 근로자(을)는 각자가 근로계약, 취업규칙, 단체협약을 지키고 성실하게 이행하여야 한다.',
          '이 계약에 정함이 없는 사항은 근로기준법령 및 최저임금법령에 의한다.'
        ];
    clauses.forEach(function (txt) {
      clausesEl.appendChild(makeEl('li', txt));
    });

    const sd = (f.signDate || '2026-12-19').split('-');
    $('pv-sign-date').textContent = `${sd[0] || '2026'}년 ${sd[1] || '12'}월 ${sd[2] || '19'}일`;

    // Signatures
    const empBox = $('pv-employer-box');
    clearEl(empBox);
    empBox.appendChild(makeEl('div', `[${partyA}]`, null)).style.fontWeight = '700';
    empBox.appendChild(makeEl('div', `사업체명: ${f.employerName || '-'}`));
    empBox.appendChild(makeEl('div', `소재지: ${f.workplace || '-'}`));
    empBox.appendChild(makeEl('div', `대표자: ${f.ceoName || '-'}  (서명 또는 인)`));
    if (f.showSeal) {
      const sw = makeEl('div', null, 'seal-wrap');
      sw.appendChild(createSealSvg(f.ceoName || f.employerName));
      empBox.appendChild(sw);
    }

    const wrkBox = $('pv-employee-box');
    clearEl(wrkBox);
    wrkBox.appendChild(makeEl('div', `[${partyB}]`, null)).style.fontWeight = '700';
    wrkBox.appendChild(makeEl('div', `성명: ${f.employeeName || '-'}  (서명 또는 인)`));
    wrkBox.appendChild(makeEl('div', `연락처: ${f.phone || '-'}`));
    wrkBox.appendChild(makeEl('div', '계약서 1부 수령 확인:  □ 확인함'));
  }

  // Bind preset buttons
  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const p = PRESETS[btn.getAttribute('data-preset')];
      if (!p) return;
      $('c-year').value = p.year;
      $('c-type').value = p.type;
      $('c-employer').value = p.employer;
      $('c-ceo').value = p.ceo;
      $('c-workplace').value = p.workplace;
      $('c-employee').value = p.employee;
      $('c-phone').value = p.phone;
      $('c-start').value = p.start;
      $('c-end').value = p.end;
      $('c-duty').value = p.duty;
      $('c-weekly-hours').value = p.weeklyHours;
      $('c-daily-hours').value = p.dailyHours;
      $('c-break-min').value = p.breakMin;
      $('c-schedule').value = p.schedule;
      $('c-holiday').value = p.holiday;
      $('c-pay-type').value = p.payType;
      $('c-pay-amount').value = p.payAmount;
      $('c-pay-day').value = p.payDay;
      $('c-probation').checked = p.probation;
      $('c-simple').checked = p.simple;
      renderContract();
    });
  });

  // Bind contract inputs
  [
    'c-year', 'c-type', 'c-employer', 'c-ceo', 'c-workplace', 'c-employee', 'c-phone',
    'c-start', 'c-end', 'c-duty', 'c-weekly-hours', 'c-daily-hours', 'c-break-min',
    'c-schedule', 'c-holiday', 'c-pay-type', 'c-pay-amount', 'c-pay-day', 'c-sign-date',
    'c-probation', 'c-simple', 'c-seal'
  ].forEach(function (id) {
    const el = $(id);
    if (el) {
      el.addEventListener('input', renderContract);
      el.addEventListener('change', renderContract);
    }
  });

  $('btn-print-contract').addEventListener('click', function () {
    window.print();
  });

  $('btn-save-json').addEventListener('click', function () {
    const data = readContractForm();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `근로계약서_${data.employeeName || '직원'}_${data.year}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('btn-load-json').addEventListener('click', function () {
    $('file-load-json').click();
  });

  $('file-load-json').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      try {
        const d = JSON.parse(String(reader.result || '{}'));
        if (d.year) $('c-year').value = String(d.year);
        if (d.contractType) $('c-type').value = d.contractType;
        if (d.employerName !== undefined) $('c-employer').value = d.employerName;
        if (d.ceoName !== undefined) $('c-ceo').value = d.ceoName;
        if (d.workplace !== undefined) $('c-workplace').value = d.workplace;
        if (d.employeeName !== undefined) $('c-employee').value = d.employeeName;
        if (d.phone !== undefined) $('c-phone').value = d.phone;
        if (d.startDate !== undefined) $('c-start').value = d.startDate;
        if (d.endDate !== undefined) $('c-end').value = d.endDate;
        if (d.jobDuty !== undefined) $('c-duty').value = d.jobDuty;
        if (d.weeklyHours !== undefined) $('c-weekly-hours').value = d.weeklyHours;
        if (d.dailyHours !== undefined) $('c-daily-hours').value = d.dailyHours;
        if (d.breakMinutes !== undefined) $('c-break-min').value = d.breakMinutes;
        if (d.schedule !== undefined) $('c-schedule').value = d.schedule;
        if (d.weeklyHolidayDay !== undefined) $('c-holiday').value = d.weeklyHolidayDay;
        if (d.payType) $('c-pay-type').value = d.payType;
        if (d.payAmount !== undefined) $('c-pay-amount').value = d.payAmount;
        if (d.payDay !== undefined) $('c-pay-day').value = d.payDay;
        if (d.signDate !== undefined) $('c-sign-date').value = d.signDate;
        $('c-probation').checked = Boolean(d.isProbation);
        $('c-simple').checked = Boolean(d.isSimpleLabor);
        renderContract();
      } catch (_e) {
        alert('올바른 JSON 계약서 파일이 아닙니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
  });

  // TAB 2: Annual Leave Calculator
  function renderLeave() {
    const res = E.calculateAnnualLeave({
      hireDate: $('l-hire').value,
      refDate: $('l-ref').value,
      weeklyHours: Number($('l-weekly').value) || 40,
      dailyHours: Number($('l-daily').value) || 8,
      monthlyOrdinaryWage: Number($('l-wage').value) || 0,
      usedDays: Number($('l-used').value) || 0,
      companySize5Plus: $('l-size5').checked,
      attendance80Plus: $('l-att80').checked
    });

    const status = $('leave-status');
    const kpis = $('leave-kpis');
    const tbody = $('leave-schedule-body');
    clearEl(kpis);
    clearEl(tbody);

    if (res.error) {
      status.className = 'status-box status-bad';
      status.textContent = res.error;
      return;
    }

    status.className = res.statutoryEligible ? 'status-box status-ok' : 'status-box status-warn';
    status.textContent = `근속 ${res.totalDaysWorked.toLocaleString('ko-KR')}일 (만 ${res.completedYears}년 ${res.completedMonths % 12}개월) · ${res.hireBasisRule}`;

    kpis.appendChild(makeKpi('입사일 기준 연차', `${res.hireBasisDays}일`, `${res.hireBasisHours}시간`));
    kpis.appendChild(makeKpi('회계연도(1/1) 기준', `${res.fiscalBasisDays}일`, res.fiscalBasisRule.slice(0, 26)));
    kpis.appendChild(makeKpi('잔여 미사용 연차', `${res.remainingDays}일`, `사용 ${res.usedDays}일 차감`));
    kpis.appendChild(makeKpi('예상 미사용 연차수당', fmtWon(res.unusedAllowance), `1일 통상임금 ${fmtWon(res.dailyOrdinaryWage)}`));

    res.schedule.forEach(function (row) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', row.serviceYear));
      tr.appendChild(makeEl('td', `${row.calendarYear}년`));
      tr.appendChild(makeEl('td', `${row.days}일`));
      tr.appendChild(makeEl('td', `${row.hours}시간`));
      tr.appendChild(makeEl('td', row.note));
      tbody.appendChild(tr);
    });
  }

  ['l-hire', 'l-ref', 'l-weekly', 'l-daily', 'l-wage', 'l-used', 'l-size5', 'l-att80'].forEach(function (id) {
    const el = $(id);
    if (el) {
      el.addEventListener('input', renderLeave);
      el.addEventListener('change', renderLeave);
    }
  });

  // TAB 3: Minimum Wage & Probation Auditor
  function renderAudit() {
    const res = E.auditWageCompliance({
      year: Number($('a-year').value),
      contractType: Number($('a-months').value) < 12 ? 'fixed' : 'regular',
      payType: $('a-pay-type').value,
      amount: Number($('a-amount').value) || 0,
      contractMonths: Number($('a-months').value) || 12,
      weeklyHours: Number($('a-weekly').value) || 40,
      dailyHours: Number($('a-daily').value) || 8,
      breakMinutes: Number($('a-break').value) || 0,
      isProbation: $('a-probation').checked,
      probationMonths: $('a-probation').checked ? 3 : 0,
      isSimpleLabor: $('a-simple').checked
    });

    const status = $('audit-status');
    const kpis = $('audit-kpis');
    const warnEl = $('audit-warnings');
    clearEl(kpis);
    clearEl(warnEl);

    if (res.overallCompliant) {
      status.className = 'status-box status-ok';
      status.textContent = `[적법] ${res.year}년 최저임금(${fmtWon(res.applicableMinHourly)}) 및 휴게·수습 기준을 모두 충족합니다.`;
    } else {
      status.className = 'status-box status-bad';
      status.textContent = `[위반 리스크 발견] ${res.warnings.length}건의 법정 기준 미달 사항이 있습니다.`;
    }

    kpis.appendChild(makeKpi('환산 시급', fmtWon(res.effectiveHourly), `적용 최저시급 ${fmtWon(res.applicableMinHourly)}`));
    kpis.appendChild(makeKpi('월 환산 급여', fmtWon(res.monthlyTotal), `월 ${res.hoursInfo.monthlyPaidHours}시간 (주휴 ${res.hoursInfo.weeklyHolidayHours}h)`));
    kpis.appendChild(makeKpi(`${res.year}년 월 부족액`, fmtWon(res.monthlyShortfall), res.monthlyShortfall > 0 ? '즉시 인상 필요' : '부족액 없음'));
    kpis.appendChild(makeKpi('2027년 1월 인상 필요액', fmtWon(res.monthlyIncreaseFor2027), `2027 법정 최소 ${fmtWon(res.minMonthly2027Full)}`));

    res.warnings.forEach(function (w) {
      warnEl.appendChild(makeEl('li', w));
    });
  }

  ['a-year', 'a-pay-type', 'a-amount', 'a-months', 'a-weekly', 'a-daily', 'a-break', 'a-probation', 'a-simple'].forEach(function (id) {
    const el = $(id);
    if (el) {
      el.addEventListener('input', renderAudit);
      el.addEventListener('change', renderAudit);
    }
  });

  // TAB 4: Bulk CSV Analyzer
  const SAMPLE_CSV = [
    '직원명,고용형태,입사일,주근로시간,급여유형,급여액,수습여부,단순노무여부,미사용연차',
    '김민수,정규직,2024-03-02,40,월급,2600000,N,N,5',
    '이서연,정규직,2026-01-02,40,월급,2156880,N,N,3',
    '박지훈,단시간,2026-09-01,20,시급,10320,Y,Y,0',
    '정하늘,기간제,2026-06-01,40,월급,2250000,N,N,2',
    '최유진,정규직,2026-11-01,40,월급,2050000,Y,N,1'
  ].join('\n');

  let lastBulkResult = null;

  function renderBulk() {
    const res = E.analyzeBulkHrCsv($('b-csv').value, Number($('b-year').value));
    lastBulkResult = res;

    const kpis = $('bulk-kpis');
    const tbody = $('bulk-tbody');
    clearEl(kpis);
    clearEl(tbody);

    kpis.appendChild(makeKpi('분석 인원', `${res.summary.total}명`, `적법 ${res.summary.compliant}명 / 위반 ${res.summary.nonCompliant}명`));
    kpis.appendChild(makeKpi(`${res.year}년 월 부족액 합계`, fmtWon(res.summary.monthlyShortfallTotal), '즉시 시정 필요'));
    kpis.appendChild(makeKpi('2027년 추가 월 인건비', fmtWon(res.summary.increase2027Total), `연간 약 ${fmtWon(res.summary.increase2027Total * 12)}`));
    kpis.appendChild(makeKpi('미사용 연차수당 총액', fmtWon(res.summary.unusedLeaveAllowanceTotal), '연말 정산 추정치'));

    res.rows.forEach(function (r) {
      const tr = document.createElement('tr');
      tr.appendChild(makeEl('td', r.name));
      tr.appendChild(makeEl('td', r.contractType));
      tr.appendChild(makeEl('td', `주 ${r.weeklyHours}h`));
      tr.appendChild(makeEl('td', fmtWon(r.effectiveHourly)));
      tr.appendChild(makeEl('td', fmtWon(r.monthlyTotal)));
      tr.appendChild(makeEl('td', fmtWon(r.monthlyIncreaseFor2027)));
      tr.appendChild(makeEl('td', fmtWon(r.leaveAllowance)));

      const tdStatus = document.createElement('td');
      tdStatus.appendChild(makeEl('span', r.compliant ? '적법' : '위반위험', 'tag ' + (r.compliant ? 'tag-ok' : 'tag-bad')));
      tr.appendChild(tdStatus);
      tr.appendChild(makeEl('td', r.issueText));
      tbody.appendChild(tr);
    });
  }

  $('btn-bulk-sample').addEventListener('click', function () {
    $('b-csv').value = SAMPLE_CSV;
    renderBulk();
  });

  $('btn-bulk-run').addEventListener('click', renderBulk);
  $('b-year').addEventListener('change', renderBulk);

  $('btn-bulk-upload').addEventListener('click', function () {
    $('file-bulk-csv').click();
  });

  $('file-bulk-csv').addEventListener('change', function (ev) {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      $('b-csv').value = String(reader.result || '');
      renderBulk();
    };
    reader.readAsText(file, 'utf-8');
  });

  $('btn-bulk-export').addEventListener('click', function () {
    if (!lastBulkResult || lastBulkResult.rows.length === 0) {
      renderBulk();
    }
    const r = lastBulkResult;
    if (!r || r.rows.length === 0) return;
    const header = ['직원명', '고용형태', '입사일', '주근로시간', '환산시급', '월환산급여', '2027월인상필요액', '미사용연차일수', '미사용연차수당', '적법여부', '비고'];
    const lines = [header.join(',')];
    r.rows.forEach(function (row) {
      const cols = [
        row.name, row.contractType, row.hireDate, row.weeklyHours,
        row.effectiveHourly, row.monthlyTotal, row.monthlyIncreaseFor2027,
        row.unusedLeave, row.leaveAllowance, row.compliant ? '적법' : '위반위험',
        '"' + String(row.issueText || '').replace(/"/g, '""') + '"'
      ];
      lines.push(cols.join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `HR_일괄진단결과_${r.year}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // Initial render
  $('b-csv').value = SAMPLE_CSV;
  renderContract();
  renderLeave();
  renderAudit();
  renderBulk();
})();
