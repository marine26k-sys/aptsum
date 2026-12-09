import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('갈아타기는 별도 탭이나 별도 경로 없이 단지 호가 결과에 통합된다',()=>{
  assert.doesNotMatch(html,/id="tabLMUP"|listingupgrade|\/move-up/);
  const start=html.indexOf('function renderListingBudget(d,limit=100){');
  const end=html.indexOf('\nfunction renderLongPeak(d){',start);
  const render=html.slice(start,end);
  assert.match(render,/\$\{d\.individual\?listingUpgradePanelHTML\(d\):''\}/);
});

test('갈아타기 선택창은 현재 단지의 전용면적을 고르고 여러 비교 지역을 보여준다',()=>{
  const start=html.indexOf('function listingUpgradePanelHTML(data){');
  const end=html.indexOf('\nfunction renderListingUpgradeForm()',start);
  const source=html.slice(start,end);
  const ctx=vm.createContext({
    listingUpgradeArea:value=>Number(value)>0?Math.floor(Number(value)):null,
    listingUpgradeAreaChoice:'84',listingUpgradeRegions:[{lawd:'11680',name:'강남구'}],
    listingNameSelected:null,esc:value=>String(value),
  });
  vm.runInContext(source,ctx);
  const panel=ctx.listingUpgradePanelHTML({individual:true,nameSearch:true,individualTarget:{apt:'현재 단지',region:'안양시',umd:'비산동'},rows:[{ex:59,py:25},{ex:84,py:34}]});
  assert.match(panel,/현재 단지 · 안양시 · 비산동/);
  assert.match(panel,/현재 단지 평형/);
  assert.match(panel,/34평 \(전용 84㎡\)/);
  assert.match(panel,/강남구/);
  assert.match(panel,/갈아타기 후보 찾기/);
  assert.doesNotMatch(panel,/층/);
});

test('급지 연결은 해당 구와 같은 전용면적만 연결한다',()=>{
  const start=html.indexOf('function listingUpgradeTierIndex(');
  const end=html.indexOf('\nfunction listingUpgradePanelHTML(',start);
  const source=html.slice(start,end);
  const ctx=vm.createContext({
    listingUpgradeNameKey:value=>String(value||'').replace(/\s/g,'').toLowerCase(),
    listingUpgradeArea:value=>Number(value)>0?Math.floor(Number(value)):null,
    naverNameOf:(_lawd,name)=>name,
  });
  vm.runInContext(source,ctx);
  const index=ctx.listingUpgradeTierIndex({complexes:[
    {gu:'동안구',dong:'비산동',nm:'후보단지',ar:84,g:2,ppy:1},
    {gu:'동안구',dong:'비산동',nm:'후보단지',ar:59,g:2,ppy:2},
    {gu:'강남구',dong:'비산동',nm:'후보단지',ar:84,g:1,ppy:3},
  ]},'41173','안양 동안구');
  assert.equal(ctx.listingUpgradeFindTier(index,'41173',{apt:'후보단지',umd:'비산동'},84).g,2);
  assert.equal(ctx.listingUpgradeFindTier(index,'41173',{apt:'후보단지',umd:'비산동'},59).g,2);
  assert.equal(ctx.listingUpgradeFindTier(index,'41173',{apt:'후보단지',umd:'비산동'},72),null);
});
