import assert from 'node:assert/strict';
import {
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
} from '../csv-engine.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS: ${name}`);
}

test('1. decodeBytesAuto detects UTF-8 BOM and plain UTF-8', () => {
  const bomBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...Buffer.from('상품명,가격\n마우스,39900', 'utf8')]);
  const resBom = decodeBytesAuto(bomBytes);
  assert.equal(resBom.encoding, 'utf-8-bom');
  assert.equal(resBom.hadBom, true);
  assert.equal(resBom.repairedFromEucKr, false);
  assert.match(resBom.text, /^상품명,가격/);

  const plainBytes = new Uint8Array(Buffer.from('주문번호,수취인\n1001,김민수', 'utf8'));
  const resPlain = decodeBytesAuto(plainBytes);
  assert.equal(resPlain.encoding, 'utf-8');
  assert.equal(resPlain.repairedFromEucKr, false);
});

test('2. decodeBytesAuto auto-repairs EUC-KR/CP949 bytes to Hangul', () => {
  // EUC-KR bytes for "한글,테스트" => c7 d1 b1 db 2c c5 d7 bd ba c6 ae
  const eucBytes = new Uint8Array([0xc7, 0xd1, 0xb1, 0xdb, 0x2c, 0xc5, 0xd7, 0xbd, 0xba, 0xc6, 0xae]);
  const res = decodeBytesAuto(eucBytes);
  assert.equal(res.encoding, 'euc-kr');
  assert.equal(res.repairedFromEucKr, true);
  assert.equal(res.text, '한글,테스트');
  assert.equal(res.stats.hangul, 5);
});

test('3. detectDelimiter & parseDelimited handle RFC-4180 quotes, commas, and newlines', () => {
  const csv = '상품명,설명,가격\n"무선 마우스, 블랙","줄바꿈\n포함 ""특가"" 상품","39,900"\n충전기,기본,29800\n\n';
  assert.equal(detectDelimiter(csv), ',');
  const parsed = parseDelimited(csv);
  assert.deepEqual(parsed.headers, ['상품명', '설명', '가격']);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0][0], '무선 마우스, 블랙');
  assert.equal(parsed.rows[0][1], '줄바꿈\n포함 "특가" 상품');
  assert.equal(parsed.rows[0][2], '39,900');

  const tsv = 'A\tB\tC\n1\t2\t3\n4\t5\t6';
  assert.equal(detectDelimiter(tsv), '\t');
  assert.equal(parseDelimited(tsv).rows.length, 2);
});

test('4. serializeCsv outputs UTF-8 BOM and escapes special characters', () => {
  const out = serializeCsv(['이름', '메모'], [['김철수', '문앞, "빠른배송"']], { includeBom: true });
  assert.equal(out.startsWith('\uFEFF'), true);
  const reparsed = parseDelimited(out);
  assert.deepEqual(reparsed.rows[0], ['김철수', '문앞, "빠른배송"']);
});

test('5. mergeTables supports union and intersection modes with source tagging', () => {
  const t1 = { name: 'smartstore.csv', headers: ['주문번호', '상품명', '수량'], rows: [['S1', '마우스', '1']] };
  const t2 = { name: 'coupang.csv', headers: ['주문번호', '상품명', '배송비'], rows: [['C1', '충전기', '3000']] };

  const union = mergeTables([t1, t2], { mode: 'union', addSourceCol: true });
  assert.deepEqual(union.headers, ['_출처파일', '주문번호', '상품명', '수량', '배송비']);
  assert.equal(union.rows.length, 2);
  assert.deepEqual(union.rows[0], ['smartstore.csv', 'S1', '마우스', '1', '']);
  assert.deepEqual(union.rows[1], ['coupang.csv', 'C1', '충전기', '', '3000']);

  const inter = mergeTables([t1, t2], { mode: 'intersection', addSourceCol: false });
  assert.deepEqual(inter.headers, ['주문번호', '상품명']);
  assert.deepEqual(inter.rows, [['S1', '마우스'], ['C1', '충전기']]);
});

test('6. normalizeKoreanPhone handles 010, +82, 050X safe numbers, Seoul 02, and regional', () => {
  assert.equal(normalizeKoreanPhone('01012345678'), '010-1234-5678');
  assert.equal(normalizeKoreanPhone('+82 10 3344 7788'), '010-3344-7788');
  assert.equal(normalizeKoreanPhone('050712345678'), '0507-1234-5678');
  assert.equal(normalizeKoreanPhone('0212345678'), '02-1234-5678');
  assert.equal(normalizeKoreanPhone('031 777 8899'), '031-777-8899');
});

test('7. normalizeCurrency & normalizeDate standardize Korean formats', () => {
  assert.equal(normalizeCurrency('₩39,900원'), '39900');
  assert.equal(normalizeCurrency('-4,500원'), '-4500');
  assert.equal(normalizeCurrency('1,250,000'), '1250000');
  assert.equal(normalizeCurrency('상품명'), '상품명');

  assert.equal(normalizeDate('2026.12.20'), '2026-12-20');
  assert.equal(normalizeDate('2026/3/5 14:22:00'), '2026-03-05');
  assert.equal(normalizeDate('2026년 7월 2일'), '2026-07-02');
  assert.equal(normalizeDate('20261109'), '2026-11-09');
});

test('8. deduplicateRows supports keep-first and keep-last', () => {
  const headers = ['주문번호', '상태'];
  const rows = [
    ['ORD-1', '결제완료'],
    ['ORD-1', '배송중'],
    ['ORD-2', '결제완료']
  ];
  const first = deduplicateRows(headers, rows, ['주문번호'], { keep: 'first' });
  assert.equal(first.removedCount, 1);
  assert.equal(first.rows[0][1], '결제완료');

  const last = deduplicateRows(headers, rows, ['주문번호'], { keep: 'last' });
  assert.equal(last.removedCount, 1);
  assert.equal(last.rows[0][1], '배송중');
});

test('9. cleanTable trims whitespace, drops empty rows, and normalizes cells', () => {
  const parsed = parseDelimited(DEMO_PRESETS.dirty_crm.files[0].csv);
  const cleaned = cleanTable(parsed.headers, parsed.rows);
  assert.equal(cleaned.stats.emptyRowsRemoved, 1);
  assert.ok(cleaned.stats.cellsChanged >= 8);
  assert.equal(cleaned.rows[0][0], '강하늘');
  assert.equal(cleaned.rows[0][1], '010-9988-7766');
  assert.equal(cleaned.rows[0][2], '2026-03-15');
  assert.equal(cleaned.rows[0][3], '1250000');
});

test('10. autoMapCourierColumns & convertToCourierFormat validate all 4 Korean couriers', () => {
  const tables = DEMO_PRESETS.orders_merge.files.map((f) => ({
    name: f.name,
    ...parseDelimited(f.csv)
  }));
  const merged = mergeTables(tables, { mode: 'union', addSourceCol: true });
  for (const key of Object.keys(COURIER_PRESETS)) {
    const map = autoMapCourierColumns(merged.headers, key);
    assert.equal(map.recipient, '수취인명');
    assert.equal(map.phone, '수취인연락처1');
    assert.equal(map.address, '통합배송지');
    assert.equal(map.product, '상품명');

    const res = convertToCourierFormat(merged.headers, merged.rows, key, map);
    assert.equal(res.rows.length, merged.rows.length);
    // Row with missing address (한소희) must be flagged
    assert.ok(res.warnings.some((w) => w.type === 'missing_address'));
  }
});

test('11. pivotAggregate computes accurate sums, counts, averages, and share%', () => {
  const parsed = parseDelimited(DEMO_PRESETS.bank_cp949.files[0].csv);
  const pivot = pivotAggregate(parsed.headers, parsed.rows, {
    groupByCol: '구분',
    valueCol: '결제금액',
    sortBy: 'sum_desc'
  });
  assert.equal(pivot.totalCount, 6);
  assert.equal(pivot.totalSum, 1097500);
  assert.equal(pivot.groups[0].key, '광고선전비');
  assert.equal(pivot.groups[0].sum, 560000);
  assert.equal(pivot.groups[0].count, 2);
  assert.equal(parseNumericValue('₩250,000원'), 250000);
});

console.log(`\nALL ${passed} TESTS PASSED.`);
