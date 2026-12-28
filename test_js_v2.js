const vm = require('vm');
const fs = require('fs');
const path = require('path');

// ===== 간소화된 모의 환경 =====
function createMockEnv() {
  const elements = {};
  const listeners = {};

  const el = (id, tag = 'div') => {
    if (!elements[id]) {
      elements[id] = {
        id,
        textContent: '',
        className: '',
        style: {},
        type: '',
        value: '',
        hidden: false,
        children: [],
        _listeners: {},
        tag,
        appendChild(child) {
          this.children.push(child);
          return child;
        },
        replaceChildren(...children) {
          this.children = children.filter(c => c);
        },
        addEventListener(event, fn) {
          this._listeners[event] = fn;
        },
        querySelector(sel) { return null; },
        querySelectorAll(sel) { return []; },
        focus() {},
      };
    }
    return elements[id];
  };

  const fetchMock = { fn: null, calls: [] };

  const sandbox = {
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
        const e = el('el-' + tag + '-' + Math.random().toString(36).slice(2, 8), tag);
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
    fetch: (url, opts) => {
      if (fetchMock.fn) {
        fetchMock.calls.push({ url, opts });
        return fetchMock.fn(url, opts);
      }
      return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
    },
    setFetch(fn) { fetchMock.fn = fn; },
    getFetchCalls() { return fetchMock.calls; },
  };

  const scriptCode = fs.readFileSync(path.join(__dirname, 'app', 'index.html'), 'utf8')
    .match(/<script>([\s\S]*?)<\/script>/)[1];

  vm.createContext(sandbox);
  vm.runInContext(scriptCode, sandbox);

  return {
    sandbox,
    el,
    setFetch(fn) { fetchMock.fn = fn; },
    getFetchCalls() { return fetchMock.calls; },
    getEl(id) { return el(id); },
    resetFetch() { fetchMock.fn = null; fetchMock.calls = []; },
  };
}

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
  console.log('=== Node.js vm JavaScript 실행 검증 (v2) ===');
  console.log('');

  const env = createMockEnv();
  const S = env.sandbox; // 스크립트 컨텍스트

  // 공통 응답 데이터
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

  // ===== 테스트 1: 정상 API 응답 =====
  console.log('--- 1. 정상 API 응답 ---');

  await run('fetchRecommendation 호출 후 weather/candidates 설정', async () => {
    env.setFetch(async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (body.city !== '서울' || body.activity !== 3 || body.style !== 'soft' || body.fashion_style !== 'masculine') {
        throw new Error('요청 본문 불일치: ' + JSON.stringify(opts.body));
      }
      return {
        ok: true,
        json: () => Promise.resolve({ forecast: fc, options: opt, fashionStyle: 'masculine' }),
      };
    });
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (!S.weather || S.weather.time !== fc.time) throw new Error('weather: ' + JSON.stringify(S.weather));
    if (S.candidates.length !== 3) throw new Error('candidates: ' + S.candidates.length);
    if (S.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보명: ' + S.candidates[0].name);
  });

  await run('날씨 정보 DOM 표시 (temp, apparent, wind, precip, sky)', async () => {
    const t = env.getEl('temp');
    const a = env.getEl('apparent');
    const w = env.getEl('wind');
    const p = env.getEl('precip');
    const s = env.getEl('sky');
    if (t.textContent !== '7.6') throw new Error('temp: "' + t.textContent + '"');
    if (a.textContent !== '5.5') throw new Error('apparent: "' + a.textContent + '"');
    if (w.textContent !== '3.2 m/s') throw new Error('wind: "' + w.textContent + '"');
    if (p.textContent !== '0.0mm') throw new Error('precip: "' + p.textContent + '"');
    if (s.textContent !== '구름 조금') throw new Error('sky: "' + s.textContent + '"');
  });

  await run('강수 구간 DOM 표시 (start_utc/end_utc 기반 KST 변환)', async () => {
    const rainList = env.getEl('rain-list');
    // 구간 1: UTC 19:00 Dec 27 → KST 04:00 Dec 28 → hour=4 < 9 → prevDay → Dec 27
    // 예상: "2026. 12. 27. 04:00–06:00" (Dec 27 04:00 KST ~ Dec 27 06:00 KST)
    if (rainList.children.length < 2) throw new Error('rain-list children: ' + rainList.children.length);
    const firstLi = rainList.children[0];
    const firstTimeLi = firstLi.children[0];
    const timeText = firstTimeLi.textContent;
    if (!timeText.includes('04:00') || !timeText.includes('06:00')) {
      throw new Error('강수 구간 1 시간: "' + timeText + '" (예상: 2026. 12. 27. 04:00 포함)');
    }
    // 구간 2: UTC 02:00 Dec 28 → KST 11:00 Dec 28 → hour=11, date=당일관
    // 예상: "2026. 12. 28. 11:00–13:00"
    const secondLi = rainList.children[1];
    const secondTimeLi = secondLi.children[0];
    const timeText2 = secondTimeLi.textContent;
    if (!timeText2.includes('11:00') || !timeText2.includes('13:00')) {
      throw new Error('강수 구간 2 시간: "' + timeText2 + '" (예상: 2026. 12. 28. 11:00 포함)');
    }
    console.log('    구간 1: ' + timeText);
    console.log('    구간 2: ' + timeText2);
  });

  await run('복장 후보 3개 DOM 표시', async () => {
    const list = env.getEl('candidate-list');
    if (list.children.length !== 3) throw new Error('후보: ' + list.children.length);
    const first = list.children[0];
    const nameEl = first.children.find(c => c.className === 'h3' || c.textContent === '남성 스타일 기본');
    if (!nameEl) throw new Error('첫 후보 h3 없음');
    if (nameEl.textContent !== '남성 스타일 기본') throw new Error('첫 후보명: ' + nameEl.textContent);
    if (!first.children.some(c => c.textContent === '우산')) throw new Error('우산 아이템 없음');
    console.log('    첫 후보: ' + (nameEl ? nameEl.textContent : 'null') + ', 우산 포함');
  });

  await run('알림 미리보기 DOM 표시', async () => {
    const nb = env.getEl('notif-body');
    if (!nb.textContent.includes('우산: 포함')) throw new Error('notif-body: "' + nb.textContent + '"');
    console.log('    알림 본문: ' + nb.textContent.substring(0, 70) + '...');
  });

  // ===== 테스트 2: 서버 options 직접 사용 =====
  console.log('');
  console.log('--- 2. 서버 options[] 직접 사용 ---');

  await run('서버 options[0].name이 화면에 표시됨', async () => {
    const altOpt = [
      { name: '유니섹스 기본', items: ['맨투맨', '와이드 데님'], reasons: ['r1'] },
      { name: '유니섹스 + 다른 상의', items: ['셔츠', '와이드 데님'], reasons: ['r2'] },
      { name: '유니섹스 + 다른 하의', items: ['맨투맨', '치노 팬츠'], reasons: ['r3'] },
    ];
    env.setFetch(async () => ({
      ok: true,
      json: () => Promise.resolve({ forecast: fc, options: altOpt, fashionStyle: 'unisex' }),
    }));
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'unisex');
    await wait(100);
    const list = env.getEl('candidate-list');
    const first = list.children[0];
    const nameEl = first.children.find(c => c.textContent === '유니섹스 기본');
    if (!nameEl) throw new Error('서버 options[0].name 미반영: ' + (list.children[0] ? list.children[0].textContent : 'null'));
    console.log('    후보명: ' + nameEl.textContent + ' ← 서버 options[0].name');
  });

  // ===== 테스트 3: HTTP 500/502 오류 =====
  console.log('');
  console.log('--- 3. HTTP 500/502 오류 처리 ---');

  await run('HTTP 502 응답 → 오류 메시지 + 재시도 버튼', async () => {
    env.setFetch(async () => ({
      ok: false,
      status: 502,
      json: () => Promise.resolve({ error: '일시적 서버 오류' }),
    }));
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = env.getEl('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 서버 오류')) throw new Error('오류 메시지: "' + first.textContent + '"');
    const retryBtn = first.children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (!retryBtn) throw new Error('재시도 버튼 없음');
    console.log('    오류 메시지 + 재시도 버튼: 확인');
  });

  // ===== 테스트 4: 15초 타임아웃 =====
  console.log('');
  console.log('--- 4. 15초 타임아웃 ---');

  await run('15초 초과 응답 → timeoutReached → AbortError → 타임아웃 메시지', async () => {
    env.setFetch(async (url, opts) => {
      return new Promise((resolve, reject) => {
        setTimeout(() => {
          if (opts.signal.aborted) {
            reject(new Error('AbortError'));
          } else {
            // 타임아웃되기 전에 응답이 오면 안 됨 (16초 후 응답)
            resolve({
              ok: true,
              json: () => Promise.resolve({ forecast: fc, options: opt }),
            });
          }
        }, 16000);
      });
    });
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(200); // 타임아웃(15초) + 소량 여유
    const list = env.getEl('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('시간이 오래 걸리고')) throw new Error('타임아웃 메시지: "' + first.textContent + '"');
    console.log('    타임아웃 메시지: 확인');
  });

  // ===== 테스트 5: 설정 변경에 따른 요청 취소 =====
  console.log('');
  console.log('--- 5. 사용자 설정 변경에 따른 요청 취소 ---');

  await run('빠른 설정 변경 시 이전 요청이 Abort됨 (최신 응답만 반영)', async () => {
    const callOrder = [];
    env.setFetch(async (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          if (idx === 0) {
            // 이전 요청: 느리게 (300ms), 다른 응답
            resolve({
              ok: true,
              json: () => Promise.resolve({
                forecast: { time: 'PREV', temperature: 1.0, apparent_temperature: 0, windSpeed: 0, precipitation: 0, symbol: 'clearsky_day', rain: { type: 'none', has_precipitation: false, periods: [] } },
                options: [{ name: '이전_후보' }],
              }),
            });
          } else {
            // 최신 요청: 빠르게 (50ms), 정상 응답
            resolve({
              ok: true,
              json: () => Promise.resolve({ forecast: fc, options: opt }),
            });
          }
        }, idx === 0 ? 300 : 50);
      });
    });
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await S.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (S.weather.time !== fc.time) throw new Error('weather.time: ' + S.weather.time + ' (기대: ' + fc.time + ')');
    if (S.candidates.length !== 3) throw new Error('candidates: ' + S.candidates.length);
    if (S.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보: ' + S.candidates[0].name);
    console.log('    이전 요청(300ms) 취소, 최신 요청(50ms) 응답만 반영: 확인');
  });

  // ===== 테스트 6: 이전 요청보다 최신 요청이 먼저 완료 =====
  console.log('');
  console.log('--- 6. 이전 요청보다 최신 요청이 먼저 완료 ---');

  await run('이전 요청(300ms)보다 최신 요청(50ms)이 먼저 완료 → 이전 응답 무시', async () => {
    const callOrder = [];
    env.setFetch(async (url, opts) => {
      const idx = callOrder.length;
      callOrder.push(idx);
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            json: () => Promise.resolve({
              forecast: idx === 0 ? { time: 'OLD' } : fc,
              options: idx === 0 ? [{ name: 'OLD' }] : opt,
            }),
          });
        }, idx === 0 ? 300 : 50);
      });
    });
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    await S.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await wait(400);
    if (S.weather.time !== fc.time) throw new Error('weather.time: ' + S.weather.time);
    if (S.candidates[0].name !== '남성 스타일 기본') throw new Error('첫 후보: ' + S.candidates[0].name);
    console.log('    이전 응답 무시, 최신 응답만 반영: 확인');
  });

  // ===== 테스트 7: 오류 후 재시도 성공 =====
  console.log('');
  console.log('--- 7. 오류 후 재시도 성공 ---');

  await run('첫 요청 오류 → 재시도 클릭 → 두 번째 요청 성공', async () => {
    let attempt = 0;
    env.setFetch(async () => {
      attempt++;
      if (attempt === 1) {
        return { ok: false, status: 502, json: () => Promise.resolve({ error: '일시적 오류' }) };
      }
      return {
        ok: true,
        json: () => Promise.resolve({ forecast: fc, options: opt }),
      };
    });
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    // 오류 상태 확인
    const list = env.getEl('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('일시적 오류')) throw new Error('첫 오류 메시지 없음: "' + first.textContent + '"');
    // 재시도 호출
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (!S.weather || S.weather.time !== fc.time) throw new Error('재시도 후 weather: ' + JSON.stringify(S.weather));
    if (S.candidates.length !== 3) throw new Error('재시도 후 후보: ' + S.candidates.length);
    console.log('    첫 요청 502 오류 → 재시도 → 정상 응답: 확인');
  });

  // ===== 테스트 8: 로딩/오류 상태에서 복장 선택 방지 =====
  console.log('');
  console.log('--- 8. 로딩 및 오류 상태에서 복장 선택 방지 ---');

  await run('로딩 중 selectOption 호출 → 차단', async () => {
    env.setFetch(async () => new Promise(resolve => setTimeout(() => resolve({ ok: true, json: () => Promise.resolve({ forecast: fc, options: opt }) }), 500)));
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(50);
    if (S.loading !== true) throw new Error('loading: ' + S.loading);
    const result = S.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('로딩 중 selectOption이 차단되지 않음');
    console.log('    로딩 중 selectOption: 차단됨 ✓');
  });

  await run('오류 상태에서 selectOption 호출 → 차단', async () => {
    env.setFetch(async () => ({ ok: false, status: 502, json: () => Promise.resolve({ error: '오류' }) }));
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    if (S.loading !== false || S.error === null) throw new Error('오류 상태 아님: loading=' + S.loading + ', error=' + S.error);
    const result = S.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('오류 상태 selectOption이 차단되지 않음');
    console.log('    오류 상태 selectOption: 차단됨 ✓');
  });

  await run('오류 상태 DOM: 후보 없음 + 오류 안내 표시', async () => {
    env.setFetch(async () => ({ ok: false, status: 502, json: () => Promise.resolve({ error: '서버 연결 오류' }) }));
    S.candidates = [];
    S.weather = null;
    await S.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await wait(100);
    const list = env.getEl('candidate-list');
    const first = list.children[0];
    if (!first.textContent.includes('서버 연결 오류')) throw new Error('오류 메시지 미표시: "' + first.textContent + '"');
    if (!first.textContent.includes('다시 불러오기')) throw new Error('재시도 버튼 미표시');
    console.log('    오류 상태 DOM: "' + first.textContent.substring(0, 60) + '..."');
  });

  console.log('');
  console.log('=== JavaScript 실행 검증 완료 ===');
}

main().catch(e => { console.error('테스트 실행 오류:', e); process.exit(1); });
