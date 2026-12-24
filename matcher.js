import {scrub} from './scrub.js';
import {camera,orbit,render,colors,dark,size,clamp} from './cloud.js';
import {pair} from './pair.js';

const $=id=>document.getElementById(id);
const lines=$('match-lines'),maps=$('match-clouds');
const context=lines.getContext('2d');
const seek=$('links-seek'),play=$('links-play');
const info=document.querySelector('.pair-info');
const verdict={correct:'Correct match',incorrect:'False positive',unscored:'Unscored match'};
const tone=result=>({correct:dark()?'#62cbb5':'#177e70',incorrect:dark()?'#fb9596':'#c74a5e',unscored:dark()?'#afbac6':'#8392a1'})[result];
// The reviewed correspondence explains the error independently of its motion label.
function matchNote(link){
  if(link.result!=='incorrect')return '';
  if(link.identicalObjectFragment)return 'Over-segmentation led to a match with a different, visually identical object.';
  if(link.poorReconstruction)return 'Poor 3D reconstruction prevented the object from being associated with its ground-truth instance.';
  return '';
}
async function init(){
  const {scene,evidence,a,b}=await pair();
  const objects=scene.sessions.map(s=>new Map(s.objects.map(o=>[o.id,o])));
  // Group the measured points for each local ID once, for highlighting a pair.
  const surfaces=[a,b].map(cloud=>{
    const groups=new Map();
    for(let i=0;i<cloud.length;i+=4){
      const id=cloud[i+3];
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(i);
    }
    return {groups,cloud};
  });
  const links=evidence.links.map(link=>{
    const {a,b,result,stage}=link;
    const {moved}=scene.matches.find(m=>m.a===a&&m.b===b);
    return {a:objects[0].get(a),b:objects[1].get(b),result,stage,moved,note:matchNote(link)};
  }).sort((u,v)=>u.stage-v.stage||u.a.center[0]-v.a.center[0]);
  const total=links.length;
  const requested=Number(new URLSearchParams(location.search).get('match'))-1;
  let count=total,hover=-1,locked=-1,projection=[],cameras=[],ratio=1,frame=0;
  const sample=links.findIndex(link=>link.a.id===159);
  const photos=document.querySelector('.pair-photos');
  const selected=()=>hover>=0?hover:locked>=0?locked:count===total?sample:!frame?count-1:-1;
  let last;
  function describe(){
    const i=selected(),match=links[i];
    lines.toggleAttribute('data-focus',!!match);
    if(last===i)return;
    last=i;
    $('pair-index').textContent=match?'Match '+(i+1)+' / '+total:'Select a match';
    photos.classList.toggle('empty',!match);
    info.textContent=match?verdict[match.result]+' · '+(match.moved?'Predicted move':'Predicted in place'):'Select any visible line.';
    if(!match)return;
    if(match.note){
      const note=document.createElement('small');
      note.textContent=match.note;
      info.append(note);
    }
    for(const side of ['a','b']){
      const {label,id}=match[side],image=$('match-'+side);
      image.alt=(side==='a'?'Work':'Meeting')+' · '+label+' #'+id;
      image.src='assets/pair-views/'+side+'-'+id+'.webp';
      image.nextElementSibling.querySelector('span').textContent=label+' #'+id;
    }
  }
  function draw(){
    const w=lines.width,h=lines.height;
    context.clearRect(0,0,w,h);
    if(!projection.length)return;
    const focus=selected();
    function line(i,highlight){
      const [p,q]=projection[i];
      context.globalAlpha=highlight ? 1 : (focus<0 ? .4 : .155);
      context.lineWidth=ratio*(highlight?2.6:1.15);
      context.strokeStyle=tone(links[i].result);
      context.beginPath();context.moveTo(...p);context.lineTo(...q);context.stroke();
      for(const point of [p,q]){
        context.fillStyle=tone(links[i].result);
        context.beginPath();context.arc(...point,(highlight?5:1.8)*ratio,0,2*Math.PI);context.fill();
        if(highlight){context.lineWidth=1.6*ratio;context.strokeStyle=dark()?'#131b25':'white';context.stroke();}
      }
    }
    for(let i=0;i<count;i++)if(i!==focus)line(i,false);
    if(focus>=0&&focus<count){
      const match=links[focus];
      context.globalAlpha=1;
      context.fillStyle=tone(match.result);
      [match.a,match.b].forEach(({id},i)=>{
        const {groups,cloud}=surfaces[i];
        for(const k of groups.get(id)||[]){
          const [x,y]=cameras[i].project([cloud[k],cloud[k+1],cloud[k+2]]);
          context.fillRect(x-ratio,y-ratio,2*ratio,2*ratio);
        }
      });
      line(focus,true);
    }
    context.globalAlpha=1;
  }
  const control=orbit([lines],{yaw:-.18,pitch:.82,zoom:1},({yaw,pitch,zoom,panX,panY})=>{
    const dims=size(lines);
    if(!dims)return;
    const [w,h]=dims;
    ratio=w/lines.clientWidth;size(maps);
    const scale=Math.min(w/11.3,h/15.6)*zoom;
    cameras=[.27,.74].map(y=>camera(w*(.5+panX),h*(.5+(y-.5)*zoom+panY),scale,[-.73,-.63,.78],yaw,pitch));
    const paint=colors();
    render(maps,[a,b].map((cloud,i)=>({cloud,cam:cameras[i],color:paint[i],radius:Math.max(1.42,scale*.024)})));
    projection=links.map(m=>[cameras[0].project(m.a.center),cameras[1].project(m.b.center)]);
    draw();
  },{tap(e){
    stop();
    const i=nearby(e);
    select(i===locked?-1:i);
  }});
  function nearby(e){
    const r=lines.getBoundingClientRect();
    const x=(e.clientX-r.left)*ratio,y=(e.clientY-r.top)*ratio;
    let best=-1,dist=(e.pointerType==='touch'?15:8)*ratio;
    for(let i=0;i<count&&i<projection.length;i++){
      const [[a,b],[c,d]]=projection[i],dx=c-a,dy=d-b;
      const u=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy));
      const residual=Math.hypot(x-a-u*dx,y-b-u*dy);
      if(residual<dist){dist=residual;best=i;}
    }
    return best;
  }
  function select(i){
    hover=-1;locked=i;draw();describe();
  }
  function stop(){
    cancelAnimationFrame(frame);frame=0;play.textContent=count===total?'Replay':'Play';
  }
  function reveal(n){
    count=n;seek.value=n;
    seek.setAttribute('aria-valuetext',n+' of '+total+' matches');
    $('links-clock').textContent=n+' / '+total;
    if(hover>=n||locked>=n)hover=locked=-1;
    describe();
    draw();
  }
  seek.max=total;
  scrub(seek,{start(){stop();hover=locked=-1;},move(n){reveal(n);stop();}});
  play.onclick=()=>{
    if(frame){stop();describe();draw();return;}
    if(count===total)reveal(0);
    select(-1);play.textContent='Pause';
    const initial=count,start=performance.now();
    function advance(t){
      const n=clamp(initial+Math.floor((t-start)/95),initial,total);
      if(n!==count)reveal(n);
      if(count===total){stop();describe();draw();}else frame=requestAnimationFrame(advance);
    }
    frame=requestAnimationFrame(advance);
  };
  lines.addEventListener('pointermove',e=>{
    if(e.buttons||e.pointerType==='touch'||locked>=0||frame)return;
    const i=nearby(e);
    if(i!==hover){hover=i;draw();describe();}
  });
  lines.addEventListener('pointerleave',()=>{hover=-1;draw();describe();});
  function step(delta){
    stop();
    const i=selected();
    if(count<total)reveal(total);
    select(i<0?(delta>0?0:total-1):(i+delta+total)%total);
  }
  $('prev-link').onclick=()=>step(-1);$('next-link').onclick=()=>step(1);
  $('match-reset').onclick=control.reset;
  lines.addEventListener('keydown',e=>{
    if(e.key==='['||e.key===']')step(e.key==='['?-1:1);
    if(e.key==='Escape')select(-1);
  });
  new IntersectionObserver(([e])=>{if(!e.isIntersecting)stop();}).observe(lines);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  $('pair-status').textContent='';
  seek.disabled=play.disabled=false;
  if(Number.isInteger(requested)&&requested>=0&&requested<total)locked=requested;
  reveal(total);control.draw();describe();
}
const observer=new IntersectionObserver(([entry])=>{
  if(!entry.isIntersecting)return;
  observer.disconnect();
  init().catch(err=>{console.error(err);$('pair-status').textContent='Could not load the pair. See the CT2 comparison in Evaluation.';});
},{rootMargin:'380px'});
observer.observe($('matching'));
