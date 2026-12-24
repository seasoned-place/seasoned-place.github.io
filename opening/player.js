import {bindViewport,defaultView} from '../viewport.js';
import {scrub} from '../scrub.js';
import {Room,prepare,sampleCount} from './room.js';
import {sequence,progress,layout,drawArchive,contraction,clamp,mix,smooth,tag,counter,acrossDays} from './story.js';

const $=s=>document.querySelector(s);
const all=s=>Array.from(document.querySelectorAll(s));
const site=document.documentElement;
const stage=$('.sp-stage');
const lab=document.body.classList.contains('sp-lab');
const param=new URL(location.href).searchParams;
const cut=param.get('cut')==='events'?'events':lab||param.get('cut')==='days'?'days':'highlights';
const transition=param.get('logo')||'turn';
const looks=['enamel','outline','light'];
const words=(en,ko)=>lab?ko:en;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
let reduceMotion=reduced.matches;
const asset=f=>new URL(f,import.meta.url).href;
const still=(index,style)=>asset('stills/'+index+'-'+style+'.webp');
const icons={
  back:'M14 6l-6 6 6 6',next:'M10 6l6 6-6 6',down:'M5 9l7 7 7-7',
  fit:'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 9h6v6H9z',
  replay:'M4 10a8 8 0 1 1 1.6 7M4 4v6h6',play:'M7 5l11 7-11 7z',
  pause:'M8 5v14M16 5v14',skip:'M5 6l10 6-10 6zM19 5v14'
};
const svg=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>';
const button=(key,icon,text)=>'<button class="sp-'+key+'" title="'+text+'" aria-label="'+text+'">'+svg(icon)+'</button>';
const timeline=lab?`
  <input type="range" class="sp-range" min="0" step=".01" value="0" aria-label="도입부 재생 위치">
  <output></output>
  <label class="sp-speed"><select aria-label="재생 속도"><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select>${svg('down')}</label>
  <button class="sp-skip sp-skip-logo">로고 조립</button>
  <button class="sp-skip sp-skip-live">로고 이후</button>`:'';
stage.insertAdjacentHTML('beforeend',`
  <div class="sp-room" aria-hidden="true"><canvas></canvas><img alt="" hidden><img alt="" hidden></div>
  <canvas class="sp-deposit" aria-hidden="true"></canvas>
  <canvas class="sp-archive" aria-hidden="true"></canvas>
  <img class="sp-docked" src="${asset('../assets/seasoned-place-wordmark.svg')}" alt="Seasoned Place" hidden>
  <div class="sp-tag" hidden>
    <div class="sp-stepper">
      ${button('back','back',words('Previous day','이전 날짜'))}
      <label><span class="sp-date"></span><select id="sp-day" aria-label="${words('Choose day','날짜 선택')}"></select></label>
      ${button('next','next',words('Next day','다음 날짜'))}
    </div>
    <i class="sp-separator"></i>
    <div class="sp-stepper">
      ${button('event-back','back',words('Previous event','이전 이벤트'))}
      <label><span class="sp-active"></span><span class="sp-session"></span><select id="sp-event" aria-label="${words('Choose event','이벤트 선택')}"></select></label>
      ${button('event-next','next',words('Next event','다음 이벤트'))}
    </div>
  </div>
  <div class="sp-tools" hidden>
    <div class="sp-transport">
      <button class="sp-fit" hidden title="${words('Reset view','시점 초기화')}" aria-label="${words('Reset view','시점 초기화')}">${svg('fit')}</button>
      <button class="sp-replay" aria-label="${words('Replay intro','DAY 01부터 다시 재생')}" title="${words('Replay intro','DAY 01부터 다시 재생')}">${svg('replay')}${lab?'':'<span>Replay intro</span>'}</button>
      ${button('play','pause',words('Pause','일시 정지'))}
    </div>
    ${timeline}
  </div>
  ${lab?'':'<a class="sp-more" href="#paper" aria-label="Read about the project">'+svg('down')+'</a>'}
`);

const room=$('.sp-room'),canvas=$('.sp-room canvas'),archive=$('.sp-archive'),ctx=archive.getContext('2d');
const deposit=$('.sp-deposit'),copy=deposit.getContext('2d');
const cover=$('.sp-cover'),dock=$('.sp-docked'),label=$('.sp-tag'),range=$('.sp-range');
const dayPicker=$('#sp-day'),eventPicker=$('#sp-event');
const fit=$('.sp-fit'),liveView={...defaultView};
const posterImages=all('.sp-room img');
let mode=lab?Math.max(0,looks.indexOf(param.get('look'))):0;
let story,renderer,sessions,playing=false,visible=true,rate=1,frame=0;
let liveOrigin,t=0,lastTime=0,prevKey='',snapshot='',activeLabel='',prevStage='',screen,glReady=false;
let pointer=[0,0],target=[0,0],finger,manual,archiveKey='';
const fetchOK=async f=>{
  const r=await fetch(asset(f));
  if(!r.ok)throw Error(f+' unavailable');
  return r;
};
const getJSON=async f=>(await fetchOK(f)).json();

function size(){
  const w=stage.clientWidth,h=stage.clientHeight;
  const dpr=Math.min(2,devicePixelRatio||1);
  archive.width=Math.round(w*dpr);
  archive.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  screen={w,h};
  prevKey=snapshot=archiveKey='';
}

function updateButtons(){
  const b=$('.sp-play');
  b.innerHTML=svg(playing?'pause':'play');
  b.title=playing?words('Pause','일시 정지'):words('Play','재생');
  b.setAttribute('aria-label',b.title);
  for(const el of all('[data-style]'))el.setAttribute('aria-pressed',String(el.dataset.style===looks[mode]));
}
function start(isPlaying){
  playing=isPlaying;
  lastTime=0;
  updateButtons();
  request();
}
function seek(seconds,resume=false) {
  if(!story)return;
  manual=null;
  if(seconds<story.finish)resetView();
  liveOrigin=story.first;
  t=Math.max(0,seconds);
  start(resume);
  draw();
}
function currentIndex(){
  return manual?.to??progress(story,t,liveOrigin).index;
}
function selectShot(index){
  const from=currentIndex();
  liveOrigin=index;
  t=story.finish;
  manual=from!==index&&!reduced.matches?{from,to:index,elapsed:0}:null;
  // Let the reader study the chosen scene. Play resumes at this exact visit.
  start(false);
  draw();
}
function stepDay(direction){
  const from=currentIndex();
  selectShot(acrossDays(story,from,story.info[from].dayIndex+direction));
}
function stepEvent(direction){
  const {ordinal,day}=story.info[currentIndex()];
  const n=day.indices.length;
  selectShot(day.indices[(ordinal-1+direction+n)%n]);
}
function setOptions(entry){
  if(eventPicker.dataset.day!==String(entry.dayIndex)){
    eventPicker.dataset.day=entry.dayIndex;
    dayPicker.value=entry.dayIndex;
    eventPicker.replaceChildren(...entry.day.indices.map(index=>{
      const choice=story.info[index];
      const option=new Option(counter(choice)+' · '+choice.shot.event,index);
      option.dataset.color=choice.shot.color;
      return option;
    }));
    $('.sp-event-back').disabled=$('.sp-event-next').disabled=entry.day.indices.length===1;
  }
  eventPicker.value=entry.index;
  for(const picker of [dayPicker,eventPicker])picker.dispatchEvent(new Event("choicesync"));
}

function metadata(state){
  const current=sessions[state.index];
  const ready=state.stage==='live';
  const show=state.stage==='visit'||state.stage==='compress'||ready;
  const labelKey=current.source+(ready?'/live':'');
  if(prevStage!==state.stage){
    stage.dataset.stage=prevStage=state.stage;
    label.hidden=!show;
    if(!lab){
      stage.tabIndex=ready?0:-1;
      stage.setAttribute('aria-label',ready?'Office visits. Choose a day and event. Scroll up to zoom in. Right-drag to pan. Home resets the view.':'The first day in the office, then visits through Day 30');
    }
    dock.hidden=!ready;
    archive.hidden=ready;
  }
  if(show&&activeLabel!==labelKey){
    activeLabel=labelKey;
    stage.style.setProperty('--active',current.color);
    $('.sp-date').textContent='Day '+String(current.day).padStart(2,'0');
    $('.sp-active').textContent=current.event;
    const entry=story.info[state.index];
    $('.sp-session').textContent=counter(entry);
    if(ready)setOptions(entry);
    stage.dataset.day=current.day;
    stage.dataset.session=current.number;
  }
  if(lab){
    range.value=Math.min(t,story.finish);
    const caption=show?tag(story.info[state.index]):'Seasoned Place';
    range.setAttribute('aria-valuetext',caption);
    $('.sp-tools output').textContent=ready?'LIVE':Math.min(t,story.finish).toFixed(1)+' s';
  }
}

// Cache an exact still of the outgoing scene. Its silhouette, and then the
// solid face within it, share one continuous transform to the event stack.
function capture(index,geometry) {
  const key=index+'/'+mode+'/'+glReady+'/'+site.dataset.theme;
  if(snapshot===key)return;
  const source=drawRoom(index,index,0,geometry,0,0);
  if(!source||(source.tagName==='IMG'?!source.naturalWidth:!source.width)){deposit.hidden=true;return;}
  deposit.width=source.naturalWidth||source.width;
  deposit.height=source.naturalHeight||source.height;
  copy.drawImage(source,0,0,deposit.width,deposit.height);
  snapshot=key;
}

function transform(x,y,w,h,sourceW,sourceH) {
  return 'translate3d('+(x-w/2)+'px,'+(y-h/2)+'px,0) scale('+(w/sourceW)+','+(h/sourceH)+')';
}
function drawDeposition(state,geo){
  if(state.stage!=='compress'){
    deposit.hidden=true;
    return;
  }
  capture(state.index,geo);
  const box=contraction(state,geo);
  deposit.hidden=!snapshot||box.solid>=1;
  deposit.style.opacity=1-box.solid;
  deposit.style.transform=transform(box.x,box.y,box.w,box.h,geo.width,geo.height);
}

function fallbackFrame(from,to,phase){
  const sources=[from,to];
  for(let i=0;i<2;i++) {
    const img=posterImages[i];
    const src=still(sources[i],mode);
    if(img.src!==src)img.src=src;
    img.hidden=false;
    img.style.opacity=i===0?1-smooth(phase):smooth(phase);
  }
  return posterImages[0].complete?posterImages[0]:null;
}
let samples=0;
function drawRoom(from,to,phase,geo,x,y,detail=false) {
  if(!glReady)return fallbackFrame(from,to,phase);
  if(phase===1){from=to;phase=0;}
  if(phase===0)to=from;
  const viewport=stage.dataset.stage==='live'?liveView:defaultView;
  const key=[from,to,phase.toFixed(4),mode,viewport.zoom,viewport.panX,viewport.panY,x.toFixed(3),y.toFixed(3),site.dataset.theme,geo.width,geo.height,devicePixelRatio,detail].join('/');
  if(prevKey!==key)samples=0;
  const count=detail?sampleCount:1;
  if(samples<count){
    renderer.draw({from,to,phase,mode,x,y,dark:site.dataset.theme==='dark',w:geo.width,h:geo.height,detail,sample:samples,viewport});
    prevKey=key;
    samples++;
    if(samples<count)request();
  }
  return canvas;
}

function draw(){
  if(!story||!screen)return;
  const state=progress(story,t,liveOrigin);
  const {w,h}=screen;
  if(manual){
    state.phase=clamp(manual.elapsed/.92);
    state.from=manual.from;
    state.to=manual.to;
    state.index=state.to;
  }
  const {docked,scene,phase,from,to}=state;
  const geo=layout(w,h,docked,lab,glReady,story.groups);
  const {width,height,cx,cy,mark}=geo;
  metadata(state);
  room.style.width=deposit.style.width=width+'px';
  room.style.height=deposit.style.height=height+'px';
  drawDeposition(state,geo);
  if(scene>0) {
    const parallax=state.stage==='live'&&!reduced.matches;
    const x=parallax?pointer[0]:0,y=parallax?pointer[1]:0;
    const frameSize=state.stage==='dock'?layout(w,h,1,lab,glReady,story.groups):geo;
    const settled=state.stage==='live'&&!manual&&phase===0&&
      (!parallax||target.every((v,i)=>Math.abs(v-pointer[i])<=.00035));
    drawRoom(from,to,phase,frameSize,x,y,settled);
    const zoom=1-.035*(1-scene);
    room.style.transform=transform(cx,cy,width*zoom,height*zoom,width,height);
  }
  room.style.opacity=scene;
  if(state.stage==='live'){
    dock.style.width=mark.w+'px';
    dock.style.left=mark.x-mark.w/2+'px';
    dock.style.top=mark.y-mark.w*story.logo.height/story.logo.width/2+'px';
  }else{
    const hold=state.stage==='visit'||state.stage==='stack'||(t>=story.large&&t<story.dock);
    const key=hold?[state.stage,state.index,site.dataset.theme].join('/') : t+'-'+site.dataset.theme;
    if(archiveKey!==key){
      ctx.clearRect(0,0,w,h);
      drawArchive(ctx,story,geo,state,t,transition);
      archiveKey=key;
    }
  }
}

function request(){
  if(!frame&&story&&visible&&!document.hidden)frame=requestAnimationFrame(tick);
}
function tick(now){
  frame=0;
  if(!visible||document.hidden)return;
  // A media change can arrive late after navigating back to this page.
  // Respond once on the next frame without blocking an explicit replay.
  if(reduced.matches!==reduceMotion)syncMotion();
  const dt=lastTime?Math.max(0,Math.min(.15,(now-lastTime)*.001)):0;
  lastTime=now;
  const enteringLive=t<story.finish;
  if(manual){
    manual.elapsed+=dt;
    if(manual.elapsed>=.92)manual=null;
  }else if(playing)t+=dt*rate;
  if(reduced.matches&&enteringLive&&playing&&t>=story.finish){playing=false;updateButtons();}
  const moving=target.some((v,i)=>Math.abs(v-pointer[i])>.00035);
  if(moving)pointer=target.map((v,i)=>mix(pointer[i],v,1-Math.exp(-dt*8.5)));
  draw();
  if(playing||moving||manual)request();
}
function choose(look) {
  mode=looks.indexOf(look);
  if(lab){
    const url=new URL(location.href);
    url.searchParams.set('look',look);
    history.replaceState(null,'',url);
  }
  updateButtons();
  draw();
}
function resetView(){
  Object.assign(liveView,defaultView);
  fit.hidden=true;
  target=[0,0];
  request();
}
fit.onclick=resetView;
// A downward scroll at the initial framing must still reach the paper.
bindViewport(stage,liveView,{
  minZoom:1,
  bounds:()=>canvas.getBoundingClientRect(),
  enabled(e){
    if(!glReady||stage.dataset.stage!=='live'||e.target!==stage)return false;
    if(e.type==='keydown')return true;
    const r=canvas.getBoundingClientRect();
    return e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom;
  },
  change(){
    // Keep the angle stable while the reader inspects a detail.
    target=pointer.slice();
    fit.hidden=false;
    request();
  }
});
stage.addEventListener('keydown',e=>{
  if(e.target===stage&&e.key==='Home'&&!fit.hidden){e.preventDefault();resetView();}
});
function viewPoint(e){
  if(!story||t<story.finish||reduced.matches||!fit.hidden||e.buttons===2)return;
  const r=stage.getBoundingClientRect();
  target=[2*clamp((e.clientX-r.left)/r.width)-1,2*clamp((e.clientY-r.top)/r.height)-1];
  request();
}
stage.addEventListener('pointermove',viewPoint);
stage.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||stage.dataset.stage!=='live'||e.target.closest('a,button,select,label,.sp-tools,.sp-tag'))return;
  finger=[e.clientX,e.clientY,e.pointerId];
});
stage.addEventListener('pointerup',e=>{
  if(!finger||finger[2]!==e.pointerId)return;
  const [x]=finger;
  finger=null;
  if(!story||stage.dataset.stage!=='live')return;
  if(e.pointerType==='touch'&&Math.abs(e.clientX-x)>60)stepDay(e.clientX<x?1:-1);
});
stage.addEventListener('pointerleave',()=>{if(fit.hidden)target=[0,0];request();});
stage.addEventListener('pointercancel',()=>{finger=null;if(fit.hidden)target=[0,0];request();});
$('.sp-play').onclick=()=>start(!playing);
$('.sp-replay').onclick=()=>seek(0,true);
$('.sp-back').onclick=()=>stepDay(-1);
$('.sp-next').onclick=()=>stepDay(1);
$('.sp-event-back').onclick=()=>stepEvent(-1);
$('.sp-event-next').onclick=()=>stepEvent(1);
for(const picker of [dayPicker,eventPicker]){
  picker.addEventListener('pointerdown',()=>start(false));
  picker.addEventListener('focus',()=>start(false));
}
if(!lab)import('../controls.js').then(({enhanceSelect})=>{
  for(const picker of [dayPicker,eventPicker]){
    const button=enhanceSelect(picker);
    button.addEventListener('focus',()=>start(false));
  }
});
dayPicker.onchange=()=>selectShot(acrossDays(story,currentIndex(),Number(dayPicker.value)));
eventPicker.onchange=()=>selectShot(Number(eventPicker.value));
all('[data-style]').forEach(b=>b.onclick=()=>choose(b.dataset.style));
if(lab){
  $('.sp-speed select').onchange=e=>{rate=Number(e.target.value);};
  scrub(range,{move:i=>seek(i)});
  $('.sp-skip-logo').onclick=()=>seek(reduced.matches?story.large:story.stack,!reduced.matches);
  $('.sp-skip-live').onclick=()=>seek(story.finish,!reduced.matches);
  $('#theme-toggle').onclick=e=>{
    const dark=site.dataset.theme!=='dark';
    site.dataset.theme=dark?'dark':'light';
    e.currentTarget.setAttribute('aria-pressed',String(dark));
    e.currentTarget.setAttribute('aria-label',dark?'밝은 테마로 전환':'어두운 테마로 전환');
    draw();
  };
}else{
  document.addEventListener('themechange',()=>draw());
  const header=$('.site-header');
  function updateHeader(){
    header.classList.toggle('revealed',stage.getBoundingClientRect().bottom<innerHeight*.76);
  }
  addEventListener('scroll',updateHeader,{passive:true});
  updateHeader();
}
document.addEventListener('keydown',e=>{
  if(e.code==='Space'&&(e.target===document.body||e.target===stage)&&visible&&story&&stage.getBoundingClientRect().bottom>innerHeight*.5){e.preventDefault();start(!playing);}
});
document.addEventListener('visibilitychange',()=>{lastTime=0;request();});
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;lastTime=0;request();}).observe(stage);
new ResizeObserver(()=>{size();draw();}).observe(stage);
function syncMotion(){
  if(reduceMotion===reduced.matches)return;
  reduceMotion=reduced.matches;
  if(reduceMotion&&story)seek(story.finish);
}
reduced.addEventListener('change',syncMotion);

function useStills() {
  glReady=false;
  stage.dataset.renderer='stills';
  snapshot='';
  canvas.hidden=true;
  if(lab)$('#sp-fallback-note').hidden=false;
  posterImages.forEach(img=>{img.onload=()=>{snapshot='';request();};});
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();useStills();draw();});

try {
  const [data,logo]=await Promise.all([getJSON('office.json'),getJSON('../assets/logo-blocks.json')]);
  sessions=prepare(data).sessions;
  const path=sequence(sessions,logo,cut);
  const requested=param.has('day')?Number(param.get('day')):-1;
  const byDay=path.beats.find(b=>b.shot.day===requested);
  const chosen=param.has('session')||!byDay ?
    sessions.findIndex(s=>s.day===requested&&(!param.has('session')||s.number===Number(param.get('session')))) : byDay.index;
  const beat=path.beats.find(b=>b.index===chosen);
  const at=param.get('at');
  liveOrigin=path.first;
  if(param.has('t'))t=clamp((Number(param.get('t'))||0)/path.finish)*path.finish;
  else if(at==='live'||(chosen>=0&&!beat)){
    t=path.finish;
    if(chosen>=0)liveOrigin=chosen;
  }
  else if(at==='stack')t=path.stack+.1;
  else if(at==='squares')t=path.squares+.12;
  else if(at==='days')t=path.beats[path.firstCount-1].settled;
  else if(at==='logo')t=path.stack;
  else if(beat)t=beat.settled;
  else if(reduced.matches)t=path.finish;
  for(const [i,day] of path.days.entries()){
    const text='Day '+String(day.day).padStart(2,'0')+(day.day===0?' · Clean':'');
    dayPicker.add(new Option(text,i));
  }
  if(lab){
    range.max=path.finish;
    for(const a of all('[data-cut]')){
      a.setAttribute('aria-current',a.dataset.cut===cut?'true':'false');
    }
    for(const b of path.beats){
      const btn=document.createElement('button');
      btn.style.setProperty('--color',b.shot.color);
      btn.textContent=tag(b);
      btn.onclick=()=>{
        seek(b.settled);
        window.scrollTo({top:0,behavior:reduced.matches?'instant':'smooth'});
      };
      $(b.shot.day===1?'#first-day':'#later-days').append(btn);
    }
  }
  size();
  try {
    const buffer=await (await fetchOK('office.bin')).arrayBuffer();
    renderer=new Room(canvas,data,buffer);
    glReady=true;
    stage.dataset.renderer='3d';
  } catch(error) {
    useStills();
    console.warn('Using recorded room views.',error);
  }
  story=path;
  $('.sp-tools').hidden=false;
  draw();
  cover.hidden=true;
  site.dataset.introReady='true';
  start(!reduced.matches&&!param.has('t')&&at!=='stack'&&at!=='squares'&&chosen===-1);
  document.fonts.ready.then(()=>{archiveKey='';request();});
} catch(error) {
  console.error('Could not load the opening.',error);
  $('.sp-tools').hidden=true;
  cover.hidden=false;
  if(!lab)$('.site-header').classList.add('revealed');
}
