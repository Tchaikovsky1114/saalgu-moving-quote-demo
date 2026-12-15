import {drivingRoute} from './route.mjs';
import http from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {migrateCatalogRows,validateApplication,enrich,basePrice,safeStoredContact} from './public/domain.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const catalog=JSON.parse(await readFile(path.join(root,'public','catalog.json'),'utf8'));
const store=process.env.DATA_DIR||path.join(root,'data');await mkdir(store,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(store,'applications.sqlite'));db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS applications(id TEXT PRIMARY KEY, idempotency_key TEXT UNIQUE NOT NULL, payload_hash TEXT NOT NULL, payload TEXT NOT NULL, saved_at TEXT NOT NULL);`);
const insert=db.prepare('INSERT INTO applications(id,idempotency_key,payload_hash,payload,saved_at) VALUES(?,?,?,?,?)'), get=db.prepare('SELECT id,payload_hash,saved_at FROM applications WHERE idempotency_key=?');
const publicFiles={'/':'index.html','/index.html':'index.html','/styles.css':'styles.css','/app.mjs':'app.mjs','/domain.mjs':'domain.mjs','/flow-motion.mjs':'flow-motion.mjs','/location-sdk.mjs':'location-sdk.mjs','/select-control.mjs':'select-control.mjs','/catalog.json':'catalog.json','/favicon.svg':'favicon.svg'};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml'};
const requests=new Map();
function rateLimited(key){const now=Date.now();for(const [k,v] of requests)if(v.until<now)requests.delete(k);let v=requests.get(key);if(!v){v={count:0,until:now+60_000};requests.set(key,v);}return ++v.count>60;}
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let n=0,parts=[];for await(const chunk of req){n+=chunk.length;if(n>262144){let e=new Error('요청 데이터가 너무 커요.');e.status=413;throw e;}parts.push(chunk);}try{return JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{let e=new Error('JSON 형식을 확인해 주세요.');e.status=400;throw e;}}
function stable(o){return o===null||typeof o!=='object'?JSON.stringify(o):Array.isArray(o)?'['+o.map(stable).join(',')+']':'{'+Object.keys(o).sort().filter(k=>o[k]!==undefined).map(k=>JSON.stringify(k)+':'+stable(o[k])).join(',')+'}';}
const srv=http.createServer(async(req,res)=>{res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' https://t1.kakaocdn.net https://dapi.kakao.com https://*.kakaocdn.net https://*.daumcdn.net; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://*.kakaocdn.net https://*.daumcdn.net https://*.kakao.com; connect-src 'self' https://*.kakao.com https://*.kakaocdn.net https://*.daumcdn.net; frame-src https://*.kakao.com https://*.daum.net https://*.kakaocdn.net; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");let url;try{url=new URL(req.url,'http://localhost')}catch{return json(res,400,{error:'잘못된 경로'})}try{
if(req.method==='POST'&&url.pathname==='/api/route'){
 if(rateLimited('route:'+req.socket.remoteAddress))return json(res,429,{error:'요청이 많아요.'});
 if(req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)return json(res,403,{error:'같은 웹사이트에서만 요청할 수 있어요.'});
 if(!String(req.headers['content-type']).includes('application/json'))return json(res,415,{error:'JSON 요청이 필요해요.'});
 const result=await drivingRoute(await body(req),process.env.KAKAO_ROUTE_REST_KEY);return json(res,result.status,result.data);
 }
 if(req.method==='GET'&&url.pathname==='/api/map-config')return json(res,200,{provider:'kakao',appKey:process.env.KAKAO_MAP_JS_KEY||null});
if(req.method==='GET'&&url.pathname==='/profile.json'){try{return json(res,200,JSON.parse(await readFile(path.join(root,'public','profile.json'),'utf8')))}catch{return json(res,404,{error:'profile unavailable'})}}
if(req.method==='GET'&&url.pathname==='/health')return json(res,200,{status:'ok',storage:'sqlite',mode:'demo'});
if(req.method==='POST'&&url.pathname==='/api/applications'){
 if(rateLimited(req.socket.remoteAddress||'local'))return json(res,429,{error:'요청이 많아요. 잠시 후 다시 시도해 주세요.'});
 const origin=req.headers.origin;if(origin&&new URL(origin).host!==req.headers.host)return json(res,403,{error:'같은 웹사이트에서만 접수할 수 있어요.'});
 const key=req.headers['idempotency-key'];if(typeof key!=='string'||!/^[-\w]{8,160}$/.test(key))return json(res,400,{error:'신청 식별자가 올바르지 않아요.'});
 if(!String(req.headers['content-type']).includes('application/json'))return json(res,415,{error:'JSON 요청이 필요해요.'});
 const payload=await body(req);let errs;try{if(Array.isArray(payload?.items))migrateCatalogRows(payload);errs=validateApplication(payload,catalog)}catch{errs=['입력 데이터 형식을 확인해 주세요.'];}if(errs.length)return json(res,400,{errors:errs});
 if(payload.status!=='submitted')return json(res,400,{error:'접수 상태를 확인해 주세요.'});
 enrich(payload);payload.quote.amount=basePrice(payload);if(payload.contactSame)delete payload.siteContact;if(payload.moveType!=='storage'){delete payload.storagePacking;delete payload.schedule.deliveryDate;}
 const hash=createHash('sha256').update(stable(payload)).digest('hex');const existing=get.get(key);if(existing){if(existing.payload_hash!==hash)return json(res,409,{error:'같은 신청 번호에 다른 정보가 있어요. 내용을 변경한 뒤 다시 시도해 주세요.'});return json(res,200,{id:existing.id,savedAt:existing.saved_at,replayed:true});}
 const id='SG-'+randomUUID().slice(0,8).toUpperCase()+'-'+randomUUID().slice(0,4).toUpperCase(),savedAt=new Date().toISOString();insert.run(id,key,hash,JSON.stringify(safeStoredContact(payload)),savedAt);return json(res,201,{id,savedAt,replayed:false});
}
if((req.method==='GET'||req.method==='HEAD')&&Object.hasOwn(publicFiles,url.pathname)){const file=path.join(root,'public',publicFiles[url.pathname]),data=await readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(req.method==='HEAD'?undefined:data);return;}
return json(res,404,{error:'요청한 페이지가 없어요.'});
}catch(err){console.error('Request failed:',err.code||err.status||err.name);if(!res.headersSent)json(res,err.status||500,{error:err.status?err.message:'저장 중 오류가 발생했어요. 입력 내용을 유지하고 다시 시도해 주세요.'});else res.end();}});
srv.requestTimeout=20_000;srv.headersTimeout=10_000;srv.listen(Number(process.env.PORT||3000),process.env.HOST||'0.0.0.0',()=>console.log(`Saalgu demo listening on ${srv.address().address}:${srv.address().port}`));
function shutdown(){srv.close(()=>{db.close();process.exit(0)});}process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
