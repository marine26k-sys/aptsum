import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html=readFileSync(new URL('../apply.html',import.meta.url),'utf8');

test('선별 메일 샘플 이름에 지역·금액대·평형대를 표시한다',()=>{
 assert.match(html,/sample-button-detail">서울 · 경기 16억대 20평대 샘플<\/span>/);
});

test('필터 배지는 없애고 추천·네이버 링크 배지는 한 줄로 표시한다',()=>{
 assert.equal((html.match(/class="sample-detail sample-detail-fields"/g)||[]).length,1);
 assert.equal((html.match(/aria-label="선별 메일 제공 항목"/g)||[]).length,1);
 assert.doesNotMatch(html,/<strong>(추천 표시|메일 발송|파일 내용)<\/strong>/);
 const badges=html.match(/<div class="sample-features"[^>]*>(.*?)<\/div>/s)?.[1]||'';
 assert.equal((badges.match(/<span/g)||[]).length,2);
 assert.doesNotMatch(badges,/조건별 필터/);
 assert.match(badges,/추천 단지 표시[^]*단지명 클릭 네이버 링크 연동/);
 assert.match(html,/sample-features span\{[^}]*white-space:nowrap;overflow-wrap:normal;word-break:normal/);
 assert.match(html,/sample-features span:nth-child\(2\)\{flex:2\.5/);
 assert.match(html,/sample-card \.btn\{font-size:15px/);
 assert.match(html,/sample-button-detail\{[^}]*font-size:12px/);
});

test('맞춤 선별 메일 제공 항목을 구분 문구 없이 일반 텍스트로 나열한다',()=>{
 const section=html.match(/<span class="mail-fields"[^>]*>(.*?)<\/span>/s)?.[1]||'';
 const fields='지역 · 연차 · 세대수 · 지하철 거리 · 단지명 링크 연동 · 전용면적 · 공급면적 · 매매가 · 전고점 · 변동률 · 동 · 층 · 방향 · 용적률 · 건폐율 · 평당가 · KB 매매 시세 · 매매 평균 시세 · 전세 평균 시세 · 예상갭 · 최근 거래';
 assert.ok(section.includes(fields));
 assert.doesNotMatch(section,/mail-field-label|>단지<|>가격<|>매물</);
 assert.doesNotMatch(section,/<span>/);
});
