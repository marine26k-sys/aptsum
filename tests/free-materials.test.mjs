import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleMaterials, MAX_FILE_SIZE } from '../netlify/functions/materials.mjs';
import { sign, STATS_COOKIE_NAME } from '../shared/sessions.mjs';

const mainHtml=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const applyHtml=readFileSync(new URL('../apply.html',import.meta.url),'utf8');
const statsHtml=readFileSync(new URL('../stats.html',import.meta.url),'utf8');
const materialsHtml=readFileSync(new URL('../materials.html',import.meta.url),'utf8');
const redirects=readFileSync(new URL('../_redirects',import.meta.url),'utf8');
const secret='synthetic-materials-session-secret';
function memoryStore(){
 const values=new Map();
 const metadata=new Map();
 return {
  values,
  async list({prefix=''}){return {blobs:[...values.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key}))};},
  async get(key,{type}={}){const value=values.get(key);if(value===undefined)return null;if(type==='json')return structuredClone(value);return value;},
  async getMetadata(key){return values.has(key)?{etag:'synthetic-etag',metadata:structuredClone(metadata.get(key)||{})}:null;},
  async getWithMetadata(key,{type}={}){const value=values.get(key);return value===undefined?null:{data:type==='blob'?value:value,etag:'synthetic-etag',metadata:structuredClone(metadata.get(key)||{})};},
  async set(key,value,options={}){values.set(key,value);if(options.metadata)metadata.set(key,structuredClone(options.metadata));},
  async setJSON(key,value){values.set(key,structuredClone(value));},
  async delete(key){values.delete(key);metadata.delete(key);},
 };
}
function request(path='/api/materials',{method='GET',body,headers={}}={}){
 return new Request(`https://aptsum.test${path}`,{method,body,headers});
}
function adminHeaders(extra={}){
 const payload=Buffer.from(JSON.stringify({kind:'stats',version:1})).toString('base64url');
 return {cookie:`${STATS_COOKIE_NAME}=${payload}.${sign(payload,secret)}`,origin:'https://aptsum.test',...extra};
}
function uploadRequest(file,{filename='무료자료.pdf',headers=adminHeaders()}={}){
 const form=new FormData();form.append('file',file,filename);
 return request('/api/materials',{method:'POST',body:form,headers});
}
function sampleUploadRequest(file,{filename='선별 샘플.html',headers=adminHeaders()}={}){
 const form=new FormData();form.append('kind','selection-sample');form.append('file',file,filename);
 return request('/api/materials',{method:'POST',body:form,headers});
}

test('무료 자료실은 비즈니스 배너 아래 연결되고 통계 관리자 화면에서 파일을 관리한다',()=>{
 assert.ok(mainHtml.indexOf('href="/business"')<mainHtml.indexOf('href="/free"'));
 assert.match(applyHtml,/href="\/api\/materials\?sample=1"/);
 assert.match(applyHtml,/fetch\('\/api\/materials\?sample=info'/);
 assert.match(mainHtml,/무료 자료실/);assert.match(redirects,/^\/free \/materials\.html 200$/m);assert.match(redirects,/^\/materials \/free 301!$/m);
 assert.match(materialsHtml,/<link rel="canonical" href="https:\/\/aptsum\.kr\/free">/);
 assert.doesNotMatch(materialsHtml,/자료 이용에 관한 문의|이용 문의|이메일로 연락해 주세요/);
 assert.match(statsHtml,/id="materialsUploadForm"/);assert.match(statsHtml,/initMaterialsAdmin\(\)/);
 assert.match(statsHtml,/id="selectionSampleForm"/);assert.match(statsHtml,/initSelectionSampleAdmin\(\)/);
 assert.match(materialsHtml,/class="logo"[^]*class="brand-mark"[^]*class="brand-copy"[^]*무료 자료실/);
 assert.match(materialsHtml,/\.wrap > header \.logo\{justify-content:flex-start;align-items:flex-start;text-align:left\}/);
 assert.doesNotMatch(mainHtml,/href="\/materials"[^]*?aria-hidden="true">↓/);
 assert.match(statsHtml,/accept="\.html,\.htm,/);
 assert.match(materialsHtml,/\/api\/materials\?download=\$\{encodeURIComponent\(file\.id\)\}/);
});

test('실매물 신청 샘플은 관리자 업로드 파일을 보여주고 등록 파일이 없으면 기본 샘플로 돌아간다',async()=>{
 const store=memoryStore();
 const fallback=await handleMaterials(request('/api/materials?sample=1'),{secret,accessCode:'synthetic-code',store});
 assert.equal(fallback.status,302);assert.equal(fallback.headers.get('location'),'https://aptsum.test/samples/selection-sample.html');
 const defaultLabel=await handleMaterials(request('/api/materials?sample=info'),{secret,accessCode:'synthetic-code',store});
 assert.equal((await defaultLabel.json()).name,null);
 const privateMeta=await handleMaterials(request('/api/materials?sample=meta'),{secret,accessCode:'synthetic-code',store});
 assert.equal(privateMeta.status,401);
 const uploaded=await handleMaterials(sampleUploadRequest(new Blob(['<h1>새 샘플</h1><script>document.title="샘플"</script>'])),{secret,accessCode:'synthetic-code',store});
 assert.equal(uploaded.status,200);const {file}=await uploaded.json();assert.equal(file.name,'선별 샘플.html');
 const adminMeta=await handleMaterials(request('/api/materials?sample=meta',{headers:adminHeaders()}),{secret,accessCode:'synthetic-code',store});
 assert.deepEqual((await adminMeta.json()).file,file);
 const publicLabel=await handleMaterials(request('/api/materials?sample=info'),{secret,accessCode:'synthetic-code',store});
 assert.equal((await publicLabel.json()).name,file.name);
 const preview=await handleMaterials(request('/api/materials?sample=1'),{secret,accessCode:'synthetic-code',store});
 assert.equal(preview.status,200);assert.equal(await preview.text(),'<h1>새 샘플</h1><script>document.title="샘플"</script>');
 assert.equal(preview.headers.get('content-type'),'text/html; charset=utf-8');
 assert.equal(preview.headers.get('content-disposition'),'inline; filename="selection-sample.html"');assert.match(preview.headers.get('content-security-policy'),/sandbox allow-scripts/);
 const badType=await handleMaterials(sampleUploadRequest(new Blob(['x']),{filename:'sample.pdf'}),{secret,accessCode:'synthetic-code',store});
 assert.equal(badType.status,415);
 const reset=await handleMaterials(request('/api/materials',{method:'POST',headers:{...adminHeaders(),'content-type':'application/json'},body:JSON.stringify({action:'delete-sample'})}),{secret,accessCode:'synthetic-code',store});
 assert.equal(reset.status,200);
 const restored=await handleMaterials(request('/api/materials?sample=1'),{secret,accessCode:'synthetic-code',store});
 assert.equal(restored.status,302);assert.equal(restored.headers.get('location'),'https://aptsum.test/samples/selection-sample.html');
});

test('무료 자료 목록과 파일 다운로드는 공개되고 저장된 원본 바이트를 반환한다',async()=>{
 const store=memoryStore();
 const uploaded=await handleMaterials(uploadRequest(new Blob(['자료 내용']),{filename:'시장 자료.pdf'}),{secret,accessCode:'synthetic-code',store});
 assert.equal(uploaded.status,201);
 const {file}=await uploaded.json();
 const listed=await handleMaterials(request(),{secret,accessCode:'synthetic-code',store});
 assert.equal(listed.status,200);assert.deepEqual((await listed.json()).files.map(({id,name,size})=>({id,name,size})),[{id:file.id,name:'시장 자료.pdf',size:13}]);
 const downloaded=await handleMaterials(request(`/api/materials?download=${file.id}`),{secret,accessCode:'synthetic-code',store});
 assert.equal(downloaded.status,200);assert.equal(await downloaded.text(),'자료 내용');
 assert.match(downloaded.headers.get('content-disposition'),/attachment; filename="download\.pdf"; filename\*=UTF-8''/);
 assert.equal(downloaded.headers.get('x-content-type-options'),'nosniff');
});

test('자료 업로드·삭제는 유효한 방문자 통계 관리자 세션만 가능하다',async()=>{
 const store=memoryStore();
 const denied=await handleMaterials(uploadRequest(new Blob(['x']),{headers:{origin:'https://aptsum.test'}}),{secret,accessCode:'synthetic-code',store});
 assert.equal(denied.status,401);assert.equal(store.values.size,0);
 const uploaded=await handleMaterials(uploadRequest(new Blob(['공개 자료'])),{secret,accessCode:'synthetic-code',store});
 const {file}=await uploaded.json();
 const removed=await handleMaterials(request('/api/materials',{method:'POST',headers:{...adminHeaders(),'content-type':'application/json'},body:JSON.stringify({action:'delete',id:file.id})}),{secret,accessCode:'synthetic-code',store});
 assert.equal(removed.status,200);assert.equal(store.values.size,0);
 const missing=await handleMaterials(request(`/api/materials?download=${file.id}`),{secret,accessCode:'synthetic-code',store});
 assert.equal(missing.status,404);
});

test('자료실은 허용한 문서 형식과 4MB 이하 파일만 저장하고 업로드 출처를 확인한다',async()=>{
 const store=memoryStore();
 const htmlUpload=await handleMaterials(uploadRequest(new Blob(['<h1>안내</h1>']),{filename:'무료안내.html'}),{secret,accessCode:'synthetic-code',store});
 assert.equal(htmlUpload.status,201);
 const {file:htmlFile}=await htmlUpload.json();
 const htmlDownload=await handleMaterials(request(`/api/materials?download=${htmlFile.id}`),{secret,accessCode:'synthetic-code',store});
 assert.equal(htmlDownload.headers.get('content-type'),'text/html; charset=utf-8');
 assert.match(htmlDownload.headers.get('content-disposition'),/attachment/);
 const storedBeforeRejectedUploads=store.values.size;
 const badType=await handleMaterials(uploadRequest(new Blob(['unsafe']),{filename:'script.js'}),{secret,accessCode:'synthetic-code',store});
 assert.equal(badType.status,415);
 const tooLarge=await handleMaterials(uploadRequest(new Blob([new Uint8Array(MAX_FILE_SIZE+1)])),{secret,accessCode:'synthetic-code',store});
 assert.equal(tooLarge.status,413);
 const crossOrigin=await handleMaterials(uploadRequest(new Blob(['x']),{headers:adminHeaders({origin:'https://attacker.test'})}),{secret,accessCode:'synthetic-code',store});
 assert.equal(crossOrigin.status,403);assert.equal(store.values.size,storedBeforeRejectedUploads);
 const noCode=await handleMaterials(uploadRequest(new Blob(['x'])),{secret,accessCode:'',store});
 assert.equal(noCode.status,503);
});
