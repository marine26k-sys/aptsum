import {analysisPage} from './analysis-page.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const html=analysisPage;
function setup(){const rows=[],saved=[],addButton={disabled:false,setAttribute(name,value){this[name]=value;}};const c=vm.createContext({sel:{value:'41820'},regionSelectHTML:()=>'',setCmpRowLawd:(row,lawd)=>{row.select.value=lawd;saved.push(lawd);},document:{querySelectorAll:()=>rows,createElement:()=>({select:{value:''},querySelector(){return this.select;}}),getElementById:id=>id==='addRow'?addButton:{appendChild:row=>rows.push(row)}}});vm.runInContext(html.slice(html.indexOf('function addCmpRow('),html.indexOf('// ═══ 데이터 조회:',html.indexOf('function addCmpRow('))),c);return {c,rows,saved,addButton};}
test('added compare rows start without a region and stop at five complexes',()=>{const {c,rows,saved,addButton}=setup();c.addCmpRow();assert.equal(saved[0],'');rows[0].select.value='ALL:경기';c.addCmpRow();assert.equal(saved[1],'');rows[1].select.value='CITYALL:안양';c.addCmpRow();assert.equal(saved[2],'');rows[2].select.value='41173';c.addCmpRow();assert.equal(saved[3],'');c.addCmpRow();assert.equal(saved[4],'');assert.equal(rows.length,5);assert.equal(addButton.disabled,true);c.addCmpRow();assert.equal(rows.length,5);rows.pop();c.syncCmpAddButton();assert.equal(addButton.disabled,false);});
test('comparison controls place the add button directly below rows and expose the period slider',()=>{
 const rows=html.indexOf('id="cmpRows"'),button=html.indexOf('id="addRow"'),help=html.indexOf('id="compareSearchHelp"');
 assert.ok(button>rows&&button<help);
 assert.match(html,/const periodSliderOnly=mode==='complex'\|\|mode==='compare'/);
 assert.match(html,/analysis-filter-group\.analysis-period-only>\.ls-filters:not\(#monthsNSlider\)/);
});
test('comparison palette assigns a distinct color to each of five complexes',()=>{
 const match=html.match(/const CMP_COLORS = \[([^\]]+)\]/);
 const colors=[...match[1].matchAll(/'(#\w{6})'/g)].map(x=>x[1]);
 assert.equal(colors.length,5);assert.equal(new Set(colors).size,5);
 assert.doesNotMatch(html,/CMP_COLORS\[i%4\]/);
});
test('a deliberately unselected region stays unselected on the next row',()=>{const {c,rows,saved}=setup();c.addCmpRow();rows[0].select.value='';c.addCmpRow();assert.equal(saved[1],'');});
