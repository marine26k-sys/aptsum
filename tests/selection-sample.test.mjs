import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sample=readFileSync(new URL('../samples/selection-sample.html',import.meta.url),'utf8');

test('선별 메일 샘플은 최신 열 구성을 보여주고 예시 데이터를 실제 매물과 구분한다',()=>{
 for(const column of ['전용면적 (㎡)','공급면적 (평)','전고점 시점','KB 매매 시세 (억)','매매 평균 (3개월, 억)','매매 건수 (3개월)','전세 평균 (6개월, 억)','예상갭 (억)','최근 거래층','최근 거래일','매물 URL'])assert.ok(sample.includes(column),column);
 assert.match(sample,/예시 데이터/);
 assert.match(sample,/예시 아파트 A/);
 assert.doesNotMatch(sample,/fin\.land\.naver\.com\/articles\//);
});
