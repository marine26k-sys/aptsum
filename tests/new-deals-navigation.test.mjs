import {analysisPage} from './analysis-page.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=analysisPage;

test('7일 신고가 전용 화면에는 신규 거래 전환 알약이 노출되지 않는다',()=>{
  assert.match(html,/html\.newhigh-week-mode \.analysis-mode-nav\{display:none\}/);
  const start=html.indexOf('function syncNewHighModePicker()');
  const end=html.indexOf('\nfunction chooseNewDealsView(',start);
  const source=html.slice(start,end);
  const classes=new Set();
  const attrs={};
  const ctx=vm.createContext({
    mode:'newhigh',newHighWeekOnly:true,
    document:{
      documentElement:{classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name);}}},
      getElementById(id){return id==='newDealsModePicker'?{style:{}}:id==='newDealsTodayBtn'?{setAttribute:(k,v)=>attrs.today=v}:id==='newDealsHighBtn'?{setAttribute:(k,v)=>attrs.high=v}:null;}
    }
  });
  vm.runInContext(source,ctx);
  ctx.syncNewHighModePicker();
  assert.ok(classes.has('newhigh-week-mode'));
  assert.equal(attrs.today,'false');
  assert.equal(attrs.high,'true');
});

test('단일 지역 신규 거래 조회 결과에 지역 정보가 보강된다',()=>{
  assert.match(html,/const regionName=regionNameByLawd\(lawd\);\s*d=analyzeNewDeals\(items\.map\(x=>\(\{\.\.\.x,gu:x\.gu\|\|regionName,lawd:x\.lawd\|\|lawd\}\)\)\)/);
});
