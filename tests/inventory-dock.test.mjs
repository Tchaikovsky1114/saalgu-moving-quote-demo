import {chooseSelect} from './select-helper.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { chromium, webkit } from 'playwright';
import * as D from '../public/domain.mjs';
const tmp=await mkdtemp(join(tmpdir(),'saalgu-dock-'));
let server,url=process.env.DEMO_URL;
const results=[];
await mkdir('artifacts/v21-dock',{recursive:true});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
if(!url){
  server=spawn(process.execPath,['server.mjs'],{env:{...process.env,DATA_DIR:tmp,HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','pipe']});
  url=await new Promise((resolve,reject)=>{let t=setTimeout(()=>reject(Error('server start timeout')),10000);server.stdout.on('data',v=>{let m=v.toString().match(/listening on 127\.0\.0\.1:(\d+)/);if(m){clearTimeout(t);resolve('http://127.0.0.1:'+m[1])}});server.once('error',reject);server.once('exit',c=>reject(Error('server exited '+c)));});
}
const click=(p,s)=>p.locator(s).first().click();
const draft=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const dock=p=>p.locator('#footer .inventory-dock');
const mode=async(p,m,n)=>{await dock(p).waitFor();assert.equal(await dock(p).getAttribute('data-mode'),m);assert.equal(await dock(p).getAttribute('data-count'),String(n));assert.equal(await p.locator('#footer .dock-preview').count(),m==='rich'?1:0);};
const choose=async(p,path,val)=>{const l=p.locator('dialog [data-action="choose"][data-path="'+path+'"]');const i=await l.evaluateAll((els,v)=>els.findIndex(e=>JSON.parse(e.dataset.value)===v),val);assert.ok(i>=0,path+' '+val);await l.nth(i).click()};
const close=async p=>{await click(p,'dialog .dialog-footer [data-action="modal-cancel"]');await p.locator('dialog[open]').waitFor({state:'hidden'});await pause(80)};
const row=async(p,id,rows)=>{
 const l=p.locator('main [data-action="open-item"][data-id="'+id+'"]');
 await l.scrollIntoViewIfNeeded();let y=await p.evaluate(()=>scrollY);
 const order=await p.locator('main .catalog-row').evaluateAll(els=>els.map(e=>e.dataset.id));
 await l.click();await p.locator('dialog[open]').waitFor();
 for(let i=0;i<rows.length;i++){const [variant,spec,qty]=rows[i];if(i)await click(p,'dialog [data-action="add-editor-row"]');const sel=p.locator('dialog [data-bind="rows.'+i+'.variantId"]');if(await sel.count())await chooseSelect(sel,variant);if(spec)await choose(p,'rows.'+i+'.spec',spec);await p.locator('dialog [data-bind="rows.'+i+'.quantity"]').fill(String(qty));}
 await click(p,'dialog [data-action="modal-apply"]');await p.locator('dialog[open]').waitFor({state:'hidden'});await pause(100);
 assert.deepEqual(await p.locator('main .catalog-row').evaluateAll(els=>els.map(e=>e.dataset.id)),order);
 assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<=5,'scroll moved after selecting '+id);
};
async function geometry(p,w,h){
 await p.setViewportSize({width:w,height:h});await p.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.layout')).paddingBottom)>=document.querySelector('#footer').getBoundingClientRect().height,{},{timeout:1800}).catch(()=>{});
 const g=await p.evaluate(()=>{const footer=document.querySelector('#footer').getBoundingClientRect(),next=document.querySelector('#footer [data-action="confirm-card"]').getBoundingClientRect(),body=document.querySelector('.layout');return {overflow:document.documentElement.scrollWidth>innerWidth+1,footer:footer.height,available:footer.top,visible:next.bottom<=innerHeight+1&&next.top>=footer.top,layoutPad:parseFloat(getComputedStyle(body).paddingBottom)}});
 console.log('geometry',w,h,JSON.stringify(g));assert.ok(!g.overflow,w+' horizontal overflow');assert.ok(g.visible,w+' CTA offscreen');assert.ok(g.layoutPad>=g.footer,w+' insufficient bottom padding');assert.ok(g.available>h*.35,w+' dock occupies too much viewport');return g;
}
try{
 for(const engine of ['chromium','webkit']){
  let browser=await (engine==='chromium'?chromium.launch({headless:true,channel:process.platform==='darwin'?'chrome':undefined}):webkit.launch({headless:true}));
  try{
   const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
   const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(String(e)));
   const seed=D.blank();Object.assign(seed,{sizeBand:'under10',moveType:'general',currentStep:3,revision:1});Object.assign(seed.origin,{label:'서울시청',floor:'3',method:'elevator'});Object.assign(seed.destination,{label:'송파구청',floor:'3',method:'elevator'});
   await ctx.addInitScript(x=>{if(!localStorage.getItem('saalgu-demo-draft-v1'))localStorage.setItem('saalgu-demo-draft-v1',JSON.stringify(x))},seed);
   await p.goto(url);await mode(p,'empty',0);
   await click(p,'[data-action="tab"][data-id="furniture"]');
   await row(p,'chair',[['chair_3','',10]]);
   await mode(p,'compact',1);
   assert.equal((await draft(p)).items[0].quantity,10);
   await click(p,'[data-action="tab"][data-id="large_appliance"]');
   await row(p,'refrigerator',[['side_by_side','2도어',2],['side_by_side','4도어',1],['small_fridge','',1]]);
   await mode(p,'compact',4);
   await click(p,'[data-action="tab"][data-id="furniture"]');
   await row(p,'drawer',[['wood_drawer','4단',2]]);
   await mode(p,'rich',5);assert.ok((await dock(p).innerText()).includes('16개'));
   assert.ok((await p.locator('.dock-preview-chip').first().innerText()).includes('서랍장'));
   for(const [w,h] of [[320,568],[375,667],[390,844],[430,932],[844,390]])await geometry(p,w,h);
   await p.setViewportSize({width:390,height:844});await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:'artifacts/v21-dock/'+engine+'-collapsed.png'});
   await click(p,'#footer [data-action="open-list"]');await p.locator('dialog[open][data-kind="list"]').waitFor();
   assert.equal(await p.locator('dialog[open]').count(),1);assert.equal(await p.locator('.selected-row').count(),5);await p.screenshot({path:'artifacts/v21-dock/'+engine+'-expanded.png'});
   const chair=(await draft(p)).items.find(i=>i.variantId==='chair_3');
   await click(p,'[data-action="summary-qty"][data-id="'+chair.id+'"][data-delta="1"]');
   assert.equal((await draft(p)).items.find(i=>i.id===chair.id).quantity,11);
   await click(p,'[data-action="summary-delete"][data-id="'+chair.id+'"]');await p.locator('dialog[data-kind="delete"]').waitFor();
   await click(p,'dialog .dialog-footer [data-action="modal-cancel"]');await p.locator('dialog[data-kind="list"]').waitFor();assert.equal((await draft(p)).items.length,5);
   const fridge=(await draft(p)).items.find(i=>i.variantId==='side_by_side'&&i.specification.value==='2도어');
   await click(p,'dialog [data-action="edit-item"][data-id="'+fridge.id+'"]');await p.locator('dialog[data-kind="item"]').waitFor();
   assert.equal(await p.locator('dialog .editor-line').count(),1);await choose(p,'rows.0.spec','3도어');await click(p,'dialog [data-action="modal-apply"]');await p.locator('dialog[data-kind="list"]').waitFor();
   let saved=await draft(p);assert.equal(saved.items.find(i=>i.id===fridge.id).specification.value,'3도어');assert.equal(saved.items.filter(i=>i.baseId==='refrigerator').length,3);assert.ok(saved.items.some(i=>i.specification.value==='4도어'));
   const drawer=saved.items.find(i=>i.baseId==='drawer');
   await click(p,'dialog [data-action="summary-delete"][data-id="'+drawer.id+'"]');await click(p,'dialog [data-action="delete-confirm"]');await p.locator('dialog[data-kind="list"]').waitFor();
   assert.equal((await draft(p)).items.length,4);await close(p);await mode(p,'compact',4);
   await p.locator('#catalog-search').fill('게이밍의자');assert.equal(await p.locator('main .catalog-row').count(),1);assert.equal(await p.locator('#catalog-result-count').innerText(),'1개 품목');assert.equal(await p.locator('#catalog-category-actions button').count(),0);
   await click(p,'[data-action="clear-search"]');assert.equal(await p.locator('#catalog-search').inputValue(),'');assert.ok(await p.locator('main .catalog-row').count()>1);
   await p.reload();await mode(p,'compact',4);assert.equal((await draft(p)).items.find(i=>i.id===chair.id).quantity,11);assert.deepEqual(errors,[]);
   console.log('PASS',engine,'empty/compact/rich; qty10; 4→5→4; catalog order; scroll; 5 viewports; exact variant edit; delete/cancel; search; reload');
   results.push({engine,passed:true});await ctx.close();
  }catch(e){results.push({engine,passed:false,error:String(e)});console.error('FAIL',engine,e.stack);process.exitCode=1;}
  finally{await browser.close();}
 }
 await writeFile('artifacts/v21-dock/results.json',JSON.stringify({url,results},null,2));
}finally{if(server){server.kill('SIGTERM');await once(server,'exit').catch(()=>{})}await rm(tmp,{recursive:true,force:true});}

