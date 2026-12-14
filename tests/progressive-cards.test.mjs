import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
const url=process.env.DEMO_URL;
if(!url)throw Error('Set DEMO_URL to the local or published web app.');
for(const [name,engine] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await engine.launch({headless:true,...(name==='chromium'&&process.platform==='darwin'?{channel:'chrome'}:{})});
  for(const viewport of [{width:320,height:568},{width:390,height:844},{width:1280,height:800}]){
    const ctx=await browser.newContext({viewport});
    const page=await ctx.newPage();const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    await page.route('**/api/applications',r=>{throw Error('No submission allowed in this read-only test');});
    const choose=async(path,val,scope='main')=>{
      const loc=page.locator(scope+' [data-action="choose"][data-path="'+path+'"]');
      const i=await loc.evaluateAll((nodes,v)=>nodes.findIndex(n=>JSON.parse(n.dataset.value)===v),val);
      assert.ok(i>=0,path);await loc.nth(i).click();
    };
    const top=async cls=>{
      const q=page.locator('main .question-card').first();
      assert.ok((await q.getAttribute('class')).includes(cls));
      const geom=await q.evaluate(el=>({top:el.getBoundingClientRect().top,header:document.querySelector('.topbar').getBoundingClientRect().bottom,footer:document.querySelector('#footer').getBoundingClientRect().top,y:window.scrollY}));
      assert.ok(geom.top>=geom.header-2&&geom.top<geom.footer&&geom.y<=2,JSON.stringify({cls,...geom}));
    };
    const next=async()=>page.locator('#footer [data-action="next"]').click();
    try{
      await page.goto(url);await page.locator('.q-size').waitFor();await top('q-size');
      await choose('sizeBand','under10');await top('q-move');
      assert.equal(await page.locator('main .question-card').count(),2);
      await choose('moveType','storage');await top('q-storage');
      await choose('storagePacking','packing');await top('q-packer');
      await choose('dedicatedPacker',true);
      assert.equal(await page.locator('main .q-size [aria-pressed=true]').count(),1);
      assert.equal(await page.locator('main .q-move [aria-pressed=true]').count(),1);
      await next();await page.locator('[data-action=example-addresses]').click();await next();
      await page.locator('[data-action=example-contact]').click();await choose('contactSame',false);await top('q-site');
      await page.locator('[data-bind="siteContact.name"]').fill('테스트 담당자');
      await page.locator('[data-bind="siteContact.phone"]').fill('010-0000-0001');
      await page.locator('[data-bind=demoConsent]').check();await next();
      await page.locator('[data-action=open-item][data-id=refrigerator]').click();
      await page.locator('dialog [data-bind="rows.0.variantId"]').selectOption('small_fridge');
      await page.locator('[data-action=add-editor-row]').click();
      const first=page.locator('dialog .editor-line').first();
      assert.equal(await first.locator('[data-bind="rows.1.variantId"]').count(),1);
      assert.equal(await page.locator('dialog .dialog-scroll').evaluate(e=>e.scrollTop),0);
      await first.locator('[data-bind="rows.1.variantId"]').selectOption('side_by_side');
      await choose('rows.1.spec','4도어','dialog');await page.locator('dialog [data-action=modal-apply]').click();
      await next();
      while(await page.locator('main [data-action=review-none]').count())await page.locator('main [data-action=review-none]').first().click();
      while(await page.locator('main [data-action=omit]').count())await page.locator('main [data-action=omit]').first().click();
      await choose('boxCount',15);await next();await next();await top('q-pickup');
      await page.locator('main [data-path="schedule.pickupDate"]:not([disabled])').first().click();
      assert.equal(await page.locator('main .q-delivery').count(),0);
      await page.locator('[data-bind="schedule.pickupTime"]').selectOption('09:30');await top('q-delivery');
      await page.locator('main [data-path="schedule.deliveryDate"]:not([disabled])').first().click();await top('q-ride');
      await choose('rideAlong',false);await next();
      await page.locator('.quote-card').waitFor();assert.deepEqual(errors,[]);
      console.log('PASS',name,viewport.width,viewport.height,'new cards first; previous values retained; top visible; no submission');
    }finally{await ctx.close();}
  }
  await browser.close();
}

