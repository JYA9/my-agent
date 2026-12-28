const vm = require('vm');
const fs = require('fs');

// 간소화된 모의 환경
const el = (id) => {
  const store = {};
  return {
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
};

const elementStore = {};
const getElementById = (id) => {
  if (!elementStore[id]) {
    elementStore[id] = el(id);
  }
  return elementStore[id];
};

const mockFetch = { fn: null, calls: [] };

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
      const e = el('el-' + tag + '-' + Math.random().toString(36).slice(2, 6));
      e.tagName = tag.toUpperCase();
      return e;
    },
    getElementById,
    querySelector() { return null; },
    querySelectorAll() { return []; },
  },
  window: { document: {} },
  localStorage: {
    _data: {},
    getItem(k) { return this._data[k] || null; },
    setItem(k, v) { this._data[k] = String(v); },
  },
  fetch: function(url, opts) {
    mockFetch.calls.push({ url, opts: opts || {} });
    if (mockFetch.fn) {
      return mockFetch.fn(url, opts);
    }
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
  },
};

const scriptCode = fs.readFileSync('./app/index.html', 'utf8')
  .replace(/<script>([\s\S]*?)<\/script>/, '$1');

console.log('스크립트 실행 전 fetch 함수:', typeof sandbox.fetch);
console.log('스크립트 실행 전 mockFetch.fn:', mockFetch.fn);

vm.createContext(sandbox);
try {
  vm.runInContext(scriptCode, sandbox);
  console.log('스크립트 실행 완료');
} catch (e) {
  console.log('스크립트 실행 오류:', e.message);
}

console.log('스크립트 실행 후 mockFetch.calls:', mockFetch.calls.length);
console.log('스크립트 실행 후 fetch 함수:', typeof sandbox.fetch);

// 스크립트에서 fetchRecommendation이 설정되었는지 확인
console.log('fetchRecommendation 존재:', typeof sandbox.fetchRecommendation);
console.log('설정 값:', JSON.stringify({
  city: sandbox.cityInput?.value,
  activity: sandbox.activityInput?.value,
  dress: sandbox.dressInput?.value,
  fashion: sandbox.fashionInput?.value,
}));

// 테스트: fetchRecommendation 호출
if (typeof sandbox.fetchRecommendation === 'function') {
  mockFetch.fn = async (url, opts) => {
    console.log('[MOCK] fetch 호출됨, opts.body:', opts.body);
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
            ],
          },
          recommend_window_hours: 16,
          normalize_window_hours: 24,
        },
        options: [
          { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '블루종', '더비 슈즈', '우산'], reasons: ['r1', 'r2', 'r3', 'r4', 'r5'] },
        ],
        fashionStyle: 'masculine',
      }),
    };
  };

  console.log('\n--- fetchRecommendation 호출 테스트 ---');
  sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine')
    .then(() => {
      console.log('fetchRecommendation Promise resolved');
      console.log('weather:', JSON.stringify(sandbox.weather));
      console.log('candidates:', sandbox.candidates ? sandbox.candidates.length : 'null');
      console.log('loading:', sandbox.loading);
      console.log('tempEl textContent:', getElementById('temp').textContent);
      console.log('candidate-list children:', getElementById('candidate-list').children.length);
    })
    .catch(e => {
      console.log('fetchRecommendation Promise rejected:', e.message);
    });
} else {
  console.log('fetchRecommendation 함수 없음!');
}
