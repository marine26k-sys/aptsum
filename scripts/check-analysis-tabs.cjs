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
    console.log(routes.length+'개 분석 경로 초기화 및 모바일 폭 검증 완료');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
