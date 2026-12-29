import {readFile} from 'node:fs/promises';
import type {ServerResponse} from 'node:http';
export async function frontend(path:string,method:string|undefined,res:ServerResponse){
   if(method==='GET' && ['/','/departments.css','/departments.js','/app.js','/readiness.js','/styles.css','/dashboard.js','/academy.js','/learning.js','/academy.css','/dashboard.css'].includes(path)){
    const file=path==='/'?'index.html':path.slice(1);const data=await readFile(new URL(`../../console/${file}`,import.meta.url));
    res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.js')?'text/javascript':'text/css','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(data);return;
   }
}

export const checkAssets=()=>readFile(new URL('../../console/index.html',import.meta.url));
