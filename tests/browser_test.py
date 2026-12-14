import os,sys,json,sqlite3,subprocess,tempfile,time,urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
import urllib.error,re
# The managed test browser disallows URL navigation. Mount the exact UI modules in
# an isolated about:blank fixture and forward API calls to the real HTTP server.
# Local storage/history are fixture shims; network, origin and native persistence
# must still be tested against the deployed URL.
def api(binding, url, options):
    method=options.get('method','GET');body=options.get('body');headers=options.get('headers',{})
    try:res=urllib.request.urlopen(urllib.request.Request(URL+url,data=body.encode() if isinstance(body,str) else None,headers=headers,method=method),timeout=10)
    except urllib.error.HTTPError as ex:res=ex
    return {'status':res.status,'data':json.loads(res.read())}
def mount(p,state=None):
    html=(ROOT/'public/index.html').read_text();css=(ROOT/'public/styles.css').read_text();html=html.replace('<link rel="stylesheet" href="/styles.css">','<style>'+css+'</style>').replace('<script type="module" src="/app.mjs"></script>','')
    p.set_content(html);p.evaluate("""(state)=>{const mem=new Map(state?[["saalgu-demo-draft-v1",JSON.stringify(state)]]:[]);Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>mem.get(k)||null,setItem:(k,v)=>mem.set(k,v),removeItem:k=>mem.delete(k)}});history.pushState=()=>{};history.back=()=>{};window.fetch=async(url,opts={})=>{const r=await window.__api(url,opts);return {ok:r.status>=200&&r.status<300,status:r.status,json:async()=>r.data};};}""",state)
    domain=(ROOT/'public/domain.mjs').read_text();names=re.findall(r'^export (?:const|function) (\w+)',domain,re.M);# some declarations share a line; scan all exports
    names=re.findall(r'\bexport (?:const|function) (\w+)',domain)
    domain=re.sub(r'\bexport (?=(?:const|function) )','',domain);p.add_script_tag(content='(()=>{'+domain+'\nwindow.D={'+','.join(names)+'};})();')
    app=(ROOT/'public/app.mjs').read_text().replace("import * as D from './domain.mjs';",'const D=window.D;');p.add_script_tag(content='(async()=>{'+app+'\n})().catch(e=>window.__testError=String(e.stack||e));')
    p.wait_for_selector('.step-count',timeout=5000)
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'artifacts';OUT.mkdir(exist_ok=True)
DATA=tempfile.mkdtemp(prefix='saalgu-e2e-');PORT=38765; URL=f'http://127.0.0.1:{PORT}'
proc=subprocess.Popen(['node','server.mjs'],cwd=ROOT,env={**os.environ,'PORT':str(PORT),'DATA_DIR':DATA},stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
errors=[];report=[]
def ok(name):report.append(name);print('PASS',name,flush=True)
def click(page,sel): page.locator(sel).first.click()
def choose(page,path,value):
    l=page.locator(f'[data-action="choose"][data-path="{path}"]');idx=l.evaluate_all('(els,val)=>els.findIndex(e=>JSON.parse(e.dataset.value)===val)',value);assert idx>=0,(path,value);l.nth(idx).click()
def nxt(p): click(p,'#footer [data-action="next"]')
def checkstep(p,n):p.wait_for_function('(n)=>document.querySelector(".step-count")?.textContent.startsWith(String(n+1).padStart(2,"0"))',arg=n,timeout=4000)
def bind(p,path,val,scope='main'):
    a=p.locator(f'{scope} [data-bind="{path}"]');a.fill(str(val));
def add_catalog(p,bid,rows):
    click(p,f'[data-action="open-item"][data-id="{bid}"]');p.wait_for_selector('dialog[open]')
    for j,r in enumerate(rows):
        if j:click(p,'dialog [data-action="add-editor-row"]')
        sel=p.locator(f'dialog [data-bind="rows.{j}.variantId"]');
        if sel.count():sel.select_option(r[0])
        if r[1]:choose(p,f'rows.{j}.spec',r[1])
        bind(p,f'rows.{j}.quantity',r[2],'dialog')
    click(p,'dialog [data-action="modal-apply"]');p.wait_for_selector('dialog[open]',state='hidden',timeout=4000)
def getdraft(p):return p.evaluate('JSON.parse(localStorage.getItem("saalgu-demo-draft-v1"))')
try:
    for _ in range(80):
        try:urllib.request.urlopen(URL+'/health',timeout=.4);break
        except:time.sleep(.1)
    else:raise RuntimeError('server not ready')
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
        ctx=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True)
        p=ctx.new_page();p.expose_binding('__api',api);p.on('pageerror',lambda er:errors.append(str(er)));mount(p);checkstep(p,0)
        p.screenshot(path=str(OUT/'01-start-mobile.png'));choose(p,'sizeBand','under10');choose(p,'moveType','general');nxt(p);checkstep(p,1)
        for k in ['origin','destination']:
            click(p,f'[data-action="choose"][data-path="{k}.label"]');bind(p,k+'.floor','3');choose(p,k+'.method','elevator' if k=='origin' else 'unknown')
        state=getdraft(p);p.close();p=ctx.new_page();p.expose_binding('__api',api);p.on('pageerror',lambda er:errors.append(str(er)));mount(p,state);checkstep(p,1);assert getdraft(p)['destination']['method']=='unknown';ok('AT-01/02/04 주소·운반 조건 및 새로고침 복구')
        nxt(p);checkstep(p,2);click(p,'[data-action="example-contact"]');choose(p,'contactSame',False);bind(p,'siteContact.name','테스트 담당자');bind(p,'siteContact.phone','010-0000-0001');p.locator('[data-bind="demoConsent"]').check();nxt(p);checkstep(p,3)
        p.screenshot(path=str(OUT/'02-inventory-mobile.png'));add_catalog(p,'refrigerator',[('side_by_side','2도어',2),('side_by_side','4도어',1),('small_fridge','',1)]);assert sum(i['quantity'] for i in getdraft(p)['items'])==4;ok('AT-06 동일 품목 3행·4개')
        click(p,'[data-action="tab"][data-id="small_appliance"]');add_catalog(p,'microwave',[('microwave','',1)]);click(p,'[data-action="tab"][data-id="furniture"]');add_catalog(p,'chair',[('chair_3','',2),('chair_1','',1)]);add_catalog(p,'drawer',[('wood_drawer','4단',2),('metal_drawer','3단',1)]);ok('AT-07/08 의자·서랍장 다규격 및 단순 수량')
        click(p,'[data-action="open-item"][data-id="drawer"]');p.screenshot(path=str(OUT/'03-drawer-editor-mobile.png'));click(p,'dialog [data-action="modal-cancel"]');p.wait_for_selector('dialog[open]',state='hidden');
        click(p,'[data-action="open-direct"]');bind(p,'text','게이밍 의자 2개, 전자피아노 1개, 스쿼트랙 1개','dialog');click(p,'dialog [data-action="parse-direct"]');
        print('DIRECT',p.locator('dialog').inner_text()[:1000],flush=True)
        choose(p,'candidates.0.row.duplicateMode','same');choose(p,'candidates.1.row.unknown',True);choose(p,'candidates.2.row.unknown',False);bind(p,'candidates.2.row.width','120','dialog');bind(p,'candidates.2.row.depth','110','dialog');bind(p,'candidates.2.row.height','210','dialog');choose(p,'candidates.2.row.carryPeople',2);p.screenshot(path=str(OUT/'04-direct-mobile.png'));click(p,'dialog [data-action="modal-apply"]');p.wait_for_selector('dialog[open]',state='hidden');dr=getdraft(p);assert len([i for i in dr['items'] if i['displayName']=='스쿼트랙'])==1;assert any(i['displayName']=='전자피아노' and i['specification']['state']=='unknown' for i in dr['items']);ok('AT-10/11 자연어 후보·중복 확인·직접 규격·미확정')
        nxt(p);checkstep(p,4);click(p,'[data-action="omit"][data-id="washing_machine"]');click(p,'[data-action="omit"][data-id="bed"]');choose(p,'boxCount',15);nxt(p);checkstep(p,5)
        chair=next(i for i in getdraft(p)['items'] if i['variantId']=='chair_3');click(p,f'[data-action="dispose"][data-id="{chair["id"]}"]');dr=getdraft(p);assert sum(i['quantity'] for i in dr['items'] if i.get('variantId')=='chair_3')==2;assert any(i['handling']=='origin_disposal' and i['quantity']==1 for i in dr['items']);p.locator('#extra-destination_move_in').fill('테스트 의자');click(p,'[data-action="extra-add"][data-kind="destination_move_in"]');bind(p,'note','테스트용 특이사항');ok('AT-15/16 폐기 수량 보존·별도 반입·메모')
        nxt(p);checkstep(p,6);dates=p.locator('[data-path="schedule.pickupDate"]:not([disabled])');dates.first.click();p.locator('[data-bind="schedule.pickupTime"]').select_option('09:30');choose(p,'rideAlong',False);p.screenshot(path=str(OUT/'05-schedule-mobile.png'));nxt(p);checkstep(p,7)
        p.screenshot(path=str(OUT/'06-review-mobile.png'));orig=getdraft(p);click(p,'[data-action="edit-section"][data-section="5"]');assert p.locator('dialog[open]').count()==1;bind(p,'note','변경했지만 취소','dialog');click(p,'dialog [data-action="modal-cancel"]');click(p,'dialog [data-action="discard-modal"]');p.wait_for_selector('dialog[open]',state='hidden');assert getdraft(p)['note']==orig['note'];click(p,'[data-action="edit-section"][data-section="5"]');bind(p,'note','수정 반영 테스트','dialog');click(p,'dialog [data-action="modal-apply"]');p.wait_for_selector('dialog[open]',state='hidden');assert getdraft(p)['note']=='수정 반영 테스트';ok('AT-18/19 단일 편집 레이어·취소/적용')
        # responsiveness on final and all main stages via state restore, no external network
        for width in (320,375,390,430):
            p.set_viewport_size({'width':width,'height':844});p.wait_for_timeout(100);assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),f'overflow {width}';
        ok('AT-20 최종 화면 320/375/390/430px 가로 넘침 없음')
        nxt(p);p.wait_for_selector('.receipt-id',timeout=5000);data={'id':p.locator('.receipt-id').inner_text()};db=sqlite3.connect(str(Path(DATA)/'applications.sqlite'));dbrow=db.execute('select id,payload from applications').fetchone();assert dbrow[0]==data['id'];saved=json.loads(dbrow[1]);assert saved['siteContact']['name']=='테스트 담당자';assert saved['note']=='수정 반영 테스트';assert len(saved['quote']['pendingItems'])>=2;ok('AT-21/25 실제 SQLite 저장·접수번호 일치·현장 연락처')
        p.screenshot(path=str(OUT/'07-success-mobile.png'))
        # storage flow in separate browser context, fixture for setup only
        p2=browser.new_page(viewport={'width':390,'height':844});p2.expose_binding('__api',api);p2.on('pageerror',lambda er:errors.append(str(er)));mount(p2);choose(p2,'sizeBand','under10');choose(p2,'moveType','storage');choose(p2,'storagePacking','packing');choose(p2,'dedicatedPacker',True);s=getdraft(p2);assert s['storagePacking']=='packing' and s['dedicatedPacker'] is True
        s.update({'currentStep':6,'items':[],'boxCount':15});p2.close();p2=browser.new_page(viewport={'width':390,'height':844});p2.expose_binding('__api',api);mount(p2,s);checkstep(p2,6);click(p2,'[data-path="schedule.pickupDate"]:not([disabled])');p2.locator('[data-bind="schedule.pickupTime"]').select_option('11:40');click(p2,'[data-path="schedule.deliveryDate"]:not([disabled])');choose(p2,'rideAlong',False);sd=getdraft(p2);assert sd['schedule']['deliveryDate']>sd['schedule']['pickupDate'];p2.screenshot(path=str(OUT/'08-storage-calendar.png'),full_page=True)
        for width in (320,375,390,430):p2.set_viewport_size({'width':width,'height':844});assert p2.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),f'calendar overflow {width}'
        ok('AT-03/17 보관일·도착일 날짜 역할 및 역전 방지')
        assert not errors,errors;browser.close()
    (OUT/'browser-test-results.json').write_text(json.dumps({'passed':report,'errors':errors,'receipt':data['id']},ensure_ascii=False,indent=2))
finally:
    proc.terminate();proc.wait(timeout=5);print(proc.stdout.read().decode(),flush=True)
