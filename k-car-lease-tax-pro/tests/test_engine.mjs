import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const E = require('../engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. Acquisition tax & EV 1.4M exemption + EV flat 130,000 KRW auto tax', () => {
  const ev = E.calcVehicleTaxes({
    vehiclePrice: 55000000, // supplyPrice = 50,000,000 -> 7% = 3,500,000 - 1,400,000 = 2,100,000
    vehicleType: 'passenger_ev',
    displacementCc: 0,
    bondDiscountRate: 0,
    annualPrepay: false
  });
  assert.equal(ev.rawAcqTax, 3500000);
  assert.equal(ev.acqExemption, 1400000);
  assert.equal(ev.acquisitionTax, 2100000);
  assert.equal(ev.annualAutoTax, 130000);
  assert.equal(ev.vatEligibleByVehicle, false);
});

test('2. Compact car (<=1000cc) 4% acq tax with 750k exemption & VAT credit eligibility', () => {
  const compact = E.calcVehicleTaxes({
    vehiclePrice: 22000000, // supplyPrice = 20,000,000 -> 4% = 800,000 - 750,000 = 50,000
    vehicleType: 'compact_car',
    displacementCc: 998,
    bondDiscountRate: 0,
    annualPrepay: false
  });
  assert.equal(compact.rawAcqTax, 800000);
  assert.equal(compact.acqExemption, 750000);
  assert.equal(compact.acquisitionTax, 50000);
  // 998 * 80 = 79,840 + 30% edu (23,952) = 103,792
  assert.equal(compact.annualAutoTax, 103792);
  assert.equal(compact.vatEligibleByVehicle, true);
});

test('3. Automobile tax displacement brackets & 3rd-year+ age discount', () => {
  const y1 = E.calcVehicleTaxes({ vehiclePrice: 40000000, vehicleType: 'passenger_ice', displacementCc: 2000, carAgeYear: 1 });
  const y5 = E.calcVehicleTaxes({ vehiclePrice: 40000000, vehicleType: 'passenger_ice', displacementCc: 2000, carAgeYear: 5 });
  // Year 1: 2000 * 200 = 400,000 + 120,000 = 520,000
  assert.equal(y1.annualAutoTax, 520000);
  // Year 5: 15% discount -> 340,000 + 102,000 = 442,000
  assert.equal(y5.ageDiscountRate, 0.15);
  assert.equal(y5.annualAutoTax, 442000);
});

test('4. Corporate business vehicle: 8M dep cap, carryover, green plate >= 80M', () => {
  const res = E.calcBusinessCarTax({
    entityType: 'corp',
    acquisitionMode: 'purchase',
    vehicleType: 'passenger_ice',
    vehiclePrice: 85000000, // 5yr dep = 17,000,000
    annualOperatingCost: 5000000,
    hasDrivingLog: true,
    businessUseRatioPct: 100,
    marginalTaxRatePct: 20.9,
    hasBizInsurance: true
  });
  assert.equal(res.greenPlateRequired, true);
  assert.equal(res.deductibleDepreciation, 8000000);
  assert.equal(res.carryoverDepreciation, 9000000);
  assert.equal(res.deductibleOperating, 5000000);
  assert.equal(res.totalDeductible, 13000000);
  assert.equal(res.vatCreditEligible, false);
  assert.equal(res.incomeOrCorpTaxSaving, Math.round(13000000 * 0.209));
});

test('5. No driving log caps total car expense at 15,000,000 KRW', () => {
  const res = E.calcBusinessCarTax({
    entityType: 'corp',
    acquisitionMode: 'lease',
    vehicleType: 'passenger_ice',
    vehiclePrice: 60000000,
    annualLeaseOrRentFee: 18000000,
    annualOperatingCost: 6000000, // total = 24,000,000 -> ratio = 15/24 = 62.5%
    hasDrivingLog: false,
    marginalTaxRatePct: 20.9,
    hasBizInsurance: true
  });
  assert.equal(res.effectiveBizRatioPct, 62.5);
  assert.ok(res.disallowedPersonal > 8000000);
  assert.ok(res.deductibleDepreciation <= 8000000);
});

test('6. Corporate missing business-only insurance disallows 100% of expenses', () => {
  const res = E.calcBusinessCarTax({
    entityType: 'corp',
    acquisitionMode: 'purchase',
    vehicleType: 'passenger_ice',
    vehiclePrice: 50000000,
    annualOperatingCost: 4000000,
    hasDrivingLog: true,
    businessUseRatioPct: 90,
    hasBizInsurance: false
  });
  assert.equal(res.totalDeductible, 0);
  assert.equal(res.incomeOrCorpTaxSaving, 0);
  assert.ok(res.insuranceWarning.includes('100%'));
});

test('7. 9-seater van qualifies for VAT input tax credit', () => {
  const res = E.calcBusinessCarTax({
    entityType: 'sole',
    acquisitionMode: 'purchase',
    vehicleType: 'van_9plus',
    vehiclePrice: 52000000,
    annualOperatingCost: 4000000,
    hasDrivingLog: true,
    businessUseRatioPct: 100,
    marginalTaxRatePct: 38.5,
    hasBizInsurance: true
  });
  assert.equal(res.vatCreditEligible, true);
  assert.ok(res.annualVatCredit > 0);
  assert.equal(res.greenPlateRequired, false);
});

test('8. 4-Mode TCO comparator returns all 4 modes sorted with valid bestModeId', () => {
  const res = E.compareAcquisitionModes({
    vehiclePrice: 48000000,
    vehicleType: 'passenger_hev',
    displacementCc: 1598,
    termMonths: 48,
    downPayment: 10000000,
    residualRatePct: 48,
    isBusiness: true,
    entityType: 'corp',
    marginalTaxRatePct: 20.9,
    hasDrivingLog: true,
    businessUseRatioPct: 85
  });
  assert.equal(res.modes.length, 4);
  assert.ok(['cash', 'installment', 'lease', 'rent'].includes(res.bestModeId));
  res.modes.forEach((m) => {
    assert.ok(Number.isFinite(m.netTco) && m.netTco > 0);
    assert.ok(m.taxSaving > 0);
  });
});

test('9. Powertrain ICE vs HEV vs EV comparator computes break-even years', () => {
  const res = E.comparePowertrains({
    annualKm: 20000,
    years: 5,
    fuelPrice: 1700,
    kwhPrice: 320,
    icePrice: 38000000,
    iceCc: 1998,
    iceEff: 11.5,
    hevPrice: 43000000,
    hevCc: 1598,
    hevEff: 17.5,
    evPrice: 54000000,
    evSubsidy: 7500000,
    evEff: 5.3
  });
  assert.equal(res.rows.length, 3);
  assert.ok(res.hevBreakEvenYears !== null && res.hevBreakEvenYears > 0);
  assert.ok(res.evBreakEvenYears !== null && res.evBreakEvenYears > 0);
});

test('10. NTS driving log summary & UTF-8 BOM CSV export', () => {
  const entries = [
    { date: '2026-03-01', dept: '영업', driver: '홍길동', startOdo: 1000, endOdo: 1050, purpose: 'commute', note: '출근' },
    { date: '2026-03-02', dept: '영업', driver: '홍길동', startOdo: 1050, endOdo: 1200, purpose: 'business', note: '거래처' },
    { date: '2026-03-03', dept: '영업', driver: '홍길동', startOdo: 1200, endOdo: 1250, purpose: 'personal', note: '개인' }
  ];
  const summary = E.buildDrivingLogSummary(entries);
  assert.equal(summary.totalKm, 250);
  assert.equal(summary.commuteKm, 50);
  assert.equal(summary.generalBizKm, 150);
  assert.equal(summary.businessKm, 200);
  assert.equal(summary.personalKm, 50);
  assert.equal(summary.businessUseRatioPct, 80);

  const csv = E.exportDrivingLogCsv({ carModel: 'G80', plateNumber: '123허4567' }, entries);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('국세청 표준 업무용승용차 운행기록부'));
  assert.ok(csv.includes('업무사용비율: 80%'));
  assert.ok(csv.includes('합계'));
});

console.log(`\nALL ${passed}/10 TESTS PASSED!`);
