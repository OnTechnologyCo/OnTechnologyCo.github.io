(function () {
  'use strict';

  var E = window.KDocEngine;

  // -----------------------------
  // Tab Navigation
  // -----------------------------
  var tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
  var panels = Array.from(document.querySelectorAll('.panel'));

  function switchTab(tabId) {
    tabBtns.forEach(function (b) { b.classList.toggle('active', b.dataset.tab === tabId); });
    panels.forEach(function (p) { p.classList.toggle('active', p.id === tabId); });
  }

  tabBtns.forEach(function (btn) {
    btn.addEventListener('click', function () { switchTab(btn.dataset.tab); });
  });

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(2) + ' MB';
  }

  // -----------------------------
  // TAB 1: PDF Merge / Split / Rotate / Watermark
  // -----------------------------
  var pdfFiles = []; // { name, bytes: Uint8Array, pageCount }
  var pdfDropzone = document.getElementById('pdfDropzone');
  var pdfFileInput = document.getElementById('pdfFileInput');
  var pdfFileList = document.getElementById('pdfFileList');
  var pdfStatus = document.getElementById('pdfStatus');

  function setPdfStatus(msg) { pdfStatus.textContent = msg; }

  function renderPdfList() {
    pdfFileList.innerHTML = '';
    if (pdfFiles.length === 0) return;
    pdfFiles.forEach(function (item, idx) {
      var li = document.createElement('li');
      li.className = 'file-item';
      li.innerHTML =
        '<div><strong>' + (idx + 1) + '. ' + item.name + '</strong> ' +
        '<span class="file-meta">(' + item.pageCount + 'p · ' + formatBytes(item.bytes.length) + ')</span></div>' +
        '<div style="display:flex;gap:6px;">' +
        '<button class="btn btn-sm" data-act="up" data-idx="' + idx + '">↑</button>' +
        '<button class="btn btn-sm" data-act="down" data-idx="' + idx + '">↓</button>' +
        '<button class="btn btn-sm btn-danger" data-act="del" data-idx="' + idx + '">삭제</button>' +
        '</div>';
      pdfFileList.appendChild(li);
    });
  }

  pdfFileList.addEventListener('click', function (ev) {
    var btn = ev.target.closest('button[data-act]');
    if (!btn) return;
    var idx = parseInt(btn.dataset.idx, 10);
    var act = btn.dataset.act;
    if (act === 'del') {
      pdfFiles.splice(idx, 1);
    } else if (act === 'up' && idx > 0) {
      var tmp = pdfFiles[idx - 1];
      pdfFiles[idx - 1] = pdfFiles[idx];
      pdfFiles[idx] = tmp;
    } else if (act === 'down' && idx < pdfFiles.length - 1) {
      var tmp2 = pdfFiles[idx + 1];
      pdfFiles[idx + 1] = pdfFiles[idx];
      pdfFiles[idx] = tmp2;
    }
    renderPdfList();
  });

  async function addPdfFiles(fileList) {
    if (!window.PDFLib) {
      setPdfStatus('오류: pdf-lib 라이브러리가 아직 로드되지 않았습니다. 잠시 후 다시 시도하세요.');
      return;
    }
    var added = 0;
    for (var i = 0; i < fileList.length; i++) {
      var file = fileList[i];
      try {
        var ab = await file.arrayBuffer();
        var u8 = new Uint8Array(ab);
        var doc = await window.PDFLib.PDFDocument.load(u8, { ignoreEncryption: true });
        pdfFiles.push({ name: file.name, bytes: u8, pageCount: doc.getPageCount() });
        added++;
      } catch (err) {
        setPdfStatus('PDF 로드 실패 (' + file.name + '): ' + err.message);
      }
    }
    renderPdfList();
    var totalP = pdfFiles.reduce(function (s, f) { return s + f.pageCount; }, 0);
    if (added > 0) setPdfStatus('PDF ' + added + '개 추가 완료 (현재 총 ' + pdfFiles.length + '개 파일 · ' + totalP + '페이지).');
  }

  pdfDropzone.addEventListener('click', function () { pdfFileInput.click(); });
  pdfDropzone.addEventListener('dragover', function (e) { e.preventDefault(); pdfDropzone.classList.add('dragover'); });
  pdfDropzone.addEventListener('dragleave', function () { pdfDropzone.classList.remove('dragover'); });
  pdfDropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    pdfDropzone.classList.remove('dragover');
    if (e.dataTransfer && e.dataTransfer.files.length) addPdfFiles(e.dataTransfer.files);
  });
  pdfFileInput.addEventListener('change', function () {
    if (pdfFileInput.files.length) addPdfFiles(pdfFileInput.files);
    pdfFileInput.value = '';
  });

  document.getElementById('btnClearPdfs').addEventListener('click', function () {
    pdfFiles = [];
    renderPdfList();
    setPdfStatus('PDF 목록을 비웠습니다.');
  });

  document.getElementById('btnAddSamplePdf').addEventListener('click', async function () {
    if (!window.PDFLib) {
      setPdfStatus('pdf-lib 로드 대기 중입니다. 잠시 후 다시 클릭하세요.');
      return;
    }
    var PDFLib = window.PDFLib;
    for (var s = 1; s <= 2; s++) {
      var doc = await PDFLib.PDFDocument.create();
      var font = await doc.embedFont(PDFLib.StandardFonts.HelveticaBold);
      for (var p = 1; p <= 2; p++) {
        var page = doc.addPage([595.28, 841.89]);
        page.drawText('K-Doc & PDF Studio - Sample Document #' + s + ' (Page ' + p + ')', {
          x: 60, y: 740, size: 18, font: font, color: PDFLib.rgb(0.12, 0.25, 0.55)
        });
        page.drawText('100% Client-Side Local Processing Verification PDF', {
          x: 60, y: 700, size: 12, font: font, color: PDFLib.rgb(0.3, 0.35, 0.45)
        });
      }
      var bytes = await doc.save();
      pdfFiles.push({ name: 'sample_contract_' + s + '.pdf', bytes: bytes, pageCount: 2 });
    }
    renderPdfList();
    var totalP = pdfFiles.reduce(function (acc, f) { return acc + f.pageCount; }, 0);
    setPdfStatus('샘플 PDF 2개(각 2페이지, 총 ' + totalP + '페이지) 생성 완료! 지금 병합·분할·워터마크를 실행해 보세요.');
  });

  function renderWatermarkPngBytes(text) {
    var c = document.createElement('canvas');
    c.width = 600;
    c.height = 600;
    var ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.save();
    ctx.translate(300, 300);
    ctx.rotate(-Math.PI / 5);
    ctx.font = '800 42px "Malgun Gothic", sans-serif';
    ctx.fillStyle = 'rgba(220, 38, 38, 0.24)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    var dataUrl = c.toDataURL('image/png');
    var bin = atob(dataUrl.split(',')[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  document.getElementById('btnProcessPdf').addEventListener('click', async function () {
    if (pdfFiles.length === 0) {
      setPdfStatus('먼저 PDF 파일을 추가하거나 샘플 PDF를 생성하세요.');
      return;
    }
    if (!window.PDFLib) {
      setPdfStatus('pdf-lib가 로드되지 않았습니다.');
      return;
    }
    try {
      setPdfStatus('로컬 브라우저에서 PDF 병합 및 가공 중...');
      var PDFLib = window.PDFLib;
      var merged = await PDFLib.PDFDocument.create();
      for (var i = 0; i < pdfFiles.length; i++) {
        var src = await PDFLib.PDFDocument.load(pdfFiles[i].bytes, { ignoreEncryption: true });
        var copied = await merged.copyPages(src, src.getPageIndices());
        copied.forEach(function (pg) { merged.addPage(pg); });
      }

      var totalMerged = merged.getPageCount();
      var rangeExpr = document.getElementById('pdfPageRange').value.trim();
      var targetIndices = E.parsePageRange(rangeExpr, totalMerged);

      var finalDoc = await PDFLib.PDFDocument.create();
      var selectedPages = await finalDoc.copyPages(merged, targetIndices);
      var rotDeg = parseInt(document.getElementById('pdfRotate').value, 10) || 0;
      var wmText = document.getElementById('pdfWatermarkText').value.trim();
      var wmImage = wmText ? await finalDoc.embedPng(renderWatermarkPngBytes(wmText)) : null;

      selectedPages.forEach(function (page) {
        if (rotDeg !== 0) {
          var cur = page.getRotation().angle || 0;
          page.setRotation(PDFLib.degrees((cur + rotDeg) % 360));
        }
        if (wmImage) {
          var sz = page.getSize();
          var dim = Math.min(sz.width, sz.height) * 0.85;
          page.drawImage(wmImage, {
            x: (sz.width - dim) / 2,
            y: (sz.height - dim) / 2,
            width: dim,
            height: dim
          });
        }
        finalDoc.addPage(page);
      });

      var outBytes = await finalDoc.save();
      var outName = 'kdoc_processed_' + finalDoc.getPageCount() + 'p.pdf';
      downloadBlob(new Blob([outBytes], { type: 'application/pdf' }), outName);
      setPdfStatus('✅ 완료! 총 ' + finalDoc.getPageCount() + '페이지 PDF (' + formatBytes(outBytes.length) + ')가 로컬에서 생성·다운로드되었습니다.');
    } catch (err) {
      setPdfStatus('❌ 처리 오류: ' + err.message);
    }
  });

  // -----------------------------
  // TAB 2: Image Masking & Image -> A4 PDF
  // -----------------------------
  var maskCanvas = document.getElementById('maskCanvas');
  var mctx = maskCanvas.getContext('2d');
  var imgStatus = document.getElementById('imgStatus');
  var baseImage = null;
  var redactions = []; // { x, y, w, h, mode }
  var showImgWatermark = false;
  var showImgStamp = false;
  var stampImageObj = null;
  var isDragging = false;
  var dragStart = null;
  var dragCurrent = null;

  function setImgStatus(msg) { imgStatus.textContent = msg; }

  function renderMaskCanvas() {
    mctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);
    if (baseImage) {
      mctx.drawImage(baseImage, 0, 0, maskCanvas.width, maskCanvas.height);
    } else {
      mctx.fillStyle = '#0f172a';
      mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
      mctx.fillStyle = '#94a3b8';
      mctx.font = '700 18px "Malgun Gothic", sans-serif';
      mctx.textAlign = 'center';
      mctx.fillText('이미지를 불러오거나 "샘플 신분증·통장사본 불러오기"를 클릭하세요', maskCanvas.width / 2, maskCanvas.height / 2);
      return;
    }

    // Apply redactions
    redactions.forEach(function (r) {
      var rx = Math.min(r.x, r.x + r.w);
      var ry = Math.min(r.y, r.y + r.h);
      var rw = Math.abs(r.w);
      var rh = Math.abs(r.h);
      if (rw < 2 || rh < 2) return;
      if (r.mode === 'mosaic') {
        var block = 12;
        for (var y = ry; y < ry + rh; y += block) {
          for (var x = rx; x < rx + rw; x += block) {
            var px = mctx.getImageData(Math.min(maskCanvas.width - 1, Math.max(0, Math.floor(x))), Math.min(maskCanvas.height - 1, Math.max(0, Math.floor(y))), 1, 1).data;
            mctx.fillStyle = 'rgb(' + px[0] + ',' + px[1] + ',' + px[2] + ')';
            mctx.fillRect(x, y, Math.min(block, rx + rw - x), Math.min(block, ry + rh - y));
          }
        }
      } else {
        mctx.fillStyle = '#111827';
        mctx.fillRect(rx, ry, rw, rh);
      }
    });

    // Active drag preview
    if (isDragging && dragStart && dragCurrent) {
      mctx.save();
      mctx.strokeStyle = '#ef4444';
      mctx.lineWidth = 2;
      mctx.setLineDash([6, 4]);
      mctx.strokeRect(dragStart.x, dragStart.y, dragCurrent.x - dragStart.x, dragCurrent.y - dragStart.y);
      mctx.restore();
    }

    // Optional watermark
    if (showImgWatermark) {
      var wm = document.getElementById('imgWatermarkText').value.trim() || '본인확인·제출용';
      mctx.save();
      mctx.translate(maskCanvas.width / 2, maskCanvas.height / 2);
      mctx.rotate(-Math.PI / 6);
      mctx.font = '800 ' + Math.max(20, Math.round(maskCanvas.width * 0.042)) + 'px "Malgun Gothic", sans-serif';
      mctx.fillStyle = 'rgba(220, 38, 38, 0.30)';
      mctx.textAlign = 'center';
      mctx.fillText(wm, 0, -40);
      mctx.fillText(wm, 0, 60);
      mctx.restore();
    }

    // Optional stamp
    if (showImgStamp && stampImageObj) {
      var sSize = Math.round(Math.min(maskCanvas.width, maskCanvas.height) * 0.24);
      mctx.save();
      mctx.globalAlpha = 0.88;
      mctx.drawImage(stampImageObj, maskCanvas.width - sSize - 28, maskCanvas.height - sSize - 24, sSize, sSize);
      mctx.restore();
    }
  }

  function getCanvasCoords(ev) {
    var rect = maskCanvas.getBoundingClientRect();
    var clientX = ev.touches ? ev.touches[0].clientX : ev.clientX;
    var clientY = ev.touches ? ev.touches[0].clientY : ev.clientY;
    return {
      x: (clientX - rect.left) * (maskCanvas.width / rect.width),
      y: (clientY - rect.top) * (maskCanvas.height / rect.height)
    };
  }

  maskCanvas.addEventListener('mousedown', function (e) {
    if (!baseImage) return;
    isDragging = true;
    dragStart = getCanvasCoords(e);
    dragCurrent = dragStart;
  });
  maskCanvas.addEventListener('mousemove', function (e) {
    if (!isDragging) return;
    dragCurrent = getCanvasCoords(e);
    renderMaskCanvas();
  });
  window.addEventListener('mouseup', function () {
    if (!isDragging) return;
    isDragging = false;
    if (dragStart && dragCurrent) {
      var w = dragCurrent.x - dragStart.x;
      var h = dragCurrent.y - dragStart.y;
      if (Math.abs(w) > 5 && Math.abs(h) > 5) {
        redactions.push({
          x: dragStart.x, y: dragStart.y, w: w, h: h,
          mode: document.getElementById('maskToolMode').value
        });
        setImgStatus('가림 영역 ' + redactions.length + '개 적용됨.');
      }
    }
    dragStart = null;
    dragCurrent = null;
    renderMaskCanvas();
  });

  document.getElementById('imgFileInput').addEventListener('change', function (e) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      var img = new Image();
      img.onload = function () {
        var maxW = 1200;
        var scale = img.width > maxW ? maxW / img.width : 1;
        maskCanvas.width = Math.round(img.width * scale);
        maskCanvas.height = Math.round(img.height * scale);
        baseImage = img;
        redactions = [];
        renderMaskCanvas();
        setImgStatus('이미지 로드 완료 (' + maskCanvas.width + 'x' + maskCanvas.height + 'px). 가릴 영역을 드래그하세요.');
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('btnLoadSampleDoc').addEventListener('click', function () {
    var off = document.createElement('canvas');
    off.width = 760;
    off.height = 460;
    var c = off.getContext('2d');
    c.fillStyle = '#f8fafc';
    c.fillRect(0, 0, 760, 460);
    c.strokeStyle = '#cbd5e1';
    c.lineWidth = 4;
    c.strokeRect(18, 18, 724, 424);
    c.fillStyle = '#1e3a8a';
    c.fillRect(18, 18, 724, 62);
    c.fillStyle = '#ffffff';
    c.font = '800 24px "Malgun Gothic", sans-serif';
    c.fillText('샘플 통장사본 · 신분증 제출 서류 (테스트용)', 40, 58);

    c.fillStyle = '#0f172a';
    c.font = '700 20px "Malgun Gothic", sans-serif';
    c.fillText('예금주 / 성명 :  홍 길 동', 50, 140);
    c.fillText('주민등록번호  :  900101 - 1234567   (← 뒷자리 드래그로 가리기)', 50, 195);
    c.fillText('입금 계좌번호 :  110 - 482 - 901234  (신한은행)', 50, 250);
    c.fillText('사업자번호    :  220 - 81 - 62517   (주식회사 온테크)', 50, 305);
    c.fillStyle = '#475569';
    c.font = '500 16px "Malgun Gothic", sans-serif';
    c.fillText('발급일자: 2026년 12월 20일 · 위 기재 내용은 테스트용 가상 데이터입니다.', 50, 375);

    var img = new Image();
    img.onload = function () {
      maskCanvas.width = 760;
      maskCanvas.height = 460;
      baseImage = img;
      redactions = [];
      renderMaskCanvas();
      setImgStatus('샘플 문서 로드 완료! 주민번호 뒷자리(1234567) 위를 드래그해 마스킹하거나 A4 PDF로 변환해 보세요.');
    };
    img.src = off.toDataURL('image/png');
  });

  document.getElementById('btnUndoMask').addEventListener('click', function () {
    redactions.pop();
    renderMaskCanvas();
    setImgStatus('마지막 가림 영역을 취소했습니다 (남은 영역: ' + redactions.length + '개).');
  });

  document.getElementById('btnClearMasks').addEventListener('click', function () {
    redactions = [];
    showImgWatermark = false;
    showImgStamp = false;
    renderMaskCanvas();
    setImgStatus('가림 영역·워터마크·직인을 초기화했습니다.');
  });

  document.getElementById('btnToggleImgWatermark').addEventListener('click', function () {
    showImgWatermark = !showImgWatermark;
    renderMaskCanvas();
    setImgStatus('제출용 워터마크: ' + (showImgWatermark ? 'ON' : 'OFF'));
  });

  document.getElementById('imgWatermarkText').addEventListener('input', function () {
    if (showImgWatermark) renderMaskCanvas();
  });

  function refreshStampImageForDoc(cb) {
    var svg = getCurrentStampSvg();
    var img = new Image();
    img.onload = function () {
      stampImageObj = img;
      if (cb) cb();
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  document.getElementById('btnToggleImgStamp').addEventListener('click', function () {
    showImgStamp = !showImgStamp;
    if (showImgStamp) {
      refreshStampImageForDoc(function () {
        renderMaskCanvas();
        setImgStatus('우측 하단에 전자직인이 날인되었습니다.');
      });
    } else {
      renderMaskCanvas();
      setImgStatus('전자직인 날인을 해제했습니다.');
    }
  });

  document.getElementById('btnDownloadMaskedPng').addEventListener('click', function () {
    if (!baseImage) { setImgStatus('먼저 이미지를 불러오세요.'); return; }
    maskCanvas.toBlob(function (blob) {
      downloadBlob(blob, 'kdoc_masked_safe.png');
      setImgStatus('✅ EXIF 메타데이터가 제거된 안전 PNG 파일 다운로드 완료!');
    }, 'image/png');
  });

  document.getElementById('btnDownloadMaskedPdf').addEventListener('click', function () {
    if (!baseImage) { setImgStatus('먼저 이미지를 불러오세요.'); return; }
    // Convert canvas to JPEG bytes & build pure-JS A4 PDF (zero external dependency)
    var dataUrl = maskCanvas.toDataURL('image/jpeg', 0.92);
    var bin = atob(dataUrl.split(',')[1]);
    var jpegBytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) jpegBytes[i] = bin.charCodeAt(i);

    var pdfBytes = E.buildPdfFromJpegs([{
      bytes: jpegBytes,
      width: maskCanvas.width,
      height: maskCanvas.height
    }]);
    downloadBlob(new Blob([pdfBytes], { type: 'application/pdf' }), 'kdoc_masked_a4.pdf');
    setImgStatus('✅ 오프라인 A4 PDF (' + formatBytes(pdfBytes.length) + ') 생성 및 다운로드 완료!');
  });

  renderMaskCanvas();

  // -----------------------------
  // TAB 3: Text & CSV PII Sanitizer
  // -----------------------------
  var piiInput = document.getElementById('piiInput');
  var piiOutput = document.getElementById('piiOutput');
  var piiMode = document.getElementById('piiMode');
  var piiStatus = document.getElementById('piiStatus');
  var lastCsvResult = null;

  function getPiiOptions() {
    var types = {};
    document.querySelectorAll('.pii-type').forEach(function (cb) {
      types[cb.value] = cb.checked;
    });
    return { mode: piiMode.value, types: types };
  }

  function runPiiScan() {
    var raw = piiInput.value;
    if (!raw.trim()) {
      piiOutput.value = '';
      lastCsvResult = null;
      document.getElementById('piiKpiTotal').textContent = '0건';
      var rEl = document.getElementById('piiKpiRisk');
      rEl.textContent = '안전';
      rEl.className = 'kpi-val badge-safe';
      document.getElementById('piiKpiCritical').textContent = '0 / 0';
      document.getElementById('piiKpiEtc').textContent = '0 / 0 / 0';
      piiStatus.textContent = '실시간 감지 대기 중: 텍스트를 입력하거나 CSV 파일을 업로드하세요.';
      return;
    }

    var opts = getPiiOptions();
    var res = E.scanAndMaskPii(raw, opts);
    piiOutput.value = res.maskedText;

    document.getElementById('piiKpiTotal').textContent = res.totalMatches + '건';
    var riskEl = document.getElementById('piiKpiRisk');
    riskEl.textContent = res.riskLevel;
    riskEl.className = 'kpi-val ' + (res.riskLevel === '고위험' ? 'badge-high' : (res.riskLevel === '주의' ? 'badge-warn' : 'badge-safe'));
    document.getElementById('piiKpiCritical').textContent = res.byType.rrn + ' / ' + res.byType.card;
    document.getElementById('piiKpiEtc').textContent = res.byType.phone + ' / ' + res.byType.account + ' / ' + res.byType.brn;

    // Also compute CSV summary if it looks like CSV
    if (raw.indexOf(',') >= 0 && raw.indexOf('\n') >= 0) {
      lastCsvResult = E.sanitizeCsv(raw, opts);
      var colMsg = lastCsvResult.columnReport.map(function (c) { return c.header + '(' + c.matches + ')'; }).join(', ');
      piiStatus.textContent = 'CSV 모드 감지: 총 ' + lastCsvResult.rowCount + '행에서 ' + lastCsvResult.totalMatches + '건 마스킹 완료' + (colMsg ? ' · 컬럼: ' + colMsg : '');
    } else {
      lastCsvResult = null;
      piiStatus.textContent = '텍스트 정제 완료: 총 ' + res.totalMatches + '건 탐지 (위험도: ' + res.riskLevel + ').';
    }
  }

  piiInput.addEventListener('input', runPiiScan);
  piiMode.addEventListener('change', runPiiScan);
  document.querySelectorAll('.pii-type').forEach(function (cb) { cb.addEventListener('change', runPiiScan); });

  document.getElementById('btnLoadSamplePii').addEventListener('click', function () {
    piiInput.value = [
      '고객명,주민등록번호,연락처,이메일,사업자번호,정산계좌,비고',
      '김민수,900512-1234567,010-4821-9034,minsu.kim@ontech.co.kr,220-81-62517,110-482-901234,"법인카드 4532-0151-1283-0366 결제"',
      '이서연,940823-2345678,010-9911-2233,seoyeon@studio.kr,124-81-00998,302-1234-5678-91,"사무실 02-3456-7890 확인"'
    ].join('\n');
    runPiiScan();
  });

  document.getElementById('csvFileInput').addEventListener('change', function (e) {
    var file = e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (ev) {
      piiInput.value = ev.target.result;
      runPiiScan();
    };
    reader.readAsText(file, 'UTF-8');
  });

  document.getElementById('btnCopyMasked').addEventListener('click', function () {
    if (!piiOutput.value) return;
    navigator.clipboard.writeText(piiOutput.value).then(function () {
      piiStatus.textContent = '✅ 마스킹된 결과를 클립보드에 복사했습니다.';
    });
  });

  document.getElementById('btnDownloadMaskedCsv').addEventListener('click', function () {
    if (!piiInput.value.trim()) { piiStatus.textContent = '먼저 데이터를 입력하세요.'; return; }
    var csvData = lastCsvResult ? lastCsvResult.maskedCsv : ('\uFEFF' + piiOutput.value);
    downloadBlob(new Blob([csvData], { type: 'text/csv;charset=utf-8;' }), 'kdoc_sanitized_utf8bom.csv');
    piiStatus.textContent = '✅ 엑셀 한글 깨짐 방지(UTF-8 BOM) 안전 CSV 다운로드 완료!';
  });

  // -----------------------------
  // TAB 4: Electronic Stamp Generator
  // -----------------------------
  var stampText = document.getElementById('stampText');
  var stampSubText = document.getElementById('stampSubText');
  var stampShape = document.getElementById('stampShape');
  var stampColor = document.getElementById('stampColor');
  var stampSize = document.getElementById('stampSize');
  var stampSizeVal = document.getElementById('stampSizeVal');
  var stampPreview = document.getElementById('stampPreview');

  function getCurrentStampSvg() {
    return E.generateStampSvg({
      text: stampText.value,
      subText: stampSubText.value,
      shape: stampShape.value,
      color: stampColor.value,
      size: parseInt(stampSize.value, 10)
    });
  }

  function updateStampPreview() {
    stampSizeVal.textContent = stampSize.value;
    stampPreview.innerHTML = getCurrentStampSvg();
  }

  [stampText, stampSubText, stampShape, stampColor, stampSize].forEach(function (el) {
    el.addEventListener('input', updateStampPreview);
    el.addEventListener('change', updateStampPreview);
  });

  document.getElementById('btnDownloadStampSvg').addEventListener('click', function () {
    var svg = getCurrentStampSvg();
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), 'korean_stamp.svg');
  });

  document.getElementById('btnDownloadStampPng').addEventListener('click', function () {
    var svg = getCurrentStampSvg();
    var sz = parseInt(stampSize.value, 10) || 220;
    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = sz;
      c.height = sz;
      c.getContext('2d').drawImage(img, 0, 0, sz, sz);
      c.toBlob(function (blob) {
        downloadBlob(blob, 'korean_stamp_transparent.png');
      }, 'image/png');
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });

  document.getElementById('btnApplyStampToDoc').addEventListener('click', function () {
    showImgStamp = true;
    refreshStampImageForDoc(function () {
      switchTab('tab-image');
      renderMaskCanvas();
      setImgStatus('✅ 방금 만든 전자직인을 문서 우측 하단에 날인했습니다.');
    });
  });

  updateStampPreview();
})();
