'use strict';
// Unit tests for external LLM Markdown sanitization & filename scrubbing (no files downloaded).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'web', 'app.js'), 'utf8');
const body = src.slice(src.indexOf('function exportRoomMarkdown('), src.indexOf('function exportAllMarkdown('));

let downloaded = null;
const ctx = {
  project: id => ({ name: id === 'p_pii' ? '채용 담당자 hr@corp.example 010-9999-8888' : '취업 준비' }),
  msg: () => {},
  today: () => '2026-12-15',
  downloadFile: (text, filename) => { downloaded = { text, filename }; },
};
vm.runInNewContext(body, ctx);

// 1. Direct export redacts phone, email, RRN, API keys across title, project, desc, artifact, messages & filename
const secrets = [
  '010-1234-5678',
  'user@example.com',
  '900101-1234567',
  'sk-1234567890abcdefghij',
  'hr@corp.example',
  '010-9999-8888',
];
ctx.exportRoomMarkdown({
  pid: 'p_pii',
  sensitive: true,
  title: `지원서 ${secrets[0]}`,
  desc: `연락처 ${secrets[1]} 주민 ${secrets[2]}`,
  artifacts: [{ title: `초안 ${secrets[1]}`, version: 2, content: `키 ${secrets[3]}` }],
  messages: [{ who: '나', badge: '요청', text: `전화 ${secrets[0]}` }],
});

assert.ok(downloaded && typeof downloaded.text === 'string', 'Expected download payload');
for (const s of secrets) {
  assert.ok(!downloaded.text.includes(s), `Secret leaked in markdown: ${s}`);
  assert.ok(!downloaded.filename.includes(s), `Secret leaked in filename: ${s}`);
}
assert.ok(downloaded.text.includes('[휴대전화 가림]'));
assert.ok(downloaded.text.includes('[이메일 가림]'));
assert.ok(downloaded.text.includes('[주민번호 가림]'));
assert.ok(downloaded.text.includes('[인증키 가림]'));

// 2. Sensitive room default in buildExternalRoomMarkdown excludes recent messages unless explicitly opted in
const sensitiveDefault = ctx.buildExternalRoomMarkdown({
  pid: 'inbox',
  sensitive: true,
  title: '민감방',
  desc: '지침',
  artifacts: [{ title: '결과', version: 1, content: '본문' }],
  messages: [{ who: '나', role: 'user', text: 'SHOULD_BE_EXCLUDED_BY_DEFAULT' }],
});
assert.ok(!sensitiveDefault.includes('SHOULD_BE_EXCLUDED_BY_DEFAULT'), 'Sensitive room should exclude messages by default');
assert.ok(sensitiveDefault.includes('지침'));
assert.ok(sensitiveDefault.includes('본문'));

// 3. Selective checkboxes omit unchecked sections
const descOnly = ctx.buildExternalRoomMarkdown(
  { pid: 'inbox', sensitive: false, title: '방', desc: 'ONLY_DESC', artifacts: [{ title: 'A', version: 1, content: 'NO_ART' }], messages: [{ who: '나', text: 'NO_MSG' }] },
  { mask: true, includeDesc: true, includeArtifact: false, includeMessages: false }
);
assert.ok(descOnly.includes('ONLY_DESC'));
assert.ok(!descOnly.includes('NO_ART'));
assert.ok(!descOnly.includes('NO_MSG'));

console.log('test_export_sanitize.cjs: ALL PASSED');
