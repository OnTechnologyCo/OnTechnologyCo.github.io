'use strict';

const assert = require('assert');
const engine = require('../doc-engine.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}

test('1. Korean RRN date & gender validation', () => {
  assert.strictEqual(engine.isValidRrn('900101-1234567'), true);
  assert.strictEqual(engine.isValidRrn('011231-4123456'), true);
  assert.strictEqual(engine.isValidRrn('901301-1234567'), false); // invalid month 13
  assert.strictEqual(engine.isValidRrn('900101-9234567'), false); // invalid gender 9
  assert.strictEqual(engine.isValidRrn('900101-12345'), false);
});

test('2. NTS 10-digit Korean Business Registration Number checksum', () => {
  assert.strictEqual(engine.isValidKoreanBrn('220-81-62517'), true); // Naver valid checksum
  assert.strictEqual(engine.isValidKoreanBrn('124-81-00998'), true); // Samsung Electronics valid checksum
  assert.strictEqual(engine.isValidKoreanBrn('220-81-62518'), false); // tampered check digit
});

test('3. Luhn credit card validation', () => {
  assert.strictEqual(engine.isValidLuhn('4532-0151-1283-0366'), true);
  assert.strictEqual(engine.isValidLuhn('4532-0151-1283-0367'), false);
});

test('4. scanAndMaskPii partial mode detects all 6 Korean PII types accurately', () => {
  const sample = [
    '성명: 김민수',
    '주민번호: 900512-1234567',
    '연락처: 010-4821-9034 / 사무실 02-3456-7890',
    '이메일: minsu.kim@ontech.co.kr',
    '법인카드: 4532-0151-1283-0366',
    '사업자번호: 220-81-62517',
    '입금계좌: 110-482-901234'
  ].join('\n');

  const res = engine.scanAndMaskPii(sample, { mode: 'partial' });
  assert.strictEqual(res.byType.rrn, 1);
  assert.strictEqual(res.byType.phone, 2);
  assert.strictEqual(res.byType.email, 1);
  assert.strictEqual(res.byType.card, 1);
  assert.strictEqual(res.byType.brn, 1);
  assert.strictEqual(res.byType.account, 1);
  assert.strictEqual(res.totalMatches, 7);
  assert.strictEqual(res.riskLevel, '고위험');

  assert.ok(res.maskedText.includes('900512-1******'));
  assert.ok(res.maskedText.includes('010-****-9034'));
  assert.ok(res.maskedText.includes('02-****-7890'));
  assert.ok(res.maskedText.includes('mi*******@ontech.co.kr'));
  assert.ok(res.maskedText.includes('4532-****-****-0366'));
  assert.ok(res.maskedText.includes('220-**-*****'));
  assert.ok(res.maskedText.includes('110-*****-234'));
  assert.ok(!res.maskedText.includes('900512-1234567'));
});

test('5. scanAndMaskPii full and hash modes work cleanly', () => {
  const input = '담당자 010-1234-5678 / test@example.com';
  const full = engine.scanAndMaskPii(input, { mode: 'full' });
  assert.strictEqual(full.maskedText, '담당자 [휴대폰·전화번호] / [이메일 주소]');

  const hashed = engine.scanAndMaskPii(input, { mode: 'hash' });
  assert.match(hashed.maskedText, /\[PHONE#[0-9a-f]{6}\]/);
  assert.match(hashed.maskedText, /\[EMAIL#[0-9a-f]{6}\]/);
});

test('6. RFC-4180 CSV parsing, quoting, and bulk PII sanitization with UTF-8 BOM', () => {
  const csv = [
    '이름,주민번호,연락처,비고',
    '"김철수, 대리",880315-1098765,010-9988-7766,"이메일: cs.kim@company.kr"',
    '이영희,920720-2345678,010-2233-4455,계좌 302-1234-5678-91'
  ].join('\n');

  const res = engine.sanitizeCsv(csv, { mode: 'partial' });
  assert.strictEqual(res.rowCount, 2);
  assert.strictEqual(res.totalMatches, 6);
  assert.strictEqual(res.byType.rrn, 2);
  assert.strictEqual(res.byType.phone, 2);
  assert.strictEqual(res.byType.email, 1);
  assert.strictEqual(res.byType.account, 1);
  assert.ok(res.maskedCsv.startsWith('\uFEFF'), 'Must include UTF-8 BOM for Excel');
  assert.ok(res.maskedCsv.includes('"김철수, 대리"'), 'Quoted comma preserved');
  assert.ok(!res.maskedCsv.includes('880315-1098765'));
  assert.strictEqual(res.columnReport.length, 3);
});

test('7. parsePageRange handles ranges, singles, deduplication, and errors', () => {
  assert.deepStrictEqual(engine.parsePageRange('1-3, 5, 2', 10), [0, 1, 2, 4]);
  assert.deepStrictEqual(engine.parsePageRange('', 4), [0, 1, 2, 3]);
  assert.throws(() => engine.parsePageRange('1-12', 10), /잘못된 페이지 범위/);
  assert.throws(() => engine.parsePageRange('abc', 10), /해석할 수 없는/);
});

test('8. Pure-JS buildPdfFromJpegs produces valid PDF 1.4 binary with xref and EOF', () => {
  // Minimal fake JPEG payload for binary framing check
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]);
  const pdfBytes = engine.buildPdfFromJpegs([
    { bytes: fakeJpeg, width: 800, height: 600 },
    { bytes: fakeJpeg, width: 600, height: 900 }
  ]);
  assert.ok(pdfBytes instanceof Uint8Array);
  const text = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-1.4\n'), 'PDF header');
  assert.ok(text.includes('/Count 2'), '2 pages');
  assert.ok(text.includes('/Filter /DCTDecode'), 'JPEG stream');
  assert.ok(text.includes('xref\n0 9\n'), '9 objects (0..8)');
  assert.ok(text.trimEnd().endsWith('%%EOF'), 'PDF EOF');
});

test('9. generateStampSvg supports square, round, and oval Korean seals', () => {
  const sq = engine.generateStampSvg({ text: '온테크', shape: 'square', color: '#c81e1e', size: 200 });
  assert.ok(sq.startsWith('<svg ') && sq.includes('</svg>'));
  assert.ok(sq.includes('온') && sq.includes('인'));

  const rd = engine.generateStampSvg({ text: '주식회사 온테크', shape: 'round', subText: '대표이사인' });
  assert.ok(rd.includes('<circle') && rd.includes('주식회사 온테크') && rd.includes('대표이') && rd.includes('사인'));

  const ov = engine.generateStampSvg({ text: '홍길동', shape: 'oval' });
  assert.ok(ov.includes('<ellipse') && ov.includes('홍') && ov.includes('동'));
});

console.log(`\nALL_TESTS_PASS: ${passed}/9`);
