import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sample=readFileSync(new URL('../samples/selection-sample.html',import.meta.url),'utf8').replace(/\s+/g,' ');

test('선별 메일 샘플은 최신 파일의 열 구성과 추천·필터·단지 링크 기능을 유지한다',()=>{
 for(const column of ['전용 면적 (㎡)','공급 면적 (평)','전고점 (최근 3년)','전고점 시점','KB매매 시세','매매 평균 (3개월)','매매 건수 (3개월)','전세 평균 (6개월)','예상갭','최근 거래층','거래일 (최근)'])assert.ok(sample.includes(column),column);
 assert.match(sample,/추천만 보기/);
 assert.match(sample,/조회 조건/);
 assert.match(sample,/fin\.land\.naver\.com\/articles\//);
 assert.doesNotMatch(sample,/예시 아파트 A/);
});
