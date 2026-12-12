import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectTradeMonth} from '../shared/trade-integrity.mjs';
import {prepareListingUpload,validListingRegions} from '../netlify/functions/listings.mjs';
test('거래 월·윤년·가격과 면적을 검증하고 정상 무거래월과 반복 거래는 유지한다',()=>{
  const t={ym:'202402',d:'29',apt:'가상',amt:12,area:84.5,py:33};
  const check=rows=>inspectTradeMonth('analyze',t.ym,rows);
  check([]);check([t,t]);
  for(const bad of [{ym:'202403'},{d:'30'},{amt:0},{area:0},{apt:' '},{py:null}])assert.throws(()=>check([{...t,...bad}]));
  assert.equal(inspectTradeMonth('rent',t.ym,[{...t,amt:0}]).zeroDeposits,1);
});
test('유효 매물이 없는 지역과 빈 마감 목록으로 이전 자료를 지우지 않는다',()=>{
  const key='서울|강남구';
  assert.equal(prepareListingUpload({[key]:[{ask:0}]}).error,'empty_region');
  for(const codes of [[],null,['11680','bad']])assert.equal(validListingRegions(codes),false);
  assert.equal(validListingRegions(['11680']),true);
});
