/* global window, document, location, getComputedStyle */
// Synthetic /app regression suite. No live APIs, messages or decisions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const root = path.resolve('demo/dist'), out = process.env.CHAT_SHOTS || '/tmp/mainframe-chat-regression';
fs.mkdirSync(out, { recursive:true });
const server = http.createServer((req,res) => {
  const u = new URL(req.url, 'http://localhost'), f = path.resolve(root, u.pathname === '/app' || u.pathname === '/' ? 'index.html' : `.${u.pathname}`);
  if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.setHeader('content-type', ({'.js':'text/javascript','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'})[path.extname(f)] || 'application/octet-stream'); res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
let checks = 0, active;
async function geometry(page, label) {
  const g = await page.evaluate(() => {
    const ta = document.querySelector('#c2msg'), send = document.querySelector('.c2-go'), box = document.querySelector('.c2-box'), body = document.querySelector('#c2Body');
    const t = ta.getBoundingClientRect(), b = send.getBoundingClientRect(), c = getComputedStyle(ta), s = getComputedStyle(send);
    const visibleBottom = window.visualViewport.offsetTop + window.visualViewport.height;
    const hits = (el,r) => [[.5,.5],[.25,.5],[.75,.5]].every(([x,y]) => el.contains(document.elementFromPoint(r.left + r.width*x, r.top + r.height*y)));
    return { ta:{width:t.width,height:t.height,top:t.top,bottom:t.bottom}, send:{width:b.width,height:b.height,bottom:b.bottom}, visibleBottom, viewport:window.innerHeight, active:document.activeElement?.id, scale:window.visualViewport.scale, hitText:hits(ta,t), hitSend:hits(send,b), appearance:c.appearance || c.webkitAppearance, radius:parseFloat(c.borderRadius), sendRadius:parseFloat(s.borderRadius), form:ta.form === send.form && ta.form?.matches('[data-c2form]'), boxRadius:parseFloat(getComputedStyle(box).borderRadius), bodyHeight:body.clientHeight, overlays:document.querySelectorAll('#drawerHost .drawer,#drawerHost .scrim').length, kb:document.documentElement.classList.contains('kb-open') };
  });
  assert(g.ta.width > 60 && g.ta.height >= 43 && g.send.width >= 43 && g.send.height >= 43, `${label}: target geometry ${JSON.stringify(g)}`);
  assert(g.ta.bottom <= g.visibleBottom + 1 && g.send.bottom <= g.visibleBottom + 1, `${label}: composer below visual viewport ${JSON.stringify(g)}`);
  assert(g.hitText && g.hitSend && !g.overlays, `${label}: hit interception ${JSON.stringify(g)}`);
  assert(g.radius >= 12 && g.boxRadius >= 20 && g.sendRadius >= 20 && g.appearance === 'none' && g.form && g.bodyHeight > 70, `${label}: native/form geometry ${JSON.stringify(g)}`);
  checks += 4;
}
try {
  for (const [engine, type, launch] of [['webkit',webkit,{}],['chrome',chromium,{channel:'chrome'}]]) {
    const browser = await type.launch({ headless:true, ...launch });
    try {
      for (const width of [320,375,390]) {
        const context = await browser.newContext({ ...devices['iPhone 13'], viewport:{width,height:844}, screen:{width,height:844}, deviceScaleFactor:1 });
        const page = active = await context.newPage(), errors=[];
        page.setDefaultTimeout(15000); page.on('pageerror',(e) => errors.push(e.message));
        await page.route('**/*',(r) => r.request().url().startsWith(base) ? r.continue() : r.abort());
        await page.addInitScript(() => {
          localStorage.setItem('mf_chat','old');
          window.__standalone = false;
          Object.defineProperty(navigator,'standalone',{get:()=>window.__standalone,configurable:true});
          const vv=window.visualViewport, proto=Object.getPrototypeOf(vv), h=Object.getOwnPropertyDescriptor(proto,'height').get, t=Object.getOwnPropertyDescriptor(proto,'offsetTop').get;
          let height=null, top=null;
          Object.defineProperty(vv,'height',{get:()=>height ?? h.call(vv),configurable:true});
          Object.defineProperty(vv,'offsetTop',{get:()=>top ?? t.call(vv),configurable:true});
          window.__keyboard=(nextHeight,nextTop=0)=>{ height=nextHeight;top=nextHeight == null ? null : nextTop;vv.dispatchEvent(new Event('resize'));vv.dispatchEvent(new Event('scroll')); };
        });
        await page.goto(`${base}/app#home`);
        await page.waitForSelector('[data-askopen="950"]');
        // Add one question to the main assistant's exact thread and one separate stored history.
        await page.evaluate(async () => {
          const { handle } = await import('/demo/server.js'), now=Date.now();
          const a={id:9901,project:'Главная сессия',project_id:1,at:now-1000,title:'Синтетическое решение',question:'Какой вариант выбрать?',text:'Проверка единой переписки на синтетических данных.',choices:['Вариант А','Вариант Б'],photos:0};
          handle('GET','/api/home').json.asked.push(a);
          const tl=handle('GET','/api/projects/1/timeline').json;
          tl.push({id:a.id,project_id:1,prompt:'Подготовь варианты',origin:'ui',status:'done',result:`${a.text}\n[[кнопки: ${a.choices.join(' | ')}]]`,started_at:now-50000,finished_at:now-49000,events:[]});
          for(let i=0;i<65;i++)tl.push({id:10000+i,project_id:1,prompt:'Второе мнение',origin:'gpt',status:'done',result:`Синтетическая строка ${i}.\n`+'Подробность для длинной истории. '.repeat(8),started_at:now-48000+i*100,finished_at:now-47900+i*100,events:[]});
          const other=handle('POST','/api/projects',{name:'Сохранённая переписка',description:'Отдельная история'}).json.id;
          handle('GET','/api/projects/'+other+'/timeline').json.push({id:20000,project_id:other,prompt:'Старый контекст',origin:'ui',status:'done',result:'Другая история. Не объединять.',started_at:now-60000,finished_at:now-59000,events:[]});
          handle('GET','/api/state').json.dashboard.hidden=['Сохранённая переписка'];
          window.__other=other; window.__sent=[]; window.__pages=[];
          const previous=window.fetch;
          window.fetch=async (url,init={})=>{
            const u=new URL(String(url),location.origin);
            if(u.pathname==='/api/projects/1/timeline'){
              window.__pages.push(u.search); const all=handle('GET','/api/projects/1/timeline').json;
              return new Response(JSON.stringify(u.searchParams.has('before')?{items:all.slice(0,-20),nextCursor:null}:{items:all.slice(-20),nextCursor:'older'}),{status:200});
            }
            if(u.pathname==='/api/upload')return new Promise((r)=>{window.__upload=()=>r(new Response(JSON.stringify({path:'/synthetic/mobile.txt'}),{status:200}));});
            if(init.method==='POST' && /\/api\/projects\/\d+\/message$/.test(u.pathname)){
              window.__sent.push({path:u.pathname,...JSON.parse(init.body)});
              return new Promise((r)=>{window.__answer=(status)=>r(new Response(JSON.stringify(status===200?{ok:true}:{error:'Синтетическая ошибка'}),{status}));});
            }
            return previous(url,init);
          };
          const { load }=await import('/glass/api.js'); await load(['home','projects','state']); const { render }=await import('/glass/render.js');render({calm:true});
        });
        if(engine==='webkit' && width===390)await page.screenshot({path:path.join(out,'queue-mobile.png'),animations:'disabled'});
        const homeTop=await page.locator('#scroll').evaluate((el)=>{el.scrollTop=120;return el.scrollTop;});
        await page.locator('[data-askopen="9901"]').tap();
        await page.waitForSelector('.c2-run.is-target[data-run="9901"]');
        assert.equal(await page.locator('[data-c2]').getAttribute('data-sel'),'1');
        assert.equal(await page.locator('[data-c2form]').count(),1);
        assert.equal(await page.locator('[data-form="ask"],[data-form="msg"]').count(),0);
        assert.equal(await page.locator('[data-run="9901"] [data-c2-say]').count(),2);
        assert(await page.evaluate(()=>window.__pages.some((s)=>s.includes('before=')))); checks+=5;
        await geometry(page,`${engine}/${width}/queue entry`);
        await page.locator('#c2msg').tap(); assert.equal(await page.locator('#c2msg').evaluate((el)=>el===document.activeElement),true); checks++;
        await page.keyboard.type('Синтетический черновик');
        await page.locator('[data-run="9901"] .c2-md').tap();
        await page.locator('[data-run="9901"] [data-c2-quote]').tap();
        await page.locator('[data-c2-file]').setInputFiles({name:'mobile.txt',mimeType:'text/plain',buffer:Buffer.from('Synthetic attachment')});
        await page.waitForFunction(()=>Boolean(window.__upload));
        await page.locator('[data-c2-back]').tap();
        await page.waitForFunction(()=>location.hash==='#home');
        assert.equal(await page.locator('#scroll').evaluate((el)=>el.scrollTop),homeTop); checks++;
        await page.locator('#tabbar [data-nav="chat"]').tap();
        await page.locator('[data-c2t="1"]').tap();
        await page.waitForFunction(()=>document.querySelector('[data-c2]')?.dataset.view==='th');
        assert.equal(await page.locator('#c2msg').inputValue(),'Синтетический черновик');
        assert.match(await page.locator('#c2Pre').innerText(),/загружаю/); checks+=2;
        await page.evaluate(()=>window.__upload()); await page.waitForFunction(()=>!document.querySelector('#c2Pre').textContent.includes('загружаю'));
        assert.equal(await page.locator('[data-c2-unquote]').count(),1);checks++;
        // Legacy URL and notification must use the very same component and exact target.
        await page.evaluate(async()=>{const {go}=await import('/glass/notify.js');go('home?ask=9901&proj=1');});
        await page.waitForSelector('.is-target[data-run="9901"]');
        assert.equal(await page.locator('#c2msg').inputValue(),'Синтетический черновик');checks++;
        await page.locator('[data-c2-back]').tap();await page.waitForFunction(()=>location.hash==='#home');
        await page.locator('#bell').tap();await page.waitForSelector('#drawerHost [data-askopen="9901"]');
        await page.locator('#drawerHost [data-askopen="9901"]').tap();await page.waitForSelector('.is-target[data-run="9901"]');
        await geometry(page,`${engine}/${width}/notification entry`);
        // Pinch/keyboard cycles use the actual app listeners with a simulated visual viewport.
        await page.locator('#c2msg').tap();
        for(const [height,top] of [[430,0],[350,62],[null,0],[390,30],[null,0]]){
          if(height != null) await page.locator('#c2msg').tap();
          await page.evaluate(([h,t])=>window.__keyboard(h,t),[height,top]);
          await page.waitForTimeout(80);
          await geometry(page,`${engine}/${width}/keyboard ${height}/${top}`);
          assert.equal(await page.locator('#c2msg').inputValue(),'Синтетический черновик');checks++;
        }
        await page.evaluate(()=>{document.documentElement.style.setProperty('--safe-b','34px');document.documentElement.style.setProperty('--safe-t','20px');});
        await geometry(page,`${engine}/${width}/safe area`);
        assert(await page.locator('.c2-go').evaluate((el)=>el.getBoundingClientRect().bottom <= window.innerHeight - 34));checks++;
        // An installed app's physical screen can be larger than its current viewport.
        await page.evaluate(()=>{window.__standalone=true;window.dispatchEvent(new Event('resize'));});
        await page.setViewportSize({width,height:700});await page.waitForTimeout(80);
        await geometry(page,`${engine}/${width}/standalone smaller viewport`);
        await page.setViewportSize({width,height:844});await page.waitForTimeout(80);
        // Long scroll and an open menu cannot cover the composer or steal its tap.
        await page.locator('#c2Body').evaluate((el)=>{el.scrollTop=el.scrollHeight;});
        await page.locator('.c2-tools > summary').tap();await page.locator('#c2msg').tap();
        assert.equal(await page.locator('.c2-tools').getAttribute('open'),null);checks++;
        await geometry(page,`${engine}/${width}/long scroll`);
        if(engine==='webkit' && width===390){await page.locator('#c2Body').evaluate((body)=>{const row=body.querySelector('[data-run="9901"]');body.scrollTop+=row.getBoundingClientRect().top-body.getBoundingClientRect().top-12;});await page.screenshot({path:path.join(out,'chat-mobile.png'),animations:'disabled'});}
        // A real touch on send produces only an intercepted synthetic POST.
        await page.locator('.c2-go').tap();await page.waitForFunction(()=>window.__sent.length===1);
        await page.evaluate(async()=>{const {render}=await import('/glass/render.js');render();document.querySelector('[data-c2form]').requestSubmit();});
        assert.equal(await page.locator('.c2-go').isDisabled(),true);assert.equal(await page.evaluate(()=>window.__sent.length),1);checks++;
        await page.evaluate(()=>window.__answer(500));await page.waitForFunction(()=>!document.querySelector('.c2-go').disabled);
        assert.equal(await page.locator('#c2msg').inputValue(),'Синтетический черновик');assert.equal(await page.locator('[data-c2-unfile]').count(),1);assert.equal(await page.locator('[data-c2-unquote]').count(),1);checks++;
        await page.locator('#c2msg').fill('');await geometry(page,`${engine}/${width}/empty with attachment`);
        await page.locator('[data-c2-unfile]').tap();await page.locator('[data-c2-unquote]').tap();
        await page.locator('.c2-go').tap();assert.equal(await page.evaluate(()=>window.__sent.length),1);checks++;
        await page.locator('#c2msg').tap();await page.keyboard.type('Успешная синтетическая отправка');await page.locator('.c2-go').tap();await page.waitForFunction(()=>window.__sent.length===2);
        await page.evaluate(()=>window.__answer(200));await page.waitForFunction(()=>!document.querySelector('.c2-go').disabled);assert.equal(await page.locator('#c2msg').inputValue(),'');checks++;
        // Different hidden histories retain separate IDs, labels and drafts in the unified UI.
        await page.locator('[data-c2-back]').tap();await page.waitForFunction(()=>location.hash==='#home');
        await page.locator('#tabbar [data-nav="chat"]').tap();
        const other=await page.evaluate(()=>window.__other);
        await page.locator(`[data-c2t="${other}"]`).tap();await page.waitForSelector('[data-run="20000"]');
        assert.match(await page.locator('#c2-t').innerText(),/Сохранённая переписка/);assert.equal(await page.locator('[data-run="9901"]').count(),0);checks++;
        assert.deepEqual(errors,[],`${engine}/${width}: page errors`);
        console.log(`${engine} ${width}px: unified entries, target pagination, touch hits/focus, viewport cycles, safe area, drafts/uploads and synthetic send passed`);
        await context.close();
      }
    } catch(e) {if(active && !active.isClosed()){await active.screenshot({path:path.join(out,'failure.png')});console.error(await active.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(-1600)})));} throw e;} finally {await browser.close();}
  }
  console.log(`${checks} checks passed; screenshots ${out}. Keyboard/standalone/safe area are simulated; no physical iPhone or iOS Simulator.`);
} catch(e) {if(active&&!active.isClosed()){await active.screenshot({path:path.join(out,'failure.png')});console.error(await active.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(-1600)})));}throw e;}
finally{await new Promise((r)=>server.close(r));}
