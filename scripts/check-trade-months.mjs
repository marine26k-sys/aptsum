import {readdir, readFile} from 'node:fs/promises';
import {inspectTradeMonth} from '../shared/trade-integrity.mjs';
let errors=0, files=0, trades=0, warnings=0;
for (const kind of ['analyze','presale','rent']) {
  const root=new URL(`../data/${kind}/`,import.meta.url);
  for(const dir of await readdir(root,{withFileTypes:true})){
    if(!dir.isDirectory())continue;
    const folder=new URL(dir.name+'/',root);
    for(const name of await readdir(folder)){
      if(!name.endsWith('.json'))continue;
      files++;
      try{
        const {ym,items}=JSON.parse(await readFile(new URL(name,folder),'utf8'));
        if(name!==ym+'.json')throw Error('파일명과 거래 월 불일치');
        const {zeroDeposits}=inspectTradeMonth(kind,ym,items);
        if(zeroDeposits)console.warn(kind,dir.name,ym,'보증금 0 표시',zeroDeposits);
        warnings+=zeroDeposits;
        trades+=items.length;
      }catch(e){
        errors++;
        if(errors<=15)console.error(kind,dir.name,name,e instanceof SyntaxError?'JSON 오류':e.message);
      }
    }
  }
}
console.log({files,trades,warnings,errors});
if(errors || !files) process.exitCode=1;
