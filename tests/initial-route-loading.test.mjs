import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('초기 탭과 인증 복원이 끝나기 전에는 기본 화면 가림을 해제하지 않는다',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),removed=[];
 const c=vm.createContext({nativeRegionDocument:false,readNativeRegion:()=>null,NATIVE_REGION_RESULT:'test',modeFromURL:()=>null,isListingMode:()=>false,loadListingTrialRegion:async()=>{},initFromURL:()=>pending,document:{documentElement:{classList:{remove(...names){removed.push(...names)}}}}});
 vm.runInContext(html.slice(html.indexOf('async function initializeAptsumPage('),html.indexOf("window.addEventListener('pageshow'")),c);
 const task=c.initializeAptsumPage();await Promise.resolve();assert.equal(removed.length,0);
 release();await task;assert.ok(removed.includes('analysis-view-loading'));
});
test('초기 탭 복원 오류도 화면을 영구히 숨기지 않는다',async()=>{
 const removed=[];const c=vm.createContext({nativeRegionDocument:false,readNativeRegion:()=>null,NATIVE_REGION_RESULT:'test',modeFromURL:()=>null,isListingMode:()=>false,loadListingTrialRegion:async()=>{},initFromURL:async()=>{throw Error('synthetic')},document:{documentElement:{classList:{remove(...names){removed.push(...names)}}}}});
 vm.runInContext(html.slice(html.indexOf('async function initializeAptsumPage('),html.indexOf("window.addEventListener('pageshow'")),c);
 await assert.rejects(c.initializeAptsumPage());assert.ok(removed.includes('analysis-view-loading'));
});
test('실매물 주소에서만 체험 지역을 읽고 화면 복원보다 먼저 완료한다',async()=>{
 let release;const pending=new Promise(resolve=>release=resolve),calls=[];
 const c=vm.createContext({nativeRegionDocument:false,readNativeRegion:()=>null,NATIVE_REGION_RESULT:'test',modeFromURL:()=> 'listingbudget',isListingMode:mode=>mode==='listingbudget',loadListingTrialRegion:async()=>{calls.push('trial-region');await pending;},initFromURL:async()=>{calls.push('restore')},document:{documentElement:{classList:{remove(){}}}}});
 vm.runInContext(html.slice(html.indexOf('async function initializeAptsumPage('),html.indexOf("window.addEventListener('pageshow'")),c);
 const task=c.initializeAptsumPage();await Promise.resolve();assert.deepEqual(calls,['trial-region']);
 release();await task;assert.deepEqual(calls,['trial-region','restore']);
});
