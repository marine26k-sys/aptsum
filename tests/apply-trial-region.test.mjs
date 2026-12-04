import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../apply.html',import.meta.url),'utf8');
const start=html.indexOf('async function loadApplyTrialRegion()');
const end=html.indexOf('\nloadApplyTrialRegion();',start);
const source=html.slice(start,end);

test('신청 페이지 무료체험 배지가 관리자 설정 지역을 표시한다',async()=>{
  const notice={textContent:'실매물 탭: 무료 체험 지역 확인 중…'};
  const context=vm.createContext({
    $:selector=>selector==='#trialRegionNotice'?notice:null,
    fetch:async url=>{
      assert.equal(url,'/api/listings?trialRegion=1');
      return {ok:true,json:async()=>({name:'송파구'})};
    },
  });
  vm.runInContext(source,context);
  await context.loadApplyTrialRegion();
  assert.equal(notice.textContent,'실매물 탭: 송파구 무료 체험 가능');
});

test('무료체험 지역 설정을 읽지 못하면 이전 지역명을 표시하지 않는다',async()=>{
  const notice={textContent:'실매물 탭: 무료 체험 지역 확인 중…'};
  const context=vm.createContext({
    $:()=>notice,
    fetch:async()=>{throw new Error('network error');},
  });
  vm.runInContext(source,context);
  await context.loadApplyTrialRegion();
  assert.equal(notice.textContent,'실매물 탭: 무료 체험 지역을 확인할 수 없습니다');
});
