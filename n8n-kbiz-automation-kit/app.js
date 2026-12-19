(function () {
  'use strict';

  var CATALOG = [
    {
      file: '01-smartstore-coupang-daily-margin-alert.json',
      short: '01. 스마트스토어·쿠팡 일일 순마진 알림',
      desc: '매일 21시(KST) Google Sheets 주문을 조회해 2026 스마트스토어(5.83%)·쿠팡(10.8%) 수수료와 부가세(10%)를 자동 공제하고 저마진 SKU를 텔레그램으로 경고합니다.'
    },
    {
      file: '02-korean-tax-invoice-receipt-vat-tracker.json',
      short: '02. 세금계산서·영수증 AI 부가세 장부',
      desc: 'Gmail 수신 세금계산서·영수증에서 거래처·사업자번호·공급가액·부가세를 AI JSON으로 추출하고 10% 부가세 교차 검증 후 매입 장부에 자동 기록합니다.'
    },
    {
      file: '03-seller-cs-inquiry-ai-draft-responder.json',
      short: '03. 고객 CS·교환/반품 AI 답변 초안',
      desc: 'Webhook으로 들어온 고객 문의를 배송/교환·반품/증빙/일반으로 분류하고 정중한 한국어 답변 초안을 작성하며 긴급 클레임은 텔레그램으로 즉시 알립니다.'
    },
    {
      file: '04-b2b-quote-invoice-followup-automation.json',
      short: '04. B2B 견적서 발송 & 72시간 팔로업',
      desc: '견적 요청 Webhook 접수 시 견적번호(Q-YYYYMMDD-NNN)와 부가세 10% HTML 견적서를 즉시 발송하고 72시간 대기 후 자동 팔로업 메일과 CRM 알림을 보냅니다.'
    },
    {
      file: '05-korean-business-news-competitor-briefing.json',
      short: '05. 오전 8시 업계·경쟁사 AI 모닝 브리핑',
      desc: '평일 오전 8시(KST) 한국 Google News RSS를 수집·중복 제거·키워드 필터링한 뒤 경영진/셀러용 3줄 요약과 1줄 액션 아이템을 텔레그램으로 전송합니다.'
    }
  ];

  var loaded = [];
  var selectedIdx = 0;

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function clearEl(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function fmtKrw(n) {
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  function downloadJson(filename, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function copyText(str, statusNode) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(str).then(function () {
        statusNode.textContent = '복사 완료! n8n 캔버스에서 Ctrl+V로 붙여넣으세요.';
      }).catch(function () {
        statusNode.textContent = '클립보드 권한이 제한되어 .json 다운로드를 이용해 주세요.';
      });
    } else {
      statusNode.textContent = '브라우저에서 클립보드 API가 비활성화되어 있습니다.';
    }
  }

  function renderExplorer() {
    var listEl = document.getElementById('wf-list');
    clearEl(listEl);

    loaded.forEach(function (entry, idx) {
      var btn = el('button', 'wf-item' + (idx === selectedIdx ? ' active' : ''));
      btn.type = 'button';
      btn.appendChild(el('div', 'wf-item-title', entry.meta.short));
      btn.appendChild(el('div', 'wf-item-sub', entry.wf.nodes.length + ' nodes · ' + entry.wf.tags.map(function (t) { return '#' + t.name; }).join(' ')));
      btn.addEventListener('click', function () {
        selectedIdx = idx;
        document.getElementById('copy-status').textContent = '';
        renderExplorer();
      });
      listEl.appendChild(btn);
    });

    var current = loaded[selectedIdx];
    if (!current) return;

    document.getElementById('wf-title').textContent = current.wf.name;
    document.getElementById('wf-desc').textContent = current.meta.desc;

    var pipeEl = document.getElementById('wf-pipeline');
    clearEl(pipeEl);
    current.wf.nodes.forEach(function (n, i) {
      if (i > 0) pipeEl.appendChild(el('span', 'node-arrow', '→'));
      pipeEl.appendChild(el('span', 'node-chip', (i + 1) + '. ' + n.name));
    });

    document.getElementById('wf-json').textContent = JSON.stringify(current.wf, null, 2);
  }

  function getBuiltWorkflow() {
    var idx = Number(document.getElementById('b-wf').value) || 0;
    var baseEntry = loaded[idx];
    if (!baseEntry) return null;
    var opts = {
      scheduleHourKst: Number(document.getElementById('b-hour').value),
      marginThresholdPct: Number(document.getElementById('b-margin').value),
      vatRatePct: Number(document.getElementById('b-vat').value),
      openaiModel: document.getElementById('b-model').value,
      telegramChatId: document.getElementById('b-chat').value
    };
    return {
      file: 'custom-' + baseEntry.meta.file,
      wf: window.KBizN8nEngine.customizeWorkflow(baseEntry.wf, opts)
    };
  }

  function renderBuilder() {
    var built = getBuiltWorkflow();
    if (!built) return;
    document.getElementById('builder-json').textContent = JSON.stringify(built.wf, null, 2);
  }

  function renderRoi() {
    var res = window.KBizN8nEngine.calculateRoi({
      dailyRuns: Number(document.getElementById('r-daily').value),
      stepsPerRun: Number(document.getElementById('r-steps').value),
      manualMinutesPerRun: Number(document.getElementById('r-mins').value),
      hourlyWageKrw: Number(document.getElementById('r-wage').value),
      selfHostVpsUsd: Number(document.getElementById('r-vps').value),
      fxKrw: Number(document.getElementById('r-fx').value)
    });

    document.getElementById('kpi-ops').textContent = res.monthlyRuns.toLocaleString('ko-KR') + '회 / ' + res.monthlyOps.toLocaleString('ko-KR') + ' ops';
    document.getElementById('kpi-hours').textContent = res.hoursSavedMonthly.toLocaleString('ko-KR') + '시간/월';
    document.getElementById('kpi-monthly').textContent = fmtKrw(res.totalMonthlyBenefitKrw);
    document.getElementById('kpi-annual').textContent = fmtKrw(res.annualBenefitKrw);

    var tbody = document.getElementById('roi-tbody');
    clearEl(tbody);

    var rows = [
      { name: 'n8n 셀프호스팅 (Docker/VPS)', basis: '무제한 실행 (서버비만)', p: res.platforms.n8nSelfHost, diff: '기준 (최저가)', hi: true },
      { name: 'n8n Cloud Starter', basis: '실행 횟수 기준', p: res.platforms.n8nCloud, diff: '+' + fmtKrw(Math.max(0, res.platforms.n8nCloud.krw - res.platforms.n8nSelfHost.krw)), hi: false },
      { name: 'Make (구 Integromat)', basis: '오퍼레이션(스텝) 기준', p: res.platforms.make, diff: '+' + fmtKrw(res.softwareSavedVsMakeKrw), hi: false },
      { name: 'Zapier Professional', basis: '태스크(액션) 기준', p: res.platforms.zapier, diff: '+' + fmtKrw(res.softwareSavedVsZapierKrw), hi: false }
    ];

    rows.forEach(function (r) {
      var tr = el('tr', r.hi ? 'highlight' : '');
      tr.appendChild(el('td', '', r.name));
      tr.appendChild(el('td', '', r.basis));
      tr.appendChild(el('td', '', '$' + r.p.usd.toFixed(2)));
      tr.appendChild(el('td', '', fmtKrw(r.p.krw)));
      tr.appendChild(el('td', '', r.diff));
      tbody.appendChild(tr);
    });
  }

  function wireTabs() {
    var tabBtns = Array.prototype.slice.call(document.querySelectorAll('.tab-btn'));
    tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = btn.getAttribute('data-tab');
        tabBtns.forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        ['explorer', 'builder', 'roi', 'guide'].forEach(function (id) {
          document.getElementById('panel-' + id).classList.toggle('active', id === target);
        });
      });
    });
  }

  function init() {
    wireTabs();
    renderRoi();

    ['r-daily', 'r-steps', 'r-mins', 'r-wage', 'r-vps', 'r-fx'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderRoi);
    });

    document.getElementById('btn-copy-json').addEventListener('click', function () {
      var current = loaded[selectedIdx];
      if (current) copyText(JSON.stringify(current.wf, null, 2), document.getElementById('copy-status'));
    });

    document.getElementById('btn-dl-json').addEventListener('click', function () {
      var current = loaded[selectedIdx];
      if (current) downloadJson(current.meta.file, current.wf);
    });

    ['b-wf', 'b-hour', 'b-margin', 'b-vat', 'b-model', 'b-chat'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderBuilder);
      document.getElementById(id).addEventListener('change', renderBuilder);
    });

    document.getElementById('btn-build-copy').addEventListener('click', function () {
      var built = getBuiltWorkflow();
      if (built) copyText(JSON.stringify(built.wf, null, 2), document.getElementById('build-status'));
    });

    document.getElementById('btn-build-dl').addEventListener('click', function () {
      var built = getBuiltWorkflow();
      if (built) downloadJson(built.file, built.wf);
    });

    Promise.all(CATALOG.map(function (meta) {
      return fetch('./workflows/' + meta.file)
        .then(function (r) { return r.json(); })
        .then(function (wf) { return { meta: meta, wf: wf }; });
    })).then(function (items) {
      loaded = items;
      var selectEl = document.getElementById('b-wf');
      clearEl(selectEl);
      loaded.forEach(function (entry, idx) {
        var opt = el('option', '', entry.meta.short);
        opt.value = String(idx);
        selectEl.appendChild(opt);
      });
      renderExplorer();
      renderBuilder();
    }).catch(function () {
      document.getElementById('wf-title').textContent = '워크플로우 JSON 로드 실패';
    });
  }

  document.addEventListener('DOMContentLoaded', init);
})();
