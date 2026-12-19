/* K-Biz n8n AI Automation Kit — ROI & Workflow Customizer Engine (UMD) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KBizN8nEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_FX_KRW = 1420;

  function clampNum(val, min, max, fallback) {
    var n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  function calculateRoi(opts) {
    var o = opts || {};
    var dailyRuns = clampNum(o.dailyRuns, 1, 50000, 40);
    var stepsPerRun = clampNum(o.stepsPerRun, 2, 50, 6);
    var manualMinutesPerRun = clampNum(o.manualMinutesPerRun, 0.5, 180, 4);
    var hourlyWageKrw = clampNum(o.hourlyWageKrw, 10320, 300000, 18000);
    var fxKrw = clampNum(o.fxKrw, 900, 2500, DEFAULT_FX_KRW);
    var selfHostVpsUsd = clampNum(o.selfHostVpsUsd, 0, 100, 5);

    var monthlyRuns = Math.round(dailyRuns * 30);
    var monthlyOps = Math.round(monthlyRuns * stepsPerRun);

    // Platform pricing models (2026 typical tiers)
    var n8nSelfHostUsd = selfHostVpsUsd;
    var n8nCloudUsd = monthlyRuns <= 2500 ? 24 : monthlyRuns <= 10000 ? 60 : 120;

    // Make charges per operation (~$10.59 per 10,000 ops)
    var makeUsd = Math.max(10.59, Math.ceil(monthlyOps / 10000) * 10.59);

    // Zapier charges per task (stepsPerRun - 1 billable actions per run)
    var zapierTasks = monthlyRuns * Math.max(1, stepsPerRun - 1);
    var zapierUsd = zapierTasks <= 750 ? 29.99
      : zapierTasks <= 2000 ? 73.50
      : zapierTasks <= 5000 ? 133.50
      : zapierTasks <= 10000 ? 193.50
      : Math.round((193.50 + ((zapierTasks - 10000) / 10000) * 140) * 100) / 100;

    var hoursSavedMonthly = Math.round((monthlyRuns * manualMinutesPerRun / 60) * 10) / 10;
    var laborSavedKrw = Math.round(hoursSavedMonthly * hourlyWageKrw);

    var n8nSelfHostKrw = Math.round(n8nSelfHostUsd * fxKrw);
    var n8nCloudKrw = Math.round(n8nCloudUsd * fxKrw);
    var makeKrw = Math.round(makeUsd * fxKrw);
    var zapierKrw = Math.round(zapierUsd * fxKrw);

    var softwareSavedVsZapierKrw = Math.max(0, zapierKrw - n8nSelfHostKrw);
    var softwareSavedVsMakeKrw = Math.max(0, makeKrw - n8nSelfHostKrw);
    var totalMonthlyBenefitKrw = Math.max(0, laborSavedKrw - n8nSelfHostKrw);
    var annualBenefitKrw = totalMonthlyBenefitKrw * 12;

    return {
      monthlyRuns: monthlyRuns,
      monthlyOps: monthlyOps,
      zapierTasks: zapierTasks,
      hoursSavedMonthly: hoursSavedMonthly,
      laborSavedKrw: laborSavedKrw,
      platforms: {
        n8nSelfHost: { usd: n8nSelfHostUsd, krw: n8nSelfHostKrw },
        n8nCloud: { usd: n8nCloudUsd, krw: n8nCloudKrw },
        make: { usd: Math.round(makeUsd * 100) / 100, krw: makeKrw },
        zapier: { usd: Math.round(zapierUsd * 100) / 100, krw: zapierKrw }
      },
      softwareSavedVsZapierKrw: softwareSavedVsZapierKrw,
      softwareSavedVsMakeKrw: softwareSavedVsMakeKrw,
      totalMonthlyBenefitKrw: totalMonthlyBenefitKrw,
      annualBenefitKrw: annualBenefitKrw
    };
  }

  function customizeWorkflow(workflow, opts) {
    var o = opts || {};
    var copy = JSON.parse(JSON.stringify(workflow));
    var scheduleHour = Math.round(clampNum(o.scheduleHourKst, 0, 23, 21));
    var marginThreshold = clampNum(o.marginThresholdPct, 1, 80, 15);
    var vatRatePct = clampNum(o.vatRatePct, 0, 30, 10);
    var vatDecimal = (vatRatePct / 100).toFixed(2);
    var telegramChatId = typeof o.telegramChatId === 'string' ? o.telegramChatId.trim() : '';
    var openaiModel = typeof o.openaiModel === 'string' && o.openaiModel.trim() ? o.openaiModel.trim() : 'gpt-4o-mini';

    if (Array.isArray(copy.nodes)) {
      copy.nodes.forEach(function (node) {
        if (!node || !node.parameters) return;

        // Update scheduleTrigger cron hour
        if (node.type === 'n8n-nodes-base.scheduleTrigger' &&
            node.parameters.rule && Array.isArray(node.parameters.rule.interval)) {
          node.parameters.rule.interval.forEach(function (iv) {
            if (iv && typeof iv.expression === 'string') {
              var parts = iv.expression.trim().split(/\s+/);
              if (parts.length === 5) {
                parts[1] = String(scheduleHour);
                iv.expression = parts.join(' ');
              }
            }
          });
        }

        // Update Code node constants
        if (node.type === 'n8n-nodes-base.code' && typeof node.parameters.jsCode === 'string') {
          node.parameters.jsCode = node.parameters.jsCode
            .replace(/const\s+MARGIN_ALERT_THRESHOLD\s*=\s*[\d.]+;/g, 'const MARGIN_ALERT_THRESHOLD = ' + marginThreshold + ';')
            .replace(/const\s+VAT_RATE\s*=\s*[\d.]+;/g, 'const VAT_RATE = ' + vatDecimal + ';');
        }

        // Update Telegram chatId placeholder if provided
        if (node.type === 'n8n-nodes-base.telegram' && telegramChatId) {
          node.parameters.chatId = telegramChatId;
        }

        // Update OpenAI model inside httpRequest jsonBody
        if (node.type === 'n8n-nodes-base.httpRequest' && typeof node.parameters.jsonBody === 'string') {
          node.parameters.jsonBody = node.parameters.jsonBody.replace(/'gpt-4o-mini'/g, "'" + openaiModel.replace(/'/g, '') + "'");
        }
      });
    }
    return copy;
  }

  return {
    calculateRoi: calculateRoi,
    customizeWorkflow: customizeWorkflow
  };
}));
