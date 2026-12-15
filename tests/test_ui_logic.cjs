'use strict';
// Unit tests for Phase 5.1 JS helpers in web/app.js (Korean @mentions, countdowns, 0% quota, consent parity).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
const start = src.indexOf('function parseIsoEpochSec(');
const end = src.indexOf('function msg(');
assert.ok(start > 0 && end > start, 'Could not locate helper slice in web/app.js');

let renderCalls = 0;
const ctx = {
  AGENTS: ['Codex', 'Claude', 'Gemini'],
  db: { agents: { Codex: { status: 'available', policy: 'normal' }, Claude: { status: 'available', policy: 'normal' }, Gemini: { status: 'available', policy: 'active' } } },
  providerInfo: {},
  drafts: { chat: {}, mode: {}, imp: {}, mask: {} },
  page: 'chat',
  room: () => null,
  activeRun: () => null,
  todayCallsFor: () => 0,
  E: s => String(s ?? ''),
  btn: (a, lbl, cls, id = '') => `<button data-a="${a}" class="${cls}" data-id="${id}">${lbl}</button>`,
  render: () => { renderCalls += 1; },
  Date,
  Math,
  Number,
  String,
  Boolean,
  Array,
  Map,
  Set,
};
vm.runInNewContext(src.slice(start, end), ctx);

// 1. Korean @mention parity with engine.py
const valid = [
  ['@Codex', 'Codex'],
  ['@Codex에게 검토 요청', 'Codex'],
  ['@Claude가 작성해줘', 'Claude'],
  ['@Gemini한테 맡겨', 'Gemini'],
  ['@codex 분석해줘', 'Codex'],
  ['@Claude, 검토해줘', 'Claude'],
  ['@Codex 다시 @codex', 'Codex'],
];
for (const [input, expected] of valid) {
  const res = ctx.parseAiMentions(input);
  assert.equal(res.error, '', `Unexpected error for ${input}`);
  assert.equal(res.target, expected, `Expected ${expected} for ${input}`);
}
// Emails ignored
const emRes = ctx.parseAiMentions('문의 user@codex.com 부탁');
assert.equal(emRes.target, null);
assert.equal(emRes.error, '');
// Multi-AI error
assert.ok(ctx.parseAiMentions('@Codex와 @Claude 같이').error.length > 0);
// Invalid AI name error (including JS Object.prototype keys!)
for (const bad of ['@constructor', '@__proto__', '@prototype', '@toString', '@GPT4', '@CodexPro']) {
  const res = ctx.parseAiMentions(bad);
  assert.ok(res.error.length > 0, `Expected error for ${bad}`);
  assert.equal(res.target, null, `Expected null target for ${bad}`);
}

// 2. fmtResetCountdown: expired vs future vs null
assert.equal(ctx.fmtResetCountdown(null), '초기화 시각 미제공');
const past = Math.floor(Date.now() / 1000) - 600;
assert.ok(ctx.fmtResetCountdown(past).includes('초기화 시각 경과 · 재조회 필요'));
const future = Math.floor(Date.now() / 1000) + 3 * 3600 + 120;
assert.ok(ctx.fmtResetCountdown(future).includes('초기화까지 3시간'));

// 3. Fractional percentages, count vs percent labels, stale/expired handling
const futTs = Math.floor(Date.now() / 1000) + 3600;
assert.ok(ctx.activeQuotaZeroReason({ available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0, resets_at: futTs }] }).includes('0% 남음'));
assert.equal(ctx.activeQuotaZeroReason({ available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0.4, resets_at: futTs }] }), '');
assert.equal(ctx.activeQuotaZeroReason({ available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0.01, resets_at: futTs }] }), '');
assert.equal(ctx.activeQuotaZeroReason({ available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0, resets_at: past }] }), '');
assert.ok(ctx.activeQuotaZeroReason({ available: true, windows: [{ label: '5시간 한도', kind: 'count', remaining_count: 0, resets_at: futTs }] }).includes('0회 남음'));

// formatQuotaVal boundaries: 0 / 0.01 / 0.4 / 0.5 / 0.99 / 1 / 100 + count + expired + unknown
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 0 }), '0% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 0.01 }), '<1% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 0.4 }), '<1% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 0.5 }), '<1% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 0.99 }), '<1% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 1 }), '1% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 30 }), '30% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 100 }), '100% 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'count', remaining_count: 0 }), '0회 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'count', remaining_count: 27, limit_count: 100 }), '27 / 100회 남음');
assert.equal(ctx.formatQuotaVal({ kind: 'percent', left_pct: 30, resets_at: past }), '재조회 필요');
assert.equal(ctx.formatQuotaVal({ kind: 'unknown' }), '미조회');

// 3b. agentReadiness label consistency (count 0 -> "0회 남음", percent 0 -> "0% 남음", never "공식 한도 0%" for count!)
ctx.providerInfo = {
  Codex: {
    detected: true,
    auth: { auto: true, state: 'logged_in' },
    quota: { available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0, resets_at: futTs }] },
  },
  Gemini: {
    detected: true,
    auth: { auto: true, state: 'logged_in' },
    quota: { available: true, windows: [{ label: '5시간 한도', kind: 'count', remaining_count: 0, resets_at: futTs }] },
  },
  Claude: {
    detected: true,
    auth: { auto: true, state: 'logged_in' },
    quota: { available: true, windows: [{ label: '5시간 한도', kind: 'percent', left_pct: 0.4, resets_at: futTs }] },
  },
};
const cxRdy = ctx.agentReadiness('Codex', 'medium');
assert.equal(cxRdy.ok, false);
assert.equal(cxRdy.label, '0% 남음');
const gmRdy = ctx.agentReadiness('Gemini', 'medium');
assert.equal(gmRdy.ok, false);
assert.equal(gmRdy.label, '0회 남음');
assert.ok(!gmRdy.detail.includes('%'), 'Count-zero detail must not contain %');
const clRdy = ctx.agentReadiness('Claude', 'medium');
assert.equal(clRdy.ok, true); // 0.4% left is NOT 0%!

// 3c. Stale >24h snapshot in frontend MUST NOT block even with future resets_at
const obs25hAgoIso = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
ctx.providerInfo.Codex.quota.observed_at = obs25hAgoIso;
assert.equal(ctx.agentReadiness('Codex', 'medium').ok, true);

// 4. hasVendorConsent parity with engine.py (exact combination, no OR-merge, legacy safe default)
const room = {
  sensitive: true,
  source: 'SRC1',
  filename: '',
  desc: 'base',
  material_digest: 'D1',
  approved_vendors: ['Claude'],
  vendor_consents: {
    Claude: {
      grants: [
        { mask: false, has_source: false, has_attach: false, material_digest: 'D0' },
        { mask: true, has_source: true, has_attach: false, material_digest: 'D1' },
      ],
    },
  },
};
assert.equal(ctx.hasVendorConsent(room, 'Claude', true), true);
assert.equal(ctx.hasVendorConsent(room, 'Claude', false), false); // unmasked+source never approved!
// Legacy bare approved_vendors
const legacyRoom = { sensitive: true, source: '', filename: '', desc: 'base', approved_vendors: ['Claude'], vendor_consents: {} };
assert.equal(ctx.hasVendorConsent(legacyRoom, 'Claude', true), true);
assert.equal(ctx.hasVendorConsent(legacyRoom, 'Claude', false), false);
legacyRoom.source = 'S';
assert.equal(ctx.hasVendorConsent(legacyRoom, 'Claude', true), false);

// 5. Mocked-clock reset transition via syncQuotaExpiryUI (unlocks Send button WITHOUT full re-render!)
function makeMockEl(extra = {}) {
  return {
    textContent: '',
    innerHTML: '',
    className: '',
    disabled: false,
    title: '',
    style: {},
    dataset: {},
    removeAttribute(attr) { if (attr === 'title') this.title = ''; },
    ...extra,
  };
}

const t0 = 1_800_000_000;
const reset5h = t0 + 60;
const resetWeekly = t0 + 86400;
const mockRoom = {
  id: 'room1',
  flow: 'apply',
  importance: 'medium',
  roles: { lead: 'Gemini', plan: 'Codex', write: 'Claude', review: 'Codex' },
};
ctx.room = () => mockRoom;
ctx.drafts.mode.room1 = 'fast';
ctx.drafts.chat.room1 = '작성 중인 한글 초안';

const pfBox = makeMockEl();
const routeEl = makeMockEl();
const subBtn = makeMockEl({ disabled: true, title: 'blocked' });
const chatInput = makeMockEl({ value: '작성 중인 한글 초안', selectionStart: 5 });
const chatStream = makeMockEl({ scrollTop: 320 });
const sideMetaCodex = makeMockEl({ dataset: { sideAiMeta: 'Codex' } });
const teamWinVal = makeMockEl({ dataset: { quotaVal: 'Codex:0' } });
const teamWinTrack = makeMockEl({ dataset: { quotaTrack: 'Codex:0' } });
const resetEl = makeMockEl({ dataset: { resetAt: String(reset5h) } });

const mockDoc = {
  querySelectorAll(sel) {
    if (sel === '[data-reset-at]') return [resetEl];
    if (sel === '[data-side-ai-meta]') return [sideMetaCodex];
    if (sel === '[data-tip-win]') return [];
    if (sel === '[data-quota-val]') return [teamWinVal];
    return [];
  },
  querySelector(sel) {
    if (sel === '#composer-preflight') return pfBox;
    if (sel === '#composer-route') return routeEl;
    if (sel === '#chat-form button[type="submit"]') return subBtn;
    if (sel === '[data-quota-track="Codex:0"]') return teamWinTrack;
    return null;
  },
};

// Case A: 5h=0% (resets at t0+60), weekly=88% (active) -> BEFORE reset: blocked; AFTER reset: unlocked!
ctx.providerInfo = {
  Claude: { detected: true, auth: { auto: true, state: 'logged_in' }, quota: { available: false } },
  Codex: {
    detected: true,
    auth: { auto: true, state: 'logged_in' },
    quota: {
      available: true,
      observed_at: new Date((t0 - 60) * 1000).toISOString(),
      windows: [
        { id: 'five_hour', label: '5시간 한도', kind: 'percent', left_pct: 0, resets_at: reset5h },
        { id: 'weekly', label: '주간 한도', kind: 'percent', left_pct: 88, resets_at: resetWeekly },
      ],
    },
  },
  Gemini: { detected: false, auth: { auto: true, state: 'missing' }, quota: { available: false } },
};

ctx.syncQuotaExpiryUI(t0, mockDoc);
assert.equal(subBtn.disabled, true, 'Send button must be disabled before 5h reset');
assert.ok(pfBox.innerHTML.includes('0% 남음'), 'Preflight must mention 0% 남음 before reset');
assert.equal(sideMetaCodex.textContent, '0% 남음');

// Advance mocked clock past reset5h (t0 + 120): 5h window expired, weekly=88% still active
renderCalls = 0;
ctx.syncQuotaExpiryUI(t0 + 120, mockDoc);
assert.equal(renderCalls, 0, 'Must NOT trigger full render() on quota reset');
assert.equal(subBtn.disabled, false, 'Send button must unlock once 0% window resets');
assert.ok(pfBox.innerHTML.includes('재조회 필요'), 'Should inform user to re-check after reset');
assert.ok(!pfBox.innerHTML.includes('100%'), 'Must NEVER fabricate 100% after reset');
assert.equal(teamWinVal.textContent, '재조회 필요');
assert.equal(teamWinTrack.style.display, 'none');
assert.equal(sideMetaCodex.textContent, '88% 남음', 'Sidebar shows next active window (weekly 88%), not expired 0% or fake 100%');
assert.ok(resetEl.textContent.includes('초기화 시각 경과 · 재조회 필요'));
// User input / cursor / scroll untouched!
assert.equal(chatInput.value, '작성 중인 한글 초안');
assert.equal(chatInput.selectionStart, 5);
assert.equal(chatStream.scrollTop, 320);

// Case B: 5h reset passed, BUT weekly is ALSO 0% (still active!) -> Send button MUST STAY disabled!
ctx.providerInfo.Codex.quota.windows[1].left_pct = 0;
ctx.syncQuotaExpiryUI(t0 + 120, mockDoc);
assert.equal(subBtn.disabled, true, 'Send button must stay disabled if another active window is 0%');
assert.ok(pfBox.innerHTML.includes('주간 한도'));

// Case C: Single window expired -> sidebar shows "재조회 필요", never "100%"
ctx.providerInfo.Codex.quota.windows = [
  { id: 'five_hour', label: '5시간 한도', kind: 'count', remaining_count: 0, resets_at: reset5h },
];
ctx.syncQuotaExpiryUI(t0, mockDoc);
assert.equal(subBtn.disabled, true);
assert.equal(sideMetaCodex.textContent, '0회 남음');
assert.ok(!pfBox.innerHTML.includes('0%'), 'Count-0 preflight must not show 0%');
ctx.syncQuotaExpiryUI(t0 + 120, mockDoc);
assert.equal(subBtn.disabled, false);
assert.equal(sideMetaCodex.textContent, '재조회 필요');

console.log('test_ui_logic.cjs: ALL PASSED');
