import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { chromium, webkit } from 'playwright';
const url=process.env.DEMO_URL;
if(!url||process.env.RUN_LIVE_WRITE!=='1')throw Error('Set DEMO_URL and RUN_LIVE_WRITE=1 explicitly; tests submit synthetic applications.');
const engine=process.env.BROWSER_ENGINE||'chromium';
const browser=engine==='webkit'?await webkit.launch({headless:true}):await chromium.launch({headless:true,channel:process.platform==='darwin'?'chrome':undefined});
const report=[], failures=[];
await fs.mkdir('artifacts/v2-live',{recursive:true});
const step=async(p,n)=>{await p.waitForFunction(n=>document.querySelector('.step-count')?.textContent.startsWith(String(n+1).padStart(2,'0')),n);};
const click=(p,s)=>p.locator(s).first().click();
const choose=async(p,path,val,scope='main')=>{const l=p.locator(scope+' [data-action="choose"][data-path="'+path+'"]');let i=await l.evaluateAll((els,v)=>els.findIndex(e=>JSON.parse(e.dataset.value)===v),val);assert.ok(i>=0,path+' '+JSON.stringify(val));await l.nth(i).click();};
const next=async(p,n)=>{await click(p,'#footer [data-action="next"]');await step(p,n);};
const draft=p=>p.evaluate(()=>JSON.parse(localStorage.getItem('saalgu-demo-draft-v1')));
const bind=(p,k,v,scope='main')=>p.locator(scope+' [data-bind="'+k+'"]').fill(String(v));
const add=async(p,id,rows)=>{await click(p,'main [data-action="open-item"][data-id="'+id+'"]');await p.locator('dialog[open]').waitFor();for(let i=0;i<rows.length;i++){const r=rows[i];if(i)await click(p,'dialog [data-action="add-editor-row"]');const sel=p.locator('dialog [data-bind="rows.'+i+'.variantId"]');if(await sel.count())await sel.selectOption(r[0]);if(r[1])await choose(p,'rows.'+i+'.spec',r[1],'dialog');await bind(p,'rows.'+i+'.quantity',r[2],'dialog');}await click(p,'dialog [data-action="modal-apply"]');await p.locator('dialog[open]').waitFor({state:'hidden'});};
const overflow=async(p,widths)=>{for(const w of widths){await p.setViewportSize({width:w,height:844});await p.waitForTimeout(30);if(!await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)){console.log('overflow initial',w,await p.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,viewport:visualViewport?.width,offenders:[...document.querySelectorAll('body *')].filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&(b.right>innerWidth+1||b.left< -1)}).slice(0,12).map(el=>({tag:el.tagName,cls:String(el.className),right:el.getBoundingClientRect().right,left:el.getBoundingClientRect().left}))})));await p.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1,null,{timeout:2000}).catch(()=>{});}assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+w+' step '+await p.locator('.step-count').textContent());}await p.setViewportSize({width:390,height:844});};
for(const type of (process.env.E2E_TYPES?.split(',')||['general','half_packing','packing','transport','small_cargo','storage'])){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(String(e)));
  let stage=0;
  try {
    await p.goto(url,{waitUntil:'domcontentloaded'});await step(p,0);
    if(type==='general'){await overflow(p,[320,375,390,430]);await p.screenshot({path:'artifacts/v2-live/01-start.png'});}
    await choose(p,'sizeBand',type==='small_cargo'?'small_cargo':'under10');
    if(type!=='small_cargo')await choose(p,'moveType',type);
    if(type==='storage')await choose(p,'storagePacking','packing');
    if(type==='packing'||type==='storage')await choose(p,'dedicatedPacker',true);
    await next(p,1);stage=1;await click(p,'[data-action="example-addresses"]');
    if(type==='general'){await p.reload({waitUntil:'domcontentloaded'});await step(p,1);assert.ok((await draft(p)).origin.label.includes('서울시청'));await overflow(p,[320,375,390,430]);}
    if(type==='transport'||type==='small_cargo')assert.equal(await p.locator('[data-bind="origin.floor"]').count(),0);
    else{assert.equal(await p.locator('[data-bind="origin.floor"]').inputValue(),'3');}
    await next(p,2);stage=2;await click(p,'[data-action="example-contact"]');
    if(type==='general'){await choose(p,'contactSame',false);await bind(p,'siteContact.name','테스트 담당자');await bind(p,'siteContact.phone','010-0000-0001');}
    await p.locator('main [data-bind="demoConsent"]').check();await next(p,3);stage=3;
    if(type==='general'){
      await p.screenshot({path:'artifacts/v2-live/02-items.png'});
      await add(p,'refrigerator',[['side_by_side','2도어',2],['side_by_side','4도어',1],['small_fridge','',1]]);
      await click(p,'[data-action="tab"][data-id="furniture"]');
      await add(p,'drawer',[['wood_drawer','4단',2],['metal_drawer','3단',1]]);
      await click(p,'main [data-action="open-item"][data-id="drawer"]');await p.screenshot({path:'artifacts/v2-live/03-editor.png'});
      await p.goBack();await p.locator('dialog[open]').waitFor({state:'hidden'});
      await click(p,'main [data-action="open-direct"]');await bind(p,'text','전자피아노 1개, 스쿼트랙 1개','dialog');
      await click(p,'dialog [data-action="parse-direct"]');
      await choose(p,'candidates.0.row.unknown',true,'dialog');await choose(p,'candidates.1.row.unknown',false,'dialog');
      await bind(p,'candidates.1.row.width',120,'dialog');await bind(p,'candidates.1.row.depth',110,'dialog');await bind(p,'candidates.1.row.height',210,'dialog');await choose(p,'candidates.1.row.carryPeople',2,'dialog');
      await click(p,'dialog [data-action="modal-apply"]');await p.locator('dialog[open]').waitFor({state:'hidden'});
      await overflow(p,[320,375,390,430]);
    }else await click(p,'[data-action="tab"][data-id="furniture"]');
    await add(p,'chair',[['chair_3','',2],['chair_1','',1]]);
    await next(p,4);stage=4;
    while(await p.locator('main [data-action="review-none"]').count())await click(p,'main [data-action="review-none"]');
    while(await p.locator('main [data-action="omit"]').count())await click(p,'main [data-action="omit"]');
    await choose(p,'boxCount',type==='small_cargo'?5:15);await next(p,5);stage=5;
    if(type==='general'){
      const id=(await draft(p)).items.find(i=>i.variantId==='chair_3').id;
      await click(p,'main [data-action="dispose"][data-id="'+id+'"]');
      const s=await draft(p);assert.equal(s.items.filter(i=>i.variantId==='chair_3').reduce((n,i)=>n+i.quantity,0),2);
      assert.ok(s.items.some(i=>i.handling==='origin_disposal'&&i.variantId==='chair_3'));
      await p.locator('#extra-destination_move_in').fill('테스트 의자');await click(p,'main [data-action="extra-add"][data-kind="destination_move_in"]');
      await bind(p,'note','기존 테스트 메모');
    }
    await next(p,6);stage=6;
    await click(p,'main [data-path="schedule.pickupDate"]:not([disabled])');await p.locator('main [data-bind="schedule.pickupTime"]').selectOption('09:30');
    if(type==='storage'){await click(p,'main [data-path="schedule.deliveryDate"]:not([disabled])');const s=await draft(p);assert.ok(s.schedule.deliveryDate>s.schedule.pickupDate);await overflow(p,[320,375,390,430]);await p.screenshot({path:'artifacts/v2-live/04-storage.png',fullPage:true});}
    await choose(p,'rideAlong',false);await next(p,7);stage=7;
    if(type==='general'){
      await overflow(p,[320,375,390,430]);
      await click(p,'main [data-action="edit-section"][data-section="5"]');assert.equal(await p.locator('dialog[open]').count(),1);
      await bind(p,'note','취소해야 하는 테스트 메모','dialog');await click(p,'dialog [data-action="modal-cancel"]');await click(p,'dialog [data-action="discard-modal"]');await p.locator('dialog[open]').waitFor({state:'hidden'});assert.equal((await draft(p)).note,'기존 테스트 메모');
      await click(p,'main [data-action="edit-section"][data-section="5"]');await bind(p,'note','수정 적용 테스트 메모','dialog');await click(p,'dialog [data-action="modal-apply"]');await p.locator('dialog[open]').waitFor({state:'hidden'});assert.equal((await draft(p)).note,'수정 적용 테스트 메모');await p.screenshot({path:'artifacts/v2-live/05-review.png'});
    }
    const response=p.waitForResponse(r=>r.url().endsWith('/api/applications')&&r.request().method()==='POST');
    await click(p,'#footer [data-action="next"]');const res=await response;const body=await res.json();assert.ok(res.status()===201||res.status()===200,JSON.stringify(body));
    await p.locator('.receipt-id').waitFor();assert.equal(await p.locator('.receipt-id').innerText(),body.id);assert.deepEqual(errors,[]);
    if(type==='general')await p.screenshot({path:'artifacts/v2-live/06-success.png'});
    report.push({type,id:body.id,status:res.status(),nativeStorage:true});console.log('PASS',type,body.id,res.status());
  } catch(err) {
    let text='';try{text=(await p.locator('main').innerText()).slice(-1500)}catch{}
    failures.push({type,stage,error:String(err),text});console.log('FAIL',type,stage,String(err),text);
    await p.screenshot({path:'artifacts/v2-live/fail-'+type+'.png',fullPage:true}).catch(()=>{});
  }finally{await ctx.close();}
}
await browser.close();await fs.writeFile('artifacts/v2-live/results-'+engine+'.json',JSON.stringify({url,engine,passed:report,failed:failures},null,2));console.log(JSON.stringify({engine,passed:report.length,failed:failures.length}));
if(failures.length)process.exit(1);
