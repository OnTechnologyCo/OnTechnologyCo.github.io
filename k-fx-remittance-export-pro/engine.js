// K-FX & Export Settlement Pro (2026) — Pure Calculation Engine
// Zero external dependencies; compatible with Browser ES Modules and Node.js.

export const CURRENCIES = {
  USD: { code: 'USD', symbol: '$', name: '미국 달러 (USD)', defaultRate: 1450, unit: 1, bankSpreadPct: 1.75 },
  EUR: { code: 'EUR', symbol: '€', name: '유로 (EUR)', defaultRate: 1560, unit: 1, bankSpreadPct: 1.99 },
  JPY: { code: 'JPY', symbol: '¥', name: '일본 엔 (JPY, 1엔 기준)', defaultRate: 9.65, unit: 1, bankSpreadPct: 1.75 },
  GBP: { code: 'GBP', symbol: '£', name: '영국 파운드 (GBP)', defaultRate: 1830, unit: 1, bankSpreadPct: 1.97 },
  CNY: { code: 'CNY', symbol: '¥', name: '중국 위안 (CNY)', defaultRate: 200, unit: 1, bankSpreadPct: 5.0 },
  AUD: { code: 'AUD', symbol: 'A$', name: '호주 달러 (AUD)', defaultRate: 940, unit: 1, bankSpreadPct: 1.97 },
};

export const RECEIVE_CHANNELS = [
  {
    id: 'sc_toss_fx',
    name: '토스/SC/카카오 외화통장 (수수료 우대)',
    category: '디지털 외화통장',
    preferentialDiscountPct: 90, // 90% spread discount
    wireFeeKrw: 0,
    receiveFeeKrw: 0, // waived or $100+ promo
    intermediaryFeeUsd: 10, // SWIFT intermediary bank estimate
    pctFee: 0,
    note: '모바일 환전 90% 우대 + 국내 타발송금 수취수수료 면제 기준(중개은행 $10 가정)',
  },
  {
    id: 'wise_receive',
    name: 'Wise (와이즈) 현지계좌 수취',
    category: '글로벌 핀테크',
    preferentialDiscountPct: 100, // mid-market rate
    wireFeeKrw: 0,
    receiveFeeKrw: 0,
    intermediaryFeeUsd: 0,
    pctFee: 0.65,
    fixedForeignUsd: 1.5,
    note: '미국/유럽 현지계좌(ACH/SEPA) 무료 수취 후 중간환율 + 약 0.65% 수수료로 원화 송금',
  },
  {
    id: 'bank_fx_80',
    name: '시중은행 외화통장 (모바일 80% 우대)',
    category: '시중은행 모바일',
    preferentialDiscountPct: 80,
    wireFeeKrw: 0,
    receiveFeeKrw: 10000,
    intermediaryFeeUsd: 15,
    pctFee: 0,
    note: '타발송금 수취수수료 ₩10,000 + 중개은행 $15 + 모바일 환전 80% 우대',
  },
  {
    id: 'payoneer_receive',
    name: 'Payoneer (페이오니아) 원화 출금',
    category: '글로벌 정산',
    preferentialDiscountPct: 100,
    wireFeeKrw: 0,
    receiveFeeKrw: 0,
    intermediaryFeeUsd: 0,
    pctFee: 2.0,
    fixedForeignUsd: 0,
    note: '아마존/업워크/에어비앤비 등 현지계좌 수취 후 국내 은행 원화 출금 시 2.0% 수수료',
  },
  {
    id: 'bank_branch_receive',
    name: '시중은행 영업점 전신환 수취 (우대 없음)',
    category: '은행 영업점',
    preferentialDiscountPct: 0,
    wireFeeKrw: 0,
    receiveFeeKrw: 10000,
    intermediaryFeeUsd: 20,
    pctFee: 0,
    note: '기본 전신환 매입률(스프레드 100%) + 타발수수료 ₩10,000 + 중개은행 $20',
  },
];

export const SEND_CHANNELS = [
  {
    id: 'moin_sentbe_send',
    name: '모인 / 센트비 (소액해외송금 핀테크)',
    category: '국내 핀테크',
    preferentialDiscountPct: 80,
    wireFeeKrw: 0,
    sendFeeKrw: 5000,
    intermediaryFeeUsd: 0,
    pctFee: 0.2,
    note: '전신료/중개수수료 없음, 낮은 고정송금료(₩5,000) + 저스프레드(약 0.35%+0.2%)',
  },
  {
    id: 'wise_send',
    name: 'Wise (와이즈) 해외송금',
    category: '글로벌 핀테크',
    preferentialDiscountPct: 100,
    wireFeeKrw: 0,
    sendFeeKrw: 2000,
    intermediaryFeeUsd: 0,
    pctFee: 0.65,
    note: '중간환율(스프레드 0%) + 고정 ₩2,000 + 0.65% 투명 수수료',
  },
  {
    id: 'kakaobank_send',
    name: '카카오뱅크 / 토스뱅크 해외송금',
    category: '인터넷은행',
    preferentialDiscountPct: 60,
    wireFeeKrw: 0,
    sendFeeKrw: 7000,
    intermediaryFeeUsd: 0,
    pctFee: 0,
    note: '전신료 무료 + 송금수수료 약 ₩7,000 + 환율우대 60% (WU/해외계좌송금)',
  },
  {
    id: 'bank_mobile_swift',
    name: '시중은행 모바일 SWIFT 송금 (50% 우대)',
    category: '시중은행 모바일',
    preferentialDiscountPct: 50,
    wireFeeKrw: 8000,
    sendFeeKrw: 5000,
    intermediaryFeeUsd: 20,
    pctFee: 0,
    note: '송금수수료 ₩5,000 + 전신료 ₩8,000 + 중개/수취은행 수수료 $20 + 50% 환율우대',
  },
  {
    id: 'bank_branch_swift',
    name: '시중은행 영업점 SWIFT 송금 (우대 없음)',
    category: '은행 영업점',
    preferentialDiscountPct: 0,
    wireFeeKrw: 8000,
    sendFeeKrw: 15000,
    intermediaryFeeUsd: 25,
    pctFee: 0,
    note: '영업점 송금수수료 ₩15,000 + 전신료 ₩8,000 + 중개은행 $25 + 기본 전신환 매도율',
  },
];

export const PLATFORM_PROFILES = {
  youtube_adsense: {
    id: 'youtube_adsense',
    name: 'YouTube / Google AdSense',
    platformFeePct: 0,
    fixedFeeUsd: 0,
    defaultUsSharePct: 35,
    w8benTaxPct: 10, // Korea-US treaty royalties 10% on US-sourced views
    noW8benTaxPct: 24, // 24% backup withholding on worldwide if W-8BEN missing
    noW8benWorldwide: true,
    note: 'W-8BEN 제출 시 미국 시청자 수익의 10%만 원천징수 (미제출 시 전 세계 수익의 24% 공제)',
  },
  apple_small_biz: {
    id: 'apple_small_biz',
    name: 'Apple App Store (중소개발자 15%)',
    platformFeePct: 15,
    fixedFeeUsd: 0,
    defaultUsSharePct: 40,
    w8benTaxPct: 0, // Software sales treaty 0%
    noW8benTaxPct: 30,
    noW8benWorldwide: false,
    note: '연 매출 $1M 미만 Small Business Program 15% 수수료, W-8BEN 제출 시 미국 원천징수 0%',
  },
  apple_standard: {
    id: 'apple_standard',
    name: 'Apple App Store (일반 30%)',
    platformFeePct: 30,
    fixedFeeUsd: 0,
    defaultUsSharePct: 40,
    w8benTaxPct: 0,
    noW8benTaxPct: 30,
    noW8benWorldwide: false,
    note: '일반 앱스토어 수수료 30%, W-8BEN 제출 시 미국 원천징수 0%',
  },
  google_play_small: {
    id: 'google_play_small',
    name: 'Google Play (연 $1M 미만 15%)',
    platformFeePct: 15,
    fixedFeeUsd: 0,
    defaultUsSharePct: 35,
    w8benTaxPct: 0,
    noW8benTaxPct: 30,
    noW8benWorldwide: false,
    note: '구글 플레이 연 매출 $1M 구간 15% 수수료 적용',
  },
  steam: {
    id: 'steam',
    name: 'Steam (스팀 게임 판매 30%)',
    platformFeePct: 30,
    fixedFeeUsd: 0,
    defaultUsSharePct: 45,
    w8benTaxPct: 10,
    noW8benTaxPct: 30,
    noW8benWorldwide: false,
    note: '스팀 기본 수수료 30%, 한미 조세조약(W-8BEN) 시 미국 판매분 저작권 원천세 10% (미제출 30%)',
  },
  gumroad: {
    id: 'gumroad',
    name: 'Gumroad (디지털 상품 10%+결제)',
    platformFeePct: 12.9,
    fixedFeeUsd: 0.5,
    defaultUsSharePct: 50,
    w8benTaxPct: 0,
    noW8benTaxPct: 24,
    noW8benWorldwide: false,
    note: 'Gumroad 10% + 카드결제 약 2.9% + $0.50 (건당)',
  },
  amazon_etsy: {
    id: 'amazon_etsy',
    name: 'Amazon / Etsy 글로벌 셀러 (15%)',
    platformFeePct: 15,
    fixedFeeUsd: 0,
    defaultUsSharePct: 70,
    w8benTaxPct: 0,
    noW8benTaxPct: 24,
    noW8benWorldwide: false,
    note: '카테고리 평균 판매수수료 15% 기준 (FBA 물류비 별도)',
  },
  upwork: {
    id: 'upwork',
    name: 'Upwork / Fiverr 해외 프리랜서 (10%)',
    platformFeePct: 10,
    fixedFeeUsd: 0,
    defaultUsSharePct: 60,
    w8benTaxPct: 0,
    noW8benTaxPct: 24,
    noW8benWorldwide: false,
    note: '해외 원격 용역 프리랜서 플랫폼 10% 수수료, W-8BEN 제출 시 미국 원천세 0%',
  },
  direct_b2b: {
    id: 'direct_b2b',
    name: '해외 B2B 직계약 / SaaS 인보이스 (0%)',
    platformFeePct: 0,
    fixedFeeUsd: 0,
    defaultUsSharePct: 100,
    w8benTaxPct: 0,
    noW8benTaxPct: 30,
    noW8benWorldwide: false,
    note: '플랫폼 수수료 0%, W-8BEN/W-8BEN-E 제출로 미국 원천세 0% 적용',
  },
};

export function clampNum(val, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

export function roundKrw(val) {
  return Math.round(Number(val) || 0);
}

/**
 * Compare remittance / FX receiving channels.
 * direction: 'receive' (foreign -> KRW) | 'send' (KRW -> foreign)
 */
export function compareRemittanceChannels(params = {}) {
  const direction = params.direction === 'send' ? 'send' : 'receive';
  const currencyCode = CURRENCIES[params.currency] ? params.currency : 'USD';
  const curr = CURRENCIES[currencyCode];
  const foreignAmount = clampNum(params.foreignAmount ?? 1500, 1);
  const baseRate = clampNum(params.baseRate ?? curr.defaultRate, 0.01);
  const usdRate = clampNum(params.usdRate ?? CURRENCIES.USD.defaultRate, 1);
  const annualCount = clampNum(params.annualCount ?? 12, 1, 365);
  const customSpreadPct = params.customSpreadPct != null ? clampNum(params.customSpreadPct, 0, 20) : curr.bankSpreadPct;

  const midMarketKrw = foreignAmount * baseRate;
  const channels = direction === 'receive' ? RECEIVE_CHANNELS : SEND_CHANNELS;

  const results = channels.map((ch) => {
    const effectiveSpreadPct = customSpreadPct * (1 - ch.preferentialDiscountPct / 100);
    const fxSpreadKrw = midMarketKrw * (effectiveSpreadPct / 100);
    const pctFeeKrw = midMarketKrw * ((ch.pctFee || 0) / 100);
    const fixedUsdKrw = ((ch.fixedForeignUsd || 0) + (ch.intermediaryFeeUsd || 0)) * usdRate;
    const bankFixedKrw = (ch.wireFeeKrw || 0) + (direction === 'receive' ? (ch.receiveFeeKrw || 0) : (ch.sendFeeKrw || 0));

    // Small receive waiver rule: Korean banks generally waive ₩10,000 receive fee under $100 equivalent
    const usdEquiv = midMarketKrw / usdRate;
    const adjustedBankFixedKrw = direction === 'receive' && usdEquiv < 100 && ch.receiveFeeKrw > 0
      ? bankFixedKrw - ch.receiveFeeKrw
      : bankFixedKrw;

    const totalFeeKrw = fxSpreadKrw + pctFeeKrw + fixedUsdKrw + adjustedBankFixedKrw;
    const netKrw = direction === 'receive'
      ? Math.max(0, midMarketKrw - totalFeeKrw)
      : midMarketKrw + totalFeeKrw;
    const effectiveRate = netKrw / foreignAmount;
    const effectiveFeePct = midMarketKrw > 0 ? (totalFeeKrw / midMarketKrw) * 100 : 0;

    return {
      id: ch.id,
      name: ch.name,
      category: ch.category,
      note: ch.note,
      midMarketKrw: roundKrw(midMarketKrw),
      fxSpreadKrw: roundKrw(fxSpreadKrw),
      pctFeeKrw: roundKrw(pctFeeKrw),
      fixedAndIntermediaryKrw: roundKrw(fixedUsdKrw + adjustedBankFixedKrw),
      totalFeeKrw: roundKrw(totalFeeKrw),
      netKrw: roundKrw(netKrw),
      effectiveRate: Number(effectiveRate.toFixed(2)),
      effectiveFeePct: Number(effectiveFeePct.toFixed(2)),
      effectiveSpreadPct: Number(effectiveSpreadPct.toFixed(2)),
    };
  });

  // Sort: for 'receive', highest netKrw is best; for 'send', lowest netKrw (total cost) is best
  results.sort((a, b) => (direction === 'receive' ? b.netKrw - a.netKrw : a.netKrw - b.netKrw));

  const best = results[0];
  const worst = results[results.length - 1];
  const bestVsWorstDiffKrw = Math.abs(best.netKrw - worst.netKrw);
  const annualSavingsKrw = bestVsWorstDiffKrw * annualCount;

  return {
    direction,
    currency: currencyCode,
    foreignAmount,
    baseRate,
    midMarketKrw: roundKrw(midMarketKrw),
    annualCount,
    best,
    worst,
    bestVsWorstDiffKrw: roundKrw(bestVsWorstDiffKrw),
    annualSavingsKrw: roundKrw(annualSavingsKrw),
    results,
  };
}

/**
 * Global platform payout & W-8BEN / FX gain-loss calculator
 */
export function calculatePlatformSettlement(params = {}) {
  const profile = PLATFORM_PROFILES[params.platformId] || PLATFORM_PROFILES.youtube_adsense;
  const grossForeign = clampNum(params.grossForeign ?? 3000, 0);
  const platformFeePct = params.platformFeePct != null ? clampNum(params.platformFeePct, 0, 80) : profile.platformFeePct;
  const fixedFeeUsd = params.fixedFeeUsd != null ? clampNum(params.fixedFeeUsd, 0, 1000) : profile.fixedFeeUsd;
  const usSharePct = params.usSharePct != null ? clampNum(params.usSharePct, 0, 100) : profile.defaultUsSharePct;
  const hasW8ben = params.hasW8ben !== false;
  const receiveFeePct = clampNum(params.receiveFeePct ?? 0.65, 0, 15);
  const wireFeeForeign = clampNum(params.wireFeeForeign ?? 10, 0, 500);
  const depositRate = clampNum(params.depositRate ?? 1450, 1);
  const convertRate = clampNum(params.convertRate ?? depositRate, 1);

  const platformFeeForeign = grossForeign * (platformFeePct / 100) + (grossForeign > 0 ? fixedFeeUsd : 0);
  const afterPlatformForeign = Math.max(0, grossForeign - platformFeeForeign);

  // Tax with W-8BEN vs without W-8BEN
  const usTaxableBase = afterPlatformForeign * (usSharePct / 100);
  const taxWithW8benForeign = usTaxableBase * (profile.w8benTaxPct / 100);
  const taxWithoutW8benForeign = profile.noW8benWorldwide
    ? afterPlatformForeign * (profile.noW8benTaxPct / 100)
    : usTaxableBase * (profile.noW8benTaxPct / 100);

  const withholdingTaxForeign = hasW8ben ? taxWithW8benForeign : taxWithoutW8benForeign;
  const w8benSavingsForeign = Math.max(0, taxWithoutW8benForeign - taxWithW8benForeign);

  const afterTaxForeign = Math.max(0, afterPlatformForeign - withholdingTaxForeign);
  const fxAndWireFeeForeign = Math.min(afterTaxForeign, afterTaxForeign * (receiveFeePct / 100) + wireFeeForeign);
  const netForeign = Math.max(0, afterTaxForeign - fxAndWireFeeForeign);

  const grossKrwAtDeposit = grossForeign * depositRate;
  const taxReportableKrw = afterPlatformForeign * depositRate; // Korean income tax basis (입금/지급일 기준환율)
  const netKrwAtDeposit = netForeign * depositRate;
  const netKrwAtConvert = netForeign * convertRate;
  const fxGainLossKrw = netKrwAtConvert - netKrwAtDeposit;
  const totalDeductionPct = grossForeign > 0 ? ((grossForeign - netForeign) / grossForeign) * 100 : 0;

  return {
    platformId: profile.id,
    platformName: profile.name,
    platformNote: profile.note,
    grossForeign: Number(grossForeign.toFixed(2)),
    platformFeeForeign: Number(platformFeeForeign.toFixed(2)),
    withholdingTaxForeign: Number(withholdingTaxForeign.toFixed(2)),
    w8benSavingsForeign: Number(w8benSavingsForeign.toFixed(2)),
    w8benSavingsKrw: roundKrw(w8benSavingsForeign * depositRate),
    fxAndWireFeeForeign: Number(fxAndWireFeeForeign.toFixed(2)),
    netForeign: Number(netForeign.toFixed(2)),
    hasW8ben,
    depositRate,
    convertRate,
    grossKrwAtDeposit: roundKrw(grossKrwAtDeposit),
    taxReportableKrw: roundKrw(taxReportableKrw),
    netKrwAtDeposit: roundKrw(netKrwAtDeposit),
    netKrwAtConvert: roundKrw(netKrwAtConvert),
    fxGainLossKrw: roundKrw(fxGainLossKrw),
    totalDeductionPct: Number(totalDeductionPct.toFixed(2)),
  };
}

/**
 * Korean Export Zero-Rated VAT (영세율 부가세 환급) & General vs Simplified Taxpayer Simulator (2026)
 */
export function calculateExportZeroRatedVat(params = {}) {
  const zeroRatedExportKrw = clampNum(params.zeroRatedExportKrw ?? 60000000, 0);
  const domesticSalesKrw = clampNum(params.domesticSalesKrw ?? 10000000, 0);
  const deductiblePurchasesKrw = clampNum(params.deductiblePurchasesKrw ?? 18000000, 0);
  const simplifiedIndustryRatePct = clampNum(params.simplifiedIndustryRatePct ?? 30, 5, 60); // 업종별 부가가치율 (예: IT/서비스 30%, 소매 15%)
  const isEarlyRefund = params.isEarlyRefund !== false;

  const totalSalesKrw = zeroRatedExportKrw + domesticSalesKrw;
  const exportSharePct = totalSalesKrw > 0 ? (zeroRatedExportKrw / totalSalesKrw) * 100 : 0;

  // General Taxpayer (일반과세자)
  const generalOutputVatKrw = domesticSalesKrw * 0.1; // Export is 0% VAT
  const generalInputVatKrw = deductiblePurchasesKrw * 0.1; // 100% refundable
  const generalNetVatKrw = generalOutputVatKrw - generalInputVatKrw; // Negative = Refund!
  const generalRefundKrw = generalNetVatKrw < 0 ? Math.abs(generalNetVatKrw) : 0;
  const generalPayableKrw = generalNetVatKrw > 0 ? generalNetVatKrw : 0;

  // Simplified Taxpayer (간이과세자 — 2026 기준 연매출 1.04억 미만, 4,800만 미만 납부면제)
  // Note: 간이과세자는 영세율 적용 시에도 매입세액 환급 불가!
  const simplifiedExempt = totalSalesKrw < 48000000;
  const simplifiedOutputVatKrw = simplifiedExempt ? 0 : domesticSalesKrw * 0.1 * (simplifiedIndustryRatePct / 100);
  const simplifiedInputCreditKrw = simplifiedExempt ? 0 : deductiblePurchasesKrw * 0.005; // 0.5% 매입세액공제
  const simplifiedPayableKrw = Math.max(0, simplifiedOutputVatKrw - simplifiedInputCreditKrw);
  const simplifiedRefundKrw = 0; // 간이과세자는 환급 불가

  // Advantage of General over Simplified (positive = General is better by X KRW)
  // General cashflow = -generalNetVatKrw (positive if refund), Simplified cashflow = -simplifiedPayableKrw
  const generalAdvantageKrw = simplifiedPayableKrw - generalNetVatKrw;

  // Break-even deductible purchases where General beats Simplified
  // GeneralNet = 0.1*D - 0.1*P <= simplifiedPayableKrw => P >= D - simplifiedPayableKrw*10
  const breakEvenPurchaseKrw = Math.max(0, domesticSalesKrw - simplifiedPayableKrw * 10);

  return {
    zeroRatedExportKrw: roundKrw(zeroRatedExportKrw),
    domesticSalesKrw: roundKrw(domesticSalesKrw),
    deductiblePurchasesKrw: roundKrw(deductiblePurchasesKrw),
    totalSalesKrw: roundKrw(totalSalesKrw),
    exportSharePct: Number(exportSharePct.toFixed(1)),
    generalOutputVatKrw: roundKrw(generalOutputVatKrw),
    generalInputVatKrw: roundKrw(generalInputVatKrw),
    generalNetVatKrw: roundKrw(generalNetVatKrw),
    generalRefundKrw: roundKrw(generalRefundKrw),
    generalPayableKrw: roundKrw(generalPayableKrw),
    earlyRefundEligible: zeroRatedExportKrw > 0 && generalRefundKrw > 0 && isEarlyRefund,
    earlyRefundDays: 15,
    simplifiedExempt,
    simplifiedPayableKrw: roundKrw(simplifiedPayableKrw),
    simplifiedRefundKrw,
    generalAdvantageKrw: roundKrw(generalAdvantageKrw),
    recommendedType: generalAdvantageKrw > 0 ? '일반과세자 (영세율 환급 유리)' : '간이과세자 (납부세액 유리)',
    breakEvenPurchaseKrw: roundKrw(breakEvenPurchaseKrw),
  };
}

function escapeCsvCell(val) {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Batch FX Deposit Ledger (외화획득명세서 / 종합소득세 원화환산표) + UTF-8 BOM CSV
 */
export function buildFxLedgerAndCsv(entries = []) {
  const rows = entries.map((e, idx) => {
    const foreignAmount = clampNum(e.foreignAmount, 0);
    const feeForeign = clampNum(e.feeForeign, 0);
    const fxRate = clampNum(e.fxRate, 0.01);
    const grossKrw = roundKrw(foreignAmount * fxRate);
    const feeKrw = roundKrw(feeForeign * fxRate);
    const netKrw = Math.max(0, grossKrw - feeKrw);
    return {
      no: idx + 1,
      date: String(e.date || ''),
      source: String(e.source || '해외 거래처'),
      currency: String(e.currency || 'USD').toUpperCase(),
      foreignAmount: Number(foreignAmount.toFixed(2)),
      feeForeign: Number(feeForeign.toFixed(2)),
      fxRate: Number(fxRate.toFixed(2)),
      grossKrw,
      feeKrw,
      netKrw,
      zeroRated: e.zeroRated !== false,
    };
  });

  const totals = rows.reduce(
    (acc, r) => {
      acc.grossKrw += r.grossKrw;
      acc.feeKrw += r.feeKrw;
      acc.netKrw += r.netKrw;
      if (r.zeroRated) acc.zeroRatedKrw += r.grossKrw;
      return acc;
    },
    { grossKrw: 0, feeKrw: 0, netKrw: 0, zeroRatedKrw: 0 }
  );

  const header = ['순번', '입금일', '거래처/플랫폼', '통화', '입금외화', '수수료(외화)', '기준환율(KRW)', '원화환산총액(KRW)', '수수료(KRW)', '실수령원화(KRW)', '영세율적용'];
  const lines = [header.map(escapeCsvCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.no,
      r.date,
      r.source,
      r.currency,
      r.foreignAmount,
      r.feeForeign,
      r.fxRate,
      r.grossKrw,
      r.feeKrw,
      r.netKrw,
      r.zeroRated ? 'Y(0%)' : 'N',
    ].map(escapeCsvCell).join(','));
  }
  lines.push([
    '합계', '', `${rows.length}건`, '', '', '', '',
    totals.grossKrw, totals.feeKrw, totals.netKrw, `영세율 ${totals.zeroRatedKrw}원`,
  ].map(escapeCsvCell).join(','));

  const csvWithBom = '\uFEFF' + lines.join('\r\n');
  return { rows, totals, csvWithBom };
}
