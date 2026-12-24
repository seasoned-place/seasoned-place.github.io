import {scrub} from './scrub.js';
// Dataset figures share the selected place and persistent object, but have independent clocks.
import {read, roomData, roomViewer} from './geometry.js';
import {instanceLibrary,inGallery} from './library.js';
import {frameImages,warmBlock} from './tour.js';
const $=s=>document.querySelector(s);
const places=[...document.querySelectorAll('[data-place]')];
const pairs=[...document.querySelectorAll('.observed-pair figure:not(.sensor)')];
const library=instanceLibrary(id=>{stop();changeId(id,true);});
const map=roomViewer($('#event-scene'),$('#history-pin'),$('#history-hint'),value=>{stop();changeId(value);});
const seek=$('#obs-seek'),timeline=$('#visit-seek');
const focus=$('#focus-object'),visit=$('#visit');
const play=$('#obs-play'),frameError=$('#obs-error'),views=$('.observed-pair');
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let inView=false,playOnView=false;
const roomCache=new Map();
const pad=n=>String(n).padStart(2,'0');
let clips,roomRequest=0,displayed;
const rail=$('.visit-track'),track=$('.visit-strip'),tip=$('.visit-tip');
let room,place,clip,origin,id,frameIndex,visitIndex,mask,inFlight=0,playToken=0,advance;
const name=object=>room.names[object]+' #'+object;
const session=s=>(place==='office'?'Day ':'Week ')+pad(s.day)+' · '+pad(s.number)+' · '+s.event;

const staging=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
function drawSelection(){
  if(!mask)return;
  const {data,width:w,height:h}=mask;
  const image=staging.createImageData(w,h);
  const rgba=new Uint32Array(image.data.buffer);
  let count=0,centerX=0,top=h,bottom=0;
  for(let k=0;k<rgba.length;k++){
    const i=4*k;
    if(data[i]!==id)continue;
    const x=k%w,y=Math.floor(k/w);
    centerX+=x;top=Math.min(top,y);bottom=Math.max(bottom,y);
    count++;
    if(!x||x===w-1||data[i-4]!==id||data[i+4]!==id||data[i-w*4]!==id||data[i+w*4]!==id){
      rgba[k]=0xffffffff;
      for(const d of [-1,1,-w,w]){
        for(const step of [d,2*d]){
          if(Math.abs(d)===1&&(x+step<0||x+step>=w))continue;
          if(k+step>=0&&k+step<rgba.length&&!rgba[k+step])rgba[k+step]=0xe01f2226;
        }
      }
    }else if(!rgba[k])rgba[k]=0x22ffffff;
  }
  for(const fig of pairs){
    const canvas=fig.querySelector('canvas');
    canvas.width=w;canvas.height=h;
    canvas.getContext('2d').putImageData(image,0,0);
  }
  const labelPin=$('#instance-tag');
  labelPin.hidden=!count;
  if(count){
    labelPin.textContent=name(id);
    labelPin.style.left=100*centerX/count/w+'%';
    const above=top>h*.24;
    labelPin.style.top=100*(above?top:Math.min(h*.81,bottom))/h+'%';
    labelPin.classList.toggle('below',!above);
    labelPin.style.setProperty('--anchor',centerX/count<w*.25?'0%':centerX/count>w*.75?'-100%':'-50%');
  }
}
function changeId(next,jump=false){
  if(!room?.catalog[next])return;
  id=next;focus.value=id;
  const first=room.catalog[id][1],available=inGallery(room,id);
  $('#event-inspect').hidden=!available;
  if(available){
    const pose=room.sessions[origin].objects[id]||room.sessions[first].objects[id];
    library.select(id,pose[0]);
  }
  refresh(focus);
  drawSelection();
  // Favor a frame where the selection occupies a useful area of the image.
  let visible=-1,best=Infinity;
  clip.frames.forEach((f,i)=>{
    const rank=f.ids.indexOf(id);
    if(rank>=0&&rank<best){best=rank;visible=i;}
  });
  if(jump&&visible>=0&&!clip.frames[frameIndex].ids.includes(id))loadFrame(visible);
  displayVisit(jump&&!room.sessions[visitIndex].objects[id]?first:visitIndex);
}
function frameLabel(i){
  const frame=clip.frames[i];
  $('#obs-frame').textContent='Frame '+frame.frame;
  $('#obs-clock').textContent=(frame.time-clip.frames[0].time).toFixed(1)+' / '+(clip.frames.at(-1).time-clip.frames[0].time).toFixed(1)+' s';
  seek.value=i;
  seek.setAttribute('aria-valuetext',$('#obs-frame').textContent+' · '+$('#obs-clock').textContent);
}
async function loadFrame(i,token){
  const request=++inFlight;
  const frame=clip.frames[i];
  const current=()=>request===inFlight&&(token===undefined||token===playToken);
  try{
    const decoded=await frameImages(place,frame,i);
    if(!current()){decoded.release();return;}
    const [rgb,semantic,ids,sensors]=decoded.images;
    for(const [j,selector] of ['#obs-depth','#obs-lidar'].entries()){
      const canvas=$(selector),{width:w,height:h}=canvas;
      canvas.getContext('2d').drawImage(sensors,j*w,0,w,h,0,0,w,h);
    }
    displayed?.release();
    displayed=decoded;
    frameIndex=i;
    const w=staging.canvas.width=ids.naturalWidth,h=staging.canvas.height=ids.naturalHeight;
    staging.drawImage(ids,0,0);
    mask=staging.getImageData(0,0,w,h);
    for(const [j,img] of [rgb,semantic].entries()){
      const prev=pairs[j].querySelector('img');
      img.alt=prev.alt;
      img.width=w;img.height=h;
      prev.replaceWith(img);
    }
    frameLabel(i);
    views.dataset.frame=frame.frame;
    frameError.hidden=true;
    drawSelection();
  }catch(err){
    if(current()){
      stopClip();
      frameError.textContent='Frame unavailable. Select another point on the timeline.';
      frameError.hidden=false;
    }
  }
}
function stopClip(){
  playToken++;
  playOnView=false;
  play.textContent='Play';
}
function stopVisits(){
  clearInterval(advance);advance=null;$('#visit-play').textContent='Play';
}
function stop(){stopClip();stopVisits();}
async function playClip(){
  stopVisits();
  playOnView=false;
  const token=++playToken;
  play.textContent='Pause';
  const frames=clip.frames;
  if(frameIndex===frames.length-1)await loadFrame(0,token);
  let nextAt=performance.now();
  while(token===playToken&&frameIndex<frames.length-1){
    const next=frameIndex+1;
    const elapsed=frames[next].time-frames[frameIndex].time;
    nextAt=Math.max(nextAt+elapsed*1000,performance.now());
    warmBlock(place,frames,frameIndex);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,nextAt-performance.now())));
    if(token===playToken)await loadFrame(next,token);
  }
  if(token===playToken)stopClip();
}
play.onclick=()=>play.textContent==='Pause'?stopClip():playClip();

// Loading the room can finish before or after the sensor views become visible.
// Resume only playback interrupted by scrolling away or hiding the tab.
function syncPlayback(){
  if(!inView||document.hidden){
    if(play.textContent==='Pause'){
      stopClip();
      playOnView=true;
    }
  }else if(playOnView&&!play.disabled)playClip();
}
new IntersectionObserver(([entry])=>{
  if(entry.intersectionRatio>=.3)inView=true;
  else if(!entry.isIntersecting)inView=false;
  syncPlayback();
},{threshold:[0,.3]}).observe(views);
// An exact four-view thumbnail for every sample. Release decodes the
// original-resolution frame and its matching, lossless selection mask.
let preview;
function preparePreview(key){
  const sheet=new Image();
  preview=null;
  sheet.fetchPriority='low';
  sheet.src='assets/observations/'+key+'-scrub.webp';
  sheet.decode().then(()=>{if(key===place)preview=sheet;}).catch(()=>{});
}
scrub(seek,{
  start(){stopClip();++inFlight;mask=null;$('#instance-tag').hidden=true;},
  move(i){
    frameIndex=i;
    frameLabel(i);
    if(!preview){loadFrame(i);return;}
    delete views.dataset.frame;
    ++inFlight;
    const canvases=[...pairs.map(fig=>fig.querySelector('canvas')),$('#obs-depth'),$('#obs-lidar')];
    canvases.forEach((c,j)=>{
      const x=(i%16)*256+(j%2)*128,y=Math.floor(i/16)*144+Math.floor(j/2)*72;
      c.getContext('2d').drawImage(preview,x,y,128,72,0,0,c.width,c.height);
    });
  },
  finish(i){if(!seek.disabled)loadFrame(i);}
});
for(const fig of pairs){
  const canvas=fig.querySelector('canvas');
  canvas.onclick=e=>{
    if(!mask)return;
    const rect=canvas.getBoundingClientRect();
    const x=Math.min(mask.width-1,Math.floor((e.clientX-rect.left)/rect.width*mask.width));
    const y=Math.floor((e.clientY-rect.top)/rect.height*mask.height);
    const hit=mask.data[(y*mask.width+x)*4];
    stop();
    if(hit)changeId(hit);
  };
}
focus.onchange=()=>{stop();changeId(+focus.value);};
function refresh(...fields){
  for(const field of fields)field.dispatchEvent(new Event('choicesync'));
}
function displayVisit(i,animate=false){
  if(!room)return;
  const list=room.sessions,n=list.length;
  visitIndex=(i+n)%n;
  const s=list[visitIndex];
  visit.value=timeline.value=visitIndex;
  $('.event-dot').style.background=s.color;
  refresh(visit);
  $('#visit-event').textContent=session(s);
  timeline.setAttribute('aria-valuetext',session(s));
  track.children[+track.dataset.current]?.removeAttribute('class');
  track.children[visitIndex].className='active';
  track.dataset.current=visitIndex;
  $('#visit-count').textContent=(visitIndex+1)+' / '+n;
  const support=s.support[id];
  const state=!s.objects[id]?'Absent':room.overhead.has(id)?'Overhead · hidden in this view':
    support==='floor'?'On the floor':/^W\d+$/.test(support)?'On wall '+support:
    room.names[support]?'Supported by '+name(support):'Present';
  $('#object-state').textContent=state+(s.highlight.has(id)?' · Changed':s.departures.has(id)?' · Removed':s.objects[id]?' · Unchanged':'');
  const change=$('#next-change');
  change.disabled=visitIndex===n-1;
  change.textContent=change.disabled?'Last event':'Next event →';
  change.onclick=()=>{stopVisits();if(visitIndex<n-1)displayVisit(visitIndex+1,true);};
  map.show(room,visitIndex,id,animate);
}
visit.onchange=()=>{stopVisits();displayVisit(+visit.value,true);};
rail.style.touchAction='none';
timeline.oninput=()=>{stopVisits();displayVisit(+timeline.value);};
// The only scrub surface is the event strip. Use whole cells (including the
// narrow first and last ones), independent of the browser's range thumb.
function inspectVisit(e,commit){
  if(!room||timeline.disabled)return;
  const r=timeline.getBoundingClientRect(),n=room.sessions.length;
  const j=Math.max(0,Math.min(n-1,Math.floor((e.clientX-r.left)*n/r.width)));
  if(commit&&j!==visitIndex)displayVisit(j);
  tip.textContent=session(room.sessions[j]);
  tip.hidden=false;
  const half=Math.min(r.width/2,tip.offsetWidth/2);
  tip.style.left=Math.max(half,Math.min(r.width-half,(j+.5)*r.width/n))+'px';
}
rail.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||timeline.disabled)return;
  e.preventDefault();timeline.focus({preventScroll:true});stopVisits();
  rail.setPointerCapture(e.pointerId);inspectVisit(e,true);
};
rail.onpointermove=e=>{if(e.isPrimary)inspectVisit(e,rail.hasPointerCapture(e.pointerId));};
rail.onpointerup=e=>{
  if(e.isPrimary&&rail.hasPointerCapture(e.pointerId))inspectVisit(e,true);
  tip.hidden=true;
};
rail.onpointercancel=rail.onpointerleave=()=>{tip.hidden=true;};
timeline.onkeydown=()=>{tip.hidden=true;};
function prepareVisits(){
  const groups=new Map(),marks=[],dates=[];
  const n=room.sessions.length;
  for(const [i,s] of room.sessions.entries()){
    if(!groups.has(s.day)){
      const group=document.createElement('optgroup');
      group.label=(place==='office'?'Day ':'Week ')+pad(s.day);
      groups.set(s.day,group);
      dates.push({i,label:group.label});
    }
    const option=new Option(session(s),i);
    option.dataset.color=s.color;
    groups.get(s.day).append(option);
    const mark=document.createElement('i');mark.style.background=s.color;marks.push(mark);
  }
  visit.replaceChildren(...groups.values());
  track.replaceChildren(...marks);
  const labels=$('.visit-dates');
  const count=5;
  labels.replaceChildren(...Array.from({length:count},(_,i)=>{
    const label=document.createElement('span');
    const k=Math.round((n-1)*i/(count-1));
    const d=dates.findLast(v=>v.i<=k);
    label.textContent=d.label;
    label.style.left=100*k/(n-1)+'%';
    return label;
  }));
  tip.hidden=true;
}
$('#previous-visit').onclick=()=>{stopVisits();displayVisit(visitIndex-1,true);};
$('#next-visit').onclick=()=>{stopVisits();displayVisit(visitIndex+1,true);};
$('#map-reset').onclick=map.reset;
$('#visit-play').onclick=()=>{
  if(advance)return stopVisits();
  stopClip();
  $('#visit-play').textContent='Pause';
  const forward=()=>{
    displayVisit(visitIndex+1,true);
    if(visitIndex===room.sessions.length-1)stopVisits();
  };
  advance=setInterval(forward,1550);
  forward();
};
async function load(key){
  const request=++roomRequest;
  stop();inFlight++;mask=null;room=null;
  delete views.dataset.frame;
  frameError.hidden=true;
  library.loading();
  $('#dataset').setAttribute('aria-busy','true');
  place=key;
  preview=null;
  places.forEach(b=>b.setAttribute('aria-pressed',b.dataset.place===key));
  const controls=[seek,focus,visit,timeline,play,$('#visit-play'),$('#next-change')];
  for(const el of controls)el.disabled=true;
  $('#map-status').textContent='Loading the room…';
  seek.value=0;
  $('#obs-frame').textContent=$('#obs-clock').textContent='';
  $('#instance-tag').hidden=true;
  try{
    clips??=read('assets/observations/clips.json');
    if(!roomCache.has(key))roomCache.set(key,Promise.all([
      roomData(key),read('assets/library/'+key+'.json')
    ]));
    const [[data,metadata],all]=await Promise.all([roomCache.get(key),clips]);
    if(request!==roomRequest)return;
    room=data;room.library=metadata;clip=all[key];origin=room.sessions.findIndex(s=>s.source===clip.session);
    visitIndex=origin;frameIndex=0;
    const objects=Object.keys(room.catalog).map(Number).sort((a,b)=>room.names[a].localeCompare(room.names[b])||a-b);
    focus.replaceChildren(...objects.map(i=>new Option(name(i),i)));
    library.populate(room);
    seek.max=clip.frames.length-1;
    timeline.max=room.sessions.length-1;
    prepareVisits();
    changeId(place==='office'?69:79);
    $('#map-status').textContent='';
    preparePreview(key);
    playOnView=!reducedMotion.matches;
    await loadFrame(0);
    if(request!==roomRequest)return;
    for(const el of controls)el.disabled=false;
    refresh(focus,visit);
    syncPlayback();
  }catch(error){
    if(request!==roomRequest)return;
    clips=null;roomCache.delete(key);room=null;
    frameError.hidden=false;
    frameError.textContent=$('#map-status').textContent=$('#object-feedback').textContent='Room unavailable. Select a room to retry.';
    console.error(error);
  }finally{
    if(request===roomRequest)$('#dataset').setAttribute('aria-busy','false');
  }
}
places.forEach(b=>b.onclick=()=>{if(place!==b.dataset.place||!room)load(b.dataset.place);});
const lazy=new IntersectionObserver(entries=>{
  if(entries.some(entry=>entry.isIntersecting)){
    lazy.disconnect();
    if(!place)load('office');
  }
},{rootMargin:'450px'});
lazy.observe($('#instance-library'));
lazy.observe($('#observations'));
lazy.observe($('#event-explorer'));
new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)stopVisits();}).observe($('#event-explorer'));
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopVisits();
  syncPlayback();
});
