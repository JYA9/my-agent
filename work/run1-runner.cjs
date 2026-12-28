#!/usr/bin/env node
'use strict';

// work/run1-runner.cjs
// nalssi-personal/lib/forecast.cjs 의 normalize()와 buildOptions()를
// eval/cases-input.csv 의 B01~B20 20건에 대해 실행하고 work/run1.csv 로 저장

const fs = require('node:fs');
const path = require('node:path');
const { normalize, buildOptions } = require('../nalssi-personal/lib/forecast.cjs');

// ── 경로 ────────────────────────────────────────────────────────────────────
const CSV_IN  = path.resolve(__dirname, '../eval/cases-input.csv');
const CSV_OUT = path.resolve(__dirname, '../work/run1.csv');
const WORK_DIR = path.resolve(__dirname, '../work');

// ── 필드 변환 맵 ─────────────────────────────────────────────────────────────
const STYLE_MAP = {
  '안꾸':    'plain',
  '꾸안꾸':  'soft',
  '꾸꾸':    'dressed',
};
const FASHION_MAP = {
  '남성 스타일': 'masculine',
  '여성 스타일': 'feminine',
  '유니섹스':    'unisex',
};

// ── CSV 파서 (UTF-8 BOM, quoted 필드 처리, JSON 문자열 복원) ─────────────────
function parseCSV(text) {
  // BOM 제거
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(l => l.trim() !== '');
  if (lines.length < 2) throw new Error('CSV 행이 부족합니다.');

  const header = parseLine(lines[0]);
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const fields = parseLine(lines[i]);
    if (fields.length < header.length) continue;
    const row = {};
    for (let j = 0; j < header.length; j++) row[header[j]] = fields[j];
    rows.push(row);
  }
  return rows;
}

// 인용된 필드를 고려한 간단한 CSV 행 파서
function parseLine(line) {
  const fields = [];
  let cur = '', inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"') {
        if (i + 1 < line.length && line[i + 1] === '"') {
          cur += '"'; i++;                   // "" → "
        } else {
          inQuote = false;                   // 닫는 인용
        }
      } else {
        cur += ch;
      }
    } else {
      if (ch === '"') {
        inQuote = true;
      } else if (ch === ',') {
        fields.push(cur); cur = '';
      } else {
        cur += ch;
      }
    }
  }
  fields.push(cur);
  return fields;
}

// ── JSON 문자열 → 객체 (중첩 인용 복원) ──────────────────────────────────────
function parseWeatherJSON(raw) {
  // CSV 저장 시 "" 으로 이스케이프된 " 를 복원
  const restored = raw.replace(/""/g, '"');
  return JSON.parse(restored);
}

// ── 좌표 추출 [경도, 위도, 해발고도] → { lat, lon } ─────────────────────────
function extractCoords(geoJSON) {
  const coords = geoJSON?.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2)
    throw new Error('coordinates 배열을 찾을 수 없어요.');
  // 순서: [경도, 위도, 해발고도]
  return { lon: coords[0], lat: coords[1] };
}

// ── 실행 결과 레코드 생성 ──────────────────────────────────────────────────
function buildRecord(id, raw, status, errInfo, normResult, recResult, tNorm, tRec) {
  return {
    id,
    지역:       raw.지역,
    활동량:     raw.활동량,
    꾸밈_정도:  raw.꾸밈_정도,
    패션_스타일: raw.패션_스타일,
    기준_시각:  raw.기준_시각,
    날씨_정규화_결과:  normResult  ?? '',
    복장_추천_결과:    recResult   ?? '',
    정규화_소요_시간_ms: tNorm  ?? '',
    추천_소요_시간_ms:   tRec   ?? '',
    실행_상태:  status,
    오류_정보:  errInfo ?? '',
  };
}

// ── 메인 실행 ──────────────────────────────────────────────────────────────
function main() {
  // 출력 폴더 존재 확인
  if (!fs.existsSync(WORK_DIR)) fs.mkdirSync(WORK_DIR, { recursive: true });

  // CSV 읽기 (UTF-8 BOM)
  const rawText = fs.readFileSync(CSV_IN, 'utf-8');
  const rows = parseCSV(rawText);

  // CSV 헤더 키를 언더스코어 키로 정규화 (공백 → _)
  const rowsNorm = rows.map(row => {
    const out = {};
    for (const [k, v] of Object.entries(row)) out[k.replace(/ /g, '_')] = v;
    return out;
  });

  // B01~B20 필터 (id 순)
  const cases = rowsNorm
    .filter(r => /^(B\d{2})$/.test(r.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  if (cases.length !== 20) {
    console.warn(`경고: B01~B20 중 ${cases.length}건만 찾았습니다.`);
  }

  console.log(`총 ${cases.length}건 실행 시작`);

  const records = [];
  let okCount = 0, errCount = 0;
  const tNormAll = [], tRecAll = [];

  for (const row of cases) {
    const id = row.id;
    const city    = row.지역;
    const activity = Number(row.활동량);
    const styleRaw = row.꾸밈_정도;
    const fashionRaw = row.패션_스타일;
    const startStr  = row.기준_시각;
    const weatherRaw = row.날씨;

    const style     = STYLE_MAP[styleRaw];
    const fashionStyle = FASHION_MAP[fashionRaw];

    // start → 밀리초 (ISO 문자열 → Date.parse)
    const startMs = Number(Date.parse(startStr));
    if (!Number.isFinite(startMs)) {
      records.push(buildRecord(id, row, '오류',
        `기준 시각 파싱 실패: ${startStr}`, '', '', '', ''));
      errCount++;
      continue;
    }

    // 날씨 JSON 파싱
    let weatherData;
    try {
      weatherData = parseWeatherJSON(weatherRaw);
    } catch (e) {
      records.push(buildRecord(id, row, '오류',
        `날씨 JSON 파싱 실패: ${e.message}`, '', '', '', ''));
      errCount++;
      continue;
    }

    // 좌표 추출
    let lat, lon;
    try {
      const { lat: l, lon: ln } = extractCoords(weatherData);
      lat = l; lon = ln;
    } catch (e) {
      records.push(buildRecord(id, row, '오류',
        `좌표 추출 실패: ${e.message}`, '', '', '', ''));
      errCount++;
      continue;
    }

    // ── normalize() 실행 (고해상도 타이머) ─────────────────────────────
    let normResult = null, tNorm = null;
    try {
      const t0 = process.hrtime.bigint();
      normResult = normalize(weatherData, lat, lon, 'eval-cases-input', startMs);
      const t1 = process.hrtime.bigint();
      tNorm = Number(t1 - t0) / 1e6;   // μs → ms, 소수점 이하 3자리
      tNorm = Math.round(tNorm * 1000) / 1000;
      tNormAll.push(tNorm);
    } catch (e) {
      const errCode = e.code ?? 'UNKNOWN';
      const errMsg  = e.message ?? String(e);
      const stage   = (e.message || '').includes('예보') ? 'normalize' : 'normalize';
      records.push(buildRecord(id, row, '오류',
        `${errCode}: ${errMsg} [단계: normalize]`, '', '', '', ''));
      errCount++;
      continue;
    }

    // ── buildOptions() 실행 ─────────────────────────────────────────────
    let recResult = null, tRec = null;
    try {
      const t0 = process.hrtime.bigint();
      recResult = buildOptions(normResult, activity, style, fashionStyle);
      const t1 = process.hrtime.bigint();
      tRec = Number(t1 - t0) / 1e6;
      tRec = Math.round(tRec * 1000) / 1000;
      tRecAll.push(tRec);
      okCount++;
    } catch (e) {
      const errCode = e.code ?? 'UNKNOWN';
      const errMsg  = e.message ?? String(e);
      records.push(buildRecord(id, row, '오류',
        `normalize 정상, buildOptions 실패: ${errCode}: ${errMsg} [단계: buildOptions]`,
        JSON.stringify(normResult), '', tNorm, ''));
      errCount++;
      continue;
    }

    // 정상 레코드
    records.push(buildRecord(id, row, '정상', '',
      JSON.stringify(normResult), JSON.stringify(recResult), tNorm, tRec));
  }

  // ── 통계 ────────────────────────────────────────────────────────────────
  const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0) / arr.length : 0;
  const mn  = arr => arr.length ? Math.min(...arr) : 0;
  const mx  = arr => arr.length ? Math.max(...arr) : 0;
  const fmt = v => (typeof v === 'number' ? v.toFixed(3) : 'N/A');

  console.log('\n── 실행 통계 ──');
  console.log(`전체 실행 건수: ${cases.length}`);
  console.log(`정상 추천 생성: ${okCount}`);
  console.log(`오류 발생:      ${errCount}`);
  console.log(`정규화 소요 시간 — 평균 ${fmt(avg(tNormAll))} ms / 최소 ${fmt(mn(tNormAll))} ms / 최대 ${fmt(mx(tNormAll))} ms`);
  console.log(`추천 소요 시간   — 평균 ${fmt(avg(tRecAll))} ms / 최소 ${fmt(mn(tRecAll))} ms / 최대 ${fmt(mx(tRecAll))} ms`);

  // ── CSV 저장 (UTF-8 BOM) ────────────────────────────────────────────────
  const HEADERS = [
    'id','지역','활동량','꾸밈 정도','패션 스타일','기준 시각',
    '날씨 정규화 결과','복장 추천 결과',
    '정규화 소요 시간(ms)','추천 소요 시간(ms)',
    '실행 상태','오류 정보',
  ];

  const lines = [HEADERS.join(',')];
  for (const r of records) {
    const vals = HEADERS.map(h => {
      // 헤더 키 → 레코드 키 변환: 공백→_, 괄호 제거, 중복 밑줄 정리
      const key = h.replace(/[\s()]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
      const v = r[key] ?? '';
      const s = String(v);
      // CSV 이스케이프: 쉼표/쌍따옴표/줄바꿈 포함 시 인용
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return '"' + s.replace(/"/g, '""') + '"';
      }
      return s;
    });
    lines.push(vals.join(','));
  }

  const bom = '\uFEFF';
  fs.writeFileSync(CSV_OUT, bom + lines.join('\n') + '\n', 'utf-8');
  console.log(`\n결과 저장 완료: ${CSV_OUT}`);
}

main();
