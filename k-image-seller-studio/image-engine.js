(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KImageEngine = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MARKET_PRESETS = [
    {
      id: 'smartstore_thumb',
      label: '스마트스토어 대표이미지 (1000×1000)',
      channel: 'smartstore',
      kind: 'thumbnail',
      width: 1000,
      height: 1000,
      defaultFit: 'contain',
      bgColor: '#ffffff',
      maxBytes: 10 * 1024 * 1024,
      note: '1:1 정사각형 · 네이버 검색/목록 권장 규격'
    },
    {
      id: 'coupang_thumb',
      label: '쿠팡 대표이미지 (1000×1000 · 순백색)',
      channel: 'coupang',
      kind: 'thumbnail',
      width: 1000,
      height: 1000,
      defaultFit: 'contain',
      bgColor: '#ffffff',
      maxBytes: 10 * 1024 * 1024,
      note: '순백색 배경 권장 · 텍스트/로고/테두리 삽입 시 노출 제한 주의'
    },
    {
      id: 'smartstore_detail',
      label: '스마트스토어 상세페이지 (가로 860px)',
      channel: 'smartstore',
      kind: 'detail',
      width: 860,
      height: 0,
      defaultFit: 'fit-width',
      bgColor: '#ffffff',
      maxBytes: 10 * 1024 * 1024,
      note: '가로 860px(공식 권장 848px) · 4,000px 이하 분할 권장'
    },
    {
      id: 'coupang_detail',
      label: '쿠팡 상세페이지 (가로 780px)',
      channel: 'coupang',
      kind: 'detail',
      width: 780,
      height: 0,
      defaultFit: 'fit-width',
      bgColor: '#ffffff',
      maxBytes: 10 * 1024 * 1024,
      note: '가로 780px · 한 장당 3,000px 이하 JPG/PNG 권장 (GIF 미지원)'
    },
    {
      id: 'insta_square',
      label: '인스타그램 피드 정사각형 (1080×1080)',
      channel: 'sns',
      kind: 'sns',
      width: 1080,
      height: 1080,
      defaultFit: 'cover',
      bgColor: '#ffffff',
      maxBytes: 8 * 1024 * 1024,
      note: '1:1 피드 · 중앙 크롭 또는 여백 채우기'
    },
    {
      id: 'insta_portrait',
      label: '인스타그램 4:5 세로형 (1080×1350)',
      channel: 'sns',
      kind: 'sns',
      width: 1080,
      height: 1350,
      defaultFit: 'cover',
      bgColor: '#ffffff',
      maxBytes: 8 * 1024 * 1024,
      note: '모바일 피드 최대 점유율 4:5 비율'
    },
    {
      id: 'youtube_thumb',
      label: '유튜브 썸네일 (1280×720)',
      channel: 'sns',
      kind: 'sns',
      width: 1280,
      height: 720,
      defaultFit: 'cover',
      bgColor: '#000000',
      maxBytes: 2 * 1024 * 1024,
      note: '16:9 HD · 유튜브 최대 2MB 제한 준수'
    },
    {
      id: 'custom',
      label: '사용자 지정 크기 (직접 입력)',
      channel: 'custom',
      kind: 'custom',
      width: 1000,
      height: 1000,
      defaultFit: 'contain',
      bgColor: '#ffffff',
      maxBytes: 10 * 1024 * 1024,
      note: '원하는 가로/세로 픽셀 직접 입력'
    }
  ];

  function getPresetById(id) {
    return MARKET_PRESETS.find(function (p) { return p.id === id; }) || MARKET_PRESETS[0];
  }

  /**
   * Compute draw geometry for resizing an image onto a canvas.
   * fitMode: 'contain' | 'cover' | 'fit-width'
   */
  function computeResizePlan(srcW, srcH, targetW, targetH, fitMode) {
    const sw = Math.max(1, Math.round(Number(srcW) || 1));
    const sh = Math.max(1, Math.round(Number(srcH) || 1));
    const tw = Math.max(1, Math.round(Number(targetW) || sw));
    let th = Math.round(Number(targetH) || 0);
    const mode = fitMode || (th <= 0 ? 'fit-width' : 'contain');

    if (mode === 'fit-width' || th <= 0) {
      const scale = tw / sw;
      const outH = Math.max(1, Math.round(sh * scale));
      return {
        canvasW: tw,
        canvasH: outH,
        sx: 0,
        sy: 0,
        sw: sw,
        sh: sh,
        dx: 0,
        dy: 0,
        dw: tw,
        dh: outH,
        scale: scale
      };
    }

    if (mode === 'cover') {
      const scale = Math.max(tw / sw, th / sh);
      const cropW = tw / scale;
      const cropH = th / scale;
      const sx = (sw - cropW) / 2;
      const sy = (sh - cropH) / 2;
      return {
        canvasW: tw,
        canvasH: th,
        sx: sx,
        sy: sy,
        sw: cropW,
        sh: cropH,
        dx: 0,
        dy: 0,
        dw: tw,
        dh: th,
        scale: scale
      };
    }

    // default: contain (preserve aspect ratio, center on canvas with bgColor)
    const scale = Math.min(tw / sw, th / sh);
    const dw = Math.round(sw * scale);
    const dh = Math.round(sh * scale);
    const dx = Math.floor((tw - dw) / 2);
    const dy = Math.floor((th - dh) / 2);
    return {
      canvasW: tw,
      canvasH: th,
      sx: 0,
      sy: 0,
      sw: sw,
      sh: sh,
      dx: dx,
      dy: dy,
      dw: dw,
      dh: dh,
      scale: scale
    };
  }

  /**
   * Plan vertical slices for long detail pages.
   * Optionally snaps cut Y positions to lowest-energy (whitespace) row using rowEnergyFn(y) -> number.
   */
  function computeVerticalSlices(totalHeight, options) {
    const h = Math.max(1, Math.round(Number(totalHeight) || 1));
    const opts = options || {};
    const mode = opts.mode === 'count' ? 'count' : 'maxHeight';
    const maxHeight = Math.max(200, Math.round(Number(opts.maxHeight) || 2500));
    const sliceCount = Math.max(1, Math.min(50, Math.round(Number(opts.count) || 3)));
    const smartSnap = Boolean(opts.smartSnap && typeof opts.rowEnergyFn === 'function');
    const snapWindow = Math.max(0, Math.min(200, Math.round(Number(opts.snapWindow) || 80)));

    let nominalCuts = [];
    if (mode === 'count') {
      if (sliceCount <= 1) return [{ index: 1, y: 0, height: h, snapped: false }];
      const step = h / sliceCount;
      for (let i = 1; i < sliceCount; i++) {
        nominalCuts.push(Math.round(step * i));
      }
    } else {
      if (h <= maxHeight) return [{ index: 1, y: 0, height: h, snapped: false }];
      const num = Math.ceil(h / maxHeight);
      const step = Math.floor(h / num);
      for (let i = 1; i < num; i++) {
        nominalCuts.push(step * i);
      }
    }

    const slices = [];
    let prevY = 0;
    for (let i = 0; i < nominalCuts.length; i++) {
      const targetY = nominalCuts[i];
      let chosenY = targetY;
      let snapped = false;

      if (smartSnap && snapWindow > 0) {
        const minY = Math.max(prevY + 100, targetY - snapWindow);
        const maxY = Math.min(h - 100, targetY + snapWindow);
        let bestY = targetY;
        let bestScore = Infinity;
        for (let y = minY; y <= maxY; y++) {
          const energy = Number(opts.rowEnergyFn(y));
          // tiny distance tie-breaker so we stay close to targetY on equal flat whitespace
          const score = energy + Math.abs(y - targetY) * 0.0001;
          if (score < bestScore) {
            bestScore = score;
            bestY = y;
          }
        }
        chosenY = bestY;
        snapped = chosenY !== targetY;
      }

      if (chosenY > prevY && chosenY < h) {
        slices.push({
          index: slices.length + 1,
          y: prevY,
          height: chosenY - prevY,
          snapped: snapped
        });
        prevY = chosenY;
      }
    }

    if (prevY < h) {
      slices.push({
        index: slices.length + 1,
        y: prevY,
        height: h - prevY,
        snapped: false
      });
    }

    return slices;
  }

  /**
   * Compute per-row horizontal gradient/variance energy from RGBA pixel data.
   * Lower energy = cleaner whitespace/solid background row (ideal cut line).
   */
  function computeRowEnergy(rgba, width, y) {
    const rowStart = y * width * 4;
    if (rowStart < 0 || rowStart + width * 4 > rgba.length) return Infinity;
    let diffSum = 0;
    let nonWhitePenalty = 0;
    const step = width > 400 ? 2 : 1;
    let samples = 0;
    for (let x = 0; x < width - step; x += step) {
      const idx = rowStart + x * 4;
      const next = rowStart + (x + step) * 4;
      const dr = Math.abs(rgba[idx] - rgba[next]);
      const dg = Math.abs(rgba[idx + 1] - rgba[next + 1]);
      const db = Math.abs(rgba[idx + 2] - rgba[next + 2]);
      diffSum += dr + dg + db;
      const lum = (rgba[idx] + rgba[idx + 1] + rgba[idx + 2]) / 3;
      if (lum < 245) nonWhitePenalty += (245 - lum) * 0.15;
      samples++;
    }
    return samples > 0 ? (diffSum + nonWhitePenalty) / samples : 0;
  }

  /**
   * Inspect raw image bytes for JPEG EXIF/APP1 metadata & image container type.
   */
  function inspectImageBinary(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
    if (u8.length < 12) {
      return { format: 'UNKNOWN', hasExif: false, hasGpsTag: false, hasXmp: false, byteLength: u8.length };
    }

    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) {
      let hasExif = false;
      let hasXmp = false;
      let offset = 8;
      while (offset + 8 <= u8.length) {
        const len = ((u8[offset] << 24) | (u8[offset + 1] << 16) | (u8[offset + 2] << 8) | u8[offset + 3]) >>> 0;
        const type = String.fromCharCode(u8[offset + 4], u8[offset + 5], u8[offset + 6], u8[offset + 7]);
        if (type === 'eXIf') hasExif = true;
        if (type === 'iTXt' || type === 'tEXt') hasXmp = true;
        if (type === 'IEND') break;
        offset += 12 + len;
      }
      return { format: 'PNG', hasExif: hasExif, hasGpsTag: false, hasXmp: hasXmp, byteLength: u8.length };
    }

    // GIF signature: GIF87a / GIF89a
    if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) {
      return { format: 'GIF', hasExif: false, hasGpsTag: false, hasXmp: false, byteLength: u8.length };
    }

    // WEBP signature: RIFF....WEBP
    if (
      u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
      u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50
    ) {
      let hasExif = false;
      for (let i = 12; i < Math.min(u8.length - 4, 65536); i++) {
        if (u8[i] === 0x45 && u8[i + 1] === 0x58 && u8[i + 2] === 0x49 && u8[i + 3] === 0x46) {
          hasExif = true;
          break;
        }
      }
      return { format: 'WEBP', hasExif: hasExif, hasGpsTag: false, hasXmp: false, byteLength: u8.length };
    }

    // JPEG signature: FF D8
    if (u8[0] === 0xff && u8[1] === 0xd8) {
      let hasExif = false;
      let hasXmp = false;
      let hasGpsTag = false;
      let pos = 2;
      while (pos + 4 <= u8.length) {
        if (u8[pos] !== 0xff) break;
        const marker = u8[pos + 1];
        if (marker === 0xda || marker === 0xd9) break; // SOS or EOI
        const segLen = (u8[pos + 2] << 8) | u8[pos + 3];
        if (segLen < 2) break;
        if (marker === 0xe1 && pos + 10 <= u8.length) {
          // Check "Exif\0\0"
          if (
            u8[pos + 4] === 0x45 && u8[pos + 5] === 0x78 &&
            u8[pos + 6] === 0x69 && u8[pos + 7] === 0x66 &&
            u8[pos + 8] === 0x00 && u8[pos + 9] === 0x00
          ) {
            hasExif = true;
            // Scan EXIF segment for GPSInfo IFD pointer tag (0x8825) in BE or LE
            const segEnd = Math.min(u8.length, pos + 2 + segLen);
            for (let j = pos + 10; j < segEnd - 1; j++) {
              if ((u8[j] === 0x88 && u8[j + 1] === 0x25) || (u8[j] === 0x25 && u8[j + 1] === 0x88)) {
                hasGpsTag = true;
                break;
              }
            }
          }
          // Check XMP header "http://ns.adobe.com/xap"
          if (u8[pos + 4] === 0x68 && u8[pos + 5] === 0x74 && u8[pos + 6] === 0x74 && u8[pos + 7] === 0x70) {
            hasXmp = true;
          }
        }
        pos += 2 + segLen;
      }
      return { format: 'JPEG', hasExif: hasExif, hasGpsTag: hasGpsTag, hasXmp: hasXmp, byteLength: u8.length };
    }

    return { format: 'UNKNOWN', hasExif: false, hasGpsTag: false, hasXmp: false, byteLength: u8.length };
  }

  /**
   * Audit an image against 2026 SmartStore & Coupang marketplace specs.
   */
  function auditMarketplaceCompliance(meta) {
    const w = Number(meta.width) || 0;
    const h = Number(meta.height) || 0;
    const bytes = Number(meta.byteLength) || 0;
    const format = String(meta.format || 'UNKNOWN').toUpperCase();
    const role = meta.role === 'detail' ? 'detail' : 'thumbnail';
    const issues = [];
    const badges = [];

    const mb = bytes / (1024 * 1024);
    if (mb > 10) {
      issues.push({ severity: 'FAIL', channel: '공통', message: '용량 10MB 초과 (' + mb.toFixed(2) + 'MB) — 압축 필수' });
    } else {
      badges.push('용량 OK (' + formatBytes(bytes) + ')');
    }

    if (format === 'GIF') {
      issues.push({ severity: 'WARN', channel: '쿠팡', message: '쿠팡은 GIF 형식을 지원하지 않습니다 (JPG/PNG 변환 권장)' });
    }

    if (meta.hasExif || meta.hasGpsTag) {
      issues.push({
        severity: 'WARN',
        channel: '개인정보',
        message: meta.hasGpsTag
          ? 'EXIF + GPS 위치 태그 탐지됨 — 업로드 전 메타데이터 삭제 권장'
          : 'EXIF 카메라 메타데이터 포함됨 — 재인코딩으로 삭제 가능'
      });
    } else {
      badges.push('EXIF 없음');
    }

    if (role === 'thumbnail') {
      if (w !== h) {
        issues.push({ severity: 'FAIL', channel: '공통', message: '1:1 정사각형 아님 (' + w + '×' + h + ') — 대표이미지 비율 불일치' });
      }
      if (w < 500 || h < 500) {
        issues.push({ severity: 'FAIL', channel: '공통', message: '최소 500×500 미만 — 쿠팡/스마트스토어 등록 거절 위험' });
      } else if (w < 1000 || h < 1000) {
        issues.push({ severity: 'WARN', channel: '공통', message: '권장 1000×1000 미만 (' + w + '×' + h + ') — 확대 시 화질 저하 가능' });
      } else {
        badges.push('1000px+ 정사각형 PASS');
      }
    } else {
      // detail page
      if (w < 780) {
        issues.push({ severity: 'WARN', channel: '쿠팡/네이버', message: '상세 가로 폭 ' + w + 'px (쿠팡 권장 780px / 네이버 권장 860px 미만)' });
      } else if (w > 1200) {
        issues.push({ severity: 'WARN', channel: '공통', message: '상세 가로 폭 ' + w + 'px — 모바일 로딩 속도를 위해 780~860px 리사이즈 권장' });
      } else {
        badges.push('상세 가로 폭 적정 (' + w + 'px)');
      }

      if (h > 5000) {
        issues.push({ severity: 'FAIL', channel: '쿠팡/네이버', message: '세로 ' + h + 'px 초과 — 3,000~4,000px 이하 분할 업로드 필수' });
      } else if (h > 4000) {
        issues.push({ severity: 'WARN', channel: '스마트스토어', message: '세로 4,000px 초과 (' + h + 'px) — 스마트스토어 "펼쳐보기"로 접힘' });
      } else if (h > 3000) {
        issues.push({ severity: 'WARN', channel: '쿠팡', message: '세로 3,000px 초과 (' + h + 'px) — 쿠팡 안정적 로딩을 위해 분할 권장' });
      } else {
        badges.push('세로 길이 적정 (' + h + 'px)');
      }
    }

    const hasFail = issues.some(function (x) { return x.severity === 'FAIL'; });
    const hasWarn = issues.some(function (x) { return x.severity === 'WARN'; });
    const status = hasFail ? 'FAIL' : (hasWarn ? 'WARN' : 'PASS');

    return {
      status: status,
      issues: issues,
      badges: badges,
      smartstoreReady: !issues.some(function (x) { return x.severity === 'FAIL' && x.channel !== '쿠팡'; }),
      coupangReady: !issues.some(function (x) { return (x.severity === 'FAIL' || format === 'GIF') && x.channel !== '스마트스토어'; })
    };
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function calcSavingsPct(originalBytes, outputBytes) {
    if (!originalBytes || originalBytes <= 0) return 0;
    return Number((((originalBytes - outputBytes) / originalBytes) * 100).toFixed(1));
  }

  // --- Zero-dependency CRC32 & STORE-mode ZIP archive builder ---
  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      t[i] = c >>> 0;
    }
    return t;
  })();

  function crc32(u8) {
    let c = 0xffffffff;
    for (let i = 0; i < u8.length; i++) {
      c = CRC_TABLE[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function encodeUtf8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      if (code < 0x80) out.push(code);
      else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      else out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
    return new Uint8Array(out);
  }

  /**
   * Build a standard ZIP (STORE mode, UTF-8 filenames) from [{ name: string, data: Uint8Array }].
   * Zero external dependencies; ideal for already-compressed JPG/PNG/WebP images.
   */
  function buildZipArchive(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const nameBytes = encodeUtf8(entries[i].name);
      const data = entries[i].data instanceof Uint8Array ? entries[i].data : new Uint8Array(entries[i].data);
      const crc = crc32(data);
      const size = data.length;

      // Local file header (30 bytes + name)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // STORE compression
      lv.setUint16(10, 0, true); // mod time
      lv.setUint16(12, 0x5921, true); // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      localHeader.set(nameBytes, 30);

      localParts.push(localHeader, data);

      // Central directory header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5921, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      centralHeader.set(nameBytes, 46);

      centralParts.push(centralHeader);
      offset += localHeader.length + size;
    }

    const centralSize = centralParts.reduce(function (acc, p) { return acc + p.length; }, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let cursor = 0;
    for (let i = 0; i < localParts.length; i++) {
      out.set(localParts[i], cursor);
      cursor += localParts[i].length;
    }
    for (let i = 0; i < centralParts.length; i++) {
      out.set(centralParts[i], cursor);
      cursor += centralParts[i].length;
    }
    out.set(eocd, cursor);
    return out;
  }

  return {
    MARKET_PRESETS: MARKET_PRESETS,
    getPresetById: getPresetById,
    computeResizePlan: computeResizePlan,
    computeVerticalSlices: computeVerticalSlices,
    computeRowEnergy: computeRowEnergy,
    inspectImageBinary: inspectImageBinary,
    auditMarketplaceCompliance: auditMarketplaceCompliance,
    formatBytes: formatBytes,
    calcSavingsPct: calcSavingsPct,
    crc32: crc32,
    buildZipArchive: buildZipArchive
  };
});
