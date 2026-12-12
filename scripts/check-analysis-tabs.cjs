// npm run test:tabs — Playwright Chromium으로 로컬 분석 화면을 검증한다. 운영 요청은 보내지 않는다.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const routes = [...fs.readFileSync('_redirects','utf8').matchAll(/^(\/\S+) \/index\.html 200\s*$/gm)].map(m=>m[1]);
(async()=>{
  const browser = await chromium.launch(process.env.TEST_CHROMIUM ? {
    executablePath:process.env.TEST_CHROMIUM,args:['--single-process','--in-process-gpu','--disable-gpu']
  } : {});
  try {
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,timezoneId:'Asia/Seoul',serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname!=='aptsum.test')return route.abort();
      const path=decodeURIComponent(url.pathname);
      if(routes.includes(path))return route.fulfill({path:'index.html'});
      if(/^\/(assets|shared|data)\//.test(path)&&!path.includes('..')&&fs.existsSync(path.slice(1)))return route.fulfill({path:path.slice(1)});
      if(path==='/api/subscriber')return route.fulfill({json:{subscribed:false}});
      return route.fulfill({json:{items:[],failedMonths:[],snapshots:[],results:{},lawds:['11680'],lawd:'11680'}});
    });
    assert.ok(routes.length>=30);
    for(const path of routes){
      await page.goto('https://aptsum.test'+path,{waitUntil:'load'});
      await page.evaluate(()=>aptsumSubscriberGate.ready);
      const result=await page.evaluate(path=>({
        route:APTSUM_TAB_ROUTES.modeFromURL(new URL(path,location.origin).href),
        width:document.documentElement.scrollWidth,ready:typeof runSearch==='function'&&!!document.querySelector('#result')
      }),path);
      assert.ok(result.route&&result.ready,path);
      assert.equal(result.width,390,path);
      assert.deepEqual(errors,[],path+': '+errors.join(','));
    }
    // 실제 렌더러로 긴 단지명과 저장 시각이 함께 있는 후보 카드를 검사한다.
    await page.goto('https://aptsum.test/move-up',{waitUntil:'load'});
    await page.evaluate(async()=>{
      await aptsumSubscriberGate.ready;
      const host=document.createElement('main');
      host.style.cssText='padding:16px;width:100%;box-sizing:border-box';
      host.style.cssText+=';position:fixed;inset:0;background:white;overflow:auto;z-index:2147483647';document.body.append(host);
      const info={asOf:'2026.12.12',uploadedAt:'2026-12-12T10:32:00Z'};
      const apt='가상센트럴파크리버뷰더클래스프리미엄아파트제12단지';
      renderListingUpgrade({...info,source:{apt,area:84,py:34,ask:9},rows:[{
        target:{...info,apt:apt+'(주상복합)',umd:'중앙동',region:'가상시',area:168,py:68,ask:50,secondAsk:55},
        actualPeaks:{target:{price:95,ym:'25.07',count12:2,latest:{price:76,date:'20261110'}}},
        averageGap:52,currentGap:41,narrowed:11,
        monthlyPrices:Array.from({length:12},(_,i)=>({ym:'26.'+String(i+1).padStart(2,'0'),source:24,target:76,gap:52}))
      }]},host);
    });
    for(const width of [320,360,390,430]){
      await page.setViewportSize({width,height:844});
      const overflow=await page.evaluate(()=>[...document.querySelectorAll('.mup-source,.mup-source-conditions,.mup-row-heading,.mup-row-name,.mup-row,.mup-gap-chart summary')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className));
      assert.deepEqual(overflow,[],width+'px '+overflow.join(','));
      assert.equal(await page.locator('.mup-row-name').count(),1);
      await page.locator('.mup-gap-chart summary').click();
      assert.equal(await page.locator('.mup-gap-chart').evaluate(e=>e.open),true);
      await page.locator('.mup-gap-chart summary').click();
      if(width===390&&process.env.CARD_SCREENSHOT)await page.locator('.mup-row').screenshot({path:process.env.CARD_SCREENSHOT});
    }
    assert.deepEqual(errors,[]);
    console.log(routes.length+'개 분석 경로 초기화 및 모바일 폭 검증 완료');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
