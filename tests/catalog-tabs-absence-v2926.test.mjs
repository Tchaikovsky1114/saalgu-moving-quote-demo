import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {fixture} from './fixture.mjs';
const url=process.env.DEMO_URL||'https://saalgu-moving-quote-demo.forwarm5891-98b.workers.dev';
for (const [name,engine] of [['chromium',chromium],['webkit',webkit]]) {
 const browser=await engine.launch({headless:true,...(name==='chromium'&&process.platform==='darwin'?{channel:'chrome'}:{})});
 try {
  for(const width of [320,399,430]){
   const ctx=await browser.newContext({viewport:{width,height:701},isMobile:true,hasTouch:true,deviceScaleFactor:1});
   const page=await ctx.newPage();await page.route('**/api/applications',r=>r.abort());
   const seed=fixture();Object.assign(seed,{status:'draft',currentStep:2,uiFlowView:'inventory',uiRouteReviewPending:false,items:[],categoryAnswers:{large_appliance:'unanswered',small_appliance:'unanswered',furniture:'unanswered'},omissions:{}});
   await ctx.addInitScript(seed=>{if(!localStorage.getItem('saalgu-demo-draft-v1'))localStorage.setItem('saalgu-demo-draft-v1',JSON.stringify(seed))},seed);
   await page.goto(url+'#inventory');await page.locator('.catalog-controls .tab').first().waitFor();
   const tabs=page.locator('.catalog-controls .tab');
   const aligned=async()=>{const measures=await tabs.evaluateAll(els=>els.map(el=>{const b=el.getBoundingClientRect(),t=el.firstElementChild.getBoundingClientRect(),c=el.querySelector('.category-tab-check')?.getBoundingClientRect();return {centerError:Math.abs(b.x+b.width/2-t.x-t.width/2),overlap:c?Math.max(0,t.right-c.left):0}}));assert.ok(measures.every(m=>m.centerError<1&&m.overlap<1),JSON.stringify(measures));};
   await aligned();
   for(const cat of ['large_appliance','small_appliance','furniture']){
    await page.locator('.tab[data-id='+cat+']').tap();
    const none=page.locator('.catalog-list > :last-child');
    assert.equal(await none.getAttribute('data-action'),'category-none');
    assert.equal(await none.innerText(),'없음');
    assert.equal(await none.getAttribute('aria-checked'),'false');
    assert.equal(await page.locator('.inventory-pending,.catalog-heading,.quick-actions').count(),0);
    assert.doesNotMatch(await page.locator('main').innerText(),/건너뛰기|이 분류 없음|선택 0개/);
    await page.locator('main [data-view=inventory][data-action=confirm-card]').tap({force:true}).catch(()=>{});
    assert.equal(await none.getAttribute('aria-checked'),'false','CTA must not silently answer none');
    await none.tap();
    assert.equal(await none.getAttribute('aria-checked'),'true');
    assert.equal(await page.locator('.tab[data-id='+cat+'] .category-tab-check').count(),1);
    await aligned();
   }
   console.log('PASS',name,width,'tab label center ±1px; no overlap; none is last item, explicitly selected; no skip');
   await ctx.close();
  }
 }finally{await browser.close();}
}
