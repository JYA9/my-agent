const vm = require('vm');
const fs = require('fs');

// 요소가 VM 컨텍스트에서도 접근 가능하도록 전역 객체로 관리
const G = {
  elements: {},
  makeElement(tag, id) {
    const e = {
      id: id || 'el-' + Math.random().toString(36).slice(2, 6),
      textContent: '', className: '', style: {}, type: '', value: '',
      hidden: false, children: [], _listeners: {},
      tagName: tag.toUpperCase(),
      classList: { _classes: [], add(cls) { if (!this.classList._classes.includes(cls)) this.classList._classes.push(cls); }, remove(cls) { this.classList._classes = this.classList._classes.filter(c => c !== cls); }, contains(cls) { return this.classList._classes.includes(cls); } },
      append(...c) { c.forEach(child => this.appendChild(child)); return this; },
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren(...c) { this.children = c.filter(x => x); },
      addEventListener(evt, fn) { this._listeners[evt] = fn; },
      querySelector(sel) { return null; },
      querySelectorAll(sel) { return []; },
    };
    // classList 초기화
    e.classList._classes = e.className ? e.className.split(' ') : [];
    return e;
  },
  el(id) {
    if (!G.elements[id]) {
      G.elements[id] = G.makeElement('div', id);
    }
    return G.elements[id];
  },
};

const mockFetch = { fn: null, calls: [] };

const rawSandbox = {
  console, Date, Array, Object, String, Number, Math, JSON, Map, parseInt,
  setTimeout, clearTimeout,
  G, el: G.el,
  AbortController: class AC {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; }
  },
  document: {
    createElement(tag) {
      return G.makeElement(tag, 'el-' + Math.random().toString(36).slice(2, 6));
    },
    getElementById(id) { return G.el(id); },
    querySelector(sel) { return null; },
    querySelectorAll(sel) { return []; },
  },
  window: { document: {} },
  localStorage: { _data: {}, getItem(k) { return this._data[k] || null; }, setItem(k, v) { this._data[k] = String(v); } },
  fetch: function(url, opts) {
    mockFetch.calls.push({ url, opts: opts || {} });
    if (mockFetch.fn) return mockFetch.fn(url, opts);
    return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found' }) });
  },
};

async function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  // 모의 fetch 설정 (스크립트 실행 전)
  mockFetch.fn = () => {
    console.log('[MOCK FETCH] 호출됨');
    return Promise.resolve({
      ok: true,
      json: () => {
        console.log('[MOCK JSON] 호출됨');
        return Promise.resolve({
          forecast: { time: '2026-12-27T23:00:00Z', temperature: 7.6, apparent_temperature: 5.5, windSpeed: 3.2, precipitation: 0, symbol: 'partlycloudy_day', rain: { type: 'none', has_precipitation: false, periods: [], provided_1h: { amount_mm: 0, symbol: 'partlycloudy_day', type: 'none', intensity: 'none', provided: true } } },
          options: [
            { name: '남성 스타일 기본', items: ['니트', '스트레이트 슬랙스', '더비 슈즈'], reasons: ['남성 스타일 기준 직선적이고 구조적인 실루엣을 참고했어요', '꾸안꾸에 맞춰 색과 조합을 차분하게 맞췄어요', '활동에 맞춰 편한 바지와 신발을 골랐어요', '지금은 겉옷이 필요하지 않아요'] },
            { name: '남성 스타일 + 다른 상의', items: ['폴로 셔츠', '스트레이트 슬랙스', '더비 슈즈'], reasons: ['남성 스타일 기준 직선적이고 구조적인 실루엣을 참고했어요', '꾸안꾸에 맞춰 색과 조합을 차분하게 맞췄어요', '활동에 맞춰 편한 바지와 신발을 골랐어요', '같은 스타일에서 상의만 바꾼 구성이에요', '지금은 겉옷이 필요하지 않아요'] },
            { name: '남성 스타일 + 다른 하의', items: ['니트', '데님 팬츠', '더비 슈즈'], reasons: ['남성 스타일 기준 직선적이고 구조적인 실루엣을 참고했어요', '꾸안꾸에 맞춰 색과 조합을 차분하게 맞췄어요', '활동에 맞춰 편한 바지와 신발을 골랐어요', '같은 스타일에서 하의만 바꾼 구성이에요', '지금은 겉옷이 필요하지 않아요'] }
          ],
          fashionStyle: 'masculine',
        });
      },
    });
  };

  // 2. 스크립트 VM 컨텍스트에서 실행
  const sandbox = vm.createContext(rawSandbox);
  const scriptCode = fs.readFileSync('./app/index.html', 'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
  vm.runInContext(scriptCode, sandbox);
  console.log('스크립트 실행 완료');

  // 3. fetchRecommendation 호출
  console.log('1. fetchRecommendation 호출...');
  const result = sandbox.fetchRecommendation('서울', 3, 'soft', 'masculine');
  console.log('   반환값 타입:', typeof result, result && typeof result.then === 'function' ? 'Promise' : '기타');
  console.log('   mockFetch.calls 길이:', mockFetch.calls.length);

  // 4. Promise가 해결될 때까지 대기
  if (result && typeof result.then === 'function') {
    await result;
    console.log('   Promise resolved 완료');
  } else {
    console.log('   결과가 Promise가 아님 - 100ms 대기');
    await wait(100);
  }

  console.log('2. 결과 확인:');
  console.log('   mockFetch.calls:', mockFetch.calls.length);
  console.log('   mockFetch.calls[0]:', JSON.stringify(mockFetch.calls[0]));

  // DOM 확인
  console.log('3. DOM 확인:');
  const t = G.el('temp');
  const a = G.el('apparent');
  const w = G.el('wind');
  const p = G.el('precip');
  const s = G.el('sky');
  console.log('   temp.textContent:', t.textContent);
  console.log('   apparent.textContent:', a.textContent);
  console.log('   wind.textContent:', w.textContent);
  console.log('   precip.textContent:', p.textContent);
  console.log('   sky.textContent:', s.textContent);

  // candidate-list 확인 (복장 후보)
  console.log('4. 복장 후보 확인:');
  const list = G.el('candidate-list');
  console.log('   candidate-list.children.length:', list.children.length);
  if (list.children.length > 0) {
    const firstCard = list.children[0];
    // card 구조: [top, label, items, reasons, button]
    // top 구조: [num, title] - title이 candidate.name을 가진 h3
    const top = firstCard.children[0];
    const title = top ? top.children[1] : null;
    const firstCandidateName = title ? title.textContent : '';
    console.log('   첫 카드 복장 이름:', firstCandidateName);
    console.log('   첫 카드 텍스트(일부):', firstCard.children.map(c => c.textContent || '').join(', '));
  }

  // notif-body 확인
  console.log('5. 알림 미리보기 확인:');
  const nb = G.el('notif-body');
  console.log('   notif-body.textContent:', nb.textContent ? nb.textContent.substring(0, 100) + '...' : '(빈 문자열)');

  // 종합 판정 (DOM과 fetch 호출 기준)
  const domOk = t.textContent === '7.6' && a.textContent === '5.5'
    && w.textContent === '3.2 m/s' && p.textContent === '0.0mm' && s.textContent === '구름 조금';
  const firstCard = list.children[0];
  const top = firstCard ? firstCard.children[0] : null;
  const title = top ? top.children[1] : null;
  const firstCandidateName = title ? title.textContent : '';
  const candidatesDomOk = list.children.length >= 1 && firstCandidateName.includes('남성 스타일 기본');
  const notifOk = nb.textContent && nb.textContent.includes('우산');
  const fetchOk = mockFetch.calls.length > 0 && mockFetch.calls[0].opts?.body;
  const allOk = domOk && candidatesDomOk && notifOk && fetchOk;

  console.log('');
  console.log('6. 종합 판정 (DOM + fetch 호출 기준):');
  console.log('   날씨 DOM OK:', domOk);
  console.log('   복장 후보 DOM OK:', candidatesDomOk);
  console.log('   알림 미리보기 OK:', notifOk);
  console.log('   fetch 호출 OK:', fetchOk);
  console.log('   전체:', allOk ? 'PASS' : 'FAIL');

  if (!allOk) {
    process.exit(1);
  }
}

main().catch(e => {
  console.error('테스트 오류:', e);
  process.exit(1);
});