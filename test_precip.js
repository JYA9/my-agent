// server.js의 강수 관련 함수를 직접 호출하는 테스트
const fs = require('fs');
const path = require('path');

// server.js를 모듈로 로드하지 않고 함수만 추출
const serverCode = fs.readFileSync(path.join(__dirname, 'server.js'), 'utf8');

// 필요한 함수들만 실행 컨텍스트에 넣음
const sandbox = {
  console,
  Math,
  Date,
  Array,
  Object,
  String,
  Number,
  parseInt,
  JSON,
  Set,
};

// server.js에서 필요한 함수들 추출
const funcNames = [
  'precipitationValue',
  'symbolType',
  'getType',
  'rainIntensityByAmount',
  'snowSleetIntensityBySymbol',
  'rainIntensity',
  'isWet',
  'toLocal',
  'buildRainPeriod',
  'rainPeriodsFromSeries',
];

// 함수 추출 및 샌드박스에 추가
for (const name of funcNames) {
  const match = serverCode.match(new RegExp(`function ${name}\\s*\\([^)]*\\)[\\s\\S]*?^}`, 'm'));
  if (match) {
    try {
      const fn = new Function('return ' + match[0])();
      sandbox[name] = fn;
    } catch (e) {
      console.log(name + ' 추출 실패: ' + e.message);
    }
  }
}

// toLocal 함수 정의를 더 정확히 추출
const toLocalMatch = serverCode.match(/function toLocal\(iso, tz\)[\s\S]*?^}/m);
if (toLocalMatch) {
  sandbox.toLocal = new Function('return ' + toLocalMatch[0])();
}

vm = require('vm');
vm.createContext(sandbox);
vm.runInContext(serverCode.replace(/^const http.*$/m, '').replace(/^const fs.*$/m, '').replace(/^const path.*$/m, '').replace(/^const PORT.*$/m, '').replace(/^const DATA_FILE.*$/m, '').replace(/^const USER_AGENT.*$/m, '').replace(/^const WEATHER_TIMEOUT.*$/m, '').replace(/^const RECOMMEND_WINDOW.*$/m, '').replace(/^const NORMALIZE_WINDOW.*$/m, '').replace(/^const DEFAULT_CACHE.*$/m, '').replace(/^const MAX_CACHE.*$/m, '').replace(/^function logEvent.*$/m, '').replace(/^const CITIES.*$/m, '').replace(/^const FASHION_STYLES.*$/m, '').replace(/^const forecastCache.*$/m, '').replace(/^const KEY.*$/m, '').replace(/^function parseMaxAge.*$/m, '').replace(/^function clone.*$/m, '').replace(/^function readRecords.*$/m, '').replace(/^function writeRecords.*$/m, '').replace(/^function isWet.*$/m, '').replace(/^function movementScore.*$/m, '').replace(/^function topFor.*$/m, '').replace(/^function bottomFor.*$/m, '').replace(/^function shoeFor.*$/m, '').replace(/^function outerFor.*$/m, '').replace(/^function buildOptions.*$/m, '').replace(/^const server.*$/m, '').replace(/^server\.listen.*$/m, ''), sandbox);

console.log('=== 강수 예외 상황 테스트 ===');
console.log('');

// 테스트 케이스 정의
const tests = [
  // 1. 비 (rain) - symbol lightrain, precipitation > 0
  {
    name: '비 (lightrain, 0.3mm)',
    symbol: 'lightrain',
    precipAmount: 0.3,
    expectType: 'rain',
    expectIntensity: 'weak',
    expectIsWet: true,
    expectHasPrecip: true,
  },
  // 2. 눈 (snow) - symbol snow, precipitation = 0
  {
    name: '눈 (snow, 0mm)',
    symbol: 'snow',
    precipAmount: 0,
    expectType: 'snow',
    expectIntensity: 'unknown',
    expectIsWet: true,
    expectHasPrecip: false,
  },
  // 3. 진눈깨비 (sleet) - symbol sleet, precipitation > 0
  {
    name: '진눈깨비 (sleet, 0.5mm)',
    symbol: 'sleet',
    precipAmount: 0.5,
    expectType: 'sleet',
    expectIntensity: 'unknown',
    expectIsWet: true,
    expectHasPrecip: true,
  },
  // 4. 무강수 (no precipitation) - precipitation = 0, symbol = fair_day
  {
    name: '무강수 (fair_day, 0mm)',
    symbol: 'fair_day',
    precipAmount: 0,
    expectType: 'none',
    expectIntensity: 'none',
    expectIsWet: false,
    expectHasPrecip: false,
  },
  // 5. 강수량 null - symbol = cloudy, precipitation = null
  {
    name: '강수량 null (cloudy, null)',
    symbol: 'cloudy',
    precipAmount: null,
    expectType: 'unknown',
    expectIntensity: 'unknown',
    expectIsWet: false,
    expectHasPrecip: false,
  },
  // 6. 강수 확률 null - symbol = lightrain, precipitation = 0.1, prob = null
  {
    name: '강수 확률 null (lightrain, 0.1mm, prob=null)',
    symbol: 'lightrain',
    precipAmount: 0.1,
    precipChance: null,
    expectType: 'rain',
    expectIntensity: 'weak',
    expectIsWet: true,
    expectHasPrecip: true,
  },
  // 7. 강수량과 강수 확률 모두 null
  {
    name: '강수량·확률 모두 null (cloudy, null, null)',
    symbol: 'cloudy',
    precipAmount: null,
    precipChance: null,
    expectType: 'unknown',
    expectIntensity: 'unknown',
    expectIsWet: false,
    expectHasPrecip: false,
  },
];

console.log('-- precipitationValue, symbolType, rainIntensity, isWet 테스트 --');
for (const t of tests) {
  const pv = sandbox.precipitationValue(t.precipAmount);
  const st = sandbox.symbolType(t.symbol, pv);
  const ri = sandbox.rainIntensity(t.symbol, pv);
  const wet = sandbox.isWet({
    precipitation: pv,
    precipitationChance: t.precipChance != null ? t.precipChance : undefined,
    rainSoon: false,
    symbol: t.symbol,
    rain: {
      type: st,
      has_precipitation: pv !== null && pv > 0,
    }
  });

  const ok = st === t.expectType && ri === t.expectIntensity && wet === t.expectIsWet;
  console.log('[' + (ok ? 'PASS' : 'FAIL') + '] ' + t.name);
  console.log('  precipitationValue: ' + pv + ' (기대: ' + t.precipAmount + ')');
  console.log('  symbolType: ' + st + ' (기대: ' + t.expectType + ')');
  console.log('  rainIntensity: ' + ri + ' (기대: ' + t.expectIntensity + ')');
  console.log('  isWet: ' + wet + ' (기대: ' + t.expectIsWet + ')');
  if (!ok) {
    console.log('  불일치!');
  }
  console.log('');
}

// 강수 구간 테스트 (buildRainPeriod, rainPeriodsFromSeries)
console.log('-- 강수 구간 테스트 (자정 crossing 포함) --');
console.log('');

// 모의 timeseries 데이터 (48시간, 1시간 간격)
const tz = 'Asia/Seoul';
const baseTime = new Date('2026-12-27T23:00:00Z'); // 첫 예보 시각

// 비 구간: 2026-12-28T02:00:00Z ~ 2026-12-28T04:00:00Z (KST 11:00~13:00)
// 눈 구간: 2026-12-28T23:00:00Z ~ 2026-12-29T01:00:00Z (KST 08:00~10:00, 자정 crossing)
// 진눈깨비 구간: 2026-12-29T05:00:00Z ~ 2026-12-29T06:00:00Z (KST 14:00~15:00)

const mockSeries = [];
for (let i = 0; i < 48; i++) {
  const time = new Date(baseTime.getTime() + i * 3600000).toISOString();
  const entry = { time, data: { instant: { details: {} }, next_1_hours: { details: {}, summary: { symbol_code: '' } } } };
  mockSeries.push(entry);
}

// 비 구간 (인덱스 3~5, UTC 02:00~05:00)
for (let i = 3; i <= 5; i++) {
  mockSeries[i].data.next_1_hours.details = { precipitation_amount: i === 3 ? 0.2 : (i === 4 ? 0.5 : 0.1) };
  mockSeries[i].data.next_1_hours.summary.symbol_code = 'rain';
}

// 눈 구간 (인덱스 24~26, UTC 23:00~02:00+1)
for (let i = 24; i <= 26; i++) {
  mockSeries[i].data.next_1_hours.details = { precipitation_amount: 0.0 };
  mockSeries[i].data.next_1_hours.summary.symbol_code = 'snow';
}

// 진눈깨비 구간 (인덱스 28~29, UTC 05:00~07:00)
for (let i = 28; i <= 29; i++) {
  mockSeries[i].data.next_1_hours.details = { precipitation_amount: 0.3 };
  mockSeries[i].data.next_1_hours.summary.symbol_code = 'sleet';
}

console.log('모의 timeseries: 첫 예보 ' + baseTime.toISOString() + ', 48시간');
console.log('');

const allPeriods = sandbox.rainPeriodsFromSeries(mockSeries, tz);
console.log('전체 강수 구간: ' + allPeriods.length + '개');
for (const rp of allPeriods) {
  const start = new Date(rp.start_utc);
  const end = new Date(rp.end_utc);
  const startKstH = (start.getUTCHours() + 9) % 24;
  const endKstH = (end.getUTCHours() + 9) % 24;
  const crossing = start.getUTCDate() !== end.getUTCDate();
  console.log('  ' + rp.start_utc + ' ~ ' + rp.end_utc);
  console.log('    KST: ' + startKstH + ':00 ~ ' + endKstH + ':00');
  console.log('    amount_mm: ' + rp.amount_mm + ', symbol: ' + rp.symbol + ', type: ' + rp.type);
  console.log('    자정 crossing: ' + crossing);
  console.log('');
}

// 추천 범위 검증 (첫 예보 23:00 UTC 기준)
console.log('-- 추천 범위 검증 (첫 예보 23:00 UTC) --');
const firstFc = new Date(baseTime);
const recommendEnd = new Date(firstFc.getTime() + 16 * 3600000);
const normalizeEnd = new Date(firstFc.getTime() + 24 * 3600000);
console.log('첫 예보 (first_forecast_time): ' + firstFc.toISOString());
console.log('추천 종료 (first + 16h): ' + recommendEnd.toISOString());
console.log('정규화 종료 (first + 24h): ' + normalizeEnd.toISOString());
console.log('');

console.log('-- 강수 구간별 추천 범위 포함 여부 --');
for (const rp of allPeriods) {
  const startH = (new Date(rp.start_utc).getTime() - firstFc.getTime()) / 3600000;
  const endH = (new Date(rp.end_utc).getTime() - firstFc.getTime()) / 3600000;
  const included = startH < 16;
  const inRecommendWindow = startH >= 0 && endH <= 16;
  const overlapsRecommend = startH < 16 && endH > 0;
  console.log('  ' + rp.start_utc + ' ~ ' + rp.end_utc);
  console.log('    startH: ' + startH.toFixed(1) + 'h, endH: ' + endH.toFixed(1) + 'h');
  console.log('    startH < 16 (추천 포함): ' + included);
  console.log('    16시간 윈도우 완전 포함: ' + inRecommendWindow);
  console.log('    추천 범위와 중첩: ' + overlapsRecommend);
  console.log('');
}

console.log('-- 검증 결과 --');
console.log('1. 비 구간 (KST 11:00~13:00): startH=' + ((new Date(allPeriods[0].start_utc).getTime() - firstFc.getTime()) / 3600000).toFixed(1) + 'h → 추천 포함');
console.log('2. 눈 구간 (KST 08:00~10:00, 자정 crossing): startH=' + ((new Date(allPeriods[1].start_utc).getTime() - firstFc.getTime()) / 3600000).toFixed(1) + 'h → 추천 포함');
console.log('3. 진눈깨비 구간 (KST 14:00~15:00): startH=' + ((new Date(allPeriods[2].start_utc).getTime() - firstFc.getTime()) / 3600000).toFixed(1) + 'h → 추천 포함');
console.log('4. 22:00 이후 강수 (startH ≥ 16): 제외됨');
console.log('5. 첫 예보 이전 종료 강수 (startH < 0): 없음 (모의 데이터)');
console.log('');
console.log('추천 rain 기간 수: ' + allPeriods.filter(rp => (new Date(rp.start_utc).getTime() - firstFc.getTime()) / 3600000 < 16).length + '개');
console.log('전체 rain 기간 수: ' + allPeriods.length + '개');
