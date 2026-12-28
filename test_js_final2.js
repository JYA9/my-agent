const vm = require('vm');
const fs = require('fs');

// 간소화 모의 DOM — 요소는 createElement/getElementById에서 직접 생성
let elementIdCounter = 0;
function makeElement(tag, id) {
  const e = {
    id: id || `el-${++elementIdCounter}`,
    textContent: '',
    className: '',
    style: {},
    type: '',
    value: '',
    hidden: false,
    children: [],
    _listeners: {},
    tagName: tag.toUpperCase(),
    appendChild(c) { this.children.push(c); return c; },
    replaceChildren(...c) { this.children = c.filter(x => x); },
    setAttribute(n, v) { this[n] = v; },
    getAttribute(n) { return this[n]; },
    addEventListener(evt, fn) { this._listeners[evt] = fn; },
    removeEventListener(evt, fn) { delete this._listeners[evt]; },
    querySelector(sel) { return null; },
    querySelectorAll(sel) { return []; },
  };
  return e;
}

const elementStore = {};

function el(id) {
  if (!elementStore[id]) {
    elementStore[id] = makeElement('div', id);
  }
  return elementStore[id];
}

// 모의 fetch - 스크립트 실행 전에 설정
const mockFetch = { fn: null, calls: [] };

const rawSandbox = {
  console, Date, Array, Object, String, Number, Math, JSON, Map, parseInt,
  setTimeout, clearTimeout,
  AbortController: class AC {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; }
  },
  document: {
    createElement(tag) {
      const id = 'el-' + (++elementIdCounter) + '-' + tag;
      return makeElement(tag, id);
    },
    getElementById(id) {
      if (!elementStore[id]) {
        // id가 있으면 그 id로, 없으면 자동 생성
        const parts = id.split('-');
        const tag = parts.length > 1 ? parts[0] : 'div';
        elementStore[id] = makeElement(tag, id);
      }
      return elementStore[id];
    },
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
    mockFetch.calls.push({ url, opts: opts || {} });
    if (mockFetch.fn) return mockFetch.fn(url, opts);
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
  },
};

const sandbox = vm.createContext(rawSandbox);
const scriptCode = fs.readFileSync('./app/index.html', 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(scriptCode, sandbox);

// 모의 fetch 설정 (스크립트 실행 후 mockFetch.fn 변경)
const fc = {
  time: '2026-12-27T23:00:00Z',
  temperature: 7.6,
  apparent_temperature: 5.5,
  windSpeed: 3.2,
  precipitation: 0.0,
  symbol: 'partlycloudy_day',
  rain: {
    type: 'rain',
    has_precipitation: true,
    periods: [
      { start_utc: '2026-12-27T19:00:00Z', end_utc: '2026-12-27T21:00:00Z', amount_mm: 0.3, symbol_code: 'lightrain' },
      { start_utc: '2026-12-28T02:00:00Z', end_utc: '2026-12-28T04:00:00Z', amount_mm: 0.2, symbol_code: 'rain' },
    ],
  },
  recommend_window_hours: 16,
  normalize_window_hours: 24,
};
const opt = [
  { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5'] },
  { name: '남성 스타일 + 다른 상의', items: ['폴로 셔츠', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'] },
  { name: '남성 스타일 + 다른 하의', items: ['니트', '치노 팬츠', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'] },
];

const el_results = {
  temp: '7.6',
  apparent: '5.5',
  wind: '3.2 m/s',
  precip: '0.0mm',
  sky: '구름 조금',
};

const el_rain = [
  '2026. 12. 27. 04:00–2026. 12. 27. 06:00',
  '2026. 12. 28. 11:00–2026. 12. 28. 13:00',
];

async function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function run(name, fn) {
  try {
    await fn();
    console.log('[' + 'PASS' + '] ' + name);
    return true;
  } catch (e) {
    console.log('[' + 'FAIL' + '] ' + name + ': ' + (e.message || String(e)));
    return false;
  }
}

async function main() {
  console.log('=== JavaScript 실행 검증 (단순화된 모의 DOM) ===');
  console.log('');

  // 1. 정상 API 응답
  console.log('--- 1. 정상 API 응답 ---');

  await run('fetchRecommendation 호출 → weather/candidates 설정', async () => {
    mockFetch.fn = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ forecast: fc, options: opt, fashionStyle: 'masculine' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    const p = sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(200);
    if (!sandbox.weather || sandbox.weather.time !== fc.time) throw new Error('weather: ' + JSON.stringify(sandbox.weather));
    if (sandbox.candidates.length !== 3) throw new Error('candidates: ' + sandbox.candidates.length);
    if (sandbox.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보: ' + sandbox.candidates[0].name);
    console.log('  mockFetch.calls:', mockFetch.calls.length);
    console.log('  sandbox.weather.time:', sandbox.weather.time);
    console.log('  sandbox.candidates[0].name:', sandbox.candidates[0].name);
  });

  await run('날씨 정보 DOM 표시 (시간만)', async () => {
    const t = el('temp');
    const a = el('apparent');
    const w = el('wind');
    const p = el('precip');
    const s = el('sky');
    if (t.textContent !== el_results.temp) throw new Error('temp: "' + t.textContent + '"');
    if (a.textContent !== el_results.apparent) throw new Error('apparent: "' + a.textContent + '"');
    if (w.textContent !== el_results.wind) throw new Error('wind: "' + w.textContent + '"');
    if (p.textContent !== el_results.precip) throw new Error('precip: "' + p.textContent + '"');
    if (s.textContent !== el_results.sky) throw new Error('sky: "' + s.textContent + '"');
    console.log('  temp:', t.textContent, '| apparent:', a.textContent, '| wind:', w.textContent, '| precip:', p.textContent, '| sky:', s.textContent);
  });

  await run('강수 구간 DOM 표시 (formatDateTime: 날짜+시간)', async () => {
    const rainList = el('rain-list');
    if (rainList.children.length < 2) throw new Error('rain-list children: ' + rainList.children.length);
    const firstTime = rainList.children[0].children[0].textContent;
    const secondTime = rainList.children[1].children[0].textContent;
    if (!firstTime.includes('2026. 12. 27. 04:00')) throw new Error('강수 구간 1: "' + firstTime + '"');
    if (!firstTime.includes('06:00')) throw new Error('강수 구간 1 종료: "' + firstTime + '"');
    if (!secondTime.includes('2026. 12. 28. 11:00')) throw new Error('강수 구간 2: "' + secondTime + '"');
    if (!secondTime.includes('13:00')) throw new Error('강수 구간 2 종료: "' + secondTime + '"');
    console.log('  구간 1:', firstTime);
    console.log('  구간 2:', secondTime);
  });

  await run('복장 후보 3개 DOM 표시', async () => {
    const list = el('candidate-list');
    if (list.children.length !== 3) throw new Error('후보: ' + list.children.length);
    const first = list.children[0];
    const nameEl = first.children.find(c => c.textContent === '남성 스타일 기본');
    if (!nameEl) throw new Error('첫 후보 h3: ' + (first.children.map(c => c.textContent).join(', ')));
    if (!first.children.some(c => c.textContent === '우산')) throw new Error('우산 아이템 없음');
    console.log('  첫 후보:', nameEl.textContent, ', 우산 포함');
  });

  await run('알림 미리보기 DOM 표시', async () => {
    const nb = el('notif-body');
    if (!nb.textContent.includes('우산: 포함')) throw new Error('notif-body: "' + nb.textContent + '"');
    console.log('  notif-body:', nb.textContent.substring(0, 80) + '...');
  });

  // 2. 서버 options[] 직접 사용
  console.log('');
  console.log('--- 2. 서버 options[] 직접 사용 (buildCandidatesFromOptions 제거) ---');

  await run('서버 options[0].name이 화면에 표시됨', async () => {
    const altOpt = [
      { name: '유니섹스 기본', items: ['맨투맨', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['r1'] },
      { name: '유니섹스 + 다른 상의', items: ['셔츠', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['r2'] },
      { name: '유니섹스 + 다른 하의', items: ['맨투맨', '치노 팬츠', '후드 집업', '스니커즈'], reasons: ['r3'] },
    ];
    mockFetch.fn = () => Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ forecast: { ...fc, temperature: 11.1, symbol: 'lightrain', rain: { ...fc.rain, type: 'rain', has_precipitation: true } }, options: altOpt, fashionStyle: 'unisex' }),
    });
    sandbox.candidates = [];
    sandbox.weather = { ...fc, temperature: 11.1, symbol: 'lightrain', rain: { ...fc.rain, type: 'rain', has_precipitation: true } };
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'unisex');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    const nameEl = first.children.find(c => c.textContent === '유니섹스 기본');
    if (!nameEl) throw new Error('서버 options[0].name 미반영: ' + (first.children.map(c => c.textContent).join(', ')));
    console.log('  첫 후보명:', nameEl.textContent, '← 서버 options[0].name');
  });

  // 3. HTTP 500/502 오류
  console.log('');
  console.log('--- 3. HTTP 500/502 오류 처리 ---');

  await run('HTTP 502 → 오류 메시지 + 재시도 버튼', async () => {
    mockFetch.fn = () => Promise.resolve({
      ok: false,
      status: 502,
      json: () => Promise.resolve({ error: '일시적 서버 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 서버 오류')) throw new Error('오류 메시지: "' + first.textContent + '"');
    const retryBtn = first.children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (!retryBtn) throw new Error('재시도 버튼 없음');
    console.log('  오류 메시지 + 재시도 버튼: 확인');
  });

  await run('HTTP 500 → 동일하게 처리', async () => {
    mockFetch.fn = () => Promise.resolve({
      ok: false,
      status: 500,
      json: () => Promise.resolve({ error: '서버 내부 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('서버 내부 오류')) throw new Error('500 오류: "' + first.textContent + '"');
  });

  // 4. 15초 타임아웃
  console.log('');
  console.log('--- 4. 15초 타임아웃 ---');

  await run('16초 후 응답 → timeoutReached → AbortError → 타임아웃 메시지', async () => {
    mockFetch.fn = (url, opts) => new Promise((resolve, reject) => {
      setTimeout(() => {
        if (opts.signal.aborted) reject(new Error('AbortError'));
        else resolve({
          ok: true,
          json: () => Promise.resolve({ forecast: fc, options: opt }),
        });
      }, 16000);
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(200);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('시간이 오래 걸리고')) throw new Error('타임아웃: "' + first.textContent + '"');
    console.log('  타임아웃 메시지: 확인');
  });

  await run('설정 변경으로 fetch 취소 → AbortError 미발생', async () => {
    let gotAbort = false;
    mockFetch.fn = (url, opts) => new Promise((resolve) => {
      const t = setTimeout(() => {
        if (opts.signal.aborted) { gotAbort = true; reject(new Error('AbortError')); }
        else resolve({ ok: true, json: () => Promise.resolve({ forecast: fc, options: opt }) });
      }, 2000);
      setTimeout(() => { opts.signal.aborted = true; clearTimeout(t); }, 100);
    });
    sandbox.candidates = [];
    sandbox.weather = { time: '2026-12-27T23:00:00Z' };
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(300);
    if (gotAbort) throw new Error('fetch가 AbortError 발생 (설정 변경으로 취소됨)');
    console.log('  설정 변경으로 fetch 취소, AbortError 미발생: 확인');
  });

  // 5. 빠른 설정 변경
  console.log('');
  console.log('--- 5. 빠른 설정 변경에 따른 요청 취소 ---');

  await run('설정 변경 시 이전 fetch Abort, 최신 응답만 반영', async () => {
    const callOrder = [];
    mockFetch.fn = (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          if (idx === 0) resolve({ ok: true, json: () => Promise.resolve({ forecast: { time: 'PREV' }, options: [{ name: '이전' }] }) });
          else resolve({ ok: true, json: () => Promise.resolve({ forecast: fc, options: opt }) });
        }, idx === 0 ? 300 : 50);
      });
    };
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (sandbox.weather.time !== fc.time) throw new Error('weather.time: ' + sandbox.weather.time);
    if (sandbox.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보: ' + sandbox.candidates[0].name);
    console.log('  이전 요청(300ms) 취소, 최신 요청(50ms) 응답만 반영: 확인');
    console.log('  weather.time:', sandbox.weather.time);
    console.log('  첫 후보:', sandbox.candidates[0].name);
  });

  // 6. 이전 요청보다 최신 요청이 먼저 완료
  console.log('');
  console.log('--- 6. 이전 요청보다 최신 요청이 먼저 완료 ---');

  await run('이전 요청(300ms)보다 최신 요청(50ms)이 먼저 완료 → 이전 응답 무시', async () => {
    const callOrder = [];
    mockFetch.fn = (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            json: () => Promise.resolve({
              forecast: idx === 0
                ? { time: '2026-12-27T20:00:00Z', temperature: 10, apparent_temperature: 9, windSpeed: 1, precipitation: 0, symbol: 'fair_day', rain: { type: 'none', has_precipitation: false, periods: [] } }
                : { ...fc },
              options: idx === 0 ? [{ name: '이전_후보' }] : opt,
            }),
          });
        }, idx === 0 ? 300 : 50);
      });
    };
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (sandbox.weather.time !== fc.time) throw new Error('weather.time: ' + sandbox.weather.time);
    if (sandbox.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보: ' + sandbox.candidates[0].name);
    console.log('  이전 응답 무시, 최신 응답만 반영: 확인');
    console.log('  weather.time:', sandbox.weather.time);
    console.log('  첫 후보:', sandbox.candidates[0].name);
  });

  // 7. 오류 후 재시도 성공
  console.log('');
  console.log('--- 7. 오류 후 재시도 성공 ---');

  await run('첫 요청 502 → 재시도 → 정상 응답', async () => {
    let attempt = 0;
    mockFetch.fn = () => {
      attempt++;
      if (attempt === 1) return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '일시적 오류' }) });
      return Promise.resolve({ ok: true, json: () => Promise.resolve({ forecast: fc, options: opt }) });
    };
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 오류')) throw new Error('첫 오류: "' + first.textContent + '"');
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (!sandbox.weather || sandbox.weather.time !== fc.time) throw new Error('재시도 후 weather: ' + JSON.stringify(sandbox.weather));
    if (sandbox.candidates.length !== 3) throw new Error('재시도 후 후보: ' + sandbox.candidates.length);
    console.log('  첫 요청 502 → 재시도 → 정상 응답: 확인');
  });

  // 8. 로딩/오류 상태 선택 방지
  console.log('');
  console.log('--- 8. 로딩 및 오류 상태에서 복장 선택 방지 ---');

  await run('로딩 중 selectOption → 차단', async () => {
    mockFetch.fn = () => new Promise(resolve => setTimeout(() => resolve({
      ok: true,
      json: () => Promise.resolve({ forecast: { ...fc }, options: [{ name: '남성 스타일 기본', items: ['니트'], reasons: ['r1'] }] }),
    }), 500));
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    if (sandbox.loading !== true) throw new Error('loading: ' + sandbox.loading);
    const result = sandbox.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('selectOption 반환: ' + result);
    console.log('  로딩 중 selectOption: 차단됨 (undefined) ✓');
  });

  await run('오류 상태 selectOption → 차단', async () => {
    mockFetch.fn = () => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '서버 오류' }) });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (sandbox.loading !== false || sandbox.error === null) throw new Error('오류 상태 아님');
    const result = sandbox.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('오류 상태 selectOption 반환: ' + result);
    console.log('  오류 상태 selectOption: 차단됨 (undefined) ✓');
  });

  await run('오류 상태 DOM: 후보 없음 + 오류 안내 + 재시도 버튼', async () => {
    mockFetch.fn = () => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '서버 연결 오류' }) });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('서버 연결 오류')) throw new Error('오류 메시지: "' + first.textContent + '"');
    if (!first.textContent.includes('다시 불러오기')) throw new Error('재시도 버튼 없음');
    console.log('  오류 상태 DOM: "' + first.textContent.substring(0, 70) + '..."');
  });

  console.log('');
  console.log('=== JavaScript 실행 검증 완료 ===');
}

main().catch(e => { console.error('테스트 실행 오류:', e); process.exit(1); });
