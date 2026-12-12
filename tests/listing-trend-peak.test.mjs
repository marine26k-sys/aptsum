import {analysisPage} from './analysis-page.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const html=analysisPage,ctx=vm.createContext({});
vm.runInContext(html.slice(html.indexOf('function listingTrendPeakMatch('),html.indexOf('function listingTrendBelowPeakToggle(')),ctx);
test('below peak includes equal and lower asks but excludes above and missing peaks',()=>{for(const [ask,peak,want] of [[9,10,true],[10,10,true],[10.01,10,false],[9,0,false],[9,null,false],[NaN,10,false],[0,10,false]])assert.equal(ctx.listingTrendPeakMatch({ask,peak}),want);});

test('restoring a trend result restores the selected peak filter state',()=>{const attrs={},button={style:{},setAttribute:(k,v)=>attrs[k]=v};const c=vm.createContext({document:{getElementById:()=>button}});vm.runInContext(html.slice(html.indexOf('function syncListingTrendBelowPeak('),html.indexOf('function listingTrendBelowPeakToggle(')),c);c.syncListingTrendBelowPeak(true);assert.equal(attrs['aria-pressed'],'true');c.syncListingTrendBelowPeak(false);assert.equal(attrs['aria-pressed'],'false');assert.match(html,/\.listing-below-peak-toggle\[aria-pressed="true"\]/);});
