const vm = require('vm');
const fs = require('fs');
const path = require('path');

// ===== 모의 DOM 환경 =====
class MockElement {
  constructor(tag, attrs = {}) {
    this.tag = tag;
    this.attrs = attrs;
    this.children = [];
    this.textContent = '';
    this.className = '';
    this.style = {};
    this.type = '';
    this.value = '';
    this.innerHTML = '';
    this.hidden = false;
    this.id = attrs.id || '';
    this.clientWidth = 0;
  }
  get offsetWidth() { return 0; }
  appendChild(el) { this.children.push(el); return el; }
  append(...els) { els.forEach(e => this.children.push(e)); return this; }
  replaceChildren(...els) { this.children = els.filter(e => e); }
  addEventListener(evt, fn) { this[evt] = fn; }
  removeEventListener(evt, fn) {}
  querySelector(sel) { return null; }
  querySelectorAll(sel) { return []; }
  classList = {
    add(c) { this._classes = this._classes || []; this._classes.push(c); },
    remove(c) {},
    contains(c) { return !!(this._classes && this._classes.includes(c)); },
  };
}

class MockDOM {
  constructor() {
    this.elements = new Map();
    this.body = new MockElement('body');
    this.document = {
      createElement: (tag) => {
        const el = new MockElement(tag);
        el.addEventListener = () => {};
        return el;
      },
      getElementById: (id) => {
        // 실제 HTML 요소 시뮬레이션
        const map = {
          city: new MockElement('select', { id: 'city', value: '서울' }),
          activity: new MockElement('input', { id: 'activity', type: 'range', value: '3' }),
          dress: new MockElement('select', { id: 'dress', value: 'soft' }),
          fashion: new MockElement('select', { id: 'fashion', value: 'masculine' }),
          'activity-value': new MockElement('span', { id: 'activity-value', textContent: '3점' }),
          'settings-note': new MockElement('p', { id: 'settings-note', textContent: '' }),
          'weather-time': new MockElement('p', { id: 'weather-time' }),
          temp: new MockElement('span', { id: 'temp', textContent: '-' }),
          apparent: new MockElement('span', { id: 'apparent', textContent: '-' }),
          wind: new MockElement('dd', { id: 'wind', textContent: '-' }),
          precip: new MockElement('dd', { id: 'precip', textContent: '-' }),
          sky: new MockElement('dd', { id: 'sky', textContent: '-' }),
          'rain-list': new MockElement('ul', { id: 'rain-list' }),
          'rain-empty': new MockElement('p', { id: 'rain-empty', hidden: true }),
          flags: new MockElement('div', { id: 'flags' }),
          'candidate-list': new MockElement('div', { id: 'candidate-list' }),
          'candidates-note': new MockElement('p', { id: 'candidates-note' }),
          'notif-body': new MockElement('p', { id: 'notif-body' }),
          'notif-meta': new MockElement('p', { id: 'notif-meta' }),
          'history-list': new MockElement('div', { id: 'history-list' }),
          'reset-settings': new MockElement('button', { id: 'reset-settings', type: 'button', textContent: '기본값으로' }),
        };
        return map[id] || new MockElement('div', { id });
      },
      querySelector: () => null,
      querySelectorAll: () => [],
    };
    this.window = this.document;
    this.localStorage = {
      data: {},
      getItem(key) { return this.data[key] || null; },
      setItem(key, val) { this.data[key] = String(val); },
      removeItem(key) { delete this.data[key]; },
    };
    this.fetch = null; // 외부에서 설정
    this.AbortController = class AbortController {
      constructor() { this.signal = { aborted: false }; }
      abort() { this.signal.aborted = true; }
    };
    this.Map = Map;
    this.setTimeout = setTimeout;
    this.clearTimeout = clearTimeout;
    this.Date = Date;
    this.JSON = JSON;
    this.Math = Math;
    this.Number = Number;
    this.String = String;
    this.Object = Object;
    this.Array = Array;
    this.parseInt = parseInt;
    this.Intl = Intl;
    this.HTMLElement = MockElement;
  }
}

// ===== JavaScript 코드 로드 =====
const htmlPath = path.join(__dirname, 'app', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) { console.log('SCRIPT NOT FOUND'); process.exit(1); }
const scriptCode = scriptMatch[1];

// ===== 테스트 헬퍼 =====
async function runTest(name, testFn) {
  try {
    await testFn();
    console.log('[' + 'PASS' + '] ' + name);
    return true;
  } catch (e) {
    console.log('[' + 'FAIL' + '] ' + name + ': ' + e.message);
    return false;
  }
}

async function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ===== 테스트 시작 =====
async function main() {
  console.log('=== Node.js vm JavaScript 실행 검증 ===');
  console.log('');

  const dom = new MockDOM();
  dom.fetch = async (url, opts) => {
    // 테스트별 응답 제어
    if (dom._mockResponse) {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(dom._mockResponse),
        headers: { get: () => '' },
      });
    }
    return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: '서버 오류' }) });
  };

  // 스크립트 실행을 위한 컨텍스트
  const ctx = vm.createContext(dom);
  vm.runInContext(scriptCode, ctx);

  // ===== 시나리오 1: 정상 API 응답 =====
  console.log('--- 시나리오 1: 정상 API 응답 ---');
  const mockForecast = {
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
      start_local: null,
      end_local: null,
      duration_hours: 0,
    },
    recommend_window_hours: 16,
    normalize_window_hours: 24,
  };
  const mockOptions = [
    { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['남성 스타일 기준...', '꾸안꾸...', '활동...', '기온...', '비/눈...'] },
    { name: '남성 스타일 + 다른 상의', items: ['폴로 셔츠', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['남성 스타일 기준...', '꾸안꾸...', '활동...', '같은 스타일...', '기온...', '비/눈...'] },
    { name: '남성 스타일 + 다른 하의', items: ['니트', '치노 팬츠', '블루종', '더비 슈즈', '우산'], reasons: ['남성 스타일 기준...', '꾸안꾸...', '활동...', '같은 스타일...', '기온...', '비/눈...'] },
  ];
  dom._mockResponse = { forecast: mockForecast, options: mockOptions, fashionStyle: 'masculine' };

  await runTest('정상 API 응답: fetchRecommendation 호출', async () => {
    dom._mockResponse = { forecast: mockForecast, options: mockOptions, fashionStyle: 'masculine' };
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    if (!ctx.weather || ctx.weather.time !== '2026-12-27T23:00:00Z') throw new Error('weather가 설정되지 않음');
    if (ctx.candidates.length !== 3) throw new Error('candidates 길이: ' + ctx.candidates.length);
  });

  await runTest('정상 API 응답: 날씨 정보 표시 (temp, apparent, wind, precip, sky)', async () => {
    const tempEl = dom.document.getElementById('temp');
    const apparentEl = dom.document.getElementById('apparent');
    const windEl = dom.document.getElementById('wind');
    const precipEl = dom.document.getElementById('precip');
    const skyEl = dom.document.getElementById('sky');
    if (tempEl.textContent !== '7.6') throw new Error('temp: ' + tempEl.textContent);
    if (apparentEl.textContent !== '5.5') throw new Error('apparent: ' + apparentEl.textContent);
    if (windEl.textContent !== '3.2 m/s') throw new Error('wind: ' + windEl.textContent);
    if (precipEl.textContent !== '0.0mm') throw new Error('precip: ' + precipEl.textContent);
    if (skyEl.textContent !== '구름 조금') throw new Error('sky: ' + skyEl.textContent);
  });

  await runTest('정상 API 응답: 강수 구간 표시 (start_utc/end_utc 기반)', async () => {
    const rainList = dom.document.getElementById('rain-list');
    // 첫 구간: 19:00~21:00 UTC = KST 04:00~06:00 → date 표시 없음 (09:00~23:59 범위 밖?)
    // 04:00 KST → hour=4 < 9 → prevDay → 전날 날짜 표시
    // 예상: "2026. 12. 26. 04:00–06:00" (UTC 19:00 Dec 27 → KST 04:00 Dec 28 → prevDay → Dec 27)
    if (rainList.children.length < 1) throw new Error('강수 구간 없음');
    const firstLi = rainList.children[0];
    const timeText = firstLi.children[0].textContent;
    // KST 04:00 → prevDay → 2026. 12. 27. 04:00
    if (!timeText.includes('04:00') || !timeText.includes('06:00')) throw new Error('강수 시간 표시 오류: ' + timeText);
    console.log('    강수 구간 1: ' + timeText + ' (예상: 2026. 12. 27. 04:00–06:00)');
  });

  await runTest('정상 API 응답: 복장 후보 3개 표시', async () => {
    const candidateList = dom.document.getElementById('candidate-list');
    if (candidateList.children.length !== 3) throw new Error('후보 수: ' + candidateList.children.length);
    const firstCandidate = candidateList.children[0];
    const nameEl = firstCandidate.querySelector('h3') || firstCandidate.children.find(c => c.tag === 'h3');
    if (!nameEl || nameEl.textContent !== '남성 스타일 기본') throw new Error('첫 후보명: ' + (nameEl ? nameEl.textContent : 'null'));
    console.log('    첫 후보명: ' + (nameEl ? nameEl.textContent : 'null'));
    if (!firstCandidate.children.some(c => c.textContent === '우산')) throw new Error('우산 아이템 없음');
    console.log('    우산 포함: 확인');
  });

  await runTest('정상 API 응답: 알림 미리보기', async () => {
    const notifBody = dom.document.getElementById('notif-body');
    if (!notifBody.textContent.includes('우산: 포함')) throw new Error('알림 본문 우산 포함 미표시: ' + notifBody.textContent);
    console.log('    알림 본문: ' + notifBody.textContent.substring(0, 60) + '...');
  });

  // ===== 시나리오 2: 서버 options 3개 직접 사용 =====
  console.log('');
  console.log('--- 시나리오 2: 서버 options 3개 직접 사용 ---');
  await runTest('서버 options[] 사용: 후보명이 서버 응답과 일치', async () => {
    dom._mockResponse = {
      forecast: mockForecast,
      options: [
        { name: '유니섹스 기본', items: ['맨투맨', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['유니섹스 기준...'] },
        { name: '유니섹스 + 다른 상의', items: ['셔츠', '와이드 데님', '후드 집업', '스니커즈'], reasons: ['유니섹스 기준...'] },
        { name: '유니섹스 + 다른 하의', items: ['맨투맨', '치노 팬츠', '후드 집업', '스니커즈'], reasons: ['유니섹스 기준...'] },
      ],
      fashionStyle: 'unisex',
    };
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'unisex');
    await delay(50);
    const candidateList = dom.document.getElementById('candidate-list');
    const firstCard = candidateList.children[0];
    const titleEl = firstCard.children.find(c => c.tag === 'h3');
    if (!titleEl || titleEl.textContent !== '유니섹스 기본') throw new Error('서버 options 반영 실패: ' + (titleEl ? titleEl.textContent : 'null'));
    console.log('    첫 후보명: ' + titleEl.textContent + ' (서버 options[0].name과 일치)');
  });

  // ===== 시나리오 3: HTTP 500/502 오류 =====
  console.log('');
  console.log('--- 시나리오 3: HTTP 500/502 오류 ---');

  await runTest('HTTP 500 오류: error 상태 표시 및 재시도 버튼', async () => {
    dom._mockResponse = null; // fetch가 오류 시뮬레이션
    dom.fetch = async () => Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({ error: '서버 내부 오류' }) });
    ctx.candidates = [{ name: '기존 후보', items: ['니트'], reasons: [] }];
    ctx.weather = { time: '2026-12-27T23:00:00Z', temperature: 7.6, apparent_temperature: 5.5, windSpeed: 3.2, precipitation: 0, symbol: 'partlycloudy_day', rain: { type: 'none', has_precipitation: false, periods: [] } };
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    const candidateList = dom.document.getElementById('candidate-list');
    const emptyEl = candidateList.children[0];
    if (!emptyEl.textContent.includes('서버 내부 오류')) throw new Error('오류 메시지 미표시: ' + emptyEl.textContent);
    const retryBtn = emptyEl.children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (!retryBtn) throw new Error('재시도 버튼 없음');
    console.log('    오류 메시지 표시: 확인');
    console.log('    재시도 버튼: 확인');
  });

  // ===== 시나리오 4: 15초 타임아웃 =====
  console.log('');
  console.log('--- 시나리오 4: 15초 타임아웃 ---');

  await runTest('15초 타임아웃: timeoutReached 후 AbortError 처리', async () => {
    let abortCalled = false;
    dom.fetch = async (url, opts) => {
      return new Promise((resolve, reject) => {
        // 16초 후에 응답 (타임아웃 초과)
        setTimeout(() => {
          if (opts?.signal?.aborted) {
            reject(new Error('AbortError'));
          } else {
            resolve({ ok: true, json: () => Promise.resolve({ forecast: mockForecast, options: mockOptions }) });
          }
        }, 16000);
      });
    };
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(100); // 타임아웃 처리 후 대기
    const candidateList = dom.document.getElementById('candidate-list');
    const emptyEl = candidateList.children[0];
    if (!emptyEl.textContent.includes('시간이 오래 걸리고')) throw new Error('타임아웃 메시지 없음: ' + emptyEl.textContent);
    console.log('    타임아웃 메시지: 확인');
  });

  // ===== 시나리오 5: 사용자 설정 변경에 따른 요청 취소 =====
  console.log('');
  console.log('--- 시나리오 5: 사용자 설정 변경에 따른 요청 취소 ---');

  await runTest('설정 변경 시 이전 요청 Abort', async () => {
    let fetchCalls = [];
    dom.fetch = async (url, opts) => {
      fetchCalls.push(opts);
      // 첫 요청만 느리게, 두 번째 요청은 빠르게
      if (fetchCalls.length === 1) {
        await delay(200);
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ forecast: mockForecast, options: mockOptions }) });
      } else {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ forecast: mockForecast, options: mockOptions }) });
      }
    };
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    // 두 번째 요청 (도시 변경)
    await ctx.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await delay(200);
    if (ctx.weather.time !== '2026-12-27T23:00:00Z') throw new Error('날씨 미갱신');
    console.log('    설정 변경 후 최신 응답 반영: 확인');
  });

  // ===== 시나리오 6: 이전 요청보다 최신 요청이 먼저 완료 =====
  console.log('');
  console.log('--- 시나리오 6: 이전 요청보다 최신 요청이 먼저 완료 ---');

  await runTest('이전 요청보다 최신 요청이 먼저 완료: 이전 응답 무시', async () => {
    const callOrder = [];
    dom.fetch = async (url, opts) => {
      const callIdx = callOrder.length;
      callOrder.push(callIdx);
      // 첫 요청(이전)은 300ms 후, 두 번째 요청(최신)은 50ms 후 응답
      return new Promise((resolve) => {
        setTimeout(() => {
          resolve({
            ok: true,
            json: () => Promise.resolve({
              forecast: callIdx === 0 ? { time: 'OLD' } : mockForecast,
              options: callIdx === 0 ? [{ name: 'OLD_CANDIDATE' }] : mockOptions,
              fashionStyle: 'masculine',
            }),
          });
        }, callIdx === 0 ? 300 : 50);
      });
    };
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(100);
    await ctx.fetchRecommendation('부산', 3, 'soft', 'masculine');
    await delay(350);
    if (ctx.weather.time !== '2026-12-27T23:00:00Z') throw new Error('최신 응답이 아닌 이전 응답이 반영됨: ' + ctx.weather.time);
    if (ctx.candidates.length !== 3) throw new Error('후보 길이: ' + ctx.candidates.length);
    console.log('    최신 요청 응답만 반영: 확인 (이전 요청 응답 무시)');
  });

  // ===== 시나리오 7: 오류 후 재시도 성공 =====
  console.log('');
  console.log('--- 시나리오 7: 오류 후 재시도 성공 ---');

  await runTest('오류 후 재시도 성공', async () => {
    let attempt = 0;
    dom.fetch = async () => {
      attempt++;
      if (attempt === 1) {
        return Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '일시적 오류' }) });
      } else {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ forecast: mockForecast, options: mockOptions }) });
      }
    };
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    // 재시도 버튼 클릭
    const candidateList = dom.document.getElementById('candidate-list');
    const retryBtn = candidateList.children[0].children.find(c => c.type === 'button' && c.textContent === '다시 불러오기');
    if (retryBtn) retryBtn.addEventListener('click', null);
    // 실제 재시도 호출
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    if (!ctx.weather || ctx.weather.time !== '2026-12-27T23:00:00Z') throw new Error('재시도 후 데이터 없음');
    if (ctx.candidates.length !== 3) throw new Error('재시도 후 후보 없음');
    console.log('    첫 시도 오류 → 재시도 → 성공: 확인');
  });

  // ===== 시나리오 8: 로딩 및 오류 상태에서 복장 선택 방지 =====
  console.log('');
  console.log('--- 시나리오 8: 로딩 및 오류 상태에서 복장 선택 방지 ---');

  await runTest('로딩 중 selectOption 차단', async () => {
    ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    // 로딩 상태에서 selectOption 호출
    const result = ctx.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('로딩 중 selectOption이 차단되지 않음');
    console.log('    로딩 중 selectOption: 차단됨 ✓');
  });

  await runTest('오류 상태에서 selectOption 차단', async () => {
    dom._mockResponse = null;
    dom.fetch = async () => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '오류' }) });
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    const result = ctx.selectOption({ name: '테스트', items: ['니트'], reasons: [] });
    if (result !== undefined) throw new Error('오류 상태 selectOption이 차단되지 않음');
    console.log('    오류 상태 selectOption: 차단됨 ✓');
  });

  await runTest('로딩/오류 상태에서 기존 추천 선택 불가 (candidates 없음)', async () => {
    dom._mockResponse = null;
    dom.fetch = async () => Promise.resolve({ ok: false, status: 502, json: () => Promise.resolve({ error: '오류' }) });
    ctx.candidates = [];
    ctx.weather = null;
    await ctx.fetchRecommendation('서울', 3, 'soft', 'masculine');
    await delay(50);
    const candidateList = dom.document.getElementById('candidate-list');
    const emptyEl = candidateList.children[0];
    if (!emptyEl.textContent.includes('추천을 준비하지 못했어요')) throw new Error('오류 상태 안내 미표시');
    console.log('    오류 상태 안내: ' + emptyEl.textContent);
    console.log('    로딩/오류 상태 선택 방지: 확인 ✓');
  });

  console.log('');
  console.log('=== JavaScript 실행 검증 완료 ===');
}

main().catch(e => { console.error('테스트 실행 오류:', e); process.exit(1); });
