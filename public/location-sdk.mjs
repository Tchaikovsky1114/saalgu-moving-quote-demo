// External providers own their DOM. Never send the user's detailed address to a map provider.
const scripts=new Map(),mounted=new WeakMap(),geocodes=new Map();
function script(url){
 if(scripts.has(url))return scripts.get(url);
 const p=new Promise((resolve,reject)=>{
  const tag=document.createElement('script');tag.src=url;tag.async=true;
  const timer=setTimeout(()=>{tag.remove();reject(Error('SDK timeout'))},15000);
  tag.onload=()=>{clearTimeout(timer);resolve()};tag.onerror=()=>{clearTimeout(timer);tag.remove();reject(Error('SDK load'))};document.head.append(tag);
 }).catch(err=>{scripts.delete(url);throw err});scripts.set(url,p);return p;
}
function status(host,label,retry){
 host.replaceChildren();const box=document.createElement('div');box.className='location-status';box.setAttribute('role','status');box.textContent=label;
 if(retry){const b=document.createElement('button');b.type='button';b.className='text-btn orange';b.textContent='다시 시도';b.addEventListener('click',retry);box.append(b)}
 host.append(box);
}
export function normalizeAddress(data){
 const roadAddress=String(data.roadAddress||data.autoRoadAddress||'').trim(),jibunAddress=String(data.jibunAddress||data.autoJibunAddress||'').trim();
 const base=roadAddress||jibunAddress||String(data.address||'').trim();
 if(!base)throw Error('주소를 선택해 주세요.');
 const buildingName=String(data.buildingName||'').trim();
 return {label:(buildingName&&!base.includes(buildingName)?buildingName+' · '+base:base).slice(0,200),roadAddress,jibunAddress,buildingName,zonecode:String(data.zonecode||''),buildingCode:String(data.buildingCode||''),addressSource:'postcode'};
}
export function mountPostcode(host,onSelect){
 if(!host||mounted.has(host))return;
 const run=async()=>{
  mounted.set(host,'loading');status(host,'주소 검색을 불러오는 중…');
  try{
   await script('https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js');
   if(!host.isConnected)return;
   const Postcode=window.kakao?.Postcode||window.daum?.Postcode;
   if(!Postcode)throw Error('postcode unavailable');
   host.replaceChildren();
   new Postcode({width:'100%',height:'100%',oncomplete:data=>{if(host.isConnected)onSelect(normalizeAddress(data))}}).embed(host,{autoClose:false});
   mounted.set(host,'ready');
  }catch{if(host.isConnected){mounted.set(host,'error');status(host,'주소 검색을 불러오지 못했어요.',run)}}
 };run();
}
let sdkPromise;
async function loadMap(){
 if(!sdkPromise)sdkPromise=(async()=>{
  const config=await fetch('/api/map-config',{cache:'no-store'}).then(r=>r.ok?r.json():Promise.reject(Error('map config')));
  if(!config.appKey)throw Error('map not configured');
  await script('https://dapi.kakao.com/v2/maps/sdk.js?appkey='+encodeURIComponent(config.appKey)+'&autoload=false&libraries=services');
  return await new Promise((resolve,reject)=>{
   const sdk=window.kakao?.maps;if(!sdk?.load){reject(Error('map SDK unavailable'));return}
   const timer=setTimeout(()=>reject(Error('map SDK timeout')),15000);
   sdk.load(()=>{clearTimeout(timer);sdk.services?.Geocoder?resolve(sdk):reject(Error('geocoder unavailable'))});
  });
 })().catch(err=>{sdkPromise=null;throw err});
 return sdkPromise;
}
async function geocode(sdk,address){
 if(geocodes.has(address))return geocodes.get(address);
 const promise=new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('geocode timeout')),10000);
  new sdk.services.Geocoder().addressSearch(address,(results,s)=>{
   clearTimeout(timer);
   const result=results?.[0],lat=Number(result?.y),lng=Number(result?.x);
   if(s!==sdk.services.Status.OK||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<32||lat>40||lng<124||lng>133)reject(Error('not found'));
   else resolve({lat,lng});
  });
 }).catch(err=>{geocodes.delete(address);throw err});
 if(geocodes.size>=64)geocodes.delete(geocodes.keys().next().value);
 geocodes.set(address,promise);
 return promise;
}
export function mapPoints(x,k,both=false){
 const keys=k==='origin'&&!both?['origin']:['origin','destination'];
 return keys.flatMap(key=>{
  const a=x[key];const address=a?.roadAddress||a?.jibunAddress||a?.label?.split(' · ').at(-1);
  return address?[{key,address}]:[];
 });
}
async function mountMap(host,spec,state){
 host.dataset.mapState='loading';host.dataset.mapPoints='0';status(host,'지도 불러오는 중…');
 try{
  const sdk=await loadMap();
  const results=await Promise.allSettled(spec.map(async point=>({...point,...await geocode(sdk,point.address)})));
  if(!host.isConnected||mounted.get(host)!==state)return;
  const points=results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
  if(!points.length){host.dataset.mapState='error';status(host,'주소의 지도 위치를 찾지 못했어요.',()=>mountMap(host,spec,state));return}
  host.replaceChildren();
  const surface=document.createElement('div');surface.className='map-surface';surface.setAttribute('role','img');surface.setAttribute('aria-label',points.map(p=>(p.key==='origin'?'출발지 ':'도착지 ')+p.address).join(', '));host.append(surface);
  const center=new sdk.LatLng(points[0].lat,points[0].lng);
  const map=new sdk.Map(surface,{center,level:3,draggable:false,scrollwheel:false});
  const bounds=new sdk.LatLngBounds();
  for(const p of points){
   const pos=new sdk.LatLng(p.lat,p.lng);bounds.extend(pos);
   const pin=document.createElement('div');pin.className='map-pin '+(p.key==='destination'?'end':'start');pin.textContent=p.key==='origin'?'출발':'도착';
   new sdk.CustomOverlay({position:pos,content:pin,yAnchor:1,zIndex:p.key==='origin'?3:4,map});
  }
  let width=surface.clientWidth,height=surface.clientHeight,resizeFrame=0;
  const centerOrBounds=()=>{if(points.length>1&&!(points[0].lat===points[1].lat&&points[0].lng===points[1].lng))map.setBounds(bounds,32,32,30,32);else map.setCenter(center)};
  centerOrBounds();
  if(typeof ResizeObserver!=='undefined'){
   state.resize?.disconnect();
   state.resize=new ResizeObserver(()=>{
    if(!surface.isConnected||resizeFrame)return;
    resizeFrame=requestAnimationFrame(()=>{resizeFrame=0;if(!surface.isConnected)return;const w=surface.clientWidth,h=surface.clientHeight;if(w===width&&h===height)return;width=w;height=h;map.relayout();centerOrBounds();});
   });
   state.resize.observe(surface);
   state.dispose=()=>{state.resize.disconnect();if(resizeFrame)cancelAnimationFrame(resizeFrame)};
  }
  const links=document.createElement('div');links.className='map-links';
  points.forEach(p=>{const a=document.createElement('a');a.href='https://map.kakao.com/link/map/'+encodeURIComponent(p.key==='origin'?'출발지':'도착지')+','+p.lat+','+p.lng;a.target='_blank';a.rel='noopener noreferrer';a.textContent=(p.key==='origin'?'출발지':'도착지')+' 지도 보기 ↗';links.append(a)});
  if(points.length!==spec.length){const hint=document.createElement('span');hint.textContent='일부 위치를 확인하지 못했어요.';links.append(hint)}
  host.append(links);host.dataset.mapPoints=String(points.length);host.dataset.mapState=points.length===spec.length?'ready':'partial';
 }catch{if(host.isConnected&&mounted.get(host)===state){host.dataset.mapState='error';status(host,'지도를 불러오지 못했어요.',()=>mountMap(host,spec,state))}}
}
const activeMaps=new Set();
function queueMap(host,state){
 if(state.started||!host.isConnected||mounted.get(host)!==state)return;
 state.started=true;
 // Show stable space immediately; run external SDK initialization after question animation's first paint.
 const run=()=>{if(host.isConnected&&mounted.get(host)===state)mountMap(host,JSON.parse(state.signature),state)};
 state.frame=requestAnimationFrame(()=>{state.frame=0;if(typeof requestIdleCallback==='function')state.idle=requestIdleCallback(run,{timeout:240});else state.timer=setTimeout(run,100)});
}
const mapObserver=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
 for(const entry of entries){if(!entry.isIntersecting)continue;const host=entry.target;mapObserver.unobserve(host);const state=mounted.get(host);if(state)queueMap(host,state);}
},{rootMargin:'250px 0px'});
function disposeMap(host,state){
 mapObserver?.unobserve(host);
 state?.dispose?.();state?.resize?.disconnect();
 if(state?.frame)cancelAnimationFrame(state.frame);
 if(state?.idle&&typeof cancelIdleCallback==='function')cancelIdleCallback(state.idle);
 if(state?.timer)clearTimeout(state.timer);
}
export function syncMaps(root){
 for(const host of activeMaps)if(!host.isConnected){disposeMap(host,mounted.get(host));activeMaps.delete(host)}
 for(const host of root.querySelectorAll('[data-map-spec]')){
  const signature=host.dataset.mapSpec,old=mounted.get(host);
  if(old?.signature===signature)continue;
  disposeMap(host,old);const state={signature,started:false};mounted.set(host,state);activeMaps.add(host);
  host.dataset.mapState='loading';host.dataset.mapPoints='0';status(host,'지도 불러오는 중…');
  if(mapObserver)mapObserver.observe(host);else queueMap(host,state);
 }
}
