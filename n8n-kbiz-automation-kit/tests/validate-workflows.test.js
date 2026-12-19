'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const engine = require('../roi-engine.js');

const baseDir = path.resolve(__dirname, '..');
const wfDir = path.join(baseDir, 'workflows');
const files = fs.readdirSync(wfDir).filter(f => f.endsWith('.json')).sort();

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running K-Biz n8n Automation Kit Test Suite...');

test('1. Exactly 5 workflow JSON templates exist', () => {
  assert.strictEqual(files.length, 5, `Expected 5 workflows, got ${files.length}`);
});

const loadedWorkflows = [];

test('2. Every workflow matches n8n v1 schema with unique IDs/names and Asia/Seoul timezone', () => {
  for (const f of files) {
    const raw = fs.readFileSync(path.join(wfDir, f), 'utf8');
    const wf = JSON.parse(raw);
    loadedWorkflows.push({ file: f, wf, raw });
    assert.strictEqual(typeof wf.id, 'string');
    assert.strictEqual(typeof wf.name, 'string');
    assert.strictEqual(wf.active, false, `${f} must default to active: false`);
    assert.ok(Array.isArray(wf.nodes) && wf.nodes.length >= 5, `${f} must have >=5 nodes`);
    assert.strictEqual(wf.settings.timezone, 'Asia/Seoul');

    const ids = new Set();
    const names = new Set();
    for (const n of wf.nodes) {
      assert.ok(n.id && !ids.has(n.id), `Duplicate node id in ${f}: ${n.id}`);
      assert.ok(n.name && !names.has(n.name), `Duplicate node name in ${f}: ${n.name}`);
      assert.ok(typeof n.type === 'string' && n.type.startsWith('n8n-nodes-base.'), `Invalid node type in ${f}: ${n.type}`);
      assert.ok(Array.isArray(n.position) && n.position.length === 2, `Invalid position in ${f}`);
      ids.add(n.id);
      names.add(n.name);
    }
  }
});

test('3. Every workflow connection graph has zero dangling source/target references', () => {
  for (const { file, wf } of loadedWorkflows) {
    const nodeNames = new Set(wf.nodes.map(n => n.name));
    assert.ok(wf.connections && Object.keys(wf.connections).length >= 3, `${file} must define connections`);
    for (const [src, ports] of Object.entries(wf.connections)) {
      assert.ok(nodeNames.has(src), `Dangling source node "${src}" in ${file}`);
      assert.ok(Array.isArray(ports.main), `Missing main port in ${file} -> ${src}`);
      for (const branch of ports.main) {
        for (const edge of branch) {
          assert.ok(nodeNames.has(edge.node), `Dangling target node "${edge.node}" in ${file}`);
        }
      }
    }
  }
});

test('4. Every n8n Code node compiles cleanly as valid JavaScript', () => {
  let codeNodes = 0;
  for (const { file, wf } of loadedWorkflows) {
    for (const n of wf.nodes) {
      if (n.type === 'n8n-nodes-base.code') {
        codeNodes += 1;
        assert.ok(typeof n.parameters.jsCode === 'string' && n.parameters.jsCode.length > 40);
        // Compile-check JS body
        new Function('$input', '$json', '$env', n.parameters.jsCode);
      }
    }
  }
  assert.strictEqual(codeNodes, 5, 'Expected 5 Code nodes across the 5 workflows');
});

test('5. Zero hardcoded API keys, secrets, or real personal chat IDs', () => {
  const secretPatterns = [/sk-[a-zA-Z0-9]{20,}/, /ghp_[a-zA-Z0-9]{20,}/, /483527248/];
  for (const { file, raw } of loadedWorkflows) {
    for (const rx of secretPatterns) {
      assert.ok(!rx.test(raw), `Potential hardcoded secret in ${file}`);
    }
  }
});

test('6. Workflow 01 Code node calculates 2026 SmartStore/Coupang net margin accurately', () => {
  const wf1 = loadedWorkflows[0].wf;
  const codeNode = wf1.nodes.find(n => n.type === 'n8n-nodes-base.code');
  const fn = new Function('$input', codeNode.parameters.jsCode);
  const mockInput = {
    all: () => [
      { json: { productName: '텀블러', channel: 'smartstore', qty: 2, salePrice: 20000, unitCost: 9000, shippingCost: 3000, adSpend: 1000 } },
      { json: { productName: '저마진샘플', channel: 'coupang', qty: 1, salePrice: 10000, unitCost: 6500, shippingCost: 3000, adSpend: 500 } }
    ]
  };
  const out = fn(mockInput);
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].json.orderCount, 2);
  assert.strictEqual(out[0].json.totalRev, 50000);
  assert.strictEqual(out[0].json.hasAlert, true);
  assert.ok(out[0].json.alertSummary.includes('저마진샘플'));
});

test('7. ROI engine calculates monthly operations, platform costs, and labor savings accurately', () => {
  const res = engine.calculateRoi({
    dailyRuns: 50,
    stepsPerRun: 6,
    manualMinutesPerRun: 3,
    hourlyWageKrw: 20000,
    fxKrw: 1400,
    selfHostVpsUsd: 5
  });
  assert.strictEqual(res.monthlyRuns, 1500);
  assert.strictEqual(res.monthlyOps, 9000);
  assert.strictEqual(res.hoursSavedMonthly, 75);
  assert.strictEqual(res.laborSavedKrw, 1500000);
  assert.strictEqual(res.platforms.n8nSelfHost.krw, 7000);
  assert.ok(res.platforms.zapier.usd > res.platforms.n8nSelfHost.usd);
  assert.strictEqual(res.totalMonthlyBenefitKrw, 1493000);
  assert.strictEqual(res.annualBenefitKrw, 17916000);
});

test('8. customizeWorkflow injects KST hour, margin threshold, VAT rate, and Telegram chat ID immutably', () => {
  const orig = loadedWorkflows[0].wf;
  const origStr = JSON.stringify(orig);
  const custom = engine.customizeWorkflow(orig, {
    scheduleHourKst: 9,
    marginThresholdPct: 22,
    vatRatePct: 10,
    telegramChatId: '@my_seller_channel'
  });
  assert.strictEqual(JSON.stringify(orig), origStr, 'Original workflow must not be mutated');
  const cron = custom.nodes[0].parameters.rule.interval[0].expression;
  assert.strictEqual(cron, '0 9 * * *');
  const code = custom.nodes.find(n => n.type === 'n8n-nodes-base.code').parameters.jsCode;
  assert.ok(code.includes('const MARGIN_ALERT_THRESHOLD = 22;'));
  const tg = custom.nodes.find(n => n.type === 'n8n-nodes-base.telegram').parameters.chatId;
  assert.strictEqual(tg, '@my_seller_channel');
});

test('9. Distributable ZIP bundle exists and is non-empty', () => {
  const zipPath = path.join(baseDir, 'dist', 'kbiz-n8n-automation-kit-v1.0.0.zip');
  assert.ok(fs.existsSync(zipPath), 'ZIP bundle missing');
  assert.ok(fs.statSync(zipPath).size > 5000, 'ZIP bundle unexpectedly small');
});

console.log(`ALL ${passed}/${passed} TESTS PASSED.`);
