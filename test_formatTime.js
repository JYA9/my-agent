const vm = require('vm');
const fs = require('fs');

function el(id) {
  if (!el.store[id]) {
    el.store[id] = {
      id, textContent: '', className: '', style: {}, type: '', value: '',
      hidden: false, children: [], _listeners: {}, tagName: 'DIV',
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren(...c) { this.children = c.filter(x => x); },
      addEventListener(evt, fn) { this._listeners[evt] = fn; },
      querySelector(sel) { return null; },
      querySelectorAll(sel) { return []; },
    };
  }
  return el.store[id];
}
el.store = {};

const rawSandbox = {
  console, Date, Array, Object, String, Number, Math, JSON, Map, parseInt,
  setTimeout, clearTimeout,
  AbortController: class AC {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; }
  },
  document: {
    createElement(tag) {
      const e = el('el-' + tag + '-' + Math.random().toString(36).slice(2, 6));
      e.tagName = tag.toUpperCase();
      return e;
    },
    getElementById(id) { return el(id); },
    querySelector(sel) { return null; },
    querySelectorAll(sel) { return []; },
  },
  window: { document: {} },
  localStorage: {
    _data: {},
    getItem(k) { return this._data[k] || null; },
    setItem(k, v) { this._data[k] = String(v); },
  },
  fetch: function(url, opts) {
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
  },
};

const sandbox = vm.createContext(rawSandbox);

const scriptCode = fs.readFileSync('./app/index.html', 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(scriptCode, sandbox);

const testCases = [
  // formatTime: 항상 시간만 표시 (날씨 기준 시각용)
  { fn: 'formatTime', input: '2026-12-27T14:00:00Z', expect: '23:00', note: 'KST 23:00' },
  { fn: 'formatTime', input: '2026-12-27T15:00:00Z', expect: '00:00', note: 'KST 00:00' },
  { fn: 'formatTime', input: '2026-12-27T23:00:00Z', expect: '08:00', note: 'KST 08:00' },
  { fn: 'formatTime', input: '2026-12-28T00:00:00Z', expect: '09:00', note: 'KST 09:00' },
  { fn: 'formatTime', input: '2026-12-31T16:00:00Z', expect: '01:00', note: 'KST 01:00' },
  // formatDateTime: 날짜와 시간 모두 표시 (강수 구간용) — formatToParts 방식
  { fn: 'formatDateTime', input: '2026-12-27T14:00:00Z', expect: '2026. 12. 27. 23:00', note: 'KST 2026. 12. 27. 23:00' },
  { fn: 'formatDateTime', input: '2026-12-27T15:00:00Z', expect: '2026. 12. 28. 00:00', note: 'KST 2026. 12. 28. 00:00' },
  { fn: 'formatDateTime', input: '2026-12-27T23:00:00Z', expect: '2026. 12. 28. 08:00', note: 'KST 2026. 12. 28. 08:00' },
  { fn: 'formatDateTime', input: '2026-12-28T00:00:00Z', expect: '2026. 12. 28. 09:00', note: 'KST 2026. 12. 28. 09:00' },
  { fn: 'formatDateTime', input: '2026-12-31T16:00:00Z', expect: '2027. 01. 01. 01:00', note: 'KST 2027. 01. 01. 01:00, 연도 변경' },
  // 누락/유효하지 않은 시각 처리
  { fn: 'formatTime', input: '', expect: '시간 정보 없음', note: '빈 문자열' },
  { fn: 'formatTime', input: 'not-a-date', expect: '시간 정보 없음', note: '유효하지 않은 ISO' },
  { fn: 'formatDateTime', input: '', expect: '날짜 정보 없음', note: '빈 문자열' },
  { fn: 'formatDateTime', input: 'not-a-date', expect: '날짜 정보 없음', note: '유효하지 않은 ISO' },
];

console.log('=== 시간 변환 정확성 검증 (승인된 규칙 기준, formatToParts) ===');
console.log('');
console.log('규칙:');
console.log('  - formatTime: 날씨 기준 시각용, 항상 시간만 표시');
console.log('  - formatDateTime: 강수 구간용, 날짜+시간 모두 표시');
console.log('  - hour<9/hour>=24 날짜 변경 로직 제거됨');
console.log('  - formatToParts()로 KST 구성 요소 추출');
console.log('');

let pass = 0, fail = 0;

for (const tc of testCases) {
  const result = tc.fn === 'formatTime'
    ? sandbox.formatTime(tc.input)
    : sandbox.formatDateTime(tc.input);

  const status = result === tc.expect ? 'PASS' : 'FAIL';
  if (status === 'PASS') pass++; else fail++;

  console.log('입력: ' + tc.input);
  console.log('  함수: ' + tc.fn);
  console.log('  기대값:  ' + tc.expect);
  console.log('  실제값:  ' + result);
  console.log('  판정: ' + status);
  if (status === 'FAIL') console.log('  참고: ' + tc.note);
  console.log('');
}

console.log('결과: PASS ' + pass + ', FAIL ' + fail);
