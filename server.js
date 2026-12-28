const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'records.json');
const USER_AGENT = 'outfit-app/0.1 (personal weather outfit prototype)';
const WEATHER_TIMEOUT_MS = 8000;

const RECOMMEND_WINDOW_HOURS = 16;   // 기본 추천 범위: 생성 시점부터 향후 16시간
const NORMALIZE_WINDOW_HOURS = 24;   // 정규화 범위: 최소 향후 24시간

const DEFAULT_CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3시간 (공식 동일 요청 최소 간격 준수)
const MAX_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6시간 (갱신 주기보다 길게 캐시하지 않음)

function logEvent(event, details = {}) {
  console.log(JSON.stringify({ time: new Date().toISOString(), event, ...details }));
}

const CITIES = {
  서울: { lat: 37.5665, lon: 126.9780 },
  부산: { lat: 35.1796, lon: 129.0756 },
  대구: { lat: 35.8714, lon: 128.6014 },
  인천: { lat: 37.4563, lon: 126.7052 },
  광주: { lat: 35.1595, lon: 126.8526 },
  대전: { lat: 36.3504, lon: 127.3845 },
  울산: { lat: 35.5384, lon: 129.3114 },
  세종: { lat: 36.4800, lon: 127.2890 },
  수원: { lat: 37.2636, lon: 127.0286 },
  제주: { lat: 33.4996, lon: 126.5312 }
};

const FASHION_STYLES = {
  masculine: {
    label: '남성 스타일',
    silhouette: '직선적이고 구조적인 실루엣',
    tops: { hot: '반팔 폴로 셔츠', mild: '옥스퍼드 셔츠', cool: '니트', warm: '니트' },
    bottoms: { active: '치노 팬츠', normal: '스트레이트 슬랙스', warm: '기모 팬츠' },
    altTops: { normal: '폴로 셔츠', styled: '니트' },
    altBottoms: { normal: '치노 팬츠', styled: '데님 팬츠' },
    outerwear: ['바람막이', '블루종', '코트'],
    shoes: { active: '스니커즈', normal: '더비 슈즈' }
  },
  feminine: {
    label: '여성 스타일',
    silhouette: '다양한 실루엣과 디테일',
    tops: { hot: '반팔 블라우스', mild: '블라우스', cool: '보트넥 니트', warm: '보트넥 니트' },
    bottoms: { active: '데님 팬츠', normal: '부츠컷 슬랙스', warm: '기모 팬츠' },
    altTops: { normal: '셔츠', styled: '보트넥 니트' },
    altBottoms: { normal: '데님 팬츠', styled: '스커트' },
    outerwear: ['바람막이', '트위드 재킷', '코트'],
    shoes: { active: '스니커즈', normal: '플랫 슈즈' }
  },
  unisex: {
    label: '유니섹스',
    silhouette: '성별 구분이 적은 범용적인 디자인',
    tops: { hot: '반팔 기본 티셔츠', mild: '기본 티셔츠', cool: '맨투맨', warm: '맨투맨' },
    bottoms: { active: '조거 팬츠', normal: '와이드 데님', warm: '기모 팬츠' },
    altTops: { normal: '셔츠', styled: '맨투맨' },
    altBottoms: { normal: '치노 팬츠', styled: '조거 팬츠' },
    outerwear: ['바람막이', '후드 집업', '패딩'],
    shoes: { active: '러닝화', normal: '스니커즈' }
  }
};

const forecastCache = new Map();
const KEY = (lat, lon) => `${lat},${lon}`;

function parseMaxAge(headers) {
  const raw = headers.get('cache-control') || '';
  const m = raw.match(/max-age\s*=\s*(\d+)/i);
  if (!m) return null;
  const seconds = Number(m[1]);
  if (!Number.isFinite(seconds)) return null;
  return Math.min(seconds * 1000, MAX_CACHE_TTL_MS);
}

function readRecords() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeRecords(records) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2));
}

function precipitationValue(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

function symbolType(symbol, precipitationValueAmount) {
  if (symbol && /snow/.test(symbol)) return 'snow';
  if (symbol && /sleet/.test(symbol)) return 'sleet';
  if (symbol && /rain/.test(symbol)) return 'rain';
  if (precipitationValueAmount !== null && precipitationValueAmount > 0) return 'rain';
  if (precipitationValueAmount !== null && precipitationValueAmount === 0) return 'none';
  return 'unknown';
}

function rainIntensityByAmount(amount) {
  if (amount === null) return 'unknown';
  if (amount <= 0) return 'none';
  if (amount < 3) return 'weak';
  if (amount < 15) return 'moderate';
  if (amount < 30) return 'strong';
  return 'very strong';
}

function snowSleetIntensityBySymbol(symbol) {
  if (!symbol) return 'unknown';
  const s = String(symbol).toLowerCase();
  if (s.includes('light')) return 'weak';
  if (s.includes('heavy')) return 'strong';
  return 'unknown';
}

function rainIntensity(symbol, amount) {
  const type = symbolType(symbol, amount);
  if (type === 'rain') return rainIntensityByAmount(amount);
  if (type === 'snow' || type === 'sleet') return snowSleetIntensityBySymbol(symbol);
  if (type === 'none') return 'none';
  return 'unknown';
}

function toLocal(iso, tz) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  try {
    return d.toLocaleString('ko-KR', { timeZone: tz });
  } catch {
    return iso;
  }
}

const HOUR = 3600000;
const iso = ms => new Date(ms).toISOString();
const number = n => Number.isFinite(n) ? n : null;
const interval = (a,b) => ({ start_utc: iso(a), end_utc: iso(b) });

// MET instant samples are points. Only next_1_hours supplies an hourly interval.
function samples(series, start, end) {
  const rows = new Map();
  for (const entry of series) {
    const t = Date.parse(entry?.time);
    if (!Number.isFinite(t) || t >= end || t + HOUR <= start) continue;
    const d = entry.data?.instant?.details || {};
    const hour = entry.data?.next_1_hours;
    const amount = number(hour?.details?.precipitation_amount);
    const chance = number(hour?.details?.probability_of_precipitation);
    const symbol = hour?.summary?.symbol_code || null;
    const temp = number(d.air_temperature), apparent = number(d.apparent_air_temperature);
    const wind = number(d.wind_speed);
    const wet = amount > 0 || /rain|snow|sleet/.test(symbol);
    if (temp == null && apparent == null && wind == null && !wet && !(chance >= 50)) continue;
    if (!hour && t < start) continue;
    rows.set(t, { t, until: hour ? t + HOUR : t, time: iso(t), time_local: toLocal(iso(t),'Asia/Seoul'),
      temperature_c: temp, apparent_temperature_c: apparent, wind_speed_m_s: wind,
      wind_direction_deg: number(d.wind_from_direction),
      precipitation: { amount_mm: amount, provided: amount !== null, symbol, chance, wet,
        type: symbolType(symbol,amount), intensity: rainIntensity(symbol,amount) } });
  }
  return [...rows.values()].sort((a,b)=>a.t-b.t);
}

function coverage(rows, start, end) {
  const gaps = [];
  let cursor = start, first = null;
  for (const row of rows) {
    const a = Math.max(start,row.t), b = Math.min(end,row.until);
    first ??= a;
    if (a > cursor) gaps.push(interval(cursor,a));
    cursor = Math.max(b,cursor);
  }
  if (cursor < end) gaps.push(interval(cursor,end));
  return { target: interval(start,end), actual: first == null ? null : interval(first,cursor),
    gaps, complete: !gaps.length, hours: (end-start-gaps.reduce((n,g)=>n+Date.parse(g.end_utc)-Date.parse(g.start_utc),0))/HOUR };
}

function rainFor(rows, start, end) {
  const periods = [];
  let known = 0;
  for (const {t,until,precipitation:p} of rows) {
    if (!p.wet) continue;
    const a = Math.max(t,start), b = Math.min(until,end);
    const partial = (a !== t || b !== until) && p.amount_mm > 0;
    const amount = partial ? null : p.amount_mm;
    known += amount ?? 0;
    const prev = periods.at(-1);
    const status = partial ? 'boundary' : amount === null ? 'missing' : 'known';
    if (prev && prev.end_utc === iso(a) && prev.symbol_code === p.symbol && prev.status === status && prev.type === p.type) {
      prev.end_utc = iso(b);
      prev.end_local = toLocal(iso(b),'Asia/Seoul');
      prev.duration_hours += (b-a)/HOUR;
      if (amount != null) {
        prev.amount_mm = +(prev.amount_mm + amount).toFixed(6);
        prev.max_1h_amount_mm = Math.max(prev.max_1h_amount_mm,amount);
      }
    } else {
      periods.push({...interval(a,b),start_local:toLocal(iso(a),'Asia/Seoul'),end_local:toLocal(iso(b),'Asia/Seoul'),
        duration_hours:(b-a)/HOUR, amount_mm:amount, max_1h_amount_mm:amount, status,
        symbol_code:p.symbol, symbol:p.symbol, type:p.type, intensity:rainIntensity(p.symbol,amount),
        precipitation_data_missing:!p.provided});
    }
  }
  return {periods, known_amount_mm:+known.toFixed(6),
    uncertain:periods.some(p=>p.status!=='known') || rows.some(r=>!r.precipitation.provided),
    type:periods[0]?.type ?? rows[0].precipitation.type, intensity:periods[0]?.intensity ?? rows[0].precipitation.intensity,
    start_local:periods[0]?.start_local ?? null, end_local:periods.at(-1)?.end_local ?? null,
    duration_hours:periods.reduce((n,p)=>n+p.duration_hours,0)};
}

function normalize(data,lat,lon,url,start = Date.now()) {
  const end = start + RECOMMEND_WINDOW_HOURS*HOUR;
  const limit = start + NORMALIZE_WINDOW_HOURS*HOUR;
  const series = data.properties?.timeseries ?? [];
  const rows = samples(series,start,limit);
  const used = rows.filter(r=>r.t<end);
  const normalized = coverage(rows,start,limit), recommended = coverage(used,start,end);
  if (!used.length) {
    throw Object.assign(new Error('추천에 사용할 예보가 없어요. 다시 시도해 주세요.'), {
      code:'NO_FORECAST', coverage:{normalized,recommended,status:'unavailable'}
    });
  }
  const rain = rainFor(used,start,end);
  const current = used[0].t <= start ? used[0] : null;
  const firstEntry = series.find(e=>Date.parse(e?.time)===current?.t) || {};
  const p = current?.precipitation;
  const first = rain.periods[0];
  const boundary = !!p?.wet && first?.status==='boundary';
  rain.provided_1h = {...p, provided:!!p?.provided, status:boundary?'boundary':p?.provided?'known':'missing'};
  rain.has_precipitation = !!p?.wet;
  const weatherByHour = rows.map(({t,until,...row})=>({
    ...row, source_interval:interval(t,until),
    ...interval(Math.max(t,start),Math.min(until,limit))
  }));
  return {
    generation_time:iso(start),first_forecast_time:rows[0].time, time:current?.time ?? null,
    time_utc:current?.time ?? null,time_local:current?.time_local ?? null,
    updated_at:data.properties?.meta?.updated_at ?? null,source:'MET Norway Locationforecast 2.0',endpoint:url,
    coordinates:{lat,lon}, units:{temperature:'celsius',apparent_temperature:'celsius',wind_speed:'m/s',wind_direction:'degrees',precipitation:'mm'},
    recommend_window_hours:RECOMMEND_WINDOW_HOURS,normalize_window_hours:NORMALIZE_WINDOW_HOURS,
    coverage:{normalized,recommended,status:normalized.complete?'full':recommended.complete?'short_normalization':'partial'},
    temperature:current?.temperature_c ?? null,apparent_temperature:current?.apparent_temperature_c ?? null,
    windSpeed:current?.wind_speed_m_s ?? null,windDirection:current?.wind_direction_deg ?? null,
    precipitation:boundary?null:p?.amount_mm ?? null, precipitationChance:p?.chance ?? null,symbol:p?.symbol ?? null,
    rainSoon:!!rain.periods.length,rainAmount:rain.uncertain || !recommended.complete ? null : rain.known_amount_mm,
    summary:summarize(used),rain,weatherByHour,rainByHour:weatherByHour.map(({time,time_local,precipitation})=>({time,time_local,precipitation})),
      provided_aggregates: {
        next_6h: firstEntry.data?.next_6_hours?.details ? {
          amount_mm: precipitationValue(firstEntry.data.next_6_hours.details.precipitation_amount),
          min_temperature_c: precipitationValue(firstEntry.data.next_6_hours.details.air_temperature_min),
          max_temperature_c: precipitationValue(firstEntry.data.next_6_hours.details.air_temperature_max),
          probability_of_precipitation: precipitationValue(firstEntry.data.next_6_hours.details.probability_of_precipitation)
        } : null,
        next_12h: firstEntry.data?.next_12_hours?.details ? {
          amount_mm: precipitationValue(firstEntry.data.next_12_hours.details.precipitation_amount),
          probability_of_precipitation: precipitationValue(firstEntry.data.next_12_hours.details.probability_of_precipitation)
        } : null
      },
  };
}

const pending = new Map();
async function fetchForecast(lat,lon,timeoutMs=WEATHER_TIMEOUT_MS) {
  const key = KEY(lat,lon);
  const url = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`;
  let cached = forecastCache.get(key);
  if (!cached || Date.now() >= cached.expiresAt) {
    if (!pending.has(key)) {
      pending.set(key,loadRaw(url,key,timeoutMs,cached).finally(()=>pending.delete(key)));
    }
    cached = await pending.get(key);
  }
  return normalize(cached.data,lat,lon,url);
}
async function loadRaw(url,key,timeoutMs,cached) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const conditional = cached?.modified ? { 'If-Modified-Since': cached.modified } : {};
    const res = await fetch(url, {
      headers: { ...conditional, 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal
    });
    const unchanged = res.status === 304 && cached;
    if (!res.ok && !unchanged) throw new Error('예보 요청 실패 (' + res.status + ')');
    const data = unchanged ? cached.data : await res.json();
    const maxAge = parseMaxAge(res.headers) ?? DEFAULT_CACHE_TTL_MS;
    const expires = Date.parse(res.headers.get('expires')) || 0;
    forecastCache.set(key, {
      data, modified:res.headers.get('last-modified') || (unchanged ? cached.modified : null),
      expiresAt: Math.max(expires, Date.now() + Math.max(DEFAULT_CACHE_TTL_MS,maxAge))
    });
    return forecastCache.get(key);
  } catch (err) {
    if (timedOut) {
      const error = new Error('날씨 API 타임아웃');
      error.code = 'WEATHER_TIMEOUT';
      throw error;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function isWet(forecast) {
  if (forecast.precipitation !== null && forecast.precipitation > 0) return true;
  if (forecast.precipitationChance !== null && forecast.precipitationChance >= 50) return true;
  if (forecast.rainSoon) return true;
  if (forecast.symbol && /rain|snow|sleet/.test(forecast.symbol)) return true;
  return false;
}

function topFor(style, temp) {
  if (temp == null || temp >= 23) return style.tops.hot;
  if (temp >= 18) return style.tops.mild;
  if (temp >= 12) return style.tops.cool;
  return style.tops.warm;
}

function bottomFor(style, activity, temp) {
  if (activity >= 4) return style.bottoms.active;
  if (temp != null && temp <= 5) return style.bottoms.warm;
  return style.bottoms.normal;
}

function shoeFor(style, activity) {
  return activity >= 4 ? style.shoes.active : style.shoes.normal;
}

function outerFor(style, low, windy, layered) {
  let outer = low != null && low <= 5 ? style.outerwear[2]
    : low != null && low <= 12 ? style.outerwear[1] : null;
  if (windy) outer = outer ? '방풍 기능이 있는 ' + outer : '바람막이';
  if (layered) return '탈착 가능한 ' + (outer || '가벼운 겉옷');
  return outer;
}

function summarize(rows) {
  const values = key => rows.map(r=>r[key]).filter(Number.isFinite);
  const temps = values('temperature_c'), feels = values('apparent_temperature_c');
  const winds = values('wind_speed_m_s');
  const low = temps.length ? Math.min(...temps) : null;
  const high = temps.length ? Math.max(...temps) : null;
  return { low, high, spread:low == null ? null : +(high-low).toFixed(10),
    minApparent:feels.length ? Math.min(...feels) : null,
    maxWind:winds.length ? Math.max(...winds) : null,
    chance:rows.some(r=>r.precipitation.chance >= 50) };
}

function buildOptions(forecast, activity, style, fashionStyle) {
  const {low,high,spread,minApparent,maxWind,chance} = forecast.summary;
  const temp = low ?? minApparent;
  const layered = spread >= 10;
  const windy = maxWind >= 8;
  const cold = temp != null && temp <= 5;
  const veryCold = temp != null && temp <= 1;
  const wet = isWet(forecast) || chance;
  const styleDef = FASHION_STYLES[fashionStyle] || FASHION_STYLES.unisex;

  const top = topFor(styleDef, layered ? high : forecast.temperature ?? temp);
  const bottom = bottomFor(styleDef, activity, temp);
  const shoe = shoeFor(styleDef, activity);
  const outer = outerFor(styleDef, temp, windy, layered);
  const altTop = styleDef.altTops[style === 'dressed' ? 'styled' : 'normal'];
  const altBottom = styleDef.altBottoms[style === 'dressed' ? 'styled' : 'normal'];

  const required = [];
  if (wet) {
    // 비와 눈 모두 우산 또는 확인된 방수 겉옷을 실제 후보에 포함
    required.push('우산');
  }
  if (veryCold) required.push('목도리', '모자');

  const notes = [];
  const basis = low == null ? '최저 체감온도' : '최저기온';
  if (low != null) {
    const now = forecast.temperature == null ? '현재 기온 미제공' : '현재 ' + forecast.temperature + '°C';
    notes.push(now + ', 최저 ' + low + '°C, 최고 ' + high + '°C예요.');
  }
  if (minApparent != null) notes.push('예보 중 가장 낮은 체감온도는 ' + minApparent + '°C예요.');
  if (layered) notes.push('기온 차이가 ' + spread + '°C라 추운 시간에는 겉옷을 입고 더울 때는 벗으세요.');
  if (windy) notes.push('바람이 강해서 방풍 겉옷을 넣었어요');
  if (cold) notes.push(basis + ' 5도 이하라 따뜻한 겉옷을 넣었어요');
  if (veryCold) notes.push(basis + ' 1도 이하라 목도리·모자까지 넣었어요');

  if (wet) {
    if (forecast.rain?.type === 'snow') {
      notes.push('눈 예보가 있어요. 우산을 챙기고 방수 신발이나 대비를 챙기면 좋아요.');
    } else if (forecast.rain?.type === 'sleet') {
      notes.push('진눈깨비 예보가 있어요. 우산을 챙기고 미끄럼에 주의하면 좋아요.');
    } else if (forecast.rain?.type === 'rain') {
      notes.push('비가 올 수 있어요. 우산을 챙기면 좋아요.');
    } else {
      notes.push('강수 가능성이 있어 준비가 필요할 수 있어요.');
    }
  }

  const activityNote = activity >= 4
    ? '움직임이 많은 활동이라 활동하기 좋은 바지와 신발을 골랐어요'
    : '활동에 맞춰 편한 바지와 신발을 골랐어요';

  const dressNote = {
    plain: '안꾸에 맞춰 꾸밈을 최소화했어요',
    soft: '꾸안꾸에 맞춰 색과 조합을 차분하게 맞췄어요',
    dressed: '꾸꾸에 맞춰 조합과 연출을 조금 더 힘줬어요'
  }[style];

  const styleNote = `${styleDef.label} 기준으로 ${styleDef.silhouette}을 참고했어요`;
  const outerNote = outer ? '추천 겉옷은 ' + outer + '예요.' :
    temp == null ? '기온 정보가 없어 보온 수준을 판단하기 어려워요.' : '지금은 겉옷이 필요하지 않아요';

  const options = [
    {
      name: `${styleDef.label} 기본`,
      items: [top, bottom, ...(outer ? [outer] : []), shoe, ...required],
      reasons: [styleNote, dressNote, activityNote, outerNote, ...notes]
    },
    {
      name: `${styleDef.label} + 다른 상의`,
      items: [altTop, bottom, ...(outer ? [outer] : []), shoe, ...required],
      reasons: [styleNote, dressNote, activityNote, '같은 스타일에서 상의만 바꾼 구성이에요', outerNote, ...notes]
    },
    {
      name: `${styleDef.label} + 다른 하의`,
      items: [top, altBottom, ...(outer ? [outer] : []), shoe, ...required],
      reasons: [styleNote, dressNote, activityNote, '같은 스타일에서 하의만 바꾼 구성이에요', outerNote, ...notes]
    }
  ];

  // Keep the original ranking and weather equipment. Repair only repeated outfits.
  const seen = new Set();
  const key = items => JSON.stringify([...items].sort());
  return options.filter((option, index) => {
    if (seen.has(key(option.items))) {
      const alternatives = index === 1
        ? Object.values(styleDef.altTops).filter(item => item !== top).map(item =>
            [item, top, bottom, ...options[0].items.slice(2)])
        : [cold ? styleDef.bottoms.warm : styleDef.bottoms.normal,
            ...Object.values(styleDef.altBottoms)].map(item =>
            [top, item, ...options[0].items.slice(2)]);
      const replacement = alternatives.find(items => !seen.has(key(items)));
      if (!replacement) return false;
      option.items = replacement;
      if (index === 1) {
        option.name = styleDef.label + ' + 겹쳐 입는 상의';
        option.reasons[3] = top + ' 안에 ' + replacement[0] + '를 겹쳐 입어 보온을 유지해요.';
      } else {
        option.reasons[2] = '활동에 맞는 신발은 유지하고 하의만 바꿨어요.';
        option.reasons[3] = replacement[1] + '로 기본 후보와 다른 구성을 골랐어요.';
      }
    }
    seen.add(key(option.items));
    return true;
  });
}

const assets = new Map([
  ['/manifest.webmanifest', 'application/manifest+json'],
  ['/sw.js', 'text/javascript; charset=utf-8'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/apple-touch-icon.png', 'image/png']
]);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' && assets.has(url.pathname)) {
    fs.readFile(path.join(__dirname, 'app', url.pathname.slice(1)), (err, bytes) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': assets.get(url.pathname), 'Cache-Control': 'no-cache' });
      res.end(bytes);
    });
    return;
  }
  // The phone app uses localStorage. Keep legacy shared records off the public deployment.
  if (process.env.NODE_ENV === 'production' && ['/api/history','/api/select'].includes(url.pathname)) {
    res.writeHead(404); res.end(); return;
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    fs.readFile(path.join(__dirname, 'app', 'index.html'), (err, buf) => {
      if (err) {
        res.writeHead(500);
        res.end('화면을 찾지 못했어요');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buf);
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/history') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(readRecords().slice(-3)));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/recommend') {
    const requestStarted = Date.now();
    logEvent('request_received', { method: req.method, path: url.pathname });
    let body = '';
    try {
      for await (const chunk of req) body += chunk;
      let input;
      try { input = JSON.parse(body); } catch { input = null; }
      const { city, activity, style, fashion_style: fashionStyle } = input || {};
      const invalid = !input ? 'JSON 요청을 확인해 주세요.' :
        !Number.isInteger(activity) || activity < 1 || activity > 5 ? '활동량은 1~5 사이 정수로 입력해 주세요.' :
        !['plain','soft','dressed'].includes(style) ? '꾸밈 정도는 plain, soft, dressed 중에서 골라 주세요.' : null;
      if (invalid) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({error:invalid}));
        return;
      }
      const place = CITIES[city];
      if (typeof city !== 'string' || !Object.hasOwn(CITIES,city)) {
        logEvent('recommend_failed', { stage: 'validation', reason: 'unknown_city', duration_ms: Date.now() - requestStarted });
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '목록에 있는 도시를 골라 주세요.' }));
        return;
      }
      if (typeof fashionStyle !== 'string' || !Object.hasOwn(FASHION_STYLES,fashionStyle)) {
        logEvent('recommend_failed', { stage: 'validation', reason: 'invalid_fashion_style', duration_ms: Date.now() - requestStarted });
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '선호하는 패션 스타일을 골라 주세요.' }));
        return;
      }
      const weatherStarted = Date.now();
      logEvent('weather_request_started', { path: url.pathname, city, lat: place.lat, lon: place.lon });
      const forecast = await fetchForecast(place.lat, place.lon);
      logEvent('weather_request_finished', { status: 200, duration_ms: Date.now() - weatherStarted });
      const options = buildOptions(forecast, activity, style, fashionStyle);
      logEvent('recommend_succeeded', { options: options.length, duration_ms: Date.now() - requestStarted });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ forecast, options, fashionStyle: fashionStyle }));
    } catch (err) {
      const isTimeout = err.code === 'WEATHER_TIMEOUT';
      logEvent('weather_request_finished', { status: isTimeout ? 'timeout' : 'error', duration_ms: Date.now() - requestStarted, error: err.message });
      logEvent('recommend_failed', { stage: isTimeout ? 'weather_timeout' : 'processing', duration_ms: Date.now() - requestStarted, error: err.message });
      res.writeHead(isTimeout ? 504 : 502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ coverage:err.coverage, error: err.code === 'NO_FORECAST' ? err.message : isTimeout ? '날씨 정보를 가져오는 데 시간이 오래 걸리고 있어요. 잠시 후 다시 시도해 주세요.' : '날씨 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' }));
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/select') {
    let body = '';
    for await (const chunk of req) body += chunk;
    try {
      const { date, option, forecast, fashion_style: fashionStyle, style, city, activity } = JSON.parse(body);
      const records = readRecords();
      records.push({
        date,
        option,
        temperature: forecast?.temperature,
        windSpeed: forecast?.windSpeed,
        precipitation: forecast?.precipitation,
        ...(fashionStyle ? { fashionStyle } : {}),
        ...(style ? { dress: style } : {}),
        ...(city ? { city } : {}),
        ...(activity ? { activity: Number(activity) } : {})
      });
      const trimmed = records.slice(-3);
      writeRecords(trimmed);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(trimmed.slice(-1)));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '선택을 저장하지 못했어요' }));
    }
    return;
  }

  res.writeHead(404);
  res.end('not found');
});

module.exports = {server, normalize, fetchForecast, buildOptions};
if (require.main === module) server.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
});
