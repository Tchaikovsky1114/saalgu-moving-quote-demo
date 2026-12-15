import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
const url=process.env.DEMO_URL;
if(!url)throw Error('Set DEMO_URL to the local or published web app.');
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
 const browser=await engine.launch({headless:true,...(name==='chromium'&&process.platform==='darwin'?{channel:'chrome'}:{})});
 try{
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:1280,height:800}]){
   const ctx=await browser.newContext({viewport});
   const page=await ctx.newPage(), errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/api/applications',r=>r.abort());
   const choose=async(path,val)=>{
    const l=page.locator('main [data-action="choose"][data-path="'+path+'"]');
    const i=await l.evaluateAll((nodes,v)=>nodes.findIndex(n=>JSON.parse(n.dataset.value)===v),val);
    assert.ok(i>=0,path);await l.nth(i).click();
   };
   const top=async cls=>{
    const q=page.locator('main .question-card').first();await q.waitFor();
    assert.ok((await q.getAttribute('class')).includes(cls),cls);
    const g=await q.evaluate(el=>({top:el.getBoundingClientRect().top,header:document.querySelector('.topbar').getBoundingClientRect().bottom,footer:document.querySelector('#footer').getBoundingClientRect().top,y:scrollY,w:document.documentElement.scrollWidth,viewport:innerWidth}));
    assert.ok(g.top>=g.header-3&&g.top<g.footer&&g.top<=g.header+160&&g.y<=2&&g.w<=g.viewport+1,JSON.stringify({cls,...g}));
    assert.equal(await page.locator('.step-count').innerText(),'01 / 04');
   };
   try{
    await page.goto(url);await top('q-size');await choose('sizeBand','under10');await top('q-move');assert.equal(await page.locator('main .q-size').count(),0);
    await choose('moveType','storage');await top('q-storage');await choose('storagePacking','packing');await top('q-packer');await choose('dedicatedPacker',true);await top('q-origin');
    await page.locator('main [data-action="example-addresses"]').click();await page.locator('#footer [data-action="next"]').click();await top('q-destination');assert.equal(await page.locator('main .q-origin').count(),0);
    assert.ok((await page.locator('main .completed-question').first().innerText()).includes('서울시청'));
    await page.reload({waitUntil:'domcontentloaded'});await top('q-destination');
    await page.locator('main [data-action="example-addresses"]').click();await page.locator('#footer [data-action="next"]').click();await page.waitForFunction(()=>document.querySelector('main').dataset.phase==='1');assert.equal(await page.locator('.step-count').innerText(),'02 / 04');
    await page.locator('#footer [data-action="prev"]').click();await top('q-destination');assert.ok((await page.locator('main [data-bind="destination.label"]').inputValue()).includes('송파구청'));
    assert.deepEqual(errors,[]);console.log('PASS',name,viewport.width,viewport.height,'four phases, origin/destination at top, reload and previous values retained');
   }finally{await ctx.close();}
  }
 }finally{await browser.close();}
}
