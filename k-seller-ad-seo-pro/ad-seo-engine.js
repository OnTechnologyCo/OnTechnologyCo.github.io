/* K-Seller Ad ROAS & SEO Pro v1.0 — 100% Browser-Local Pure JS Engine
 * Zero external dependencies, zero network calls, dual browser/Node export.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KAdSeoEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MARKET_PRESETS = {
    smartstore: {
      id: 'smartstore',
      name: '네이버 스마트스토어',
      feeRatePct: 5.85,
      defaultShippingKrw: 3000,
      note: '결제수수료 + 네이버쇼핑 매출연동(약 5.85%) 기준'
    },
    coupang_wing: {
      id: 'coupang_wing',
      name: '쿠팡 마켓플레이스(윙)',
      feeRatePct: 11.88,
      defaultShippingKrw: 3000,
      note: '평균 판매수수료 10.8% + VAT(10%) = 11.88% 기준'
    },
    coupang_rg: {
      id: 'coupang_rg',
      name: '쿠팡 로켓그로스',
      feeRatePct: 14.5,
      defaultShippingKrw: 3800,
      note: '카테고리 수수료 + 입출고·배송비(소형 기준) 반영'
    },
    openmarket_etc: {
      id: 'openmarket_etc',
      name: 'G마켓·옥션·11번가',
      feeRatePct: 13.0,
      defaultShippingKrw: 3000,
      note: '오픈마켓 평균 카테고리 수수료 13% 기준'
    },
    own_mall: {
      id: 'own_mall',
      name: '자사몰 (카페24·아임웹)',
      feeRatePct: 3.3,
      defaultShippingKrw: 3000,
      note: 'PG 결제수수료 약 3.3% (VAT 포함) 기준'
    }
  };

  var PROHIBITED_LEXICON = {
    exaggeration: [
      '최고', '최상', '최초', '유일', '1위', '완치', '치료', '특효',
      '만병통치', '기적', '100%', '무조건', '항암', '즉각효과', '절대',
      '의약품급', '병원급', '부작용없는', '다이어트보장', '탈모완치'
    ],
    ipRisk: [
      '명품스타일', '정품급', '레플리카', '미러급', 'sa급', '짝퉁',
      '이미테이션', '커스텀급', '로스분', '명품급', 'st'
    ],
    promoAbuse: [
      '무료배송', '당일발송', '오늘출발', '초특가', '특가', '최저가',
      '할인', '세일', '사은품', '1+1', '2+1', '대박', '강추',
      '주문폭주', '인기폭발', '정품보장', '한정수량', '마감임박',
      '재입고', '깜짝할인', '무배'
    ]
  };

  function toNum(v, fallback) {
    if (v === null || v === undefined || v === '') return fallback || 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : (fallback || 0);
    var cleaned = String(v).replace(/[,\s₩원%]/g, '');
    var n = Number(cleaned);
    return Number.isFinite(n) ? n : (fallback || 0);
  }

  function round1(n) {
    return Math.round(n * 10) / 10;
  }

  function round0(n) {
    return Math.round(n);
  }

  /**
   * Tab 1: Break-even ROAS, Target ROAS, Max CPC, and CVR x CPC matrix.
   */
  function calcBreakEvenRoas(input) {
    var sellingPrice = Math.max(100, toNum(input.sellingPrice, 29900));
    var cogs = Math.max(0, toNum(input.cogs, 11000));
    var feeRatePct = Math.max(0, Math.min(80, toNum(input.feeRatePct, 5.85)));
    var shippingCost = Math.max(0, toNum(input.shippingCost, 3000));
    var packagingCost = Math.max(0, toNum(input.packagingCost, 500));
    var returnRatePct = Math.max(0, Math.min(50, toNum(input.returnRatePct, 2.0)));
    var targetMarginPct = Math.max(0, Math.min(70, toNum(input.targetMarginPct, 15.0)));
    var cvrPct = Math.max(0.1, Math.min(50, toNum(input.cvrPct, 3.0)));
    var taxType = input.taxType === 'simplified' ? 'simplified' : 'general';
    var simplifiedVaRatePct = Math.max(5, Math.min(40, toNum(input.simplifiedVaRatePct, 15)));

    var marketFee = sellingPrice * (feeRatePct / 100);
    // Expected return loss per order: round-trip shipping + packaging loss * returnRate
    var returnLoss = (shippingCost * 2 + packagingCost) * (returnRatePct / 100);

    var vatPayable = 0;
    var adVatMultiplier = 1.0;

    if (taxType === 'general') {
      // Selling price & costs are VAT-inclusive (10% VAT = amount / 11)
      var outputVat = sellingPrice / 11;
      var deductibleInputVat = (cogs + marketFee + shippingCost + packagingCost) / 11;
      vatPayable = Math.max(0, outputVat - deductibleInputVat);
      // For general taxpayer, 10% VAT on ad spend is deductible, so net cash cost of 1 KRW ad spend (ex-VAT) is 1.0 KRW.
      // Note: Naver/Coupang ROAS is usually calculated on VAT-exclusive ad spend (or VAT-inclusive depending on platform).
      // We expose adVatMultiplier = 1.0 for general (VAT refunded/credited), 1.1 for simplified (10% VAT is unrecoverable cash cost).
      adVatMultiplier = 1.0;
    } else {
      // Simplified taxpayer: VAT payable = sellingPrice * vaRate * 10%
      vatPayable = sellingPrice * (simplifiedVaRatePct / 100) * 0.1;
      // Simplified taxpayer cannot deduct 10% VAT on ad spend
      adVatMultiplier = 1.1;
    }

    var totalNonAdCost = cogs + marketFee + shippingCost + packagingCost + returnLoss + vatPayable;
    var preAdProfit = sellingPrice - totalNonAdCost;
    var preAdMarginPct = (preAdProfit / sellingPrice) * 100;

    var isViable = preAdProfit > 0;
    var maxAdBudget = isViable ? (preAdProfit / adVatMultiplier) : 0;
    var breakEvenRoasPct = isViable ? (sellingPrice / maxAdBudget) * 100 : Infinity;
    var breakEvenAcosPct = isViable ? (maxAdBudget / sellingPrice) * 100 : 0;
    var maxCpa = maxAdBudget;
    var maxCpc = maxCpa * (cvrPct / 100);

    var targetNetProfit = sellingPrice * (targetMarginPct / 100);
    var targetAdBudgetRaw = preAdProfit - targetNetProfit;
    var targetFeasible = targetAdBudgetRaw > 0;
    var targetAdBudget = targetFeasible ? (targetAdBudgetRaw / adVatMultiplier) : 0;
    var targetRoasPct = targetFeasible ? (sellingPrice / targetAdBudget) * 100 : Infinity;
    var targetAcosPct = targetFeasible ? (targetAdBudget / sellingPrice) * 100 : 0;
    var targetCpa = targetAdBudget;
    var targetCpc = targetCpa * (cvrPct / 100);

    // CVR x CPC matrix (5 CVR rows x 5 CPC cols around maxCpc)
    var cvrSteps = [1.0, 2.0, 3.0, 5.0, 8.0];
    if (cvrSteps.indexOf(round1(cvrPct)) === -1) {
      cvrSteps.push(round1(cvrPct));
      cvrSteps.sort(function (a, b) { return a - b; });
      if (cvrSteps.length > 6) cvrSteps = cvrSteps.slice(0, 6);
    }
    var baseCpc = maxCpc > 0 ? Math.max(50, Math.round(maxCpc / 50) * 50) : 300;
    var cpcSteps = [
      Math.max(50, Math.round((baseCpc * 0.4) / 10) * 10),
      Math.max(70, Math.round((baseCpc * 0.7) / 10) * 10),
      baseCpc,
      Math.round((baseCpc * 1.25) / 10) * 10,
      Math.round((baseCpc * 1.6) / 10) * 10
    ];

    var matrix = cvrSteps.map(function (c) {
      return {
        cvrPct: c,
        cells: cpcSteps.map(function (cpc) {
          var cpa = cpc / (c / 100);
          var netProfit = preAdProfit - cpa * adVatMultiplier;
          var roasPct = cpa > 0 ? (sellingPrice / cpa) * 100 : 0;
          var status = netProfit >= targetNetProfit ? 'target' : (netProfit >= 0 ? 'profit' : 'loss');
          return {
            cpc: cpc,
            cpa: round0(cpa),
            roasPct: round1(roasPct),
            netProfit: round0(netProfit),
            status: status
          };
        })
      };
    });

    return {
      sellingPrice: round0(sellingPrice),
      cogs: round0(cogs),
      marketFee: round0(marketFee),
      shippingCost: round0(shippingCost),
      packagingCost: round0(packagingCost),
      returnLoss: round0(returnLoss),
      vatPayable: round0(vatPayable),
      adVatMultiplier: adVatMultiplier,
      taxType: taxType,
      totalNonAdCost: round0(totalNonAdCost),
      preAdProfit: round0(preAdProfit),
      preAdMarginPct: round1(preAdMarginPct),
      isViable: isViable,
      maxAdBudget: round0(maxAdBudget),
      breakEvenRoasPct: Number.isFinite(breakEvenRoasPct) ? round1(breakEvenRoasPct) : null,
      breakEvenAcosPct: round1(breakEvenAcosPct),
      maxCpa: round0(maxCpa),
      maxCpc: round0(maxCpc),
      targetMarginPct: round1(targetMarginPct),
      targetNetProfit: round0(targetNetProfit),
      targetFeasible: targetFeasible,
      targetAdBudget: round0(targetAdBudget),
      targetRoasPct: Number.isFinite(targetRoasPct) ? round1(targetRoasPct) : null,
      targetAcosPct: round1(targetAcosPct),
      targetCpa: round0(targetCpa),
      targetCpc: round0(targetCpc),
      cpcSteps: cpcSteps,
      matrix: matrix
    };
  }

  /**
   * RFC-4180 CSV / TSV parser (100% local)
   */
  function parseDelimitedText(text) {
    if (!text || !String(text).trim()) return [];
    var raw = String(text).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var firstLine = raw.split('\n')[0] || '';
    var tabCount = (firstLine.match(/\t/g) || []).length;
    var commaCount = (firstLine.match(/,/g) || []).length;
    var delim = tabCount > commaCount ? '\t' : ',';

    var rows = [];
    var row = [];
    var field = '';
    var inQuotes = false;

    for (var i = 0; i < raw.length; i++) {
      var ch = raw[i];
      if (inQuotes) {
        if (ch === '"') {
          if (raw[i + 1] === '"') {
            field += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(field.trim());
          field = '';
        } else if (ch === '\n') {
          row.push(field.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    row.push(field.trim());
    if (row.some(function (c) { return c !== ''; })) rows.push(row);
    return rows;
  }

  function findColIndex(headers, patterns) {
    for (var p = 0; p < patterns.length; p++) {
      var re = patterns[p];
      for (var i = 0; i < headers.length; i++) {
        if (re.test(headers[i])) return i;
      }
    }
    return -1;
  }

  /**
   * Tab 2: Coupang / Naver Ad CSV/TSV Bulk Diagnostics
   */
  function analyzeAdCsv(csvText, options) {
    var opts = options || {};
    var breakEvenRoasPct = Math.max(100, toNum(opts.breakEvenRoasPct, 350));
    var targetRoasPct = Math.max(breakEvenRoasPct, toNum(opts.targetRoasPct, 500));
    var minClicksForStop = Math.max(3, toNum(opts.minClicksForStop, 15));
    var preAdMarginRate = 100 / breakEvenRoasPct; // e.g. 350% BE ROAS => 28.57% pre-ad margin

    var rows = parseDelimitedText(csvText);
    if (rows.length < 2) {
      return {
        ok: false,
        error: '헤더 포함 최소 2행 이상의 CSV/TSV 데이터가 필요합니다.',
        items: [],
        summary: null
      };
    }

    var headers = rows[0].map(function (h) { return String(h).toLowerCase().trim(); });
    var idxKeyword = findColIndex(headers, [/키워드|검색어|캠페인|상품명|keyword|campaign|adgroup/]);
    var idxImpr = findColIndex(headers, [/노출|impr/]);
    var idxClicks = findColIndex(headers, [/클릭|click/]);
    var idxSpend = findColIndex(headers, [/광고비|비용|지출|총비용|spend|cost/]);
    var idxConv = findColIndex(headers, [/전환수|주문수|판매수량|구매수|전환|order|conv/]);
    var idxRev = findColIndex(headers, [/전환매출|매출액|판매금액|매출|revenue|sales/]);

    // Fallback positional mapping if user pastes headerless-like custom columns
    if (idxKeyword === -1) idxKeyword = 0;
    if (idxImpr === -1 && headers.length >= 6) idxImpr = 1;
    if (idxClicks === -1) idxClicks = headers.length >= 6 ? 2 : 1;
    if (idxSpend === -1) idxSpend = headers.length >= 6 ? 3 : 2;
    if (idxConv === -1) idxConv = headers.length >= 6 ? 4 : 3;
    if (idxRev === -1) idxRev = headers.length >= 6 ? 5 : 4;

    var items = [];
    var totalImpr = 0;
    var totalClicks = 0;
    var totalSpend = 0;
    var totalConv = 0;
    var totalRev = 0;
    var wastedSpend = 0;
    var counts = { STOP_LOSS: 0, REDUCE_BID: 0, MAINTAIN: 0, SCALE_UP: 0, LOW_DATA: 0 };

    for (var r = 1; r < rows.length; r++) {
      var cols = rows[r];
      var keyword = (cols[idxKeyword] || '').trim();
      if (!keyword || /^(합계|총계|total|summary)$/i.test(keyword)) continue;

      var impr = idxImpr >= 0 ? Math.max(0, toNum(cols[idxImpr], 0)) : 0;
      var clicks = Math.max(0, toNum(cols[idxClicks], 0));
      var spend = Math.max(0, toNum(cols[idxSpend], 0));
      var conv = Math.max(0, toNum(cols[idxConv], 0));
      var rev = Math.max(0, toNum(cols[idxRev], 0));

      var ctrPct = impr > 0 ? (clicks / impr) * 100 : 0;
      var cpc = clicks > 0 ? (spend / clicks) : 0;
      var cvrPct = clicks > 0 ? (conv / clicks) * 100 : 0;
      var roasPct = spend > 0 ? (rev / spend) * 100 : (rev > 0 ? 9999 : 0);
      var acosPct = rev > 0 ? (spend / rev) * 100 : (spend > 0 ? 999 : 0);
      var estNetProfit = rev * preAdMarginRate - spend;

      var action = 'MAINTAIN';
      var actionLabel = '유지·관찰';
      var reason = '손익분기 이상 안정 구간';

      if (clicks < minClicksForStop && conv === 0) {
        action = 'LOW_DATA';
        actionLabel = '데이터 부족';
        reason = '클릭 ' + clicks + '회(기준 ' + minClicksForStop + '회 미만) — 추가 관찰';
      } else if ((conv === 0 && clicks >= minClicksForStop) || (spend > 0 && roasPct < breakEvenRoasPct * 0.85)) {
        action = 'STOP_LOSS';
        actionLabel = '제외·OFF 추천';
        reason = conv === 0
          ? '클릭 ' + clicks + '회·전환 0건 (광고비 전액 손실)'
          : 'ROAS ' + round1(roasPct) + '% < 손익분기(' + round1(breakEvenRoasPct) + '%) 대폭 미달';
        wastedSpend += Math.max(0, -estNetProfit);
      } else if (spend > 0 && roasPct < breakEvenRoasPct) {
        action = 'REDUCE_BID';
        actionLabel = '입찰가 하향';
        reason = 'ROAS ' + round1(roasPct) + '% (손익분기 대비 ' + round1(roasPct - breakEvenRoasPct) + '%p)';
        wastedSpend += Math.max(0, -estNetProfit);
      } else if (roasPct >= targetRoasPct && conv >= 2) {
        action = 'SCALE_UP';
        actionLabel = '예산·입찰 증액';
        reason = 'ROAS ' + round1(roasPct) + '% · 전환 ' + conv + '건 고효율 핵심 키워드';
      }

      counts[action]++;
      totalImpr += impr;
      totalClicks += clicks;
      totalSpend += spend;
      totalConv += conv;
      totalRev += rev;

      items.push({
        keyword: keyword,
        impr: round0(impr),
        clicks: round0(clicks),
        spend: round0(spend),
        conv: round0(conv),
        rev: round0(rev),
        ctrPct: round1(ctrPct),
        cpc: round0(cpc),
        cvrPct: round1(cvrPct),
        roasPct: round1(roasPct),
        acosPct: round1(acosPct),
        estNetProfit: round0(estNetProfit),
        action: action,
        actionLabel: actionLabel,
        reason: reason
      });
    }

    // Sort: STOP_LOSS first (by highest loss), then REDUCE_BID, then SCALE_UP, then MAINTAIN, then LOW_DATA
    var orderRank = { STOP_LOSS: 0, REDUCE_BID: 1, SCALE_UP: 2, MAINTAIN: 3, LOW_DATA: 4 };
    items.sort(function (a, b) {
      if (orderRank[a.action] !== orderRank[b.action]) {
        return orderRank[a.action] - orderRank[b.action];
      }
      return a.estNetProfit - b.estNetProfit;
    });

    var totalRoasPct = totalSpend > 0 ? (totalRev / totalSpend) * 100 : 0;
    var totalEstNetProfit = totalRev * preAdMarginRate - totalSpend;
    var stopLossKeywords = items
      .filter(function (x) { return x.action === 'STOP_LOSS'; })
      .map(function (x) { return x.keyword; });

    return {
      ok: true,
      items: items,
      stopLossKeywords: stopLossKeywords,
      summary: {
        rowCount: items.length,
        totalImpr: round0(totalImpr),
        totalClicks: round0(totalClicks),
        totalSpend: round0(totalSpend),
        totalConv: round0(totalConv),
        totalRev: round0(totalRev),
        avgCtrPct: totalImpr > 0 ? round1((totalClicks / totalImpr) * 100) : 0,
        avgCpc: totalClicks > 0 ? round0(totalSpend / totalClicks) : 0,
        avgCvrPct: totalClicks > 0 ? round1((totalConv / totalClicks) * 100) : 0,
        totalRoasPct: round1(totalRoasPct),
        totalEstNetProfit: round0(totalEstNetProfit),
        wastedSpend: round0(wastedSpend),
        counts: counts
      }
    };
  }

  function exportDiagnosisCsv(items) {
    var header = ['키워드/캠페인', '판정', '노출수', '클릭수', 'CTR(%)', 'CPC(원)', '광고비(원)', '전환수', 'CVR(%)', '전환매출(원)', 'ROAS(%)', '추정순이익(원)', '진단사유'];
    var esc = function (v) {
      var s = String(v === null || v === undefined ? '' : v);
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    };
    var lines = [header.map(esc).join(',')];
    (items || []).forEach(function (x) {
      lines.push([
        x.keyword, x.actionLabel, x.impr, x.clicks, x.ctrPct, x.cpc,
        x.spend, x.conv, x.cvrPct, x.rev, x.roasPct, x.estNetProfit, x.reason
      ].map(esc).join(','));
    });
    return '\uFEFF' + lines.join('\r\n');
  }

  /**
   * Tab 3: SmartStore & Coupang Product Title SEO Auditor & Cleaner
   */
  function auditProductTitle(title, platform) {
    var plat = platform === 'coupang' ? 'coupang' : 'smartstore';
    var raw = String(title || '');
    var trimmed = raw.trim();
    var len = trimmed.length;
    var idealMin = 25;
    var idealMax = plat === 'coupang' ? 60 : 50;
    var hardMax = 100;

    var issues = [];
    var score = 100;

    if (!trimmed) {
      return {
        platform: plat,
        length: 0,
        mobilePreview: '',
        score: 0,
        grade: 'F',
        duplicates: [],
        prohibited: [],
        specialChars: [],
        issues: [{ level: 'error', code: 'EMPTY', msg: '상품명을 입력해 주세요.' }],
        cleanedTitle: ''
      };
    }

    // 1. Length check
    if (len > hardMax) {
      score -= 25;
      issues.push({ level: 'error', code: 'TOO_LONG_HARD', msg: '최대 허용 글자수(100자)를 초과했습니다 (' + len + '자).' });
    } else if (len > idealMax) {
      score -= 10;
      issues.push({ level: 'warn', code: 'OVER_IDEAL', msg: (plat === 'smartstore' ? '스마트스토어' : '쿠팡') + ' 권장 길이(' + idealMax + '자 이하)를 초과했습니다 (' + len + '자). 불필요한 수식어를 줄이세요.' });
    } else if (len < 15) {
      score -= 15;
      issues.push({ level: 'warn', code: 'TOO_SHORT', msg: '상품명이 너무 짧습니다 (' + len + '자). 핵심 속성·용도·규격 키워드를 25~' + idealMax + '자 내로 보강하세요.' });
    }

    // 2. Special chars / bracket / emoji check
    var specialRe = /[★☆♥♡◆◇■□●○▶▷◀◁※!@#$%^&*+=~`|\\<>【】『』「」\[\]{};:'"?]/g;
    var specialMatches = trimmed.match(specialRe) || [];
    var uniqueSpecials = [];
    specialMatches.forEach(function (ch) {
      if (uniqueSpecials.indexOf(ch) === -1) uniqueSpecials.push(ch);
    });
    if (uniqueSpecials.length > 0) {
      var pen = Math.min(20, 6 + uniqueSpecials.length * 3);
      score -= pen;
      issues.push({
        level: 'warn',
        code: 'SPECIAL_CHARS',
        msg: '검색 노출에 불리한 특수문자·괄호 발견: ' + uniqueSpecials.join(' ') + ' (공백 구분 권장)'
      });
    }

    if (/\s{2,}/.test(trimmed)) {
      score -= 3;
      issues.push({ level: 'info', code: 'MULTI_SPACE', msg: '연속 공백이 포함되어 있습니다.' });
    }

    // 3. Tokenize & detect duplicates
    var tokens = trimmed
      .replace(/[\/,·|_()\[\]{}【】★☆♥♡◆◇!?:;~+]+/g, ' ')
      .split(/\s+/)
      .filter(function (t) { return t.length > 0; });

    var freq = {};
    tokens.forEach(function (t) {
      var k = t.toLowerCase();
      freq[k] = (freq[k] || 0) + 1;
    });

    var duplicates = [];
    Object.keys(freq).forEach(function (k) {
      if (freq[k] >= 2 && k.length >= 2) {
        duplicates.push({ word: k, count: freq[k] });
      }
    });
    if (duplicates.length > 0) {
      score -= Math.min(25, duplicates.length * 10);
      issues.push({
        level: 'error',
        code: 'DUPLICATE_KEYWORDS',
        msg: '동일 키워드 중복 사용(어뷰징 감점 위험): ' + duplicates.map(function (d) { return d.word + '(' + d.count + '회)'; }).join(', ')
      });
    }

    // 4. Prohibited / Policy risk words
    var lowerTitle = trimmed.toLowerCase();
    var prohibited = [];
    var checkList = function (list, category, label, penalty) {
      list.forEach(function (word) {
        var lw = word.toLowerCase();
        var hit = false;
        if (/^[a-z0-9+]+$/.test(lw) && lw.length <= 3) {
          // Match short ASCII tokens on word boundaries to avoid false positives
          hit = tokens.some(function (t) { return t.toLowerCase() === lw; });
        } else {
          hit = lowerTitle.indexOf(lw) !== -1;
        }
        if (hit) {
          prohibited.push({ word: word, category: category, label: label });
          score -= penalty;
        }
      });
    };

    checkList(PROHIBITED_LEXICON.exaggeration, 'exaggeration', '과장·허위광고 위험', 15);
    checkList(PROHIBITED_LEXICON.ipRisk, 'ipRisk', '지재권·가품 필터 위험', 20);
    checkList(PROHIBITED_LEXICON.promoAbuse, 'promoAbuse', '프로모션·어뷰징 금지어', 10);

    if (prohibited.length > 0) {
      issues.push({
        level: 'error',
        code: 'PROHIBITED_WORDS',
        msg: '정책 위반·노출 제한 위험어 ' + prohibited.length + '건 감지: ' + prohibited.map(function (p) { return p.word + '(' + p.label + ')'; }).join(', ')
      });
    }

    // 5. Build 1-click cleaned title
    var prohibitedSet = {};
    prohibited.forEach(function (p) { prohibitedSet[p.word.toLowerCase()] = true; });
    var seen = {};
    var cleanedTokens = [];
    tokens.forEach(function (tok) {
      var cleanTok = tok.replace(specialRe, '');
      if (!cleanTok) return;
      var low = cleanTok.toLowerCase();
      if (prohibitedSet[low]) return;
      // Also strip embedded promo words if token contains one of promoAbuse
      var skip = false;
      PROHIBITED_LEXICON.promoAbuse.forEach(function (pw) {
        if (low === pw.toLowerCase()) skip = true;
      });
      if (skip) return;
      if (seen[low] && low.length >= 2) return;
      seen[low] = true;
      cleanedTokens.push(cleanTok);
    });
    var cleanedTitle = cleanedTokens.join(' ').trim();

    score = Math.max(0, Math.min(100, Math.round(score)));
    var grade = score >= 90 ? 'S' : score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : 'D';

    return {
      platform: plat,
      length: len,
      idealMin: idealMin,
      idealMax: idealMax,
      mobilePreview: trimmed.slice(0, 25),
      mobileTruncated: len > 25,
      tokenCount: tokens.length,
      score: score,
      grade: grade,
      duplicates: duplicates,
      prohibited: prohibited,
      specialChars: uniqueSpecials,
      issues: issues,
      cleanedTitle: cleanedTitle
    };
  }

  /**
   * Keyword Combinator helper for Tab 3
   */
  function generateTitleCandidates(brand, mainKeyword, attrsText, targetText) {
    var split = function (s) {
      return String(s || '').split(/[,\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    };
    var b = String(brand || '').trim();
    var m = String(mainKeyword || '').trim();
    if (!m) return [];
    var attrs = split(attrsText);
    var targets = split(targetText);
    if (attrs.length === 0) attrs = [''];
    if (targets.length === 0) targets = [''];

    var out = [];
    for (var i = 0; i < attrs.length && out.length < 12; i++) {
      for (var j = 0; j < targets.length && out.length < 12; j++) {
        var parts = [b, targets[j], attrs[i], m].filter(Boolean);
        var title = parts.join(' ').replace(/\s+/g, ' ').trim();
        if (out.indexOf(title) === -1) out.push(title);
      }
    }
    return out;
  }

  /**
   * Tab 4: Promotion / Coupon / Bundle (1+1, 2+1, Free Shipping) Margin Defense Simulator
   */
  function simulatePromoBundles(input) {
    var basePrice = Math.max(100, toNum(input.sellingPrice, 29900));
    var cogs = Math.max(0, toNum(input.cogs, 11000));
    var feeRatePct = Math.max(0, Math.min(80, toNum(input.feeRatePct, 5.85)));
    var shippingCost = Math.max(0, toNum(input.shippingCost, 3000));
    var packagingCost = Math.max(0, toNum(input.packagingCost, 500));
    var giftCost = Math.max(0, toNum(input.giftCost, 1500));
    var taxType = input.taxType === 'simplified' ? 'simplified' : 'general';
    var simplifiedVaRatePct = Math.max(5, Math.min(40, toNum(input.simplifiedVaRatePct, 15)));

    var calcScenario = function (label, orderPrice, qtyDelivered, extraGift, extraShipping) {
      var totalCogs = cogs * qtyDelivered + extraGift;
      var fee = orderPrice * (feeRatePct / 100);
      var ship = shippingCost + extraShipping;
      var pack = packagingCost * (qtyDelivered > 1 ? 1.2 : 1.0);
      var vat = taxType === 'general'
        ? Math.max(0, (orderPrice / 11) - ((totalCogs + fee + ship + pack) / 11))
        : orderPrice * (simplifiedVaRatePct / 100) * 0.1;
      var netProfit = orderPrice - totalCogs - fee - ship - pack - vat;
      var marginPct = orderPrice > 0 ? (netProfit / orderPrice) * 100 : 0;
      var adVatMult = taxType === 'general' ? 1.0 : 1.1;
      var beRoas = netProfit > 0 ? (orderPrice / (netProfit / adVatMult)) * 100 : null;
      return {
        label: label,
        orderPrice: round0(orderPrice),
        qtyDelivered: qtyDelivered,
        totalCogs: round0(totalCogs),
        fee: round0(fee),
        shipAndPack: round0(ship + pack),
        vat: round0(vat),
        netProfit: round0(netProfit),
        marginPct: round1(marginPct),
        beRoas: beRoas !== null ? round1(beRoas) : null
      };
    };

    var base = calcScenario('기본 단품 (정가)', basePrice, 1, 0, 0);
    var scenarios = [
      base,
      calcScenario('5% 쿠폰 할인', basePrice * 0.95, 1, 0, 0),
      calcScenario('10% 쿠폰 할인', basePrice * 0.90, 1, 0, 0),
      calcScenario('15% 쿠폰 할인', basePrice * 0.85, 1, 0, 0),
      calcScenario('20% 쿠폰 할인', basePrice * 0.80, 1, 0, 0),
      calcScenario('2개 묶음 (10% 할인 · 합배송)', basePrice * 2 * 0.90, 2, 0, 0),
      calcScenario('사은품 증정 (+' + round0(giftCost) + '원)', basePrice, 1, giftCost, 0),
      calcScenario('2+1 번들 (3개 출고 · 2개 가격)', basePrice * 2, 3, 0, 0),
      calcScenario('1+1 파격 증정 (2개 출고 · 1개 가격)', basePrice, 2, 0, 0)
    ];

    scenarios.forEach(function (sc) {
      if (sc === base) {
        sc.requiredVolumeLiftPct = 0;
      } else if (base.netProfit <= 0 || sc.netProfit <= 0) {
        sc.requiredVolumeLiftPct = null; // Unrecoverable / loss per order
      } else {
        // To match base net profit, need base.netProfit / sc.netProfit orders
        sc.requiredVolumeLiftPct = round1(((base.netProfit / sc.netProfit) - 1) * 100);
      }
    });

    return {
      baseNetProfit: base.netProfit,
      scenarios: scenarios
    };
  }

  var SAMPLE_AD_CSV = [
    '키워드,노출수,클릭수,광고비,전환수,전환매출',
    '무선 진공청소기 경량,14200,285,99750,18,718200',
    '원룸 미니 청소기,9800,196,62720,11,438900',
    '차량용 핸디 청소기,7400,148,51800,5,199500',
    '청소기 추천,22500,92,46000,0,0',
    '가성비 청소기,18400,74,35520,1,39900',
    '자취방 필수템,15100,48,21600,0,0',
    '강력흡입 무선청소기,6300,126,44100,6,239400',
    '반려동물 털 청소기,4200,84,27720,4,159600',
    '청소기 필터 교체,3100,34,13600,0,0',
    '고양이 모래 청소기,980,9,3150,0,0'
  ].join('\n');

  return {
    MARKET_PRESETS: MARKET_PRESETS,
    PROHIBITED_LEXICON: PROHIBITED_LEXICON,
    SAMPLE_AD_CSV: SAMPLE_AD_CSV,
    calcBreakEvenRoas: calcBreakEvenRoas,
    parseDelimitedText: parseDelimitedText,
    analyzeAdCsv: analyzeAdCsv,
    exportDiagnosisCsv: exportDiagnosisCsv,
    auditProductTitle: auditProductTitle,
    generateTitleCandidates: generateTitleCandidates,
    simulatePromoBundles: simulatePromoBundles
  };
}));
