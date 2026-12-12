import {readFileSync} from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const page = read('../index.html');
const link = '<link rel="stylesheet" href="/assets/analysis.css">';
if (!page.includes(link)) throw Error('분석 화면 스타일 연결 누락');
export const analysisPage = page.replace(link, () => '<style>'+read('../assets/analysis.css')+'</style>');
