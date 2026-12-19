/**
 * 엑셀·CSV 뚝딱 프로 (K-Excel & CSV Privacy Studio) — Core Engine v1.0
 * 100% Client-Side, Zero-Server-Upload Korean CSV/Excel Encoding Repair,
 * Multi-File Merger, Deduplicator, Data Normalizer, Courier Invoice Mapper & Pivot Engine.
 */

export const COURIER_PRESETS = {
  cj: {
    id: 'cj',
    name: 'CJ대한통운 (CNPlus)',
    shortName: 'CJ대한통운',
    columns: [
      { key: 'recipient', label: '받는분성명', required: true },
      { key: 'phone', label: '받는분전화번호', required: true },
      { key: 'phone2', label: '받는분기타연락처', required: false },
      { key: 'zipcode', label: '받는분우편번호', required: false },
      { key: 'address', label: '받는분주소', required: true },
      { key: 'product', label: '품목명', required: true },
      { key: 'qty', label: '내품수량', required: false, defaultValue: '1' },
      { key: 'memo', label: '배송메세지1', required: false },
      { key: 'orderNo', label: '고객주문번호', required: false },
      { key: 'boxQty', label: '박스수량', required: false, defaultValue: '1' },
      { key: 'freightType', label: '운임구분', required: false, defaultValue: '신용' }
    ]
  },
  hanjin: {
    id: 'hanjin',
    name: '한진택배 (N-Focus)',
    shortName: '한진택배',
    columns: [
      { key: 'recipient', label: '수하인명', required: true },
      { key: 'phone', label: '수하인전화번호', required: true },
      { key: 'phone2', label: '수하인핸드폰', required: false },
      { key: 'zipcode', label: '우편번호', required: false },
      { key: 'address', label: '수하인주소', required: true },
      { key: 'product', label: '상품명', required: true },
      { key: 'qty', label: '수량', required: false, defaultValue: '1' },
      { key: 'memo', label: '배송요청사항', required: false },
      { key: 'orderNo', label: '주문번호', required: false }
    ]
  },
  logen: {
    id: 'logen',
    name: '로젠택배 (iLogen)',
    shortName: '로젠택배',
    columns: [
      { key: 'recipient', label: '수하인명', required: true },
      { key: 'phone', label: '수하인전화', required: true },
      { key: 'phone2', label: '수하인휴대폰', required: false },
      { key: 'zipcode', label: '우편번호', required: false },
      { key: 'address', label: '수하인주소', required: true },
      { key: 'product', label: '품목명', required: true },
      { key: 'qty', label: '택배수량', required: false, defaultValue: '1' },
      { key: 'memo', label: '배송메시지', required: false },
      { key: 'orderNo', label: '주문번호', required: false },
      { key: 'freightType', label: '운임구분', required: false, defaultValue: '신용' }
    ]
  },
  epost: {
    id: 'epost',
    name: '우체국택배 (계약소포)',
    shortName: '우체국택배',
    columns: [
      { key: 'recipient', label: '수취인명', required: true },
      { key: 'phone', label: '수취인전화번호', required: true },
      { key: 'phone2', label: '수취인이동통신', required: false },
      { key: 'zipcode', label: '수취인우편번호', required: false },
      { key: 'address', label: '수취인주소', required: true },
      { key: 'product', label: '내용물', required: true },
      { key: 'qty', label: '수량', required: false, defaultValue: '1' },
      { key: 'memo', label: '배달메시지', required: false },
      { key: 'orderNo', label: '주문번호', required: false }
    ]
  }
};

const FIELD_SYNONYMS = {
  recipient: ['수취인명', '받는분성명', '받는분', '수하인명', '수하인', '수령인', '받는사람', '고객명', '구매자명', '이름', 'recipient', 'name'],
  phone: ['수취인연락처1', '수취인연락처', '받는분전화번호', '받는분연락처', '수하인전화번호', '수하인휴대폰', '휴대폰번호', '휴대폰', '연락처', '전화번호', '안심번호', 'phone', 'mobile'],
  phone2: ['수취인연락처2', '받는분기타연락처', '보조연락처', '추가연락처', '비상연락처', '수하인전화', 'phone2'],
  zipcode: ['우편번호', '받는분우편번호', '수취인우편번호', '배송지우편번호', 'zipcode', 'zip', 'postal'],
  address: ['통합배송지', '배송지', '수취인주소', '받는분주소', '수하인주소', '배송주소', '주소', 'address'],
  product: ['상품명', '품목명', '주문상품명', '노출상품명', '옵션포함상품명', '내용물', '제품명', 'product', 'item'],
  qty: ['수량', '주문수량', '내품수량', '구매수량', '개수', 'qty', 'quantity'],
  memo: ['배송메세지', '배송메시지', '배송메모', '배송요청사항', '배달메시지', '요청사항', 'memo', 'note'],
  orderNo: ['상품주문번호', '주문번호', '고객주문번호', '묶음배송번호', 'orderno', 'order_id', 'orderid']
};

/**
 * Count Hangul syllables & detect replacement chars for encoding scoring.
 */
function scoreDecodedText(text) {
  let hangul = 0;
  let replacement = 0;
  let control = 0;
  const len = Math.min(text.length, 20000);
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) hangul++;
    else if (code === 0xfffd) replacement++;
    else if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) control++;
  }
  return { hangul, replacement, control };
}

/**
 * Automatically detect UTF-8 BOM, UTF-8, or EUC-KR/CP949 from raw bytes.
 * @param {Uint8Array} bytes
 * @param {string} [forcedEncoding='auto'] - 'auto' | 'utf-8' | 'euc-kr'
 * @returns {{ text: string, encoding: string, hadBom: boolean, repairedFromEucKr: boolean, stats: object }}
 */
export function decodeBytesAuto(bytes, forcedEncoding = 'auto') {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const hadBom = u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf;
  const payload = hadBom ? u8.subarray(3) : u8;

  if (forcedEncoding === 'euc-kr') {
    const text = new TextDecoder('euc-kr').decode(payload);
    return { text, encoding: 'euc-kr', hadBom, repairedFromEucKr: true, stats: scoreDecodedText(text) };
  }
  if (forcedEncoding === 'utf-8') {
    const text = new TextDecoder('utf-8').decode(payload);
    return { text, encoding: hadBom ? 'utf-8-bom' : 'utf-8', hadBom, repairedFromEucKr: false, stats: scoreDecodedText(text) };
  }

  if (hadBom) {
    const text = new TextDecoder('utf-8').decode(payload);
    return { text, encoding: 'utf-8-bom', hadBom: true, repairedFromEucKr: false, stats: scoreDecodedText(text) };
  }

  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true }).decode(payload);
    const stats = scoreDecodedText(strictUtf8);
    return { text: strictUtf8, encoding: 'utf-8', hadBom: false, repairedFromEucKr: false, stats };
  } catch {
    // Invalid UTF-8 byte sequence → almost certainly Korean CP949 / EUC-KR
    const eucText = new TextDecoder('euc-kr').decode(payload);
    const stats = scoreDecodedText(eucText);
    return { text: eucText, encoding: 'euc-kr', hadBom: false, repairedFromEucKr: true, stats };
  }
}

/**
 * Detect most likely delimiter from the first few non-empty lines.
 */
export function detectDelimiter(text) {
  const sampleLines = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0)
    .slice(0, 10);

  if (sampleLines.length === 0) return ',';
  const candidates = [',', '\t', ';', '|'];
  let best = ',';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sampleLines.map((line) => {
      let count = 0;
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') inQuotes = !inQuotes;
        else if (ch === delim && !inQuotes) count++;
      }
      return count;
    });
    const first = counts[0];
    if (first === 0) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = consistent * 100 + first;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

/**
 * RFC-4180 compliant delimited text parser (handles quoted commas, escaped quotes, embedded newlines).
 * @param {string} text
 * @param {string} [delimiter]
 * @returns {{ headers: string[], rows: string[][], delimiter: string }}
 */
export function parseDelimited(text, delimiter) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return { headers: [], rows: [], delimiter: delimiter || ',' };

  const delim = delimiter || detectDelimiter(clean);
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"' && field.length === 0) {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(field);
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field);
        records.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field);
        records.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    records.push(row);
  }

  // Drop trailing completely empty rows
  while (records.length > 0 && records[records.length - 1].every((c) => c.trim() === '')) {
    records.pop();
  }

  if (records.length === 0) return { headers: [], rows: [], delimiter: delim };

  // Deduplicate blank/duplicate header names cleanly
  const rawHeaders = records[0].map((h, idx) => (h.trim() || `컬럼_${idx + 1}`));
  const seen = new Map();
  const headers = rawHeaders.map((h) => {
    const count = seen.get(h) || 0;
    seen.set(h, count + 1);
    return count === 0 ? h : `${h}_${count + 1}`;
  });

  const colCount = headers.length;
  const rows = records.slice(1).map((r) => {
    const padded = r.slice(0, colCount);
    while (padded.length < colCount) padded.push('');
    return padded;
  });

  return { headers, rows, delimiter: delim };
}

/**
 * Serialize headers + rows to RFC-4180 CSV with optional Excel-safe UTF-8 BOM.
 */
export function serializeCsv(headers, rows, options = {}) {
  const { delimiter = ',', includeBom = true } = options;
  const escapeCell = (val) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes('"') || str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(delimiter)];
  for (const r of rows) {
    lines.push(headers.map((_, idx) => escapeCell(r[idx] ?? '')).join(delimiter));
  }
  return (includeBom ? '\uFEFF' : '') + lines.join('\r\n');
}

/**
 * Merge multiple parsed tables by header union or intersection.
 * @param {Array<{ name: string, headers: string[], rows: string[][] }>} tables
 * @param {{ mode?: 'union'|'intersection', addSourceCol?: boolean }} [options]
 */
export function mergeTables(tables, options = {}) {
  const { mode = 'union', addSourceCol = true } = options;
  const valid = (tables || []).filter((t) => t && t.headers && t.headers.length > 0);
  if (valid.length === 0) return { headers: [], rows: [] };

  let baseHeaders = [];
  if (mode === 'intersection') {
    const headerSets = valid.slice(1).map((t) => new Set(t.headers));
    baseHeaders = valid[0].headers.filter((h) => headerSets.every((s) => s.has(h)));
    if (baseHeaders.length === 0) {
      // Fallback to union if no common columns
      const seen = new Set();
      for (const t of valid) {
        for (const h of t.headers) {
          if (!seen.has(h)) {
            seen.add(h);
            baseHeaders.push(h);
          }
        }
      }
    }
  } else {
    const seen = new Set();
    for (const t of valid) {
      for (const h of t.headers) {
        if (!seen.has(h)) {
          seen.add(h);
          baseHeaders.push(h);
        }
      }
    }
  }

  const finalHeaders = addSourceCol ? ['_출처파일', ...baseHeaders] : [...baseHeaders];
  const mergedRows = [];

  for (const t of valid) {
    const idxMap = baseHeaders.map((h) => t.headers.indexOf(h));
    for (const r of t.rows) {
      const aligned = idxMap.map((i) => (i >= 0 ? (r[i] ?? '') : ''));
      mergedRows.push(addSourceCol ? [t.name || 'file', ...aligned] : aligned);
    }
  }

  return { headers: finalHeaders, rows: mergedRows };
}

/**
 * Normalize Korean phone numbers (mobile 010, Seoul 02, regional 031-064, safe 050X).
 */
export function normalizeKoreanPhone(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return raw;
  let digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('+82')) {
    digits = '0' + digits.slice(3);
  }
  digits = digits.replace(/\D/g, '');
  if (!digits) return raw;

  // 010 / 011 / 016 / 017 / 018 / 019
  if (/^01[016789]\d{7,8}$/.test(digits)) {
    if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  // Safe numbers 0502~0508 (12 digits or 11 digits)
  if (/^050\d{8,9}$/.test(digits)) {
    if (digits.length === 12) return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
    return `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  // Seoul 02
  if (/^02\d{7,8}$/.test(digits)) {
    if (digits.length === 10) return `02-${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `02-${digits.slice(2, 5)}-${digits.slice(5)}`;
  }
  // Regional 031~064 or 070
  if (/^0(3[1-3]|4[1-4]|5[1-5]|6[1-4]|70)\d{7,8}$/.test(digits)) {
    if (digits.length === 11) return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw;
}

/**
 * Normalize Korean currency strings (e.g. "₩ 39,900원" → "39900").
 */
export function normalizeCurrency(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return raw;
  // Match strings that look like currency/formatted numbers (contains ₩, 원, or comma-grouped digits)
  const currencyPattern = /^([+-]?)\s*[₩\\]?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?\s*(원|KRW)?$/i;
  const m = raw.match(currencyPattern);
  if (!m) return raw;
  const hasMarker = /[₩\\원,]|KRW/i.test(raw);
  if (!hasMarker) return raw;
  const sign = m[1] === '-' ? '-' : '';
  const intPart = m[2].replace(/,/g, '');
  const decPart = m[3] ? `.${m[3]}` : '';
  return `${sign}${intPart}${decPart}`;
}

/**
 * Normalize common Korean date formats into YYYY-MM-DD.
 */
export function normalizeDate(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return raw;

  // YYYY.MM.DD, YYYY/MM/DD, YYYY-MM-DD (optionally with time)
  let m = raw.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})(?:[\sT].*)?$/);
  if (m) {
    const [, y, mo, d] = m;
    if (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) {
      return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }
  // YYYY년 MM월 DD일
  m = raw.match(/^(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
  if (m) {
    const [, y, mo, d] = m;
    if (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) {
      return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }
  // Compact YYYYMMDD (only 1900~2099)
  m = raw.match(/^(19\d{2}|20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/);
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  return raw;
}

/**
 * Deduplicate rows by selected key column indices or names.
 */
export function deduplicateRows(headers, rows, keyCols = [], options = {}) {
  const { keep = 'first', ignoreCase = true, trim = true } = options;
  const colIndices = keyCols
    .map((k) => (typeof k === 'number' ? k : headers.indexOf(k)))
    .filter((i) => i >= 0 && i < headers.length);

  const effectiveIndices = colIndices.length > 0 ? colIndices : headers.map((_, i) => i);
  const makeKey = (row) =>
    effectiveIndices
      .map((i) => {
        let v = String(row[i] ?? '');
        if (trim) v = v.trim();
        if (ignoreCase) v = v.toLowerCase();
        return v;
      })
      .join('\u001F');

  if (keep === 'last') {
    const lastIndex = new Map();
    rows.forEach((r, idx) => lastIndex.set(makeKey(r), idx));
    const kept = rows.filter((r, idx) => lastIndex.get(makeKey(r)) === idx);
    return { rows: kept, removedCount: rows.length - kept.length };
  }

  const seen = new Set();
  const kept = [];
  for (const r of rows) {
    const key = makeKey(r);
    if (!seen.has(key)) {
      seen.add(key);
      kept.push(r);
    }
  }
  return { rows: kept, removedCount: rows.length - kept.length };
}

/**
 * Clean & normalize an entire table with detailed diff counters.
 */
export function cleanTable(headers, rows, options = {}) {
  const {
    trimWhitespace = true,
    removeEmptyRows = true,
    normalizePhones = true,
    normalizeCurrencies = true,
    normalizeDates = true
  } = options;

  let cellsChanged = 0;
  let emptyRowsRemoved = 0;
  const out = [];

  for (const r of rows) {
    const nextRow = headers.map((_, i) => {
      const orig = String(r[i] ?? '');
      let val = orig;
      if (trimWhitespace) val = val.replace(/\s+/g, ' ').trim();
      if (normalizePhones && /^(\+?82|0)\d[\d\s-]{7,13}$/.test(val)) {
        val = normalizeKoreanPhone(val);
      }
      if (normalizeCurrencies) {
        val = normalizeCurrency(val);
      }
      if (normalizeDates) {
        val = normalizeDate(val);
      }
      if (val !== orig) cellsChanged++;
      return val;
    });

    if (removeEmptyRows && nextRow.every((c) => c === '')) {
      emptyRowsRemoved++;
      continue;
    }
    out.push(nextRow);
  }

  return { headers: [...headers], rows: out, stats: { cellsChanged, emptyRowsRemoved } };
}

/**
 * Auto-map source headers to Korean courier upload fields.
 */
export function autoMapCourierColumns(headers, presetKey = 'cj') {
  const preset = COURIER_PRESETS[presetKey] || COURIER_PRESETS.cj;
  const normalizedHeaders = headers.map((h) => ({
    raw: h,
    norm: h.replace(/[\s_()[\]-]/g, '').toLowerCase()
  }));

  const mapping = {};
  const usedHeaders = new Set();

  for (const col of preset.columns) {
    const syns = FIELD_SYNONYMS[col.key] || [];
    let matched = '';
    // Exact normalized match first
    for (const syn of syns) {
      const synNorm = syn.replace(/[\s_()[\]-]/g, '').toLowerCase();
      const hit = normalizedHeaders.find((h) => !usedHeaders.has(h.raw) && h.norm === synNorm);
      if (hit) {
        matched = hit.raw;
        break;
      }
    }
    // Partial contains match second
    if (!matched) {
      for (const syn of syns) {
        const synNorm = syn.replace(/[\s_()[\]-]/g, '').toLowerCase();
        const hit = normalizedHeaders.find((h) => !usedHeaders.has(h.raw) && h.norm.includes(synNorm));
        if (hit) {
          matched = hit.raw;
          break;
        }
      }
    }
    if (matched) usedHeaders.add(matched);
    mapping[col.key] = matched;
  }

  return mapping;
}

/**
 * Convert source order rows into a Korean courier upload CSV table + validation report.
 */
export function convertToCourierFormat(headers, rows, presetKey = 'cj', mapping = {}, defaults = {}) {
  const preset = COURIER_PRESETS[presetKey] || COURIER_PRESETS.cj;
  const outHeaders = preset.columns.map((c) => c.label);
  const outRows = [];
  const warnings = [];

  rows.forEach((r, rowIdx) => {
    const lineNo = rowIdx + 2;
    const mappedRow = preset.columns.map((col) => {
      const srcHeader = mapping[col.key];
      const srcIdx = srcHeader ? headers.indexOf(srcHeader) : -1;
      let val = srcIdx >= 0 ? String(r[srcIdx] ?? '').trim() : '';

      if (!val && defaults[col.key] !== undefined && defaults[col.key] !== '') {
        val = String(defaults[col.key]);
      } else if (!val && col.defaultValue !== undefined) {
        val = col.defaultValue;
      }

      if ((col.key === 'phone' || col.key === 'phone2') && val) {
        val = normalizeKoreanPhone(val);
      }
      if (col.key === 'qty' && val) {
        const num = parseInt(val.replace(/[^\d]/g, ''), 10);
        if (!Number.isNaN(num) && num > 0) val = String(num);
      }
      return val;
    });

    const getOut = (key) => {
      const idx = preset.columns.findIndex((c) => c.key === key);
      return idx >= 0 ? mappedRow[idx] : '';
    };

    if (!getOut('recipient')) warnings.push({ row: lineNo, type: 'missing_recipient', message: `${lineNo}행: 수취인명 누락` });
    if (!getOut('address')) warnings.push({ row: lineNo, type: 'missing_address', message: `${lineNo}행: 배송지 주소 누락` });
    const phone = getOut('phone');
    if (!phone || !/^0\d{1,3}-\d{3,4}-\d{4}$/.test(phone)) {
      warnings.push({ row: lineNo, type: 'invalid_phone', message: `${lineNo}행: 전화번호 형식 확인 필요 (${phone || '빈값'})` });
    }

    outRows.push(mappedRow);
  });

  return {
    preset,
    headers: outHeaders,
    rows: outRows,
    warnings
  };
}

/**
 * Parse numeric cell value robustly (strips ₩, 원, commas, spaces).
 */
export function parseNumericValue(value) {
  const cleaned = String(value ?? '')
    .replace(/[₩\\원,\s%]/g, '')
    .trim();
  if (!cleaned) return NaN;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Group-by pivot aggregator with count, sum, avg, min, max, and share%.
 */
export function pivotAggregate(headers, rows, options = {}) {
  const { groupByCol, valueCol, sortBy = 'sum_desc' } = options;
  const gIdx = typeof groupByCol === 'number' ? groupByCol : headers.indexOf(groupByCol);
  const vIdx = valueCol !== undefined && valueCol !== '' ? (typeof valueCol === 'number' ? valueCol : headers.indexOf(valueCol)) : -1;

  if (gIdx < 0) return { groups: [], totalCount: 0, totalSum: 0 };

  const map = new Map();
  let totalCount = 0;
  let totalSum = 0;

  for (const r of rows) {
    const key = String(r[gIdx] ?? '').trim() || '(빈값)';
    const num = vIdx >= 0 ? parseNumericValue(r[vIdx]) : 1;
    const validNum = Number.isFinite(num) ? num : 0;

    if (!map.has(key)) {
      map.set(key, {
        key,
        count: 0,
        sum: 0,
        min: Infinity,
        max: -Infinity
      });
    }
    const entry = map.get(key);
    entry.count += 1;
    entry.sum += validNum;
    if (validNum < entry.min) entry.min = validNum;
    if (validNum > entry.max) entry.max = validNum;

    totalCount += 1;
    totalSum += validNum;
  }

  const groups = Array.from(map.values()).map((g) => ({
    ...g,
    avg: g.count > 0 ? g.sum / g.count : 0,
    min: g.min === Infinity ? 0 : g.min,
    max: g.max === -Infinity ? 0 : g.max,
    sharePct: totalSum !== 0 ? (g.sum / totalSum) * 100 : (totalCount > 0 ? (g.count / totalCount) * 100 : 0)
  }));

  groups.sort((a, b) => {
    if (sortBy === 'count_desc') return b.count - a.count;
    if (sortBy === 'sum_asc') return a.sum - b.sum;
    if (sortBy === 'key_asc') return a.key.localeCompare(b.key, 'ko');
    return b.sum - a.sum;
  });

  return { groups, totalCount, totalSum };
}

/**
 * Built-in 1-click realistic Korean demo datasets for instant verification.
 */
export const DEMO_PRESETS = {
  orders_merge: {
    label: '스마트스토어+쿠팡 주문서 병합 & 택배 송장 샘플',
    files: [
      {
        name: '스마트스토어_주문내역_20261220.csv',
        encoding: 'utf-8-bom',
        csv: [
          '상품주문번호,채널,수취인명,수취인연락처1,우편번호,통합배송지,상품명,수량,결제금액,배송메세지',
          '202612201001,스마트스토어,김민수,01012345678,06236,서울특별시 강남구 테헤란로 152 12층,프리미엄 무선 버티컬 마우스 (블랙),1,"₩39,900원",문 앞에 놓아주세요',
          '202612201002,스마트스토어,이서연,010-9876-5432,13529,경기도 성남시 분당구 판교역로 235,인체공학 알루미늄 노트북 거치대,2,"₩64,000원",부재시 경비실',
          '202612201002,스마트스토어,이서연,010-9876-5432,13529,경기도 성남시 분당구 판교역로 235,인체공학 알루미늄 노트북 거치대,2,"₩64,000원",부재시 경비실',
          '202612201003,스마트스토어,박지훈,010 5555 8899,48058,부산광역시 해운대구 센텀중앙로 78,USB-C 100W GaN 고속충전기,1,"₩29,800원",배송전 연락바람'
        ].join('\n')
      },
      {
        name: '쿠팡윙_발주서_20261220.csv',
        encoding: 'euc-kr',
        csv: [
          '주문번호,채널,수취인명,수취인연락처1,우편번호,통합배송지,상품명,수량,결제금액,배송메세지',
          'CP-20261220-881,쿠팡윙,최유진,+82 10 3344 7788,04524,서울특별시 중구 세종대로 110,프리미엄 무선 버티컬 마우스 (블랙),1,"39,900원",택배함 보관',
          'CP-20261220-882,쿠팡윙,정우성,050712345678,34126,대전광역시 유성구 대학로 99,USB-C 100W GaN 고속충전기,3,"89,400원",조심히 와주세요',
          'CP-20261220-883,쿠팡윙,한소희,01022223333,41585,,인체공학 알루미늄 노트북 거치대,1,"32,000원",문 앞'
        ].join('\n')
      }
    ]
  },
  bank_cp949: {
    label: '법인카드·은행 거래내역 정제 & 항목별 지출 집계 샘플',
    files: [
      {
        name: '법인카드_이용내역_2026년12월.csv',
        encoding: 'euc-kr',
        csv: [
          '거래일자,구분,가맹점명,결제금액,결제수단,비고',
          '2026.12.02,광고선전비,네이버 검색광고,"₩250,000원",법인카드,12월 키워드 광고',
          '2026/12/05,물류·택배비,CJ대한통운 계약택배,"₩184,500원",자동이체,주간 정산',
          '2026년 12월 08일,소프트웨어구독,Cloudflare & GitHub,"₩42,000원",법인카드,월간 구독',
          '20261211,광고선전비,쿠팡 로켓그로스 광고,"₩310,000원",법인카드,연말 프로모션',
          '2026.12.15,물류·택배비,CJ대한통운 계약택배,"₩215,000원",자동이체,주간 정산',
          '2026.12.18,포장자재,박스포유 택배박스 300매,"₩96,000원",법인카드,소모품'
        ].join('\n')
      }
    ]
  },
  dirty_crm: {
    label: '중복·비정형 고객/거래처 DB 정제 샘플',
    files: [
      {
        name: '거래처_고객DB_원본.csv',
        encoding: 'utf-8',
        csv: [
          '고객명,연락처,가입일,누적구매액,등급',
          '  강하늘  ,01099887766,2026.03.15,"₩1,250,000원",VIP',
          '강하늘,010-9988-7766,2026/03/15,"1,250,000",VIP',
          '윤아름,+82 10-4455-6677,2026년 7월 2일,"₩480,000원",골드',
          '서준호,0212345678,20261109,"₩195,000원",실버',
          '   ,   ,   ,   ,   ',
          '임지연,031 777 8899,2026-12-01,"₩890,000원",VIP'
        ].join('\n')
      }
    ]
  }
};

if (typeof window !== 'undefined') {
  window.KExcelCsvEngine = {
    COURIER_PRESETS,
    DEMO_PRESETS,
    decodeBytesAuto,
    detectDelimiter,
    parseDelimited,
    serializeCsv,
    mergeTables,
    normalizeKoreanPhone,
    normalizeCurrency,
    normalizeDate,
    deduplicateRows,
    cleanTable,
    autoMapCourierColumns,
    convertToCourierFormat,
    parseNumericValue,
    pivotAggregate
  };
}
