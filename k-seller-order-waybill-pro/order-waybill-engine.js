/* K-Seller Order, Waybill & CS Pro v1.0 — Core Engine (100% Browser-Local, Zero Server Upload)
 * Dual-mode UMD-style module: works in Browser (window.OrderWaybillEngine) and Node.js (module.exports)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.OrderWaybillEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // -----------------------------
  // 1. Delimited Text (CSV / TSV) Parser & UTF-8 BOM Exporter
  // -----------------------------
  function detectDelimiter(text) {
    const firstLine = (text || '').replace(/^\uFEFF/, '').split(/\r?\n/).find(l => l.trim().length > 0) || '';
    const tabCount = (firstLine.match(/\t/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    if (tabCount > 0 && tabCount >= commaCount) return '\t';
    return ',';
  }

  function parseDelimited(rawText, forcedDelimiter) {
    const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!text) return { delimiter: ',', headers: [], rows: [] };
    const delimiter = forcedDelimiter || detectDelimiter(text);
    const rows = [];
    let currentRow = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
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
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          currentRow.push(field.trim());
          field = '';
        } else if (ch === '\r' && next === '\n') {
          currentRow.push(field.trim());
          rows.push(currentRow);
          currentRow = [];
          field = '';
          i++;
        } else if (ch === '\n' || ch === '\r') {
          currentRow.push(field.trim());
          rows.push(currentRow);
          currentRow = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || currentRow.length > 0) {
      currentRow.push(field.trim());
      rows.push(currentRow);
    }

    const nonEmpty = rows.filter(r => r.some(cell => cell !== ''));
    if (nonEmpty.length === 0) return { delimiter, headers: [], rows: [] };
    const headers = nonEmpty[0];
    const dataRows = nonEmpty.slice(1).map(r => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = r[idx] !== undefined ? r[idx] : '';
      });
      return obj;
    });
    return { delimiter, headers, rows: dataRows };
  }

  function csvEscape(val) {
    const s = val === null || val === undefined ? '' : String(val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function toCsvWithBom(headers, rowArrays) {
    const lines = [headers.map(csvEscape).join(',')];
    for (const row of rowArrays) {
      lines.push(row.map(csvEscape).join(','));
    }
    return '\uFEFF' + lines.join('\r\n');
  }

  // -----------------------------
  // 2. Phone, Zip & Remote-Island Normalization
  // -----------------------------
  function normalizePhone(raw) {
    const digits = String(raw || '').replace(/[^0-9]/g, '');
    if (!digits) return { formatted: '', digits: '', valid: false, isSafeNumber: false };
    const isSafeNumber = /^050[0-9]/.test(digits);
    let formatted = digits;
    if (isSafeNumber && digits.length === 12) {
      formatted = `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
    } else if (isSafeNumber && digits.length === 11) {
      formatted = `${digits.slice(0, 4)}-${digits.slice(4, 7)}-${digits.slice(7)}`;
    } else if (digits.length === 11 && /^01[016789]/.test(digits)) {
      formatted = `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
    } else if (digits.length === 10 && digits.startsWith('02')) {
      formatted = `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6)}`;
    } else if (digits.length === 9 && digits.startsWith('02')) {
      formatted = `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
    } else if (digits.length === 10) {
      formatted = `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    } else if (digits.length === 8 && /^(15|16|18)/.test(digits)) {
      formatted = `${digits.slice(0, 4)}-${digits.slice(4)}`;
    }
    const valid = digits.length >= 9 && digits.length <= 12;
    return { formatted, digits, valid, isSafeNumber };
  }

  function normalizeZip(raw) {
    const digits = String(raw || '').replace(/[^0-9]/g, '');
    return digits.length >= 5 ? digits.slice(0, 5) : digits;
  }

  const ISLAND_KEYWORDS = [
    '울릉', '백령', '연평', '대청면', '소청', '덕적', '자월', '영흥',
    '신안군', '흑산', '비금', '도초', '임자', '증도', '자은', '암태', '안좌', '팔금', '하의', '신의', '장산', '압해',
    '추자', '우도면', '가파', '마라', '비양', '거문도', '청산면', '노화읍', '보길면', '소안면', '금일읍', '조도면',
    '욕지면', '한산면', '사량면', '위도면', '어청도', '선유도', '고군산'
  ];

  function detectRemoteZone(zipRaw, addressRaw, jejuFee = 3000, islandFee = 5000) {
    const zipStr = normalizeZip(zipRaw);
    const zipNum = zipStr.length === 5 ? parseInt(zipStr, 10) : NaN;
    const addr = String(addressRaw || '');

    // Jeju island zip range: 63000 ~ 63644 (Chuza/Udo are sub-islands with higher surcharge)
    if (/추자|우도면|가파|마라|비양/.test(addr)) {
      return { zone: 'island', label: '제주 도서산간', surcharge: islandFee };
    }
    if ((!isNaN(zipNum) && zipNum >= 63000 && zipNum <= 63644) || /제주/.test(addr)) {
      return { zone: 'jeju', label: '제주권', surcharge: jejuFee };
    }

    // Major remote island zip ranges: Ulleungdo (40200-40240), Ongjin (23100-23136), Shinan (58800-58866), Wando islands (59100-59170 partial)
    if (
      (!isNaN(zipNum) && zipNum >= 40200 && zipNum <= 40240) ||
      (!isNaN(zipNum) && zipNum >= 23100 && zipNum <= 23136) ||
      (!isNaN(zipNum) && zipNum >= 58800 && zipNum <= 58866) ||
      ISLAND_KEYWORDS.some(k => addr.includes(k))
    ) {
      return { zone: 'island', label: '도서산간', surcharge: islandFee };
    }

    return { zone: 'normal', label: '일반', surcharge: 0 };
  }

  // -----------------------------
  // 3. Multi-Channel Column Auto-Mapper
  // -----------------------------
  const HEADER_ALIASES = {
    orderId: ['상품주문번호', '주문번호', '묶음배송번호', '결제번호', '주문코드', 'orderid', 'order_id', '고객주문번호'],
    bundleId: ['묶음배송번호', '배송묶음번호', '장바구니번호'],
    channel: ['판매채널', '쇼핑몰', '마켓', '채널', '유입경로', 'channel'],
    receiver: ['수취인명', '수령인이름', '수령인', '받는사람', '받는분', '받는분성명', '수하인명', 'receiver'],
    phone1: ['수취인연락처1', '수령인 전화번호', '수령인전화번호', '받는분전화번호', '수하인핸드폰', '핸드폰', '휴대폰', '안심번호', '연락처', '전화번호1', 'phone'],
    phone2: ['수취인연락처2', '받는분기타연락처', '추가연락처', '전화번호2', '수하인전화번호', '전화번호'],
    zip: ['우편번호', '수취인우편번호', '배송지 우편번호', '받는분우편번호', 'zip', 'zipcode'],
    address: ['통합배송지', '배송지 주소', '수취인주소', '배송지', '받는분주소', '주소', '기본배송지', 'address'],
    addressDetail: ['상세배송지', '상세주소', '배송지상세'],
    productName: ['상품명', '노출상품명', '등록상품명', '품목명', '주문상품명', 'product'],
    option: ['옵션정보', '등록옵션명', '옵션명', '선택옵션', '옵션', 'option'],
    qty: ['수량', '구매수량', '주문수량', 'qty', 'quantity'],
    memo: ['배송메세지', '배송메시지', '배송요청사항', '배송메모', '요청사항', 'memo'],
    amount: ['상품별 총 주문금액', '결제금액', '결제액', '상품가격', '정산예정금액', '주문금액', 'amount']
  };

  function detectChannelFromHeaders(headers) {
    const joined = headers.join('|');
    if (joined.includes('상품주문번호') && (joined.includes('통합배송지') || joined.includes('수취인연락처1'))) {
      return '스마트스토어';
    }
    if (joined.includes('묶음배송번호') || joined.includes('노출상품명') || joined.includes('수령인이름')) {
      return '쿠팡';
    }
    if (joined.includes('장바구니번호') && joined.includes('수취인')) {
      return 'G마켓/옥션';
    }
    if (joined.includes('배송번호') && joined.includes('옵션')) {
      return '11번가';
    }
    if (joined.includes('주문코드') || joined.includes('수령인 휴대전화')) {
      return '카페24';
    }
    return '직접/멀티채널';
  }

  function autoMapHeaders(headers) {
    const map = {};
    const normHeaders = headers.map(h => ({ raw: h, norm: h.replace(/\s+/g, '').toLowerCase() }));
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      let found = '';
      // Exact normalized match first
      for (const alias of aliases) {
        const aliasNorm = alias.replace(/\s+/g, '').toLowerCase();
        const hit = normHeaders.find(h => h.norm === aliasNorm);
        if (hit) {
          found = hit.raw;
          break;
        }
      }
      // Partial match fallback
      if (!found) {
        for (const alias of aliases) {
          const aliasNorm = alias.replace(/\s+/g, '').toLowerCase();
          const hit = normHeaders.find(h => h.norm.includes(aliasNorm));
          if (hit) {
            found = hit.raw;
            break;
          }
        }
      }
      map[field] = found;
    }
    return map;
  }

  function parseNumberSafe(val, fallback = 0) {
    const cleaned = String(val === undefined || val === null ? '' : val).replace(/[^0-9.-]/g, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalizeOrders(rawRows, headers, options = {}) {
    const colMap = Object.assign(autoMapHeaders(headers), options.columnMap || {});
    const defaultChannel = options.defaultChannel || detectChannelFromHeaders(headers);
    const jejuFee = options.jejuFee !== undefined ? options.jejuFee : 3000;
    const islandFee = options.islandFee !== undefined ? options.islandFee : 5000;

    const seenOrderIds = new Set();
    const normalized = [];

    rawRows.forEach((row, idx) => {
      const orderId = String(row[colMap.orderId] || `ORD-${idx + 1}`).trim();
      const bundleId = colMap.bundleId ? String(row[colMap.bundleId] || '').trim() : '';
      const channel = (colMap.channel && row[colMap.channel]) ? String(row[colMap.channel]).trim() : defaultChannel;
      const receiver = String(row[colMap.receiver] || '').trim();
      const p1 = normalizePhone(row[colMap.phone1] || '');
      const p2 = normalizePhone(row[colMap.phone2] || '');
      const phone1 = p1.formatted || p2.formatted;
      const phone1Digits = p1.digits || p2.digits;
      const phone2 = p1.formatted && p2.formatted && p2.formatted !== p1.formatted ? p2.formatted : '';
      const zip = normalizeZip(row[colMap.zip] || '');
      const baseAddr = String(row[colMap.address] || '').trim();
      const detailAddr = colMap.addressDetail ? String(row[colMap.addressDetail] || '').trim() : '';
      const address = detailAddr && !baseAddr.includes(detailAddr) ? `${baseAddr} ${detailAddr}`.trim() : baseAddr;
      const productName = String(row[colMap.productName] || '').trim();
      const option = String(row[colMap.option] || '').trim();
      const qty = Math.max(1, Math.round(parseNumberSafe(row[colMap.qty], 1)));
      const memo = String(row[colMap.memo] || '').trim();
      const amount = Math.max(0, Math.round(parseNumberSafe(row[colMap.amount], 0)));
      const zoneInfo = detectRemoteZone(zip, address, jejuFee, islandFee);

      const warnings = [];
      if (!receiver) warnings.push('수취인 누락');
      if (!phone1 || !(p1.valid || p2.valid)) warnings.push('연락처 확인필요');
      if (!address) warnings.push('주소 누락');
      if (zoneInfo.zone !== 'normal') warnings.push(`${zoneInfo.label}(+${zoneInfo.surcharge.toLocaleString()}원)`);
      if (seenOrderIds.has(orderId)) warnings.push('중복 주문번호');
      seenOrderIds.add(orderId);

      normalized.push({
        rowIndex: idx + 1,
        orderId,
        bundleId,
        channel,
        receiver,
        phone1,
        phone1Digits,
        phone2,
        isSafeNumber: p1.isSafeNumber,
        zip,
        address,
        productName,
        option,
        qty,
        memo,
        amount,
        zone: zoneInfo.zone,
        zoneLabel: zoneInfo.label,
        surcharge: zoneInfo.surcharge,
        warnings
      });
    });

    return { channelDetected: defaultChannel, columnMap: colMap, orders: normalized };
  }

  // -----------------------------
  // 4. Auto-Bundling (합포장) & Summary
  // -----------------------------
  function bundleOrders(orders, enableBundling = true) {
    if (!enableBundling) {
      return orders.map(o => ({
        ...o,
        orderIds: [o.orderId],
        channels: [o.channel],
        itemSummary: o.option ? `${o.productName} [${o.option}] x${o.qty}` : `${o.productName} x${o.qty}`,
        totalQty: o.qty,
        totalAmount: o.amount,
        bundledCount: 1,
        isBundled: false
      }));
    }

    const groups = new Map();
    for (const o of orders) {
      const addrKey = o.address.replace(/\s+/g, '').toLowerCase();
      const key = `${o.receiver.replace(/\s+/g, '')}|${o.phone1Digits}|${addrKey}`;
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(o);
    }

    const shipments = [];
    for (const items of groups.values()) {
      const first = items[0];
      const itemParts = items.map(it =>
        it.option ? `${it.productName} [${it.option}] x${it.qty}` : `${it.productName} x${it.qty}`
      );
      const totalQty = items.reduce((s, it) => s + it.qty, 0);
      const totalAmount = items.reduce((s, it) => s + it.amount, 0);
      const memos = Array.from(new Set(items.map(it => it.memo).filter(Boolean))).join(' / ');
      const warnings = Array.from(new Set(items.flatMap(it => it.warnings)));
      if (items.length > 1) warnings.unshift(`합포장(${items.length}건)`);

      shipments.push({
        ...first,
        orderIds: items.map(it => it.orderId),
        orderId: items.map(it => it.orderId).join(' / '),
        channels: Array.from(new Set(items.map(it => it.channel))),
        itemSummary: itemParts.join(' / '),
        totalQty,
        totalAmount,
        memo: memos,
        bundledCount: items.length,
        isBundled: items.length > 1,
        warnings
      });
    }
    return shipments;
  }

  function summarizeShipments(rawOrders, shipments) {
    const totalRawOrders = rawOrders.length;
    const totalShipments = shipments.length;
    const savedBoxes = Math.max(0, totalRawOrders - totalShipments);
    const totalQty = shipments.reduce((s, x) => s + x.totalQty, 0);
    const jejuCount = shipments.filter(x => x.zone === 'jeju').length;
    const islandCount = shipments.filter(x => x.zone === 'island').length;
    const extraShippingTotal = shipments.reduce((s, x) => s + x.surcharge, 0);
    const warningCount = shipments.filter(x => x.warnings.some(w => !w.startsWith('합포장'))).length;
    return {
      totalRawOrders,
      totalShipments,
      savedBoxes,
      totalQty,
      jejuCount,
      islandCount,
      extraShippingTotal,
      warningCount
    };
  }

  // -----------------------------
  // 5. Courier Export Presets (6 Templates)
  // -----------------------------
  const COURIER_PRESETS = {
    cj: {
      name: 'CJ대한통운 (CNPlus)',
      headers: ['받는분성명', '받는분전화번호', '받는분기타연락처', '받는분우편번호', '받는분주소', '품목명', '수량', '배송메세지1', '고객주문번호', '운임구분'],
      mapRow: s => [s.receiver, s.phone1, s.phone2, s.zip, s.address, s.itemSummary, s.totalQty, s.memo, s.orderId, '신용']
    },
    epost: {
      name: '우체국택배 (계약소포)',
      headers: ['수취인명', '우편번호', '주소', '전화번호', '이동통신', '상품명', '수량', '배송시요청사항', '주문번호'],
      mapRow: s => [s.receiver, s.zip, s.address, s.phone2, s.phone1, s.itemSummary, s.totalQty, s.memo, s.orderId]
    },
    hanjin: {
      name: '한진택배 (N-Focus)',
      headers: ['수하인명', '수하인전화번호', '수하인핸드폰', '우편번호', '수하인주소', '품목명', '수량', '배송메세지', '주문번호'],
      mapRow: s => [s.receiver, s.phone2, s.phone1, s.zip, s.address, s.itemSummary, s.totalQty, s.memo, s.orderId]
    },
    logen: {
      name: '로젠택배 (iLogen)',
      headers: ['수하인명', '우편번호', '주소', '전화', '핸드폰', '품목명', '수량', '배송메세지', '고객주문번호'],
      mapRow: s => [s.receiver, s.zip, s.address, s.phone2, s.phone1, s.itemSummary, s.totalQty, s.memo, s.orderId]
    },
    lotte: {
      name: '롯데택배',
      headers: ['받는사람', '전화번호1', '전화번호2', '우편번호', '주소', '상품명', '수량', '배송메시지', '주문번호'],
      mapRow: s => [s.receiver, s.phone1, s.phone2, s.zip, s.address, s.itemSummary, s.totalQty, s.memo, s.orderId]
    },
    purchase: {
      name: '위탁·공급처 발주서 표준',
      headers: ['주문번호', '판매채널', '수취인명', '연락처', '우편번호', '배송지주소', '상품명/옵션', '수량', '배송메세지', '도서산간구분'],
      mapRow: s => [s.orderId, s.channels.join('/'), s.receiver, s.phone1, s.zip, s.address, s.itemSummary, s.totalQty, s.memo, s.zoneLabel]
    }
  };

  function exportCourierCsv(shipments, presetKey = 'cj') {
    const preset = COURIER_PRESETS[presetKey] || COURIER_PRESETS.cj;
    const rows = shipments.map(preset.mapRow);
    return toCsvWithBom(preset.headers, rows);
  }

  // -----------------------------
  // 6. Tracking Number Reverse Matcher (송장번호 역매칭)
  // -----------------------------
  function matchTrackingNumbers(rawOrders, trackingText, defaultCourierName = 'CJ대한통운') {
    const parsed = parseDelimited(trackingText);
    const headers = parsed.headers;
    const findCol = (aliases) => {
      const normH = headers.map(h => ({ raw: h, norm: h.replace(/\s+/g, '').toLowerCase() }));
      for (const a of aliases) {
        const an = a.replace(/\s+/g, '').toLowerCase();
        const hit = normH.find(h => h.norm === an || h.norm.includes(an));
        if (hit) return hit.raw;
      }
      return '';
    };

    const colTrack = findCol(['운송장번호', '송장번호', '등기번호', 'tracking', 'waybill']);
    const colOrder = findCol(['고객주문번호', '상품주문번호', '주문번호', 'orderid']);
    const colRecv = findCol(['받는분성명', '받는분', '수취인명', '수하인명', '받는사람', '수령인']);
    const colPhone = findCol(['받는분전화번호', '수하인핸드폰', '이동통신', '연락처', '핸드폰', '전화번호']);
    const colCourier = findCol(['택배사', '배송사', 'courier']);

    // Build lookup indexes from tracking rows
    const byOrderId = new Map();
    const byReceiverPhone = new Map();
    const byReceiverOnly = new Map();

    const trackingRows = parsed.rows.map(r => {
      const trackingNo = String(r[colTrack] || '').replace(/[^0-9A-Za-z-]/g, '').trim();
      const orderRefRaw = colOrder ? String(r[colOrder] || '').trim() : '';
      const orderRefs = orderRefRaw ? orderRefRaw.split(/[\/,;]+/).map(s => s.trim()).filter(Boolean) : [];
      const receiver = colRecv ? String(r[colRecv] || '').replace(/\s+/g, '') : '';
      const phoneDigits = colPhone ? normalizePhone(r[colPhone]).digits : '';
      const courier = (colCourier && r[colCourier]) ? String(r[colCourier]).trim() : defaultCourierName;
      return { trackingNo, orderRefs, receiver, phoneDigits, courier };
    }).filter(t => t.trackingNo);

    for (const t of trackingRows) {
      for (const ref of t.orderRefs) {
        byOrderId.set(ref, t);
      }
      if (t.receiver && t.phoneDigits) {
        byReceiverPhone.set(`${t.receiver}|${t.phoneDigits}`, t);
        if (t.phoneDigits.length >= 4) {
          byReceiverPhone.set(`${t.receiver}|${t.phoneDigits.slice(-4)}`, t);
        }
      }
      if (t.receiver) {
        if (!byReceiverOnly.has(t.receiver)) byReceiverOnly.set(t.receiver, []);
        byReceiverOnly.get(t.receiver).push(t);
      }
    }

    const matched = [];
    const unmatched = [];

    for (const o of rawOrders) {
      let hit = null;
      let matchType = '';

      if (byOrderId.has(o.orderId)) {
        hit = byOrderId.get(o.orderId);
        matchType = '주문번호 일치';
      } else {
        const rKey = o.receiver.replace(/\s+/g, '');
        if (rKey && o.phone1Digits && byReceiverPhone.has(`${rKey}|${o.phone1Digits}`)) {
          hit = byReceiverPhone.get(`${rKey}|${o.phone1Digits}`);
          matchType = '수취인+연락처 일치';
        } else if (rKey && o.phone1Digits.length >= 4 && byReceiverPhone.has(`${rKey}|${o.phone1Digits.slice(-4)}`)) {
          hit = byReceiverPhone.get(`${rKey}|${o.phone1Digits.slice(-4)}`);
          matchType = '수취인+뒷4자리 일치';
        } else if (rKey && byReceiverOnly.has(rKey) && byReceiverOnly.get(rKey).length === 1) {
          hit = byReceiverOnly.get(rKey)[0];
          matchType = '수취인 단독일치(검토권장)';
        }
      }

      if (hit) {
        matched.push({
          ...o,
          courier: hit.courier,
          trackingNo: hit.trackingNo,
          matchType
        });
      } else {
        unmatched.push(o);
      }
    }

    return {
      totalOrders: rawOrders.length,
      trackingRowCount: trackingRows.length,
      matchedCount: matched.length,
      unmatchedCount: unmatched.length,
      matchRate: rawOrders.length > 0 ? Math.round((matched.length / rawOrders.length) * 1000) / 10 : 0,
      matched,
      unmatched
    };
  }

  function exportMarketDispatchCsv(matchedRows, market = 'smartstore') {
    if (market === 'coupang') {
      const headers = ['묶음배송번호', '주문번호', '택배사', '운송장번호', '수취인이름', '상품명'];
      const rows = matchedRows.map(r => [r.bundleId || r.orderId, r.orderId, r.courier, r.trackingNo, r.receiver, r.productName]);
      return toCsvWithBom(headers, rows);
    }
    // SmartStore bulk dispatch format
    const headers = ['상품주문번호', '배송방법', '택배사', '송장번호', '수취인명', '상품명'];
    const rows = matchedRows.map(r => [r.orderId, '택배,등기,소포', r.courier, r.trackingNo, r.receiver, r.productName]);
    return toCsvWithBom(headers, rows);
  }

  // -----------------------------
  // 7. Return / Exchange / Cancel Net Loss & Refund Calculator
  // -----------------------------
  function calculateReturnImpact(params) {
    const salePrice = Math.max(0, parseNumberSafe(params.salePrice, 29900));
    const productCost = Math.max(0, parseNumberSafe(params.productCost, 12000));
    const marketFeeRate = Math.max(0, Math.min(40, parseNumberSafe(params.marketFeeRate, 5.85))) / 100;
    const isFreeShipping = Boolean(params.isFreeShipping);
    const buyerPaidInitialShipping = isFreeShipping ? 0 : Math.max(0, parseNumberSafe(params.buyerPaidInitialShipping, 3000));
    const sellerRealShipOutCost = Math.max(0, parseNumberSafe(params.sellerRealShipOutCost, 2800));
    const sellerRealReturnCost = Math.max(0, parseNumberSafe(params.sellerRealReturnCost, 3000));
    const buyerChargedReturnFee = Math.max(0, parseNumberSafe(params.buyerChargedReturnFee, isFreeShipping ? 6000 : 3000));
    const zoneExtraShip = Math.max(0, parseNumberSafe(params.zoneExtraShip, 0));
    const reason = params.reason || 'buyer_remorse'; // 'buyer_remorse' | 'seller_fault'
    const isResellable = params.isResellable !== false;
    const repackagingCost = Math.max(0, parseNumberSafe(params.repackagingCost, 500));

    const totalPaidByBuyer = salePrice + buyerPaidInitialShipping;
    let shippingDeductedFromBuyer = 0;

    if (reason === 'buyer_remorse') {
      shippingDeductedFromBuyer = buyerChargedReturnFee + (zoneExtraShip * (isFreeShipping ? 2 : 1));
    } else {
      // Seller fault: full refund including initial shipping paid by buyer
      shippingDeductedFromBuyer = 0;
    }

    const customerRefund = Math.max(0, totalPaidByBuyer - shippingDeductedFromBuyer);
    const totalSellerLogisticsCost = sellerRealShipOutCost + sellerRealReturnCost + (zoneExtraShip * 2);
    const recoveredShippingFromBuyer = reason === 'buyer_remorse'
      ? (isFreeShipping ? shippingDeductedFromBuyer : buyerPaidInitialShipping + shippingDeductedFromBuyer)
      : 0;

    const netLogisticsLoss = totalSellerLogisticsCost - recoveredShippingFromBuyer;
    const inventoryLoss = isResellable ? repackagingCost : productCost;
    const marketFeeRefunded = Math.round(salePrice * marketFeeRate);
    // Net seller profit/loss from this cancelled/returned order (negative = loss)
    const sellerNetImpact = -(netLogisticsLoss + inventoryLoss);

    return {
      totalPaidByBuyer,
      shippingDeductedFromBuyer,
      customerRefund,
      totalSellerLogisticsCost,
      recoveredShippingFromBuyer,
      netLogisticsLoss,
      inventoryLoss,
      marketFeeRefunded,
      sellerNetImpact,
      verdict: sellerNetImpact >= 0
        ? '배송비 차감으로 물류 손실 방어 완료'
        : (Math.abs(sellerNetImpact) >= productCost
          ? '고손실 반품 — 재판매 불가/판매자 귀책으로 원가 수준 손실 발생'
          : '소액 물류/재포장 손실 발생 — 반품비 설정 점검 권장')
    };
  }

  // -----------------------------
  // 8. K-Seller CS Macro Studio (12 Scenarios x 3 Tones)
  // -----------------------------
  const CS_TEMPLATES = [
    {
      id: 'delay',
      category: '배송지연',
      title: '주문 폭주 · 출고 지연 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}] 상품에 많은 성원을 보내주셔서 감사드립니다. 현재 주문량 급증으로 인해 출고가 다소 지연되고 있으며, {예상출고일} 중 안전하게 출고될 예정입니다. 기다려주시는 만큼 꼼꼼히 검수하여 보내드리겠습니다. 너른 양해 부탁드립니다.',
        friendly: '안녕하세요 {고객명}님! {스토어명}입니다 :) 주문해주신 [{상품명}]이 인기가 많아 출고가 살짝 늦어지고 있어요. {예상출고일}에 꼭 발송해드릴 예정이며, 출고 즉시 송장번호 안내드리겠습니다. 조금만 기다려주시면 정성껏 보내드릴게요!',
        official: '[{스토어명} 출고 지연 안내]\n수취인: {고객명}님 / 주문번호: {주문번호}\n상품명: {상품명}\n안내사항: 물류 출고량 증가로 인해 {예상출고일} 순차 출고 예정입니다. 불편을 드려 죄송합니다.'
      }
    },
    {
      id: 'soldout',
      category: '품절/재입고',
      title: '일시 품절 · 재입고/취소 선택 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}] 상품이 갑작스러운 주문 집중으로 일시 품절되었습니다. 재입고 후 {예상출고일} 발송 가능하며, 대기가 어려우실 경우 즉시 취소/환불 도와드리겠습니다. 원하시는 처리 방향을 회신해주시면 신속히 조치하겠습니다. 불편을 드려 진심으로 죄송합니다.',
        friendly: '안녕하세요 {고객명}님, {스토어명}입니다. 정말 죄송하게도 주문하신 [{상품명}]이 방금 품절되었어요 ㅠㅠ {예상출고일} 재입고 예정인데, 기다려주실지 아니면 바로 취소 도와드릴지 편하게 말씀 부탁드립니다!',
        official: '[{스토어명} 품절 안내]\n주문번호: {주문번호} / 상품명: {상품명}\n재입고 예정일: {예상출고일}\n대기 또는 주문 취소 여부를 회신해주시면 즉시 처리해 드리겠습니다.'
      }
    },
    {
      id: 'jeju_extra',
      category: '도서산간',
      title: '제주 · 도서산간 추가배송비 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}] 배송지가 제주/도서산간 지역으로 확인되어 추가배송비 {추가배송비}원이 발생합니다. 추가배송비 결제(또는 입금) 확인 후 즉시 출고 도와드리겠습니다. 확인 부탁드립니다. 감사합니다.',
        friendly: '안녕하세요 {고객명}님! {스토어명}입니다 :) 배송지가 제주/도서산간 지역으로 확인되어 택배사 추가운임 {추가배송비}원이 발생해요. 안내드린 추가배송비 확인해주시면 바로 빠르게 발송해드리겠습니다!',
        official: '[{스토어명} 도서산간 추가운임 안내]\n주문번호: {주문번호} / 수취인: {고객명}님\n추가배송비: {추가배송비}원\n추가운임 확인 후 당일/익일 출고 처리됩니다.'
      }
    },
    {
      id: 'return_remorse',
      category: '반품/교환',
      title: '단순변심 반품 접수 및 배송비 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 요청하신 [{상품명}] 반품 접수 확인되었습니다. 단순변심 반품의 경우 왕복/편도 반품배송비 {반품배송비}원이 발생하며, 상품 수거 및 검수 완료 후 환불 처리됩니다. 처음 받으신 구성품 그대로 포장해 문 앞에 놓아주시면 {택배사} 기사님께서 수거 방문 예정입니다.',
        friendly: '안녕하세요 {고객명}님, {스토어명}입니다. [{상품명}] 반품 접수 잘 확인했어요! 단순변심 반품이라 배송비 {반품배송비}원이 차감/결제되며, 받으신 상태로 포장해 문 앞에 두시면 {택배사} 기사님이 수거해 가실 거예요. 입고 확인 후 빠르게 환불 도와드릴게요!',
        official: '[{스토어명} 반품 접수 안내]\n주문번호: {주문번호} / 상품명: {상품명}\n반품사유: 단순변심 / 반품배송비: {반품배송비}원\n회수택배사: {택배사} (상품 훼손·사용 흔적 시 반품 불가)'
      }
    },
    {
      id: 'defect_apology',
      category: '불량/오배송',
      title: '파손 · 불량 · 오배송 사과 및 즉시 재발송',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. 먼저 [{상품명}] 수령 과정에서 불편을 드려 진심으로 사과드립니다. 확인 즉시 판매자 부담으로 새 상품을 {예상출고일} 우선 재발송해 드리겠습니다. 기존 상품은 {택배사} 회수 접수해 드렸으니 번거로우시겠지만 문 앞에 두시면 수거 진행됩니다. 다시 한번 죄송합니다.',
        friendly: '안녕하세요 {고객명}님, {스토어명}입니다. 기대하고 기다리셨을 텐데 불편을 드려 정말 죄송해요 ㅠㅠ 확인하자마자 새 상품으로 {예상출고일} 바로 재발송 준비했습니다! 비용은 모두 저희가 부담하며, 기존 상품은 문 앞에 두시면 {택배사}에서 회수해 갈 예정입니다.',
        official: '[{스토어명} 오배송/불량 처리 안내]\n주문번호: {주문번호} / 상품명: {상품명}\n처리내용: 판매자 귀책 무료 교환/재발송 ({예상출고일} 출고 예정, 회수택배사: {택배사})'
      }
    },
    {
      id: 'tracking_info',
      category: '배송조회',
      title: '출고 완료 및 송장번호 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}]이 정상 출고되었습니다.\n- 택배사: {택배사}\n- 송장번호: {송장번호}\n집화 처리 후 오늘 저녁부터 실시간 배송 조회가 가능합니다. 감사합니다.',
        friendly: '안녕하세요 {고객명}님! 기다리시던 [{상품명}]이 오늘 출발했어요 :) {택배사} 송장번호 [{송장번호}]이며, 저녁 늦게부터 배송 흐름이 조회될 거예요. 안전하게 도착하길 바랍니다!',
        official: '[{스토어명} 발송 완료]\n주문번호: {주문번호} / 상품명: {상품명}\n택배사: {택배사} / 송장번호: {송장번호}'
      }
    },
    {
      id: 'addr_change_ok',
      category: '주소변경',
      title: '배송지 변경 완료 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 요청하신 [{상품명}] 배송지 변경이 정상 반영되었습니다. 변경된 주소로 안전하게 출고해 드리겠습니다. 감사합니다.',
        friendly: '안녕하세요 {고객명}님! 요청하신 주소 변경 깔끔하게 반영 완료했습니다 :) 새 주소로 안전하게 보내드릴게요!',
        official: '[{스토어명} 배송지 변경 완료]\n주문번호: {주문번호} / 수취인: {고객명}님\n요청하신 배송지로 변경 반영되었습니다.'
      }
    },
    {
      id: 'addr_change_closed',
      category: '주소변경',
      title: '출고 마감 후 배송지 변경 불가 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}]은 이미 송장 출력 및 택배사 집화가 완료되어 주소지 변경이 어렵습니다. ({택배사} / {송장번호}) 번거로우시겠지만 해당 택배사 고객센터 또는 담당 기사님께 배송지 변경/반송 요청 부탁드립니다.',
        friendly: '안녕하세요 {고객명}님, {스토어명}입니다. 아쉽게도 [{상품명}]이 이미 포장되어 택배사로 넘어가버렸어요 ㅠㅠ ({택배사} {송장번호}) 택배사 앱이나 기사님께 연락하시면 주소 변경 안내를 받으실 수 있습니다!',
        official: '[{스토어명} 배송지 변경 불가 안내]\n주문번호: {주문번호} / 송장번호: {택배사} {송장번호}\n이미 출고 마감되어 당사 수정이 불가하오니 택배사 고객센터로 문의 부탁드립니다.'
      }
    },
    {
      id: 'bundle_notice',
      category: '합포장/분리배송',
      title: '동일 수취인 합포장(또는 분리출고) 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 주문하신 [{상품명}] 외 주문 건은 빠르고 안전한 배송을 위해 합포장(또는 부피로 인한 분리출고)으로 발송되었습니다. 송장번호 [{택배사} {송장번호}]로 확인 가능하며, 누락 없이 검수하여 발송했습니다.',
        friendly: '안녕하세요 {고객명}님! 주문해주신 [{상품명}] 꼼꼼히 챙겨서 합포장으로 한 번에 보내드렸어요 :) 송장번호는 {택배사} [{송장번호}]입니다!',
        official: '[{스토어명} 포장/출고 안내]\n주문번호: {주문번호} / 택배사: {택배사} / 송장번호: {송장번호}\n주문 건 합포장 출고 완료되었습니다.'
      }
    },
    {
      id: 'review_thanks',
      category: '리뷰응대',
      title: '포토리뷰 · 구매확정 감사 답글',
      tones: {
        polite: '{고객명}님, 소중한 구매와 정성스러운 리뷰 진심으로 감사드립니다. [{상품명}]이 만족스러우셨다니 저희 {스토어명}에도 큰 힘이 됩니다. 앞으로도 더 좋은 품질과 빠른 배송으로 보답하겠습니다. 늘 건강하고 행복한 하루 보내세요!',
        friendly: '{고객명}님! 정성 가득한 리뷰 정말 감사합니다 :) [{상품명}] 예쁘게/유용하게 잘 사용하시길 바랄게요! 다음에 또 놀러오시면 더 좋은 상품으로 반갑게 맞이할게요♡',
        official: '안녕하세요, {스토어명}입니다. [{상품명}] 구매 및 소중한 후기 감사드립니다. 더 나은 상품과 서비스로 보답하겠습니다.'
      }
    },
    {
      id: 'cancel_already_shipped',
      category: '취소거절',
      title: '이미 출고된 주문 취소 요청 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 취소 요청하신 [{상품명}]은 요청 시점 이전에 이미 {택배사}({송장번호})로 출고가 완료되어 즉시 취소가 어렵습니다. 상품 수령 후 반품 접수해주시면 신속히 환불 도와드리겠습니다. (단순변심 시 반품배송비 {반품배송비}원 발생)',
        friendly: '안녕하세요 {고객명}님, {스토어명}입니다. 취소 요청 주셨는데 상품이 이미 택배사로 출발해버렸어요 ({택배사} {송장번호}) ㅠㅠ 번거로우시겠지만 수령 후 반품 접수해주시면 빠르게 처리 도와드리겠습니다!',
        official: '[{스토어명} 취소 불가 안내]\n주문번호: {주문번호} / 송장번호: {택배사} {송장번호}\n기출고 완료 건으로 즉시 취소가 불가하며, 수령 후 반품 접수(반품비 {반품배송비}원)로 진행 가능합니다.'
      }
    },
    {
      id: 'invoice_receipt',
      category: '증빙/영수증',
      title: '현금영수증 · 세금계산서 발급 안내',
      tones: {
        polite: '안녕하세요, {스토어명}입니다. {고객명}님께서 문의하신 [{상품명}] 결제 증빙(현금영수증/카드전표/지출증빙)은 구매하신 마켓의 [주문상세 > 영수증 출력] 메뉴에서 즉시 발급 가능하십니다. 마켓 결제 건은 관련 법령상 별도 세금계산서 중복 발행이 불가한 점 양해 부탁드립니다.',
        friendly: '안녕하세요 {고객명}님! 영수증/지출증빙은 구매하신 쇼핑몰 [마이페이지 > 주문상세 > 영수증]에서 바로 출력하실 수 있어요 :) 추가로 궁금하신 점 있으면 언제든 말씀해주세요!',
        official: '[{스토어명} 증빙서류 안내]\n주문번호: {주문번호}\n신용카드 매출전표 및 현금영수증은 결제 마켓 주문상세 페이지에서 직접 출력 가능하며, 중복 세금계산서 발행은 불가합니다.'
      }
    }
  ];

  function renderCsTemplate(templateId, tone, vars = {}) {
    const tpl = CS_TEMPLATES.find(t => t.id === templateId) || CS_TEMPLATES[0];
    const text = (tpl.tones && tpl.tones[tone]) || tpl.tones.polite;
    const defaults = {
      스토어명: '온테크 스토어',
      고객명: '홍길동',
      상품명: '프리미엄 무선 미니 가습기',
      주문번호: '2026122012345678',
      택배사: 'CJ대한통운',
      송장번호: '6512-3456-7890',
      예상출고일: '내일(영업일 기준 1일 이내)',
      추가배송비: '3,000',
      반품배송비: '6,000'
    };
    const merged = Object.assign({}, defaults, vars);
    return text.replace(/\{([^}]+)\}/g, (_, key) => (merged[key] !== undefined && merged[key] !== '' ? String(merged[key]) : `{${key}}`));
  }

  // -----------------------------
  // 9. Built-in Realistic Sample Datasets
  // -----------------------------
  const SAMPLE_SMARTSTORE_CSV = [
    '상품주문번호,수취인명,수취인연락처1,수취인연락처2,우편번호,통합배송지,상품명,옵션정보,수량,배송메세지,결제금액',
    '202612200011,김민수,01012345678,,06134,서울특별시 강남구 테헤란로 152 10층,무선 탁상용 가습기,화이트 / 500ml,1,문 앞에 놓아주세요,28900',
    '202612200012,김민수,010-1234-5678,,06134,서울특별시 강남구 테헤란로 152 10층,가습기 교체 필터 5개입,표준형,2,문 앞에 놓아주세요,11800',
    '202612200013,이서연,050712345678,,63122,제주특별자치도 제주시 연삼로 473 201호,무선 탁상용 가습기,민트 / 500ml,1,배송 전 연락바랍니다,28900',
    '202612200014,박지훈,01098765432,021234567,40220,경상북도 울릉군 울릉읍 도동길 45,프리미엄 USB-C 멀티허브,7in1 스페이스그레이,1,부재시 경비실,34500',
    '202612200015,최유진,01055556666,,13494,경기도 성남시 분당구 판교역로 235,프리미엄 USB-C 멀티허브,7in1 실버,3,파손주의 부탁드려요,103500'
  ].join('\n');

  const SAMPLE_COUPANG_CSV = [
    '묶음배송번호,주문번호,수령인이름,수령인 전화번호,우편번호,배송지 주소,노출상품명,등록옵션명,구매수량,배송요청사항,결제액',
    'B9001,CP-20261220-01,정하늘,05021112222,04524,서울특별시 중구 세종대로 110,실리콘 에어프라이어 종이호일,대형 100매,2,공동현관 #1234,15900',
    'B9001,CP-20261220-02,정하늘,0502-111-2222,04524,서울특별시 중구 세종대로 110,실리콘 주방 집게 세트,베이지 2종,1,공동현관 #1234,12900',
    'B9002,CP-20261220-03,강도윤,01033334444,58832,전라남도 신안군 암태면 중부로 12,캠핑 LED 랜턴,웜화이트,1,문앞 배송,24900'
  ].join('\n');

  const SAMPLE_TRACKING_CSV = [
    '받는분성명,받는분전화번호,택배사,운송장번호,고객주문번호',
    '김민수,010-1234-5678,CJ대한통운,6510-1111-2222,202612200011 / 202612200012',
    '이서연,0507-1234-5678,CJ대한통운,6510-3333-4444,202612200013',
    '박지훈,010-9876-5432,우체국택배,6891-5555-6666,',
    '최유진,010-5555-6666,CJ대한통운,6510-7777-8888,202612200015'
  ].join('\n');

  return {
    detectDelimiter,
    parseDelimited,
    toCsvWithBom,
    normalizePhone,
    normalizeZip,
    detectRemoteZone,
    detectChannelFromHeaders,
    autoMapHeaders,
    normalizeOrders,
    bundleOrders,
    summarizeShipments,
    COURIER_PRESETS,
    exportCourierCsv,
    matchTrackingNumbers,
    exportMarketDispatchCsv,
    calculateReturnImpact,
    CS_TEMPLATES,
    renderCsTemplate,
    SAMPLE_SMARTSTORE_CSV,
    SAMPLE_COUPANG_CSV,
    SAMPLE_TRACKING_CSV
  };
}));
