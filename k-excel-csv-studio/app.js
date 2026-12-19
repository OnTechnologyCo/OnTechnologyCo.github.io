import {
  COURIER_PRESETS,
  DEMO_PRESETS,
  decodeBytesAuto,
  parseDelimited,
  serializeCsv,
  mergeTables,
  deduplicateRows,
  cleanTable,
  autoMapCourierColumns,
  convertToCourierFormat,
  pivotAggregate
} from './csv-engine.js';

const state = {
  files: [], // { name, headers, rows, encoding, repairedFromEucKr }
  rawMerged: { headers: [], rows: [] },
  working: { headers: [], rows: [] },
  repairedCount: 0,
  courierResult: null,
  pivotResult: null
};

const $ = (id) => document.getElementById(id);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatNum(n) {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('ko-KR');
}

function downloadBlob(content, filename, mimeType) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportAsXlsx(headers, rows, filename) {
  if (typeof window.XLSX === 'undefined') {
    alert('Excel(.xlsx) 라이브러리가 로드되지 않아 UTF-8 BOM CSV로 대신 다운로드합니다.');
    downloadBlob(serializeCsv(headers, rows, { includeBom: true }), filename.replace(/\.xlsx$/i, '.csv'), 'text/csv;charset=utf-8');
    return;
  }
  const aoa = [headers, ...rows];
  const ws = window.XLSX.utils.aoa_to_sheet(aoa);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  window.XLSX.writeFile(wb, filename);
}

function renderTable(container, headers, rows, maxRows = 100) {
  if (!headers || headers.length === 0) {
    container.innerHTML = '<p style="padding:18px;color:#94a3b8;margin:0;">표시할 데이터가 없습니다.</p>';
    return;
  }
  const slice = rows.slice(0, maxRows);
  const thead = `<thead><tr><th>#</th>${headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${slice
    .map(
      (r, idx) =>
        `<tr><td style="color:#94a3b8">${idx + 1}</td>${headers
          .map((_, ci) => `<td title="${escapeHtml(r[ci] ?? '')}">${escapeHtml(r[ci] ?? '')}</td>`)
          .join('')}</tr>`
    )
    .join('')}</tbody>`;
  container.innerHTML = `<table>${thead}${tbody}</table>`;
}

function updateStats() {
  $('statFiles').textContent = `${state.files.length}개`;
  $('statRows').textContent = `${state.working.rows.length.toLocaleString('ko-KR')}행`;
  $('statCols').textContent = `${state.working.headers.length}열`;
  $('statRepaired').textContent = `${state.repairedCount.toLocaleString('ko-KR')}건`;
}

function renderFileList() {
  const el = $('fileList');
  if (state.files.length === 0) {
    el.innerHTML = '';
    return;
  }
  el.innerHTML = state.files
    .map(
      (f, idx) => `
      <div class="file-item">
        <div>
          <strong>${escapeHtml(f.name)}</strong>
          <span class="file-meta"> — ${f.rows.length.toLocaleString('ko-KR')}행 × ${f.headers.length}열</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="enc-pill ${f.repairedFromEucKr ? 'repaired' : ''}">
            ${f.repairedFromEucKr ? 'EUC-KR/CP949 복구됨' : escapeHtml(f.encoding.toUpperCase())}
          </span>
          <button type="button" class="btn sm danger" data-remove-file="${idx}">제거</button>
        </div>
      </div>`
    )
    .join('');

  el.querySelectorAll('[data-remove-file]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-remove-file'));
      state.files.splice(idx, 1);
      rebuildMerged();
    });
  });
}

function rebuildMerged() {
  const mode = $('mergeMode').value;
  const addSourceCol = $('addSourceCol').value === 'yes';
  const merged = mergeTables(state.files, { mode, addSourceCol });
  state.rawMerged = merged;
  state.working = { headers: [...merged.headers], rows: merged.rows.map((r) => [...r]) };
  state.repairedCount = state.files.filter((f) => f.repairedFromEucKr).length;

  renderFileList();
  refreshAllViews();
}

function renderDedupChips() {
  const wrap = $('dedupColChips');
  if (state.working.headers.length === 0) {
    wrap.innerHTML = '<span style="color:#94a3b8;font-size:12.5px;">먼저 데이터를 불러오세요.</span>';
    return;
  }
  wrap.innerHTML = state.working.headers
    .map((h) => {
      const checked = /주문번호|연락처|전화|이메일/.test(h) ? 'checked' : '';
      return `<label class="col-chip"><input type="checkbox" value="${escapeHtml(h)}" ${checked} /> ${escapeHtml(h)}</label>`;
    })
    .join('');
}

function renderCourierMapping() {
  const presetKey = $('courierPreset').value;
  const preset = COURIER_PRESETS[presetKey];
  const autoMap = autoMapCourierColumns(state.working.headers, presetKey);
  const grid = $('courierMappingGrid');

  if (state.working.headers.length === 0) {
    grid.innerHTML = '<span style="color:#94a3b8;font-size:12.5px;">먼저 주문서 CSV/XLSX 파일을 불러오세요.</span>';
    return;
  }

  const optionsHtml = (selected) =>
    `<option value="">(매핑 안 함 / 기본값)</option>` +
    state.working.headers
      .map((h) => `<option value="${escapeHtml(h)}" ${h === selected ? 'selected' : ''}>${escapeHtml(h)}</option>`)
      .join('');

  grid.innerHTML = preset.columns
    .map(
      (col) => `
      <label class="field">
        ${escapeHtml(col.label)} ${col.required ? '<span style="color:#f59e0b">*필수</span>' : ''}
        <select data-courier-field="${col.key}">
          ${optionsHtml(autoMap[col.key] || '')}
        </select>
      </label>`
    )
    .join('');
}

function renderPivotSelectors() {
  const gSel = $('pivotGroupCol');
  const vSel = $('pivotValueCol');
  if (state.working.headers.length === 0) {
    gSel.innerHTML = '';
    vSel.innerHTML = '';
    return;
  }
  const defaultGroup =
    state.working.headers.find((h) => /상품명|구분|채널|카테고리|등급|_출처파일/.test(h)) ||
    state.working.headers[0];
  const defaultVal =
    state.working.headers.find((h) => /금액|매출|가격|정산|수량/.test(h)) || '';

  gSel.innerHTML = state.working.headers
    .map((h) => `<option value="${escapeHtml(h)}" ${h === defaultGroup ? 'selected' : ''}>${escapeHtml(h)}</option>`)
    .join('');

  vSel.innerHTML =
    `<option value="">(행 개수만 집계)</option>` +
    state.working.headers
      .map((h) => `<option value="${escapeHtml(h)}" ${h === defaultVal ? 'selected' : ''}>${escapeHtml(h)}</option>`)
      .join('');
}

function refreshAllViews() {
  updateStats();
  const { headers, rows } = state.working;
  $('previewMeta').textContent = rows.length > 0 ? `(상위 ${Math.min(rows.length, 100)}행 표시 / 전체 ${rows.length.toLocaleString('ko-KR')}행)` : '';
  renderTable($('previewTableWrap'), headers, rows, 100);
  renderTable($('cleanPreviewWrap'), headers, rows, 100);
  renderDedupChips();
  renderCourierMapping();
  renderPivotSelectors();

  if (rows.length > 0) {
    runCourierConversion();
    runPivot();
  } else {
    $('courierPreviewWrap').innerHTML = '';
    $('courierWarnings').innerHTML = '';
    $('pivotTableWrap').innerHTML = '';
    $('pivotSummaryMeta').textContent = '';
  }
}

async function handleUploadedFiles(fileList) {
  const encMode = $('encodingMode').value;
  for (const file of Array.from(fileList)) {
    const ext = file.name.split('.').pop().toLowerCase();
    const buf = await file.arrayBuffer();

    if ((ext === 'xlsx' || ext === 'xls') && typeof window.XLSX !== 'undefined') {
      const wb = window.XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const aoa = window.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
      if (aoa.length > 0) {
        const headers = aoa[0].map((h, i) => String(h || '').trim() || `컬럼_${i + 1}`);
        const rows = aoa.slice(1).map((r) => headers.map((_, i) => String(r[i] ?? '')));
        state.files.push({
          name: file.name,
          headers,
          rows,
          encoding: 'xlsx',
          repairedFromEucKr: false
        });
      }
    } else {
      const decoded = decodeBytesAuto(new Uint8Array(buf), encMode);
      const parsed = parseDelimited(decoded.text);
      if (parsed.headers.length > 0) {
        state.files.push({
          name: file.name,
          headers: parsed.headers,
          rows: parsed.rows,
          encoding: decoded.encoding,
          repairedFromEucKr: decoded.repairedFromEucKr
        });
      }
    }
  }
  rebuildMerged();
}

function loadDemoPreset(key) {
  const preset = DEMO_PRESETS[key];
  if (!preset) return;
  state.files = preset.files.map((f) => {
    const parsed = parseDelimited(f.csv);
    return {
      name: f.name,
      headers: parsed.headers,
      rows: parsed.rows,
      encoding: f.encoding,
      repairedFromEucKr: f.encoding === 'euc-kr'
    };
  });
  $('cleanNotice').innerHTML = '';
  $('mergeNotice').innerHTML = `<div class="notice">샘플 불러오기 완료: <strong>${escapeHtml(preset.label)}</strong> (${state.files.length}개 파일)</div>`;
  rebuildMerged();
}

function applyCleanAndDedup() {
  if (state.working.headers.length === 0) return;

  const cleaned = cleanTable(state.working.headers, state.working.rows, {
    trimWhitespace: $('optTrim').checked,
    removeEmptyRows: $('optDropEmpty').checked,
    normalizePhones: $('optPhone').checked,
    normalizeCurrencies: $('optCurrency').checked,
    normalizeDates: $('optDate').checked
  });

  const selectedKeys = Array.from($('dedupColChips').querySelectorAll('input:checked')).map((i) => i.value);
  const deduped = deduplicateRows(cleaned.headers, cleaned.rows, selectedKeys, {
    keep: $('dedupKeep').value
  });

  state.working = { headers: cleaned.headers, rows: deduped.rows };
  state.repairedCount += cleaned.stats.cellsChanged + deduped.removedCount + cleaned.stats.emptyRowsRemoved;

  $('cleanNotice').innerHTML = `
    <div class="notice">
      정제 완료: 셀 <strong>${cleaned.stats.cellsChanged}개</strong> 정규화 ·
      빈 행 <strong>${cleaned.stats.emptyRowsRemoved}건</strong> 삭제 ·
      중복 행 <strong>${deduped.removedCount}건</strong> 제거 →
      최종 <strong>${deduped.rows.length}행</strong>
    </div>`;

  updateStats();
  renderTable($('previewTableWrap'), state.working.headers, state.working.rows, 100);
  renderTable($('cleanPreviewWrap'), state.working.headers, state.working.rows, 100);
  runCourierConversion();
  runPivot();
}

function runCourierConversion() {
  if (state.working.headers.length === 0) return;
  const presetKey = $('courierPreset').value;
  const mapping = {};
  $('courierMappingGrid')
    .querySelectorAll('[data-courier-field]')
    .forEach((sel) => {
      mapping[sel.getAttribute('data-courier-field')] = sel.value;
    });

  const defaults = {
    freightType: $('courierFreight').value,
    boxQty: $('courierBoxQty').value || '1'
  };

  const result = convertToCourierFormat(state.working.headers, state.working.rows, presetKey, mapping, defaults);
  state.courierResult = result;

  if (result.warnings.length > 0) {
    const sample = result.warnings
      .slice(0, 6)
      .map((w) => escapeHtml(w.message))
      .join(' / ');
    $('courierWarnings').innerHTML = `
      <div class="notice warn">
        ⚠ 검증 경고 <strong>${result.warnings.length}건</strong> 발견: ${sample}${result.warnings.length > 6 ? ' ...' : ''}
      </div>`;
  } else {
    $('courierWarnings').innerHTML = `
      <div class="notice">
        ✅ <strong>${escapeHtml(result.preset.name)}</strong> 양식 검증 통과 (${result.rows.length}건 오류 없음)
      </div>`;
  }
  renderTable($('courierPreviewWrap'), result.headers, result.rows, 100);
}

function runPivot() {
  if (state.working.headers.length === 0) return;
  const groupByCol = $('pivotGroupCol').value;
  const valueCol = $('pivotValueCol').value;
  const sortBy = $('pivotSortBy').value;

  const res = pivotAggregate(state.working.headers, state.working.rows, {
    groupByCol,
    valueCol,
    sortBy
  });
  state.pivotResult = { ...res, groupByCol, valueCol };

  $('pivotSummaryMeta').textContent = `— 총 ${res.groups.length}개 그룹 · ${formatNum(res.totalCount)}건 · 합계 ${formatNum(res.totalSum)}`;

  const maxShare = Math.max(...res.groups.map((g) => Math.abs(g.sharePct)), 1);
  const rowsHtml = res.groups
    .map(
      (g) => `
      <tr>
        <td><strong>${escapeHtml(g.key)}</strong></td>
        <td>${formatNum(g.count)}</td>
        <td>${formatNum(g.sum)}</td>
        <td>${formatNum(g.avg)}</td>
        <td>${formatNum(g.min)}</td>
        <td>${formatNum(g.max)}</td>
        <td>
          <span class="bar-track"><span class="bar-fill" style="width:${Math.min(100, (Math.abs(g.sharePct) / maxShare) * 100).toFixed(1)}%"></span></span>
          ${g.sharePct.toFixed(1)}%
        </td>
      </tr>`
    )
    .join('');

  $('pivotTableWrap').innerHTML = `
    <table>
      <thead>
        <tr>
          <th>${escapeHtml(groupByCol)}</th>
          <th>건수</th>
          <th>합계</th>
          <th>평균</th>
          <th>최소</th>
          <th>최대</th>
          <th>비중(%)</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`;
}

function init() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      $(`panel-${btn.dataset.tab}`).classList.add('active');
    });
  });

  // Dropzone
  const dz = $('dropzone');
  const fi = $('fileInput');
  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    if (e.dataTransfer.files?.length) handleUploadedFiles(e.dataTransfer.files);
  });
  fi.addEventListener('change', (e) => {
    if (e.target.files?.length) handleUploadedFiles(e.target.files);
    fi.value = '';
  });

  $('mergeMode').addEventListener('change', rebuildMerged);
  $('addSourceCol').addEventListener('change', rebuildMerged);

  // Demo buttons
  document.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => loadDemoPreset(btn.dataset.demo));
  });

  $('btnResetAll').addEventListener('click', () => {
    state.files = [];
    state.rawMerged = { headers: [], rows: [] };
    state.working = { headers: [], rows: [] };
    state.repairedCount = 0;
    state.courierResult = null;
    state.pivotResult = null;
    $('mergeNotice').innerHTML = '';
    $('cleanNotice').innerHTML = '';
    renderFileList();
    refreshAllViews();
  });

  // Downloads Tab 1
  $('btnDownloadCsv').addEventListener('click', () => {
    if (!state.working.headers.length) return;
    downloadBlob(serializeCsv(state.working.headers, state.working.rows, { includeBom: true }), 'merged_utf8_bom.csv', 'text/csv;charset=utf-8');
  });
  $('btnDownloadXlsx').addEventListener('click', () => {
    if (!state.working.headers.length) return;
    exportAsXlsx(state.working.headers, state.working.rows, 'merged_data.xlsx');
  });
  $('btnCopyTsv').addEventListener('click', async () => {
    if (!state.working.headers.length) return;
    const tsv = serializeCsv(state.working.headers, state.working.rows, { delimiter: '\t', includeBom: false });
    await navigator.clipboard.writeText(tsv);
    $('mergeNotice').innerHTML = '<div class="notice">📋 클립보드에 TSV 형식으로 복사되었습니다. 엑셀 시트에서 바로 Ctrl+V 하세요!</div>';
  });

  // Tab 2 Clean
  $('btnApplyClean').addEventListener('click', applyCleanAndDedup);
  $('btnDownloadCleanedCsv').addEventListener('click', () => {
    if (!state.working.headers.length) return;
    downloadBlob(serializeCsv(state.working.headers, state.working.rows, { includeBom: true }), 'cleaned_utf8_bom.csv', 'text/csv;charset=utf-8');
  });
  $('btnRestoreRaw').addEventListener('click', () => {
    state.working = {
      headers: [...state.rawMerged.headers],
      rows: state.rawMerged.rows.map((r) => [...r])
    };
    $('cleanNotice').innerHTML = '<div class="notice">원본 병합 데이터로 되돌렸습니다.</div>';
    refreshAllViews();
  });

  // Tab 3 Courier
  $('courierPreset').addEventListener('change', () => {
    renderCourierMapping();
    runCourierConversion();
  });
  $('btnBuildCourier').addEventListener('click', runCourierConversion);
  $('btnDownloadCourierCsv').addEventListener('click', () => {
    if (!state.courierResult) runCourierConversion();
    if (!state.courierResult) return;
    const { preset, headers, rows } = state.courierResult;
    downloadBlob(serializeCsv(headers, rows, { includeBom: true }), `${preset.id}_송장업로드.csv`, 'text/csv;charset=utf-8');
  });
  $('btnDownloadCourierXlsx').addEventListener('click', () => {
    if (!state.courierResult) runCourierConversion();
    if (!state.courierResult) return;
    const { preset, headers, rows } = state.courierResult;
    exportAsXlsx(headers, rows, `${preset.id}_송장업로드.xlsx`);
  });

  // Tab 4 Pivot
  $('btnRunPivot').addEventListener('click', runPivot);
  $('pivotGroupCol').addEventListener('change', runPivot);
  $('pivotValueCol').addEventListener('change', runPivot);
  $('pivotSortBy').addEventListener('change', runPivot);
  $('btnDownloadPivotCsv').addEventListener('click', () => {
    if (!state.pivotResult) runPivot();
    if (!state.pivotResult) return;
    const headers = [state.pivotResult.groupByCol, '건수', '합계', '평균', '최소', '최대', '비중(%)'];
    const rows = state.pivotResult.groups.map((g) => [
      g.key,
      String(g.count),
      String(Math.round(g.sum)),
      String(Math.round(g.avg)),
      String(Math.round(g.min)),
      String(Math.round(g.max)),
      `${g.sharePct.toFixed(1)}%`
    ]);
    downloadBlob(serializeCsv(headers, rows, { includeBom: true }), 'pivot_summary.csv', 'text/csv;charset=utf-8');
  });

  // Auto-load orders demo on first visit for immediate value preview
  loadDemoPreset('orders_merge');
}

init();
