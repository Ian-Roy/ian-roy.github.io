import * as d3 from 'd3';
import { point, race, signedAngle, stepFree, nextChallengeSpeed, type FreeState } from './model';
import { directEscape } from './tools';
import { shoreTrace } from './shore-trace';

import { levels, escapeLines } from './story';
import { lessons, loopFigure, cordFigure, exitFigure, exitRadius, cordPage, loopClue, limitPages, routeSketch, strategyPages, piPages, type FieldPage } from './field-guide';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const svg = d3.select<SVGSVGElement, unknown>('#lake');
const toolIds=['paths','ruler','opposite','safe','inner','replay-tool','route-tool'];
type Progress = {tags:number[], foundLoop:boolean, level:number, completed:number[], unlocked:string[], hand:'left'|'right', bestChallenge:number|null};
const storageKey='circle-lake-progress-v1';
const legacyStorageKey='pi-lake-progress-v1';
function loadProgress(): Progress {
  const defaults:Progress={tags:levels.map(()=>0),foundLoop:false,level:0,completed:[],unlocked:['paths','replay-tool','route-tool'],hand:'left',bestChallenge:null};
  try { const data=JSON.parse(localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey) ?? '{}'); return {
    tags:levels.map((_,i)=>Array.isArray(data.tags) && Number.isInteger(data.tags[i]) ? Math.max(0,Math.min(2,data.tags[i])) : 0),
    foundLoop:data.foundLoop===true,
    level:Number.isInteger(data.level) && data.level>=0 && data.level<levels.length ? data.level : 0,
    completed:Array.isArray(data.completed) ? data.completed.filter((n:unknown)=>Number.isInteger(n) && Number(n)>=0 && Number(n)<levels.length) : [],
    unlocked:Array.isArray(data.unlocked) ? [...new Set<string>(['paths','replay-tool','route-tool',...data.unlocked.filter((id:unknown):id is string=>typeof id==='string' && toolIds.includes(id))])] : defaults.unlocked,
    hand:data.hand==='right'?'right':'left',
    bestChallenge:typeof data.bestChallenge==='number' && Number.isFinite(data.bestChallenge) && data.bestChallenge>=4 && data.bestChallenge<1+Math.PI ? data.bestChallenge : null
  }; } catch { return defaults; }
}
const progress=loadProgress();
function saveProgress() { try {localStorage.setItem(storageKey,JSON.stringify(progress));} catch { /* Play remains available when storage is blocked. */} }
function completeChapter(n:number){if(!progress.completed.includes(n)){progress.completed.push(n);saveProgress();} updateChapters();}
function updateChapters(){
  const select=$<HTMLSelectElement>('chapter-select');
  [...select.options].forEach((o,i)=>{o.textContent=o.textContent!.replace(/^✓ /,'');if(progress.completed.includes(i))o.textContent='✓ '+o.textContent;});
  document.querySelectorAll<HTMLButtonElement>('[data-chapter]').forEach(button=>{const n=Number(button.dataset.chapter);button.setAttribute('aria-current',String(n===progress.level));button.querySelector('.chapter-check')!.textContent=progress.completed.includes(n)?'✓':'›';button.setAttribute('aria-label',`Chapter ${n+1}: ${levels[n].title}${progress.completed.includes(n)?', complete':''}`);});
}
function updateTools(){toolIds.forEach(id=>{const button=$(id), unlocked=progress.unlocked.includes(id);button.classList.toggle('unlocked',unlocked);button.setAttribute('aria-label',`${button.title}${unlocked?'':', locked; tap to discover'}`);button.dataset.unlocked=String(unlocked);if(id==='route-tool')button.hidden=!isFreeLevel();});}
let level = progress.level,
  challengeSpeed=nextChallengeSpeed(progress.bestChallenge), monsterStart = Math.random() * Math.PI * 2, angle: number | null = null;
let running = false, finished = false, paused = false;
const hasShoreNotes = () => progress.tags[2] >= 2 || progress.completed.includes(2);
const hasStrategyNotes = () => progress.completed.some(n => n >= 4);
let result: ReturnType<typeof race> | null = null, animation: d3.Timer | null = null;
let free: FreeState = {x: 0, y: 0, monster: monsterStart, outcome: null};
let waypoint: [number, number] | null = null;
let plannedPoints:[number,number][]=[], routeIndex=0, routeActive=false;
let preciseMode: {kind:'heading', angle:number}|{kind:'orbit', sign:number, radius:number}|null=null;
const isFreeLevel=()=>level>=3;
const currentSpeed=()=>level===5 ? challengeSpeed : levels[level].speed;
function storySpeed(speed:number) {
  const rounded=Number(speed.toFixed(2));
  return rounded===speed ? `${rounded}×` : `about ${rounded}×`;
}
let boatTrail: [number, number][] = [], shoreTrail: number[] = [];
let lastFrame = 0, accumulator = 0;
let journalAnimation: d3.Timer | null = null;
const toolOn=(id:string)=>$(id).getAttribute('aria-pressed')==='true';
type Frame={x:number,y:number,m:number,time:number};
let freeElapsed=0, frames:Frame[]=[], lastFrames:Frame[]=[], previousFrames:Frame[]=[], replayFrame:Frame|null=null, replayTimer:d3.Timer|null=null;
let replayIndex=0, previousBoatD:string|null=null, previousMonsterD:string|null=null;
let previousFrame:FreeState|null=null;

const keys = new Set<string>();
let joystickVector:[number,number]=[0,0], joystickPointer:number|null=null;
const touchDevice=matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints>0;
const joystick=$('joystick');
const gamePanel=$('game-panel');
const dialog = $<HTMLDialogElement>('journal');
const lessonDialog = $<HTMLDialogElement>('tool-lesson');
const settings=$<HTMLDialogElement>('settings');
const mobileMenu=$<HTMLDialogElement>('mobile-menu');
const playGuide=$<HTMLDialogElement>('play-guide');
const compactLayout=matchMedia('(max-width: 800px), (max-height: 540px) and (orientation: landscape), (max-width: 1050px) and (pointer: coarse)');
const status=$('status');
let steeringTipSeen=false;

function announce(message:string) {
  const region=$('announcements');
  if(region.textContent!==message) region.textContent=message;
}
function updateShoreClue() {
  const notice=$('race-notice');
  const clueAlreadyOffered=!notice.hidden && $('investigate').dataset.page==='pi' && !$('investigate').hidden;
  $('shore-clue').hidden=level!==2 || !hasShoreNotes() || progress.completed.includes(2) || running || clueAlreadyOffered;
}
function showNotice(message:string, tone='tip', heading='') {
  status.textContent=message;
  if(heading) {
    const title=document.createElement('strong');
    title.textContent=heading;
    status.prepend(title);
  }
  const notice=$('race-notice');
  notice.dataset.tone=tone;
  notice.hidden=false;
  announce(heading ? heading+'. '+message : message);
  updateShoreClue();
}
function clearNotice() {
  $('race-notice').hidden=true;
  $('result-open').hidden=true;
  status.textContent='';
  $('after').hidden=true;
  announce('');
  updateShoreClue();
}
function showMode(message='') {
  const mode=$('mode-readout');
  mode.hidden=!message;
  if(mode.textContent!==message) mode.textContent=message;
}
function clearJoystick() {
  const pointer=joystickPointer;
  joystickVector=[0,0];
  joystickPointer=null;
  if(pointer!==null && joystick.hasPointerCapture(pointer)) joystick.releasePointerCapture(pointer);
  joystick.querySelector<HTMLElement>('.joystick-knob')!.style.transform='';
}
function updateRowControls() {
  const steering=isFreeLevel() && running;
  for(const button of document.querySelectorAll<HTMLButtonElement>('#circle-controls button, .pad button, #heading-go')) button.disabled=!steering || paused;
  $('circle-controls').hidden=!steering;
  $('steering-controls').hidden=!steering;
  $('steer-zone').hidden=!(touchDevice && steering);
  $('steer-zone').classList.toggle('is-paused',paused);
  gamePanel.classList.toggle('touch-steering',touchDevice && steering);
  gamePanel.classList.toggle('right-stick',touchDevice && progress.hand==='right');
}
function pauseForReading() {
  if(running && isFreeLevel() && !paused) $('pause').click();
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const map = (p: [number, number]): [number, number] => [300 + p[0] * 210, 300 + p[1] * 210];
const xy = (a: number, r = 1) => map(point(a, r));
const g = svg.append('g');
g.append('circle').attr('cx',300).attr('cy',300).attr('r',250).attr('fill','#dbe7d7');
g.append('circle').attr('cx',300).attr('cy',300).attr('r',228).attr('fill','#c6d9c4');
g.append('circle').attr('cx',300).attr('cy',300).attr('r',216).attr('fill','#eadbb8');
g.append('circle').attr('cx',300).attr('cy',300).attr('r',210).attr('fill','#9bcfc9').attr('stroke','#f7f1d7').attr('stroke-width',4);
g.append('circle').attr('cx',300).attr('cy',300).attr('r',192).attr('fill','none').attr('stroke','#c9e7dc').attr('stroke-width',1).attr('stroke-dasharray','2 9');
const details = g.append('g').attr('fill','none').attr('stroke','#cbe7db').attr('stroke-width',2).attr('opacity',.8);
[[185,220],[370,185],[205,365],[380,365],[270,145]].forEach(([x,y])=>details.append('path').attr('d',`M${x-13},${y} q13,-6 26,0`));
const pathLayer = g.append('g').attr('class','map-traces').attr('fill','none').attr('stroke-linecap','round').attr('pointer-events','none');
const previousPath=pathLayer.append('path').attr('class','previous-trace').attr('stroke','#895b9b').attr('stroke-width',3).attr('stroke-dasharray','8 4 2 4');
const previousMonster=pathLayer.append('path').attr('stroke','#bd769f').attr('stroke-width',3).attr('stroke-dasharray','2 5');
const boatPath = pathLayer.append('path').attr('class','boat-trace').attr('stroke','#fffae9').attr('stroke-width',3);
const monsterPath = pathLayer.append('path').attr('class','monster-trace').attr('stroke','#a95c40').attr('stroke-width',3.5).attr('stroke-dasharray','2 6');
const inner = g.append('circle').attr('cx',300).attr('cy',300).attr('r',52.5).attr('fill','none').attr('stroke','#315e4d').attr('stroke-width',2).attr('stroke-dasharray','4 6').attr('opacity',.65);
const compareCircle=g.append('circle').attr('cx',300).attr('cy',300).attr('fill','none').attr('stroke','#9b698d').attr('stroke-width',2).attr('stroke-dasharray','2 5');
// The safe band has its own margin outside the shore where Moss leaves tracks.
const safeBandRadius=228;
const safeLayer=g.append('g').attr('class','safe-band').attr('fill','none').attr('pointer-events','none');
safeLayer.append('circle').attr('cx',300).attr('cy',300).attr('r',safeBandRadius).attr('stroke','#a56857').attr('stroke-width',3).attr('stroke-dasharray','2 5');
const greenBanks=safeLayer.append('path').attr('stroke','#19724f').attr('stroke-width',7);
const guideLayer=g.append('g').attr('fill','none').attr('stroke','#365f52').attr('stroke-width',2).attr('stroke-dasharray','5 5').attr('pointer-events','none');
const rulerBoat=guideLayer.append('line'), rulerMonster=guideLayer.append('path');
const rulerTicks=guideLayer.append('g').attr('stroke-dasharray','none');
const plannedLayer=g.append('g').attr('class','planned-route').attr('aria-hidden','true').attr('pointer-events','none');
const plannedLine=plannedLayer.append('path').attr('fill','none').attr('stroke','#704b8d').attr('stroke-width',3).attr('stroke-dasharray','5 5');
const plannedMarkers=plannedLayer.append('g');
const target = g.append('g').attr('aria-hidden','true');
target.append('circle').attr('r',13).attr('fill','#fff8dc').attr('stroke','#c98b63').attr('stroke-width',2);
target.append('path').attr('d','M-5 0H5 M0 -5V5').attr('stroke','#bc805c').attr('stroke-width',2);
// Keep the diameter legible above the wake, even when the selected landing is opposite Moss.
const compass=g.append('g').attr('class','map-compass').attr('pointer-events','none');
const oppositeLine=compass.append('line').attr('class','compass-line').attr('stroke','#856320').attr('stroke-width',2.5).attr('stroke-dasharray','9 4 2 4');
const starStem=compass.append('line').attr('stroke','#856320').attr('stroke-width',1.5);
const oppositeMark=compass.append('g').attr('class','compass-star').attr('aria-hidden','true');
oppositeMark.append('circle').attr('r',10).attr('fill','#fff0b5').attr('stroke','#88692f').attr('stroke-width',1.5);
oppositeMark.append('text').attr('text-anchor','middle').attr('y',4.5).attr('fill','#74541b').attr('font-size',14).text('★');
target.raise();
// The sprites are decorative: their centers alone represent the simulated positions.
const boat = g.append('g').attr('class','boat-sprite').attr('aria-hidden','true');
const boatFacing=boat.append('g').attr('class','boat-facing'); // Bow points up before rotation.
boatFacing.append('ellipse').attr('cy',4).attr('rx',24).attr('ry',31).attr('fill','#6faea9').attr('opacity',.35);
const oars=boatFacing.selectAll<SVGGElement,number>('.oar').data([-1,1]).join('g').attr('class','oar');
oars.append('path').attr('d',d=>`M${d*11},2 L${d*32},8`).attr('stroke','#795940').attr('stroke-width',2.5).attr('stroke-linecap','round');
oars.append('path').attr('d',d=>`M${d*30},7 L${d*38},10`).attr('stroke','#d4a56d').attr('stroke-width',5).attr('stroke-linecap','round');
boatFacing.append('path').attr('d','M0,-28 Q17,-21 16,1 Q15,21 0,27 Q-15,21 -16,1 Q-17,-21 0,-28Z').attr('fill','#a66f4a').attr('stroke','#78583e').attr('stroke-width',2);
boatFacing.append('path').attr('d','M0,-21 Q11,-16 11,1 Q11,16 0,21 Q-11,16 -11,1 Q-11,-16 0,-21Z').attr('fill','#d6ae7e');
boatFacing.append('path').attr('d','M-11,-7 Q0,-4 11,-7 M-11,9 Q0,12 11,9').attr('fill','none').attr('stroke','#8c6246').attr('stroke-width',2.5);
boatFacing.append('circle').attr('class','boat-passenger').attr('cy',1).attr('r',5.5).attr('fill','#eed0a5').attr('stroke','#956e50').attr('stroke-width',1);
boatFacing.append('path').attr('class','boat-passenger').attr('d','M-6,7 Q0,3 6,7 L7,13 Q0,16 -7,13Z').attr('fill','#547f70');
const monster = g.append('g').attr('class','monster-sprite').attr('aria-hidden','true');
monster.append('ellipse').attr('cy',18).attr('rx',23).attr('ry',5).attr('fill','#758970').attr('opacity',.35);
const monsterFacing=monster.append('g').attr('class','monster-facing');
const feet=monsterFacing.selectAll<SVGGElement,number>('.monster-foot').data([-1,1]).join('g').attr('class','monster-foot');
feet.append('path').attr('d',d=>`M${d*8},9 L${d*9},19 Q${d*10},23 ${d*16},22 Q${d*20},21 ${d*18},18 L${d*13},15 L${d*13},9Z`).attr('fill','#a96650').attr('stroke','#895542').attr('stroke-width',1.5).attr('stroke-linejoin','round');
const monsterBody=monsterFacing.append('g').attr('class','monster-body');
monsterBody.append('path').attr('d','M-21,12 Q-23,-4 -15,-12 L-13,-22 L-5,-16 Q0,-19 6,-16 L14,-22 L16,-11 Q23,-2 20,12 Q0,20 -21,12Z').attr('fill','#c98665').attr('stroke','#a96650').attr('stroke-width',2);
monsterBody.append('ellipse').attr('cx',2).attr('cy',7).attr('rx',10).attr('ry',6).attr('fill','#e6aa86').attr('opacity',.65);
monsterBody.selectAll('.eye').data([-6,8]).join('circle').attr('cx',d=>d).attr('cy',-4).attr('r',2).attr('fill','#4e473b');
monsterBody.append('path').attr('d','M-2,3 Q2,7 6,3').attr('fill','none').attr('stroke','#714f40').attr('stroke-width',1.5).attr('stroke-linecap','round');
monsterBody.append('circle').attr('cx',-12).attr('cy',3).attr('r',2.5).attr('fill','#e8a48e').attr('opacity',.8);
// This scene is decorative and only starts after the outcome has been decided.
const runner=g.append('g').attr('class','victory-runner').attr('aria-hidden','true').attr('display','none').attr('pointer-events','none');
const runnerBody=runner.append('g');
runnerBody.append('circle').attr('cy',-12).attr('r',5).attr('fill','#eed0a5').attr('stroke','#956e50');
runnerBody.append('path').attr('d','M-5,-6 Q0,-9 5,-6 L7,4 L-7,4Z').attr('fill','#547f70').attr('stroke','#315e4d');
runnerBody.append('path').attr('d','M-5,-3 L-11,3 M5,-3 L11,1').attr('stroke','#956e50').attr('stroke-width',3).attr('stroke-linecap','round');
const runnerLegs=runnerBody.selectAll<SVGLineElement,number>('.runner-leg').data([-1,1]).join('line').attr('class','runner-leg').attr('x1',d=>d*3).attr('y1',3).attr('x2',d=>d*5).attr('y2',12).attr('stroke','#76563f').attr('stroke-width',3).attr('stroke-linecap','round');
let victoryTimer:d3.Timer|null=null;
function stopVictory(){victoryTimer?.stop();victoryTimer=null;runner.attr('display','none');boatFacing.selectAll('.boat-passenger').attr('display',null);}
function playVictory(){
  stopVictory();const last=frames[frames.length-1];if(!last)return;
  const landing=Math.atan2(last.y,last.x), startMonster=last.m, chase=signedAngle(startMonster,landing);
  runner.attr('display',null);boatFacing.selectAll('.boat-passenger').attr('display','none');
  const draw=(t:number)=>{const distance=1+0.27*t, p=xy(landing,distance);runner.attr('transform',`translate(${p[0]},${p[1]})`);const stride=reduced.matches?0:Math.sin(t*Math.PI*10);runnerLegs.attr('x2',d=>d*5+stride*d*5).attr('y2',d=>12-Math.max(0,d*stride)*4);feet.attr('transform',d=>`translate(${d*stride*3},${Math.max(0,d*stride)*-3})`);pos(monster,xy(startMonster+chase*Math.min(1,t*.7)));};
  if(reduced.matches){draw(1);return;}draw(0);victoryTimer=d3.timer(elapsed=>{const t=Math.min(1,elapsed/2200);draw(t);if(t===1){victoryTimer?.stop();victoryTimer=null;}});
}
let boatHeading=-Math.PI/2, monsterFacingRight=1;
const hit = g.append('rect').attr('class','lake-hit').attr('x',0).attr('y',0).attr('width',600).attr('height',600).attr('fill','transparent').attr('aria-hidden','true');
const line = d3.line<[number,number]>();
function pos(sel: d3.Selection<SVGGElement,unknown,HTMLElement,any>, p:[number,number]) { sel.attr('transform',`translate(${p[0]},${p[1]})`); }
function arcPath(turn:number, fraction=1) { return shoreTrace([monsterStart,monsterStart+turn*fraction]); }
function sampledFrames(data:Frame[], count=data.length):Frame[] {
  const end=Math.min(data.length,Math.max(0,count)); if(end<2)return data.slice(0,end);
  const stride=Math.max(1,Math.ceil((end-1)/500)), result:Frame[]=[];
  for(let i=0;i<end-1;i+=stride)result.push(data[i]); result.push(data[end-1]); return result;
}
function render(t=0) {
  const isFree=isFreeLevel();
  const outcome = result;
  const bp: [number,number] = replayFrame ? map([replayFrame.x,replayFrame.y]) : isFree ? map([free.x,free.y]) : xy(angle ?? 0, outcome ? Math.min(1,t) : 0);
  const replayProgress=replayFrame && lastFrames.length>1?replayIndex/(lastFrames.length-1):t;
  const mt = outcome ? Math.min(1, replayProgress / (outcome.monsterTime || 1)) : 0;
  const ma = replayFrame ? replayFrame.m : isFree ? free.monster : monsterStart + (outcome?.turn || 0)*mt;
  // Use actual displacement (including replay frames) so stationary characters rest.
  const current=replayFrame ?? (isFree ? {x:free.x,y:free.y,m:free.monster,time:freeElapsed} : null);
  const prior=replayFrame ? lastFrames[Math.max(0,replayIndex-1)] : isFree ? previousFrame && {x:previousFrame.x,y:previousFrame.y,m:previousFrame.monster} : null;
  let dx=0, dy=0, monsterTurn=0;
  if(current && prior){dx=current.x-prior.x;dy=current.y-prior.y;monsterTurn=signedAngle(prior.m,current.m);}
  else if(!isFree && angle!==null && (outcome || !running)){dx=Math.cos(angle);dy=Math.sin(angle);monsterTurn=outcome && t<outcome.monsterTime ? outcome.turn : 0;}
  const movingBoat=replayFrame ? Math.hypot(dx,dy)>1e-8 : isFree ? running && !paused && Math.hypot(dx,dy)>1e-8 : running && !!outcome;
  const movingMonster=replayFrame ? Math.abs(monsterTurn)>1e-8 : isFree ? running && !paused && Math.abs(monsterTurn)>1e-8 : running && !!outcome && t<outcome.monsterTime && Math.abs(outcome.turn)>1e-8;
  if(Math.hypot(dx,dy)>1e-8)boatHeading=Math.atan2(dy,dx);
  if(Math.abs(monsterTurn)>1e-8){const horizontal=-Math.sin(ma)*monsterTurn;if(Math.abs(horizontal)>1e-8)monsterFacingRight=horizontal>0?1:-1;}
  const motionTime=replayFrame?.time ?? (isFree?freeElapsed:t);
  const stroke=!reduced.matches && movingBoat ? Math.sin(motionTime*Math.PI*6) : 0;
  const stride=!reduced.matches && movingMonster ? Math.sin(motionTime*Math.PI*12) : 0;
  pos(boat,bp); boat.attr('transform',`translate(${bp[0]},${bp[1]}) scale(1.3)`);
  boatFacing.attr('transform',`rotate(${boatHeading*180/Math.PI+90})`);
  oars.attr('transform',d=>`rotate(${d*stroke*25} ${d*11} 2)`);
  pos(monster,xy(ma)); monsterFacing.attr('transform',`scale(${monsterFacingRight},1)`);
  feet.attr('transform',d=>`translate(${d*stride*3},${Math.max(0,d*stride)*-3})`);
  monsterBody.attr('transform',`translate(0,${-Math.abs(stride)*1.5})`);
  const targetPoint = !isFree && angle!==null ? xy(angle) : null;
  target.attr('display',targetPoint ? null:'none'); if(targetPoint) pos(target,targetPoint);
  const planning=isFree && toolOn('route-tool');
  svg.classed('can-aim',!running && !finished && (!isFree || planning));
  plannedLayer.attr('display',planning && (!running || routeActive) && !finished && !replayFrame?null:'none');
  const firstPoint=running ? routeIndex : 0;
  const ahead=plannedPoints.slice(firstPoint);
  const planStart: [number,number]=running ? bp : [300,300];
  plannedLine.attr('d',ahead.length?line([planStart,...ahead.map(map)]):null);
  const marks=plannedMarkers.selectAll<SVGGElement,[number,number]>('g').data(ahead).join(enter=>{const mark=enter.append('g');mark.append('circle').attr('r',10).attr('fill','#f9f5e8').attr('stroke','#704b8d').attr('stroke-width',2);mark.append('text').attr('text-anchor','middle').attr('dy','0.35em').attr('font-size',10).attr('font-weight','bold').attr('fill','#563a6b');return mark;});
  marks.attr('transform',p=>`translate(${map(p)[0]},${map(p)[1]})`).select('text').text((_p,i)=>String(firstPoint+i+1));
  $('route-panel').hidden=!planning || running || finished;
  const show=toolOn('paths');
  const compare=toolOn('replay-tool') && $('compare-prev').getAttribute('aria-pressed')==='true' && previousFrames.length>1;
  previousPath.attr('display',compare ? null:'none').attr('d',previousBoatD);
  previousMonster.attr('display',compare ? null:'none').attr('d',previousMonsterD);
  const preview=!isFree && !outcome && angle!==null;
  const replayPath=isFree && replayFrame ? sampledFrames(lastFrames,replayIndex+1) : null;
  boatPath.attr('opacity',preview?.55:1).attr('display',show&&(isFree?boatTrail.length>1:!!outcome||preview)?null:'none').attr('d',isFree ? line(replayPath ? replayPath.map(f=>map([f.x,f.y])) : boatTrail.map(map)) : line([[300,300],preview?xy(angle!):bp]));
  monsterPath.attr('opacity',preview?.55:1).attr('display',show&&(isFree?shoreTrail.length>1:!!outcome||preview)?null:'none').attr('d',isFree ? shoreTrace(replayFrame ? lastFrames.slice(0,replayIndex+1).map(f=>f.m) : shoreTrail) : arcPath(outcome?.turn ?? signedAngle(monsterStart,angle ?? monsterStart),preview?1:mt));
  const opp=toolOn('opposite'), op=xy(ma+Math.PI), monsterPoint=xy(ma);
  compass.attr('display',opp?null:'none');
  pathLayer.classed('with-guides',opp || toolOn('safe') || toolOn('ruler') || toolOn('inner'));
  oppositeLine.attr('x1',monsterPoint[0]).attr('y1',monsterPoint[1]).attr('x2',op[0]).attr('y2',op[1]);
  const star=xy(ma+Math.PI,1.18);
  starStem.attr('x1',op[0]).attr('y1',op[1]).attr('x2',star[0]).attr('y2',star[1]);
  pos(oppositeMark,star);
  const bx=(bp[0]-300)/210, by=(bp[1]-300)/210, radius=Math.hypot(bx,by);
  const desiredAngle=isFree ? (waypoint ? Math.atan2(waypoint[1],waypoint[0]) : (radius>1e-8?Math.atan2(by,bx):ma+Math.PI)) : (angle ?? ma+Math.PI);
  const metrics=directEscape(isFree?bx:0,isFree?by:0,isFree?ma:monsterStart,desiredAngle,currentSpeed());
  inner.attr('r',210/currentSpeed()).attr('display',toolOn('inner')?null:'none');
  const rawCircle=Number($<HTMLInputElement>('inner-radius').value), comparison=Math.min(1,Math.max(.01,Number.isFinite(rawCircle)?rawCircle:.25));
  const compareRing=toolOn('inner') && $<HTMLDetailsElement>('inner-panel').open;
  const ringsOverlap=Math.abs(comparison-1/currentSpeed())<=0.002;
  compareCircle.attr('r',comparison*210).attr('display',compareRing && !ringsOverlap?null:'none');
  $('inner-panel').hidden=!toolOn('inner');
  const safe=toolOn('safe');
  safeLayer.attr('display',safe?null:'none');
  if(safe) {
    const samples=240, step=2*Math.PI/samples;
    let start=-1, greenCount=0, arcs='';
    for(let i=0;i<=samples;i++) {
      const green=i<samples && directEscape(isFree?bx:0,isFree?by:0,isFree?ma:monsterStart,(i+.5)*step,currentSpeed()).safe;
      if(green) {
        greenCount++;
        if(start<0) start=i;
      } else if(start>=0) {
        arcs+=shoreTrace([start*step,i*step],300,300,safeBandRadius);
        start=-1;
      }
    }
    greenBanks.attr('d',arcs);
    $('safe-reading').classList.toggle('no-green',greenCount===0);
    $('safe-reading').textContent=greenCount ? 'Dash to the solid band' : 'No safe dash marked';
  }
  const dest=xy(desiredAngle), showRuler=toolOn('ruler');
  rulerBoat.attr('display',showRuler?null:'none').attr('x1',isFree?bp[0]:300).attr('y1',isFree?bp[1]:300).attr('x2',dest[0]).attr('y2',dest[1]);
  const rulerStartMonster=isFree?ma:monsterStart, arcTurn=signedAngle(rulerStartMonster,desiredAngle), arcPts=d3.range(0,41).map(i=>xy(rulerStartMonster+arcTurn*i/40,.965));
  rulerMonster.attr('display',showRuler?null:'none').attr('d',line(arcPts));
  const boatStart=isFree?[bx,by] as [number,number]:[0,0] as [number,number], boatDest=point(desiredAngle);
  const boatTickPoints=d3.range(1,Math.ceil(metrics.boatDistance)).map(i=>map([boatStart[0]+(boatDest[0]-boatStart[0])*i/metrics.boatDistance,boatStart[1]+(boatDest[1]-boatStart[1])*i/metrics.boatDistance]));
  rulerTicks.selectAll('circle').data(boatTickPoints).join('circle').attr('cx',p=>p[0]).attr('cy',p=>p[1]).attr('r',4).attr('fill','#f9f5e8');
  const tickAngles=d3.range(1,Math.floor(Math.abs(arcTurn))+1).map(i=>rulerStartMonster+Math.sign(arcTurn)*i);
  rulerTicks.attr('display',showRuler?null:'none').selectAll('line').data(tickAngles).join('line').attr('x1',a=>xy(a,.945)[0]).attr('y1',a=>xy(a,.945)[1]).attr('x2',a=>xy(a,.985)[0]).attr('y2',a=>xy(a,.985)[1]);
  $('ruler-reading').hidden=!showRuler;
  $('safe-reading').hidden=!safe;
  $('tool-readout').hidden=!showRuler && !safe;
  if(showRuler) $('ruler-reading').textContent=`Lake radii · boat ${metrics.boatDistance.toFixed(2)} · Moss ${metrics.monsterDistance.toFixed(2)}`;
  if(compareRing) $('ring-reading').textContent=`Equal-lap radius ${Number((1/currentSpeed()).toFixed(3))}. ${ringsOverlap?'Your loop lies on the dashed ring at this scale.':`Your loop measures ${(2*Math.PI*comparison).toFixed(2)} lake radii around.`}`;
  $('replay-panel').hidden=!toolOn('replay-tool') || running || lastFrames.length<2;

}
function updateRecord() {
  $('challenge-record').hidden=level!==5;
  if(level!==5) return;
  const best=progress.bestChallenge;
  $('record-summary').textContent=best===null?'Lake record':'Best escape · '+storySpeed(best);
  $('record-speeds').textContent=`This race ${challengeSpeed}× · Best ${best===null?'—':best+'×'} · Challenge mark 1 + π (about 4.14×)`;
}
function update() {
  const l=levels[level], isFree=isFreeLevel(), speed=currentSpeed(), shownSpeed=Number(speed.toFixed(2))===speed ? String(speed) : '≈'+Number(speed.toFixed(2));
  svg.attr('aria-label', isFree
    ? 'Lake. Start rowing to steer. Plan route lets you add points before rowing.'
    : 'Lake. Tap a bank or use left and right arrows to choose a landing.');
  $('chapter-label').textContent=`CHAPTER 0${level+1}`; $('speed-label').textContent=`MONSTER SPEED · ${shownSpeed}×`;
  $('speed-comparison').innerHTML=`<strong>While you row from the middle to the bank…</strong><div><span>🚣 Boat</span><span class="speed-track"><i style="width:${100/(1+Math.PI)}%"></i></span><b>1 lake radius</b></div><div><span>👣 Moss</span><span class="speed-track monster-speed"><i style="width:${speed/(1+Math.PI)*100}%"></i></span><b>${shownSpeed} radii</b></div><small>One radius is the distance from the middle to the bank.</small>`;
  $('speed-reminder').textContent=`Moss ${shownSpeed}×`;
  updateRecord();
  $('chapter-title').textContent=l.title;
  $('chapter-hook').textContent=l.hook;
  $('chapter-reading-label').textContent=level===5?'Read the story and lake record':'Read the chapter story';
  $('chapter-copy').textContent=l.copy;
  $('chapter-invitation').textContent=l.invitation;
  $('current-chapter').textContent=`${level+1}. ${l.title}`;
  $('story-toggle').setAttribute('aria-label',`Chapter ${level+1} story: ${l.title}`);
  $('instructions').textContent=isFree
    ? touchDevice ? 'Start rowing, then drag the stick to steer. Let go to stop.' : 'Start rowing, then hold the arrow keys or direction buttons to steer.'
    : touchDevice ? 'Tap a landing on the bank, then start rowing.' : 'Click the bank, or focus the lake and press Left or Right. Then start rowing.';
  $('guide-controls').textContent=isFree
    ? 'Start rowing and steer with the touch stick or arrow keys. Row a little way from the middle first to use either Circle button. More steering has direction buttons and exact headings.'
    : 'Tap the bank to place your flag. With a keyboard, focus the lake and press Left or Right. Press Start rowing to go straight to your flag. In chapters 4–6 you can steer as you row.';
  renderJournalMenu();
  updateRowControls();
  updateTools();
  $<HTMLSelectElement>('chapter-select').value=String(level);
  render();
}
function reset() {
  animation?.stop();
  replayTimer?.stop();
  stopVictory();
  running=false;
  finished=false;
  paused=false;
  preciseMode=null;
  plannedPoints=[];
  routeIndex=0;
  routeActive=false;
  waypoint=null;
  replayFrame=null;
  frames=[];
  freeElapsed=0;
  previousFrame=null;
  result=null;
  angle=null;
  keys.clear();
  clearJoystick();
  if(level===5) challengeSpeed=nextChallengeSpeed(progress.bestChallenge);
  boatHeading=-Math.PI/2;
  monsterFacingRight=1;
  monsterStart=Math.random()*2*Math.PI;
  free={x:0,y:0,monster:monsterStart,outcome:null};
  boatTrail=[[0,0]];
  shoreTrail=[monsterStart];
  $('launch').hidden=false;
  $('launch').setAttribute('aria-label','Start rowing');
  $<HTMLButtonElement>('launch').disabled=false;
  $('launch').textContent='Start rowing';
  $('pause').hidden=true;
  $('pause').textContent='Pause';
  $('reset').hidden=true;
  $('investigate').hidden=true;
  clearNotice();
  showMode();
  updateSteeringStatus();
  updateReplay();
  updateRouteStatus();
  update();
}
function showIntro(){
  if(running && !isFreeLevel())return;
  pauseForReading();
  $('chapter-intro').hidden=false;
  gamePanel.hidden=true;
  $('intro-continue').focus();
}
function changeLevel(n:number) {
  if(n!==level){
    $('route-tool').setAttribute('aria-pressed','false');
    lastFrames=[];
    previousFrames=[];
    previousBoatD=null;
    previousMonsterD=null;
  }
  level=n;
  progress.level=n;
  saveProgress();
  $<HTMLDetailsElement>('chapter-reading').open=false;
  reset();
  updateChapters();
  showIntro();
}
function setDestination(a:number) {
  if(running || finished) return;
  replayTimer?.stop();
  replayFrame=null;
  angle=(a+Math.PI*2)%(Math.PI*2);
  $('reset').hidden=false;
  clearNotice();
  announce('Landing marked. Ready to row.');
  render();
}
function pointerTarget(event:MouseEvent) {
  const [x,y]=d3.pointer(event,svg.node()), dx=(x-300)/210, dy=(y-300)/210, r=Math.hypot(dx,dy);
  if(isFreeLevel()) {if(!running && !finished && toolOn('route-tool')) addRoutePoint(r>1?[dx/r,dy/r]:[dx,dy]);}
  else if(r>.15) setDestination(Math.atan2(dy,dx));
}
hit.on('click',pointerTarget);

const keyMap:Record<string,string>={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'};
window.addEventListener('keydown',(event:KeyboardEvent)=>{
  const k=keyMap[event.key]; if(!k || event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]'))return;
  const target=event.target as HTMLElement | null;
  if(target?.closest('input,select,textarea,[contenteditable="true"]'))return;
  if(isFreeLevel() && running&&!paused && !$('game-panel').hidden){event.preventDefault();steerManually();keys.add(k);}
  else if(target===svg.node() && !isFreeLevel() && !running&&!finished && (k==='left'||k==='right')) {event.preventDefault();setDestination((angle ?? monsterStart)+(k==='left'?-1:1)*Math.PI/36);}
});
window.addEventListener('keyup',e=>{if(keyMap[e.key])keys.delete(keyMap[e.key]);});
window.addEventListener('blur',()=>{keys.clear();clearJoystick();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();clearJoystick();pauseForReading();}});
matchMedia('(orientation: landscape)').addEventListener('change',()=>{keys.clear();clearJoystick();});
function steerManually() {
  cancelRoute();
  preciseMode=null;
  updateSteeringStatus();
  if($('race-notice').dataset.tone==='steering') clearNotice();
}
joystick.addEventListener('pointerdown',e=>{
  if(!running || paused || joystickPointer!==null || e.button!==0) return;
  e.preventDefault();
  joystickPointer=e.pointerId;
  joystick.setPointerCapture(e.pointerId);
  steerManually();
  keys.clear();
  moveJoystick(e);
});
function moveJoystick(e:PointerEvent) {
  if(e.pointerId!==joystickPointer) return;
  const box=joystick.getBoundingClientRect();
  const dx=e.clientX-(box.left+box.width/2), dy=e.clientY-(box.top+box.height/2);
  const distance=Math.hypot(dx,dy);
  const amount=Math.min(distance,box.width*.32);
  joystickVector=distance>box.width*.10 ? [dx/distance,dy/distance] : [0,0];
  const knob=joystick.querySelector<HTMLElement>('.joystick-knob')!;
  knob.style.transform=distance ? `translate(${dx/distance*amount}px,${dy/distance*amount}px)` : '';
}
joystick.addEventListener('pointermove',moveJoystick);
['pointerup','pointercancel','lostpointercapture'].forEach(type=>joystick.addEventListener(type,e=>{if((e as PointerEvent).pointerId===joystickPointer)clearJoystick();}));
document.querySelectorAll<HTMLButtonElement>('[data-move]').forEach(button=>{
  const release=()=>keys.delete(button.dataset.move!);
  button.addEventListener('pointerdown',e=>{e.preventDefault();if(!running||paused)return;steerManually();keys.add(button.dataset.move!);button.setPointerCapture(e.pointerId);});
  button.addEventListener('pointerup',release); button.addEventListener('pointercancel',release); button.addEventListener('lostpointercapture',release);
  button.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&running&&!paused){e.preventDefault();steerManually();keys.add(button.dataset.move!);}});
  button.addEventListener('keyup',release); button.addEventListener('blur',release);
});
$<HTMLSelectElement>('chapter-select').addEventListener('change',e=>changeLevel(Number((e.target as HTMLSelectElement).value)));
$('reset').addEventListener('click',()=>{reset();$('launch').focus({preventScroll:true});});
$('notice-dismiss').addEventListener('click',()=>{
  const canReview=finished && !$('after').hidden && $('investigate').dataset.page!=='pi';
  if(canReview){
    $('race-notice').hidden=true;
    $('result-open').hidden=false;
    announce('');
    $('result-open').focus({preventScroll:true});
    return;
  }
  clearNotice();
  if(!$('shore-clue').hidden) $('shore-clue').focus({preventScroll:true});
  else if(!running) $('launch').focus({preventScroll:true});
  else $(isFreeLevel()?'pause':'lake').focus({preventScroll:true});
});
$('result-open').addEventListener('click',()=>{
  $('result-open').hidden=true;
  $('race-notice').hidden=false;
  announce(status.innerText);
  $('notice-dismiss').focus({preventScroll:true});
});
function activateTool(id:string){$(id).setAttribute('aria-pressed','true');render(finished?1:0);}
function unlockTool(id:string){if(!progress.unlocked.includes(id))progress.unlocked.push(id);saveProgress();updateTools();activateTool(id);lessonDialog.close();}
function offerTool(id:string){
  const lesson=lessons[id]; if(!lesson)return;
  pauseForReading();
  const content=$('lesson-content'); $('lesson-title').textContent=$(id).title;
  content.innerHTML=`<p>${lesson.intro}</p><div class="actions"><button class="primary" id="lesson-start">Start the short lesson →</button><button class="secondary" id="lesson-later">Maybe later</button></div>`;
  $('lesson-later').onclick=()=>lessonDialog.close();
  $('lesson-start').onclick=()=>{content.innerHTML=`<p class="lesson-reading">${lesson.reading}</p>${lesson.visual ?? ''}<fieldset class="lesson-question"><legend>${lesson.question}</legend>${lesson.choices.map((choice,i)=>`<label><input type="radio" name="lesson-answer" value="${i}"> ${choice}</label>`).join('')}</fieldset><p id="lesson-feedback" role="status"></p><button class="primary" id="lesson-check">Check my answer</button>`;
    $('lesson-check').onclick=()=>{const selected=content.querySelector<HTMLInputElement>('input[name="lesson-answer"]:checked');const feedback=$('lesson-feedback');if(!selected){feedback.textContent='Choose an answer first.';return;}if(Number(selected.value)!==lesson.correct){feedback.textContent=`Not quite. ${lesson.feedback} Try again!`;return;}feedback.textContent='That’s it! Your tool is ready.'; const button=$<HTMLButtonElement>('lesson-check');button.textContent='Unlock and use tool ✦';button.onclick=()=>unlockTool(id);};
  }; lessonDialog.showModal();
}
$('lesson-close').addEventListener('click',()=>lessonDialog.close());
toolIds.forEach(id=>$(id).addEventListener('click',()=>{if(!progress.unlocked.includes(id)){offerTool(id);return;}const el=$(id);el.setAttribute('aria-pressed',String(!toolOn(id)));if(id==='route-tool'&&!toolOn(id)){cancelRoute();plannedPoints=[];routeIndex=0;updateRouteStatus();}if(id==='replay-tool'&&!toolOn(id)){replayTimer?.stop();replayFrame=null;} render(finished?1:0);}));
$('story-toggle').addEventListener('click',showIntro);
$('intro-continue').addEventListener('click',()=>{
  $('chapter-intro').hidden=true;
  gamePanel.hidden=false;
  window.scrollTo(0,0);
  $(running && isFreeLevel()?'pause':'launch').focus({preventScroll:true});
});
levels.forEach((entry,i)=>{
  $<HTMLSelectElement>('chapter-select').add(new Option(`0${i+1} · ${entry.title} · ${i===5?'4× and rising':entry.speed+'×'}`,String(i)));
  const button=document.createElement('button');button.className='chapter-choice';button.dataset.chapter=String(i);button.innerHTML=`<span class="chapter-number">0${i+1}</span><span>${entry.title}<small>${i===5?'4× and rising':entry.speed+'× monster'}</small></span><span class="chapter-check"></span>`;button.addEventListener('click',()=>{mobileMenu.close();changeLevel(i);});$('chapter-list').append(button);});
document.querySelectorAll<HTMLInputElement>('input[name="hand"]').forEach(input=>{input.checked=input.value===progress.hand;input.addEventListener('change',()=>{progress.hand=input.value==='right'?'right':'left';clearJoystick();updateRowControls();saveProgress();});});
$('settings-open').addEventListener('click',()=>{pauseForReading(); settings.showModal();});
$('settings-close').addEventListener('click',()=>settings.close());
$('unlock-all').addEventListener('click',()=>{progress.unlocked=[...toolIds];saveProgress();updateTools();$('unlock-status').textContent='All tools are unlocked.';});
const sidebar=$('adventure-sidebar');
function arrangeMenu() {
  mobileMenu.close();
  if(compactLayout.matches) $('mobile-menu-content').append(sidebar);
  else document.querySelector('main')!.prepend(sidebar);
}
arrangeMenu();
compactLayout.addEventListener('change',arrangeMenu);
for(const [section,title] of [['chapters','Chapters'],['tools','Explorer’s tools']]) {
  $(section+'-open').addEventListener('click',()=>{
    pauseForReading();
    mobileMenu.dataset.section=section;
    $('mobile-menu-title').textContent=title;
    $<HTMLDetailsElement>(section==='chapters'?'chapter-menu':'tool-menu').open=true;
    mobileMenu.showModal();
  });
}
$('mobile-menu-close').addEventListener('click',()=>mobileMenu.close());
for(const id of ['guide-open','intro-guide']) $(id).addEventListener('click',()=>{
  pauseForReading();
  playGuide.showModal();
});
for(const id of ['play-guide-close','play-guide-done']) $(id).addEventListener('click',()=>playGuide.close());
function updateRouteStatus(message?:string){
  const status=$('route-status'); if(!status)return;
  const count=plannedPoints.length;
  if(running) {
    if(message || routeActive) showMode(message ?? `Following point ${Math.min(routeIndex+1,count)} of ${count}.`);
  } else {
    status.textContent=message ?? (count ? `${count} ${count===1?'point':'points'} planned.` : 'Tap the water to add your first point.');
  }
  for(const id of ['route-undo','route-clear','route-add','route-x','route-y'])$<HTMLInputElement>(id).disabled=running||finished;
}
function addRoutePoint(p:[number,number]){if(running||finished||!isFreeLevel()||!toolOn('route-tool'))return;if(plannedPoints.length>=100){updateRouteStatus('This route has 100 points. Undo or clear points to change it.');return;}plannedPoints.push(p);updateRouteStatus();render();}
function cancelRoute(){if(routeActive){routeActive=false;updateRouteStatus('Manual steering took over.');}waypoint=null;}
$('route-undo').addEventListener('click',()=>{if(running||finished)return;plannedPoints.pop();updateRouteStatus();render();});
$('route-clear').addEventListener('click',()=>{if(running||finished)return;plannedPoints=[];updateRouteStatus();render();});
$('route-add').addEventListener('click',()=>{const x=$<HTMLInputElement>('route-x'),y=$<HTMLInputElement>('route-y'),a=Number(x.value),b=Number(y.value);if(!x.value.trim()||!y.value.trim()||!Number.isFinite(a)||!Number.isFinite(b)||Math.hypot(a,b)>1){updateRouteStatus('Enter a point in or on the lake, using coordinates between −1 and 1.');return;}addRoutePoint([a,b]);});
function updateSteeringStatus() {
  const mode=preciseMode;
  $('orbit-left').setAttribute('aria-pressed',String(mode?.kind==='orbit' && mode.sign===-1));
  $('orbit-right').setAttribute('aria-pressed',String(mode?.kind==='orbit' && mode.sign===1));
  if(!running || paused) return;
  const message=mode?.kind==='heading' ? `Heading ${Number(mode.angle.toFixed(1))}°`
    : mode?.kind==='orbit' ? `Circling ${mode.sign===1?'clockwise':'counterclockwise'}` : '';
  showMode(message);
}
function setSteering(mode:NonNullable<typeof preciseMode>) {
  preciseMode=mode;
  cancelRoute();
  keys.clear();
  clearJoystick();
  clearNotice();
  updateSteeringStatus();
  announce($('mode-readout').textContent!);
}
$('heading-go').addEventListener('click',()=>{
  if(!running || paused) return;
  const field=$<HTMLInputElement>('heading'), value=Number(field.value);
  if(!field.value.trim() || !Number.isFinite(value)){
    showNotice('Enter a heading in degrees.');
    return;
  }
  setSteering({kind:'heading',angle:((value%360)+360)%360});
});
for(const [id,sign] of [['orbit-left',-1],['orbit-right',1]] as const) $(id).addEventListener('click',()=>{
  if(!running || paused) return;
  const radius=Math.hypot(free.x,free.y);
  if(radius<.02){
    showNotice('Row a little way from the middle first.','steering');
    return;
  }
  setSteering({kind:'orbit',sign,radius});
});
$('steering-stop').addEventListener('click',()=>{
  if(!running || paused) return;
  steerManually();
  keys.clear();
  clearJoystick();
  showMode('Oars still. Moss is still running.');
  announce('Oars still. Moss is still running.');
});
function finish(won:boolean) {
  const previousTags=progress.tags[level];
  progress.tags[level]=won?0:Math.min(2,previousTags+1);
  const newClue=!won && previousTags===1;
  if(newClue && isFreeLevel()) progress.foundLoop=true;
  if(won && level===5) progress.bestChallenge=Math.max(progress.bestChallenge ?? 0,challengeSpeed);
  saveProgress();
  if(won) completeChapter(level);

  preciseMode=null;
  animation?.stop();
  running=false;
  finished=true;
  paused=false;
  keys.clear();
  clearJoystick();
  updateRowControls();
  updateSteeringStatus();
  showMode();
  $('pause').hidden=true;
  $('reset').hidden=true;

  if(!isFreeLevel() && result && angle!==null){
    const dest=angle, start=monsterStart, out=result;
    frames=d3.range(101).map(i=>{
      const t=i/100,p=point(dest,t);
      return {x:p[0],y:p[1],m:start+out.turn*Math.min(1,t/(out.monsterTime||1)),time:t};
    });
  }
  previousFrames=lastFrames;
  previousBoatD=line(sampledFrames(previousFrames).map(f=>map([f.x,f.y])));
  previousMonsterD=shoreTrace(previousFrames.map(f=>f.m));
  lastFrames=frames.slice();
  updateReplay();
  $('launch').hidden=false;
  $('launch').setAttribute('aria-label','Try again');
  $('launch').textContent='Try again';
  $<HTMLButtonElement>('launch').disabled=false;

  const suggestions=['ruler','opposite','pi','loops','loops','inner'];
  let notePage='';
  if(newClue && (level!==2 || !progress.completed.includes(2))) notePage=suggestions[level];
  else if(won && level<2) notePage='paths';
  else if(won && level===4) notePage='strategy';
  else if(won && level===5) notePage='limit';

  const noteLabels:Record<string,string>={paths:'Compare the paths',pi:'Open shore map',loops:'Compare two small loops',strategy:'Why do the two exits work?',limit:'Why is there always another race?'};
  const toolName:Record<string,string>={ruler:'Ruler',opposite:'Compass',inner:'Circles'};
  const notes=$('investigate');
  notes.hidden=!notePage;
  notes.dataset.page=notePage;
  notes.textContent=lessons[notePage]
    ? (progress.unlocked.includes(notePage)?'Use ':'Discover ')+toolName[notePage]
    : noteLabels[notePage] ?? '';
  notes.className=notePage && !won?'primary':'secondary';
  $('next').hidden=!(won && level<5);
  $('victory-replay').hidden=!won;
  $('after').hidden=!notePage && !won;

  if(won) {
    const message=level===5
      ? `You escaped at ${storySpeed(challengeSpeed)}! Next race: ${storySpeed(nextChallengeSpeed(progress.bestChallenge))}.`
      : escapeLines[level];
    showNotice(message,'win');
  } else if(notePage==='pi') {
    showNotice('Follow Moss’s trail.','clue','The shore map is ready');
  } else if(notePage) {
    const questions=['Whose trip changes when you move your flag?','What happens where the two ways round meet?','','Who passes the same tree first on a smaller loop?','Where are his boots when you leave the loop?','How does a faster Moss change the size of your loop?'];
    showNotice(questions[level],'clue','Tagged again. Try a clue?');
  } else {
    const message=level===2 && previousTags===0
      ? 'Try a different landing. How far around the bank can you send Moss?'
      : 'Moss reached your landing spot first.';
    showNotice(message,'result','Tagged at the bank');
  }

  renderJournalMenu();
  updateRecord();
  render(1);
  if(won) playVictory();
}
function updateReplay(){
  const available=lastFrames.length>1;
  $<HTMLButtonElement>('replay-play').disabled=!available || running;
  $<HTMLButtonElement>('compare-prev').disabled=previousFrames.length<2 || running;
  $<HTMLInputElement>('replay-time').disabled=!available || running;
  $<HTMLInputElement>('replay-time').value='0';
  $('replay-label').textContent=available?'Inspect your last attempt.':'Finish an attempt to replay it.';
}
function seekReplay(fraction:number){
  if(!lastFrames.length || running)return;
  stopVictory();
  const index=Math.min(lastFrames.length-1,Math.max(0,Math.round(fraction*(lastFrames.length-1))));
  replayIndex=index;replayFrame=lastFrames[index]; $<HTMLInputElement>('replay-time').value=String(Math.round(1000*index/(lastFrames.length-1)));
  $('replay-label').textContent=`Last attempt · ${replayFrame.time.toFixed(2)} time units`;render(index/(lastFrames.length-1));
}
$<HTMLInputElement>('replay-time').addEventListener('input',e=>{replayTimer?.stop();seekReplay(Number((e.target as HTMLInputElement).value)/1000);});
$('compare-prev').addEventListener('click',()=>{const el=$('compare-prev');el.setAttribute('aria-pressed',String(el.getAttribute('aria-pressed')!=='true'));render(finished?1:0);});
$('inner-panel').addEventListener('toggle',()=>render(finished?1:0));
$<HTMLInputElement>('inner-radius').addEventListener('input',()=>render(finished?1:0));
$('replay-play').addEventListener('click',()=>{if(!lastFrames.length||running)return;replayTimer?.stop();const duration=Math.max(300,lastFrames[lastFrames.length-1].time*2700);seekReplay(0);replayTimer=d3.timer(elapsed=>{seekReplay(Math.min(1,elapsed/duration));if(elapsed>=duration)replayTimer?.stop();});});
function tickFree() {
  const dt=1/120;
  let dx=Number(keys.has('right'))-Number(keys.has('left')), dy=Number(keys.has('down'))-Number(keys.has('up'));
  if(!dx&&!dy && Math.hypot(...joystickVector)>0){[dx,dy]=joystickVector;}
  if(!dx&&!dy && preciseMode?.kind==='heading'){const a=preciseMode.angle*Math.PI/180;dx=Math.sin(a);dy=-Math.cos(a);}
  if(!dx&&!dy && preciseMode?.kind==='orbit'){const r=preciseMode.radius,a=Math.atan2(free.y,free.x), b=a+preciseMode.sign*dt/r;dx=(r*Math.cos(b)-free.x)/dt;dy=(r*Math.sin(b)-free.y)/dt;}
  if(routeActive){while(routeIndex<plannedPoints.length && Math.hypot(plannedPoints[routeIndex][0]-free.x,plannedPoints[routeIndex][1]-free.y)<1e-8){routeIndex++;updateRouteStatus();}if(routeIndex>=plannedPoints.length){routeActive=false;waypoint=null;updateRouteStatus('Route complete. Your boat is still on the water. Take the oars.');}else waypoint=plannedPoints[routeIndex];}
  if(!dx&&!dy&&routeActive&&waypoint){dx=waypoint[0]-free.x;dy=waypoint[1]-free.y;const distance=Math.hypot(dx,dy);if(distance<1e-8){waypoint=null;dx=dy=0;}else {const factor=Math.min(1/distance,1/dt);dx*=factor;dy*=factor;}}
  previousFrame=free; free=stepFree(free,[dx,dy],currentSpeed(),dt); freeElapsed+=dt;
  frames.push({x:free.x,y:free.y,m:free.monster,time:freeElapsed});
  boatTrail.push([free.x,free.y]);shoreTrail.push(free.monster);
  // Keep the live drawing short; the complete trip remains in frames for replay.
  if(boatTrail.length>241){boatTrail.shift();shoreTrail.shift();}
  if(free.outcome)finish(free.outcome==='escaped');
}
function startFree() {
  replayTimer?.stop();
  replayFrame=null;
  running=true;
  routeIndex=0;
  routeActive=toolOn('route-tool') && plannedPoints.length>0;
  clearNotice();
  updateRouteStatus();
  updateRowControls();
  updateReplay();
  frames=[{x:0,y:0,m:free.monster,time:0}];
  freeElapsed=0;
  lastFrame=0;
  accumulator=0;
  $('launch').hidden=true;
  $('pause').hidden=false;
  $('reset').hidden=false;
  $('pause').focus({preventScroll:true});
  if(!routeActive && !steeringTipSeen) {
    steeringTipSeen=true;
    showNotice(touchDevice?'Drag the stick to row. Let go to stop.':'Hold the arrow keys or direction buttons to row.','steering');
  }
  render();
  animation=d3.timer(elapsed=>{
    if(paused){lastFrame=elapsed;return;}
    if(!lastFrame)lastFrame=elapsed;
    accumulator+=Math.min((elapsed-lastFrame)/2700,.05);
    lastFrame=elapsed;
    while(accumulator>=1/120 && running){tickFree();accumulator-=1/120;}
    if(running)render();
  });
}
$('pause').addEventListener('click',()=>{
  if(!running || !isFreeLevel()) return;
  paused=!paused;
  keys.clear();
  clearJoystick();
  if(paused){
    preciseMode=null;
    waypoint=null;
    updateSteeringStatus();
  }
  updateRowControls();
  $('pause').textContent=paused?'Resume':'Pause';
  showMode(paused?'Paused':'');
  if(!paused) updateRouteStatus();
  announce(paused?'Race paused.':'Race resumed.');
});
$('launch').addEventListener('click',()=>{
  if(finished){reset();return;}
  if(running)return;
  if(isFreeLevel()){startFree();return;}
  if(angle===null){
    showNotice(touchDevice?'Choose a landing spot on the bank first.':'Choose a landing spot on the bank. Click the lake or focus it and press Left or Right.');
    return;
  }
  replayTimer?.stop();
  replayFrame=null;
  result=race(monsterStart,angle,currentSpeed());
  running=true;
  clearNotice();
  updateReplay();
  $('reset').hidden=true;
  $<HTMLButtonElement>('launch').disabled=true;
  announce('Rowing to your landing.');
  const duration=reduced.matches?0:2700;
  if(!duration){finish(result.escaped);return;}
  animation=d3.timer(elapsed=>{render(Math.min(1,elapsed/duration));if(elapsed>=duration)finish(result!.escaped);});
});
$('victory-replay').addEventListener('click',()=>{
  replayTimer?.stop();
  replayFrame=null;
  render(1);
  if(!compactLayout.matches) $('lake').scrollIntoView({block:'nearest'});
  playVictory();
});
$('next').addEventListener('click',()=>changeLevel(Math.min(level+1,5)));
function readJournal(page?:string) {
  if(running && !isFreeLevel()) return;
  pauseForReading();
  if(page) openExperiment(page); else journalContents();
  dialog.showModal();
}
$('journal-open-field').addEventListener('click',()=>readJournal());
$('shore-clue').addEventListener('click',()=>readJournal('pi'));
$('investigate').addEventListener('click',()=>{
  const page=$('investigate').dataset.page!;
  if(!lessons[page]) { readJournal(page); return; }
  if(progress.unlocked.includes(page)) {
    activateTool(page);
    announce('Tool ready for your next trip.');
  } else offerTool(page);
});
$('sketch-open').addEventListener('click',()=>{openExperiment('sketch');dialog.showModal();});
$('journal-close').addEventListener('click',()=>dialog.close()); $('journal-done').addEventListener('click',()=>dialog.close()); dialog.addEventListener('close',()=>journalAnimation?.stop()); $('journal-back').addEventListener('click',journalContents);
function journalEntries(){
  const entries = [['paths','How can a slower boat win?'], ['cord','Measure a turn with a piece of cord']];
  if(hasShoreNotes()) entries.push(['pi','What do the footprints tell us?']);
  if(progress.foundLoop || hasStrategyNotes()) entries.push(['loops','Compare two small loops'],['sketch','A sand map for chapter 5']);
  if(hasStrategyNotes()) entries.push(['strategy','Why do the two exits work?']);
  if(level===5 || progress.completed.includes(5)) entries.push(['limit','The proof behind the record board']);
  return entries;
}
function renderJournalMenu() {
  $('sketch-open').hidden=level!==4 || !progress.foundLoop;
  const nav=$('journal-entries');
  nav.replaceChildren(...journalEntries().map(([page,title])=>{
    const button=document.createElement('button');
    button.dataset.entry=page;
    button.textContent=title;
    button.onclick=()=>readJournal(page);
    return button;
  }));
}
function journalContents(){
  journalAnimation?.stop();
  $('journal-title').textContent='Which page shall we unfold?';
  $('journal-copy').textContent='Your map has room for the things you’ve tried out on the water. Pick a page to look more closely.';
  $('journal-back').hidden=true;
  const entries=journalEntries();
  const exp=$('experiment');
  exp.innerHTML=entries.map(([page,title])=>`<div class="journal-card"><button data-page="${page}">${title} →</button></div>`).join('');
  if(level===2 && !hasShoreNotes()) exp.insertAdjacentHTML('beforeend','<p>After two tags, look here for a map of Moss’s footprints.</p>');

  exp.querySelectorAll<HTMLButtonElement>('button').forEach(b=>b.addEventListener('click',()=>openExperiment(b.dataset.page!)));
}
function openExperiment(page:string){
  journalAnimation?.stop();
  $('journal-back').hidden=false; const exp=$('experiment');
  if(page==='paths'){
    const distance=result ? Math.abs(result.turn) : Math.PI;
    $('journal-title').textContent='How can a slower boat win?';
    $('journal-copy').textContent=result?'These are the routes to the landing you just picked. Your oars took you straight across the water. Moss’s boots had to follow the bend of the bank.':'Imagine a straight race from the middle to a landing across from Moss. Let’s lay the two paths side by side as if they were pieces of string.';
    exp.innerHTML='<svg class="math-figure" viewBox="0 0 500 140" role="img" aria-label="Boat distance and monster shore distance compared"></svg><p class="math-note"></p><button class="secondary replay">↻ Replay comparison</button>';
    exp.querySelector('p')!.textContent=`Your trip measures one lake radius. Moss’s whole route to the landing measures ${distance.toFixed(2)} radii. ${result ? `In your one beat of rowing he could cover ${currentSpeed()} radii. ${result.escaped?'His route was longer than that. You had time to step out first.':'He could cover the whole route by the time you landed.'}` : 'If Moss runs twice as fast as you row, he covers two radii in the time you cover one. Check his strip. Would two radii get him all the way there?'}`;
    const fig=d3.select(exp.querySelector('svg')); const draw=()=>{journalAnimation?.stop();fig.selectAll('*').remove();
      const bars: {bar: d3.Selection<SVGRectElement,unknown,null,undefined>, length:number}[]=[];
      [[1,'Boat','#5d9e94'],[distance,'Monster','#c98665']].forEach(([len,label,color],i)=>{
        fig.append('text').attr('x',10).attr('y',43+i*55).attr('fill','#34594a').attr('font-size',14).text(String(label));
        const bar=fig.append('rect').attr('x',90).attr('y',26+i*55).attr('height',20).attr('rx',10).attr('fill',String(color)).attr('width',reduced.matches?Number(len)*110:0);
        bars.push({bar,length:Number(len)*110});
      });
      if(!reduced.matches)journalAnimation=d3.timer(elapsed=>{const t=Math.min(1,elapsed/1200);bars.forEach(({bar,length})=>bar.attr('width',length*t));if(t===1)journalAnimation?.stop();});
    }; exp.querySelector<HTMLButtonElement>('.replay')!.onclick=draw; draw();
  } else if(page==='cord' || page==='loops') {
    showFieldPage(page==='cord'?cordPage:loopClue);
  } else if(page==='limit' || page==='sketch' || (page==='pi' && hasShoreNotes()) || (page==='strategy' && hasStrategyNotes())) {
    showInvestigation(page);
  }
}

function showFieldPage(page: FieldPage) {
  journalAnimation?.stop();
  $('journal-title').textContent=page.title;
  $('journal-copy').textContent=page.copy;
  $('experiment').innerHTML=`${page.visual ?? ''}<div id="field-activity"></div><p class="math-note">${page.note}</p>${page.extra ?? ''}`;
  if(page.activity==='cord') setUpCord();
  if(page.activity==='laps') setUpLaps();
  if(page.activity==='unwrap') setUpRibbon();
  if(page.activity==='radial' || page.activity==='tangent') setUpExits(page.activity==='tangent');
}

function setUpLaps() {
  const activity=$('field-activity');
  activity.innerHTML='<div id="lap-map"></div><div class="field-choices" role="group" aria-label="Boat’s loop"><button class="small" data-loop="0.25">Quarter-size loop</button><button class="small" data-loop="0.2">Fifth-size loop</button></div><p class="field-caption" role="status"></p>';
  const buttons=activity.querySelectorAll<HTMLButtonElement>('[data-loop]');
  function choose(radius:number) {
    $('lap-map').innerHTML=loopFigure(radius);
    activity.querySelector('.field-caption')!.textContent=radius===.25?'Moss and the boat reach the top together.':'Moss reaches the top. Your boat has passed it.';
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.loop)===radius)));
  }
  buttons.forEach(b=>b.onclick=()=>choose(Number(b.dataset.loop)));
  choose(.25);
}

function setUpCord() {
  const activity=$('field-activity');
  const lengths=[1,2,3,Math.PI];
  const captions=[
    'One cord along the bank opens the oars by one radian.',
    'Lay down a second cord. The oars now span two radians.',
    'Three cords take you almost halfway around. Look for the bit of bank still left before you face the other way.',
    'A half-turn takes three whole cords and a little piece of a fourth. That turn measures π radians, about 3.14.'
  ];
  activity.innerHTML=`<div id="cord-map"></div><div class="field-choices" role="group" aria-label="Length to lay along the bank">${['1 cord','2 cords','3 cords','Half-turn'].map((label,i)=>`<button class="small" data-cord="${i}">${label}</button>`).join('')}</div><p class="field-caption" role="status"></p>`;
  const buttons=activity.querySelectorAll<HTMLButtonElement>('[data-cord]');
  function layCord(index:number) {
    $('cord-map').innerHTML=cordFigure(lengths[index]);
    activity.querySelector('.field-caption')!.textContent=captions[index];
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)));
  }
  buttons.forEach((button,i)=>button.onclick=()=>layCord(i));
  layCord(0);
}

function setUpRibbon() {
  const curve=d3.select<SVGPathElement,unknown>('.unwrap-curve'), length=Math.PI*75;
  function shape(t:number) {
    const bend=Math.PI*(1-t);
    return line(d3.range(101).map(i=>{
      const u=i/100;
      if(bend<1e-6) return [100+length*u,103];
      const a=bend*(u-.5);
      return [100+length/bend*(Math.sin(a)+Math.sin(bend/2)),103+length/bend*(Math.cos(bend/2)-Math.cos(a))];
    }));
  }
  function draw() {
    journalAnimation?.stop();
    curve.attr('d',shape(reduced.matches?1:0));
    if(!reduced.matches) journalAnimation=d3.timer(elapsed=>{
      const t=Math.min(1,elapsed/2600);
      curve.attr('d',shape(t));
      if(t===1) journalAnimation?.stop();
    });
  }
  $('replay-unwrap').onclick=draw;
  draw();
}

function setUpExits(compare:boolean) {
  const activity=$('field-activity');
  activity.innerHTML=`<div id="exit-map"></div><div class="field-choices">${compare?'<div role="group" aria-label="Choose an exit"><button id="exit-radial" class="small">Nearest bank</button> <button id="exit-tangent" class="small">Tangent</button></div>':''}<button id="exit-replay" class="small">↻ Replay dash</button></div><p class="field-caption" role="status"></p>`;
  function draw(tangent:boolean) {
    journalAnimation?.stop();
    $('exit-map').innerHTML=exitFigure(tangent);
    activity.querySelector('.field-caption')!.textContent=tangent
      ? 'Tangent exit. You row about 0.97 radius. When you land, Moss still has about 0.53 radius to run along the bank.'
      : 'Nearest bank. You row 0.76 radius. When you land, Moss has only 0.04 radius left to run.';
    const tracks=Array.from(activity.querySelectorAll('.exit-track'), group=>{
      const path=group.querySelector('path')!;
      return {path, dot:group.querySelector('.traveler')!, length:path.getTotalLength()};
    });
    function position(t:number) {
      for(const {path,dot,length} of tracks) {
        path.style.strokeDasharray=`${length*t} ${length+1}`;
        const p=path.getPointAtLength(length*t);
        dot.setAttribute('transform',`translate(${p.x},${p.y})`);
      }
    }
    function replay() {
      journalAnimation?.stop();
      position(reduced.matches?1:0);
      // Use the same rowing speed in both sketches so their durations can be compared.
      const duration=(tangent ? Math.sqrt(1-exitRadius**2) : 1-exitRadius)*2600;
      if(!reduced.matches) journalAnimation=d3.timer(elapsed=>{
        const t=Math.min(1,elapsed/duration);
        position(t);
        if(t===1) journalAnimation?.stop();
      });
    }
    if(compare) {
      $('exit-radial').setAttribute('aria-pressed',String(!tangent));
      $('exit-tangent').setAttribute('aria-pressed',String(tangent));
    }
    $('exit-replay').onclick=replay;
    replay();
  }
  if(compare) {
    $('exit-radial').onclick=()=>draw(false);
    $('exit-tangent').onclick=()=>draw(true);
  }
  draw(compare);
}

function showInvestigation(kind:'pi'|'sketch'|'strategy'|'limit') {
  const guide={
    limit: {pages:limitPages, title:'THE RECORD BOARD', target:5, action:'Try the record race →'},
    pi: {pages:piPages, title:'THE SHORE MAP', target:3, action:'Try the steering boat →'},
    sketch: {pages:routeSketch, title:'THE SAND MAP', target:4, action:'Try it in chapter 5 →'},
    strategy: {pages:strategyPages, title:'THE TWO EXITS', target:5, action:'Try the record race →'}
  }[kind];
  const {pages}=guide;
  const shore=kind==='pi';
  function turn(index:number) {
    showFieldPage(pages[index]);
    const last=index===pages.length-1;
    const exp=$('experiment');
    exp.insertAdjacentHTML('afterbegin',`<p class="lesson-step">${guide.title} · ${index+1} OF ${pages.length}</p>`);
    const finalLabel=level===guide.target?'Back to the lake →':guide.action;
    exp.insertAdjacentHTML('beforeend',`<div class="actions field-navigation"><button class="secondary" id="${kind}-prev" ${index===0?'disabled':''}>← Back</button><button class="primary" id="${last && shore?'try-steering':kind+'-next'}">${last?finalLabel:'Next →'}</button></div>`);
    $(kind+'-prev').onclick=()=>turn(index-1);
    if(last && shore) {completeChapter(2);updateShoreClue();}
    $(last && shore?'try-steering':kind+'-next').onclick=()=>{
      if(!last) { turn(index+1); return; }
      dialog.close();
      if(level!==guide.target) changeLevel(guide.target);
      else if(!$('chapter-intro').hidden) $('intro-continue').click();
    };
    if(dialog.open) {
      $('journal-title').focus({preventScroll:true});
      dialog.scrollTop=0;
    }
  }
  turn(0);
}
$<HTMLDetailsElement>('steering-controls').open=!touchDevice && !compactLayout.matches;
reset();
updateChapters();
document.documentElement.dataset.gameReady='true';
