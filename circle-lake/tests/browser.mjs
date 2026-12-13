// Run with a static server on :8765 and Chromium with --remote-debugging-port=9222.
import assert from 'node:assert/strict';
const base=process.env.CDP_URL || 'http://127.0.0.1:9222';
const url=process.env.GAME_URL || 'http://127.0.0.1:8765/circle-lake/';
const target=await (await fetch(`${base}/json/new?about:blank`,{method:'PUT'})).json();
const ws=new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
let id=0;const pending=new Map(), errors=[];
ws.onmessage=({data})=>{const p=JSON.parse(data);if(p.method==='Runtime.exceptionThrown')errors.push(p.params.exceptionDetails);if(p.id){const h=pending.get(p.id);pending.delete(p.id);p.error?h.reject(new Error(JSON.stringify(p.error))):h.resolve(p.result);}};
const send=(method,params={})=>new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});ws.send(JSON.stringify({id:key,method,params}));});
const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
const wait=async (expr,description)=>{const limit=Date.now()+7000;while(Date.now()<limit){if(await evaluate(expr))return;await new Promise(r=>setTimeout(r,40));}throw new Error(`Timed out: ${description}`);};
const clickAt=async (x,y)=>{await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});};
const click=async selector=>{const box=await evaluate(`(async()=>{await document.fonts.ready;const el=document.querySelector(${JSON.stringify(selector)}); if(!el)throw Error('missing element');el.scrollIntoView({block:'center',behavior:'instant'});await new Promise(requestAnimationFrame);const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,disabled:el.disabled,visible:!!el.getClientRects().length};})()`);assert.ok(box.visible&&!box.disabled,`${selector} is visible and usable`);const hit=await evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)}),hit=document.elementFromPoint(${box.x},${box.y});return {ok:!!hit&&(hit===el||el.contains(hit)),tag:hit?.outerHTML?.slice(0,180)};})()`);assert.ok(hit.ok,`${selector} receives click, got ${hit.tag}`);await clickAt(box.x,box.y);};
const tapAt=async (x,y)=>{
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
};
const withTools=async action=>{
  await click('#tools-open');
  await action();
  await click('#mobile-menu-close');
};
const unlock=async (id, answer)=>{
  await click('#'+id);assert.equal(await evaluate(`document.querySelector('#tool-lesson').open`),true,'locked tool offers an activity');
  await click('#lesson-start');
  if(id==='safe'){assert.match(await evaluate(`document.querySelector('#lesson-content').textContent`),/1.57/,'safe shore compares travel times');assert.ok(await evaluate(`!!document.querySelector('.safe-lesson-figure')`),'safe shore shows the two routes');}
  if(answer!==undefined){
    await click('#lesson-check');assert.match(await evaluate(`document.querySelector('#lesson-feedback').textContent`),/Choose/);
    await evaluate(`document.querySelector('input[name="lesson-answer"][value="${(answer+1)%3}"]').click()`);await click('#lesson-check');
    assert.match(await evaluate(`document.querySelector('#lesson-feedback').textContent`),/Not quite/);
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')||'{}').unlocked?.includes('${id}') || false`),false,'incorrect answer does not unlock');
    await evaluate(`document.querySelector('input[name="lesson-answer"][value="${answer}"]').click()`);await click('#lesson-check');await click('#lesson-check');
  }
  assert.equal(await evaluate(`document.querySelector('#${id}').getAttribute('aria-pressed')`),'true','unlocked tool activates');
};
const winWithPrecision=async ()=>{
  return evaluate(`new Promise((resolve,reject)=>{
    const pos=selector=>{const n=document.querySelector(selector).getAttribute('transform').match(/[-\\d.]+/g).map(Number);return [(n[0]-300)/210,(n[1]-300)/210]};
    const ma=()=>{const [x,y]=pos('.monster-sprite');return Math.atan2(y,x)};
    const heading=a=>{document.querySelector('#heading').value=String((a+Math.PI/2)*180/Math.PI);document.querySelector('#heading-go').click()};
    heading(ma()+Math.PI);let stage=0;const started=Date.now();
    function tick(){if(Date.now()-started>45000){reject(Error('precision strategy timed out'));return;}const [x,y]=pos('.boat-sprite'),r=Math.hypot(x,y),a=Math.atan2(y,x),m=ma(),gap=Math.atan2(Math.sin(a-m),Math.cos(a-m));
      if(stage===0&&r>=28/120){document.querySelector(gap>0?'#orbit-right':'#orbit-left').click();stage=1;}
      else if(stage===1&&Math.abs(gap)>Math.PI-.035){heading(a);stage=2;}
      if(document.querySelector('#launch').getAttribute('aria-label')==='Try again'){resolve(document.querySelector('#status').textContent);return;}requestAnimationFrame(tick);
    }requestAnimationFrame(tick);
  })`);
};
const rowToMoss = () => evaluate(`(()=>{
  const p=document.querySelector('.monster-sprite').getAttribute('transform').match(/[-\\d.]+/g).map(Number);
  const angle=Math.atan2(p[1]-300,p[0]-300);
  document.querySelector('#heading').value=String((angle+Math.PI/2)*180/Math.PI);
  document.querySelector('#heading-go').click();
})()`);
const lakePoint=async (opposite=true,r=200)=>evaluate(`(()=>{const svg=document.querySelector('#lake');svg.scrollIntoView({block:'center',behavior:'instant'});const m=document.querySelector('.monster-sprite').getAttribute('transform').match(/[-\\d.]+/g).map(Number);const angle=Math.atan2(m[1]-300,m[0]-300)+${opposite?'Math.PI':'0'};const p=svg.createSVGPoint();p.x=300+${r}*Math.cos(angle);p.y=300+${r}*Math.sin(angle);const q=p.matrixTransform(svg.getScreenCTM());return {x:q.x,y:q.y};})()`);
try {
  await send('Page.enable');await send('Runtime.enable');await send('Network.enable');await send('Network.setCacheDisabled',{cacheDisabled:true});await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url});await wait(`document.documentElement?.dataset.gameReady === 'true'`,'game loaded'); await evaluate(`localStorage.removeItem('circle-lake-progress-v1'); document.documentElement.dataset.testReload='old';location.reload()`); await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload && document.querySelector('#chapter-select').value === '0'`,'clean game loaded');
  assert.equal(await evaluate(`!document.querySelector('#chapter-intro').hidden && document.querySelector('#game-panel').hidden`),true,'chapter introduction comes first');
  assert.equal(await evaluate(`document.querySelector('#replay-tool').dataset.unlocked`),'true','Replay starts unlocked');
  assert.equal(await evaluate(`document.querySelector('#route-tool').hidden`),true,'route tool is hidden in straight-line chapters');
  await evaluate(`localStorage.setItem('pi-lake-progress-v1',JSON.stringify({level:0,completed:[1],unlocked:['paths','ruler'],hand:'right'}));document.documentElement.dataset.testReload='old';location.reload()`);await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'older progress restored');
  assert.equal(await evaluate(`document.querySelector('#replay-tool').dataset.unlocked`),'true','Replay is unlocked for older progress');
  assert.equal(await evaluate(`document.querySelector('#ruler').dataset.unlocked`),'true','existing unlock remains');
  await evaluate(`document.querySelector('input[name="hand"][value="left"]').click()`);
  assert.deepEqual(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).completed`),[1],'saving under the renamed key preserves existing progress');
  await evaluate(`localStorage.removeItem('pi-lake-progress-v1');localStorage.removeItem('circle-lake-progress-v1');document.documentElement.dataset.testReload='old';location.reload()`);await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'clean progress restored');
  await click('#intro-continue');
  assert.equal(await evaluate(`document.querySelector('#launch').disabled`),false,'start control accepts clicks before choosing a destination');
  await click('#launch');assert.match(await evaluate(`document.querySelector('#status').textContent`),/Choose a landing spot/,'early start explains the next step');
  assert.equal(await evaluate(`document.querySelector('#launch').getAttribute('aria-label')`),'Start rowing','early click does not start the race');
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.boat-sprite')).display !== 'none'`),true,'boat is visible');
  const initial=await evaluate(`document.querySelector('.monster-sprite').getAttribute('transform')`);
  assert.ok(await evaluate(`document.querySelector('#tool-readout').hidden`),'Trace uses no lake-side explanation');
  await click('#tool-guide > summary');await click('#tool-guide details:first-of-type summary');
  assert.match(await evaluate(`document.querySelector('#tool-guide details[open] p').textContent`),/Circle ↶/);
  await click('#tool-guide > summary');
  await unlock('safe',1);assert.equal(await evaluate(`document.querySelector('#safe').getAttribute('aria-pressed')`),'true');
  assert.ok(await evaluate(`document.querySelector('#safe-reading').textContent.includes('solid band')`),'safe shore is explained');
  for(let chapter=0;chapter<3;chapter++){
    if(chapter>0){await evaluate(`document.querySelector('#chapter-select').value='${chapter}';document.querySelector('#chapter-select').dispatchEvent(new Event('change',{bubbles:true}))`);await click('#intro-continue');}
    if(chapter===2)assert.ok(await evaluate(`document.querySelector('#speed-label').textContent.includes('3.25×')`),'impossible chapter shows the same 3.25× speed');
    // The hit is just outside the painted shore, where users naturally click.
    const p=await lakePoint(true);await clickAt(p.x,p.y);
    assert.equal(await evaluate(`document.querySelector('#launch').disabled`),false,'shore click selects a landing point');
    await click('#launch');
    if(chapter===0){
      await wait(`document.querySelector('.oar').getAttribute('transform') !== 'rotate(0 -11 2)'`,'oars move while rowing');
      await wait(`document.querySelector('.monster-foot').getAttribute('transform') !== 'translate(0,0)'`,'monster walks along shore');
    }
    await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'race finishes');
    const message=await evaluate(`document.querySelector('#status').textContent`);
    assert.match(message,chapter<2?/You made it/:/Tagged at the bank/);
    if(chapter<2){assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'every winning straight chapter shows the escape');assert.equal(await evaluate(`document.querySelector('#victory-replay').hidden`),false,'escape scene can be replayed');}
    if(chapter===0){
      assert.ok(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).completed.includes(0)`),'victory is saved');
      await click('#notice-dismiss');
      assert.equal(await evaluate(`document.querySelector('#race-notice').hidden`),true,'result notice can be dismissed');
      await click('#result-open');
      assert.equal(await evaluate(`document.querySelector('#after').hidden`),false,'race result restores the victory actions');
      assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'runner appears after escape');
      assert.equal(await evaluate(`document.querySelector('.boat-passenger').getAttribute('display')`),'none','passenger leaves boat after winning');
      await click('#replay-tool');assert.equal(await evaluate(`document.querySelector('#replay-play').disabled`),false);await click('#replay-play');assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),'none','replay clears decorative victory');await click('#replay-tool');
      await click('#launch');const second=await lakePoint(true);await clickAt(second.x,second.y);await click('#launch');await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'second attempt finishes');
      await click('#replay-tool');assert.equal(await evaluate(`document.querySelector('#compare-prev').disabled`),false,'previous attempt can be compared');await click('#compare-prev');assert.ok(await evaluate(`document.querySelector('.previous-trace').getAttribute('display')!=='none' && !!document.querySelector('.previous-trace').getAttribute('d')`),'comparison draws the previous route');await click('#replay-tool');
    }
  }
  assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),true,'first chapter 3 loss leaves room for another try');
  await click('#journal-open-field');
  assert.equal(await evaluate(`!!document.querySelector('[data-page="pi"]')`),false,'the journal also holds back the solution');
  await click('[data-page="cord"]');await click('[data-cord="2"]');
  assert.match(await evaluate(`document.querySelector('.field-caption').textContent`),/Three cords/);
  await click('#journal-close');
  await click('#launch');
  const otherLanding=await lakePoint(false);await clickAt(otherLanding.x,otherLanding.y);await click('#launch');
  await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'second chapter 3 landing');
  await click('#investigate');assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/best landing/);await click('#journal-close');
  await click('#launch');
  assert.notEqual(await evaluate(`document.querySelector('.monster-sprite').getAttribute('transform')`),initial,'new attempt randomizes monster');
  await evaluate(`document.querySelector('#chapter-select').value='3';document.querySelector('#chapter-select').dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.ok(await evaluate(`document.querySelector('#speed-label').textContent.includes('3.25×')`),'free-steering chapter shows the 3.25× monster');
  assert.match(await evaluate(`document.querySelector('#instructions').textContent`),/arrow keys/,'chapter introduction explains steering');
  await click('#intro-continue');
  assert.equal(await evaluate(`document.querySelector('#route-tool').dataset.unlocked`),'true','route tool is unlocked');
  assert.equal(await evaluate(`document.querySelector('#route-tool').getAttribute('aria-pressed')`),'false','route tool is optional');
  await click('#route-tool');
  const firstRoutePoint=await lakePoint(true,30);await clickAt(firstRoutePoint.x,firstRoutePoint.y);
  assert.equal(await evaluate(`document.querySelectorAll('.planned-route circle').length`),1,'click adds a route point');
  await click('#route-undo');assert.equal(await evaluate(`document.querySelectorAll('.planned-route circle').length`),0,'undo removes a route point');
  await evaluate(`document.querySelector('#route-panel details').open=true;document.querySelector('#route-x').value='0.1';document.querySelector('#route-y').value='0'`);await click('#route-add');
  await evaluate(`document.querySelector('#route-x').value='0.1';document.querySelector('#route-y').value='0.1'`);await click('#route-add');
  assert.equal(await evaluate(`document.querySelectorAll('.planned-route circle').length`),2,'multiple route points appear in order');
  await click('#launch');await wait(`document.querySelector('#mode-readout').textContent.includes('Route complete')`,'boat follows both route points');
  assert.ok(await evaluate(`document.querySelector('#route-panel').hidden && document.querySelector('#replay-panel').hidden && !document.querySelector('#orbit-left').disabled`),'steering stays available after the final waypoint');
  const plannedBoat=await evaluate(`document.querySelector('.boat-sprite').getAttribute('transform')`);assert.match(plannedBoat,/translate\(321,321\)/,'planned route ends at second point');
  const ignoredTap=await lakePoint(true,45);await clickAt(ignoredTap.x,ignoredTap.y);await new Promise(r=>setTimeout(r,250));
  assert.equal(await evaluate(`document.querySelector('.boat-sprite').getAttribute('transform')`),plannedBoat,'lake clicks do not steer during a run');
  await click('#reset');await evaluate(`document.querySelector('#route-x').value='0.6';document.querySelector('#route-y').value='0'`);await click('#route-add');await click('#launch');
  await wait(`document.querySelector('#mode-readout').textContent.includes('Following')`,'planned route starts');
  await click('#steering-stop');assert.match(await evaluate(`document.querySelector('#mode-readout').textContent`),/Oars still/,'manual controls cancel route');
  await click('#reset');await click('#route-tool');await click('#launch');
  const before=await evaluate(`document.querySelector('.boat-sprite').getAttribute('transform')`);
  const scrollBefore=await evaluate(`window.scrollY`);
  // The main action has focus. Arrow input should still row without scrolling.
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  await wait(`document.querySelector('.boat-sprite').getAttribute('transform') !== ${JSON.stringify(before)}`,'arrow keys row without focusing lake');
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39});
  assert.equal(await evaluate(`window.scrollY`),scrollBefore,'arrow steering does not scroll');
  await unlock('inner',0);assert.equal(await evaluate(`document.querySelector('#pause').textContent`),'Resume','lesson pauses free steering');await click('#pause');await click('#inner-panel summary');await evaluate(`document.querySelector('#inner-radius').focus()`);
  const oldRadius=await evaluate(`Number(document.querySelector('#inner-radius').value)`);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowUp',code:'ArrowUp',windowsVirtualKeyCode:38});
  assert.ok(await evaluate(`Number(document.querySelector('#inner-radius').value)`)>oldRadius,'arrow keys still work in form fields');
  await click('#inner');
  await click('#heading-controls summary');await click('#heading-go');
  await click('#pause');assert.equal(await evaluate(`document.querySelector('#pause').textContent`),'Resume');
  await click('#pause');await click('#heading-go');
  await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'free attempt finishes');
  await click('#replay-tool');
  await evaluate(`document.querySelector('#replay-time').value='0';document.querySelector('#replay-time').dispatchEvent(new Event('input',{bubbles:true}))`);
  const startTrace=await evaluate(`document.querySelector('.boat-trace').getAttribute('d') || ''`);
  await evaluate(`document.querySelector('#replay-time').value='1000';document.querySelector('#replay-time').dispatchEvent(new Event('input',{bubbles:true}))`);
  assert.ok((await evaluate(`(document.querySelector('.boat-trace').getAttribute('d') || '').length`))>startTrace.length,'replay reveals only the path up to the selected time');
  await click('#replay-tool');await click('#launch');
  await click('#journal-open-field');await click('[data-page="pi"]');assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/best landing/);
  await click('#pi-next');const arcStart=await evaluate(`document.querySelector('.unwrap-curve').getAttribute('d')`);await wait(`document.querySelector('.unwrap-curve').getAttribute('d') !== ${JSON.stringify(arcStart)}`,'shore unwraps');await click('#replay-unwrap');assert.ok(await evaluate(`!!document.querySelector('.unwrap-curve').getAttribute('d')`),'unwrap animation can be replayed');await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await click('#replay-unwrap');const stillPath=await evaluate(`document.querySelector('.unwrap-curve').getAttribute('d')`);await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate(`document.querySelector('.unwrap-curve').getAttribute('d')`),stillPath,'reduced motion shows the final diagram without animation');await send('Emulation.setEmulatedMedia',{features:[]});await click('#pi-next');assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/π \(pi\)/);await click('#pi-next');await click('[data-cord="3"]');assert.match(await evaluate(`document.querySelector('.field-caption').textContent`),/π radians/);await click('#pi-next');assert.match(await evaluate(`document.querySelector('#experiment').textContent`),/3.25/);await click('#pi-next');await click('#try-steering');
  assert.equal(await evaluate(`document.querySelector('#chapter-title').textContent`),'A boat that can steer');
  assert.ok(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).completed.includes(2)`),'investigation completes impossible chapter');
  await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload && document.querySelector('#chapter-select').value === '3'`,'chapter restored');
  assert.ok(await evaluate(`document.querySelector('#chapter-select').options[0].textContent.startsWith('✓')`),'completion indicator survives reload');
  await click('#intro-continue');await click('#story-toggle');assert.equal(await evaluate(`document.querySelector('#chapter-intro').hidden`),false,'story can be reopened');await click('#intro-continue');
  await send('Emulation.setDeviceMetricsOverride',{width:844,height:390,deviceScaleFactor:1,mobile:true});
  assert.equal(await evaluate(`document.documentElement.scrollWidth>innerWidth`),false,'landscape fits viewport');
  await withTools(()=>click('#inner'));assert.equal(await evaluate(`document.querySelector('#inner-panel').hidden`),false,'inner circle has a control');
  for(const [tool, answer] of [['ruler',0],['opposite',1]]) {await withTools(()=>unlock(tool,answer));assert.equal(await evaluate(`document.querySelector('#${tool}').getAttribute('aria-pressed')`),'true',`${tool} toggles on`);}
  assert.ok(await evaluate(`(()=>{const line=document.querySelector('.compass-line');return Math.abs(+line.getAttribute('x1') + +line.getAttribute('x2') - 600)<1e-8 && Math.abs(+line.getAttribute('y1') + +line.getAttribute('y2') - 600)<1e-8;})()`),'compass diameter passes through the lake center');
  assert.ok(await evaluate(`Number(document.querySelector('.safe-band circle').getAttribute('r'))>210 && !!(document.querySelector('.map-traces').compareDocumentPosition(document.querySelector('.map-compass')) & Node.DOCUMENT_POSITION_FOLLOWING)`),'the safe band and compass stay clear of the traces');
  await withTools(()=>click('#replay-tool'));assert.ok(await evaluate(`document.querySelector('#replay-panel').hidden`),'empty replay controls stay off the lake');await withTools(()=>click('#replay-tool'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  const layout=await evaluate(`(()=>{document.querySelector('#lake').scrollIntoView({block:'center',behavior:'instant'});const lake=document.querySelector('#lake').getBoundingClientRect(),button=document.querySelector('#launch').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,lakeBottom:lake.bottom,buttonTop:button.top,buttonBottom:button.bottom,viewport:innerHeight};})()`);
  assert.equal(layout.overflow,false,'mobile layout does not overflow');
  assert.ok(layout.buttonTop >= layout.lakeBottom - 2,'rowing control sits below the lake and does not cover the boat');
  await evaluate(`document.querySelector('#chapter-select').value='0';document.querySelector('#chapter-select').dispatchEvent(new Event('change',{bubbles:true}))`);
  await click('#intro-continue');
  const mobilePoint=await lakePoint(true,200);await clickAt(mobilePoint.x,mobilePoint.y);
  assert.equal(await evaluate(`document.querySelector('#launch').disabled`),false,'mobile shore selection enables rowing');
  await click('#launch');await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'mobile race finishes');
  assert.match(await evaluate(`document.querySelector('#status').textContent`),/You made it/);
  await withTools(()=>click('#replay-tool'));
  for(const [width,height] of [[390,844],[844,390]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    assert.ok(await evaluate(`(()=>{const panel=document.querySelector('#replay-panel').getBoundingClientRect(),slider=document.querySelector('#replay-time').getBoundingClientRect();return slider.width>0 && slider.left>=panel.left && slider.right<=panel.right;})()`),'visible replay controls fit the panel');
  }
  await withTools(()=>click('#replay-tool'));
  // Drive a legal 4× escape through the same precision controls offered to players.
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await evaluate(`document.querySelector('#chapter-select').value='3';document.querySelector('#chapter-select').dispatchEvent(new Event('change',{bubbles:true}))`);await click('#intro-continue');await click('#launch');
  assert.match(await winWithPrecision(),/You made it/,'precision steering wins chapter 4');
  assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'chapter 4 victory shows the escape');
  assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),true,'chapter 4 win keeps the next challenge open for discovery');
  await click('#next');
  assert.equal(await evaluate(`document.querySelector('#sketch-open').hidden`),true,'no sand map spoiler after a clean win');
  await click('#intro-continue');
  for(let tries=1;tries<=2;tries++) {
    await click('#launch');await rowToMoss();
    await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'chapter 5 tag');
    assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),tries===1,'offer strategy once the player has experimented');
    if(tries===2) {
      await click('#investigate');
      assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/gain a little/);
      await click('#journal-done');
      await click('#journal-menu > summary');await click('[data-entry="sketch"]');
      await click('#sketch-next');assert.match(await evaluate(`document.querySelector('#journal-copy').textContent`),/tangent/);
      await click('#exit-radial');await click('#exit-tangent');await click('#sketch-next');
      await click('#journal-menu > summary');
    }
    await click('#launch');
  }
  await click('#launch');assert.match(await winWithPrecision(),/You made it/,'precision steering wins chapter 5');
  assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'chapter 5 victory shows the escape');
  await click('#investigate');
  await click('[data-loop="0.2"]');assert.match(await evaluate(`document.querySelector('.field-caption').textContent`),/passed/);
  await click('#strategy-next');
  await click('#exit-replay');
  const exitStart=await evaluate(`document.querySelector('.exit-track .traveler').getAttribute('transform')`);
  await wait(`document.querySelector('.exit-track .traveler').getAttribute('transform') !== ${JSON.stringify(exitStart)}`,'exit diagram animates');
  await click('#strategy-next');
  await click('#experiment summary');assert.match(await evaluate(`document.querySelector('#experiment details[open]').textContent`),/k < 1 \+ π/);
  await click('#strategy-next');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await click('#exit-radial');assert.match(await evaluate(`document.querySelector('.field-caption').textContent`),/0.04/);
  await click('#exit-tangent');assert.match(await evaluate(`document.querySelector('.field-caption').textContent`),/0.53/);
  const stillExit=await evaluate(`document.querySelector('.exit-track .traveler').getAttribute('transform')`);
  await click('#exit-replay');assert.equal(await evaluate(`document.querySelector('.exit-track .traveler').getAttribute('transform')`),stillExit,'reduced motion uses the final tangent diagram');
  await send('Emulation.setEmulatedMedia',{features:[]});await click('#strategy-next');
  assert.match(await evaluate(`document.querySelector('#speed-label').textContent`),/4×/,'challenge starts at 4×');
  await click('#intro-continue');await click('#launch');
  const outcome=await winWithPrecision();
  assert.match(outcome,/escaped at 4×/,'precision steering wins a legal 4× race');
  assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'challenge win shows the escape');
  await click('#investigate');
  assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/mark on the bark/);
  for(let page=0;page<3;page++) await click('#limit-next');
  await click('#experiment details summary');
  assert.match(await evaluate(`document.querySelector('#experiment details[open]').textContent`),/two thirds/);
  await click('#limit-next');assert.match(await evaluate(`document.querySelector('#experiment').textContent`),/digits/);
  await click('#limit-next');
  await click('#victory-replay');assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'escape scene is replayable');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).bestChallenge`),4,'challenge victory saves best speed');
  await click('#launch');assert.ok(Math.abs(await evaluate(`Number(document.querySelector('#record-speeds').textContent.match(/This race ([\\d.]+)/)[1])`)-(4+(Math.PI-3)/2))<1e-12,'next attempt moves halfway toward 1 + pi');
  await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'challenge progress restored');
  assert.match(await evaluate(`document.querySelector('#speed-label').textContent`),/≈4\.07×/,'rounded challenge speed survives reload');
  assert.match(await evaluate(`document.querySelector('#challenge-record').textContent`),/Best escape · 4×/,'best escape survives reload');
  await click('#intro-continue');await click('#launch');
  await rowToMoss();
  await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'challenge loss finishes');
  assert.match(await evaluate(`document.querySelector('#status').textContent`),/Tagged at the bank/,'direct pursuit is a loss');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).bestChallenge`),4,'loss does not change the record');
  await click('#launch');assert.match(await evaluate(`document.querySelector('#record-speeds').textContent`),/4\.070796/,'loss retries at the same challenge speed');
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate(`document.querySelector('#chapter-select').value='0';document.querySelector('#chapter-select').dispatchEvent(new Event('change',{bubbles:true}))`);await click('#intro-continue');
  const reducedPoint=await lakePoint(true);await clickAt(reducedPoint.x,reducedPoint.y);await click('#launch');
  assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('display')`),null,'reduced motion shows the final victory scene');
  const stillRunner=await evaluate(`document.querySelector('.victory-runner').getAttribute('transform')`);await new Promise(r=>setTimeout(r,100));assert.equal(await evaluate(`document.querySelector('.victory-runner').getAttribute('transform')`),stillRunner,'victory scene does not animate with reduced motion');
  await send('Emulation.setEmulatedMedia',{features:[]});
  // Real touch sequences, without auto-scrolling, in both phone orientations.
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);
  await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'touch game loaded');
  await click('#intro-guide');
  assert.match(await evaluate(`document.querySelector('#play-guide').textContent`),/your journal/i,'guide introduces the journal before play');
  await click('#play-guide-done');
  await click('#chapters-open');
  await click('[data-chapter="3"]');
  await click('#intro-continue');await click('#launch');
  assert.equal(await evaluate(`document.querySelector('#steering-controls').open`),false,'precision controls start folded on touch');
  const joystickBox=()=>evaluate(`(()=>{
    const stick=document.querySelector('#joystick').getBoundingClientRect();
    const lake=document.querySelector('#lake').getBoundingClientRect();
    const pause=document.querySelector('#pause').getBoundingClientRect();
    return {
      x:stick.x+stick.width/2,y:stick.y+stick.height/2,r:stick.width*.32,
      inside:stick.left>=0 && stick.right<=innerWidth && stick.top>=0 && stick.bottom<=innerHeight,
      disjoint:stick.top>=lake.bottom || stick.right<=lake.left || stick.left>=lake.right,
      pauseVisible:pause.top>=0 && pause.bottom<=innerHeight
    };
  })()`);
  for(const [width,height] of [[390,844],[320,568],[320,480],[844,390],[568,320]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate('window.scrollTo(0,0)');
    const stick=await joystickBox();
    assert.ok(stick.inside && stick.disjoint && stick.pauseVisible,`stick and pause fit outside the lake at ${width}×${height}`);
  }
  const joystick=await joystickBox();
  const touchBefore=await evaluate(`document.querySelector('.boat-sprite').getAttribute('transform')`);
  await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:joystick.x,y:joystick.y,id:1}]});
  await send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:joystick.x+joystick.r,y:joystick.y,id:1}]});
  await wait(`document.querySelector('.boat-sprite').getAttribute('transform') !== ${JSON.stringify(touchBefore)}`,'joystick rows the boat');
  await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await evaluate(`document.querySelector('.joystick-knob').style.transform`),'','joystick recenters on release');
  await withTools(async()=>{
    await click('#settings-open');
    await evaluate(`document.querySelector('input[name="hand"][value="right"]').click();document.querySelector('.testing-settings').open=true`);
    await click('#unlock-all');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).unlocked.length`),7,'unlock all saves tools');
    assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).hand`),'right','hand setting saved');
    await click('#settings-close');
  });
  await click('#pause');
  assert.ok((await joystickBox()).x>284,'right hand setting moves the joystick to the right in landscape');
  await evaluate(`const data=JSON.parse(localStorage.getItem('circle-lake-progress-v1'));data.unlocked.push('watch','zoom','tangent');localStorage.setItem('circle-lake-progress-v1',JSON.stringify(data));document.documentElement.dataset.testReload='old';location.reload()`);
  await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'settings restored');
  assert.equal(await evaluate(`document.querySelector('input[name="hand"][value="right"]').checked`),true,'hand setting survives reload');
  assert.equal(await evaluate(`document.querySelectorAll('.tool.unlocked').length`),7,'tool unlocks survive reload');
  assert.equal(await evaluate(`document.querySelector('#game-panel').classList.contains('right-stick')`),true,'right handed layout survives reload');

  // Chapter 3 surfaces its clue in the visible race area and keeps it after dismissal or reload.
  await send('Emulation.setDeviceMetricsOverride',{width:320,height:568,deviceScaleFactor:1,mobile:true});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate(`localStorage.removeItem('circle-lake-progress-v1');document.documentElement.dataset.testReload='old';location.reload()`);
  await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'clean chapter 3 playthrough');
  await click('#chapters-open');await click('[data-chapter="2"]');await click('#intro-continue');
  for(let attempt=0;attempt<2;attempt++){
    const svg=await evaluate(`(()=>{const r=document.querySelector('#lake').getBoundingClientRect();return {x:r.x+r.width*.75,y:r.y+r.height*.5};})()`);
    await tapAt(svg.x,svg.y);
    await wait(`document.querySelector('#announcements').textContent.includes('Landing marked')`,'touch selects a shore point');
    await click('#launch');
    await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'touch race finishes');
    assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),attempt===0,'clue follows the second landing');
    if(attempt===0) {
      await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);
      await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'first tag survives reload');
      await click('#intro-continue');
    }
  }
  assert.match(await evaluate(`document.querySelector('#announcements').textContent`),/The shore map is ready/,'clue is also announced');
  for(const [width,height] of [[320,568],[320,480],[568,320],[844,390]]){
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:true});
    await evaluate('window.scrollTo(0,0)');
    assert.ok(await evaluate(`(()=>{
      const b=document.querySelector('#investigate'),r=b.getBoundingClientRect();
      const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
      return r.top>=0 && r.bottom<=innerHeight && b.contains(hit);
    })()`),`shore clue is fully visible without scrolling at ${width}×${height}`);
  }
  await click('#notice-dismiss');
  assert.equal(await evaluate(`document.activeElement.id`),'shore-clue','dismissing the clue leaves a focused shortcut');
  await click('#launch');
  assert.equal(await evaluate(`document.querySelector('#shore-clue').hidden`),false,'clue remains after retry');
  await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);
  await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'shore clue survives reload');
  await click('#intro-continue');await click('#shore-clue');
  assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/best landing/);
  await click('#journal-close');
  const landing=await lakePoint(true);
  await tapAt(landing.x,landing.y);
  await wait(`document.querySelector('#announcements').textContent.includes('Landing marked')`,'third landing selected by touch');
  await click('#launch');
  await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'third touch race finishes');
  assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),true,'third tag keeps the shortcut without repeating the clue');
  await send('Emulation.setTouchEmulationEnabled',{enabled:false});
  // A hint follows the second tag even if a player leaves and comes back.
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await evaluate(`localStorage.removeItem('circle-lake-progress-v1');document.documentElement.dataset.testReload='old';location.reload()`);
  await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'clean hint playthrough');
  for(const [chapter,clue] of [[0,'ruler'],[1,'opposite'],[3,'loops'],[5,'inner']]) {
    await evaluate(`document.querySelector('[data-chapter="${chapter}"]').click()`);
    await click('#intro-continue');
    for(let attempt=1;attempt<=2;attempt++) {
      if(chapter<3) {
        const point=await lakePoint(false);await clickAt(point.x,point.y);await click('#launch');
      } else {
        await click('#launch');await rowToMoss();
      }
      await wait(`document.querySelector('#launch').getAttribute('aria-label') === 'Try again'`,'tag recorded');
      assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),attempt===1,'wait for consecutive tags');
      if(attempt===1){
        await evaluate(`document.documentElement.dataset.testReload='old';location.reload()`);
        await wait(`document.documentElement?.dataset.gameReady === 'true' && !document.documentElement.dataset.testReload`,'reload between tags');
        await click('#intro-continue');
      }
    }
    assert.equal(await evaluate(`document.querySelector('#investigate').dataset.page`),clue,'chapter-specific suggestion');
    await click('#investigate');
    if(clue==='loops') {
      assert.match(await evaluate(`document.querySelector('#journal-title').textContent`),/gain a little/);await click('#journal-close');
    } else {
      assert.equal(await evaluate(`document.querySelector('#tool-lesson').open`),true,'hint opens the tool activity');
      await click('#lesson-later');
    }
    if(chapter===0) {
      await click('#launch');const opposite=await lakePoint(true);await clickAt(opposite.x,opposite.y);await click('#launch');
      assert.equal(await evaluate(`JSON.parse(localStorage.getItem('circle-lake-progress-v1')).tags[0]`),0,'an escape resets the streak');
      await click('#launch');const near=await lakePoint(false);await clickAt(near.x,near.y);await click('#launch');
      assert.equal(await evaluate(`document.querySelector('#investigate').hidden`),true,'a single tag after a win gives room to retry');
    }
  }
  assert.deepEqual(errors,[],'no browser JavaScript exceptions');
  console.log('Browser playthrough passed across six chapters, the journal, tools, touch controls and saved progress.');
} finally {ws.close();await fetch(`${base}/json/close/${target.id}`);}
