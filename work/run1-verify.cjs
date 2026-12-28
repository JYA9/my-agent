#!/usr/bin/env node
'use strict';
// work/run1-verify.cjs — work/run1.csv 자체 검증

const fs = require('node:fs');
const path = require('node:path');

const CSV_PATH = path.resolve(__dirname, './run1.csv');
const INPUT_PATH = path.resolve(__dirname, '../eval/cases-input.csv');

function readCSV(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(l => l.trim() !== '');
  const header = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const fields = parseLine(line);
    const row = {};
    header.forEach((h, i) => {
      let v = fields[i] ?? '';
      // CSV 인용 부호 제거
      if (typeof v === 'string' && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
      row[h] = v;
    });
    return row;
  });
}

function parseLine(line) {
  const fields = [];
  let cur = '', inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"') {
        if (i+1 < line.length && line[i+1] === '"') { cur += '"'; i++; }
        else inQuote = false;
      } else cur += ch;
    } else {
      if (ch === '"') inQuote = true;
      else if (ch === ',') { fields.push(cur); cur = ''; }
      else cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

function main() {
  const outText = fs.readFileSync(CSV_PATH, 'utf-8');
  const outRows = readCSV(outText);
  const inText  = fs.readFileSync(INPUT_PATH, 'utf-8');
  const inRows  = readCSV(inText).filter(r => /^(B\d{2})$/.test(r.id))
                                   .sort((a,b) => a.id.localeCompare(b.id));

  const HEADERS = [
    'id','지역','활동량','꾸밈 정도','패션 스타일','기준 시각',
    '날씨 정규화 결과','복장 추천 결과',
    '정규화 소요 시간(ms)','추천 소요 시간(ms)',
    '실행 상태','오류 정보',
  ];

  console.log('=== work/run1.csv 검증 ===\n');

  // 1. 행 수
  console.log(`① 전체 행 수: ${outRows.length} (기대: 20)`);
  console.log(`   ${outRows.length === 20 ? '통과' : '불일치'}`);

  // 2. 열 구성
  const fileHeaders = Object.keys(outRows[0] || {});
  const missing = HEADERS.filter(h => !fileHeaders.includes(h));
  const extra   = fileHeaders.filter(h => !HEADERS.includes(h));
  console.log(`\n② 열 구성 (${fileHeaders.length}열)`);
  console.log(`   누락 열: ${missing.length ? missing.join(', ') : '없음'}`);
  console.log(`   추가 열: ${extra.length ? extra.join(', ') : '없음'}`);
  console.log(`   ${missing.length === 0 && extra.length === 0 ? '통과' : '불일치'}`);

  // 3. ID 중복/누락
  const ids = outRows.map(r => r['id']).sort();
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  const expectedIds = inRows.map(r => r.id);
  const missingIds  = expectedIds.filter(id => !ids.includes(id));
  console.log(`\n③ ID 범위: B01~B20`);
  console.log(`   중복: ${dupes.length ? dupes.join(', ') : '없음'}`);
  console.log(`   누락: ${missingIds.length ? missingIds.join(', ') : '없음'}`);
  console.log(`   ${dupes.length === 0 && missingIds.length === 0 ? '통과' : '불일치'}`);

  // 4. 입력값 일치 확인
  console.log('\n④ 입력값 일치 (원본 CSV vs run1.csv)');
  const inMap = {};
  inRows.forEach(r => { inMap[r.id] = r; });
  let inputOk = true;
  for (const row of outRows) {
    const inRow = inMap[row.id];
    if (!inRow) { console.log(`   ${row.id}: 원본 없음 → 불일치`); inputOk = false; continue; }
    const checks = [
      ['지역',      inRow.지역],
      ['활동량',    inRow.활동량],
      ['꾸밈 정도', inRow['꾸밈 정도']],
      ['패션 스타일', inRow['패션 스타일']],
      ['기준 시각', inRow['기준 시각']],
    ];
    for (const [k, expected] of checks) {
      if (String(row[k]) !== String(expected)) {
        console.log(`   ${row.id} ${k}: 기대 "${expected}" ≠ 실제 "${row[k]}" → 불일치`);
        inputOk = false;
      }
    }
  }
  if (inputOk) console.log('   모든 입력값 일치 → 통과');

  // 5. JSON 파싱 검증
  console.log('\n⑤ JSON 파싱 검증 (날씨 정규화 결과 / 복장 추천 결과)');
  let jsonErr = [];
  for (const row of outRows) {
    const norm = row['날씨 정규화 결과'];
    const rec  = row['복장 추천 결과'];
    if (norm && norm !== '') {
      try { JSON.parse(norm); } catch(e) { jsonErr.push(`${row.id} 날씨 정규화 결과: ${e.message}`); }
    }
    if (rec && rec !== '') {
      try { JSON.parse(rec); } catch(e) { jsonErr.push(`${row.id} 복장 추천 결과: ${e.message}`); }
    }
  }
  if (jsonErr.length) jsonErr.forEach(e => console.log(`   오류: ${e}`));
  else console.log('   모든 JSON 정상 파싱 → 통과');

  // 6. 오류 케이스 포함 확인
  console.log('\n⑥ 오류 케이스 포함 여부');
  const errRows = outRows.filter(r => r['실행 상태'] === '오류');
  console.log(`   오류 건수: ${errRows.length}`);
  errRows.forEach(r => console.log(`   - ${r.id}: ${r['오류 정보'] || '(정보 없음)'}`));

  // 7. 실행 상태별 건수
  const ok = outRows.filter(r => r['실행 상태'] === '정상').length;
  console.log(`\n⑦ 실행 상태별 건수 — 정상: ${ok}, 오류: ${errRows.length}`);

  // 8. 실행 시간 값 존재 확인
  console.log('\n⑧ 실행 시간 컬럼 값 존재 여부');
  const normTimeRows = outRows.filter(r => r['실행 상태'] === '정상' && (!r['정규화 소요 시간(ms)'] || r['정규화 소요 시간(ms)'] === ''));
  const recTimeRows  = outRows.filter(r => r['실행 상태'] === '정상' && (!r['추천 소요 시간(ms)'] || r['추천 소요 시간(ms)'] === ''));
  console.log(`   정상 건 중 정규화 시간 누락: ${normTimeRows.length ? normTimeRows.map(r=>r.id).join(', ') : '없음'}`);
  console.log(`   정상 건 중 추천 시간 누락:   ${recTimeRows.length  ? recTimeRows.map(r=>r.id).join(', ') : '없음'}`);

  // 9. 입력 데이터 / 서비스 코드 변경 여부 (파일 수정 시각 체크)
  console.log('\n⑨ 입력 데이터·서비스 코드 변경 여부 (수정 시각)');
  const statIn  = fs.statSync(INPUT_PATH);
  const statLib = fs.statSync(path.resolve(__dirname, '../nalssi-personal/lib/forecast.cjs'));
  const statOut = fs.statSync(CSV_PATH);
  console.log(`   eval/cases-input.csv    수정: ${statIn.mtime.toISOString()}`);
  console.log(`   forecast.cjs           수정: ${statLib.mtime.toISOString()}`);
  console.log(`   work/run1.csv          수정: ${statOut.mtime.toISOString()}`);
  console.log(`   (run1.csv 저장이 가장 최근이면 입력/코드 변경 없음)`);

  console.log('\n=== 검증 완료 ===');
}

main();
