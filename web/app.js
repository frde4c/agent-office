/* Agent Office v2 — 3-Pane Multi-AI Chat Orchestration + Task Management */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const isMac = navigator.platform.startsWith('Mac');
const shortcutKey = isMac ? '⌘' : 'Ctrl';

const ICONS = {
  home: 'M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z',
  chat: 'M4 5h16v11H8l-4 4V5z',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  flow: 'M4 5h6v5H4zM14 14h6v5h-6zM7 10v4a3 3 0 0 0 3 3h4M14 7h6M17 4v6',
  cpu: 'M9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3M5 5h14v14H5z',
  archive: 'M3 4h18v4H3zM5 8v12h14V8M10 12h4',
  settings: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.93 4.93l2.12 2.12M16.95 16.95l2.12 2.12M2 12h3M19 12h3M4.93 19.07l2.12-2.12M16.95 7.05l2.12-2.12M12 2v3M12 19v3',
  plus: 'M12 5v14M5 12h14',
  chevR: 'M9 6l6 6-6 6',
  chevU: 'M18 15l-6-6-6 6',
  chevD: 'M6 9l6 6 6-6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.2-4.2',
  check: 'M5 12.5l4.2 4.2L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  menu: 'M4 6h16M4 12h16M4 18h16',
  panelL: 'M4 4h16v16H4zM9 4v16',
  panelR: 'M4 4h16v16H4zM15 4v16',
  star: 'M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3 6.1 20.5l1.2-6.5-4.8-4.6 6.6-.9z',
  user: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 20a7 7 0 0 1 14 0',
  edit: 'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3zM14 7l3 3',
  copy: 'M9 9h10v10H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  upload: 'M4 17v3h16v-3M12 15V4m-4 4 4-4 4 4',
  download: 'M4 17v3h16v-3M12 4v11m-4-4 4 4 4-4',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h6M9 17h4',
  send: 'M12 19V5m-6 6 6-6 6 6',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41',
  moon: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  monitor: 'M3 5h18v11H3zM8 20h8M12 16v4',
  refresh: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
  play: 'M6 4l13 8-13 8z',
  pause: 'M7 5v14M17 5v14',
  external: 'M14 4h6v6M10 14L20 4M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5',
  diff: 'M9 6H5v12h4M15 6h4v12h-4M12 4v16',
  paperclip: 'M21.44 11.05l-8.49 8.49a5.5 5.5 0 0 1-7.78-7.78l8.49-8.49a3.5 3.5 0 0 1 4.95 4.95l-8.49 8.49a1.5 1.5 0 0 1-2.12-2.12l7.78-7.78',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};

const ic = (name, size = 15) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${ICONS[name] || ''}"/></svg>`;

const E = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const find = (rows, id) => rows.find(r => r.id === id);

const COLORS = ['#4f46e5', '#0d9488', '#d97706', '#2563eb', '#9333ea', '#e11d48'];
const AGENTS = ['Codex', 'Claude', 'Gemini'];
const AI_CODE = { Codex: 'CX', Claude: 'CL', Gemini: 'GM' };
const AI_PLAN = {
  Codex: 'ChatGPT Plus · Codex CLI',
  Claude: 'Claude Pro · Claude Code CLI',
  Gemini: 'Google AI Pro · Antigravity CLI (agy)',
};
const QUOTA_POOL_LABELS = {
  chatgpt_plus_codex: 'ChatGPT Plus 구독 연동 (계정 정책에 따라 공유)',
  claude_pro_cli: 'Claude Pro 구독 공유 (Claude 앱 · Claude Code)',
  google_ai_pro_antigravity: 'Google AI Pro · Antigravity 한도 (Gemini 일반 앱과 분리)',
  google_ai_pro_gemini_app: 'Google AI Pro · Gemini 일반 앱 한도 (Antigravity와 분리)',
};
const AI_CLI = {
  Codex: ['codex', 'codex exec', 'https://developers.openai.com/codex/cli/'],
  Claude: ['claude', 'claude -p', 'https://code.claude.com/docs/en/quickstart'],
  Gemini: ['agy', 'agy -p', 'https://antigravity.google/docs/cli/headless/'],
};
const AGENT_STATUS_LABELS = {
  available: '사용 가능',
  conserve: '사용량 절약',
  limit: '한도 도달',
  paused: '일시 중지',
  check: '확인 필요',
};
const AGENT_POLICY_LABELS = {
  active: '적극 사용',
  normal: '일반 사용',
  conserve: '절약 사용',
  critical_only: '중요 업무 전용',
  paused: '일시 중지',
};
const STATUS_LABELS = {
  todo: '할 일',
  doing: '진행 중',
  hold: '보류',
  done: '완료',
  running: 'AI 실행 중',
  review: '확인 대기',
  quota: '한도 대기',
  failed: '실행 실패',
  unknown: '확인 필요',
};
const STEP_KIND_LABELS = { plan: '분석', write: '작성', review: '검토·검수' };
const VIEWS = {
  chat: '채팅 작업실',
  all: '전체 업무 목록',
  archive: '보관함',
  flows: '워크플로',
  team: 'AI 관리',
  settings: '설정 및 데이터',
};

const WORKFLOW_PRESETS = {
  apply6: {
    name: '자기소개서 표준',
    steps: [
      ['기업·직무 분석', 'Codex', 'plan', '채용 공고 핵심 역량과 근거 항목 분리'],
      ['초안 작성', 'Claude', 'write', '실제 경험 기반으로 구체적 초안 작성'],
      ['한국어·사실 검수', 'Gemini', 'review', '수치·역할 과장 및 문장 자연스러움 검수'],
    ],
  },
  dev5: {
    name: '개발 표준',
    steps: [
      ['요구사항·설계', 'Gemini', 'plan', '요구사항, 제약 조건, 인터페이스 정리'],
      ['핵심 구현', 'Codex', 'write', '설계에 따라 수정안 코드 작성'],
      ['코드 리뷰', 'Claude', 'review', '버그, 경계 조건, 보안 점검'],
    ],
  },
};

function localDateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const today = () => localDateStr(0);
const fmtTime = d => d ? new Date(d).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const fmtClock = d => d ? new Date(d).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';

const btn = (a, label, cls = '', id = '', title = '', extra = '') =>
  `<button type="button" class="${cls}" data-a="${a}" data-id="${E(id)}" ${title ? `title="${E(title)}" aria-label="${E(title)}"` : ''} ${extra}>${label}</button>`;
const dot = colorIdx => `<i class="dot" style="background:${COLORS[colorIdx % COLORS.length]}"></i>`;
const opts = (values, selected) => values.map(([v, n]) => `<option value="${E(v)}" ${String(selected) === String(v) ? 'selected' : ''}>${E(n)}</option>`).join('');
const aiMark = (who, sm = false) =>
  AGENTS.includes(who)
    ? `<span class="ai-mark ${sm ? 'sm' : ''} ${who}" title="${who}">${AI_CODE[who]}</span>`
    : `<span class="ai-mark ${sm ? 'sm' : ''}" title="${E(who)}">${ic('user', sm ? 12 : 14)}</span>`;
const aiPill = who => `<span class="ai-pill ${AGENTS.includes(who) ? who : ''}"><i></i>${E(who)}</span>`;
const statusBadge = st => `<span class="badge ${st}">${E(STATUS_LABELS[st] || st)}</span>`;
const emptyState = (iconName, title, sub = '') =>
  `<div class="empty-state">${ic(iconName, 24)}<strong>${E(title)}</strong>${sub ? `<small>${E(sub)}</small>` : ''}</div>`;

const M = $('#modal');
const mainEl = $('#main');

let db = null;
let available = {};
let providerInfo = {};
let prefs = { theme: 'system', sidebar_collapsed: false, right_panel_open: true, last_page: 'chat', last_task: '' };
let hasUndo = false;
let stamp = '';
let page = 'chat';
let current = '';
let busy = false;
let toastTimer = null;
let modalDirty = false;
let initializedRoute = false;
let sseConnected = false;
let pendingLoginCheck = false;
let authRefreshing = false;
let prevRunningMap = new Map();

const filters = { q: '', pid: 'any', ai: 'any', status: 'any', sort: 'default' };
let sideSearch = '';
const drafts = { chat: {}, next: {}, mode: {}, mask: {}, imp: {} };
let cmdItems = [];
let cmdIndex = 0;
let openRoomMenuId = '';

function closeRoomPopover() {
  openRoomMenuId = '';
  document.querySelector('.room-popover')?.remove();
  $$('.nav-room-row.menu-open').forEach(el => el.classList.remove('menu-open'));
}

function openRoomPopover(tid, anchorEl) {
  const wasSame = openRoomMenuId === tid;
  closeRoomPopover();
  if (wasSame) return;
  const t = find(db.tasks, tid);
  if (!t || !anchorEl) return;
  openRoomMenuId = tid;
  anchorEl.closest('.nav-room-row')?.classList.add('menu-open');
  const pop = document.createElement('div');
  pop.className = 'room-popover';
  pop.setAttribute('role', 'menu');
  pop.innerHTML = `
    ${btn('rename-room', `${ic('edit', 13)}이름 바꾸기`, 'room-pop-item', tid)}
    ${btn('star-row', `${ic('star', 13)}${t.star ? '상단 고정 해제' : '상단 고정'}`, 'room-pop-item', tid)}
    ${btn('duplicate', `${ic('copy', 13)}방 복제`, 'room-pop-item', tid)}
    ${btn('archive-row', `${ic('archive', 13)}${isArchived(t) ? '보관함에서 복구' : '보관함으로 이동'}`, 'room-pop-item', tid)}
    <div class="room-pop-sep"></div>
    ${btn('delete-room', `${ic('trash', 13)}방 삭제`, 'room-pop-item danger', tid)}`;
  document.body.appendChild(pop);
  const rect = anchorEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const top = Math.min(window.innerHeight - popRect.height - 10, Math.max(8, rect.bottom + 4));
  const left = Math.min(window.innerWidth - popRect.width - 10, Math.max(8, rect.right - popRect.width + 24));
  pop.style.top = `${top}px`;
  pop.style.left = `${left}px`;
}

function openRenameRoomModal(tid) {
  const t = find(db.tasks, tid);
  if (!t) return;
  openModal(
    '방 이름 바꾸기',
    `<label class="field">새 방 제목<input name="title" required maxlength="100" value="${E(t.title)}"></label>`,
    v => save({ op: 'rename', ...taskToken(t), title: v.title }, () => msg('방 이름을 변경했습니다.')),
    '변경'
  );
}

const project = id => db && find(db.projects, id);
const room = () => (db && current ? find(db.tasks, current) : null);
const isArchived = t => !!t.archived;
const taskToken = t => ({ id: t.id, token: t.token });
const activeRun = t => [...(t.runs || [])].reverse().find(r => ['queued', 'running', 'cancelling'].includes(r.status)) || null;
const latestRun = t => (t.runs && t.runs.length ? t.runs[t.runs.length - 1] : null);
const activeOutputs = t => (t.history || []).filter(r => r.kind === 'output' && r.current);
const isTaskBusy = t => !!activeRun(t) || (t.history || []).some(r => r.state === 'running');

function todayCallsFor(agent) {
  const td = today();
  return db.tasks.flatMap(t => t.history || []).filter(h => h.kind === 'attempt' && h.who === agent && (h.at || '').startsWith(td)).length;
}

function parseIsoEpochSec(val) {
  if (val === null || val === undefined || val === '' || typeof val === 'boolean') return null;
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val <= 0) return null;
    return val > 1e12 ? Math.floor(val / 1000) : Math.floor(val);
  }
  const s = String(val).trim();
  if (!s) return null;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function isWindowExpired(w, nowSec = Date.now() / 1000) {
  if (!w) return false;
  return Boolean(w.expired || (w.resets_at && Number(w.resets_at) <= nowSec));
}

function isQuotaStale(quota, nowSec = Date.now() / 1000) {
  if (!quota) return false;
  if (quota.stale) return true;
  const obsSec = parseIsoEpochSec(quota.observed_at || quota.updated_at || quota.checked_at);
  return obsSec !== null && (nowSec - obsSec) > 86400;
}

function isQuotaAllExpired(quota, nowSec = Date.now() / 1000) {
  if (!quota) return false;
  if (quota.expired) return true;
  const wins = Array.isArray(quota.windows) ? quota.windows : [];
  return wins.length > 0 && wins.every(w => isWindowExpired(w, nowSec));
}

function fmtResetShort(epochSec, nowSec = Date.now() / 1000) {
  if (!epochSec) return '초기화 미제공';
  const diffSec = Math.floor(Number(epochSec) - nowSec);
  if (diffSec <= 0) return '초기화 경과 · 재조회';
  if (diffSec < 60) return '1분 미만 후 초기화';
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return hrs > 0 ? `${days}일 ${hrs}시간 후 초기화` : `${days}일 후 초기화`;
  if (hrs > 0) return mins > 0 ? `${hrs}시간 ${mins}분 후 초기화` : `${hrs}시간 후 초기화`;
  return `${mins}분 후 초기화`;
}

function fmtResetCountdown(epochSec, nowSec = Date.now() / 1000) {
  if (!epochSec) return '초기화 시각 미제공';
  const diffSec = Math.floor(Number(epochSec) - nowSec);
  const dt = new Date(Number(epochSec) * 1000);
  const clock = dt.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  if (diffSec <= 0) return `초기화 시각 경과 · 재조회 필요 (${clock})`;
  if (diffSec < 60) return `1분 미만 남음 (${clock})`;
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `초기화까지 ${days}일 ${hrs}시간 남음 (${clock})`;
  if (hrs > 0) return `초기화까지 ${hrs}시간 ${mins}분 남음 (${clock})`;
  return `초기화까지 ${mins}분 남음 (${clock})`;
}

const AI_MENTION_LOOKUP = new Map([
  ['codex', 'Codex'],
  ['claude', 'Claude'],
  ['gemini', 'Gemini'],
]);

function parseAiMentions(text) {
  const re = /(?<![A-Za-z0-9_.+-])@([A-Za-z_][A-Za-z0-9_-]*)/g;
  const found = [];
  const invalid = [];
  for (const m of String(text || '').matchAll(re)) {
    const tok = m[1];
    const canon = AI_MENTION_LOOKUP.get(tok.toLowerCase());
    if (canon) {
      if (!found.includes(canon)) found.push(canon);
    } else if (!invalid.includes(tok)) {
      invalid.push(tok);
    }
  }
  if (invalid.length) {
    return { target: null, error: `지원하지 않는 AI 지정입니다: ${invalid.map(x => '@' + x).join(', ')} (@Codex, @Claude, @Gemini 중 하나를 지정하세요.)` };
  }
  if (found.length > 1) {
    return { target: null, error: `한 번에 여러 AI(${found.map(x => '@' + x).join(', ')})를 동시에 @지정할 수 없습니다. 한 AI만 지정하거나 @멘션 없이 협업 모드를 사용하세요.` };
  }
  return { target: found[0] || null, error: '' };
}

function activeQuotaZeroInfo(quota, nowSec = Date.now() / 1000) {
  if (!quota || !quota.available || isQuotaStale(quota, nowSec) || isQuotaAllExpired(quota, nowSec)) return null;
  for (const w of (quota.windows || [])) {
    if (isWindowExpired(w, nowSec)) continue;
    if (w.kind === 'count') {
      if (w.remaining_count === 0) {
        return { kind: 'count', label: '0회 남음', detail: `공식 ${w.label || '한도'} 잔여 횟수가 0회 남음 상태입니다.` };
      }
    } else if (w.kind === 'percent' || w.kind === undefined) {
      if (typeof w.left_pct === 'number' && Number.isFinite(w.left_pct) && w.left_pct <= 0) {
        return { kind: 'percent', label: '0% 남음', detail: `공식 ${w.label || '한도'} 잔여량이 0% 남음 상태입니다.` };
      }
    }
  }
  return null;
}

function activeQuotaZeroReason(quota, nowSec = Date.now() / 1000) {
  return activeQuotaZeroInfo(quota, nowSec)?.detail || '';
}

function formatQuotaVal(w, nowSec = Date.now() / 1000) {
  if (!w) return '미조회';
  if (isWindowExpired(w, nowSec)) return '재조회 필요';
  if (w.kind === 'count') {
    if (typeof w.remaining_count !== 'number' || !Number.isFinite(w.remaining_count)) return '미조회';
    return w.limit_count ? `${w.remaining_count} / ${w.limit_count}회 남음` : `${w.remaining_count}회 남음`;
  }
  if (w.kind === 'percent' || w.kind === undefined) {
    if (typeof w.left_pct !== 'number' || !Number.isFinite(w.left_pct)) return '미조회';
    if (w.left_pct <= 0) return '0% 남음';
    if (w.left_pct < 1) return '<1% 남음';
    return `${Math.round(w.left_pct)}% 남음`;
  }
  return '미조회';
}

function agentReadiness(name, importance = 'medium', nowSec = Date.now() / 1000) {
  const info = providerInfo[name] || {};
  const auth = info.auth || {};
  const cfg = db?.agents?.[name] || { status: 'available', policy: 'normal' };
  if (!info.detected) {
    if (name === 'Gemini' && auth.state === 'deprecated') {
      return { ok: false, code: 'missing', label: 'agy 전환 필요', detail: '구 gemini CLI 지원 종료 · Antigravity CLI(agy) 미설치' };
    }
    return { ok: false, code: 'missing', label: 'CLI 미설치', detail: `${name} 공식 CLI가 감지되지 않았습니다.` };
  }
  if (auth.auto && auth.state === 'logged_out') {
    return { ok: false, code: 'logged_out', label: '로그인 필요', detail: `${name} 공식 로그인이 필요합니다.` };
  }
  if (cfg.policy === 'paused' || cfg.status === 'paused') {
    return { ok: false, code: 'paused', label: '일시 중지', detail: `${name} AI가 수동 일시 중지 상태입니다.` };
  }
  if (cfg.status === 'limit') {
    return { ok: false, code: 'limit', label: '한도 도달', detail: `${name} AI가 한도 도달 상태입니다.` };
  }
  const qZero = activeQuotaZeroInfo(info.quota, nowSec);
  if (qZero) {
    return { ok: false, code: 'quota_zero', quotaKind: qZero.kind, label: qZero.label, detail: `${qZero.detail} 초기화 후 다시 조회해 주세요.` };
  }
  if (cfg.policy === 'critical_only' && importance !== 'high') {
    return { ok: false, code: 'critical_only', label: '중요 업무 전용', detail: `${name} AI는 제출용(중요) 요청에만 사용하도록 설정되어 있습니다.` };
  }
  if ((!auth.auto && !cfg.login_checked) || (auth.auto && ['unknown', 'checking'].includes(auth.state))) {
    return { ok: true, code: 'unverified', label: '상태 확인 불가', detail: `${name} 로그인 상태 미확인 (실행 전 AI 관리에서 확인 권장)` };
  }
  return { ok: true, code: 'ready', label: '사용 가능', detail: '' };
}

function computeSidebarAiSummary(name, nowSec = Date.now() / 1000) {
  const info = providerInfo[name] || {};
  const quota = info.quota || { available: false, reason: '' };
  const rdy = agentReadiness(name, 'high', nowSec);
  const calls = typeof todayCallsFor === 'function' ? todayCallsFor(name) : 0;
  let metaTxt = '미조회';
  let metaCls = '';
  if (!rdy.ok) {
    metaTxt = rdy.label;
    metaCls = ['logged_out', 'quota_zero'].includes(rdy.code) ? 'err' : 'warn';
  } else if (quota.available && quota.windows?.length) {
    if (isQuotaStale(quota, nowSec) || isQuotaAllExpired(quota, nowSec)) {
      metaTxt = '재조회 필요';
      metaCls = 'warn';
    } else {
      const activeWin = quota.windows.find(w => !isWindowExpired(w, nowSec));
      if (activeWin) {
        metaTxt = formatQuotaVal(activeWin, nowSec);
        metaCls = activeWin.kind === 'percent'
          ? (activeWin.left_pct <= 15 ? 'err' : activeWin.left_pct <= 35 ? 'warn' : '')
          : (activeWin.remaining_count === 0 ? 'err' : '');
      } else {
        metaTxt = '재조회 필요';
        metaCls = 'warn';
      }
    }
  } else if (quota.expired || quota.stale) {
    metaTxt = '재조회 필요';
    metaCls = 'warn';
  }
  return { metaTxt, metaCls, rdy, calls, quota };
}

function computeChatPreflight(t, nowSec = Date.now() / 1000) {
  const run = activeRun(t);
  const roles = t.roles || { lead: 'Gemini', plan: 'Codex', write: 'Claude', review: 'Gemini' };
  const roleConflict = roles.write !== '직접' && roles.write === roles.review;
  const modeVal = drafts.mode[t.id] || (t.flow === 'manual' ? 'direct' : 'fast');
  const isCritical = drafts.imp?.[t.id] !== undefined ? drafts.imp[t.id] : (t.importance === 'high');
  const impForCheck = isCritical ? 'high' : (t.importance === 'low' ? 'low' : 'medium');
  const draftText = drafts.chat[t.id] || '';
  const mentionParsed = parseAiMentions(draftText);
  const plannedStepsForMode = (() => {
    if (modeVal === 'direct') return [];
    if (mentionParsed.target) return [['단일 지정', mentionParsed.target]];
    if (modeVal === 'single') return [['단일 응답', roles.write !== '직접' ? roles.write : 'Codex']];
    if (modeVal === 'fast') return [['초안 작성', roles.write], ['독립 검수', roles.review]].filter(([, a]) => AGENTS.includes(a));
    return [['계획 수립', roles.lead], ['분석·설계', roles.plan], ['초안 작성', roles.write], ['독립 검수', roles.review]].filter(([, a]) => AGENTS.includes(a));
  })();
  const blockers = [];
  const softNotices = [];
  if (!run && modeVal !== 'direct') {
    if (mentionParsed.error) {
      blockers.push({ step: '@멘션 지정', agent: '입력', label: '지정 오류', detail: mentionParsed.error });
    }
    const seenBlocker = new Set();
    const seenSoft = new Set();
    for (const [stName, ag] of plannedStepsForMode) {
      const rdy = agentReadiness(ag, impForCheck, nowSec);
      if (!rdy.ok && !seenBlocker.has(`${stName}:${ag}`)) {
        seenBlocker.add(`${stName}:${ag}`);
        blockers.push({ step: stName, agent: ag, ...rdy });
      } else if (rdy.code === 'unverified' && !seenSoft.has(ag)) {
        seenSoft.add(ag);
        softNotices.push(rdy.detail);
      }
      const q = providerInfo[ag]?.quota;
      if (rdy.ok && q && (isQuotaStale(q, nowSec) || isQuotaAllExpired(q, nowSec) || (q.windows || []).some(w => isWindowExpired(w, nowSec)))) {
        const noteKey = `recheck:${ag}`;
        if (!seenSoft.has(noteKey)) {
          seenSoft.add(noteKey);
          softNotices.push(`${ag} 한도 초기화 시각 경과 · 재조회 필요`);
        }
      }
    }
    if (modeVal !== 'single' && !mentionParsed.target && !mentionParsed.error && roleConflict) {
      blockers.push({ step: '독립 검수', agent: roles.review, label: '자기검수 불가', detail: `작성(${roles.write})과 검수(${roles.review}) AI는 서로 달라야 합니다.` });
    }
  }
  const verifiedReadyAIs = AGENTS.filter(a => agentReadiness(a, impForCheck, nowSec).code === 'ready');
  const runnableAIs = verifiedReadyAIs.length >= 2 ? verifiedReadyAIs : AGENTS.filter(a => agentReadiness(a, impForCheck, nowSec).ok);
  let preflightHtml = '';
  if (!run && blockers.length) {
    const recBtns = [];
    if (!mentionParsed.error) {
      if (runnableAIs.length >= 2) {
        const recWrite = runnableAIs.includes('Claude') ? 'Claude' : runnableAIs[0];
        const recReview = runnableAIs.find(a => a !== recWrite) || runnableAIs[1];
        const scopeLabel = modeVal === 'fast'
          ? `추천 조합 적용 (작성 ${recWrite} · 검수 ${recReview}만 변경)`
          : `추천 조합 적용 (실행 불가 역할만 ${recWrite}/${recReview}로 변경)`;
        recBtns.push(btn('apply-rec-roles', scopeLabel, 'btn btn-primary btn-sm', `${modeVal}:${recWrite}:${recReview}`));
      } else if (runnableAIs.length === 1) {
        recBtns.push(btn('switch-single-ai', `${runnableAIs[0]} 단일 모드로 전환`, 'btn btn-primary btn-sm', runnableAIs[0]));
      }
      if (blockers.some(b => b.agent === 'Gemini')) {
        recBtns.push(btn('gemini-handoff', 'Gemini 일반 앱 수동 연계', 'btn btn-outline btn-sm', t.id));
      }
    }
    preflightHtml = `<div class="preflight-bar">
      <div><strong>실행 전 확인 필요 (앞 단계 사용량 보호를 위해 전송이 차단됨)</strong></div>
      <div>${blockers.map(b => `• <strong>${E(b.step)}(${E(b.agent)})</strong>: ${E(b.label)} — ${E(b.detail)}`).join('<br>')}</div>
      ${recBtns.length ? `<div class="preflight-actions">${recBtns.join('')}</div>` : ''}
    </div>`;
  } else if (!run && softNotices.length) {
    preflightHtml = `<div class="preflight-soft">참고: ${E(softNotices.join(' · '))}</div>`;
  }

  const routePreview = (() => {
    if (modeVal === 'direct') return '직접 메모 저장 (AI 호출 0회)';
    if (mentionParsed.target) return `@지정 단일 실행: ${mentionParsed.target} (최대 1회)`;
    if (modeVal === 'single') return `단일 실행: ${roles.write !== '직접' ? roles.write : 'Codex'} (최대 1회 · @AI 입력 시 우선)`;
    if (modeVal === 'fast') return `빠른 협업: 작성(${roles.write}) → 독립 검수(${roles.review}) (최대 4회)`;
    if (modeVal === 'step') return `단계별 확인: 계획(${roles.lead}) → 분석(${roles.plan}) → 작성(${roles.write}) → 검수(${roles.review})`;
    return `복합 협업(실험): 계획(${roles.lead}) → 분석(${roles.plan}) → 작성(${roles.write}) → 검수(${roles.review}) (최대 6회)`;
  })();

  const submitDisabled = !run && blockers.length > 0;
  const submitTitle = submitDisabled ? '실행 불가능한 AI가 포함되어 있습니다. 위 추천 조합을 선택하거나 역할을 변경하세요.' : '';
  return { run, roles, roleConflict, modeVal, isCritical, blockers, softNotices, preflightHtml, routePreview, submitDisabled, submitTitle };
}

function syncQuotaExpiryUI(nowSec = Date.now() / 1000, root = document) {
  if (root && typeof root.querySelectorAll === 'function') {
    root.querySelectorAll('[data-reset-at]').forEach(el => {
      const raw = el.dataset.resetAt;
      el.textContent = fmtResetCountdown(raw ? Number(raw) : null, nowSec);
    });
    root.querySelectorAll('[data-reset-short]').forEach(el => {
      const raw = el.dataset.resetShort;
      el.textContent = fmtResetShort(raw ? Number(raw) : null, nowSec);
    });
    // Update sidebar AI status badges & tooltip values in-place (zero full re-render)
    root.querySelectorAll('[data-side-ai-meta]').forEach(el => {
      const name = el.dataset.sideAiMeta;
      if (!name) return;
      const sum = computeSidebarAiSummary(name, nowSec);
      el.textContent = sum.metaTxt;
      el.className = `side-ai-meta ${sum.metaCls}`.trim();
    });
    root.querySelectorAll('[data-tip-win]').forEach(el => {
      const [name, idxStr] = String(el.dataset.tipWin || '').split(':');
      const w = providerInfo[name]?.quota?.windows?.[Number(idxStr)];
      if (w) el.textContent = formatQuotaVal(w, nowSec);
    });
    // Update Team view window values & bars in-place when a window expires
    root.querySelectorAll('[data-quota-val]').forEach(el => {
      const [name, idxStr] = String(el.dataset.quotaVal || '').split(':');
      const w = providerInfo[name]?.quota?.windows?.[Number(idxStr)];
      if (!w) return;
      const expiredW = isWindowExpired(w, nowSec);
      el.textContent = formatQuotaVal(w, nowSec);
      if (expiredW) {
        el.className = 'quota-row-val';
        const track = root.querySelector(`[data-quota-track="${name}:${idxStr}"]`);
        if (track) track.style.display = 'none';
      }
    });
    // Surgically update active chat room preflight banner, route preview, and Send button ONLY (never touch #chat-input / IME / scroll)
    if (page === 'chat' && typeof room === 'function' && room()) {
      const pf = computeChatPreflight(room(), nowSec);
      const pfBox = root.querySelector('#composer-preflight');
      if (pfBox && pfBox.innerHTML !== pf.preflightHtml) pfBox.innerHTML = pf.preflightHtml;
      const routeEl = root.querySelector('#composer-route');
      if (routeEl && routeEl.textContent !== pf.routePreview) routeEl.textContent = pf.routePreview;
      const subBtn = root.querySelector('#chat-form button[type="submit"]');
      if (subBtn) {
        subBtn.disabled = pf.submitDisabled;
        if (pf.submitTitle) subBtn.title = pf.submitTitle;
        else subBtn.removeAttribute('title');
      }
    }
  }
}

function refreshQuotaCountdowns(root = document, nowSec = Date.now() / 1000) {
  syncQuotaExpiryUI(nowSec, root);
}

function hasVendorConsent(r, agent, mask) {
  if (!r?.sensitive || !AGENTS.includes(agent)) return true;
  if (!(r.approved_vendors || []).includes(agent)) return false;
  const curSource = !!r.source;
  const curAttach = !!(r.filename || String(r.desc || '').includes('[첨부:'));
  const curDigest = r.material_digest || '';
  const entry = (r.vendor_consents || {})[agent];
  if (entry && Array.isArray(entry.grants)) {
    return entry.grants.some(g =>
      g &&
      g.material_digest === curDigest &&
      Boolean(g.has_source) === curSource &&
      Boolean(g.has_attach) === curAttach &&
      (g.mask === false || (g.mask !== false && mask === true))
    );
  }
  // Legacy safe default: only masked + no source + no attachment
  return mask === true && !curSource && !curAttach;
}

function msg(text, jumpRoomId = '') {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.innerHTML = jumpRoomId
    ? `<span>${E(text)}</span> ${btn('open-room', '바로 열기', 'btn btn-primary btn-sm', jumpRoomId)}`
    : E(text);
  el.style.pointerEvents = jumpRoomId ? 'auto' : 'none';
  el.className = 'visible';
  toastTimer = setTimeout(() => { el.className = ''; el.style.pointerEvents = 'none'; }, jumpRoomId ? 5500 : 3400);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0;left:-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

async function api(payload) {
  const res = await fetch('/action', {
    method: 'POST',
    body: JSON.stringify(payload),
    headers: {
      'Content-Type': 'application/json',
      'X-Office': $('meta[name=session]').content,
    },
  });
  const out = await res.json();
  if (out.error) throw new Error(out.error);
  return out.value;
}

function applyPrefs() {
  document.documentElement.dataset.theme = prefs.theme || 'system';
  document.body.classList.toggle('side-collapsed', !!prefs.sidebar_collapsed);
  document.body.classList.toggle('inspector-closed', !prefs.right_panel_open);
}

async function savePrefs(patch) {
  prefs = { ...prefs, ...patch };
  applyPrefs();
  try { prefs = await api({ op: 'prefs', prefs: patch }); } catch {}
}

function closeOverlays() {
  closeRoomPopover();
  const hadInspector = document.body.classList.contains('inspector-drawer-open');
  document.body.classList.remove('nav-open', 'inspector-drawer-open');
  if (hadInspector && db) renderTopBar();
}

function closeModal(force = false) {
  if (!M.open) return;
  if (!force && modalDirty) {
    if (!M.querySelector('.discard-bar')) {
      M.insertAdjacentHTML('beforeend', `<div class="discard-bar">
        <span>작성 중인 내용이 있습니다. 저장하지 않고 닫을까요?</span>
        <div class="page-actions">
          ${btn('keep-modal', '계속 작성', 'btn btn-outline btn-sm')}
          ${btn('force-close', '버리고 닫기', 'btn btn-primary btn-sm')}
        </div>
      </div>`);
      M.scrollTop = M.scrollHeight;
    }
    return;
  }
  modalDirty = false;
  M.close();
}

function openModal(title, inner, submit, button = '저장', style = '') {
  modalDirty = false;
  M.className = style;
  M.innerHTML = `<form id="dialogForm">
    <div class="modal-head"><h2>${E(title)}</h2>${btn('close', ic('x', 16), 'icon-btn', '', '닫기')}</div>
    <div class="modal-body">${inner}</div>
    ${submit ? `<div class="modal-foot">${btn('close', '취소', 'btn btn-outline')}<button type="submit" class="btn btn-primary">${E(button)}</button></div>` : ''}
  </form>`;
  const form = $('#dialogForm');
  form.oninput = () => { modalDirty = true; };
  form.onsubmit = async ev => {
    ev.preventDefault();
    if (!submit) return;
    await submit(Object.fromEntries(new FormData(ev.target)));
  };
  if (!M.open) M.showModal();
  M.scrollTop = 0;
  M.querySelector('input:not([type=file]):not([type=hidden]),textarea')?.focus();
}

function pickDefaultRoom(tasks) {
  const open = tasks.filter(t => !isArchived(t));
  return open[0]?.id || tasks[0]?.id || '';
}

async function load(restoreLast = false) {
  const r = await api({ op: 'state' });
  const nextDb = r.data;

  // Notify when a background AI run finishes & silently refresh official remaining quota
  let finishedAny = false;
  if (db && prevRunningMap.size) {
    for (const [tid, oldTitle] of prevRunningMap.entries()) {
      const updated = find(nextDb.tasks, tid);
      if (updated && !isTaskBusy(updated)) {
        finishedAny = true;
        const label = updated.status === 'quota' ? '한도 도달로 중단되었습니다.'
          : ['failed', 'unknown'].includes(updated.status) ? '실행 결과를 확인해 주세요.'
          : 'AI 실행이 완료되었습니다.';
        msg(`‘${updated.title || oldTitle}’ · ${label}`, current === tid ? '' : tid);
      }
    }
  }
  if (finishedAny) {
    api({ op: 'check_quota' }).then(qres => {
      if (qres?.providers) {
        providerInfo = qres.providers;
        syncQuotaExpiryUI();
        if (page === 'team') render();
      }
    }).catch(() => {});
  }
  prevRunningMap = new Map(nextDb.tasks.filter(isTaskBusy).map(t => [t.id, t.title]));

  db = nextDb;
  document.body.classList.toggle('desktop', !!r.desktop);
  available = r.available || {};
  providerInfo = r.providers || {};
  prefs = r.prefs || prefs;
  hasUndo = !!r.has_undo;
  stamp = r.stamp;
  applyPrefs();

  if (restoreLast && !initializedRoute) {
    initializedRoute = true;
    const hash = location.hash.slice(1);
    if (hash) {
      const [p, id] = hash.split('/');
      page = p === 'home' ? 'chat' : (p || 'chat');
      current = id || '';
    } else if (prefs.last_page) {
      page = prefs.last_page === 'home' ? 'chat' : prefs.last_page;
      current = prefs.last_task || '';
    }
  }

  if (current && !find(db.tasks, current)) current = '';
  if (page === 'chat' && !current) current = pickDefaultRoom(db.tasks);
  if (!VIEWS[page] && !project(page)) page = 'chat';

  render();
}

async function save(payload, after) {
  if (busy) return;
  busy = true;
  document.body.classList.add('saving');
  try {
    const result = await api(payload);
    modalDirty = false;
    if (after) after(result);
    if (M.open) M.close();
    await load();
    return result;
  } finally {
    busy = false;
    document.body.classList.remove('saving');
  }
}

function go(to, id = '') {
  page = to === 'home' ? 'chat' : to;
  current = id;
  if (page === 'chat' && !current && db) current = pickDefaultRoom(db.tasks);
  closeOverlays();
  if (M.open) closeModal(true);
  history.pushState(null, '', '#' + page + (current ? '/' + current : ''));
  savePrefs({ last_page: page, last_task: current });
  render();
  if (page !== 'chat') window.scrollTo(0, 0);
}

function route() {
  const [p, id] = location.hash.slice(1).split('/');
  page = p === 'home' ? 'chat' : (p || 'chat');
  current = id || '';
  if (db) {
    if (page === 'chat' && !current) current = pickDefaultRoom(db.tasks);
    closeOverlays();
    if (M.open) closeModal(true);
    render();
  }
}

// ==================== Render Shell ====================
function render() {
  if (!db) return;
  if (current && !room()) current = '';
  if (page === 'chat' && !current) current = pickDefaultRoom(db.tasks);

  // Preserve open <details> keys & scroll position
  const openDetails = new Set($$('details[data-dk][open]').map(el => el.dataset.dk));
  const streamEl = $('#chat-stream');
  const wasAtBottom = !streamEl || (streamEl.scrollHeight - streamEl.scrollTop - streamEl.clientHeight < 60);

  renderSidebar();
  renderTopBar();

  const isChatRoom = page === 'chat' && !!room();
  document.body.classList.toggle('chat-viewport', isChatRoom);
  mainEl.classList.toggle('chat-mode', isChatRoom);

  if (isChatRoom) {
    mainEl.innerHTML = renderChatRoom(room());
    restoreRoomDrafts(room().id);
    const newStream = $('#chat-stream');
    if (newStream && wasAtBottom) newStream.scrollTop = newStream.scrollHeight;
  } else if (page === 'chat') {
    mainEl.innerHTML = `<div style="padding:48px 20px;max-width:520px;margin:auto">${emptyState('chat', '아직 작업방이 없습니다.', '왼쪽 상단의 [+ 새 방] 버튼으로 첫 오케스트레이션 작업방을 만들어 보세요.')}<div style="text-align:center;margin-top:12px">${btn('new', `${ic('plus', 14)}새 방 만들기`, 'btn btn-primary')}</div></div>`;
  } else if (page === 'flows') {
    mainEl.innerHTML = renderFlows();
  } else if (page === 'team') {
    mainEl.innerHTML = renderTeam();
  } else if (page === 'settings') {
    mainEl.innerHTML = renderSettings();
  } else {
    mainEl.innerHTML = renderTaskListView();
  }

  openDetails.forEach(k => {
    const el = document.querySelector(`details[data-dk="${k}"]`);
    if (el) el.open = true;
  });

  if (!authRefreshing && AGENTS.some(a => providerInfo[a]?.detected && providerInfo[a]?.auth?.state === 'checking')) {
    refreshAuthStatus(true);
  }
}

function renderSidebar() {
  const nonArch = db.tasks.filter(t => !isArchived(t));
  const openCount = nonArch.filter(t => t.status !== 'done').length;
  const archCount = db.tasks.filter(isArchived).length;
  const q = sideSearch.trim().toLowerCase();

  // Order rooms: pinned first, then most recently updated
  const sortedRooms = [...nonArch].sort((a, b) => Number(b.star) - Number(a.star) || b.updated.localeCompare(a.updated));

  const folderHtml = db.projects.map(p => {
    const items = sortedRooms.filter(t => t.pid === p.id && (!q || `${t.title} ${p.name}`.toLowerCase().includes(q)));
    if (q && !items.length) return '';
    return `
      <div class="side-sec">
        <span style="display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden">${dot(p.color)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${E(p.name)}</span></span>
        ${btn('new-in-proj', ic('plus', 13), '', p.id, `${p.name}에 새 방 추가`)}
      </div>
      <nav class="nav-group">
        ${items.map(t => {
          const isActive = page === 'chat' && current === t.id;
          const busyDot = isTaskBusy(t) ? '<i class="room-run-dot" title="AI 실행 중"></i>' : '';
          const artCnt = (t.artifacts || []).length;
          return `<div class="nav-room-row${isActive ? ' active-room' : ''}${openRoomMenuId === t.id ? ' menu-open' : ''}">
            ${btn('open-room',
              `${busyDot || (t.star ? ic('star', 12) : ic('chat', 13))}<span class="nav-label">${E(t.title)}</span>${artCnt ? `<span class="nav-count">${artCnt}</span>` : ''}`,
              'nav-item' + (isActive ? ' active' : ''), t.id, t.title)}
            ${btn('room-menu', ic('more', 14), 'room-more-btn', t.id, '방 메뉴 (이름 바꾸기 · 삭제)')}
          </div>`;
        }).join('') || `<small style="padding:2px 10px 4px;display:block;font-size:11px;color:var(--subtle)">방 없음</small>`}
      </nav>`;
  }).join('');

  const cfgMap = db.agents || {};
  const orderedAIs = [...AGENTS].sort((a, b) => (cfgMap[a]?.priority ?? 9) - (cfgMap[b]?.priority ?? 9));
  const aiRowsHtml = orderedAIs.map(name => {
    const nowSec = Date.now() / 1000;
    const { metaTxt, metaCls, rdy, calls, quota } = computeSidebarAiSummary(name, nowSec);
    const showWindows = quota.available && quota.windows?.length && !isQuotaStale(quota, nowSec);
    const shortWinLabel = lbl => String(lbl || '').replace(/\s*한도$/, '') || '한도';
    const tipBody = showWindows
      ? `<div class="tip-head"><span>${E(name)}${quota.plan ? ` · ${E(quota.plan)}` : ''}</span>${quota.observed_at ? `<span class="tip-head-time">${E(fmtClock(quota.observed_at))}</span>` : ''}</div>` +
        `<div class="tip-grid">` +
        quota.windows.map((w, idx) =>
          `<span class="tip-k">${E(shortWinLabel(w.label))}</span>` +
          `<span class="tip-v" data-tip-win="${E(name)}:${idx}">${E(formatQuotaVal(w, nowSec))}</span>` +
          `<span class="tip-r" data-reset-short="${E(w.resets_at || '')}">${E(fmtResetShort(w.resets_at, nowSec))}</span>`
        ).join('') +
        `</div>`
      : `<div class="tip-head"><span>${E(name)}</span><span class="tip-head-time">${E(rdy.label)}</span></div>` +
        `<div style="opacity:.85">${E(isQuotaStale(quota, nowSec) ? '관측 후 24시간 경과 · 재조회 필요' : (quota.reason || '잔여량 미조회'))}</div>`;
    return btn('go',
      `<span class="side-ai-left"><i class="side-ai-dot ${name}"></i><span>${name}</span></span><span class="side-ai-meta ${metaCls}" data-side-ai-meta="${E(name)}">${E(metaTxt)}</span><div class="side-ai-tip">${tipBody}</div>`,
      'side-ai-row', 'team', '');
  }).join('');

  const themeIcon = prefs.theme === 'dark' ? 'moon' : prefs.theme === 'light' ? 'sun' : 'monitor';

  $('#side').innerHTML = `
    <div class="side-head">
      <div class="brand" title="Agent Office"><img src="/mark.svg" alt=""><span>Agent Office</span></div>
      ${btn('toggle-side', ic(prefs.sidebar_collapsed ? 'chevR' : 'panelL', 15), 'icon-btn desktop-collapse-btn', '', prefs.sidebar_collapsed ? '사이드바 펼치기' : '사이드바 접기')}
    </div>
    <div class="side-cta-wrap">
      ${btn('new', `${ic('plus', 15)}<span>새 방</span><kbd>${shortcutKey} N</kbd>`, 'side-cta', '', `새 작업방 만들기 (${shortcutKey}+N)`)}
    </div>
    <div class="side-search-wrap">
      <input id="side-search" type="search" placeholder="방 검색..." value="${E(sideSearch)}">
    </div>
    <div class="side-scroll">
      <nav class="nav-group">
        ${btn('go', `${ic('list', 14)}<span class="nav-label">전체 업무 목록</span>${openCount ? `<span class="nav-count">${openCount}</span>` : ''}`, 'nav-item' + (page === 'all' ? ' active' : ''), 'all', '전체 업무 목록')}
      </nav>
      ${folderHtml}
      <div class="side-divider"></div>
      <nav class="nav-group">
        ${btn('project', `${ic('plus', 14)}<span class="nav-label">새 프로젝트 폴더</span>`, 'nav-item', '', '새 프로젝트 폴더')}
        ${btn('go', `${ic('flow', 14)}<span class="nav-label">워크플로</span>`, 'nav-item' + (page === 'flows' ? ' active' : ''), 'flows', '워크플로')}
        ${btn('go', `${ic('archive', 14)}<span class="nav-label">보관함</span>${archCount ? `<span class="nav-count">${archCount}</span>` : ''}`, 'nav-item' + (page === 'archive' ? ' active' : ''), 'archive', '보관함')}
        ${btn('go', `${ic('settings', 14)}<span class="nav-label">설정 및 데이터</span>`, 'nav-item' + (page === 'settings' ? ' active' : ''), 'settings', '설정 및 데이터')}
      </nav>
    </div>
    <div class="side-ai-box">
      <div class="side-ai-head"><span>내 AI</span><div style="display:flex;gap:4px">${btn('refresh-quota', ic('refresh', 12), 'icon-btn', '', '공식 CLI 잔여 한도 조회')}${btn('go', '관리', 'btn btn-ghost btn-sm', 'team')}</div></div>
      ${aiRowsHtml}
    </div>
    <div class="side-foot">
      <div class="side-status" title="로컬 SQLite 저장"><i class="side-status-dot"></i><span>로컬 저장소</span></div>
      ${btn('cycle-theme', ic(themeIcon, 15), 'icon-btn', '', '테마 전환')}
      ${btn('tray', ic('chevD', 15), 'icon-btn tray-only', '', isMac ? 'Dock으로 최소화' : '트레이로 숨기기')}
    </div>`;
}

function renderTopBar() {
  const r = room();
  const isChat = page === 'chat' && !!r;
  const title = isChat ? r.title : (VIEWS[page] || project(page)?.name || 'Agent Office');
  const inspActive = window.innerWidth <= 1100
    ? document.body.classList.contains('inspector-drawer-open')
    : !!prefs.right_panel_open;

  $('#bar').innerHTML = `
    ${btn('menu', ic('menu', 16), 'icon-btn mobile-only', '', '메뉴 열기')}
    <div class="crumb">
      ${btn('go', 'Agent Office', '', 'chat')}
      ${ic('chevR', 13)}
      ${isChat ? `${btn('go', E(project(r.pid)?.name || '개인 업무'), '', r.pid)}${ic('chevR', 13)}<strong>${E(r.title)}</strong>` : `<strong>${E(title)}</strong>`}
    </div>
    <div class="spacer"></div>
    ${btn('cmd', `${ic('search', 14)}<span>빠른 검색</span><kbd>${shortcutKey} K</kbd>`, 'search-trigger', '', `빠른 검색 (${shortcutKey}+K)`)}
    ${isChat ? btn('toggle-inspector', ic('panelR', 15), 'icon-btn' + (inspActive ? ' active' : ''), '', '오른쪽 역할·결과물 패널 토글') : ''}
    ${btn('new', `${ic('plus', 14)}새 방`, 'btn btn-primary btn-sm mobile-only', '', `새 방 (${shortcutKey}+N)`)}`;
}

// ==================== 3-Pane Chat Room View ====================
function fmtDue(t) {
  if (!t.due) return { text: '마감 없음', urgent: false };
  const td = today();
  const tm = localDateStr(1);
  let text = t.due.slice(5).replace('-', '.');
  if (t.due === td) text = '오늘 마감';
  else if (t.due === tm) text = '내일 마감';
  else if (t.due < td && t.status !== 'done') text = `${t.due.slice(5).replace('-', '.')} 지남`;
  return { text, urgent: t.due <= td && t.status !== 'done' };
}

function renderChatRoom(t) {
  const p = project(t.pid) || { name: '개인 업무', color: 0 };
  const dueInfo = fmtDue(t);
  const lastRun = latestRun(t);
  const arts = t.artifacts || [];
  const messages = t.messages || [];
  const maskChecked = drafts.mask[t.id] !== undefined ? drafts.mask[t.id] : true;
  const pf = computeChatPreflight(t);
  const { run, roles, roleConflict, modeVal, isCritical, preflightHtml, routePreview, submitDisabled, submitTitle } = pf;

  // Build chat messages HTML (plus gentle intro if room is brand new)
  const msgsHtml = messages.length ? messages.map(m => {
    if (m.role === 'user') {
      return `<div class="msg-row user">
        <div class="msg-head"><span class="msg-badge">${E(m.badge || '요청')}</span><span class="msg-time">${fmtClock(m.at)}</span></div>
        <div class="msg-bubble">${E(m.text)}</div>
      </div>`;
    }
    const art = m.artifact_id ? find(arts, m.artifact_id) : null;
    const cls = m.warn ? 'warn' : (m.passed ? 'pass' : '');
    const warnNote = m.warnings?.length ? `<small style="color:var(--review-fg)">참고: ${E(m.warnings.join(' · '))}</small>` : '';
    const diagHtml = m.diag ? `<details data-dk="diag-${E(m.id)}" style="margin-top:6px"><summary>오류 상세 보기 (개인정보 가림 적용)</summary><pre class="preview-box" style="margin-top:4px;max-height:140px">${E(m.diag)}</pre></details>` : '';
    const artHtml = art ? (() => {
      const cAll = [...art.content].length;
      const cNoSp = [...art.content.replace(/\s+/g, '')].length;
      const idx = arts.indexOf(art);
      const revLabel = art.review_status === 'passed' ? '독립 검수 통과'
        : art.review_status === 'rejected' ? '검수 반려'
        : '미검수';
      const fmtLabel = art.errors?.length ? `형식 오류(${art.errors.join(', ')})` : '형식 정상';
      return `<div class="art-card">
        <div class="art-card-info">
          <div class="art-card-title">${ic('file', 13)} ${E(art.title)} v${art.version}</div>
          <div class="art-card-sub">작성: ${E(art.who)} · ${cAll.toLocaleString()}자 (공백 제외 ${cNoSp.toLocaleString()}자) · ${E(fmtLabel)} · ${E(revLabel)}</div>
        </div>
        <div class="page-actions">
          ${btn('open-art', '열기', 'btn btn-outline btn-sm', art.id)}
          ${btn('copy-art', '복사', 'btn btn-outline btn-sm', art.id)}
          ${idx > 0 ? btn('compare-art', '이전 비교', 'btn btn-outline btn-sm', art.id) : ''}
        </div>
      </div>`;
    })() : '';
    return `<div class="msg-row ${E(m.role)}">
      <div class="msg-head">
        ${AGENTS.includes(m.who) ? `<i class="side-ai-dot ${m.who}"></i>` : ''}
        <span class="msg-who">${E(m.who)}</span>
        ${m.badge ? `<span class="msg-badge">${E(m.badge)}</span>` : ''}
        <span class="msg-time">${fmtClock(m.at)}</span>
      </div>
      <div class="msg-bubble ${cls}">${E(m.text)}${diagHtml}</div>
      ${warnNote}
      ${artHtml}
    </div>`;
  }).join('') : `<div class="msg-row system">
    <div class="msg-head"><span class="msg-who">Agent Office</span><span class="msg-badge">작업방 안내</span></div>
    <div class="msg-bubble">아래 입력창에 업무를 지시하면 오른쪽에 배정된 AI 팀(${E(roles.lead)} · ${E(roles.plan)} · ${E(roles.write)} · ${E(roles.review)})이 순서대로 협업합니다.\n특정 AI 한 명만 부르려면 <code>@Codex</code>, <code>@Claude</code>, <code>@Gemini</code>를 붙여 입력하거나 실행 모드를 선택하세요.</div>
  </div>`;

  // Active running bar OR paused/failed resume bar
  let runBarHtml = '';
  if (run) {
    const curSt = run.steps[run.step_idx] || run.steps[run.steps.length - 1];
    const startAt = curSt?.at || run.at;
    const sec = startAt ? Math.max(0, Math.floor((Date.now() - new Date(startAt).getTime()) / 1000)) : 0;
    const elapsed = sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초 경과` : `${sec}초 경과`;
    runBarHtml = `<div class="run-bar">
      <div class="run-bar-left">
        <i class="room-run-dot"></i>
        <strong>${E(curSt?.agent || 'AI')} · ${E(curSt?.name || '실행')}</strong>
        <span id="run-elapsed" data-start="${E(startAt)}">${elapsed}</span>
        <small>(호출 ${run.calls}/${run.max_calls})</small>
      </div>
      <div class="page-actions">
        ${run.pause_requested ? '<span class="badge review">일시정지 예약됨</span>' : btn('run-pause', `${ic('pause', 13)}일시정지`, 'btn btn-outline btn-sm')}
        ${btn('run-cancel', `${ic('x', 13)}실행 취소`, 'btn btn-outline btn-sm btn-danger')}
      </div>
    </div>`;
  } else if (lastRun && ['paused', 'failed', 'quota', 'unknown', 'needs_review'].includes(lastRun.status) && lastRun.step_idx < lastRun.steps.length) {
    const nextStep = lastRun.steps[lastRun.step_idx];
    const isErr = ['failed', 'quota', 'unknown'].includes(lastRun.status);
    const hasBudget = (lastRun.calls || 0) < (lastRun.max_calls || 1);
    runBarHtml = `<div class="run-bar ${isErr ? 'error' : 'paused'}">
      <div class="run-bar-left">
        <strong>${hasBudget ? (isErr ? '실행이 중단되었습니다' : '다음 단계 확인 대기 중') : `호출 상한(${lastRun.calls}/${lastRun.max_calls}회) 소진`}</strong>
        <span>${hasBudget
          ? `다음 단계: ${E(nextStep.name)} (${E(nextStep.agent)}) · 잔여 호출 ${lastRun.max_calls - lastRun.calls}회`
          : '이 실행의 호출 상한을 모두 사용했습니다. 아래 입력창에서 새 요청으로 다시 시작해 주세요.'}</span>
      </div>
      <div class="page-actions">
        ${hasBudget ? btn('run-continue', `${ic('play', 13)}${isErr ? '이 단계부터 재개' : '다음 단계 진행'}`, 'btn btn-primary btn-sm') : ''}
      </div>
    </div>`;
  }

  // Right panel: Role assignments + Stepper + Artifacts + Room info
  const roleDefs = [
    ['lead', '팀장'],
    ['plan', '설계·분석'],
    ['write', '작성·만들기'],
    ['review', '검토 (독립)'],
  ];

  const legacyOutputs = activeOutputs(t);

  return `<div class="chat-shell">
    <section class="chat-center">
      <div class="chat-room-head">
        <div class="chat-room-title">
          ${dot(p.color)}
          <h1 title="${E(t.title)}">${E(t.title)}</h1>
          ${t.due ? `<span class="badge ${dueInfo.urgent ? 'failed' : 'hold'}">${E(dueInfo.text)}</span>` : ''}
          ${statusBadge(t.status)}
        </div>
        <div class="page-actions">
          ${btn('star-row', ic('star', 14), 'icon-btn' + (t.star ? ' active' : ''), t.id, t.star ? '고정 해제' : '상단 고정')}
          ${btn('gemini-handoff', `${ic('external', 13)}Gemini 앱 연계`, 'btn btn-outline btn-sm', t.id, '가린 요청 복사 후 Gemini 일반 앱(수동) 결과 기록')}
          ${btn('export-room-md', `${ic('download', 13)}외부용 .md`, 'btn btn-outline btn-sm', t.id, '식별자 가리기 미리보기 후 외부 AI 업로드용 .md 복사·저장')}
          ${btn('edit', `${ic('edit', 13)}방 설정`, 'btn btn-outline btn-sm')}
        </div>
      </div>

      <div id="chat-stream" class="chat-stream">${msgsHtml}</div>

      ${runBarHtml}

      <div class="composer-wrap">
        <div id="composer-preflight">${preflightHtml}</div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;font-size:11.5px;color:var(--muted)">
          <span id="composer-route">${E(routePreview)}</span>
          ${t.sensitive ? '<span title="민감 자료 방: 공급사·마스킹·첨부 범위 변경 시 승인 확인">민감 보호 켜짐</span>' : ''}
        </div>
        <form id="chat-form" class="composer-box">
          <textarea id="chat-input" name="text" rows="2" placeholder="${run ? '실행 중 중간 개입 지시 입력 (기본: 다음 단계에 전달)...' : '요청 입력 또는 @Codex / @Claude / @Gemini 지정... (Enter 전송 · Shift+Enter 줄바꿈)'}"></textarea>
          <div class="composer-foot">
            <div class="composer-controls">
              ${run ? `
                <select id="intervene-kind" class="composer-sel" aria-label="개입 방식">
                  <option value="next">다음 단계에 전달 (기본)</option>
                  <option value="immediate">즉시 중단 (자동 재실행 안 함)</option>
                  <option value="memo">메모만 저장 (0회)</option>
                </select>
              ` : `
                <select id="chat-mode" class="composer-sel" aria-label="실행 모드">
                  ${opts([
                    ['fast', '빠른 협업 (최대 4회)'],
                    ['single', '단일 AI (1회)'],
                    ['step', '단계별 확인'],
                    ['auto', '복합 협업 · 실험 (최대 6회)'],
                    ['direct', '직접 메모 (0회)'],
                  ], modeVal)}
                </select>
                <label class="inline" style="font-size:12px;color:var(--muted);display:inline-flex;align-items:center;gap:5px;cursor:pointer" title="중요/제출용 표시 (중요 업무 전용 AI 허용)">
                  <input type="checkbox" id="chat-critical" ${isCritical ? 'checked' : ''}>제출용(중요)
                </label>
                <label class="inline" style="font-size:12px;color:var(--muted);display:inline-flex;align-items:center;gap:5px;cursor:pointer" title="전화번호·이메일·주민번호·인증키 패턴 자동 가리기">
                  <input type="checkbox" id="chat-mask" ${maskChecked ? 'checked' : ''}>식별자 가리기
                </label>
                ${btn('room-attach', `${ic('paperclip', 13)}자료 첨부`, 'btn btn-ghost btn-sm', '', '텍스트/코드 파일 첨부')}
                <input type="file" id="room-attach-file" hidden>
              `}
            </div>
            <button type="submit" class="btn btn-primary btn-sm" ${submitDisabled ? `disabled title="${E(submitTitle)}"` : ''}>${ic('send', 13)}${run ? '개입 전송' : '전송'}</button>
          </div>
        </form>
      </div>
    </section>

    <aside class="chat-right" aria-label="역할 배정 및 결과물">
      <section class="insp-card">
        <div class="insp-title"><span>역할 배정</span><small>방별 설정</small></div>
        <div class="prop-grid">
          ${roleDefs.map(([k, label]) => `
            <div class="role-row">
              <span>${label}</span>
              <select class="role-sel-sm" data-room-role="${k}" aria-label="${label} AI">
                ${opts(['Gemini', 'Codex', 'Claude', '직접'].map(a => [a, a]), roles[k])}
              </select>
            </div>`).join('')}
        </div>
        ${roleConflict ? '<div class="error-callout" style="margin-top:8px;font-size:11.5px">독립 검수 원칙: 작성 AI와 검토 AI는 서로 다르게 지정해야 합니다.</div>' : ''}
        ${!providerInfo.Gemini?.detected && Object.values(roles).includes('Gemini') ? '<div class="warn-box" style="margin-top:8px;font-size:11.5px"><span>Antigravity CLI(<code>agy</code>)가 미설치 상태입니다. 자동 실행에는 Codex·Claude를 배정하거나 상단의 <strong>Gemini 앱 연계</strong>(수동)를 이용해 주세요.</span></div>' : ''}
      </section>

      <section class="insp-card">
        <div class="insp-title">
          <span>진행 상황</span>
          <small>${lastRun ? `Run #${(t.runs || []).length} · ${lastRun.calls}/${lastRun.max_calls}회` : '대기 중'}</small>
        </div>
        <div class="stepper">
          ${lastRun ? lastRun.steps.map((st, idx) => {
            const done = st.status === 'done';
            const cur = st.status === 'running' || (idx === lastRun.step_idx && lastRun.status === 'paused');
            return `<div class="step-row ${done ? 'done' : cur ? 'current' : ''}">
              <span class="step-idx">${done ? ic('check', 10) : idx + 1}</span>
              <div class="step-info">
                <div class="step-name"><span>${E(st.name)}</span></div>
                <div class="step-sub">${E(st.agent)}${st.end ? ` · ${fmtClock(st.end)}` : st.status === 'running' ? ' · 진행 중' : ''}</div>
              </div>
            </div>`;
          }).join('') : '<small>채팅창에 요청을 입력하면 단계별 진행 상황이 여기에 실시간으로 표시됩니다.</small>'}
        </div>
      </section>

      <section class="insp-card">
        <div class="insp-title"><span>결과물 버전</span><small>${arts.length}건</small></div>
        ${arts.length ? [...arts].reverse().map(a => btn('open-art',
          `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${ic('file', 13)} ${E(a.title)} v${a.version}</span><small>${[...a.content].length}자</small>`,
          'asset-btn', a.id)).join('')
          : '<small>AI가 작성한 문서·코드 결과물이 버전별로 여기에 정리됩니다.</small>'}
        ${legacyOutputs.length ? `<details data-dk="legacy-out" style="margin-top:8px"><summary>기존 v1 단계 결과 (${legacyOutputs.length}건)</summary><div style="margin-top:6px">${legacyOutputs.map(h => btn('download-legacy', `<span>${E(h.label)} v${h.version}</span>${ic('download', 13)}`, 'asset-btn', h.id)).join('')}</div></details>` : ''}
      </section>

      <section class="insp-card">
        <div class="insp-title">
          <span>방 속성 · 기본 지침</span>
          ${t.status === 'done'
            ? btn('status', '다시 열기', 'btn btn-ghost btn-sm', 'doing')
            : btn('status', '완료 처리', 'btn btn-ghost btn-sm', 'done')}
        </div>
        <div class="prop-grid" style="margin-bottom:8px">
          <div class="prop-row"><span>프로젝트</span><strong>${E(p.name)}</strong></div>
          <div class="prop-row"><span>마감일</span><strong class="${dueInfo.urgent ? 'urgent' : ''}">${E(t.due || '미지정')}</strong></div>
          ${t.filename ? `<div class="prop-row"><span>첨부 파일</span><small>${E(t.filename)}</small></div>` : ''}
        </div>
        <form id="next-form" class="next-inline" style="margin-bottom:8px">
          <input id="next-input" name="next" maxlength="250" placeholder="다음 행동 메모" value="${E(t.next)}">
          <button type="submit" class="btn btn-outline btn-sm">저장</button>
        </form>
        ${t.desc ? `<details data-dk="room-desc"><summary>방 기본 지침 보기</summary><pre class="tl-text" style="font-size:12px;margin-top:6px">${E(t.desc)}</pre></details>` : '<small>방 설정에서 기본 지침·참고 자료를 넣을 수 있습니다.</small>'}
        <div class="page-actions" style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border)">
          ${btn('duplicate', '복제', 'btn btn-ghost btn-sm', t.id)}
          ${btn('archive-toggle', isArchived(t) ? '복구' : '보관', 'btn btn-ghost btn-sm', isArchived(t) ? 'false' : 'true')}
          ${btn('delete', '삭제', 'btn btn-ghost btn-sm btn-danger')}
        </div>
      </section>
    </aside>
  </div>`;
}

function restoreRoomDrafts(tid) {
  const ci = $('#chat-input');
  if (ci && drafts.chat[tid]) ci.value = drafts.chat[tid];
  const ni = $('#next-input');
  if (ni && drafts.next[tid] !== undefined) ni.value = drafts.next[tid];
}

// ==================== Auxiliary Views (Task List / Flows / AI / Settings) ====================
function filteredTasks(scope) {
  let list = db.tasks.filter(t => {
    if (scope === 'archive') return isArchived(t);
    if (isArchived(t)) return false;
    if (project(scope)) return t.pid === scope;
    return true;
  });
  if (filters.pid !== 'any' && !project(scope)) list = list.filter(t => t.pid === filters.pid);
  if (filters.ai !== 'any') list = list.filter(t => (t.roles?.write || '직접') === filters.ai || (t.roles?.lead || '') === filters.ai);
  if (filters.status !== 'any') {
    list = list.filter(t => filters.status === 'open' ? t.status !== 'done' : t.status === filters.status);
  }
  if (filters.q.trim()) {
    const q = filters.q.trim().toLowerCase();
    list = list.filter(t => `${t.title} ${t.desc} ${t.next} ${project(t.pid)?.name || ''}`.toLowerCase().includes(q));
  }
  const arr = [...list];
  if (filters.sort === 'due') arr.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  else if (filters.sort === 'star') arr.sort((a, b) => Number(b.star) - Number(a.star) || b.updated.localeCompare(a.updated));
  else arr.sort((a, b) => (a.status === 'done') - (b.status === 'done') || Number(b.star) - Number(a.star) || b.updated.localeCompare(a.updated));
  return arr;
}

function renderTaskListView() {
  const proj = project(page);
  const title = VIEWS[page] || proj?.name || '전체 업무 목록';
  const list = filteredTasks(page);
  const isArch = page === 'archive';
  const hasDone = !isArch && db.tasks.some(t => !isArchived(t) && t.status === 'done');

  return `
    <div class="page-head">
      <div class="page-head-left">
        ${proj ? dot(proj.color) : ''}
        <div>
          <h1>${E(title)}</h1>
          <div class="page-head-sub">${list.length}개 작업방 · 행을 클릭하면 해당 채팅 작업실로 바로 이동합니다.</div>
        </div>
      </div>
      <div class="page-actions">
        ${proj ? btn('project', `${ic('edit', 14)}폴더 수정`, 'btn btn-outline', proj.id) : ''}
        ${proj && proj.id !== 'inbox' ? btn('delete-project', `${ic('trash', 14)}삭제`, 'btn btn-outline btn-danger', proj.id) : ''}
        ${hasDone ? btn('archive-done', `${ic('archive', 14)}완료 업무 정리`, 'btn btn-outline') : ''}
        ${btn('go', `${ic('chat', 14)}채팅 작업실로`, 'btn btn-outline', 'chat')}
      </div>
    </div>

    <section class="surface">
      <div class="toolbar">
        <div class="search-box">${ic('search', 14)}<input id="list-search" type="search" placeholder="작업방, 지침, 다음 행동 검색" value="${E(filters.q)}"></div>
        ${!proj ? `<select id="f-pid" class="filter-sel">${opts([['any', '모든 프로젝트'], ...db.projects.map(p => [p.id, p.name])], filters.pid)}</select>` : ''}
        <select id="f-ai" class="filter-sel">${opts([['any', '모든 담당'], ['Codex', 'Codex'], ['Claude', 'Claude'], ['Gemini', 'Gemini'], ['직접', '직접']], filters.ai)}</select>
        ${!isArch ? `<select id="f-status" class="filter-sel">${opts([['any', '모든 상태'], ['open', '미완료'], ['todo', '할 일'], ['doing', '진행 중'], ['review', '확인 대기'], ['hold', '보류'], ['done', '완료']], filters.status)}</select>` : ''}
        <select id="f-sort" class="filter-sel">${opts([['default', '기본순'], ['due', '마감일순'], ['star', '중요도순']], filters.sort)}</select>
      </div>
      <div class="task-table-head">
        <span></span><span></span><span>작업방</span><span>프로젝트</span><span class="col-step">최근 실행</span><span>작성 AI</span><span>${isArch ? '복구' : '상태'}</span><span style="text-align:right">마감일</span>
      </div>
      <div id="task-table-body">
        ${list.map(t => {
          const p = project(t.pid) || { name: '개인 업무', color: 0 };
          const lr = latestRun(t);
          const stepLabel = lr ? `${lr.steps[Math.min(lr.step_idx, lr.steps.length - 1)]?.name || '완료'} (${(t.artifacts || []).length}건)` : `${(t.artifacts || []).length}건 결과물`;
          const dueInfo = fmtDue(t);
          const isDone = t.status === 'done';
          return `<div class="task-row ${isDone ? 'is-done' : ''}">
            ${btn('toggle', isDone ? ic('check', 11) : '', 'tick', t.id, '완료 전환')}
            ${btn('star-row', ic('star', 13), 'star-btn' + (t.star ? ' on' : ''), t.id, '고정 전환')}
            ${btn('open-room', `<span class="task-title">${E(t.title)}</span>${t.next ? `<span class="task-sub">다음: ${E(t.next)}</span>` : ''}`, 'task-main-btn', t.id)}
            <div class="col-proj">${dot(p.color)}<span>${E(p.name)}</span></div>
            <div class="col-step">${E(stepLabel)}</div>
            <div class="col-ai">${aiPill(t.roles?.write || '직접')}</div>
            <div class="col-status">${isArch ? btn('restore-row', '복구', 'btn btn-outline btn-sm', t.id) : statusBadge(t.status)}</div>
            <div class="col-due ${dueInfo.urgent ? 'urgent' : ''}">${E(t.due ? dueInfo.text : '—')}</div>
          </div>`;
        }).join('') || emptyState('list', isArch ? '보관된 작업방이 없습니다.' : '조건에 맞는 작업방이 없습니다.')}
      </div>
    </section>`;
}

function renderFlows() {
  return `
    <div class="page-head">
      <div><h1>워크플로 템플릿</h1><div class="page-head-sub">새 방을 만들 때 기본 역할과 단계 템플릿으로 사용됩니다.</div></div>
      <div class="page-actions">${btn('flow', `${ic('plus', 14)}새 워크플로`, 'btn btn-primary', '')}</div>
    </div>
    <div class="wf-grid">
      ${db.flows.map(f => {
        const used = db.tasks.filter(t => t.flow === f.id).length;
        return `<section class="wf-card">
          <div class="wf-head"><h2>${ic('flow', 15)}${E(f.name)}</h2><small>${f.steps.length ? `${f.steps.length}단계 + 승인` : '직접 수행'}</small></div>
          <div class="wf-pipeline">
            ${f.steps.map((st, idx) => `<div class="wf-node"><small style="width:16px;text-align:center">${idx + 1}</small><span style="font-weight:550">${E(st[0])}</span><span class="wf-node-kind">${E(STEP_KIND_LABELS[st[2]] || st[2])}</span>${aiPill(st[1])}</div>`).join('')}
            <div class="wf-node"><small style="width:16px;text-align:center">${ic('check', 12)}</small><span>사용자 최종 확인</span><span class="wf-node-kind">최종</span>${aiPill('직접')}</div>
          </div>
          <div class="wf-foot">
            <div class="page-actions">
              ${f.id !== 'manual' ? btn('flow-edit', '편집', 'btn btn-ghost btn-sm', f.id) : ''}
              ${btn('flow-dup', '복제', 'btn btn-ghost btn-sm', f.id)}
              ${f.id !== 'manual' && used === 0 ? btn('flow-del', '삭제', 'btn btn-ghost btn-sm btn-danger', f.id) : ''}
            </div>
            ${btn('new', `이 절차로 새 방 ${ic('arrow', 13)}`, 'btn btn-outline btn-sm', f.id)}
          </div>
        </section>`;
      }).join('')}
    </div>`;
}

function renderTeam() {
  const cfgMap = db.agents || {};
  const ordered = [...AGENTS].sort((a, b) => (cfgMap[a]?.priority ?? 9) - (cfgMap[b]?.priority ?? 9));
  const allAttempts = db.tasks.flatMap(t => (t.history || []).filter(h => h.kind === 'attempt').map(h => ({ ...h, taskId: t.id, taskTitle: t.title })));

  return `
    <div class="page-head">
      <div><h1>AI 관리</h1><div class="page-head-sub">Codex · Claude · Gemini(Antigravity CLI)의 공식 연결 상태, 잔여 한도, 사용 정책과 역할을 관리합니다.</div></div>
      <div class="page-actions">
        ${btn('refresh-quota', `${ic('refresh', 14)}잔여 한도 조회`, 'btn btn-primary')}
        ${btn('refresh', `${ic('refresh', 14)}CLI·로그인 다시 확인`, 'btn btn-outline')}
      </div>
    </div>

    <div class="ai-grid">
      ${ordered.map((name, idx) => {
        const cfg = cfgMap[name] || { status: 'available', policy: 'balanced', login_checked: false, priority: idx + 1, roles: [], note: '' };
        const info = providerInfo[name] || { detected: !!available[name], path: '', command: AI_CLI[name][0], auth: { state: 'missing', label: '미설치', detail: '', auto: true }, legacy_path: '' };
        const auth = info.auth || {};
        const myAttempts = allAttempts.filter(a => a.who === name).sort((a, b) => b.at.localeCompare(a.at));
        const todayCount = todayCallsFor(name);
        const okCount = myAttempts.filter(a => a.state === 'ok').length;
        const failCount = myAttempts.filter(a => ['failed', 'quota', 'unknown'].includes(a.state)).length;
        const runningTask = db.tasks.find(t => isTaskBusy(t) && (activeRun(t)?.steps[activeRun(t).step_idx]?.agent === name || (t.history || []).some(h => h.state === 'running' && h.who === name)));

        let loginHtml = '';
        if (!info.detected) {
          loginHtml = `<span class="badge ${auth.state === 'deprecated' ? 'review' : 'hold'}">${E(auth.label || 'CLI 미설치')}</span>`;
        } else if (auth.auto) {
          const bCls = auth.state === 'logged_in' ? 'done' : auth.state === 'checking' ? 'doing' : 'check';
          loginHtml = `<span class="badge ${bCls}">${E(auth.label)}</span>` +
            btn('ai-login', auth.state === 'logged_in' ? '계정 전환' : '로그인하기', auth.state === 'logged_in' ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm', name) +
            (auth.detail && auth.state === 'logged_in' ? `<small style="width:100%">${E(auth.detail)}</small>` : '');
        } else {
          loginHtml = `<span class="badge ${cfg.login_checked ? 'done' : 'check'}">${cfg.login_checked ? '직접 확인됨' : '확인 필요'}</span>` +
            btn('ai-login', '로그인하기', 'btn btn-outline btn-sm', name) +
            btn('ai-login-toggle', cfg.login_checked ? '해제' : '확인 표시', 'btn btn-ghost btn-sm', name);
        }

        return `<section class="ai-card">
          <div class="ai-card-head">
            ${aiMark(name)}
            <div class="ai-card-title"><b>${E(name)}</b><small>${E(AI_PLAN[name])} · <code>${E(AI_CLI[name][1])}</code></small></div>
            <div class="ai-priority">
              <span>${idx + 1}순위</span>
              ${idx > 0 ? btn('ai-prio', ic('chevU', 13), 'icon-btn', `${name}:${idx}`, '올리기') : ''}
              ${idx < ordered.length - 1 ? btn('ai-prio', ic('chevD', 13), 'icon-btn', `${name}:${idx + 2}`, '내리기') : ''}
            </div>
          </div>

          ${info.legacy_path ? `<div class="warn-box"><span>구 <code>gemini</code> CLI는 개인 Google AI Pro 지원이 종료되었습니다. 공식 <strong>Antigravity CLI(agy)</strong> 설치가 필요합니다.</span></div>` : ''}

          <div class="ai-kv">
            <span class="ai-kv-k">실행 경로</span>
            <span class="ai-kv-v"><strong>${E(info.channel_label || AI_CLI[name][0])}</strong><small>(자동 실행)</small></span>

            <span class="ai-kv-k">CLI 설치</span>
            <span class="ai-kv-v"><span class="badge ${info.detected ? 'available' : 'hold'}">${info.detected ? '공식 CLI 감지됨' : '미설치'}</span>${info.path ? `<span class="ai-path" title="${E(info.path)}">${E(info.path)}</span>` : ''}</span>

            <span class="ai-kv-k">로그인 상태</span>
            <span class="ai-kv-v">${loginHtml}</span>

            <span class="ai-kv-k">모델 선택</span>
            <span class="ai-kv-v"><small>CLI 기본 설정 따름 (모델명 하드코딩 없음)</small></span>

            <span class="ai-kv-k">사용량 단위</span>
            <span class="ai-kv-v"><small>${E(QUOTA_POOL_LABELS[info.quota_pool] || '구독별 독립 관리')}</small></span>

            <span class="ai-kv-k">사용 정책</span>
            <span class="ai-kv-v"><select class="filter-sel" data-ai-policy="${E(name)}">${opts(Object.entries(AGENT_POLICY_LABELS), cfg.policy || 'normal')}</select></span>

            <span class="ai-kv-k">현재 상태</span>
            <span class="ai-kv-v"><select class="filter-sel" data-ai-status="${E(name)}">${opts(Object.entries(AGENT_STATUS_LABELS), cfg.status)}</select></span>

            <span class="ai-kv-k">실행 중</span>
            <span class="ai-kv-v">${runningTask ? btn('open-room', E(runningTask.title), 'btn btn-ghost btn-sm', runningTask.id) : '<small>대기 중</small>'}</span>
          </div>

          <div>
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><small><strong>기본 담당 역할</strong></small>${btn('ai-edit', '역할·메모 편집', 'btn btn-ghost btn-sm', name)}</div>
            <div class="role-tags">${cfg.roles.map(r => `<span class="role-tag">${E(r)}</span>`).join('') || '<small>역할 미지정</small>'}</div>
            ${cfg.note ? `<p style="font-size:12px;margin-top:7px;color:var(--muted)">${E(cfg.note)}</p>` : ''}
          </div>

          <div class="ai-stats">
            <div class="ai-stat-box"><b>${todayCount}</b><small>오늘 호출</small></div>
            <div class="ai-stat-box"><b>${okCount}</b><small>누적 성공</small></div>
            <div class="ai-stat-box"><b>${failCount}</b><small>실패·한도</small></div>
          </div>

          ${(() => {
            const nowSec = Date.now() / 1000;
            const q = info.quota || { available: false, reason: '잔여량 미조회' };
            const staleQ = isQuotaStale(q, nowSec);
            const allExpQ = isQuotaAllExpired(q, nowSec);
            if (q.available && q.windows?.length && !staleQ && !allExpQ) {
              const obsTxt = q.observed_at ? `관측 ${fmtClock(q.observed_at)}` : '';
              const chkTxt = q.checked_at && q.checked_at !== q.observed_at ? `조회 ${fmtClock(q.checked_at)}` : '';
              const timeMeta = [obsTxt, chkTxt].filter(Boolean).join(' · ') || fmtClock(q.updated_at);
              return `<div class="quota-box">
                <div class="quota-box-head"><span>${E(q.source_label || '공식 CLI 한도')}</span><small>${E(timeMeta)}</small></div>
                ${q.windows.map((w, wIdx) => {
                  const expiredW = isWindowExpired(w, nowSec);
                  const isPct = !expiredW && w.kind !== 'count' && typeof w.left_pct === 'number' && Number.isFinite(w.left_pct);
                  const isCnt = !expiredW && w.kind === 'count' && typeof w.remaining_count === 'number' && Number.isFinite(w.remaining_count);
                  const lvl = expiredW ? '' : isPct ? (w.left_pct <= 15 ? 'low' : w.left_pct <= 35 ? 'mid' : '') : (isCnt && w.remaining_count === 0 ? 'low' : '');
                  const barPct = expiredW ? null : isPct ? (w.left_pct > 0 && w.left_pct < 1 ? 1 : w.left_pct) : (isCnt && w.limit_count ? Math.round((w.remaining_count / w.limit_count) * 100) : null);
                  return `<div class="quota-row" tabindex="0">
                    <span class="quota-row-label">${E(w.label)}</span>
                    <span class="quota-row-val ${lvl}" data-quota-val="${E(name)}:${wIdx}">${E(formatQuotaVal(w, nowSec))}</span>
                    ${barPct !== null ? `<div class="quota-track" data-quota-track="${E(name)}:${wIdx}"><div class="quota-fill ${lvl}" style="width:${Math.max(0, Math.min(100, barPct))}%"></div></div>` : ''}
                    <span class="quota-tip" data-reset-short="${E(w.resets_at || '')}">${E(fmtResetShort(w.resets_at, nowSec))}</span>
                  </div>`;
                }).join('')}
                ${q.credits ? `<div class="quota-row"><span class="quota-row-label">크레딧</span><span class="quota-row-val">${E(q.credits)}</span></div>` : ''}
              </div>`;
            }
            const claudeTip = name === 'Claude'
              ? `<details data-dk="claude-sl-tip" style="margin-top:4px"><summary style="font-size:11.5px;color:var(--muted)">Claude Code 공식 statusLine 연동 방법</summary><small style="display:block;margin-top:4px;line-height:1.5">Claude Code <code>statusLine</code> 스크립트에서 수신한 JSON을 <code>~/.agent-office/claude_statusline.json</code>에 저장한 뒤 <strong>잔여 한도 조회</strong>를 누르면 5시간·주간 잔여량과 초기화 남은 시간이 표시됩니다.</small></details>`
              : '';
            const statusTag = allExpQ ? '재조회 필요' : staleQ ? '재조회 필요 (24시간 경과)' : '미조회';
            const reasonTxt = staleQ
              ? '마지막 관측 후 24시간 이상 경과했습니다. 재조회가 필요합니다.'
              : allExpQ
                ? '한도 초기화 시각이 지났습니다. 재조회가 필요합니다.'
                : (q.reason || '공식 경로로 조회된 잔여량이 없습니다.');
            return `<div class="quota-box">
              <div class="quota-box-head"><span>구독 잔여 한도</span><small>${E(statusTag)}</small></div>
              <small style="line-height:1.5">${E(reasonTxt)}</small>
              ${claudeTip}
            </div>`;
          })()}

          <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid var(--border)">
            <small>이 앱의 호출 시도 집계 (전체 구독 잔여량 아님)</small>
            ${btn('guide', '설치 안내', 'btn btn-outline btn-sm', name)}
          </div>
        </section>`;
      }).join('')}

      <section class="ai-card">
        <div class="ai-card-head">
          <span class="ai-mark Gemini" title="Gemini 일반 앱">GA</span>
          <div class="ai-card-title"><b>Gemini 일반 앱</b><small>Google AI Pro · 웹/모바일 수동 연계</small></div>
          <span class="badge hold">수동 연계</span>
        </div>
        <div class="ai-kv">
          <span class="ai-kv-k">실행 경로</span>
          <span class="ai-kv-v"><strong>gemini.google.com</strong><small>(공식 자동 CLI 없음)</small></span>

          <span class="ai-kv-k">모델 선택</span>
          <span class="ai-kv-v"><small>Gemini 앱 UI에서 직접 선택</small></span>

          <span class="ai-kv-k">사용량 단위</span>
          <span class="ai-kv-v"><small>Gemini 일반 앱 전용 (Antigravity와 별도 · 미합산)</small></span>

          <span class="ai-kv-k">독립 검수</span>
          <span class="ai-kv-v"><small>Antigravity와 동일 Gemini 계열 — 교차 자기검수 불가</small></span>
        </div>
        <div class="muted-box" style="font-size:12px">
          Google AI Pro의 <strong>Gemini 일반 앱</strong> 사용량은 Antigravity(<code>agy</code>)와 별도 관리되며, 공식 자동 연동 CLI/API가 없습니다. 자료 조사·긴 문서 요약·초안 발산 시 방 상단의 <strong>LLM용 .md</strong> 또는 요청 문구를 복사해 Gemini 앱에서 실행하고 결과를 방에 기록하면 남는 일반 앱 사용량을 안전하게 활용할 수 있습니다.
        </div>
        <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:6px;border-top:1px solid var(--border)">
          <small>비공식 세션 탈취 · API 자동 전환 미지원</small>
          <div class="page-actions">
            ${btn('gemini-handoff', '수동 결과 기록', 'btn btn-outline btn-sm', current || '')}
            <a class="btn btn-outline btn-sm" href="https://gemini.google.com/" target="_blank" rel="noreferrer">Gemini 앱 열기 ${ic('external', 12)}</a>
          </div>
        </div>
      </section>
    </div>`;
}

function renderSettings() {
  const activeCount = db.tasks.filter(t => !isArchived(t)).length;
  const archivedCount = db.tasks.filter(isArchived).length;
  const doneCount = db.tasks.filter(t => !isArchived(t) && t.status === 'done').length;
  const hasSample = db.tasks.some(t => t.sample);

  return `
    <div class="page-head"><div><h1>설정 및 데이터</h1><div class="page-head-sub">테마, 패널 레이아웃, 로컬 데이터 백업·복원을 관리합니다.</div></div></div>
    <div class="settings-grid">
      <section class="surface surface-pad">
        <h2>화면 테마 및 레이아웃</h2>
        <div class="theme-opts">
          ${btn('set-theme', `${ic('monitor', 16)}<span>시스템</span>`, 'theme-opt' + (prefs.theme === 'system' ? ' active' : ''), 'system')}
          ${btn('set-theme', `${ic('sun', 16)}<span>라이트</span>`, 'theme-opt' + (prefs.theme === 'light' ? ' active' : ''), 'light')}
          ${btn('set-theme', `${ic('moon', 16)}<span>다크</span>`, 'theme-opt' + (prefs.theme === 'dark' ? ' active' : ''), 'dark')}
        </div>
        <div style="display:grid;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border)">
          <label class="inline" style="display:flex;justify-content:space-between;font-size:13px"><span>사이드바 기본 접기</span><input type="checkbox" id="pref-side" ${prefs.sidebar_collapsed ? 'checked' : ''}></label>
          <label class="inline" style="display:flex;justify-content:space-between;font-size:13px"><span>오른쪽 역할·결과물 패널 표시</span><input type="checkbox" id="pref-insp" ${prefs.right_panel_open ? 'checked' : ''}></label>
        </div>
      </section>
      <section class="surface surface-pad">
        <h2>키보드 단축키</h2>
        <div class="shortcut-list">
          <div class="shortcut-row"><span>빠른 전체 검색</span><kbd>${shortcutKey} + K</kbd></div>
          <div class="shortcut-row"><span>새 작업방 만들기</span><kbd>${shortcutKey} + N</kbd></div>
          <div class="shortcut-row"><span>채팅 전송 / 줄바꿈</span><kbd>Enter / Shift+Enter</kbd></div>
          <div class="shortcut-row"><span>모달 · 패널 닫기</span><kbd>Esc</kbd></div>
        </div>
      </section>
      <section class="surface surface-pad" style="grid-column:1/-1">
        <h2>워크스페이스 데이터 관리</h2>
        <p style="font-size:12.5px;margin:6px 0 14px">프로젝트 ${db.projects.length}개 · 활성 방 ${activeCount}개 · 보관됨 ${archivedCount}개 · 워크플로 ${db.flows.length}개</p>
        <div class="page-actions" style="margin-bottom:14px">
          ${btn('export', `${ic('download', 14)}JSON 백업 저장`, 'btn btn-primary')}
          ${btn('import', `${ic('upload', 14)}JSON 백업 복원`, 'btn btn-outline')}
          ${btn('markdown', `${ic('file', 14)}전체 기록 내보내기 (.md)`, 'btn btn-outline')}
          ${btn('undo', '마지막 복원 되돌리기', 'btn btn-outline', '', '', hasUndo ? '' : 'disabled')}
          ${doneCount ? btn('archive-done', `완료 ${doneCount}건 보관`, 'btn btn-outline') : ''}
          ${hasSample ? btn('clear', '예시 데이터 정리', 'btn btn-outline') : ''}
        </div>
        <input id="importfile" type="file" accept=".json" hidden>
      </section>
    </div>`;
}

// ==================== Modals ====================
function openArtifactModal(t, artId) {
  const arts = t.artifacts || [];
  const art = find(arts, artId);
  if (!art) return;
  const idx = arts.indexOf(art);
  const cAll = [...art.content].length;
  const cNoSp = [...art.content.replace(/\s+/g, '')].length;
  const isLatest = idx === arts.length - 1;
  const isCode = art.format === 'code' || !!t.source;

  openModal(
    `${art.title} v${art.version}`,
    `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <small>작성: <strong>${E(art.who)}</strong>${art.source_claim === 'user_reported' ? ' (사용자 신고)' : ''} · 작성자 이력: ${E((art.writers || art.contributors || []).join(', ') || '직접')}${(art.evidence_providers || []).length ? ` · 근거/계획 참여: ${E(art.evidence_providers.join(', '))}` : ''} · ${fmtTime(art.at)}</small>
      <small><strong>${cAll.toLocaleString()}자</strong> (공백 제외 ${cNoSp.toLocaleString()}자) · 형식: ${art.errors?.length ? '오류' : '정상'} · 검수: ${art.review_status === 'passed' ? '독립 검수 통과' : art.review_status === 'rejected' ? '반려됨' : '미검수'}</small>
    </div>
    ${art.errors?.length ? `<div class="error-callout">확인 필요: ${E(art.errors.join(' · '))}</div>` : ''}
    <pre class="doc-body ${isCode ? 'code-body' : ''}" style="max-height:52vh;overflow:auto">${E(art.content)}</pre>
    <div class="page-actions" style="padding-top:8px;border-top:1px solid var(--border)">
      ${btn('copy-art', `${ic('copy', 13)}본문 복사`, 'btn btn-primary btn-sm', art.id)}
      ${btn('download-art', `${ic('download', 13)}파일 저장`, 'btn btn-outline btn-sm', art.id)}
      ${btn('edit-art', `${ic('edit', 13)}직접 수정`, 'btn btn-outline btn-sm', art.id)}
      ${idx > 0 ? btn('compare-art', '이전 버전 비교', 'btn btn-outline btn-sm', art.id) : ''}
      ${!isLatest ? btn('restore-art', '이 버전으로 복원', 'btn btn-outline btn-sm', art.id) : ''}
      ${t.source ? btn('diff-art', `${ic('diff', 13)}원본 비교`, 'btn btn-outline btn-sm', art.id) : ''}
    </div>`,
    null, '', 'wide'
  );
}

function openArtifactEditModal(t, artId) {
  const art = find(t.artifacts || [], artId);
  if (!art) return;
  openModal(
    `${art.title} v${art.version} 직접 수정`,
    `<label class="field">본문<textarea name="content" rows="14" maxlength="100000" required>${E(art.content)}</textarea></label>
    <small>새 버전(v${(t.artifacts[t.artifacts.length - 1]?.version || 0) + 1})으로 저장되며, 독립 검수 무결성을 위해 기존 작성 참여 AI 이력(${E((art.contributors || []).join(', ') || '없음')})이 유지됩니다.</small>`,
    v => save({ op: 'artifact_edit', ...taskToken(t), artifact: art.id, content: v.content }, () => msg('새 버전으로 저장했습니다.')),
    '새 버전 저장', 'wide'
  );
}

async function openArtifactCompareModal(t, artId) {
  const { before, after, chunks } = await api({ op: 'artifact_compare', ...taskToken(t), artifact: artId });
  if (!chunks.some(c => !c.same)) { msg('이전 버전과 내용이 같습니다.'); return; }
  openModal(
    `v${before} → v${after} 변경 비교`,
    `<p style="font-size:12.5px">체크한 항목은 새 버전을 사용하고, 해제하면 이전 문구를 유지해 새 버전으로 반영합니다.</p>` +
    chunks.map((r, i) => r.same
      ? `<pre class="comp-same">${E(r.new)}</pre>`
      : `<section class="comp-chunk"><label class="inline"><input type="checkbox" checked name="edit${i}">새 버전 적용</label><div class="comp-cols"><pre>${E(r.old || '(추가 전)')}</pre><pre>${E(r.new || '(삭제됨)')}</pre></div></section>`).join(''),
    v => {
      const text = chunks.map((r, i) => (r.same || v['edit' + i] ? r.new : r.old)).join('');
      if (!text.trim()) { msg('내용을 모두 비울 수 없습니다.'); return; }
      return save({ op: 'artifact_edit', ...taskToken(t), artifact: artId, content: text }, () => msg('선택한 변경을 새 버전으로 저장했습니다.'));
    },
    '선택 반영', 'wide'
  );
}

function openTaskForm(t, defaultFlow = '', defaultPidOverride = '') {
  const editing = !!t;
  t = t || {};
  const defaultPid = t.pid || defaultPidOverride || project(page)?.id || 'inbox';
  openModal(
    editing ? '방 설정 수정' : '새 작업방 만들기',
    `<label class="field">방 제목 (업무명)<input name="title" required maxlength="100" placeholder="예: S-OIL 자기소개서, 로그인 버그 수정" value="${E(t.title)}"></label>
    <div class="pair">
      <label class="field">프로젝트 폴더<select name="pid">${opts(db.projects.map(p => [p.id, p.name]), defaultPid)}</select></label>
      <label class="field">마감일<input type="date" name="due" value="${E(t.due)}"></label>
    </div>
    <label class="field">기본 절차(역할 프리셋)<select name="flow" id="flowSel">${opts(db.flows.map(f => [f.id, f.name]), t.flow || defaultFlow || 'apply')}</select></label>
    <label class="field">방 기본 지침 및 참고 자료<textarea name="desc" id="desc" rows="5" maxlength="50000" placeholder="이 방의 목표, 참고 자료, 문체 규칙 등을 적어 두면 AI가 매 요청 시 함께 참조합니다.">${E(t.desc)}</textarea></label>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      ${btn('source', `${ic('file', 14)}텍스트 파일 불러오기`, 'btn btn-outline btn-sm')}
      <label class="inline" style="font-size:12px"><input type="checkbox" id="asSource" ${t.source ? 'checked' : ''}>코드 원본 사본으로 첨부</label>
      <small id="filename">${E(t.filename)}</small>
    </div>
    <input type="file" id="sourcefile" hidden><input type="hidden" name="filename" value="${E(t.filename)}">
    <div class="pair">
      <label class="field">기본 중요도<select name="importance">${opts([['low', '낮음'], ['medium', '보통'], ['high', '높음 (제출용/핵심)']], t.importance || 'medium')}</select></label>
      <label class="field" style="align-content:end"><label class="inline"><input type="checkbox" name="sensitive" ${t.sensitive ? 'checked' : ''}>민감 자료 보호 (새 공급사 전송 시 확인)</label></label>
    </div>
    <label class="inline"><input type="checkbox" name="star" ${t.star ? 'checked' : ''}>상단 고정(즐겨찾기)</label>
    <details ${(t.limit || t.banned) ? 'open' : ''}><summary>작성 규칙 (선택)</summary>
      <div class="pair" style="margin-top:8px">
        <label class="field">최대 글자 수<input type="number" name="limit" min="0" max="100000" value="${t.limit || ''}" placeholder="제한 없음"></label>
        <label class="field">금지 표현<input name="banned" maxlength="300" value="${E(t.banned)}" placeholder="쉼표로 구분"></label>
      </div>
    </details>`,
    v => save({
      ...v,
      star: !!v.star,
      sensitive: !!v.sensitive,
      source: ($('#asSource').checked || v.flow === 'code') ? ($('#sourcefile').snapshot || '') : '',
      op: editing ? 'edit' : 'create',
      ...(editing ? taskToken(t) : {}),
    }, id => {
      page = 'chat';
      current = id;
      history.pushState(null, '', '#chat/' + id);
      savePrefs({ last_page: 'chat', last_task: id });
    }),
    editing ? '저장' : '방 만들기'
  );
  $('#sourcefile').snapshot = t.source || '';
}

function openProjectForm(id = '') {
  const p = project(id);
  openModal(
    p ? '프로젝트 수정' : '새 프로젝트 폴더',
    `<label class="field">프로젝트 이름<input name="name" required maxlength="40" value="${E(p?.name)}" placeholder="예: 취업 준비, 개인 개발"></label>
    <label class="field">표시 색상<div class="colors">${COLORS.map((c, i) => `<label><input type="radio" name="color" value="${i}" ${(p?.color ?? (db.projects.length % COLORS.length)) === i ? 'checked' : ''}><i style="background:${c}"></i></label>`).join('')}</div></label>`,
    v => save({ ...v, op: 'project', id: id || undefined })
  );
}

function stepEditorItem(step, idx) {
  const [name, agent, kind, note] = [step[0] || '', step[1] || '직접', step[2] || 'write', step[3] || ''];
  return `<div class="step-editor-item"><div class="step-editor-row"><span class="step-editor-num">${idx + 1}</span>
    <input class="se-name" maxlength="36" required value="${E(name)}" placeholder="단계 이름">
    <select class="se-kind">${opts([['plan', '분석'], ['write', '작성'], ['review', '검토·검수']], kind)}</select>
    <select class="se-agent">${opts(['직접', ...AGENTS].map(x => [x, x]), agent)}</select>
    <div class="step-editor-btns">${btn('step-up', ic('chevU', 13), 'icon-btn')}${btn('step-down', ic('chevD', 13), 'icon-btn')}${btn('step-del', ic('x', 13), 'icon-btn')}</div>
  </div><input class="se-note step-editor-note" maxlength="1000" value="${E(note)}" placeholder="단계별 지시사항 (선택)"></div>`;
}

function openFlowForm(id = '', isEdit = false) {
  const src = id ? find(db.flows, id) : null;
  const initSteps = src ? src.steps : [['초안 작성', 'Claude', 'write', ''], ['독립 검수', 'Gemini', 'review', '']];
  openModal(
    isEdit ? '워크플로 편집' : (src ? '워크플로 복제' : '새 워크플로'),
    `<label class="field">이름<input name="name" id="wf-name" maxlength="40" required value="${E(isEdit ? src.name : (src ? src.name + ' 복사본' : ''))}"></label>
    ${!isEdit && !src ? `<div class="page-actions"><small>프리셋:</small>${btn('wf-preset', '자기소개서 표준', 'btn btn-outline btn-sm', 'apply6')}${btn('wf-preset', '개발 표준', 'btn btn-outline btn-sm', 'dev5')}</div>` : ''}
    <div id="steps-editor" style="display:grid;gap:8px">${initSteps.map(stepEditorItem).join('')}</div>
    <div>${btn('step-add', `${ic('plus', 14)}단계 추가`, 'btn btn-outline btn-sm')}</div>`,
    v => {
      const steps = $$('#steps-editor .step-editor-item').map(el => {
        const note = el.querySelector('.se-note').value.trim();
        const base = [el.querySelector('.se-name').value, el.querySelector('.se-agent').value, el.querySelector('.se-kind').value];
        return note ? [...base, note] : base;
      });
      return save({ op: 'flow', id: isEdit ? src.id : undefined, name: v.name, steps });
    },
    '저장', 'wide'
  );
}

function openAgentEditModal(agentName) {
  const cfg = db.agents?.[agentName] || { roles: [], note: '' };
  openModal(
    `${agentName} 역할 및 메모`,
    `<label class="field">기본 담당 역할 (쉼표 또는 줄바꿈 구분)<textarea name="roles" rows="4">${E((cfg.roles || []).join(', '))}</textarea></label>
    <label class="field">운영 메모<textarea name="note" rows="3" maxlength="300">${E(cfg.note || '')}</textarea></label>`,
    v => save({ op: 'agent_config', agent: agentName, roles: v.roles.split(/[,\n]+/).map(x => x.trim()).filter(Boolean), note: v.note })
  );
}

function openCommandPalette() {
  modalDirty = false;
  M.className = 'cmd-dialog';
  M.innerHTML = `<div class="cmd-input-wrap">${ic('search', 16)}<input id="cmd-input" type="text" placeholder="방, 프로젝트, 명령 검색..." autocomplete="off"><kbd>Esc</kbd></div><div id="cmd-list" class="cmd-list"></div><div class="cmd-foot"><span>↑↓ 이동</span><span>Enter 열기</span><span>Esc 닫기</span></div>`;
  if (!M.open) M.showModal();
  cmdIndex = 0;
  updateCommandResults('');
  $('#cmd-input').focus();
}

function updateCommandResults(query) {
  const q = query.trim().toLowerCase();
  const items = [];
  for (const t of db.tasks.filter(x => !q || `${x.title} ${x.desc} ${project(x.pid)?.name || ''}`.toLowerCase().includes(q)).slice(0, 10)) {
    items.push({ group: '작업방', icon: 'chat', label: t.title, meta: `${project(t.pid)?.name || ''} · ${STATUS_LABELS[t.status]}`, run: () => go('chat', t.id) });
  }
  const cmds = [
    { group: '빠른 명령', icon: 'plus', label: '새 작업방 만들기', meta: `${shortcutKey}+N`, run: () => openTaskForm(null) },
    { group: '빠른 명령', icon: 'list', label: '전체 업무 목록 보기', meta: '화면', run: () => go('all') },
    { group: '빠른 명령', icon: 'cpu', label: 'AI 관리 열기', meta: '화면', run: () => go('team') },
    { group: '빠른 명령', icon: 'refresh', label: 'CLI · 로그인 상태 다시 확인', meta: '실행', run: () => refreshAuthStatus(false) },
    { group: '빠른 명령', icon: 'moon', label: '테마 전환 (시스템/라이트/다크)', meta: '설정', run: async () => {
      const order = ['system', 'light', 'dark'];
      const nxt = order[(order.indexOf(prefs.theme) + 1) % order.length];
      await savePrefs({ theme: nxt }); render();
    } },
  ];
  for (const c of cmds) if (!q || c.label.toLowerCase().includes(q)) items.push(c);
  cmdItems = items;
  if (cmdIndex >= cmdItems.length) cmdIndex = Math.max(0, cmdItems.length - 1);
  let html = ''; let lg = '';
  items.forEach((it, idx) => {
    if (it.group !== lg) { lg = it.group; html += `<div class="cmd-group">${E(it.group)}</div>`; }
    html += `<button type="button" class="cmd-item ${idx === cmdIndex ? 'active' : ''}" data-cmd-idx="${idx}"><span class="cmd-item-left">${ic(it.icon, 14)}<span>${E(it.label)}</span></span><small>${E(it.meta)}</small></button>`;
  });
  $('#cmd-list').innerHTML = html || emptyState('search', '일치하는 항목이 없습니다.');
}

function confirmAction(title, text, buttonLabel, action, danger = false) {
  openModal(title, `<p>${E(text)}</p>`, action, buttonLabel);
  if (danger) { const b = M.querySelector('.modal-foot .btn-primary'); if (b) b.style.background = 'var(--danger)'; }
}

function downloadFile(text, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
  a.download = name.replace(/[\\/:*?"<>|]/g, '_');
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportRoomMarkdown(t, opts = {}) {
  // Always redact by default (even if invoked directly in diagnostics); in live UI, open preview modal first
  if (typeof openModal === 'function' && !opts.direct) {
    openExternalExportModal(t);
    return;
  }
  const mask = opts.mask !== false;
  const md = buildExternalRoomMarkdown(t, { mask, includeDesc: true, includeArtifact: true, includeMessages: true, ...opts });
  downloadFile(md, sanitizeExportFilename(t.title, mask));
  msg('외부 AI용 .md 파일을 저장했습니다.');
  return md;
}

function redactExternalText(text) {
  const rules = [
    [/(?<!\d)\d{6}[- ]?[1-8]\d{6}(?!\d)/g, '[주민번호 가림]'],
    [/(?<!\d)(?:\+82[- ]?1[016789]|01[016789])[- .]?\d{3,4}[- .]?\d{4}(?!\d)/g, '[휴대전화 가림]'],
    [/[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}/g, '[이메일 가림]'],
    [/(?:sk-[a-zA-Z0-9_-]{16,}|gh[pousr]_[a-zA-Z0-9]{20,}|AIza[\w-]{30,})/g, '[인증키 가림]'],
  ];
  let out = String(text ?? '');
  for (const [re, label] of rules) out = out.replace(re, label);
  return out;
}

function sanitizeExportFilename(title, mask = true) {
  const base = mask ? redactExternalText(title || '작업방') : String(title || '작업방');
  const cleaned = base.replace(/\[[^\]]+ 가림\]/g, '문서').replace(/[\\/:*?"<>|]/g, '_').trim();
  return `${cleaned || '작업방'}-외부AI용-${today()}.md`;
}

function buildExternalRoomMarkdown(t, opts = {}) {
  const mask = opts.mask !== false;
  const includeDesc = opts.includeDesc !== false;
  const includeArtifact = opts.includeArtifact !== false;
  const includeMessages = opts.includeMessages !== undefined ? !!opts.includeMessages : !t.sensitive;
  const cleanVal = v => (mask ? redactExternalText(v) : String(v ?? ''));
  const p = project(t.pid);
  const lines = [
    `# ${cleanVal(t.title || '작업방')}`,
    `프로젝트: ${cleanVal(p?.name || '개인 업무')} · 기준일: ${today()}${mask ? ' · 식별자 패턴 가림 적용' : ' · 가리기 해제됨'}`,
  ];
  if (includeDesc && t.desc) {
    lines.push('## 기본 지침 및 참고 자료', cleanVal(t.desc));
  }
  const arts = t.artifacts || [];
  if (includeArtifact && arts.length) {
    const latest = arts[arts.length - 1];
    lines.push(`## 최신 결과물 (${cleanVal(latest.title || t.title || '결과물')} v${latest.version ?? arts.length})`, cleanVal(latest.content));
  }
  const msgs = t.messages || [];
  if (includeMessages && msgs.length) {
    lines.push('## 최근 대화 요약', ...msgs.slice(-20).map(m => `- **${cleanVal(m.who || '사용자')}** (${cleanVal(m.badge || m.role || '메모')}): ${cleanVal(m.text)}`));
  }
  return lines.join('\n\n');
}

function openExternalExportModal(t) {
  const initOpts = { mask: true, includeDesc: true, includeArtifact: true, includeMessages: !t.sensitive };
  const initialMd = buildExternalRoomMarkdown(t, initOpts);
  openModal(
    '외부 AI용 내보내기 미리보기 (.md)',
    `<div class="warn-box">
      <span><strong>주의:</strong> 자동 식별자 가리기는 전화번호·이메일·주민번호·인증키 패턴만 감지합니다. <strong>실명, 학교·회사명, 사내 기밀, 계좌번호</strong> 등은 아래 미리보기에서 직접 확인한 뒤 복사·저장하세요. (로컬 원본 백업은 <em>설정 및 데이터</em> 메뉴를 이용하세요.)</span>
    </div>
    <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px">
      <label class="inline"><input type="checkbox" id="exp-mask" checked>식별자 패턴 가리기 (기본 켜짐)</label>
      <label class="inline"><input type="checkbox" id="exp-desc" checked>방 기본 지침</label>
      <label class="inline"><input type="checkbox" id="exp-art" checked>최신 결과물</label>
      <label class="inline"><input type="checkbox" id="exp-msgs" ${initOpts.includeMessages ? 'checked' : ''}>최근 대화 요약</label>
    </div>
    <small id="exp-fname">파일명: <code>${E(sanitizeExportFilename(t.title, true))}</code></small>
    <pre id="exp-preview" class="preview-box" style="max-height:44vh;overflow:auto">${E(initialMd)}</pre>
    <div class="page-actions" style="padding-top:8px;border-top:1px solid var(--border)">
      ${btn('exp-copy', `${ic('copy', 13)}미리보기 복사`, 'btn btn-primary btn-sm', t.id)}
      ${btn('exp-download', `${ic('download', 13)}.md 파일 저장`, 'btn btn-outline btn-sm', t.id)}
    </div>`,
    null, '', 'wide'
  );
  const refreshPreview = () => {
    const curOpts = {
      mask: $('#exp-mask')?.checked !== false,
      includeDesc: $('#exp-desc')?.checked !== false,
      includeArtifact: $('#exp-art')?.checked !== false,
      includeMessages: !!$('#exp-msgs')?.checked,
    };
    const md = buildExternalRoomMarkdown(t, curOpts);
    const prevEl = $('#exp-preview');
    if (prevEl) prevEl.textContent = md;
    const fnEl = $('#exp-fname');
    if (fnEl) fnEl.innerHTML = `파일명: <code>${E(sanitizeExportFilename(t.title, curOpts.mask))}</code>`;
  };
  ['exp-mask', 'exp-desc', 'exp-art', 'exp-msgs'].forEach(cid => {
    const el = document.getElementById(cid);
    if (el) el.onchange = refreshPreview;
  });
}

function openGeminiHandoffModal(t) {
  const target = t || room() || db.tasks.find(x => !isArchived(x));
  if (!target) { msg('먼저 작업방을 만들어 주세요.'); return; }
  const initialReq = buildExternalRoomMarkdown(target, { mask: true, includeDesc: true, includeArtifact: true, includeMessages: false });
  openModal(
    'Gemini 일반 앱 수동 연계',
    `<div class="warn-box">
      <span>Google AI Pro의 <strong>Gemini 일반 앱</strong> 한도는 Antigravity(<code>agy</code>)와 분리되어 있으며 공식 자동 CLI가 없습니다. 아래 2단계로 남는 일반 앱 사용량을 안전하게 활용할 수 있으며, 결과물은 <code>gemini_app_manual</code>(사용자 신고)로 기록되어 <strong>Antigravity 호출 집계에 포함되지 않고 동일 Gemini 계열의 자기검수가 차단</strong>됩니다.</span>
    </div>
    <div class="handoff-step">
      <div class="handoff-step-head">
        <span>1단계 · 가린 요청 복사 후 Gemini 일반 앱에서 실행</span>
        <div class="page-actions">
          ${btn('handoff-copy-req', `${ic('copy', 13)}가린 요청 복사`, 'btn btn-outline btn-sm', target.id)}
          <a class="btn btn-outline btn-sm" href="https://gemini.google.com/" target="_blank" rel="noreferrer">Gemini 앱 열기 ${ic('external', 12)}</a>
        </div>
      </div>
      <label class="inline" style="font-size:12px;color:var(--muted)"><input type="checkbox" id="gh-mask" checked>식별자 패턴 가리기 (실명·사내 기밀은 복사 전 직접 확인)</label>
      <pre id="gh-req-preview" class="preview-box" style="max-height:140px;overflow:auto">${E(initialReq)}</pre>
    </div>
    <div class="handoff-step">
      <div class="handoff-step-head"><span>2단계 · Gemini 일반 앱 결과 붙여넣기 및 출처 확인</span></div>
      <div class="pair">
        <label class="field">저장 구분
          <select name="usage_kind">
            <option value="artifact">결과물 본문 (새 버전 저장 · Gemini 계열 독립 검수 차단)</option>
            <option value="reference">단순 참고 자료 (메모·근거로 저장 · 작성자 이력 미포함)</option>
          </select>
        </label>
        <label class="field">결과물/자료 제목<input name="title" maxlength="80" value="${E(target.title)}" placeholder="예: 기업 분석 요약, 지원동기 초안"></label>
      </div>
      <label class="field">붙여넣을 결과 본문<textarea name="content" rows="7" maxlength="100000" required placeholder="Gemini 일반 앱에서 생성한 결과를 여기에 붙여넣으세요."></textarea></label>
      <label class="inline" style="font-size:12.5px"><input type="checkbox" name="confirmed_user_report" required>외부 Gemini 일반 앱(gemini.google.com)에서 직접 실행한 결과임을 확인합니다 (출처: 사용자 신고)</label>
    </div>`,
    v => save({
      op: 'manual_external_save',
      ...taskToken(target),
      channel: 'gemini_app_manual',
      usage_kind: v.usage_kind || 'artifact',
      title: v.title || target.title,
      content: v.content,
      confirmed_user_report: !!v.confirmed_user_report,
    }, res => msg(res?.kind === 'reference' ? 'Gemini 일반 앱 참고 자료를 기록했습니다.' : 'Gemini 일반 앱 결과를 새 버전으로 저장했습니다. (Codex·Claude로 독립 검수 가능)')),
    '수동 결과 저장', 'wide'
  );
  const maskEl = document.getElementById('gh-mask');
  if (maskEl) {
    maskEl.onchange = () => {
      const el = document.getElementById('gh-req-preview');
      if (el) el.textContent = buildExternalRoomMarkdown(target, { mask: maskEl.checked, includeDesc: true, includeArtifact: true, includeMessages: false });
    };
  }
}

function exportAllMarkdown() {
  const lines = ['# Agent Office', today()];
  for (const p of db.projects) {
    lines.push('## ' + p.name);
    for (const t of db.tasks.filter(x => x.pid === p.id)) {
      lines.push('### ' + t.title, t.desc || '');
      for (const a of (t.artifacts || [])) lines.push(`#### ${a.title} v${a.version} · ${a.who}`, a.content);
    }
  }
  downloadFile(lines.join('\n\n'), `Agent-Office-${today()}.md`);
  msg('전체 Markdown 파일을 내보냈습니다.');
}

// ==================== Event Handlers ====================
document.addEventListener('click', async ev => {
  if (!ev.target.closest('.room-popover') && !ev.target.closest('[data-a="room-menu"]')) {
    closeRoomPopover();
  }
  const cmdBtn = ev.target.closest('[data-cmd-idx]');
  if (cmdBtn) { const it = cmdItems[Number(cmdBtn.dataset.cmdIdx)]; if (it) { closeModal(true); it.run(); } return; }

  const b = ev.target.closest('[data-a]');
  if (!b) return;
  const { a, id } = b.dataset;
  const r = room();

  switch (a) {
    case 'room-menu': ev.stopPropagation(); openRoomPopover(id, b); break;
    case 'rename-room': closeRoomPopover(); openRenameRoomModal(id); break;
    case 'archive-row': {
      closeRoomPopover();
      const row = find(db.tasks, id);
      if (row) { await save({ op: 'archive', ...taskToken(row), archived: !isArchived(row) }); msg(!isArchived(row) ? '보관함으로 이동했습니다.' : '보관함에서 복구했습니다.'); }
      break;
    }
    case 'delete-room': {
      closeRoomPopover();
      const row = find(db.tasks, id);
      if (row) confirmAction('작업방 삭제', `‘${row.title}’ 방과 모든 대화·결과물 기록을 영구 삭제합니다.`, '영구 삭제', () => save({ op: 'delete', ...taskToken(row) }, () => { if (current === row.id) current = ''; }), true);
      break;
    }
    case 'close': closeModal(); break;
    case 'keep-modal': M.querySelector('.discard-bar')?.remove(); break;
    case 'force-close': closeModal(true); break;
    case 'close-overlays': closeOverlays(); break;
    case 'menu': document.body.classList.toggle('nav-open'); break;
    case 'tray': await api({ op: 'minimize' }); break;
    case 'toggle-side': await savePrefs({ sidebar_collapsed: !prefs.sidebar_collapsed }); renderSidebar(); break;
    case 'toggle-inspector':
      if (window.innerWidth <= 1100) { document.body.classList.toggle('inspector-drawer-open'); renderTopBar(); }
      else { await savePrefs({ right_panel_open: !prefs.right_panel_open }); renderTopBar(); }
      break;
    case 'cycle-theme': {
      const order = ['system', 'light', 'dark'];
      const nxt = order[(order.indexOf(prefs.theme) + 1) % order.length];
      await savePrefs({ theme: nxt }); render();
      break;
    }
    case 'set-theme': await savePrefs({ theme: id }); render(); break;
    case 'go': go(id); break;
    case 'open-room': go('chat', id); break;
    case 'cmd': openCommandPalette(); break;
    case 'new': openTaskForm(null, id); break;
    case 'new-in-proj': openTaskForm(null, '', id); break;
    case 'edit': if (r) openTaskForm(r); break;
    case 'project': openProjectForm(id); break;
    case 'delete-project': {
      const p = project(id);
      if (!p) break;
      confirmAction('프로젝트 삭제', `‘${p.name}’ 폴더를 삭제합니다. 소속 방은 ‘개인 업무’로 이동합니다.`, '삭제',
        () => save({ op: 'delete_project', id }, () => { page = 'all'; current = ''; }), true);
      break;
    }
    case 'star-row': {
      const row = find(db.tasks, id);
      if (row) await save({ op: 'star', ...taskToken(row), star: !row.star });
      break;
    }
    case 'toggle': {
      const row = find(db.tasks, id);
      if (row) await save({ op: 'status', ...taskToken(row), status: row.status === 'done' ? 'doing' : 'done' });
      break;
    }
    case 'status': {
      if (!r) break;
      if (id === 'done' && (r.artifacts || []).length) {
        const curArt = r.artifacts[r.artifacts.length - 1];
        const lr = latestRun(r);
        const needsGate = curArt.review_status === 'rejected' || lr?.status === 'needs_review' || (curArt.errors?.length > 0) || (r.importance === 'high' && curArt.review_status !== 'passed');
        if (needsGate) {
          openModal(
            '독립 검수 미통과 — 예외 완료 확인',
            `<div class="warn-box"><span>현재 최신 결과물(v${curArt.version})은 <strong>독립 검수를 통과하지 않았거나 반려/형식 오류 상태</strong>입니다. 계속 완료하려면 검수 생략 사유를 명시해야 하며, 결과물은 '검수 통과'로 표시되지 않습니다.</span></div>
            <label class="field">검수 생략 사유 (필수)<input name="skip_review_reason" required maxlength="200" placeholder="예: 직접 검토 완료, 참고용 초안으로 마감"></label>`,
            v => save({ op: 'status', ...taskToken(r), status: 'done', skip_review: true, skip_review_reason: v.skip_review_reason }),
            '예외로 완료'
          );
          break;
        }
      }
      await save({ op: 'status', ...taskToken(r), status: id });
      break;
    }
    case 'duplicate': {
      const nid = await save({ op: 'duplicate', id }, key => { page = 'chat'; current = key; });
      if (nid) msg('작업방을 복제했습니다.');
      break;
    }
    case 'archive-toggle': if (r) { await save({ op: 'archive', ...taskToken(r), archived: id === 'true' }); msg(id === 'true' ? '보관함으로 이동했습니다.' : '보관함에서 복구했습니다.'); } break;
    case 'restore-row': { const row = find(db.tasks, id); if (row) { await save({ op: 'archive', ...taskToken(row), archived: false }); msg('복구했습니다.'); } break; }
    case 'archive-done': confirmAction('완료 업무 정리', '완료된 작업방을 모두 보관함으로 이동합니다.', '정리', async () => { const c = await save({ op: 'archive_done' }); msg(`${c || 0}건 보관했습니다.`); }); break;
    case 'delete': if (r) confirmAction('작업방 삭제', `‘${r.title}’ 방과 모든 대화·결과물 기록을 영구 삭제합니다.`, '영구 삭제', () => save({ op: 'delete', ...taskToken(r) }, () => { current = ''; }), true); break;

    // v2 Run Controls
    case 'run-pause': if (r) { await save({ op: 'run_pause', ...taskToken(r) }); msg('현재 단계 종료 후 일시정지됩니다.'); } break;
    case 'run-cancel': if (r) { await save({ op: 'run_cancel', ...taskToken(r) }); msg('실행 취소를 요청했습니다.'); } break;
    case 'run-continue': {
      if (!r) break;
      const lr = latestRun(r);
      if (lr && r.sensitive) {
        const remAgents = [...new Set((lr.steps || []).slice(lr.step_idx).map(st => st.agent).filter(a => AGENTS.includes(a)))];
        const mask = lr.mask !== false;
        const needsConsent = remAgents.filter(a => !hasVendorConsent(r, a, mask));
        if (needsConsent.length) {
          confirmAction(
            '재개 전 민감 자료 재승인',
            `민감 자료 범위가 변경되었거나 미승인 공급사가 포함되어 있습니다. ${needsConsent.join(', ')} 공급사 전송을 승인하고 재개할까요?`,
            '승인하고 재개',
            () => save({ op: 'run_continue', ...taskToken(r), approve_vendors: needsConsent })
          );
          break;
        }
      }
      await save({ op: 'run_continue', ...taskToken(r) });
      break;
    }

    // Artifacts
    case 'open-art': if (r) openArtifactModal(r, id); break;
    case 'edit-art': if (r) openArtifactEditModal(r, id); break;
    case 'compare-art': if (r) await openArtifactCompareModal(r, id); break;
    case 'restore-art': if (r) { await save({ op: 'artifact_restore', ...taskToken(r), artifact: id }); msg('선택한 버전을 새 버전으로 복원했습니다.'); } break;
    case 'copy-art': {
      const art = r && find(r.artifacts || [], id);
      if (art) { await copyText(art.content); msg('결과물 본문을 복사했습니다.'); }
      break;
    }
    case 'download-art': {
      const art = r && find(r.artifacts || [], id);
      if (art) downloadFile(art.content, `${art.title}-v${art.version}.${art.format === 'code' ? 'txt' : 'md'}`);
      break;
    }
    case 'diff-art': {
      if (!r) break;
      const d = await api({ op: 'diff', ...taskToken(r), artifact: id });
      openModal('원본과 수정안 비교', `<pre class="preview-box">${E(d || '변경점이 없습니다.')}</pre>`, null, '', 'wide');
      break;
    }
    case 'download-legacy': {
      const h = r && find(r.history || [], id);
      if (h) downloadFile(h.text, `${r.title}-${h.label}-v${h.version}.txt`);
      break;
    }
    case 'export-room-md': {
      const t = find(db.tasks, id) || r;
      if (t) openExternalExportModal(t);
      break;
    }
    case 'exp-copy': {
      const md = $('#exp-preview')?.textContent || '';
      if (md) { await copyText(md); msg('가린 외부 AI용 Markdown을 복사했습니다.'); }
      break;
    }
    case 'exp-download': {
      const t = find(db.tasks, id) || r;
      const md = $('#exp-preview')?.textContent || '';
      const mask = $('#exp-mask')?.checked !== false;
      if (t && md) { downloadFile(md, sanitizeExportFilename(t.title, mask)); msg('외부 AI용 .md 파일을 저장했습니다.'); }
      break;
    }
    case 'gemini-handoff': {
      const t = (id && find(db.tasks, id)) || r;
      openGeminiHandoffModal(t);
      break;
    }
    case 'handoff-copy-req': {
      const md = $('#gh-req-preview')?.textContent || '';
      if (md) { await copyText(md); msg('가린 요청을 복사했습니다. Gemini 일반 앱에 붙여넣어 실행하세요.'); }
      break;
    }
    case 'room-attach': $('#room-attach-file')?.click(); break;
    case 'source': $('#sourcefile')?.click(); break;

    // Workflows & AI
    case 'flow': openFlowForm('', false); break;
    case 'flow-edit': openFlowForm(id, true); break;
    case 'flow-dup': openFlowForm(id, false); break;
    case 'flow-del': confirmAction('워크플로 삭제', '선택한 워크플로를 삭제합니다.', '삭제', () => save({ op: 'delete_flow', id }), true); break;
    case 'wf-preset': {
      const pr = WORKFLOW_PRESETS[id];
      if (pr) { $('#wf-name').value = pr.name; $('#steps-editor').innerHTML = pr.steps.map(stepEditorItem).join(''); modalDirty = true; }
      break;
    }
    case 'step-add': { const w = $('#steps-editor'); if (w.children.length < 8) { w.insertAdjacentHTML('beforeend', stepEditorItem(['', '직접', 'write', ''], w.children.length)); modalDirty = true; } break; }
    case 'step-del': b.closest('.step-editor-item')?.remove(); modalDirty = true; break;
    case 'step-up': { const el = b.closest('.step-editor-item'); if (el?.previousElementSibling) el.parentNode.insertBefore(el, el.previousElementSibling); break; }
    case 'step-down': { const el = b.closest('.step-editor-item'); if (el?.nextElementSibling) el.parentNode.insertBefore(el.nextElementSibling, el); break; }

    case 'refresh': await refreshAuthStatus(false); break;
    case 'refresh-quota': {
      msg('공식 CLI 잔여 한도를 조회 중입니다...');
      const res = await api({ op: 'check_quota' });
      available = res.available || available;
      providerInfo = res.providers || providerInfo;
      render();
      const hits = AGENTS.filter(a => providerInfo[a]?.quota?.available);
      msg(hits.length ? `잔여 한도 조회 완료: ${hits.join(', ')}` : '공식 조회 가능한 잔여 한도가 없어 미조회 상태를 유지합니다.');
      break;
    }
    case 'apply-rec-roles': {
      if (!r) break;
      const [recMode, rw, rr] = id.split(':');
      if (!rw || !rr) break;
      const imp = drafts.imp?.[r.id] ? 'high' : (r.importance === 'low' ? 'low' : 'medium');
      if (!agentReadiness(rw, imp).ok || !agentReadiness(rr, imp).ok) {
        msg('추천 조합 중 현재 실행할 수 없는 AI가 있어 적용을 취소했습니다.');
        break;
      }
      const patchRoles = { write: rw, review: rr };
      if (recMode !== 'fast') {
        // Only replace lead/plan if they are currently unavailable — preserve valid user selections!
        if (AGENTS.includes(r.roles?.lead) && !agentReadiness(r.roles.lead, imp).ok) patchRoles.lead = rr;
        if (AGENTS.includes(r.roles?.plan) && !agentReadiness(r.roles.plan, imp).ok) patchRoles.plan = rr;
      }
      await save({ op: 'room_roles', ...taskToken(r), roles: patchRoles });
      const changedDesc = Object.entries(patchRoles).map(([k, v]) => `${({ lead: '팀장', plan: '분석', write: '작성', review: '검수' })[k]}=${v}`).join(' · ');
      msg(`역할을 변경했습니다 (${changedDesc}).`);
      break;
    }
    case 'switch-single-ai': {
      if (!r) break;
      drafts.mode[r.id] = 'single';
      await save({ op: 'room_roles', ...taskToken(r), roles: { write: id } });
      msg(`${id} 단일 AI 모드로 전환했습니다.`);
      break;
    }
    case 'ai-login': await api({ op: 'login_cli', agent: id }); pendingLoginCheck = true; msg(`${id} 공식 로그인 창을 열었습니다.`); break;
    case 'ai-login-toggle': await save({ op: 'agent_config', agent: id, login_checked: !db.agents?.[id]?.login_checked }); break;
    case 'ai-prio': { const [who, prio] = id.split(':'); await save({ op: 'agent_config', agent: who, priority: Number(prio) }); break; }
    case 'ai-edit': openAgentEditModal(id); break;
    case 'guide': {
      const [cmdName, runSample, docUrl] = AI_CLI[id];
      openModal(`${id} 공식 CLI 설치 안내`,
        `<p>1. 공식 문서를 참고해 <strong>${E(cmdName)}</strong> CLI를 설치하세요.</p>
        <p>2. 터미널에서 <code>${E(cmdName)}</code>를 실행해 본인 구독 계정으로 로그인하세요.</p>
        <div class="muted-box">실행 경로: <code>${E(runSample)}</code><br>공식 문서: <a href="${E(docUrl)}" target="_blank" rel="noreferrer">${E(docUrl)} ${ic('external', 12)}</a></div>`);
      break;
    }
    case 'export': downloadFile(JSON.stringify(db, null, 2), `Agent-Office-${today()}.json`); msg('JSON 백업을 저장했습니다.'); break;
    case 'import': $('#importfile')?.click(); break;
    case 'markdown': exportAllMarkdown(); break;
    case 'undo': confirmAction('복원 되돌리기', '마지막 복원 직전 상태로 되돌립니다.', '되돌리기', () => save({ op: 'restore', stamp, undo: true })); break;
    case 'clear': confirmAction('예시 정리', '편집하지 않은 예시 방과 빈 예시 폴더를 삭제합니다.', '정리', () => save({ op: 'clear' })); break;
  }
});

document.addEventListener('submit', async ev => {
  if (ev.target.id === 'chat-form') {
    ev.preventDefault();
    const subBtn = ev.target.querySelector('button[type="submit"]');
    if (subBtn && subBtn.disabled) {
      msg('현재 실행할 수 없는 조합입니다. 입력창 위의 안내를 먼저 확인해 주세요.');
      return;
    }
    const r = room();
    if (!r) return;
    const text = $('#chat-input').value.trim();
    if (!text) return;
    // Keep draft until server confirms success (so cancel or error never loses user input!)
    drafts.chat[r.id] = text;
    if (activeRun(r)) {
      const kind = $('#intervene-kind')?.value || 'next';
      await save({ op: 'run_intervene', ...taskToken(r), text, kind }, () => { delete drafts.chat[r.id]; });
      msg(kind === 'immediate' ? '현재 실행 중단을 요청했습니다. 중단 완료 후 새 지시로 다시 시작하세요.' : kind === 'next' ? '다음 단계에 지시사항을 전달하도록 예약했습니다.' : '메모를 저장했습니다.');
    } else {
      const mode = $('#chat-mode')?.value || 'fast';
      const mask = $('#chat-mask') ? $('#chat-mask').checked : true;
      const importance = $('#chat-critical')?.checked ? 'high' : (r.importance === 'low' ? 'low' : 'medium');
      const mParsed = mode !== 'direct' ? parseAiMentions(text) : { target: null, error: '' };
      if (mParsed.error) {
        msg(mParsed.error);
        return;
      }

      // New-vendor / expanded-scope / changed-material consent gate (exact parity with server check_vendor_consent)
      if (mode !== 'direct' && r.sensitive) {
        const roles = r.roles || {};
        const plannedAgents = mParsed.target
          ? [mParsed.target]
          : mode === 'single' ? [roles.write || 'Codex']
          : mode === 'fast' ? [roles.write, roles.review]
          : [roles.lead, roles.plan, roles.write, roles.review];
        const needsConsent = [...new Set(plannedAgents.filter(a => AGENTS.includes(a) && !hasVendorConsent(r, a, mask)))];
        if (needsConsent.length) {
          const hasAttach = !!(r.filename || String(r.desc || '').includes('[첨부:'));
          const scopeDesc = `전송 범위: 요청·방 지침${r.source ? '·첨부 원본 파일' : ''}${hasAttach ? '·첨부 자료' : ''} · 식별자 가리기: ${mask ? '켜짐' : '꺼짐(원문 포함)'}`;
          confirmAction(
            '민감 자료 전송 승인',
            `민감 자료 보호가 켜진 방입니다. ${needsConsent.join(', ')} 공급사로 현재 자료 조합 전송을 승인할까요? (${scopeDesc})`,
            '승인하고 전송',
            () => save({ op: 'chat_send', ...taskToken(r), text, mode, mask, importance, approve_vendors: needsConsent }, () => { delete drafts.chat[r.id]; })
          );
          return;
        }
      }
      await save({ op: 'chat_send', ...taskToken(r), text, mode, mask, importance }, () => { delete drafts.chat[r.id]; });
    }
  } else if (ev.target.id === 'next-form') {
    ev.preventDefault();
    const r = room();
    if (!r) return;
    delete drafts.next[r.id];
    await save({ op: 'next', ...taskToken(r), next: $('#next-input').value });
    msg('다음 행동을 저장했습니다.');
  }
});

document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.id === 'side-search') { sideSearch = el.value; renderSidebar(); const s = $('#side-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
  else if (el.id === 'list-search') { filters.q = el.value; render(); const s = $('#list-search'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }
  else if (el.id === 'cmd-input') { cmdIndex = 0; updateCommandResults(el.value); }
  else if (el.id === 'chat-input' && current) {
    const prevM = parseAiMentions(drafts.chat[current] || '');
    drafts.chat[current] = el.value;
    const nextM = parseAiMentions(el.value || '');
    if (prevM.target !== nextM.target || prevM.error !== nextM.error) {
      // Update preflight banner, route preview, and Send button in-place without touching #chat-input / IME / scroll
      syncQuotaExpiryUI();
    }
  }
  else if (el.id === 'next-input' && current) { drafts.next[current] = el.value; }
});

document.addEventListener('change', async ev => {
  const el = ev.target;
  if (el.id === 'f-pid') { filters.pid = el.value; render(); }
  else if (el.id === 'f-ai') { filters.ai = el.value; render(); }
  else if (el.id === 'f-status') { filters.status = el.value; render(); }
  else if (el.id === 'f-sort') { filters.sort = el.value; render(); }
  else if (el.id === 'chat-mode' && current) { drafts.mode[current] = el.value; render(); }
  else if (el.id === 'chat-mask' && current) { drafts.mask[current] = el.checked; }
  else if (el.id === 'chat-critical' && current) { drafts.imp[current] = el.checked; render(); }
  else if (el.id === 'pref-side') { await savePrefs({ sidebar_collapsed: el.checked }); renderSidebar(); }
  else if (el.id === 'pref-insp') { await savePrefs({ right_panel_open: el.checked }); }
  else if (el.dataset.roomRole) {
    const r = room();
    if (r) await save({ op: 'room_roles', ...taskToken(r), roles: { [el.dataset.roomRole]: el.value } });
  } else if (el.dataset.aiStatus) {
    await save({ op: 'agent_config', agent: el.dataset.aiStatus, status: el.value });
  } else if (el.dataset.aiPolicy) {
    await save({ op: 'agent_config', agent: el.dataset.aiPolicy, policy: el.value });
  } else if (el.id === 'room-attach-file' && el.files[0]) {
    const r = room(); const f = el.files[0]; el.value = '';
    if (!r || f.size > 400000) return msg('UTF-8 텍스트 파일 400KB 이하만 첨부할 수 있습니다.');
    const text = await f.text();
    if (!text || text.includes('\0') || text.includes('\uFFFD')) return msg('UTF-8 텍스트 파일만 첨부할 수 있습니다.');
    const combined = (r.desc ? r.desc + '\n\n' : '') + `[첨부: ${f.name}]\n` + text;
    if (combined.length > 50000) return msg('방 기본 지침과 합쳐 5만 자 이하만 가능합니다.');
    await save({ op: 'edit', ...taskToken(r), pid: r.pid, title: r.title, due: r.due, flow: r.flow, desc: combined, next: r.next, star: r.star, limit: r.limit, banned: r.banned, filename: f.name, source: r.source });
    msg(`‘${f.name}’ 파일을 방 기본 지침에 첨부했습니다.`);
  } else if (el.id === 'sourcefile' && el.files[0]) {
    const f = el.files[0];
    if (f.size > 400000) return msg('UTF-8 텍스트 파일 400KB 이하만 가능합니다.');
    const text = await f.text();
    if (!text || text.includes('\0') || text.includes('\uFFFD')) return msg('UTF-8 텍스트 파일만 가능합니다.');
    if ($('#asSource').checked || $('#flowSel').value === 'code') {
      if (text.length > 100000) return msg('원본 파일은 10만 자 이하만 가능합니다.');
      el.snapshot = text; $('#filename').textContent = f.name; $('[name=filename]').value = f.name; modalDirty = true; return;
    }
    if (text.length + $('#desc').value.length + 2 > 50000) return msg('5만 자 이하만 가능합니다.');
    $('#desc').value += ($('#desc').value ? '\n\n' : '') + text; $('#filename').textContent = f.name; $('[name=filename]').value = f.name; modalDirty = true;
  } else if (el.id === 'importfile' && el.files[0]) {
    const file = el.files[0]; el.value = '';
    if (file.size > 64 * 1024 * 1024) return msg('64MB 이하만 복원할 수 있습니다.');
    let parsed;
    try { parsed = JSON.parse(await file.text()); if (parsed.format !== 1 || !Array.isArray(parsed.tasks)) throw new Error(); }
    catch { return msg('유효한 Agent Office 백업 파일이 아닙니다.'); }
    const savedStamp = stamp;
    confirmAction('백업 복원', `${file.name}의 작업방 ${parsed.tasks.length}개로 현재 데이터를 전체 교체합니다.`, '복원', () => save({ op: 'restore', data: parsed, stamp: savedStamp }));
  }
});

M.addEventListener('cancel', ev => { if (modalDirty) { ev.preventDefault(); closeModal(); } });

window.addEventListener('keydown', ev => {
  if (ev.isComposing) return;
  if (ev.target?.id === 'chat-input' && ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    const subBtn = $('#chat-form button[type="submit"]');
    if (!subBtn || subBtn.disabled) {
      msg('현재 실행할 수 없는 조합입니다. 입력창 위의 안내를 먼저 확인해 주세요.');
      return;
    }
    $('#chat-form')?.requestSubmit(subBtn);
    return;
  }
  if (M.open && M.classList.contains('cmd-dialog')) {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (cmdItems.length) { cmdIndex = (cmdIndex + (ev.key === 'ArrowDown' ? 1 : cmdItems.length - 1)) % cmdItems.length; updateCommandResults($('#cmd-input').value); }
      return;
    }
    if (ev.key === 'Enter') { ev.preventDefault(); const it = cmdItems[cmdIndex]; if (it) { closeModal(true); it.run(); } return; }
  }
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.code === 'KeyK') {
    ev.preventDefault();
    if (M.open && M.classList.contains('cmd-dialog')) closeModal(true);
    else if (!M.open) openCommandPalette();
    return;
  }
  if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && !ev.shiftKey && ev.code === 'KeyN') {
    if (!M.open && !document.activeElement?.matches('input,textarea,select')) { ev.preventDefault(); openTaskForm(null); }
    return;
  }
  if (ev.key === 'Escape' && !M.open) { closeOverlays(); }
});

window.addEventListener('unhandledrejection', ev => {
  const text = ev.reason?.message || '오류가 발생했습니다.';
  msg(text);
  if (M.open) {
    const body = M.querySelector('.modal-body');
    if (body) { body.querySelector('.modal-err')?.remove(); body.insertAdjacentHTML('beforeend', `<div class="modal-err error-callout">${E(text)}</div>`); }
  }
});

async function refreshAuthStatus(silent = false) {
  if (authRefreshing) return;
  authRefreshing = true;
  try {
    const res = await api({ op: 'check_auth' });
    available = res.available || available;
    providerInfo = res.providers || providerInfo;
    if (db) render();
    if (!silent) msg('CLI 및 공식 로그인 상태를 확인했습니다.');
  } finally { authRefreshing = false; }
}

// SSE Real-time Event Stream
let sseStream = null;
function connectSSE() {
  const nonce = $('meta[name=session]')?.content;
  if (!nonce || typeof EventSource === 'undefined' || location.search.includes('nosse')) return;
  sseStream = new EventSource('/events?token=' + encodeURIComponent(nonce));
  sseStream.addEventListener('ready', () => {
    sseConnected = true;
    if (db && !busy && !M.open && AGENTS.some(a => providerInfo[a]?.detected && providerInfo[a]?.quota?.source === 'unqueried')) {
      load(false).catch(() => {});
    }
  });
  sseStream.addEventListener('update', async ev => {
    if (!db || busy || M.open) return;
    try {
      const payload = JSON.parse(ev.data || '{}');
      if (payload.stamp && payload.stamp !== stamp) await load(false);
    } catch {}
  });
  sseStream.addEventListener('auth', async () => {
    if (!db || busy || M.open) return;
    try { await load(false); } catch {}
  });
  sseStream.onerror = () => { sseConnected = false; };
}
window.addEventListener('pagehide', () => { sseStream?.close(); });

let quotaRefreshing = false;
let lastAutoQuotaAt = 0;
async function refreshQuotaSilently(minGapMs = 60000) {
  if (!db || quotaRefreshing || busy || M.open || document.hidden || location.search.includes('nosse')) return;
  if (Date.now() - lastAutoQuotaAt < minGapMs) return;
  quotaRefreshing = true;
  lastAutoQuotaAt = Date.now();
  try {
    const qres = await api({ op: 'check_quota', background: true });
    if (qres?.providers) {
      available = qres.available || available;
      providerInfo = qres.providers;
      if (document.activeElement?.id !== 'side-search') renderSidebar();
      syncQuotaExpiryUI();
      if (page === 'team') render();
    }
  } catch {} finally {
    quotaRefreshing = false;
  }
}

window.addEventListener('focus', () => {
  if (pendingLoginCheck && db && !busy) { pendingLoginCheck = false; refreshAuthStatus(true); }
  else if (db && !busy) { refreshQuotaSilently(45000); }
});
window.addEventListener('hashchange', route);

load(true).then(connectSSE);

// Update reset countdown tooltips on hover/focus without re-rendering the entire page
document.addEventListener('pointerenter', ev => {
  const row = ev.target.closest?.('.quota-row, .side-ai-row');
  if (row) refreshQuotaCountdowns(row);
}, true);
document.addEventListener('focusin', ev => {
  const row = ev.target.closest?.('.quota-row, .side-ai-row');
  if (row) refreshQuotaCountdowns(row);
});

// Live elapsed ticker + expiry-aware lightweight UI sync (no full re-render) + periodic 0-token quota refresh
let countdownTick = 0;
let autoQuotaTick = 0;
let lastQuotaExpirySig = '';
function quotaExpirySignature(nowSec) {
  return AGENTS.map(a => {
    const q = providerInfo[a]?.quota;
    if (!q || !q.available) return '0';
    return `${isQuotaStale(q, nowSec) ? 'S' : 'F'}:${(q.windows || []).map(w => isWindowExpired(w, nowSec) ? 'E' : 'A').join('')}`;
  }).join('|');
}
setInterval(() => {
  const nowSec = Date.now() / 1000;
  const el = $('#run-elapsed');
  if (el && el.dataset.start) {
    const sec = Math.max(0, Math.floor((Date.now() - new Date(el.dataset.start).getTime()) / 1000));
    el.textContent = sec >= 60 ? `${Math.floor(sec / 60)}분 ${sec % 60}초 경과` : `${sec}초 경과`;
  }
  const sig = quotaExpirySignature(nowSec);
  const boundaryCrossed = lastQuotaExpirySig !== '' && sig !== lastQuotaExpirySig;
  lastQuotaExpirySig = sig;
  countdownTick = (countdownTick + 1) % 30;
  if (boundaryCrossed || countdownTick === 0) syncQuotaExpiryUI(nowSec);
  autoQuotaTick = (autoQuotaTick + 1) % 120;
  if (autoQuotaTick === 0) refreshQuotaSilently(110000);
}, 1000);

setInterval(async () => {
  if (sseConnected || !db || busy || M.open || document.hidden) return;
  if (document.activeElement?.matches('input,textarea,select')) return;
  try { if (await api({ op: 'stamp' }) !== stamp && !M.open) await load(false); } catch {}
}, 4000);
