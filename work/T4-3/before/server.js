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

function clone(obj) {
  try {
    return structuredClone(obj);
  } catch {
    return JSON.parse(JSON.stringify(obj));
  }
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

function getType(symbol, precipitationValueAmount) {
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

function weatherByHourFromSeries(series, firstIndex = 0, maxHours = NORMALIZE_WINDOW_HOURS) {
  const out = [];
  let count = 0;
  for (let i = firstIndex; i < series.length && count < maxHours; i++) {
    const item = series[i];
    if (!item) continue;
    const time = item.time;
    const instant = (item.data && item.data.instant && item.data.instant.details) || {};
    const next1 = (item.data && item.data.next_1_hours) || null;
    const nextDetails = (next1 && next1.details) || null;
    const precipAmount = nextDetails ? precipitationValue(nextDetails.precipitation_amount) : null;
    const symbol = next1 ? (next1.summary && next1.summary.symbol_code) || null : null;
    const type = symbol ? symbolType(symbol, precipAmount) : (precipAmount !== null && precipAmount > 0 ? 'rain' : (precipAmount !== null && precipAmount === 0 ? 'none' : 'unknown'));
    const intensity = symbol ? rainIntensity(symbol, precipAmount) : (precipAmount !== null && precipAmount > 0 ? rainIntensityByAmount(precipAmount) : (precipAmount !== null && precipAmount === 0 ? 'none' : 'unknown'));
    out.push({
      time,
      time_local: toLocal(time, 'Asia/Seoul'),
      temperature_c: instant.air_temperature ?? null,
      apparent_temperature_c: instant.apparent_air_temperature ?? null,
      wind_speed_m_s: instant.wind_speed ?? null,
      wind_direction_deg: instant.wind_from_direction ?? null,
      precipitation: {
        amount_mm: precipAmount,
        symbol,
        type,
        intensity,
        provided: !!(next1 && nextDetails && Object.prototype.hasOwnProperty.call(nextDetails, 'precipitation_amount'))
      }
    });
    count++;
  }
  return out;
}

function buildRainPeriod(wetSeries, startIndex, endIndex, tz) {
  let total = 0;
  let max = null;
  let anyNullAmount = false;
  for (let i = startIndex; i <= endIndex; i++) {
    const amt = wetSeries[i].amount;
    if (amt === null) anyNullAmount = true;
    else if (amt > 0) {
      total += amt;
      if (max === null || amt > max) max = amt;
    }
  }
  const start = wetSeries[startIndex];
  const end = wetSeries[endIndex];
  const startLocal = toLocal(start.time, tz);
  const endLocal = toLocal(new Date(new Date(end.time).getTime() + 3600000).toISOString(), tz);
  const durationHours = (new Date(new Date(end.time).getTime() + 3600000).getTime() - new Date(start.time).getTime()) / 3600000;
  const type = end.type || start.type;
  const intensity = rainIntensity(end.symbol, max);
  return {
    start_utc: start.time,
    end_utc: new Date(new Date(end.time).getTime() + 3600000).toISOString(),
    start_local: startLocal,
    end_local: endLocal,
    duration_hours: durationHours,
    amount_mm: Math.round(total * 10) / 10,
    max_1h_amount_mm: max !== null ? Math.round(max * 10) / 10 : null,
    symbol: end.symbol,
    symbol_code: end.symbol,
    type,
    intensity,
    precipitation_data_missing: anyNullAmount
  };
}

function rainPeriodsFromSeries(series, tz) {
  const wet = [];
  for (let i = 0; i < series.length; i++) {
    const item = series[i];
    if (!item) continue;
    const time = item.time;
    const next1 = (item.data && item.data.next_1_hours) || null;
    if (!next1 || !next1.details) continue;
    const precipAmount = precipitationValue(next1.details.precipitation_amount);
    const symbol = next1.summary && next1.summary.symbol_code ? next1.summary.symbol_code : '';
    if ((precipAmount !== null && precipAmount > 0) || /rain|snow|sleet/.test(symbol)) {
      wet.push({
        index: i,
        time,
        amount: precipAmount,
        symbol,
        type: symbolType(symbol, precipAmount),
        intensity: rainIntensity(symbol, precipAmount)
      });
    }
  }
  if (!wet.length) return [];
  const periods = [];
  let start = 0;
  let prev = 0;
  for (let i = 1; i < wet.length; i++) {
    if (wet[i].index === wet[prev].index + 1) {
      prev = i;
      continue;
    }
    periods.push(buildRainPeriod(wet, start, prev, tz));
    start = i;
    prev = i;
  }
  periods.push(buildRainPeriod(wet, start, prev, tz));
  return periods;
}

async function fetchForecast(lat, lon, timeoutMs = WEATHER_TIMEOUT_MS, tz = 'Asia/Seoul') {
  const key = KEY(lat, lon);
  const cached = forecastCache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    const now = new Date().toISOString();
    const cachedTs = cached.data.properties?.timeseries ?? [];
    if (!cachedTs.length) return clone(cached.data);
    const generation_time = now;
    const first_forecast_time = cachedTs[0].time;
    const firstEntry = cachedTs[0];
    const instant = (firstEntry.data && firstEntry.data.instant && firstEntry.data.instant.details) || {};
    const firstPeriod = (firstEntry.data && firstEntry.data.next_1_hours) || {};
    const firstDetails = firstPeriod.details ?? {};
    const firstPrecipAmount = precipitationValue(firstDetails.precipitation_amount);
    const firstPrecipChance = precipitationValue(firstDetails.probability_of_precipitation);
    const firstSymbol = firstPeriod.summary && firstPeriod.summary.symbol_code ? firstPeriod.summary.symbol_code : '';

    const weatherByHour = weatherByHourFromSeries(cachedTs, 0, NORMALIZE_WINDOW_HOURS);
    const recommendWindow = weatherByHour.slice(0, RECOMMEND_WINDOW_HOURS);

    const rainByHour = weatherByHour.map(h => ({
      time: h.time,
      time_local: h.time_local,
      precipitation: {
        amount_mm: h.precipitation.amount_mm,
        symbol: h.precipitation.symbol,
        type: h.precipitation.type,
        intensity: h.precipitation.intensity,
        provided: h.precipitation.provided
      }
    }));

    const allRainPeriods = rainPeriodsFromSeries(cachedTs, tz);
    const recommendRainPeriods = [];
    for (const rp of allRainPeriods) {
      if (!rp.start_utc || !rp.end_utc) continue;
      const startH = (new Date(rp.start_utc).getTime() - new Date(now).getTime()) / 3600000;
      const endH = (new Date(rp.end_utc).getTime() - new Date(now).getTime()) / 3600000;
      if (startH < RECOMMEND_WINDOW_HOURS && endH > 0) {
        recommendRainPeriods.push(rp);
      }
    }

    const currentType = symbolType(firstSymbol, firstPrecipAmount);
    const currentIntensity = rainIntensity(firstSymbol, firstPrecipAmount);
    const overallType = allRainPeriods.length ? (allRainPeriods[0].type || currentType) : currentType;
    const overallIntensity = allRainPeriods.length ? allRainPeriods.reduce((best, p) => {
      const rank = ['unknown', 'none', 'weak', 'moderate', 'strong', 'very strong'];
      return rank.indexOf(p.intensity) > rank.indexOf(best) ? p.intensity : best;
    }, currentIntensity) : currentIntensity;

    const isWetRecommend = recommendWindow.some(h => {
      const p = h.precipitation;
      if (p.amount_mm !== null && p.amount_mm > 0) return true;
      if (p.symbol && /rain|snow|sleet/.test(p.symbol)) return true;
      return false;
    });
    const rainSoon = isWetRecommend;
    const recommendRainAmount = recommendRainPeriods.reduce((s, p) => s + (p.amount_mm || 0), 0);

    const forecast = {
      generation_time,
      first_forecast_time,
      recommend_window_hours: RECOMMEND_WINDOW_HOURS,
      normalize_window_hours: NORMALIZE_WINDOW_HOURS,
      time: first_forecast_time,
      time_utc: first_forecast_time,
      time_local: toLocal(first_forecast_time, tz),
      updated_at: cached.data.updated_at ?? null,
      source: 'MET Norway Locationforecast 2.0',
      endpoint: `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`,
      coordinates: { lat, lon },
      units: {
        temperature: 'celsius',
        apparent_temperature: 'celsius',
        wind_speed: 'm/s',
        wind_direction: 'degrees',
        precipitation: 'mm'
      },
      temperature: instant.air_temperature ?? null,
      apparent_temperature: instant.apparent_air_temperature ?? null,
      windSpeed: instant.wind_speed ?? null,
      windDirection: instant.wind_from_direction ?? null,
      precipitation: firstPrecipAmount,
      precipitationChance: firstPrecipChance,
      symbol: firstSymbol || 'unknown',
      rainSoon,
      rainAmount: Math.round(recommendRainAmount * 10) / 10,
      rainByHour,
      weatherByHour,
      rain: {
        type: overallType,
        intensity: overallIntensity,
        symbol: firstSymbol || '',
        has_precipitation: firstPrecipAmount !== null && firstPrecipAmount > 0,
        provided_1h: {
          amount_mm: firstPrecipAmount,
          symbol: firstSymbol,
          type: currentType,
          intensity: currentIntensity,
          provided: !!(firstPeriod.details && Object.prototype.hasOwnProperty.call(firstDetails, 'precipitation_amount'))
        },
        periods: recommendRainPeriods,
        start_local: recommendRainPeriods.length ? recommendRainPeriods[0].start_local : null,
        end_local: recommendRainPeriods.length ? recommendRainPeriods[recommendRainPeriods.length - 1].end_local : null,
        duration_hours: recommendRainPeriods.reduce((s, p) => s + (p.duration_hours || 0), 0)
      },
      provided_aggregates: cached.data.provided_aggregates ?? null,
      note: '기본 추천은 생성 시점부터 향후 16시간 기준이며, 정규화는 최소 24시간 기준으로 제공됩니다. 16시간 이후 예보는 더 넓은 범위의 안내에 활용할 수 있습니다.'
    };
    return clone(forecast);
  }

  const url = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat}&lon=${lon}`;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`예보 요청 실패 (${res.status})`);
    const data = await res.json();
    const meta = data.properties?.meta ?? {};
    const ts = data.properties?.timeseries ?? [];
    if (!ts.length) throw new Error('예보 응답이 비어 있어요');

    const generation_time = new Date().toISOString();
    const first_forecast_time = ts[0].time;
    const firstEntry = ts[0];
    const instant = (firstEntry.data && firstEntry.data.instant && firstEntry.data.instant.details) || {};
    const firstPeriod = (firstEntry.data && firstEntry.data.next_1_hours) || {};
    const firstDetails = firstPeriod.details ?? {};
    const firstPrecipAmount = precipitationValue(firstDetails.precipitation_amount);
    const firstPrecipChance = precipitationValue(firstDetails.probability_of_precipitation);
    const firstSymbol = firstPeriod.summary && firstPeriod.summary.symbol_code ? firstPeriod.summary.symbol_code : '';

    const weatherByHour = weatherByHourFromSeries(ts, 0, NORMALIZE_WINDOW_HOURS);
    const recommendWindow = weatherByHour.slice(0, RECOMMEND_WINDOW_HOURS);

    const rainByHour = weatherByHour.map(h => ({
      time: h.time,
      time_local: h.time_local,
      precipitation: {
        amount_mm: h.precipitation.amount_mm,
        symbol: h.precipitation.symbol,
        type: h.precipitation.type,
        intensity: h.precipitation.intensity,
        provided: h.precipitation.provided
      }
    }));

    const allRainPeriods = rainPeriodsFromSeries(ts, tz);
    const recommendRainPeriods = [];
    for (const rp of allRainPeriods) {
      const startLocal = toLocal(rp.start_utc, tz);
      const endLocal = toLocal(rp.end_utc, tz);
      if (startLocal && endLocal) {
        const startH = (new Date(rp.start_utc).getTime() - new Date(first_forecast_time).getTime()) / 3600000;
        const endH = (new Date(rp.end_utc).getTime() - new Date(first_forecast_time).getTime()) / 3600000;
        if (startH < RECOMMEND_WINDOW_HOURS) {
          recommendRainPeriods.push(rp);
        }
      }
    }

    const totalRainAmount = allRainPeriods.reduce((s, p) => s + (p.amount_mm || 0), 0);
    const recommendRainAmount = recommendRainPeriods.reduce((s, p) => s + (p.amount_mm || 0), 0);

    const currentType = symbolType(firstSymbol, firstPrecipAmount);
    const currentIntensity = rainIntensity(firstSymbol, firstPrecipAmount);
    const overallType = allRainPeriods.length ? (allRainPeriods[0].type || currentType) : currentType;
    const overallIntensity = allRainPeriods.length ? allRainPeriods.reduce((best, p) => {
      const rank = ['unknown', 'none', 'weak', 'moderate', 'strong', 'very strong'];
      return rank.indexOf(p.intensity) > rank.indexOf(best) ? p.intensity : best;
    }, currentIntensity) : currentIntensity;

    const isWetRecommend = recommendWindow.some(h => {
      const p = h.precipitation;
      if (p.amount_mm !== null && p.amount_mm > 0) return true;
      if (p.symbol && /rain|snow|sleet/.test(p.symbol)) return true;
      return false;
    });
    const rainSoon = isWetRecommend;

    const forecast = {
      generation_time,
      first_forecast_time,
      recommend_window_hours: RECOMMEND_WINDOW_HOURS,
      normalize_window_hours: NORMALIZE_WINDOW_HOURS,
      time: first_forecast_time,
      time_utc: first_forecast_time,
      time_local: toLocal(first_forecast_time, tz),
      updated_at: meta.updated_at ?? null,
      source: 'MET Norway Locationforecast 2.0',
      endpoint: url,
      coordinates: { lat, lon },
      units: {
        temperature: 'celsius',
        apparent_temperature: 'celsius',
        wind_speed: 'm/s',
        wind_direction: 'degrees',
        precipitation: 'mm'
      },
      temperature: instant.air_temperature ?? null,
      apparent_temperature: instant.apparent_air_temperature ?? null,
      windSpeed: instant.wind_speed ?? null,
      windDirection: instant.wind_from_direction ?? null,
      precipitation: firstPrecipAmount,
      precipitationChance: firstPrecipChance,
      symbol: firstSymbol || 'unknown',
      rainSoon,
      rainAmount: Math.round(recommendRainAmount * 10) / 10,
      rainByHour,
      weatherByHour,
      rain: {
        type: overallType,
        intensity: overallIntensity,
        symbol: firstSymbol || '',
        has_precipitation: firstPrecipAmount !== null && firstPrecipAmount > 0,
        provided_1h: {
          amount_mm: firstPrecipAmount,
          symbol: firstSymbol,
          type: currentType,
          intensity: currentIntensity,
          provided: !!(firstPeriod.details && Object.prototype.hasOwnProperty.call(firstPeriod.details, 'precipitation_amount'))
        },
        periods: recommendRainPeriods,
        start_local: recommendRainPeriods.length ? recommendRainPeriods[0].start_local : null,
        end_local: recommendRainPeriods.length ? recommendRainPeriods[recommendRainPeriods.length - 1].end_local : null,
        duration_hours: recommendRainPeriods.reduce((s, p) => s + (p.duration_hours || 0), 0)
      },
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
      note: '기본 추천은 생성 시점부터 향후 16시간 기준이며, 정규화는 최소 24시간 기준으로 제공됩니다. 16시간 이후 예보는 더 넓은 범위의 안내에 활용할 수 있습니다.'
    };

    const maxAge = parseMaxAge(res.headers) ?? DEFAULT_CACHE_TTL_MS;
    forecastCache.set(key, {
      data: clone(forecast),
      expiresAt: Date.now() + maxAge
    });

    return clone(forecast);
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

function movementScore(activity) {
  const score = Number(activity);
  if (Number.isFinite(score) && score >= 1 && score <= 5) return Math.round(score);
  if (activity === 'move') return 5;
  return 3;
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

function outerFor(style, temp, windy) {
  if (windy) return '바람막이';
  if (temp != null && temp <= 5) return style.outerwear[2];
  if (temp != null && temp <= 12) return style.outerwear[1];
  return null;
}

function buildOptions(forecast, activity, style, fashionStyle) {
  const temp = forecast.temperature;
  const windy = (forecast.windSpeed || 0) >= 8;
  const cold = temp != null && temp <= 5;
  const veryCold = temp != null && temp <= 1;
  const wet = isWet(forecast);
  const styleDef = FASHION_STYLES[fashionStyle] || FASHION_STYLES.unisex;

  const top = topFor(styleDef, temp);
  const bottom = bottomFor(styleDef, activity, temp);
  const shoe = shoeFor(styleDef, activity);
  const outer = outerFor(styleDef, temp, windy);
  const altTop = styleDef.altTops[style === 'dressed' ? 'styled' : 'normal'];
  const altBottom = styleDef.altBottoms[style === 'dressed' ? 'styled' : 'normal'];

  const required = [];
  if (wet) {
    // 비와 눈 모두 우산 또는 확인된 방수 겉옷을 실제 후보에 포함
    required.push('우산');
  }
  if (veryCold) required.push('목도리', '모자');

  const notes = [];
  if (windy) notes.push('바람이 강해서 방풍 겉옷을 넣었어요');
  if (cold) notes.push('기온이 5도 이하라 따뜻한 겉옷을 넣었어요');
  if (veryCold) notes.push('기온이 1도 이하라 목도리·모자까지 넣었어요');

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
  const outerNote = outer ? '기온과 바람에 맞춰 겉옷을 넣었어요' : '지금은 겉옷이 필요하지 않아요';

  return [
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
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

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
      const { city, activity = 3, style = 'plain', fashion_style: fashionStyle } = JSON.parse(body);
      const place = CITIES[city];
      if (!place) {
        logEvent('recommend_failed', { stage: 'validation', reason: 'unknown_city', duration_ms: Date.now() - requestStarted });
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '목록에 있는 도시를 골라 주세요.' }));
        return;
      }
      if (!FASHION_STYLES[fashionStyle]) {
        logEvent('recommend_failed', { stage: 'validation', reason: 'invalid_fashion_style', duration_ms: Date.now() - requestStarted });
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: '선호하는 패션 스타일을 골라 주세요.' }));
        return;
      }
      const weatherStarted = Date.now();
      logEvent('weather_request_started', { path: url.pathname, city, lat: place.lat, lon: place.lon });
      const forecast = await fetchForecast(place.lat, place.lon);
      logEvent('weather_request_finished', { status: 200, duration_ms: Date.now() - weatherStarted });
      const options = buildOptions(forecast, movementScore(activity), style, fashionStyle);
      logEvent('recommend_succeeded', { options: options.length, duration_ms: Date.now() - requestStarted });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ forecast, options, fashionStyle: fashionStyle }));
    } catch (err) {
      const isTimeout = err.code === 'WEATHER_TIMEOUT';
      logEvent('weather_request_finished', { status: isTimeout ? 'timeout' : 'error', duration_ms: Date.now() - requestStarted, error: err.message });
      logEvent('recommend_failed', { stage: isTimeout ? 'weather_timeout' : 'processing', duration_ms: Date.now() - requestStarted, error: err.message });
      res.writeHead(isTimeout ? 504 : 502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: isTimeout ? '날씨 정보를 가져오는 데 시간이 오래 걸리고 있어요. 잠시 후 다시 시도해 주세요.' : '날씨 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.' }));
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

server.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
});
