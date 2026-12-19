/**
 * K-Doc & PDF Privacy Studio — Core Engine (v1.0.0)
 * 100% Client-Side, Zero Server Upload, Zero External Dependencies.
 * Works in Browser (window.KDocEngine) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KDocEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // -----------------------------
  // 1. Validators (RRN, BRN, Luhn)
  // -----------------------------

  function isValidKoreanDateYYMMDD(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return false;
    var mm = parseInt(yymmdd.slice(2, 4), 10);
    var dd = parseInt(yymmdd.slice(4, 6), 10);
    if (mm < 1 || mm > 12) return false;
    var maxDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mm - 1];
    return dd >= 1 && dd <= maxDays;
  }

  function isValidRrn(raw) {
    var digits = String(raw).replace(/\D/g, '');
    if (digits.length !== 13) return false;
    if (!isValidKoreanDateYYMMDD(digits.slice(0, 6))) return false;
    var genderDigit = parseInt(digits[6], 10);
    if (genderDigit < 1 || genderDigit > 8) return false;
    return true;
  }

  /**
   * NTS 10-digit Korean Business Registration Number checksum
   * Weights: [1, 3, 7, 1, 3, 7, 1, 3, 5]
   */
  function isValidKoreanBrn(raw) {
    var digits = String(raw).replace(/\D/g, '');
    if (digits.length !== 10) return false;
    var weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
    var sum = 0;
    for (var i = 0; i < 9; i++) {
      sum += parseInt(digits[i], 10) * weights[i];
    }
    sum += Math.floor((parseInt(digits[8], 10) * 5) / 10);
    var check = (10 - (sum % 10)) % 10;
    return check === parseInt(digits[9], 10);
  }

  function isValidLuhn(raw) {
    var digits = String(raw).replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return false;
    var sum = 0;
    var shouldDouble = false;
    for (var i = digits.length - 1; i >= 0; i--) {
      var d = parseInt(digits[i], 10);
      if (shouldDouble) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      sum += d;
      shouldDouble = !shouldDouble;
    }
    return sum % 10 === 0;
  }

  function simpleHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
  }

  // -----------------------------
  // 2. Korean PII Scanner & Masker
  // -----------------------------

  var PII_LABELS = {
    rrn: '주민·외국인등록번호',
    phone: '휴대폰·전화번호',
    email: '이메일 주소',
    card: '신용·체크카드번호',
    brn: '사업자등록번호',
    account: '은행 계좌번호'
  };

  function maskValue(type, value, mode) {
    if (mode === 'full') {
      return '[' + (PII_LABELS[type] || type) + ']';
    }
    if (mode === 'hash') {
      return '[' + type.toUpperCase() + '#' + simpleHash(value) + ']';
    }
    // partial (default)
    if (type === 'rrn') {
      var d = value.replace(/\D/g, '');
      var sep = value.indexOf('-') >= 0 ? '-' : '';
      return d.slice(0, 6) + sep + d[6] + '******';
    }
    if (type === 'phone') {
      if (value.indexOf('-') >= 0) {
        var parts = value.split('-');
        if (parts.length === 3) {
          return parts[0] + '-' + '*'.repeat(parts[1].length) + '-' + parts[2];
        }
      }
      var pd = value.replace(/\D/g, '');
      if (pd.length >= 9) {
        return pd.slice(0, 3) + '****' + pd.slice(-4);
      }
      return '***-****-****';
    }
    if (type === 'email') {
      var at = value.indexOf('@');
      if (at <= 1) return '***' + value.slice(at);
      var local = value.slice(0, at);
      var keep = Math.min(2, Math.max(1, Math.floor(local.length / 3)));
      return local.slice(0, keep) + '*'.repeat(Math.max(3, local.length - keep)) + value.slice(at);
    }
    if (type === 'card') {
      var cd = value.replace(/\D/g, '');
      var csep = value.indexOf('-') >= 0 ? '-' : (value.indexOf(' ') >= 0 ? ' ' : '');
      if (cd.length === 16) {
        return cd.slice(0, 4) + csep + '****' + csep + '****' + csep + cd.slice(12, 16);
      }
      return cd.slice(0, 4) + '********' + cd.slice(-4);
    }
    if (type === 'brn') {
      var bd = value.replace(/\D/g, '');
      var bsep = value.indexOf('-') >= 0 ? '-' : '';
      return bd.slice(0, 3) + bsep + '**' + bsep + '*****';
    }
    if (type === 'account') {
      var ad = value.replace(/\D/g, '');
      if (ad.length >= 8) {
        return ad.slice(0, 3) + '-*****-' + ad.slice(-3);
      }
      return '***-****-***';
    }
    return '***';
  }

  /**
   * Scan and mask Korean PII in arbitrary text.
   * @param {string} text
   * @param {object} [options]
   *   - mode: 'partial' | 'full' | 'hash'
   *   - types: { rrn, phone, email, card, brn, account }
   */
  function scanAndMaskPii(text, options) {
    var input = String(text || '');
    var opts = options || {};
    var mode = opts.mode || 'partial';
    var enabled = Object.assign({
      rrn: true,
      phone: true,
      email: true,
      card: true,
      brn: true,
      account: true
    }, opts.types || {});

    var findings = [];
    var byType = { rrn: 0, phone: 0, email: 0, card: 0, brn: 0, account: 0 };

    // Collect non-overlapping spans in priority order (most specific first)
    var occupied = new Array(input.length).fill(false);

    function markSpan(start, end, type, raw) {
      for (var i = start; i < end; i++) {
        if (occupied[i]) return false;
      }
      for (var j = start; j < end; j++) occupied[j] = true;
      var masked = maskValue(type, raw, mode);
      findings.push({
        type: type,
        label: PII_LABELS[type],
        start: start,
        end: end,
        original: raw,
        masked: masked
      });
      byType[type] = (byType[type] || 0) + 1;
      return true;
    }

    function runRegex(regex, type, validator) {
      if (!enabled[type]) return;
      var m;
      regex.lastIndex = 0;
      while ((m = regex.exec(input)) !== null) {
        var raw = m[0];
        if (!validator || validator(raw, m.index, input)) {
          markSpan(m.index, m.index + raw.length, type, raw);
        }
      }
    }

    // 1. Email
    runRegex(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, 'email');

    // 2. Credit/Debit Card (16 digits with optional - or space, Luhn verified)
    runRegex(/(?<!\d)(?:\d{4}[-\s]?){3}\d{4}(?!\d)/g, 'card', function (raw) {
      return isValidLuhn(raw);
    });

    // 3. Korean RRN / Alien Registration Number (YYMMDD-[1-8]XXXXXX)
    runRegex(/(?<!\d)\d{6}-[1-8]\d{6}(?!\d)/g, 'rrn', function (raw) {
      return isValidRrn(raw);
    });

    // 4. Korean Business Registration Number (XXX-XX-XXXXX, NTS checksum verified)
    runRegex(/(?<!\d)\d{3}-\d{2}-\d{5}(?!\d)/g, 'brn', function (raw) {
      return isValidKoreanBrn(raw);
    });

    // 5. Korean Phone Numbers (010/011/016/017/018/019 & landlines 02/031~064/070)
    runRegex(/(?<!\d)(?:01[016789][-\s]?\d{3,4}[-\s]?\d{4}|0(?:2|3[1-3]|4[1-4]|5[1-5]|6[1-4]|70)-\d{3,4}-\d{4})(?!\d)/g, 'phone');

    // 6. Korean Bank Account Numbers (hyphenated 3~4 groups totaling 10~14 digits, not already matched)
    runRegex(/(?<!\d)\d{3,6}-\d{2,6}-\d{2,6}(?:-\d{1,4})?(?!\d)/g, 'account', function (raw) {
      var digits = raw.replace(/\D/g, '');
      return digits.length >= 10 && digits.length <= 15;
    });

    // Sort findings by start ascending and rebuild masked string
    findings.sort(function (a, b) { return a.start - b.start; });
    var out = '';
    var cursor = 0;
    for (var k = 0; k < findings.length; k++) {
      var f = findings[k];
      out += input.slice(cursor, f.start) + f.masked;
      cursor = f.end;
    }
    out += input.slice(cursor);

    var totalMatches = findings.length;
    var riskLevel = totalMatches === 0 ? '안전' : (byType.rrn > 0 || byType.card > 0 || totalMatches >= 5 ? '고위험' : '주의');

    return {
      maskedText: out,
      totalMatches: totalMatches,
      byType: byType,
      riskLevel: riskLevel,
      findings: findings
    };
  }

  // -----------------------------
  // 3. RFC-4180 CSV Parser & Bulk PII Sanitizer
  // -----------------------------

  function parseCsv(text) {
    var clean = String(text || '').replace(/^\uFEFF/, '');
    var rows = [];
    var row = [];
    var cell = '';
    var inQuotes = false;

    for (var i = 0; i < clean.length; i++) {
      var ch = clean[i];
      var next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(cell);
          cell = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          row.push(cell);
          rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    return rows;
  }

  function serializeCsv(rows, includeBom) {
    var lines = rows.map(function (r) {
      return r.map(function (c) {
        var s = String(c == null ? '' : c);
        if (/[",\r\n]/.test(s)) {
          return '"' + s.replace(/"/g, '""') + '"';
        }
        return s;
      }).join(',');
    });
    return (includeBom ? '\uFEFF' : '') + lines.join('\r\n');
  }

  function sanitizeCsv(csvText, options) {
    var rows = parseCsv(csvText);
    if (rows.length === 0) {
      return {
        maskedCsv: '',
        rowCount: 0,
        totalMatches: 0,
        byType: { rrn: 0, phone: 0, email: 0, card: 0, brn: 0, account: 0 },
        columnReport: []
      };
    }

    var headers = rows[0];
    var colCounts = headers.map(function (h) {
      return { header: h, matches: 0, types: {} };
    });

    var totalMatches = 0;
    var byType = { rrn: 0, phone: 0, email: 0, card: 0, brn: 0, account: 0 };
    var maskedRows = [headers.slice()];

    for (var r = 1; r < rows.length; r++) {
      var outRow = [];
      for (var c = 0; c < rows[r].length; c++) {
        var res = scanAndMaskPii(rows[r][c], options);
        outRow.push(res.maskedText);
        if (res.totalMatches > 0) {
          totalMatches += res.totalMatches;
          if (!colCounts[c]) colCounts[c] = { header: 'Column ' + (c + 1), matches: 0, types: {} };
          colCounts[c].matches += res.totalMatches;
          Object.keys(res.byType).forEach(function (t) {
            if (res.byType[t] > 0) {
              byType[t] = (byType[t] || 0) + res.byType[t];
              colCounts[c].types[t] = (colCounts[c].types[t] || 0) + res.byType[t];
            }
          });
        }
      }
      maskedRows.push(outRow);
    }

    return {
      maskedCsv: serializeCsv(maskedRows, true),
      rowCount: Math.max(0, rows.length - 1),
      totalMatches: totalMatches,
      byType: byType,
      columnReport: colCounts.filter(function (col) { return col.matches > 0; }),
      previewRows: maskedRows.slice(0, 11)
    };
  }

  // -----------------------------
  // 4. Page Range Parser for PDF Split/Extract
  // -----------------------------

  /**
   * Parse 1-based range string like "1-3, 5, 7-9" into unique sorted 0-based indices.
   */
  function parsePageRange(expr, totalPages) {
    var max = parseInt(totalPages, 10);
    if (!Number.isFinite(max) || max < 1) {
      throw new Error('총 페이지 수는 1 이상이어야 합니다.');
    }
    var raw = String(expr || '').trim();
    if (!raw) {
      var all = [];
      for (var i = 0; i < max; i++) all.push(i);
      return all;
    }

    var seen = {};
    var result = [];
    var parts = raw.split(',');
    for (var p = 0; p < parts.length; p++) {
      var token = parts[p].trim();
      if (!token) continue;
      var rangeMatch = token.match(/^(\d+)\s*-\s*(\d+)$/);
      if (rangeMatch) {
        var start = parseInt(rangeMatch[1], 10);
        var end = parseInt(rangeMatch[2], 10);
        if (start < 1 || end < 1 || start > max || end > max || start > end) {
          throw new Error('잘못된 페이지 범위입니다: ' + token + ' (1~' + max + ')');
        }
        for (var n = start; n <= end; n++) {
          if (!seen[n - 1]) {
            seen[n - 1] = true;
            result.push(n - 1);
          }
        }
      } else if (/^\d+$/.test(token)) {
        var num = parseInt(token, 10);
        if (num < 1 || num > max) {
          throw new Error('페이지 번호가 범위를 벗어났습니다: ' + num + ' (1~' + max + ')');
        }
        if (!seen[num - 1]) {
          seen[num - 1] = true;
          result.push(num - 1);
        }
      } else {
        throw new Error('해석할 수 없는 페이지 형식입니다: ' + token);
      }
    }
    if (result.length === 0) {
      throw new Error('추출할 페이지가 없습니다.');
    }
    return result;
  }

  // -----------------------------
  // 5. Pure-JS JPEG -> A4 PDF Builder (Zero-Dependency)
  // -----------------------------

  function toAsciiBytes(str) {
    var arr = new Uint8Array(str.length);
    for (var i = 0; i < str.length; i++) {
      arr[i] = str.charCodeAt(i) & 0xff;
    }
    return arr;
  }

  function concatUint8Arrays(arrays) {
    var total = 0;
    for (var i = 0; i < arrays.length; i++) total += arrays[i].length;
    var out = new Uint8Array(total);
    var offset = 0;
    for (var j = 0; j < arrays.length; j++) {
      out.set(arrays[j], offset);
      offset += arrays[j].length;
    }
    return out;
  }

  /**
   * Build a valid PDF 1.4 Uint8Array from an array of { bytes: Uint8Array, width: number, height: number } JPEGs.
   * Each image is fitted onto an A4 portrait page (595.28 x 841.89 pt) with margin.
   */
  function buildPdfFromJpegs(images, options) {
    if (!Array.isArray(images) || images.length === 0) {
      throw new Error('PDF로 변환할 이미지가 없습니다.');
    }
    var opts = options || {};
    var pageW = opts.pageWidth || 595.28;
    var pageH = opts.pageHeight || 841.89;
    var margin = opts.margin != null ? opts.margin : 24;

    var chunks = [];
    var offsets = [0]; // obj 0 is free
    var byteLength = 0;

    function pushBytes(u8) {
      chunks.push(u8);
      byteLength += u8.length;
    }
    function pushStr(s) {
      pushBytes(toAsciiBytes(s));
    }

    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

    // Object numbering:
    // 1: Catalog
    // 2: Pages
    // For each image i (0..N-1):
    //   imgObj = 3 + i*3
    //   contentObj = 4 + i*3
    //   pageObj = 5 + i*3
    var pageObjIds = [];
    for (var i = 0; i < images.length; i++) {
      pageObjIds.push(5 + i * 3);
    }

    // Obj 1: Catalog
    offsets.push(byteLength);
    pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    // Obj 2: Pages
    offsets.push(byteLength);
    pushStr('2 0 obj\n<< /Type /Pages /Kids [' + pageObjIds.map(function (id) { return id + ' 0 R'; }).join(' ') + '] /Count ' + images.length + ' >>\nendobj\n');

    for (var k = 0; k < images.length; k++) {
      var img = images[k];
      var imgBytes = img.bytes instanceof Uint8Array ? img.bytes : new Uint8Array(img.bytes);
      var iw = Math.max(1, img.width || 1000);
      var ih = Math.max(1, img.height || 1000);

      var availW = pageW - margin * 2;
      var availH = pageH - margin * 2;
      var scale = Math.min(availW / iw, availH / ih);
      var drawW = (iw * scale).toFixed(2);
      var drawH = (ih * scale).toFixed(2);
      var drawX = ((pageW - iw * scale) / 2).toFixed(2);
      var drawY = ((pageH - ih * scale) / 2).toFixed(2);

      var imgId = 3 + k * 3;
      var contentId = 4 + k * 3;
      var pageId = 5 + k * 3;

      // Image XObject
      offsets.push(byteLength);
      pushStr(
        imgId + ' 0 obj\n' +
        '<< /Type /XObject /Subtype /Image /Width ' + Math.round(iw) +
        ' /Height ' + Math.round(ih) +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + imgBytes.length + ' >>\nstream\n'
      );
      pushBytes(imgBytes);
      pushStr('\nendstream\nendobj\n');

      // Content Stream
      var content = 'q\n' + drawW + ' 0 0 ' + drawH + ' ' + drawX + ' ' + drawY + ' cm\n/Im' + k + ' Do\nQ\n';
      var contentBytes = toAsciiBytes(content);
      offsets.push(byteLength);
      pushStr(contentId + ' 0 obj\n<< /Length ' + contentBytes.length + ' >>\nstream\n');
      pushBytes(contentBytes);
      pushStr('endstream\nendobj\n');

      // Page Object
      offsets.push(byteLength);
      pushStr(
        pageId + ' 0 obj\n' +
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageW.toFixed(2) + ' ' + pageH.toFixed(2) + ']' +
        ' /Resources << /XObject << /Im' + k + ' ' + imgId + ' 0 R >> >> /Contents ' + contentId + ' 0 R >>\nendobj\n'
      );
    }

    var xrefOffset = byteLength;
    var totalObjs = offsets.length;
    pushStr('xref\n0 ' + totalObjs + '\n');
    pushStr('0000000000 65535 f \n');
    for (var o = 1; o < totalObjs; o++) {
      pushStr(String(offsets[o]).padStart(10, '0') + ' 00000 n \n');
    }
    pushStr('trailer\n<< /Size ' + totalObjs + ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n');

    return concatUint8Arrays(chunks);
  }

  // -----------------------------
  // 6. Korean Electronic Stamp / Seal SVG Generator
  // -----------------------------

  function escapeXml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Generate a crisp transparent-background Korean company/personal seal SVG.
   * @param {object} config { text, shape: 'square'|'round'|'oval', color, size, subText }
   */
  function generateStampSvg(config) {
    var cfg = config || {};
    var rawText = String(cfg.text || '주식회사 온테크').trim() || '온테크';
    var shape = cfg.shape || 'square';
    var color = cfg.color || '#c81e1e';
    var size = Math.max(120, Math.min(400, parseInt(cfg.size, 10) || 220));
    var subText = String(cfg.subText || '대표이사인').trim();

    var cx = size / 2;
    var cy = size / 2;
    var strokeW = Math.max(4, Math.round(size * 0.036));
    var fontFamily = "'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Serif KR', serif";

    if (shape === 'oval') {
      var chars = Array.from(rawText.replace(/\s+/g, '')).slice(0, 4);
      var fontSize = Math.round(size * (chars.length <= 2 ? 0.28 : chars.length === 3 ? 0.21 : 0.17));
      var totalH = chars.length * fontSize * 1.05;
      var startY = cy - totalH / 2 + fontSize * 0.82;
      var textEls = chars.map(function (ch, idx) {
        return '<text x="' + cx + '" y="' + (startY + idx * fontSize * 1.05).toFixed(1) + '" text-anchor="middle" font-size="' + fontSize + '" font-weight="800" fill="' + color + '" font-family="' + fontFamily + '">' + escapeXml(ch) + '</text>';
      }).join('');
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
        '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + (size * 0.30).toFixed(1) + '" ry="' + (size * 0.44).toFixed(1) + '" fill="none" stroke="' + color + '" stroke-width="' + strokeW + '"/>' +
        textEls +
        '</svg>';
    }

    if (shape === 'round') {
      var rOuter = size * 0.45;
      var rInner = size * 0.25;
      var topChars = rawText.slice(0, 12);
      var innerChars = Array.from(subText.replace(/\s+/g, '')).slice(0, 5);
      var innerFont = Math.round(size * 0.095);
      var outerFont = Math.round(size * (topChars.length > 8 ? 0.085 : 0.105));
      var rText = (rOuter + rInner) / 2;
      var pathId = 'sealArc_' + size;
      var innerLines = innerChars.length <= 3
        ? [innerChars.join('')]
        : [innerChars.slice(0, Math.ceil(innerChars.length / 2)).join(''), innerChars.slice(Math.ceil(innerChars.length / 2)).join('')];
      var innerSvg = innerLines.map(function (line, idx) {
        var y = innerLines.length === 1 ? cy + innerFont * 0.35 : cy + (idx === 0 ? -innerFont * 0.2 : innerFont * 0.95);
        return '<text x="' + cx + '" y="' + y.toFixed(1) + '" text-anchor="middle" font-size="' + innerFont + '" font-weight="800" fill="' + color + '" font-family="' + fontFamily + '">' + escapeXml(line) + '</text>';
      }).join('');

      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
        '<defs><path id="' + pathId + '" d="M ' + (cx - rText).toFixed(1) + ',' + cy + ' a ' + rText.toFixed(1) + ',' + rText.toFixed(1) + ' 0 1,1 ' + (rText * 2).toFixed(1) + ',0 a ' + rText.toFixed(1) + ',' + rText.toFixed(1) + ' 0 1,1 -' + (rText * 2).toFixed(1) + ',0"/></defs>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + rOuter.toFixed(1) + '" fill="none" stroke="' + color + '" stroke-width="' + strokeW + '"/>' +
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + rInner.toFixed(1) + '" fill="none" stroke="' + color + '" stroke-width="' + Math.max(2, Math.round(strokeW * 0.6)) + '"/>' +
        '<text font-size="' + outerFont + '" font-weight="800" fill="' + color + '" font-family="' + fontFamily + '" letter-spacing="2">' +
        '<textPath href="#' + pathId + '" startOffset="25%" text-anchor="middle">' + escapeXml(topChars) + '</textPath></text>' +
        innerSvg +
        '</svg>';
    }

    // Default: square Korean company seal (직인)
    var compact = rawText.replace(/\s+/g, '');
    if (!compact.endsWith('인')) compact += '인';
    var sqChars = Array.from(compact).slice(0, 9);
    var grid = sqChars.length <= 4 ? 2 : 3;
    while (sqChars.length < grid * grid) sqChars.push('');
    var pad = size * 0.12;
    var inner = size - pad * 2;
    var cell = inner / grid;
    var sqFont = Math.round(cell * 0.72);

    var cellsSvg = '';
    for (var row = 0; row < grid; row++) {
      for (var col = 0; col < grid; col++) {
        var ch = sqChars[row * grid + col];
        if (!ch) continue;
        var x = pad + col * cell + cell / 2;
        var y = pad + row * cell + cell / 2 + sqFont * 0.34;
        cellsSvg += '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle" font-size="' + sqFont + '" font-weight="900" fill="' + color + '" font-family="' + fontFamily + '">' + escapeXml(ch) + '</text>';
      }
    }

    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<rect x="' + (strokeW / 2 + 4).toFixed(1) + '" y="' + (strokeW / 2 + 4).toFixed(1) + '" width="' + (size - strokeW - 8).toFixed(1) + '" height="' + (size - strokeW - 8).toFixed(1) + '" rx="8" fill="none" stroke="' + color + '" stroke-width="' + strokeW + '"/>' +
      cellsSvg +
      '</svg>';
  }

  return {
    PII_LABELS: PII_LABELS,
    isValidKoreanDateYYMMDD: isValidKoreanDateYYMMDD,
    isValidRrn: isValidRrn,
    isValidKoreanBrn: isValidKoreanBrn,
    isValidLuhn: isValidLuhn,
    scanAndMaskPii: scanAndMaskPii,
    parseCsv: parseCsv,
    serializeCsv: serializeCsv,
    sanitizeCsv: sanitizeCsv,
    parsePageRange: parsePageRange,
    buildPdfFromJpegs: buildPdfFromJpegs,
    generateStampSvg: generateStampSvg
  };
}));
