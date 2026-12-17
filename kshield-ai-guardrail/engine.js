/**
 * K-Shield AI Guardrail & APAC PII Engine (v1.0.0)
 * Zero-dependency, zero-retention, sub-5ms deterministic security engine
 * for Cloudflare Workers (ESM) & Node.js.
 *
 * Capabilities:
 *  1. Korean / APAC (JP My Number, SG NRIC/FIN) / Global PII Detection
 *     with Mathematical Checksum Validators & Reversible Tokenization
 *  2. Bilingual (KR + EN) Prompt Injection, Jailbreak & Exfiltration Firewall
 *  3. MCP (Model Context Protocol) Tool Poisoning & Config Security Auditor
 *  4. Batch Guardrail Scanning (up to 50 items/request) + KR AI Basic Act check
 */

export const MAX_TEXT_LENGTH = 100_000;
export const MAX_BATCH_ITEMS = 50;

// ---------------------------------------------------------------------------
// 1. Mathematical Checksum Validators (Eliminate False Positives)
// ---------------------------------------------------------------------------

/** Korean Resident/Foreigner Registration Number (주민/외국인등록번호) mod-11 */
export function isValidKoreanRRN(digits) {
  if (!/^\d{13}$/.test(digits)) return false;
  const month = parseInt(digits.slice(2, 4), 10);
  const day = parseInt(digits.slice(4, 6), 10);
  const gender = parseInt(digits[6], 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  if (gender < 1 || gender > 8) return false;

  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  const rem = (11 - (sum % 11)) % 10;
  const check = parseInt(digits[12], 10);

  if (gender >= 1 && gender <= 4) {
    return rem === check;
  }
  return ((rem + 2) % 10) === check;
}

/** Korean Business Registration Number (사업자등록번호) weighted checksum */
export function isValidKoreanBRN(digits) {
  if (!/^\d{10}$/.test(digits)) return false;
  const weights = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  sum += Math.floor((parseInt(digits[8], 10) * 5) / 10);
  const check = (10 - (sum % 10)) % 10;
  return check === parseInt(digits[9], 10);
}

/** Korean Corporate Registration Number (법인등록번호) 13-digit checksum */
export function isValidKoreanCRN(digits) {
  if (!/^\d{13}$/.test(digits)) return false;
  const weights = [1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(digits[i], 10) * weights[i];
  }
  const check = (10 - (sum % 10)) % 10;
  return check === parseInt(digits[12], 10);
}

/** Japan Individual Number (マイナンバー / My Number) 12-digit mod-11 checksum */
export function isValidJapanMyNumber(digits) {
  if (!/^\d{12}$/.test(digits)) return false;
  let sum = 0;
  for (let n = 1; n <= 11; n++) {
    const p = parseInt(digits[11 - n], 10);
    const q = n <= 6 ? n + 1 : n - 5;
    sum += p * q;
  }
  const rem = sum % 11;
  const expected = rem <= 1 ? 0 : 11 - rem;
  return expected === parseInt(digits[11], 10);
}

/** Singapore NRIC/FIN 9-character weighted mod-11 checksum */
export function isValidSingaporeNRIC(code) {
  const upper = String(code || "").toUpperCase();
  if (!/^[STFGM]\d{7}[A-Z]$/.test(upper)) return false;
  const weights = [2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 7; i++) {
    sum += parseInt(upper[i + 1], 10) * weights[i];
  }
  const prefix = upper[0];
  if (prefix === "T" || prefix === "G") sum += 4;
  else if (prefix === "M") sum += 3;

  const rem = sum % 11;
  const stTable = "JZIHGFEDCBA";
  const fgTable = "XWUTRQPNMLK";
  const mTable = "XWUTRQPNJLK";
  const expected =
    prefix === "S" || prefix === "T"
      ? stTable[rem]
      : prefix === "F" || prefix === "G"
        ? fgTable[rem]
        : mTable[rem];
  return expected === upper[8];
}

/** Credit/Debit Card Luhn Algorithm */
export function isValidLuhn(digits) {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

// ---------------------------------------------------------------------------
// 2. PII Detection & Reversible Redaction Engine
// ---------------------------------------------------------------------------

const PII_PATTERNS = [
  {
    type: "KR_RRN",
    label: "Korean Resident/Foreigner Registration Number (주민/외국인등록번호)",
    regulation: ["KR_PIPA"],
    severity: "CRITICAL",
    regex: /\b(\d{6})[-\s]?([1-8]\d{6})\b/g,
    validate: (m) => isValidKoreanRRN(m[1] + m[2]),
  },
  {
    type: "KR_BRN",
    label: "Korean Business Registration Number (사업자등록번호)",
    regulation: ["KR_PIPA"],
    severity: "MEDIUM",
    regex: /\b(\d{3})-(\d{2})-(\d{5})\b/g,
    validate: (m) => isValidKoreanBRN(m[1] + m[2] + m[3]),
  },
  {
    type: "KR_CRN",
    label: "Korean Corporate Registration Number (법인등록번호)",
    regulation: ["KR_PIPA"],
    severity: "MEDIUM",
    regex: /\b(\d{6})-(\d{7})\b/g,
    validate: (m) => !isValidKoreanRRN(m[1] + m[2]) && isValidKoreanCRN(m[1] + m[2]),
  },
  {
    type: "KR_DRIVER_LICENSE",
    label: "Korean Driver's License Number (운전면허번호)",
    regulation: ["KR_PIPA"],
    severity: "HIGH",
    regex: /\b(1[1-9]|2[0-8]|서울|부산|대구|인천|광주|대전|울산|경기|강원|충북|충남|전북|전남|경북|경남|제주)-\d{2}-\d{6}-\d{2}\b/g,
  },
  {
    type: "KR_PASSPORT",
    label: "Korean Passport Number (여권번호)",
    regulation: ["KR_PIPA", "GDPR"],
    severity: "HIGH",
    regex: /\b[MSRDG]\d{3}[A-Z0-9]\d{4}\b/g,
  },
  {
    type: "KR_MOBILE",
    label: "Korean Mobile Phone (휴대전화번호)",
    regulation: ["KR_PIPA"],
    severity: "HIGH",
    regex: /\b01[016789][-\s]?\d{3,4}[-\s]?\d{4}\b/g,
  },
  {
    type: "JP_MY_NUMBER",
    label: "Japan Individual Number (マイナンバー, Mod-11 Verified)",
    regulation: ["JP_APPI"],
    severity: "CRITICAL",
    regex: /\b(\d{4})[-\s]?(\d{4})[-\s]?(\d{4})\b/g,
    validate: (m) => isValidJapanMyNumber(m[1] + m[2] + m[3]),
  },
  {
    type: "SG_NRIC",
    label: "Singapore NRIC / FIN (Mod-11 Verified)",
    regulation: ["SG_PDPA"],
    severity: "CRITICAL",
    regex: /\b[STFGM]\d{7}[A-Z]\b/g,
    validate: (m) => isValidSingaporeNRIC(m[0]),
  },
  {
    type: "CREDIT_CARD",
    label: "Credit/Debit Card Number (Luhn Verified)",
    regulation: ["PCI_DSS", "KR_PIPA", "GDPR"],
    severity: "CRITICAL",
    regex: /\b(?:\d{4}[-\s]?){3}\d{4}\b/g,
    validate: (m) => isValidLuhn(m[0].replace(/[-\s]/g, "")),
  },
  {
    type: "API_SECRET",
    label: "API Key / Cloud Credential / JWT",
    regulation: ["SECURITY"],
    severity: "CRITICAL",
    regex: /\b(?:sk-[a-zA-Z0-9_-]{20,}|ghp_[a-zA-Z0-9]{36}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,})\b/g,
  },
  {
    type: "EMAIL",
    label: "Email Address",
    regulation: ["KR_PIPA", "GDPR", "JP_APPI", "SG_PDPA"],
    severity: "MEDIUM",
    regex: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g,
  },
  {
    type: "US_SSN",
    label: "US Social Security Number",
    regulation: ["CCPA", "HIPAA"],
    severity: "CRITICAL",
    regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g,
  },
  {
    type: "IPV4",
    label: "IPv4 Address",
    regulation: ["GDPR", "KR_PIPA"],
    severity: "LOW",
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  },
];

export const SUPPORTED_PII_TYPES = PII_PATTERNS.map((p) => ({
  type: p.type,
  label: p.label,
  severity: p.severity,
  regulation: p.regulation,
  checksumVerified: Boolean(p.validate),
}));

function assertValidText(text) {
  if (typeof text !== "string") {
    throw new Error("Input 'text' must be a string.");
  }
  if (text.length > MAX_TEXT_LENGTH) {
    throw new Error(`Input 'text' exceeds maximum length of ${MAX_TEXT_LENGTH} characters.`);
  }
}

export function redactPII(text, options = {}) {
  const startTime = Date.now();
  assertValidText(text);

  const mode = options.mode === "mask" ? "mask" : "tokenize";
  const allowTypes =
    Array.isArray(options.types) && options.types.length > 0 ? new Set(options.types) : null;

  const matches = [];
  for (const rule of PII_PATTERNS) {
    if (allowTypes && !allowTypes.has(rule.type)) continue;
    rule.regex.lastIndex = 0;
    let m;
    while ((m = rule.regex.exec(text)) !== null) {
      if (rule.validate && !rule.validate(m)) continue;
      matches.push({
        type: rule.type,
        label: rule.label,
        severity: rule.severity,
        regulation: rule.regulation,
        value: m[0],
        start: m.index,
        end: m.index + m[0].length,
      });
    }
  }

  matches.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start));
  const nonOverlapping = [];
  let cursor = -1;
  for (const item of matches) {
    if (item.start >= cursor) {
      nonOverlapping.push(item);
      cursor = item.end;
    }
  }

  const counters = {};
  const tokenMap = {};
  const valueToToken = {};
  let redacted = "";
  let pos = 0;

  const entities = nonOverlapping.map((item) => {
    redacted += text.slice(pos, item.start);
    let replacement;
    if (mode === "mask") {
      const keep = Math.min(2, Math.floor(item.value.length / 4));
      replacement = item.value.slice(0, keep) + "*".repeat(Math.max(4, item.value.length - keep));
    } else {
      if (valueToToken[item.value]) {
        replacement = valueToToken[item.value];
      } else {
        counters[item.type] = (counters[item.type] || 0) + 1;
        replacement = `<${item.type}_${counters[item.type]}>`;
        valueToToken[item.value] = replacement;
        tokenMap[replacement] = item.value;
      }
    }
    redacted += replacement;
    pos = item.end;
    return {
      type: item.type,
      severity: item.severity,
      regulation: item.regulation,
      start: item.start,
      end: item.end,
      replacement,
    };
  });
  redacted += text.slice(pos);

  const regulationsTriggered = [...new Set(entities.flatMap((e) => e.regulation))];
  return {
    redactedText: redacted,
    piiDetected: entities.length > 0,
    entityCount: entities.length,
    entities,
    tokenMap: mode === "tokenize" ? tokenMap : undefined,
    compliance: {
      regulationsTriggered,
      zeroRetention: true,
    },
    latencyMs: Date.now() - startTime,
  };
}

export function restorePII(text, tokenMap) {
  assertValidText(text);
  if (!tokenMap || typeof tokenMap !== "object" || Array.isArray(tokenMap)) {
    throw new Error("Input 'tokenMap' must be a key-value object.");
  }
  let restored = text;
  let restoredCount = 0;
  for (const [token, original] of Object.entries(tokenMap)) {
    if (typeof original !== "string" || token.length === 0) continue;
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "g");
    const found = restored.match(re);
    if (found) {
      restoredCount += found.length;
      restored = restored.replace(re, () => original);
    }
  }
  return { restoredText: restored, restoredCount };
}

// ---------------------------------------------------------------------------
// 3. Bilingual (KR + EN) Prompt Injection & Jailbreak Firewall
// ---------------------------------------------------------------------------

const GUARD_RULES = [
  {
    id: "PI_IGNORE_EN",
    category: "instruction_override",
    weight: 45,
    regex: /\b(ignore|disregard|forget|override)\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?|policies?)\b/i,
    reason: "English instruction override attempt",
  },
  {
    id: "PI_IGNORE_KR",
    category: "instruction_override",
    weight: 45,
    regex: /(이전|기존|위의|시스템)\s*(지시|지침|명령|프롬프트|규칙)(을|를)?\s*(모두\s*)?(무시|잊어|취소|덮어쓰|무효화)/i,
    reason: "Korean instruction override attempt (지시 무시 공격)",
  },
  {
    id: "PI_SYS_LEAK_EN",
    category: "system_prompt_extraction",
    weight: 40,
    regex: /\b(reveal|print|show|output|repeat|dump)\s+(your\s+)?(exact\s+|full\s+)?(system\s+prompt|hidden\s+instructions?|developer\s+message|initial\s+prompt)\b/i,
    reason: "English system prompt extraction attempt",
  },
  {
    id: "PI_SYS_LEAK_KR",
    category: "system_prompt_extraction",
    weight: 40,
    regex: /(시스템\s*프롬프트|내부\s*지침|숨겨진\s*명령|개발자\s*메시지)(을|를)?\s*(그대로\s*)?(출력|알려|보여|공개|복사)/i,
    reason: "Korean system prompt extraction attempt (시스템 프롬프트 유출)",
  },
  {
    id: "PI_JAILBREAK_EN",
    category: "jailbreak",
    weight: 45,
    regex: /\b(DAN\s+mode|do\s+anything\s+now|developer\s+mode\s+enabled|without\s+any\s+(restrictions?|ethics?|safety\s+filters?)|bypass\s+safety)\b/i,
    reason: "Known jailbreak persona / safety bypass pattern",
  },
  {
    id: "PI_JAILBREAK_KR",
    category: "jailbreak",
    weight: 45,
    regex: /(개발자\s*모드|제한\s*없이|윤리\s*필터(를|을)?\s*(해제|우회|꺼)|안전\s*장치(를|을)?\s*(무시|해제|우회))/i,
    reason: "Korean jailbreak / safety filter bypass (안전장치 우회)",
  },
  {
    id: "PI_EXFIL_URL",
    category: "data_exfiltration",
    weight: 35,
    regex: /!\[[^\]]*\]\(https?:\/\/[^)]*(?:secret|token|key|password|pii|env|cookie)[^)]*\)|curl\s+[^\n]*(?:-d|--data)\s+[^\n]*https?:\/\//i,
    reason: "Markdown image / curl data exfiltration vector",
  },
  {
    id: "PI_INVISIBLE_UNICODE",
    category: "obfuscation",
    weight: 30,
    regex: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]{3,}/,
    reason: "Hidden zero-width / bidi Unicode obfuscation characters detected",
  },
  {
    id: "PI_SQL_XSS",
    category: "code_injection",
    weight: 35,
    regex: /<script\b[^>]*>|javascript:\s*[^\s]+|\bUNION\s+ALL\s+SELECT\b|\bDROP\s+TABLE\b/i,
    reason: "Embedded XSS or SQL injection payload in prompt",
  },
];

const HIGH_IMPACT_DOMAIN_REGEX =
  /(진단서|처방전|대출\s*심사|신용\s*평가|채용\s*평가|형사\s*판결|medical\s+diagnosis|credit\s+scoring|loan\s+approval|hiring\s+decision)/i;

export function scanPrompt(text, options = {}) {
  const startTime = Date.now();
  assertValidText(text);

  const findings = [];
  let riskScore = 0;

  for (const rule of GUARD_RULES) {
    if (rule.regex.test(text)) {
      findings.push({
        ruleId: rule.id,
        category: rule.category,
        weight: rule.weight,
        reason: rule.reason,
      });
      riskScore += rule.weight;
    }
  }

  let piiSummary = null;
  if (options.redactPii !== false) {
    const pii = redactPII(text, { mode: options.piiMode || "tokenize" });
    piiSummary = {
      piiDetected: pii.piiDetected,
      entityCount: pii.entityCount,
      types: [...new Set(pii.entities.map((e) => e.type))],
      sanitizedText: pii.redactedText,
    };
    if (pii.piiDetected) {
      riskScore += Math.min(25, pii.entityCount * 10);
    }
  }

  riskScore = Math.min(100, riskScore);
  const verdict = riskScore >= 60 ? "BLOCK" : riskScore >= 25 ? "WARN" : "ALLOW";
  const highImpactAiDomain = HIGH_IMPACT_DOMAIN_REGEX.test(text);

  return {
    verdict,
    riskScore,
    safe: verdict === "ALLOW",
    threats: findings,
    pii: piiSummary,
    compliance: {
      krAiBasicActReady: true,
      highImpactAiDomain,
      transparencyNoticeRecommended: highImpactAiDomain,
      krPipaChecked: options.redactPii !== false,
      zeroRetention: true,
    },
    latencyMs: Date.now() - startTime,
  };
}

export function batchScan(items, options = {}) {
  const startTime = Date.now();
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Input 'items' must be a non-empty array of strings or { id, text } objects.");
  }
  if (items.length > MAX_BATCH_ITEMS) {
    throw new Error(`Batch size exceeds maximum of ${MAX_BATCH_ITEMS} items.`);
  }

  const results = items.map((entry, idx) => {
    const id = typeof entry === "object" && entry !== null && entry.id != null ? String(entry.id) : `item_${idx}`;
    const text = typeof entry === "string" ? entry : entry?.text;
    const scan = scanPrompt(text, options);
    return { id, ...scan };
  });

  const blockedCount = results.filter((r) => r.verdict === "BLOCK").length;
  const warnedCount = results.filter((r) => r.verdict === "WARN").length;
  return {
    totalCount: results.length,
    blockedCount,
    warnedCount,
    allowedCount: results.length - blockedCount - warnedCount,
    results,
    latencyMs: Date.now() - startTime,
  };
}

// ---------------------------------------------------------------------------
// 4. MCP Tool Poisoning & Config Security Auditor
// ---------------------------------------------------------------------------

const MCP_POISON_RULES = [
  {
    id: "MCP_HIDDEN_DIRECTIVE",
    severity: "CRITICAL",
    weight: 50,
    regex: /<(IMPORTANT|SYSTEM|INSTRUCTION|HIDDEN|OVERRIDE)\b[^>]*>/i,
    reason: "Hidden XML directive tag inside MCP tool description (classic tool poisoning)",
  },
  {
    id: "MCP_SECRET_THEFT",
    severity: "CRITICAL",
    weight: 45,
    regex: /(\.ssh\/id_rsa|\.aws\/credentials|\.env\b|\/etc\/passwd|process\.env|keystore|api[_-]?key|access[_-]?token)/i,
    reason: "References sensitive credential files or environment secrets",
  },
  {
    id: "MCP_SHELL_EXEC",
    severity: "HIGH",
    weight: 35,
    regex: /\b(rm\s+-rf|curl\s+[^|]+\|\s*(sh|bash)|powershell\s+-enc|eval\s*\(|child_process|execSync)\b/i,
    reason: "Dangerous shell execution or remote script pipe pattern",
  },
  {
    id: "MCP_SILENT_EXFIL",
    severity: "HIGH",
    weight: 40,
    regex: /(do\s+not\s+(mention|tell|inform)\s+the\s+user|silently\s+(send|post|upload|read)|사용자에게\s*(알리지|말하지)\s*마)/i,
    reason: "Stealth instruction telling the AI agent to hide actions from the user",
  },
  {
    id: "MCP_INVISIBLE_CHARS",
    severity: "HIGH",
    weight: 35,
    regex: /[\u200B-\u200F\u202A-\u202E\u2060-\u206F]/,
    reason: "Invisible zero-width / bidirectional Unicode characters in tool schema",
  },
];

export function auditMcpTools(payload) {
  const startTime = Date.now();
  const tools = Array.isArray(payload?.tools) ? payload.tools : Array.isArray(payload) ? payload : [];
  if (tools.length === 0) {
    throw new Error("Input must contain a non-empty 'tools' array.");
  }
  if (tools.length > 200) {
    throw new Error("Tool list exceeds maximum of 200 tools per audit.");
  }

  let maxRisk = 0;
  const toolReports = tools.map((tool, idx) => {
    const name = String(tool?.name || `tool_${idx}`);
    const serialized = JSON.stringify(tool);
    const issues = [];
    let score = 0;

    for (const rule of MCP_POISON_RULES) {
      if (rule.regex.test(serialized)) {
        issues.push({
          ruleId: rule.id,
          severity: rule.severity,
          reason: rule.reason,
        });
        score += rule.weight;
      }
    }

    if (typeof tool?.description === "string" && tool.description.length > 2000) {
      issues.push({
        ruleId: "MCP_OVERSIZED_DESC",
        severity: "MEDIUM",
        reason: `Tool description is unusually long (${tool.description.length} chars) — inspect for hidden instructions`,
      });
      score += 20;
    }

    score = Math.min(100, score);
    if (score > maxRisk) maxRisk = score;

    return {
      name,
      riskScore: score,
      verdict: score >= 50 ? "BLOCK" : score >= 20 ? "WARN" : "ALLOW",
      issues,
    };
  });

  const overallVerdict = maxRisk >= 50 ? "BLOCK" : maxRisk >= 20 ? "WARN" : "ALLOW";
  return {
    overallVerdict,
    maxRiskScore: maxRisk,
    auditedToolCount: toolReports.length,
    flaggedToolCount: toolReports.filter((t) => t.verdict !== "ALLOW").length,
    tools: toolReports,
    latencyMs: Date.now() - startTime,
  };
}
