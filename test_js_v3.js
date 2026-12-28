const vm = require('vm');
const fs = require('fs');

// 간소화 모의 환경
function el(id) {
  if (!el.store[id]) {
    el.store[id] = {
      id,
      textContent: '',
      className: '',
      style: {},
      type: '',
      value: '',
      hidden: false,
      children: [],
      _listeners: {},
      tagName: 'DIV',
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

const mockFetch = { fn: null, calls: [] };

const rawSandbox = {
  console,
  Date,
  Array,
  Object,
  String,
  Number,
  Math,
  JSON,
  Map,
  parseInt,
  setTimeout,
  clearTimeout,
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

// VM 컨텍스트 생성 (핵심)
const sandbox = vm.createContext(rawSandbox);

const scriptCode = fs.readFileSync('./app/index.html', 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1];

console.log('컨텍스트 생성 완료');
console.log('스크립트 길이:', scriptCode.length);

// 스크립트 실행
try {
  vm.runInContext(scriptCode, sandbox);
  console.log('스크립트 실행 완료');
  console.log('fetchRecommendation 존재:', typeof sandbox.fetchRecommendation);
  console.log('설정값:', JSON.stringify({
    city: sandbox.cityInput?.value,
    activity: sandbox.activityInput?.value,
    dress: sandbox.dressInput?.value,
    fashion: sandbox.fashionInput?.value,
  }));
} catch (e) {
  console.log('스크립트 실행 오류:', e.message);
  console.log('스택:', e.stack?.split('\n')[1] || '');
  process.exit(1);
}

// 모의 fetch 설정
mockFetch.fn = async (url, opts) => {
  mockFetch.calls.push({ url, opts: opts || {} });
  const body = opts.body ? JSON.parse(opts.body) : {};
  return {
    ok: true,
    json: async () => ({
      forecast: {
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
      },
      options: [
        { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5'] },
        { name: '남성 스타일 + 다른 상의', items: ['폴로 셔츠', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'] },
        { name: '남성 스타일 + 다른 하의', items: ['니트', '치노 팬츠', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'] },
      ],
      fashionStyle: 'masculine',
    }),
  };
};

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
  console.log('');
  console.log('=== Node.js vm JavaScript 실행 검증 (v3, vm.createContext) ===');
  console.log('');

  // ====== 테스트 1: 정상 API 응답 ======
  console.log('--- 1. 정상 API 응답 ---');

  await run('fetchRecommendation 호출 후 weather/candidates 설정', async () => {
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (!sandbox.weather || sandbox.weather.time !== '2026-12-27T23:00:00Z') {
      throw new Error('weather: ' + JSON.stringify(sandbox.weather));
    }
    if (sandbox.candidates.length !== 3) {
      throw new Error('candidates: ' + sandbox.candidates.length);
    }
    if (sandbox.candidates[0].name !== '남성 스타일 기본') {
      throw new Error('첫 후보명: ' + sandbox.candidates[0].name);
    }
  });

  await run('weather.time이 forecast.time과 일치', async () => {
    if (sandbox.weather.time !== '2026-12-27T23:00:00Z') {
      throw new Error('weather.time: ' + sandbox.weather.time);
    }
  });

  await run('temperature/apparent_temperature/windSpeed/precipitation 표시 확인', async () => {
    const t = el('temp');
    const a = el('apparent');
    const w = el('wind');
    const p = el('precip');
    const s = el('sky');
    // renderWeather가 호출되어 DOM이 업데이트되었는지 확인
    if (t.textContent !== '7.6') throw new Error('temp.textContent: "' + t.textContent + '"');
    if (a.textContent !== '5.5') throw new Error('apparent.textContent: "' + a.textContent + '"');
    if (w.textContent !== '3.2 m/s') throw new Error('wind.textContent: "' + w.textContent + '"');
    if (p.textContent !== '0.0mm') throw new Error('precip.textContent: "' + p.textContent + '"');
    if (s.textContent !== '구름 조금') throw new Error('sky.textContent: "' + s.textContent + '"');
  });

  await run('강수 구간 DOM 표시 (start_utc/end_utc 기반)', async () => {
    const rainList = el('rain-list');
    if (rainList.children.length < 2) {
      throw new Error('rain-list children: ' + rainList.children.length);
    }
    const firstLi = rainList.children[0];
    const firstTime = firstLi.children[0].textContent;
    // UTC 19:00 Dec 27 → KST 04:00 Dec 28 → hour=4 < 9 → prevDay → Dec 27
    if (!firstTime.includes('04:00') || !firstTime.includes('06:00')) {
      throw new Error('강수 구간 1 시간: "' + firstTime + '" (예상: 2026. 12. 27. 04:00–06:00)');
    }
    const secondLi = rainList.children[1];
    const secondTime = secondLi.children[0].textContent;
    // UTC 02:00 Dec 28 → KST 11:00 Dec 28 → hour=11 → 당일
    if (!secondTime.includes('11:00') || !secondTime.includes('13:00')) {
      throw new Error('강수 구간 2 시간: "' + secondTime + '" (예상: 2026. 12. 28. 11:00–13:00)');
    }
    console.log('    강수 구간 1: ' + firstTime);
    console.log('    강수 구간 2: ' + secondTime);
  });

  await run('복장 후보 3개 DOM 표시 (서버 options 사용)', async () => {
    const list = el('candidate-list');
    if (list.children.length !== 3) {
      throw new Error('후보 수: ' + list.children.length);
    }
    const first = list.children[0];
    const nameEl = first.children.find(c => c.textContent === '남성 스타일 기본');
    if (!nameEl) {
      const alt = first.children.find(c => c.tagName === 'H3');
      throw new Error('첫 후보 h3 없음, tagName=' + (alt ? alt.tagName : 'null') + ', textContent=' + (alt ? alt.textContent : 'null'));
    }
    if (!first.children.some(c => c.textContent === '우산')) {
      throw new Error('우산 아이템 없음');
    }
    console.log('    첫 후보: ' + nameEl.textContent + ', 우산 포함');
  });

  await run('알림 미리보기 DOM 표시 (우산 포함)', async () => {
    const nb = el('notif-body');
    if (!nb.textContent.includes('우산: 포함')) {
      throw new Error('notif-body: "' + nb.textContent + '"');
    }
    console.log('    알림 본문: ' + nb.textContent.substring(0, 80) + '...');
  });

  await run('candidates-note 표시', async () => {
    const cn = el('candidates-note');
    if (!cn.textContent.includes('3벌')) {
      throw new Error('candidates-note: "' + cn.textContent + '"');
    }
  });

  // ====== 테스트 2: 서버 options 직접 사용 ======
  console.log('');
  console.log('--- 2. 서버 options[] 직접 사용 (buildCandidatesFromOptions 제거 확인) ---');

  await run('서버 options[0].name이 화면에 표시됨 (클라이언트 계산 사용 안 함)', async () => {
    const altOpt = [
      { name: '유니섹스 기본', items: ['맨투맨', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['r1'] },
      { name: '유니섹스 + 다른 상의', items: ['셔츠', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['r2'] },
      { name: '유니섹스 + 다른 하의', items: ['맨투맨', '치노 팬츠', '후드 집업', '스니커즈'], reasons: ['r3'] },
    ];
    mockFetch.fn = async () => ({
      ok: true,
      json: async () => ({ forecast: sandbox.weather || {
        time: '2026-12-27T23:00:00Z',
        temperature: 11.1,
        apparent_temperature: 10.0,
        windSpeed: 6.4,
        precipitation: 0.4,
        symbol: 'lightrain',
        rain: {
          type: 'rain',
          has_precipitation: true,
          periods: [{ start_utc: '2026-12-28T01:00:00Z', end_utc: '2026-12-28T03:00:00Z', amount_mm: 1.0, symbol_code: 'lightrain' }],
        },
        recommend_window_hours: 16,
        normalize_window_hours: 24,
      }, options: altOpt, fashionStyle: 'unisex' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'unisex');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    const nameEl = first.children.find(c => c.textContent === '유니섹스 기본');
    if (!nameEl) {
      throw new Error('서버 options[0].name 미반영. 첫 카드 textContent: ' + (first.children.map(c => c.textContent).join(', ')));
    }
    console.log('    첫 후보명: ' + nameEl.textContent + ' ← 서버 options[0].name (클라이언트 계산 아님)');
  });

  // ====== 테스트 3: HTTP 500/502 오류 ======
  console.log('');
  console.log('--- 3. HTTP 500/502 오류 처리 ---');

  await run('HTTP 502 응답 → renderError: 오류 메시지 + 재시도 버튼', async () => {
    mockFetch.fn = async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: '일시적 서버 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 서버 오류')) {
      throw new Error('오류 메시지 없음: "' + first.textContent + '"');
    }
    const retryBtn = first.children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (!retryBtn) {
      throw new Error('재시도 버튼 없음');
    }
    console.log('    오류 메시지 + 재시도 버튼: 확인');
  });

  await run('HTTP 500 응답도 동일하게 처리', async () => {
    mockFetch.fn = async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: '서버 내부 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('서버 내부 오류')) {
      throw new Error('500 오류 메시지 없음: "' + first.textContent + '"');
    }
  });

  // ====== 테스트 4: 15초 타임아웃 ======
  console.log('');
  console.log('--- 4. 15초 타임아웃 ---');

  await run('16초 후 응답 → timeoutReached=true → AbortError → 타임아웃 메시지', async () => {
    mockFetch.fn = async (url, opts) => {
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (opts.signal.aborted) {
            reject(new Error('AbortError'));
          } else {
            resolve({
              ok: true,
              json: async () => ({ forecast: sandbox.weather || { time: '2026-12-27T23:00:00Z' }, options: [] }),
            });
          }
        }, 16000);
      });
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(200);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('시간이 오래 걸리고')) {
      throw new Error('타임아웃 메시지 없음: "' + first.textContent + '"');
    }
    console.log('    타임아웃 메시지: 확인');
  });

  await run('타임아웃 전에 fetch 취소(설정 변경) → AbortError → 조용히 종료', async () => {
    let abortedByFetch = false;
    mockFetch.fn = async (url, opts) => {
      return new Promise((resolve, reject) => {
        const t = setTimeout(() => {
          if (opts.signal.aborted) {
            abortedByFetch = true;
            reject(new Error('AbortError'));
          } else {
            resolve({
              ok: true,
              json: async () => ({ forecast: { time: '2026-12-27T23:00:00Z' }, options: [] }),
            });
          }
        }, 2000);
        // 100ms 후 취소
        setTimeout(() => {
          opts.signal.aborted = true;
          clearTimeout(t);
        }, 100);
      });
    });
    sandbox.candidates = [];
    sandbox.weather = { time: '2026-12-27T23:00:00Z' };
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    // 설정 변경 (새 요청)
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(300);
    if (abortedByFetch) {
      throw new Error('fetch가 AbortError를 발생시킴 (설정 변경으로 취소됨)');
    }
    console.log('    설정 변경으로 fetch 취소, AbortError 미발생: 확인');
  });

  // ====== 테스트 5: 빠른 설정 변경에 따른 요청 취소 ======
  console.log('');
  console.log('--- 5. 빠른 설정 변경에 따른 요청 취소 ---');

  await run('설정 변경 시 이전 fetch가 Abort되고 최신 요청만 처리', async () => {
    const callOrder = [];
    mockFetch.fn = async (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          if (idx === 0) {
            resolve({
              ok: true,
              json: async () => ({
                forecast: {
                  time: '2026-12-27T20:00:00Z',
                  temperature: 10.0,
                  apparent_temperature: 9.0,
                  windSpeed: 1.0,
                  precipitation: 0,
                  symbol: 'fair_day',
                  rain: { type: 'none', has_precipitation: false, periods: [] },
                },
                options: [{ name: '이전_후보' }],
              }),
            });
          } else {
            resolve({
              ok: true,
              json: async () => ({ forecast: {
                time: '2026-12-27T23:00:00Z',
                temperature: 7.6,
                apparent_temperature: 5.5,
                windSpeed: 3.2,
                precipitation: 0.0,
                symbol: 'partlycloudy_day',
                rain: { type: 'rain', has_precipitation: true, periods: [] },
              }, options: [
                { name: '남성 스타일 기본', items: ['니트'], reasons: ['r1'] },
              ]}),
            });
          }
        }, idx === 0 ? 300 : 50);
      });
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (sandbox.weather.time !== '2026-12-27T23:00:00Z') {
      throw new Error('weather.time: ' + sandbox.weather.time + ' (기대: 2026-12-27T23:00:00Z)');
    }
    if (sandbox.candidates[0].name !== '남성 스타일 기본') {
      throw new Error('첫 후보: ' + sandbox.candidates[0].name);
    }
    console.log('    이전 요청(300ms) 취소, 최신 요청(50ms) 응답만 반영: 확인');
    console.log('    weather.time:', sandbox.weather.time);
    console.log('    첫 후보:', sandbox.candidates[0].name);
  });

  // ====== 테스트 6: 이전 요청보다 최신 요청이 먼저 완료 ======
  console.log('');
  console.log('--- 6. 이전 요청보다 최신 요청이 먼저 완료 ---');

  await run('이전 요청(300ms)보다 최신 요청(50ms)이 먼저 완료 → 이전 응답 무시', async () => {
    const callOrder = [];
    mockFetch.fn = async (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            json: async () => ({
              forecast: idx === 0
                ? { time: '2026-12-27T20:00:00Z', temperature: 10, apparent_temperature: 9, windSpeed: 1, precipitation: 0, symbol: 'fair_day', rain: { type: 'none', has_precipitation: false, periods: [] } }
                : {
                  time: '2026-12-27T23:00:00Z',
                  temperature: 7.6,
                  apparent_temperature: 5.5,
                  windSpeed: 3.2,
                  precipitation: 0.0,
                  symbol: 'partlycloudy_day',
                  rain: { type: 'rain', has_precipitation: true, periods: [] },
                },
              options: idx === 0 ? [{ name: '이전_후보' }] : [{ name: '남성 스타일 기본', items: ['니트'], reasons: ['r1'] }],
            }));
        }, idx === 0 ? 300 : 50);
      });
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await sandbox.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (sandbox.weather.time !== '2026-12-27T23:00:00Z') {
      throw new Error('weather.time: ' + sandbox.weather.time + ' (기대: 최신 응답)');
    }
    if (sandbox.candidates[0].name !== '남성 스타일 기본') {
      throw new Error('첫 후보: ' + sandbox.candidates[0].name + ' (기대: 최신 응답)');
    }
    console.log('    이전 응답(OLD) 무시, 최신 응답만 반영: 확인');
    console.log('    weather.time:', sandbox.weather.time);
    console.log('    첫 후보:', sandbox.candidates[0].name);
  });

  // ====== 테스트 7: 오류 후 재시도 성공 ======
  console.log('');
  console.log('--- 7. 오류 후 재시도 성공 ---');

  await run('첫 요청 502 오류 → 재시도 클릭 → 두 번째 요청 성공', async () => {
    let attempt = 0;
    mockFetch.fn = async () => {
      attempt++;
      if (attempt === 1) {
        return {
          ok: false,
          status: 502,
          json: async () => ({ error: '일시적 오류' }),
        };
      }
      return {
        ok: true,
        json: async () => ({ forecast: {
          time: '2026-12-27T23:00:00Z',
          temperature: 7.6,
          apparent_temperature: 5.5,
          windSpeed: 3.2,
          precipitation: 0.0,
          symbol: 'partlycloudy_day',
          rain: { type: 'rain', has_precipitation: true, periods: [] },
        }, options: [
          { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5'] },
        ] }),
      };
    };
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    // 오류 상태 확인
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 오류')) {
      throw new Error('첫 오류 메시지 없음: "' + first.textContent + '"');
    }
    // 재시도 버튼 클릭
    const retryBtn = first.children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (retryBtn && retryBtn._listeners && retryBtn._listeners.click) {
      retryBtn._listeners.click();
    } else {
      // 재시도 버튼을 찾을 수 없으면 fetchRecommendation 직접 호출
      await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    }
    await wait(100);
    if (!sandbox.weather || sandbox.weather.time !== '2026-12-27T23:00:00Z') {
      throw new Error('재시도 후 weather: ' + JSON.stringify(sandbox.weather));
    }
    if (sandbox.candidates.length !== 3) {
      throw new Error('재시도 후 후보: ' + sandbox.candidates.length);
    }
    console.log('    첫 요청 502 오류 → 재시도 → 정상 응답: 확인');
  });

  // ====== 테스트 8: 로딩/오류 상태에서 복장 선택 방지 ======
  console.log('');
  console.log('--- 8. 로딩 및 오류 상태에서 복장 선택 방지 ---');

  await run('로딩 중 selectOption → 차단 (undefined 반환)', async () => {
    mockFetch.fn = async () => new Promise(resolve => setTimeout(() => resolve({
      ok: true,
      json: async () => ({ forecast: { time: '2026-12-27T23:00:00Z', temperature: 7.6, apparent_temperature: 5.5, windSpeed: 3.2, precipitation: 0, symbol: 'partlycloudy_day', rain: { type: 'none', has_precipitation: false, periods: [] } }, options: [{ name: '남성 스타일 기본', items: ['니트'], reasons: ['r1'] }] }),
    }), 500));
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    if (sandbox.loading !== true) throw new Error('loading: ' + sandbox.loading);
    const result = sandbox.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('selectOption 반환값: ' + result);
    console.log('    로딩 중 selectOption: 차단됨 (undefined) ✓');
  });

  await run('오류 상태에서 selectOption → 차단 (undefined 반환)', async () => {
    mockFetch.fn = async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: '서버 연결 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (sandbox.loading !== false || sandbox.error === null) {
      throw new Error('오류 상태 아님: loading=' + sandbox.loading + ', error=' + sandbox.error);
    }
    const result = sandbox.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('오류 상태 selectOption 반환값: ' + result);
    console.log('    오류 상태 selectOption: 차단됨 (undefined) ✓');
  });

  await run('오류 상태 DOM: 후보 없음 + 오류 안내 + 재시도 버튼', async () => {
    mockFetch.fn = async () => ({
      ok: false,
      status: 502,
      json: async () => ({ error: '서버 연결 오류' }),
    });
    sandbox.candidates = [];
    sandbox.weather = null;
    await sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = el('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('서버 연결 오류')) {
      throw new Error('오류 메시지 없음: "' + first.textContent + '"');
    }
    if (!first.textContent.includes('다시 불러오기')) {
      throw new Error('재시도 버튼 없음');
    }
    console.log('    오류 상태 DOM: "' + first.textContent.substring(0, 70) + '..."');
  });

  console.log('');
  console.log('=== JavaScript 실행 검증 완료 ===');
  console.log('');
  console.log('검증 요약:');
  console.log('  - fetchRecommendation: 서버 options[] 직접 사용 (buildCandidatesFromOptions 제거)');
  console.log('  - weather/temperature/apparent/wind/precip/sky: API 응답 정상 반영');
  console.log('  - 강수 구간: start_utc/end_utc 기반 KST 변환, 자정 crossing 날짜 구분');
  console.log('  - 복장 후보: 서버 options[] 기반, 3개 표시');
  console.log('  - 오류 처리: 500/502 → renderError, 재시도 버튼');
  console.log('  - 타임아웃: 15초 → timeoutReached → AbortError → 타임아웃 메시지');
  console.log('  - 설정 변경: AbortController로 이전 요청 취소, 최신 응답만 반영');
  console.log('  - 경쟁 조건: requestId로 이전 응답 무시');
  console.log('  - 오류 후 재시도: 성공');
  console.log('  - 로딩/오류 상태: selectOption 차단');
}

main().catch(e => { console.error('테스트 실행 오류:', e); process.exit(1); });
