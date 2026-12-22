(function () {
  'use strict';

  const E = window.KCarTaxEngine;
  const $ = (id) => document.getElementById(id);

  function fmtWon(n) {
    const v = Math.round(Number(n) || 0);
    return v.toLocaleString('ko-KR') + '원';
  }

  function fmtMan(n) {
    const v = Math.round((Number(n) || 0) / 10000);
    return v.toLocaleString('ko-KR') + '만 원';
  }

  let logEntries = [
    { date: '2026-03-02', dept: '경영지원', driver: '김대표', startOdo: 12400, endOdo: 12446, purpose: 'commute', note: '자택 ↔ 본사 출퇴근' },
    { date: '2026-03-03', dept: '영업팀', driver: '김대표', startOdo: 12446, endOdo: 12568, purpose: 'business', note: '판교 거래처 미팅 및 계약' },
    { date: '2026-03-05', dept: '영업팀', driver: '김대표', startOdo: 12568, endOdo: 12694, purpose: 'business', note: '인천 물류센터 현장 점검' },
    { date: '2026-03-07', dept: '경영지원', driver: '김대표', startOdo: 12694, endOdo: 12748, purpose: 'personal', note: '주말 개인 용무' },
    { date: '2026-03-09', dept: '경영지원', driver: '김대표', startOdo: 12748, endOdo: 12832, purpose: 'business', note: '강남 세무법인 결산 미팅' }
  ];

  const PRESETS = {
    corpExecutive: {
      tcoPrice: 82000000, tcoVehicleType: 'passenger_ice', tcoCc: 2497, tcoTermMonths: 48,
      tcoDownPayment: 15000000, tcoResidualPct: 45, tcoInstApr: 5.4, tcoLeaseApr: 5.9, tcoRentMargin: 6.7,
      tcoOppRate: 3.8, tcoAnnualIns: 1450000, tcoAnnualMaint: 850000, tcoIsBiz: true,
      bizEntityType: 'corp', bizAcqMode: 'lease', bizVehicleType: 'passenger_ice', bizVehiclePrice: 82000000,
      bizAnnualFee: 14400000, bizAnnualOp: 5400000, bizTaxRate: '20.9', bizUseRatio: 88, bizHasLog: true, bizHasIns: true, bizIsCommercial: false,
      logCarModel: '제네시스 G80 2.5T'
    },
    soleCarnival: {
      tcoPrice: 52000000, tcoVehicleType: 'van_9plus', tcoCc: 1598, tcoTermMonths: 48,
      tcoDownPayment: 10000000, tcoResidualPct: 52, tcoInstApr: 5.1, tcoLeaseApr: 5.7, tcoRentMargin: 6.4,
      tcoOppRate: 3.5, tcoAnnualIns: 1100000, tcoAnnualMaint: 600000, tcoIsBiz: true,
      bizEntityType: 'sole', bizAcqMode: 'purchase', bizVehicleType: 'van_9plus', bizVehiclePrice: 52000000,
      bizAnnualFee: 10200000, bizAnnualOp: 4800000, bizTaxRate: '38.5', bizUseRatio: 90, bizHasLog: true, bizHasIns: true, bizIsCommercial: false,
      logCarModel: '카니발 9인승 하이브리드'
    },
    evCommuter: {
      tcoPrice: 54000000, tcoVehicleType: 'passenger_ev', tcoCc: 0, tcoTermMonths: 60,
      tcoDownPayment: 8000000, tcoResidualPct: 40, tcoInstApr: 4.9, tcoLeaseApr: 5.8, tcoRentMargin: 6.5,
      tcoOppRate: 3.5, tcoAnnualIns: 1150000, tcoAnnualMaint: 350000, tcoIsBiz: true,
      bizEntityType: 'corp', bizAcqMode: 'rent', bizVehicleType: 'passenger_ev', bizVehiclePrice: 54000000,
      bizAnnualFee: 10800000, bizAnnualOp: 2200000, bizTaxRate: '20.9', bizUseRatio: 85, bizHasLog: true, bizHasIns: true, bizIsCommercial: false,
      logCarModel: '현대 아이오닉6 롱레인지'
    },
    compactBiz: {
      tcoPrice: 19500000, tcoVehicleType: 'compact_car', tcoCc: 998, tcoTermMonths: 48,
      tcoDownPayment: 3000000, tcoResidualPct: 50, tcoInstApr: 5.0, tcoLeaseApr: 5.6, tcoRentMargin: 6.3,
      tcoOppRate: 3.5, tcoAnnualIns: 750000, tcoAnnualMaint: 400000, tcoIsBiz: true,
      bizEntityType: 'corp', bizAcqMode: 'purchase', bizVehicleType: 'compact_car', bizVehiclePrice: 19500000,
      bizAnnualFee: 4800000, bizAnnualOp: 3200000, bizTaxRate: '20.9', bizUseRatio: 95, bizHasLog: true, bizHasIns: true, bizIsCommercial: false,
      logCarModel: '기아 레이 1.0'
    }
  };

  function readTcoInput() {
    return {
      vehiclePrice: Number($('tcoPrice').value) || 0,
      vehicleType: $('tcoVehicleType').value,
      displacementCc: Number($('tcoCc').value) || 0,
      termMonths: Number($('tcoTermMonths').value) || 48,
      downPayment: Number($('tcoDownPayment').value) || 0,
      residualRatePct: Number($('tcoResidualPct').value) || 48,
      installmentAprPct: Number($('tcoInstApr').value) || 5.2,
      leaseAprPct: Number($('tcoLeaseApr').value) || 5.9,
      rentMarginPct: Number($('tcoRentMargin').value) || 6.8,
      opportunityRatePct: Number($('tcoOppRate').value) || 3.5,
      annualInsurance: Number($('tcoAnnualIns').value) || 0,
      annualMaintenance: Number($('tcoAnnualMaint').value) || 0,
      customLeaseMonthly: Number($('tcoCustomLease').value) || 0,
      customRentMonthly: Number($('tcoCustomRent').value) || 0,
      isBusiness: $('tcoIsBiz').checked,
      annualPrepay: $('tcoAnnualPrepay').checked,
      entityType: $('bizEntityType').value,
      marginalTaxRatePct: Number($('bizTaxRate').value) || 20.9,
      hasDrivingLog: $('bizHasLog').checked,
      businessUseRatioPct: Number($('bizUseRatio').value) || 85
    };
  }

  function renderTco() {
    const res = E.compareAcquisitionModes(readTcoInput());
    const best = res.modes.find((m) => m.id === res.bestModeId);
    const tx = res.taxInfo;

    $('tcoKpis').innerHTML = [
      `<div class="kpi highlight"><div class="kpi-label">최저 세후 총비용(Net TCO) 추천</div><div class="kpi-value">${best.name}</div><div class="kpi-sub">${res.termMonths}개월 순비용 ${fmtMan(best.netTco)} (월 ${fmtMan(best.monthlyNetTco)})</div></div>`,
      `<div class="kpi"><div class="kpi-label">취득세 + 공채할인 (초기 등록비)</div><div class="kpi-value">${fmtWon(tx.registrationTotal)}</div><div class="kpi-sub">취득세 ${fmtWon(tx.acquisitionTax)}${tx.acqExemption > 0 ? ' (감면 ' + fmtMan(tx.acqExemption) + ')' : ''}</div></div>`,
      `<div class="kpi"><div class="kpi-label">1년차 자동차세 (교육세 포함)</div><div class="kpi-value">${fmtWon(tx.annualAutoTax)}</div><div class="kpi-sub">${tx.prepayDiscount > 0 ? '1월 연납 할인 ' + fmtWon(tx.prepayDiscount) + ' 적용' : '정기분 기준'}</div></div>`,
      `<div class="kpi warn"><div class="kpi-label">방식 간 최대 비용 격차</div><div class="kpi-value">${fmtMan(res.maxSpread)}</div><div class="kpi-sub">만기 예상 잔가 ${fmtMan(res.residualValue)} 기준</div></div>`
    ].join('');

    const maxCost = Math.max(1, ...res.modes.map((m) => m.netTco));
    const colors = ['c1', 'c2', 'c3', 'c4'];
    $('tcoBars').innerHTML = res.modes.map((m, i) => {
      const pct = Math.max(5, Math.round((m.netTco / maxCost) * 100));
      const tag = m.id === res.bestModeId ? ' <span class="tag-ok">★ 최저비용</span>' : '';
      return `<div class="bar-row">
        <div class="bar-head"><span><strong>${m.name}</strong>${tag} — <span class="muted">${m.note}</span></span><span><strong>${fmtWon(m.netTco)}</strong> (월 ${fmtWon(m.monthlyNetTco)})</span></div>
        <div class="bar-track"><div class="bar-fill ${colors[i % 4]}" style="width:${pct}%"></div></div>
      </div>`;
    }).join('');

    $('tcoTableBody').innerHTML = res.modes.map((m) => {
      const cls = m.id === res.bestModeId ? ' class="total-row"' : '';
      return `<tr${cls}>
        <td>${m.name}${m.id === res.bestModeId ? ' ★' : ''}</td>
        <td>${m.monthlyPayment > 0 ? fmtWon(m.monthlyPayment) : '-'}</td>
        <td>${fmtWon(m.upfront)}</td>
        <td>${fmtWon(m.totalOutflow)}</td>
        <td>${m.resaleCredit > 0 ? '-' + fmtWon(m.resaleCredit) : '-'}</td>
        <td class="tag-ok">${m.taxSaving > 0 ? '-' + fmtWon(m.taxSaving) : '-'}</td>
        <td><strong>${fmtWon(m.netTco)}</strong></td>
        <td>${fmtWon(m.monthlyNetTco)}/월</td>
      </tr>`;
    }).join('');

    const alertEl = $('tcoAlert');
    alertEl.className = 'alert-box ok';
    alertEl.innerHTML = `<strong>핵심 인사이트:</strong> ${res.termMonths}개월 기준 <strong>${best.name}</strong>가 세후 순 총비용 <strong>${fmtWon(best.netTco)}</strong>로 가장 유리합니다. 지역건강보험료 가입 개인사업자라면 차량이 재산점수에 반영되지 않는 <strong>장기렌트</strong>의 건보료 절감 효과도 함께 고려하세요.`;
  }

  function readBizInput() {
    return {
      entityType: $('bizEntityType').value,
      acquisitionMode: $('bizAcqMode').value,
      vehicleType: $('bizVehicleType').value,
      vehiclePrice: Number($('bizVehiclePrice').value) || 0,
      annualLeaseOrRentFee: Number($('bizAnnualFee').value) || 0,
      annualOperatingCost: Number($('bizAnnualOp').value) || 0,
      marginalTaxRatePct: Number($('bizTaxRate').value) || 20.9,
      businessUseRatioPct: Number($('bizUseRatio').value) || 0,
      hasDrivingLog: $('bizHasLog').checked,
      hasBizInsurance: $('bizHasIns').checked,
      isCommercial: $('bizIsCommercial').checked
    };
  }

  function renderBizTax() {
    const res = E.calcBusinessCarTax(readBizInput());

    $('bizKpis').innerHTML = [
      `<div class="kpi highlight"><div class="kpi-label">연간 총 절세액 (소득/법인세 + 부가세)</div><div class="kpi-value">${fmtWon(res.totalAnnualTaxSaving)}</div><div class="kpi-sub">소득/법인세 ${fmtWon(res.incomeOrCorpTaxSaving)} · 부가세 ${fmtWon(res.annualVatCredit)}</div></div>`,
      `<div class="kpi"><div class="kpi-label">당해 연도 비용인정액 (손금산입)</div><div class="kpi-value">${fmtWon(res.totalDeductible)}</div><div class="kpi-sub">감가상각 ${fmtWon(res.deductibleDepreciation)} + 유지비 ${fmtWon(res.deductibleOperating)}</div></div>`,
      `<div class="kpi ${res.carryoverDepreciation > 0 ? 'warn' : ''}"><div class="kpi-label">감가상각비 한도초과 이월액 (연 800만 초과)</div><div class="kpi-value">${fmtWon(res.carryoverDepreciation)}</div><div class="kpi-sub">다음 연도 연 800만 원 한도 내 이월공제</div></div>`,
      `<div class="kpi ${res.disallowedPersonal > 0 ? 'danger' : ''}"><div class="kpi-label">사적사용 등 손금불산입 (상여/불인정)</div><div class="kpi-value">${fmtWon(res.disallowedPersonal)}</div><div class="kpi-sub">적용 업무사용비율 ${res.effectiveBizRatioPct}% · 세후 실부담 ${fmtMan(res.afterTaxAnnualCost)}/년</div></div>`
    ].join('');

    const alerts = [];
    if (res.greenPlateRequired) {
      alerts.push(`<div class="alert-box warn"><strong>🟢 연두색 번호판 부착 의무 대상:</strong> 법인 소유·리스·렌트 승용차 중 취득가액 8,000만 원 이상(${fmtMan(res.vehiclePrice)})으로 신규·변경 등록 시 연두색 번호판 부착이 의무입니다.</div>`);
    }
    if (res.insuranceWarning) {
      alerts.push(`<div class="alert-box danger"><strong>🚨 업무전용 자동차보험 경고:</strong> ${res.insuranceWarning}</div>`);
    }
    if (res.vatCreditEligible) {
      alerts.push(`<div class="alert-box ok"><strong>✅ 부가세 매입세액공제 가능 차종:</strong> 차량 구입·리스·렌트료 및 유류·수선비의 부가세(10%) 공제 대상입니다 (연간 추정 부가세 절감 ${fmtWon(res.annualVatCredit)}).</div>`);
    } else {
      alerts.push(`<div class="alert-box"><strong>ℹ️ 비영업용 소형승용차 부가세 불공제:</strong> 일반 8인승 이하 승용차는 부가세 매입세액공제가 불가하며, 부가세 포함 금액을 기준으로 법인세/종합소득세 경비(연 800만/1,500만 한도)로 처리합니다.</div>`);
    }
    if (!res.hasDrivingLog && res.totalCarExpense > 15000000) {
      alerts.push(`<div class="alert-box warn"><strong>📝 운행기록부 작성 권장:</strong> 연간 차량 총비용(${fmtWon(res.totalCarExpense)})이 1,500만 원을 초과하므로, 4번 탭에서 국세청 표준 운행기록부를 작성해 업무사용비율을 입증하면 초과분 손금불산입(대표자 상여처분)을 방지할 수 있습니다.</div>`);
    }
    $('bizAlerts').innerHTML = alerts.join('');
  }

  function readPowertrainInput() {
    return {
      annualKm: Number($('ptAnnualKm').value) || 15000,
      years: Number($('ptYears').value) || 5,
      fuelPrice: Number($('ptFuelPrice').value) || 1680,
      kwhPrice: Number($('ptKwhPrice').value) || 330,
      icePrice: Number($('ptIcePrice').value) || 0,
      iceCc: Number($('ptIceCc').value) || 0,
      iceEff: Number($('ptIceEff').value) || 11.5,
      hevPrice: Number($('ptHevPrice').value) || 0,
      hevCc: Number($('ptHevCc').value) || 0,
      hevEff: Number($('ptHevEff').value) || 17.5,
      evPrice: Number($('ptEvPrice').value) || 0,
      evSubsidy: Number($('ptEvSubsidy').value) || 0,
      evEff: Number($('ptEvEff').value) || 5.2
    };
  }

  function renderPowertrain() {
    const res = E.comparePowertrains(readPowertrainInput());
    const best = res.rows.find((r) => r.id === res.bestId);

    const fmtBe = (v) => v === null ? '회수 불가' : (v === 0 ? '즉시 유리' : `${v}년`);

    $('ptKpis').innerHTML = [
      `<div class="kpi highlight"><div class="kpi-label">${res.years}년 총비용 최저 동력원</div><div class="kpi-value">${best.label}</div><div class="kpi-sub">${res.years}년 누적 ${fmtMan(best.totalCost)} (연 ${res.annualKm.toLocaleString()}km)</div></div>`,
      `<div class="kpi"><div class="kpi-label">하이브리드 손익분기 (vs 내연기관)</div><div class="kpi-value">${fmtBe(res.hevBreakEvenYears)}</div><div class="kpi-sub">취득세 40만 감면 + 연비 절감 반영</div></div>`,
      `<div class="kpi"><div class="kpi-label">전기차 손익분기 (vs 내연기관)</div><div class="kpi-value">${fmtBe(res.evBreakEvenYears)}</div><div class="kpi-sub">보조금 + 취득세 140만 감면 + 자동차세 13만 정액</div></div>`
    ].join('');

    const maxCost = Math.max(1, ...res.rows.map((r) => r.totalCost));
    const colors = ['c3', 'c1', 'c4'];
    $('ptBars').innerHTML = res.rows.map((r, i) => {
      const pct = Math.max(6, Math.round((r.totalCost / maxCost) * 100));
      const tag = r.id === res.bestId ? ' <span class="tag-ok">★ 최저 총비용</span>' : '';
      return `<div class="bar-row">
        <div class="bar-head"><span><strong>${r.label}</strong>${tag}</span><span><strong>${fmtWon(r.totalCost)}</strong> (초기 ${fmtMan(r.netInitial)} + 유지 ${fmtMan(r.totalCost - r.netInitial)})</span></div>
        <div class="bar-track"><div class="bar-fill ${colors[i % 3]}" style="width:${pct}%"></div></div>
      </div>`;
    }).join('');

    $('ptTableBody').innerHTML = res.rows.map((r) => {
      const cls = r.id === res.bestId ? ' class="total-row"' : '';
      return `<tr${cls}>
        <td>${r.label}${r.id === res.bestId ? ' ★' : ''}</td>
        <td>${fmtWon(r.netInitial)}</td>
        <td>${fmtWon(r.annualEnergy)}</td>
        <td>${fmtWon(r.annualAutoTaxYear1)}</td>
        <td>${fmtWon(r.totalEnergy)}</td>
        <td>${fmtWon(r.totalAutoTax)}</td>
        <td>${fmtWon(r.totalMaint)}</td>
        <td><strong>${fmtWon(r.totalCost)}</strong></td>
      </tr>`;
    }).join('');
  }

  function renderDrivingLog() {
    const summary = E.buildDrivingLogSummary(logEntries);
    const tbody = $('logTableBody');
    tbody.innerHTML = summary.rows.map((r, idx) => `
      <tr>
        <td><input type="date" data-idx="${idx}" data-field="date" value="${r.date}" /></td>
        <td><input type="text" data-idx="${idx}" data-field="dept" value="${r.dept}" /></td>
        <td><input type="text" data-idx="${idx}" data-field="driver" value="${r.driver}" /></td>
        <td><input type="number" data-idx="${idx}" data-field="startOdo" value="${r.startOdo}" min="0" /></td>
        <td><input type="number" data-idx="${idx}" data-field="endOdo" value="${r.endOdo}" min="0" /></td>
        <td><strong>${r.tripKm.toLocaleString()} km</strong></td>
        <td>
          <select data-idx="${idx}" data-field="purpose">
            <option value="business"${r.purpose === 'business' ? ' selected' : ''}>일반업무용</option>
            <option value="commute"${r.purpose === 'commute' ? ' selected' : ''}>출퇴근용</option>
            <option value="personal"${r.purpose === 'personal' ? ' selected' : ''}>비업무용</option>
          </select>
        </td>
        <td><input type="text" data-idx="${idx}" data-field="note" value="${r.note}" /></td>
        <td class="no-print"><button class="btn danger sm" data-del="${idx}" type="button">삭제</button></td>
      </tr>
    `).join('') + `
      <tr class="total-row">
        <td colspan="5">합계 (${summary.rows.length}건)</td>
        <td>${summary.totalKm.toLocaleString()} km</td>
        <td colspan="3">업무용 ${summary.businessKm.toLocaleString()} km (출퇴근 ${summary.commuteKm} + 일반업무 ${summary.generalBizKm}) · 비업무 ${summary.personalKm} km</td>
      </tr>
    `;

    $('logKpis').innerHTML = [
      `<div class="kpi highlight"><div class="kpi-label">집계 업무사용비율</div><div class="kpi-value">${summary.businessUseRatioPct}%</div><div class="kpi-sub">업무 ${summary.businessKm.toLocaleString()} km / 전체 ${summary.totalKm.toLocaleString()} km</div></div>`,
      `<div class="kpi"><div class="kpi-label">일반업무용 주행</div><div class="kpi-value">${summary.generalBizKm.toLocaleString()} km</div><div class="kpi-sub">거래처 방문 · 현장 점검 등</div></div>`,
      `<div class="kpi"><div class="kpi-label">출퇴근용 주행 (업무인정)</div><div class="kpi-value">${summary.commuteKm.toLocaleString()} km</div><div class="kpi-sub">세법상 업무사용거리 포함</div></div>`,
      `<div class="kpi ${summary.personalKm > 0 ? 'warn' : ''}"><div class="kpi-label">비업무용 주행</div><div class="kpi-value">${summary.personalKm.toLocaleString()} km</div><div class="kpi-sub">사적 사용 구간</div></div>`
    ].join('');
  }

  function renderAll() {
    renderTco();
    renderBizTax();
    renderPowertrain();
    renderDrivingLog();
  }

  function downloadText(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }

  // Event wiring
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(btn.dataset.tab).classList.add('active');
    });
  });

  document.querySelectorAll('.pill[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = PRESETS[btn.dataset.preset];
      if (!p) return;
      Object.keys(p).forEach((k) => {
        const el = $(k);
        if (!el) return;
        if (el.type === 'checkbox') el.checked = Boolean(p[k]);
        else el.value = String(p[k]);
      });
      renderAll();
    });
  });

  document.querySelectorAll('#tab-tco input, #tab-tco select').forEach((el) => {
    el.addEventListener('input', renderTco);
    el.addEventListener('change', renderTco);
  });

  document.querySelectorAll('#tab-biztax input, #tab-biztax select').forEach((el) => {
    el.addEventListener('input', () => { renderBizTax(); renderTco(); });
    el.addEventListener('change', () => { renderBizTax(); renderTco(); });
  });

  document.querySelectorAll('#tab-powertrain input').forEach((el) => {
    el.addEventListener('input', renderPowertrain);
  });

  $('logTableBody').addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.idx === undefined) return;
    const idx = Number(t.dataset.idx);
    const field = t.dataset.field;
    if (!logEntries[idx]) return;
    logEntries[idx][field] = (field === 'startOdo' || field === 'endOdo') ? (Number(t.value) || 0) : t.value;
    renderDrivingLog();
  });

  $('logTableBody').addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.idx !== undefined && t.dataset.field === 'purpose') {
      logEntries[Number(t.dataset.idx)].purpose = t.value;
      renderDrivingLog();
    }
  });

  $('logTableBody').addEventListener('click', (e) => {
    const del = e.target.dataset.del;
    if (del !== undefined) {
      logEntries.splice(Number(del), 1);
      renderDrivingLog();
    }
  });

  $('btnAddLogRow').addEventListener('click', () => {
    const last = logEntries[logEntries.length - 1];
    const start = last ? last.endOdo : 10000;
    const [driver, dept] = ($('logDefaultDriver').value || '김대표 / 경영지원').split('/').map((s) => s.trim());
    logEntries.push({
      date: new Date().toISOString().slice(0, 10),
      dept: dept || '경영지원',
      driver: driver || '김대표',
      startOdo: start,
      endOdo: start + 45,
      purpose: 'business',
      note: '거래처 업무 방문'
    });
    renderDrivingLog();
  });

  $('btnSyncLogRatio').addEventListener('click', () => {
    const summary = E.buildDrivingLogSummary(logEntries);
    $('bizUseRatio').value = String(summary.businessUseRatioPct);
    $('bizHasLog').checked = true;
    renderBizTax();
    renderTco();
    document.querySelector('.tab[data-tab="tab-biztax"]').click();
  });

  $('btnExportCsv').addEventListener('click', () => {
    const csv = E.exportDrivingLogCsv({
      carModel: $('logCarModel').value,
      plateNumber: $('logPlateNumber').value
    }, logEntries);
    downloadText('NTS_Driving_Log_2026.csv', csv, 'text/csv;charset=utf-8');
  });

  $('btnExportJson').addEventListener('click', () => {
    const payload = {
      generatedAt: new Date().toISOString(),
      tco: E.compareAcquisitionModes(readTcoInput()),
      businessTax: E.calcBusinessCarTax(readBizInput()),
      powertrain: E.comparePowertrains(readPowertrainInput()),
      drivingLog: E.buildDrivingLogSummary(logEntries)
    };
    downloadText('K_Car_Lease_Tax_Report_2026.json', JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
  });

  $('btnPrintPdf').addEventListener('click', () => window.print());

  renderAll();
})();
