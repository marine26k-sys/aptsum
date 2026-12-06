import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../apply.html',import.meta.url),'utf8');

test('맞춤 선별 메일 제공 항목을 구분 문구 없이 일반 텍스트로 나열한다',()=>{
 const section=html.match(/<div class="mail-fields"[^>]*>(.*?)<\/div>/s)?.[1]||'';
 const fields='파일 내용 (지역 · 연차 · 세대수 · 지하철 거리 · 단지명 · 전용면적 · 공급면적 · 매매가 · 전고점 · 변동률 · 전고점 시점 · 동 · 층 · 방향 · 용적률 · 건폐율 · 평당가 · KB 매매 시세 · 매매 평균·건수(3개월) · 전세가율 · 전세 평균(6개월) · 예상갭 · 입주 구분 · 급매 · 최근 거래금액·층·일자 · 매물 URL)';
 assert.ok(section.includes(fields));
 assert.doesNotMatch(section,/mail-field-label|>단지<|>가격<|>매물</);
 assert.doesNotMatch(section,/<span>/);
});
