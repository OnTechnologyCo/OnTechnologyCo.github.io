(function () {
  'use strict';

  const eng = window.KImageEngine;

  // --- Helpers (DOM API only) ---
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function extForMime(mime) {
    if (mime === 'image/png') return 'png';
    if (mime === 'image/webp') return 'webp';
    return 'jpg';
  }

  function stripExt(name) {
    return String(name || 'image').replace(/\.[^.]+$/, '');
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) { resolve(blob); }, mime, quality);
    });
  }

  function loadImageFromBlob(blob) {
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function (err) {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
    });
  }

  // --- Tabs ---
  const tabBtns = document.querySelectorAll('.tab-btn');
  const panels = document.querySelectorAll('.panel');
  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      const target = btn.getAttribute('data-tab');
      tabBtns.forEach(function (b) {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach(function (p) {
        p.classList.toggle('active', p.id === 'panel-' + target);
      });
    });
  });

  // ==========================================================
  // TAB 1: BATCH RESIZE & COMPRESS + EXIF SCRUB
  // ==========================================================
  const batchPresetEl = document.getElementById('batch-preset');
  const batchWidthEl = document.getElementById('batch-width');
  const batchHeightEl = document.getElementById('batch-height');
  const batchFitEl = document.getElementById('batch-fit');
  const batchBgEl = document.getElementById('batch-bg');
  const batchFormatEl = document.getElementById('batch-format');
  const batchQualityEl = document.getElementById('batch-quality');
  const batchQualityVal = document.getElementById('batch-quality-val');
  const batchPresetNote = document.getElementById('batch-preset-note');
  const batchDropzone = document.getElementById('batch-dropzone');
  const batchInput = document.getElementById('batch-input');
  const batchSummary = document.getElementById('batch-summary');
  const batchResults = document.getElementById('batch-results');
  const btnBatchPick = document.getElementById('btn-batch-pick');
  const btnBatchRun = document.getElementById('btn-batch-run');
  const btnBatchZip = document.getElementById('btn-batch-zip');
  const btnBatchClear = document.getElementById('btn-batch-clear');
  const btnBatchSample = document.getElementById('btn-batch-sample');

  let batchSources = []; // [{ name, blob, img, origBytes }]
  let batchOutputs = []; // [{ name, blob, u8, w, h, origBytes, outBytes, previewUrl }]

  eng.MARKET_PRESETS.forEach(function (p) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.label;
    batchPresetEl.appendChild(opt);
  });

  function applyBatchPreset() {
    const p = eng.getPresetById(batchPresetEl.value);
    batchWidthEl.value = p.width;
    batchHeightEl.value = p.height;
    batchFitEl.value = p.defaultFit;
    batchBgEl.value = p.bgColor;
    batchPresetNote.textContent = '규격 안내: ' + p.note;
  }
  batchPresetEl.addEventListener('change', applyBatchPreset);
  applyBatchPreset();

  batchQualityEl.addEventListener('input', function () {
    batchQualityVal.textContent = batchQualityEl.value;
  });

  btnBatchPick.addEventListener('click', function () { batchInput.click(); });
  batchDropzone.addEventListener('dragover', function (e) { e.preventDefault(); batchDropzone.classList.add('dragover'); });
  batchDropzone.addEventListener('dragleave', function () { batchDropzone.classList.remove('dragover'); });
  batchDropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    batchDropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files) handleBatchFiles(e.dataTransfer.files);
  });
  batchInput.addEventListener('change', function () {
    if (batchInput.files) handleBatchFiles(batchInput.files);
    batchInput.value = '';
  });

  async function handleBatchFiles(fileList) {
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (!f.type.startsWith('image/')) continue;
      const img = await loadImageFromBlob(f);
      batchSources.push({ name: f.name, blob: f, img: img, origBytes: f.size });
    }
    btnBatchRun.disabled = batchSources.length === 0;
    if (batchSources.length > 0) await runBatchConversion();
  }

  async function runBatchConversion() {
    batchOutputs.forEach(function (o) { if (o.previewUrl) URL.revokeObjectURL(o.previewUrl); });
    batchOutputs = [];
    batchResults.replaceChildren();

    const tw = Number(batchWidthEl.value) || 1000;
    const th = Number(batchHeightEl.value) || 0;
    const fit = batchFitEl.value;
    const bg = batchBgEl.value || '#ffffff';
    const mime = batchFormatEl.value;
    const quality = Number(batchQualityEl.value) / 100;
    const ext = extForMime(mime);

    let totalOrig = 0;
    let totalOut = 0;

    for (let i = 0; i < batchSources.length; i++) {
      const src = batchSources[i];
      const plan = eng.computeResizePlan(src.img.naturalWidth || src.img.width, src.img.naturalHeight || src.img.height, tw, th, fit);
      const canvas = document.createElement('canvas');
      canvas.width = plan.canvasW;
      canvas.height = plan.canvasH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, plan.canvasW, plan.canvasH);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src.img, plan.sx, plan.sy, plan.sw, plan.sh, plan.dx, plan.dy, plan.dw, plan.dh);

      const blob = await canvasToBlob(canvas, mime, quality);
      const buf = await blob.arrayBuffer();
      const u8 = new Uint8Array(buf);
      const outName = stripExt(src.name) + '_' + plan.canvasW + 'x' + plan.canvasH + '.' + ext;
      const previewUrl = URL.createObjectURL(blob);

      totalOrig += src.origBytes;
      totalOut += blob.size;

      const item = {
        name: outName,
        blob: blob,
        u8: u8,
        w: plan.canvasW,
        h: plan.canvasH,
        origBytes: src.origBytes,
        outBytes: blob.size,
        previewUrl: previewUrl
      };
      batchOutputs.push(item);

      const card = el('div', 'img-card');
      const box = el('div', 'img-thumb-box');
      const imgEl = document.createElement('img');
      imgEl.src = previewUrl;
      imgEl.alt = outName;
      box.appendChild(imgEl);

      const body = el('div', 'img-card-body');
      body.appendChild(el('div', 'img-card-title', outName));
      body.appendChild(el('div', 'meta-line', '변환 크기: ' + item.w + ' × ' + item.h + 'px'));
      const savePct = eng.calcSavingsPct(item.origBytes, item.outBytes);
      const saveLabel = savePct >= 0 ? ('-' + savePct + '% 절감') : ('+' + Math.abs(savePct) + '%');
      body.appendChild(el('div', 'meta-line', eng.formatBytes(item.origBytes) + ' → ' + eng.formatBytes(item.outBytes) + ' (' + saveLabel + ')'));

      const badges = el('div');
      badges.appendChild(el('span', 'pill pass', 'EXIF 삭제됨'));
      badges.appendChild(el('span', 'pill info', ext.toUpperCase()));
      body.appendChild(badges);

      const dlBtn = el('button', 'btn secondary', '개별 다운로드');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', function () { downloadBlob(item.blob, item.name); });
      body.appendChild(dlBtn);

      card.appendChild(box);
      card.appendChild(body);
      batchResults.appendChild(card);
    }

    const totalSave = eng.calcSavingsPct(totalOrig, totalOut);
    batchSummary.textContent =
      '완료: ' + batchOutputs.length + '장 변환 · 총 용량 ' + eng.formatBytes(totalOrig) +
      ' → ' + eng.formatBytes(totalOut) + ' (' + (totalSave >= 0 ? '-' + totalSave + '% 절감' : '+' + Math.abs(totalSave) + '%') + ') · EXIF 100% 제거';
    btnBatchZip.disabled = batchOutputs.length === 0;
  }

  btnBatchRun.addEventListener('click', runBatchConversion);

  btnBatchZip.addEventListener('click', function () {
    if (batchOutputs.length === 0) return;
    const zipBytes = eng.buildZipArchive(batchOutputs.map(function (o) { return { name: o.name, data: o.u8 }; }));
    downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), 'sellermarket_resized_' + batchOutputs.length + 'pcs.zip');
  });

  btnBatchClear.addEventListener('click', function () {
    batchOutputs.forEach(function (o) { if (o.previewUrl) URL.revokeObjectURL(o.previewUrl); });
    batchSources = [];
    batchOutputs = [];
    batchResults.replaceChildren();
    btnBatchRun.disabled = true;
    btnBatchZip.disabled = true;
    batchSummary.textContent = '초기화되었습니다. 이미지를 선택하세요.';
  });

  // Synthetic 3 product sample photos
  btnBatchSample.addEventListener('click', async function () {
    batchSources = [];
    const specs = [
      { name: 'sample_tumbler_wide.png', w: 1600, h: 1000, bg: '#fef3c7', accent: '#d97706', title: '스텐 보온 텀블러 500ml' },
      { name: 'sample_keyboard_tall.png', w: 900, h: 1400, bg: '#e0e7ff', accent: '#4f46e5', title: '저소음 기계식 키보드' },
      { name: 'sample_coffee_beans.png', w: 1200, h: 1200, bg: '#dcfce7', accent: '#15803d', title: '스페셜티 원두 1kg' }
    ];
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const c = document.createElement('canvas');
      c.width = s.w;
      c.height = s.h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, s.w, s.h);
      ctx.fillStyle = s.accent;
      ctx.beginPath();
      ctx.arc(s.w / 2, s.h / 2 - 40, Math.min(s.w, s.h) * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(s.title, s.w / 2, s.h - 110);
      const blob = await canvasToBlob(c, 'image/png', 1);
      const img = await loadImageFromBlob(blob);
      batchSources.push({ name: s.name, blob: blob, img: img, origBytes: blob.size });
    }
    btnBatchRun.disabled = false;
    await runBatchConversion();
  });

  // ==========================================================
  // TAB 2: LONG DETAIL PAGE AUTO SLICER
  // ==========================================================
  const slicerWidthEl = document.getElementById('slicer-width');
  const slicerModeEl = document.getElementById('slicer-mode');
  const slicerMaxhWrap = document.getElementById('slicer-maxh-wrap');
  const slicerCountWrap = document.getElementById('slicer-count-wrap');
  const slicerMaxhEl = document.getElementById('slicer-maxh');
  const slicerCountEl = document.getElementById('slicer-count');
  const slicerFormatEl = document.getElementById('slicer-format');
  const slicerSmartSnapEl = document.getElementById('slicer-smart-snap');
  const slicerDropzone = document.getElementById('slicer-dropzone');
  const slicerInput = document.getElementById('slicer-input');
  const slicerSummary = document.getElementById('slicer-summary');
  const slicerResults = document.getElementById('slicer-results');
  const btnSlicerPick = document.getElementById('btn-slicer-pick');
  const btnSlicerRun = document.getElementById('btn-slicer-run');
  const btnSlicerZip = document.getElementById('btn-slicer-zip');
  const btnSlicerSample = document.getElementById('btn-slicer-sample');

  let slicerSource = null; // { name, img }
  let slicerOutputs = []; // [{ name, blob, u8, y, h, w, snapped, previewUrl }]

  slicerModeEl.addEventListener('change', function () {
    const isCount = slicerModeEl.value === 'count';
    slicerMaxhWrap.classList.toggle('hidden', isCount);
    slicerCountWrap.classList.toggle('hidden', !isCount);
  });

  btnSlicerPick.addEventListener('click', function () { slicerInput.click(); });
  slicerDropzone.addEventListener('dragover', function (e) { e.preventDefault(); slicerDropzone.classList.add('dragover'); });
  slicerDropzone.addEventListener('dragleave', function () { slicerDropzone.classList.remove('dragover'); });
  slicerDropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    slicerDropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadSlicerFile(e.dataTransfer.files[0]);
  });
  slicerInput.addEventListener('change', function () {
    if (slicerInput.files && slicerInput.files[0]) loadSlicerFile(slicerInput.files[0]);
    slicerInput.value = '';
  });

  async function loadSlicerFile(file) {
    const img = await loadImageFromBlob(file);
    slicerSource = { name: file.name, img: img };
    btnSlicerRun.disabled = false;
    await runDetailSlicer();
  }

  async function runDetailSlicer() {
    if (!slicerSource) return;
    slicerOutputs.forEach(function (o) { if (o.previewUrl) URL.revokeObjectURL(o.previewUrl); });
    slicerOutputs = [];
    slicerResults.replaceChildren();

    const origW = slicerSource.img.naturalWidth || slicerSource.img.width;
    const origH = slicerSource.img.naturalHeight || slicerSource.img.height;
    const targetW = Number(slicerWidthEl.value) || origW;
    const plan = eng.computeResizePlan(origW, origH, targetW, 0, 'fit-width');

    // Render full scaled detail page on offscreen canvas
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = plan.canvasW;
    fullCanvas.height = plan.canvasH;
    const fullCtx = fullCanvas.getContext('2d');
    fullCtx.fillStyle = '#ffffff';
    fullCtx.fillRect(0, 0, plan.canvasW, plan.canvasH);
    fullCtx.drawImage(slicerSource.img, 0, 0, plan.canvasW, plan.canvasH);

    let rgba = null;
    const smartSnap = slicerSmartSnapEl.checked;
    if (smartSnap) {
      rgba = fullCtx.getImageData(0, 0, plan.canvasW, plan.canvasH).data;
    }

    const slices = eng.computeVerticalSlices(plan.canvasH, {
      mode: slicerModeEl.value,
      maxHeight: Number(slicerMaxhEl.value) || 2000,
      count: Number(slicerCountEl.value) || 3,
      smartSnap: smartSnap,
      snapWindow: 80,
      rowEnergyFn: rgba ? function (y) { return eng.computeRowEnergy(rgba, plan.canvasW, y); } : null
    });

    const mime = slicerFormatEl.value;
    const ext = extForMime(mime);
    const base = stripExt(slicerSource.name);
    let snappedCount = 0;

    for (let i = 0; i < slices.length; i++) {
      const s = slices[i];
      if (s.snapped) snappedCount++;
      const c = document.createElement('canvas');
      c.width = plan.canvasW;
      c.height = s.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(fullCanvas, 0, s.y, plan.canvasW, s.height, 0, 0, plan.canvasW, s.height);

      const blob = await canvasToBlob(c, mime, 0.9);
      const u8 = new Uint8Array(await blob.arrayBuffer());
      const seq = String(s.index).padStart(2, '0');
      const outName = base + '_slice_' + seq + '.' + ext;
      const previewUrl = URL.createObjectURL(blob);

      const item = { name: outName, blob: blob, u8: u8, y: s.y, h: s.height, w: plan.canvasW, snapped: s.snapped, previewUrl: previewUrl };
      slicerOutputs.push(item);

      const card = el('div', 'img-card');
      const box = el('div', 'img-thumb-box');
      const imgEl = document.createElement('img');
      imgEl.src = previewUrl;
      imgEl.alt = outName;
      box.appendChild(imgEl);

      const body = el('div', 'img-card-body');
      body.appendChild(el('div', 'img-card-title', '#' + seq + ' · ' + outName));
      body.appendChild(el('div', 'meta-line', item.w + ' × ' + item.h + 'px (Y: ' + item.y + '~' + (item.y + item.h) + ')'));
      body.appendChild(el('div', 'meta-line', '용량: ' + eng.formatBytes(blob.size)));

      const pills = el('div');
      pills.appendChild(el('span', blob.size <= 10 * 1024 * 1024 ? 'pill pass' : 'pill fail', blob.size <= 10 * 1024 * 1024 ? '10MB 이하 PASS' : '10MB 초과'));
      if (item.snapped) pills.appendChild(el('span', 'pill info', '여백 자동 스냅'));
      body.appendChild(pills);

      const dlBtn = el('button', 'btn secondary', '조각 다운로드');
      dlBtn.type = 'button';
      dlBtn.addEventListener('click', function () { downloadBlob(item.blob, item.name); });
      body.appendChild(dlBtn);

      card.appendChild(box);
      card.appendChild(body);
      slicerResults.appendChild(card);
    }

    slicerSummary.textContent =
      '원본 ' + origW + '×' + origH + ' → 출력 폭 ' + plan.canvasW + 'px · 총 ' + slices.length + '장 분할 완료 (여백 스냅 ' + snappedCount + '회)';
    btnSlicerZip.disabled = slicerOutputs.length === 0;
  }

  btnSlicerRun.addEventListener('click', runDetailSlicer);

  btnSlicerZip.addEventListener('click', function () {
    if (slicerOutputs.length === 0) return;
    const zipBytes = eng.buildZipArchive(slicerOutputs.map(function (o) { return { name: o.name, data: o.u8 }; }));
    downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), stripExt(slicerSource.name) + '_sliced_' + slicerOutputs.length + 'pcs.zip');
  });

  // Synthetic 860x4800 long detail page with clear white gaps between 4 product sections
  btnSlicerSample.addEventListener('click', async function () {
    const w = 860;
    const h = 4800;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    const sections = [
      { y: 60, h: 1050, bg: '#1e3a8a', fg: '#ffffff', title: 'SECTION 01 · 프리미엄 2026 신제품', sub: '스마트스토어 · 쿠팡 베스트셀러 상세페이지' },
      { y: 1250, h: 1050, bg: '#f1f5f9', fg: '#0f172a', title: 'SECTION 02 · 핵심 스펙 & 비교표', sub: '100% 국내 생산 · KC 안전인증 완료' },
      { y: 2450, h: 1050, bg: '#ecfdf5', fg: '#065f46', title: 'SECTION 03 · 실사용 고객 리뷰', sub: '평점 4.9 / 5.0 · 재구매율 82%' },
      { y: 3650, h: 1050, bg: '#fff7ed', fg: '#9a3412', title: 'SECTION 04 · 배송 및 교환·반품 안내', sub: '오후 2시 이전 주문 시 당일 출고' }
    ];

    sections.forEach(function (sec) {
      ctx.fillStyle = sec.bg;
      ctx.fillRect(40, sec.y, w - 80, sec.h);
      ctx.fillStyle = sec.fg;
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(sec.title, w / 2, sec.y + 420);
      ctx.font = '26px sans-serif';
      ctx.fillText(sec.sub, w / 2, sec.y + 500);
    });

    const blob = await canvasToBlob(c, 'image/png', 1);
    const img = await loadImageFromBlob(blob);
    slicerSource = { name: 'sample_detail_860x4800.png', img: img };
    btnSlicerRun.disabled = false;
    await runDetailSlicer();
  });

  // ==========================================================
  // TAB 3: WATERMARK & DRAG MOSAIC MASKING
  // ==========================================================
  const wmInput = document.getElementById('wm-input');
  const btnWmPick = document.getElementById('btn-wm-pick');
  const btnWmSample = document.getElementById('btn-wm-sample');
  const wmTextEl = document.getElementById('wm-text');
  const wmLayoutEl = document.getElementById('wm-layout');
  const wmOpacityEl = document.getElementById('wm-opacity');
  const wmOpacityVal = document.getElementById('wm-opacity-val');
  const wmSizeEl = document.getElementById('wm-size');
  const wmSizeVal = document.getElementById('wm-size-val');
  const wmColorEl = document.getElementById('wm-color');
  const wmMaskModeEl = document.getElementById('wm-mask-mode');
  const btnWmUndo = document.getElementById('btn-wm-undo');
  const btnWmResetMasks = document.getElementById('btn-wm-reset-masks');
  const btnWmDownload = document.getElementById('btn-wm-download');
  const wmStatus = document.getElementById('wm-status');
  const wmCanvas = document.getElementById('wm-canvas');
  const wmCtx = wmCanvas.getContext('2d');

  let wmImage = null;
  let wmFileName = 'watermarked_image.jpg';
  let wmMasks = []; // [{ x, y, w, h, mode }]
  let isDragging = false;
  let dragStart = null;
  let dragCurrent = null;

  btnWmPick.addEventListener('click', function () { wmInput.click(); });
  wmInput.addEventListener('change', async function () {
    if (!wmInput.files || !wmInput.files[0]) return;
    const f = wmInput.files[0];
    wmImage = await loadImageFromBlob(f);
    wmFileName = stripExt(f.name) + '_protected.jpg';
    wmMasks = [];
    renderWmCanvas();
    btnWmDownload.disabled = false;
    wmInput.value = '';
  });

  [wmTextEl, wmLayoutEl, wmOpacityEl, wmSizeEl, wmColorEl].forEach(function (ctrl) {
    ctrl.addEventListener('input', function () {
      wmOpacityVal.textContent = wmOpacityEl.value;
      wmSizeVal.textContent = wmSizeEl.value;
      renderWmCanvas();
    });
  });

  function applyPixelMosaic(ctx, rx, ry, rw, rh) {
    const x = Math.max(0, Math.round(rx));
    const y = Math.max(0, Math.round(ry));
    const w = Math.min(ctx.canvas.width - x, Math.round(rw));
    const h = Math.min(ctx.canvas.height - y, Math.round(rh));
    if (w < 4 || h < 4) return;
    const block = Math.max(8, Math.round(Math.min(w, h) / 8));
    const imgData = ctx.getImageData(x, y, w, h);
    const data = imgData.data;
    for (let py = 0; py < h; py += block) {
      for (let px = 0; px < w; px += block) {
        const idx = (py * w + px) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        for (let by = 0; by < block && py + by < h; by++) {
          for (let bx = 0; bx < block && px + bx < w; bx++) {
            const bi = ((py + by) * w + (px + bx)) * 4;
            data[bi] = r;
            data[bi + 1] = g;
            data[bi + 2] = b;
          }
        }
      }
    }
    ctx.putImageData(imgData, x, y);
  }

  function renderWmCanvas() {
    if (!wmImage) return;
    const w = wmImage.naturalWidth || wmImage.width;
    const h = wmImage.naturalHeight || wmImage.height;
    wmCanvas.width = w;
    wmCanvas.height = h;

    wmCtx.clearRect(0, 0, w, h);
    wmCtx.drawImage(wmImage, 0, 0, w, h);

    // Apply masks
    wmMasks.forEach(function (m) {
      if (m.mode === 'black') {
        wmCtx.fillStyle = '#0f172a';
        wmCtx.fillRect(m.x, m.y, m.w, m.h);
      } else {
        applyPixelMosaic(wmCtx, m.x, m.y, m.w, m.h);
      }
    });

    // Apply watermark
    const text = wmTextEl.value.trim();
    const layout = wmLayoutEl.value;
    if (text && layout !== 'none') {
      const alpha = Number(wmOpacityEl.value) / 100;
      const fontSize = Number(wmSizeEl.value) || 32;
      wmCtx.save();
      wmCtx.globalAlpha = alpha;
      wmCtx.fillStyle = wmColorEl.value || '#1e293b';
      wmCtx.font = 'bold ' + fontSize + 'px "Pretendard", "Malgun Gothic", sans-serif';
      wmCtx.textAlign = 'center';
      wmCtx.textBaseline = 'middle';

      if (layout === 'tile') {
        const stepX = Math.max(240, fontSize * text.length * 0.85);
        const stepY = Math.max(150, fontSize * 4.2);
        wmCtx.translate(w / 2, h / 2);
        wmCtx.rotate(-Math.PI / 6);
        const diag = Math.hypot(w, h);
        for (let ty = -diag; ty <= diag; ty += stepY) {
          for (let tx = -diag; tx <= diag; tx += stepX) {
            wmCtx.fillText(text, tx, ty);
          }
        }
      } else if (layout === 'center') {
        wmCtx.fillText(text, w / 2, h / 2);
      } else if (layout === 'bottom-right') {
        wmCtx.textAlign = 'right';
        wmCtx.textBaseline = 'bottom';
        wmCtx.fillText(text, w - 24, h - 20);
      }
      wmCtx.restore();
    }

    // Active drag preview rectangle
    if (isDragging && dragStart && dragCurrent) {
      const rx = Math.min(dragStart.x, dragCurrent.x);
      const ry = Math.min(dragStart.y, dragCurrent.y);
      const rw = Math.abs(dragCurrent.x - dragStart.x);
      const rh = Math.abs(dragCurrent.y - dragStart.y);
      wmCtx.save();
      wmCtx.strokeStyle = '#dc2626';
      wmCtx.lineWidth = 3;
      wmCtx.setLineDash([8, 4]);
      wmCtx.strokeRect(rx, ry, rw, rh);
      wmCtx.restore();
    }

    btnWmUndo.disabled = wmMasks.length === 0;
    btnWmResetMasks.disabled = wmMasks.length === 0;
    wmStatus.textContent = '이미지 크기: ' + w + '×' + h + 'px · 적용된 마스킹 ' + wmMasks.length + '건 (캔버스 드래그로 추가)';
  }

  function getCanvasCoords(evt) {
    const rect = wmCanvas.getBoundingClientRect();
    const scaleX = wmCanvas.width / rect.width;
    const scaleY = wmCanvas.height / rect.height;
    return {
      x: (evt.clientX - rect.left) * scaleX,
      y: (evt.clientY - rect.top) * scaleY
    };
  }

  wmCanvas.addEventListener('mousedown', function (e) {
    if (!wmImage) return;
    isDragging = true;
    dragStart = getCanvasCoords(e);
    dragCurrent = dragStart;
  });

  wmCanvas.addEventListener('mousemove', function (e) {
    if (!isDragging) return;
    dragCurrent = getCanvasCoords(e);
    renderWmCanvas();
  });

  window.addEventListener('mouseup', function () {
    if (!isDragging) return;
    isDragging = false;
    if (dragStart && dragCurrent) {
      const rx = Math.min(dragStart.x, dragCurrent.x);
      const ry = Math.min(dragStart.y, dragCurrent.y);
      const rw = Math.abs(dragCurrent.x - dragStart.x);
      const rh = Math.abs(dragCurrent.y - dragStart.y);
      if (rw >= 8 && rh >= 8) {
        wmMasks.push({ x: rx, y: ry, w: rw, h: rh, mode: wmMaskModeEl.value });
      }
    }
    dragStart = null;
    dragCurrent = null;
    renderWmCanvas();
  });

  btnWmUndo.addEventListener('click', function () {
    wmMasks.pop();
    renderWmCanvas();
  });

  btnWmResetMasks.addEventListener('click', function () {
    wmMasks = [];
    renderWmCanvas();
  });

  btnWmDownload.addEventListener('click', async function () {
    if (!wmImage) return;
    const blob = await canvasToBlob(wmCanvas, 'image/jpeg', 0.92);
    downloadBlob(blob, wmFileName);
  });

  btnWmSample.addEventListener('click', async function () {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 600;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 900, 600);
    ctx.fillStyle = '#dbeafe';
    ctx.fillRect(40, 40, 820, 520);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('상품 출고 검수 사진 (샘플)', 80, 120);
    ctx.font = '24px sans-serif';
    ctx.fillText('수령인 연락처: 010-1234-5678 (드래그로 모자이크 테스트)', 80, 220);
    ctx.fillText('운송장 번호: 5678-9012-3456', 80, 280);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(80, 340, 340, 160);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('PREMIUM PRODUCT', 120, 430);

    const blob = await canvasToBlob(c, 'image/png', 1);
    wmImage = await loadImageFromBlob(blob);
    wmFileName = 'sample_shipping_protected.jpg';
    wmMasks = [{ x: 250, y: 185, w: 230, h: 48, mode: 'mosaic' }];
    renderWmCanvas();
    btnWmDownload.disabled = false;
  });

  // ==========================================================
  // TAB 4: MARKETPLACE SPEC & EXIF INSPECTOR
  // ==========================================================
  const auditRoleEl = document.getElementById('audit-role');
  const auditDropzone = document.getElementById('audit-dropzone');
  const auditInput = document.getElementById('audit-input');
  const btnAuditPick = document.getElementById('btn-audit-pick');
  const btnAuditSample = document.getElementById('btn-audit-sample');
  const auditSummary = document.getElementById('audit-summary');
  const auditTbody = document.getElementById('audit-tbody');

  let auditItems = [];

  btnAuditPick.addEventListener('click', function () { auditInput.click(); });
  auditDropzone.addEventListener('dragover', function (e) { e.preventDefault(); auditDropzone.classList.add('dragover'); });
  auditDropzone.addEventListener('dragleave', function () { auditDropzone.classList.remove('dragover'); });
  auditDropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    auditDropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files) runAuditFiles(e.dataTransfer.files);
  });
  auditInput.addEventListener('change', function () {
    if (auditInput.files) runAuditFiles(auditInput.files);
    auditInput.value = '';
  });
  auditRoleEl.addEventListener('change', renderAuditTable);

  async function runAuditFiles(fileList) {
    auditItems = [];
    for (let i = 0; i < fileList.length; i++) {
      const f = fileList[i];
      if (!f.type.startsWith('image/')) continue;
      const u8 = new Uint8Array(await f.arrayBuffer());
      const bin = eng.inspectImageBinary(u8);
      const img = await loadImageFromBlob(f);
      auditItems.push({
        name: f.name,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        byteLength: f.size,
        format: bin.format,
        hasExif: bin.hasExif,
        hasGpsTag: bin.hasGpsTag
      });
    }
    renderAuditTable();
  }

  function renderAuditTable() {
    auditTbody.replaceChildren();
    if (auditItems.length === 0) {
      auditSummary.textContent = '검수 대기 중입니다.';
      return;
    }

    const role = auditRoleEl.value;
    let passCount = 0;
    let warnCount = 0;
    let failCount = 0;

    auditItems.forEach(function (item) {
      const res = eng.auditMarketplaceCompliance({
        role: role,
        width: item.width,
        height: item.height,
        byteLength: item.byteLength,
        format: item.format,
        hasExif: item.hasExif,
        hasGpsTag: item.hasGpsTag
      });

      if (res.status === 'PASS') passCount++;
      else if (res.status === 'WARN') warnCount++;
      else failCount++;

      const tr = document.createElement('tr');
      tr.appendChild(el('td', '', item.name));
      tr.appendChild(el('td', '', item.format + ' / ' + eng.formatBytes(item.byteLength)));
      tr.appendChild(el('td', '', item.width + ' × ' + item.height + 'px'));

      const tdExif = document.createElement('td');
      if (item.hasGpsTag) tdExif.appendChild(el('span', 'pill fail', 'GPS 위치 포함'));
      else if (item.hasExif) tdExif.appendChild(el('span', 'pill warn', 'EXIF 포함'));
      else tdExif.appendChild(el('span', 'pill pass', '깨끗함'));
      tr.appendChild(tdExif);

      const tdSS = document.createElement('td');
      tdSS.appendChild(el('span', res.smartstoreReady ? 'pill pass' : 'pill fail', res.smartstoreReady ? '등록 가능' : '수정 필요'));
      tr.appendChild(tdSS);

      const tdCP = document.createElement('td');
      tdCP.appendChild(el('span', res.coupangReady ? 'pill pass' : 'pill fail', res.coupangReady ? '등록 가능' : '수정 필요'));
      tr.appendChild(tdCP);

      const tdMsg = document.createElement('td');
      const statusClass = res.status === 'PASS' ? 'pass' : (res.status === 'WARN' ? 'warn' : 'fail');
      tdMsg.appendChild(el('span', 'pill ' + statusClass, res.status));
      if (res.issues.length === 0) {
        tdMsg.appendChild(el('span', '', ' 모든 권장 규격 통과'));
      } else {
        const list = el('div');
        res.issues.forEach(function (iss) {
          list.appendChild(el('div', 'meta-line', '[' + iss.channel + '] ' + iss.message));
        });
        tdMsg.appendChild(list);
      }
      tr.appendChild(tdMsg);

      auditTbody.appendChild(tr);
    });

    auditSummary.textContent =
      '총 ' + auditItems.length + '건 검수 완료 — PASS ' + passCount + '건 · WARN ' + warnCount + '건 · FAIL ' + failCount + '건';
  }

  btnAuditSample.addEventListener('click', function () {
    auditItems = [
      { name: 'thumb_ok_1000x1000.jpg', width: 1000, height: 1000, byteLength: 285000, format: 'JPEG', hasExif: false, hasGpsTag: false },
      { name: 'phone_photo_with_gps.jpg', width: 1000, height: 1000, byteLength: 1420000, format: 'JPEG', hasExif: true, hasGpsTag: true },
      { name: 'wide_banner_reject.gif', width: 1200, height: 600, byteLength: 820000, format: 'GIF', hasExif: false, hasGpsTag: false }
    ];
    renderAuditTable();
  });
})();
