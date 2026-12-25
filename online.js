import {scrub} from './scrub.js';
import {unpackDeltas} from './cloud.js?v=2';
const $=id=>document.getElementById(id);
const dark=()=>document.documentElement.dataset.theme==='dark';
const textColor=()=>dark()?'#f0f5f8':'#20272d';
const canvasColor=()=>dark()?'#151a1f':'#fbfcfd';
const seek=$('online-time'),play=$('online-play'),speed=$('online-speed');
let path;
const sheets=new Map();

function image(i){
  const key=path+'frames-'+Math.floor(i/16)+'.webp';
  if(!sheets.has(key)){
    const img=new Image();
    img.src=key;
    sheets.set(key,img.decode().then(()=>img).catch(error=>{sheets.delete(key);throw error;}));
  }
  return sheets.get(key);
}
function drawPath(ctx,points,color,width,dash=[]){
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.lineJoin='round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  for(const point of points)ctx.lineTo(...point);
  ctx.stroke();
  ctx.setLineDash([]);
}
function trajectory(matrix,w,h,state){
  const el=$('online-line'),ctx=el.getContext('2d');
  el.width=w;el.height=h;
  const ratio=w/el.clientWidth;
  const project=([x,y,z])=>{
    const at=j=>x*matrix[j]+y*matrix[j+4]+z*matrix[j+8]+matrix[j+12];
    return [w*(1+at(0)/at(3))/2,h*(1-at(1)/at(3))/2];
  };
  const points=[];
  let current;
  for(let i=0;i<state.path.length;i+=3){
    current=state.path.slice(i,i+3).map(x=>x/1000);
    points.push(project(current));
  }
  drawPath(ctx,points,canvasColor(),ratio*3.9);
  drawPath(ctx,points,textColor(),ratio*1.9);
  const [x,y]=points.at(-1), [u,v]=project(current.map((p,i)=>p+state.facing[i]));
  ctx.translate(x,y);ctx.rotate(Math.atan2(v-y,u-x));ctx.scale(ratio,ratio);
  ctx.fillStyle=textColor();ctx.strokeStyle=canvasColor();ctx.lineWidth=1.7;
  ctx.beginPath();ctx.moveTo(11,0);ctx.lineTo(-7,-7);ctx.lineTo(-4,0);ctx.lineTo(-7,7);
  ctx.closePath();ctx.fill();ctx.stroke();
}
function unpack(blocks,coords,colors,showTentative){
  let n=0;
  for(let j=0;j<blocks.length;j+=3){
    if(showTentative||blocks[j+2]>=0)n+=blocks[j+1];
  }
  const data=new Float32Array(n*7);
  let k=0;
  for(let j=0;j<blocks.length;j+=3){
    const start=blocks[j],count=blocks[j+1],id=blocks[j+2];
    if(id<0&&!showTentative)continue;
    const rgb=colors[id]||[.69,.72,.75];
    for(let i=start;i<start+count;i++){
      const z=coords[3*i+2]/200;
      data[k++]=coords[3*i]/200;data[k++]=coords[3*i+1]/200;data[k++]=z;
      const light=Math.min(1.2,Math.max(.63,.72+z*.27));
      for(const c of rgb)data[k++]=c*light;
      data[k++]=id;
    }
  }
  return data;
}
async function load(Scene){
  let states=[],colors,coords;
  const scene=new Scene($('online-map'),{yaw:1.09,pitch:.864,distance:12.8,target:[-.72,-.64,.8],streaming:true});
  const ctx=$('online-rgb').getContext('2d');
  let current=0,request=0,run=0,version=0;
  const rooms=[...document.querySelectorAll('[data-run]')];
  const toggle=$('online-tentative');
  let displayed=null;
  function renderMap(state){
    displayed=state;
    const show=toggle.getAttribute('aria-checked')==='true';
    scene.setLayers([{data:unpack(state.blocks,coords,colors,show)}]);
  }
  toggle.onclick=()=>{
    toggle.setAttribute('aria-checked',String(toggle.getAttribute('aria-checked')!=='true'));
    if(displayed)renderMap(displayed);
  };
  async function switchRun(room){
    const ticket=++version,office=room==='office';
    stop();request++;sheets.clear();
    rooms.forEach(b=>b.setAttribute('aria-pressed',b.dataset.run===room));
    $('online').setAttribute('aria-busy','true');
    $('online-status').textContent='Loading recorded map updates…';
    $('online-source').textContent=office?'Day 15 · Research':'Week 02 · Full lab meeting';
    seek.disabled=play.disabled=toggle.disabled=true;
    displayed=null;
    path='assets/online/'+(office?'':'conference/');
    try{
      const [record,binary]=await Promise.all(['record.json','states.bin'].map(async (file,i)=>{
        const res=await fetch(path+file+'?v=2');
        if(!res.ok)throw Error(file);
        return i?unpackDeltas(await res.arrayBuffer(),3):res.json();
      }));
      if(version!==ticket)return;
      ({states}=record);
      colors=record.palette.map(hex=>[0,2,4].map(j=>parseInt(hex.slice(j,j+2),16)/255));
      coords=binary;
      Object.assign(scene.defaults,office?{yaw:1.09,pitch:.864,distance:12.8,target:[-.72,-.64,.8]}:
        {yaw:1.49,pitch:.96,distance:13.4,target:[0,0,.72]});
      scene.reset();
      seek.max=states.length-1;
      $('online-source').textContent+=' · '+(office?'Recorded map':'Replay from logged detections');
      await display(states.length-1);
      if(version!==ticket)return;
      stop();
      seek.disabled=play.disabled=toggle.disabled=false;
      // Decode the remaining RGB contact sheets in order of use on interaction.
      const warm=async()=>{
        for(let i=0;i<states.length&&version===ticket;i+=16)await image(i).catch(()=>{});
      };
      seek.onpointerenter=play.onpointerenter=()=>{seek.onpointerenter=play.onpointerenter=null;warm();};
    }catch{
      if(version===ticket)$('online-status').textContent='Replay unavailable. Select a room to retry.';
    }finally{
      if(version===ticket)$('online').setAttribute('aria-busy','false');
    }
  }
  function stop(){run++;play.textContent=current===states.length-1?'Replay':'Play';}
  async function display(i){
    const token=++request;
    const state=states[i];
    current=i;seek.value=i;
    if(play.textContent!=='Pause')play.textContent=i===states.length-1?'Replay':'Play';
    // Commit the camera image, counters and point cloud as one snapshot.
    // A superseded network request must not update or pause a newer seek.
    let img;
    try{img=await image(i);}catch(err){if(token===request)throw err;return;}
    if(token!==request)return;
    $('online-frame').textContent='Frame '+state.frame;
    $('batch-count').textContent=state.detected;
    $('confirmed-count').textContent=state.confirmed;
    $('pending-count').textContent=state.total-state.confirmed;
    $('online-clock').textContent=state.t.toFixed(1)+' / '+states.at(-1).t.toFixed(1)+' s';
    seek.setAttribute('aria-valuetext',state.t.toFixed(1)+' seconds · '+state.confirmed+' confirmed objects');
    scene.overlay=(...args)=>trajectory(...args,state);
    renderMap(state);
    $('online-status').textContent='';
    ctx.drawImage(img,(i%4)*480,(Math.floor(i/4)%4)*270,480,270,0,0,480,270);
    if(i%16>=12&&i+4<states.length)image(i+4).catch(()=>{});
  }
  function error(){
    stop();
    $('online-status').textContent='This frame could not load. Move the slider to another time.';
  }
  $('online-reset').onclick=()=>scene.reset();
  scrub(seek,{start:stop,move:i=>display(i).catch(error)});
  play.onclick=async()=>{
    if(play.textContent==='Pause')return stop();
    const token=++run;
    play.textContent='Pause';
    try{
      if(current===states.length-1)await display(0);
      while(token===run&&current<states.length-1){
        const next=current+1;
        const wait=1000*(states[next].t-states[current].t)/Number(speed.value);
        await Promise.all([image(next),new Promise(resolve=>setTimeout(resolve,wait))]);
        if(token===run)await display(next);
      }
      if(token===run)stop();
    }catch{if(token===run)error();}
  };
  new IntersectionObserver(([entry])=>{if(!entry.isIntersecting)stop();}).observe($('online'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  rooms.forEach(b=>b.onclick=()=>switchRun(b.dataset.run));
  await switchRun('office');
}
export function initOnline(Scene){
  const observer=new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting)return;
    observer.disconnect();
    load(Scene).catch(err=>{
      console.error(err);
      $('online-status').textContent='The map replay could not load. See the semantic SLAM walkthrough below.';
    });
  },{rootMargin:'520px'});
  observer.observe($('online'));
}
