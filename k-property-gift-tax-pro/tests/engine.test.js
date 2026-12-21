const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');

test('Acquisition tax: 1-house 750M linear interpolation & first-time buyer 2M deduction', () => {
  // 7.5억 => (7.5 * 2/3 - 3)% = 2.00% exactly
  const res = E.calculateAcquisitionTax({
    price: 750000000,
    propertyType: 'house',
    houseCountAfter: 1,
    isAdjustedArea: true,
    areaOver85: false,
    benefitType: 'first_time',
  });
  assert.equal(res.acqRate, 0.02);
  assert.equal(res.rawAcqTax, 15000000);
  assert.equal(res.benefitApplied, 2000000);
  assert.equal(res.acquisitionTax, 13000000);
  assert.equal(res.ruralSpecialTax, 0);
  assert.ok(res.totalCashNeeded > 750000000);
});

test('Acquisition tax: regulated 2-house 8% heavy rate + over 85m2 rural tax', () => {
  const res = E.calculateAcquisitionTax({
    price: 1000000000,
    propertyType: 'house',
    houseCountAfter: 2,
    isAdjustedArea: true,
    areaOver85: true,
  });
  assert.equal(res.acqRate, 0.08);
  assert.equal(res.acquisitionTax, 80000000);
  assert.equal(res.localEduTax, 4000000);
  assert.equal(res.ruralSpecialTax, 6000000);
  assert.equal(res.totalTax, 90000000);
});

test('Capital gains tax: 1-house <= 1.2B is 100% exempt', () => {
  const res = E.calculateCapitalGainsTax({
    salePrice: 1200000000,
    buyPrice: 700000000,
    expenses: 20000000,
    propertyType: 'house',
    isOneHouseExempt: true,
    holdYears: 5,
    liveYears: 5,
    houseCount: 1,
  });
  assert.equal(res.totalGain, 480000000);
  assert.equal(res.taxableGain, 0);
  assert.equal(res.totalTax, 0);
});

test('Capital gains tax: 1-house 1.5B apportionment + 10y hold/live 80% LTH deduction', () => {
  const res = E.calculateCapitalGainsTax({
    salePrice: 1500000000,
    buyPrice: 1000000000,
    expenses: 0,
    propertyType: 'house',
    isOneHouseExempt: true,
    holdYears: 10,
    liveYears: 10,
    houseCount: 1,
  });
  // Total gain 5억, taxable ratio = 3/15 = 20% => taxableGain = 1억
  assert.equal(res.taxableGain, 100000000);
  assert.equal(res.lthRate, 0.8);
  assert.equal(res.lthDeduction, 80000000);
  // incomeAmount = 20M, basicDeduction = 2.5M => taxBase = 17.5M
  assert.equal(res.taxBase, 17500000);
  // 17.5M * 15% - 1.26M = 1,365,000; local = 136,500 => total = 1,501,500
  assert.equal(res.nationalTax, 1365000);
  assert.equal(res.totalTax, 1501500);
});

test('Gift tax: adult child + 100M marriage/birth deduction makes 150M tax-free', () => {
  const res = E.calculateGiftTax({
    giftAmount: 150000000,
    relationship: 'adult_child',
    marriageBirthDeduction: 100000000,
  });
  assert.equal(res.totalDeduction, 150000000);
  assert.equal(res.taxBase, 0);
  assert.equal(res.finalTax, 0);
});

test('Gift tax: generation-skipping 30% surcharge + 3% filing credit', () => {
  const res = E.calculateGiftTax({
    giftAmount: 150000000,
    relationship: 'adult_child',
    marriageBirthDeduction: 0,
    skipGeneration: true,
    applyReportCredit: true,
  });
  // taxBase = 1억 => calcTax = 10M, skip 30% = 3M => gross 13M, 3% credit = 390,000 => 12,610,000
  assert.equal(res.taxBase, 100000000);
  assert.equal(res.calculatedTax, 10000000);
  assert.equal(res.skipSurcharge, 3000000);
  assert.equal(res.finalTax, 12610000);
});

test('Burdened gift vs simple gift comparison calculates savings accurately', () => {
  const cmp = E.compareBurdenedGift({
    propertyValue: 800000000,
    debtAmount: 300000000,
    originalBuyPrice: 600000000,
    relationship: 'adult_child',
    holdYears: 6,
    houseCount: 2,
  });
  assert.equal(cmp.netGiftValue, 500000000);
  assert.ok(cmp.simpleGiftTax > cmp.burdenedTotalTax);
  assert.ok(cmp.savingsWithBurdened > 0);
});

test('Inheritance tax: lump-sum 500M + spouse 500M + financial 200M + cohabiting 600M', () => {
  const res = E.calculateInheritanceTax({
    totalAssets: 2200000000,
    debtsAndFuneral: 100000000,
    hasSpouse: true,
    spouseActualInherited: 500000000,
    childCount: 2,
    netFinancialAssets: 1200000000,
    cohabitingHouseValue: 600000000,
    applyReportCredit: true,
  });
  // taxableEstate = 21억; deductions = 5억 + 5억 + 2억 + 6억 = 18억 => taxBase = 3억
  assert.equal(res.taxableEstate, 2100000000);
  assert.equal(res.totalDeduction, 1800000000);
  assert.equal(res.taxBase, 300000000);
  // 3억 * 20% - 1천만 = 5천만; 3% credit = 150만 => 4,850만
  assert.equal(res.calculatedTax, 50000000);
  assert.equal(res.finalTax, 48500000);
});

test('CSV export includes UTF-8 BOM and escapes commas', () => {
  const csv = E.buildSummaryCsv([
    { section: '취득세', label: '총 취득세, 교육세', amount: 15000000, note: '1주택' },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"총 취득세, 교육세"'));
});
