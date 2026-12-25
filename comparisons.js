import {comparisonCloud,camera,orbit,size,render} from './cloud.js';
const $=id=>document.getElementById(id);
const caption=select=>select.selectedOptions[0].textContent;
function group(key,update){
  const buttons=[...document.querySelectorAll('[data-'+key+']')];
  const select=button=>{
    buttons.forEach(b=>b.setAttribute('aria-pressed',b===button));
    update(button.getAttribute('data-'+key));
  };
  buttons.forEach(b=>b.onclick=()=>select(b));
}
const dialog=$('enlarge');
function figure(path,label,note=''){
  const fig=document.createElement('figure');
  const button=document.createElement('button');
  button.setAttribute('aria-label','Enlarge '+label);
  const image=new Image();
  image.alt=label;image.loading='lazy';image.src='assets/comparisons/'+path+'.svg';
  button.append(image);
  const tag=document.createElement('figcaption');
  tag.textContent=label;
  if(note){
    const text=document.createElement('span');
    text.textContent=note;tag.append(text);
  }
  button.onclick=()=>{
    $('enlarge-label').textContent=[label,note].filter(Boolean).join(' · ');
    const large=dialog.querySelector('img');large.src=image.src;large.alt=image.alt;
    dialog.showModal();
  };
  fig.append(button,tag);
  return fig;
}

const gallery=$('map-examples'),methods=[
  ['gt','Ground truth'],['khronos','Khronos'],['react','REACT'],['ovo','OVO'],
  ['conceptgraphs','ConceptGraphs'],['glasses','Glasses'],['ours','Preseasoned-SLAM']
];
const scenes={
  office:{offset:0,title:'Office · Day 10 · Meeting',center:[-.63,-.65,.9],span:[11.6,9.4],yaw:.18,pitch:.94},
  conference:{offset:2,title:'Conference room · Week 02 · Full lab meeting',center:[.04,.12,1.32],span:[12.4,10.6],yaw:-.14,pitch:.72},
  scannet:{offset:4,title:'ScanNet++ · 791a5c253d',center:[3.4,2.45,1.38],span:[8.2,5.9],yaw:.18,pitch:.78},
  replica:{offset:6,title:'Replica · room0',center:[3,1.18,-.13],span:[8.6,6.8],yaw:-.15,pitch:.92}
};
const paper=$('paper-pair'),root='assets/comparisons/';
let scene,room,version=0,visible=false,ready=false,interactive=false;
function photo(key,column=0){
  return root+'ct1-'+key+'-'+(scene.offset+column)+'.jpg';
}
paper.querySelector('button').onclick=()=>paper.close();
paper.onclick=e=>{if(e.target===paper)paper.close();};
function enlarge(key,label){
  $('pair-heading').textContent=label+' · '+scene.title;
  const rows=key==='input'?['input']:['input',key];
  const boxes=rows.flatMap(row=>[0,1].map(col=>{
    const box=document.createElement('figure'),caption=document.createElement('figcaption');
    const img=new Image();
    const view=row==='input'?'RGB observation '+(col+1):col?'Point-cloud view':'Instance map';
    img.src=photo(row,col);img.alt=caption.textContent=view;
    box.append(img,caption);return box;
  }));
  paper.querySelector('.map-pair-images').replaceChildren(...boxes);
  paper.showModal();
}
const examples=[['input','RGB observation'],...methods].map(([key,label])=>{
  const box=document.createElement('figure'),caption=document.createElement('figcaption');
  const view=document.createElement('div'),btn=document.createElement('button');
  const img=new Image();img.loading='lazy';img.alt=label;img.draggable=false;
  const canvas=document.createElement('canvas');
  view.className='ct1-view';
  btn.textContent=label;
  btn.setAttribute('aria-label','Open the paper views for '+label);
  btn.onclick=()=>enlarge(key,label);
  caption.append(btn);
  view.append(img);box.append(view,caption);gallery.append(box);
  if(key==='input'){
    img.onclick=btn.onclick;
  }else{
    canvas.tabIndex=0;
    canvas.setAttribute('aria-label',label+'. Drag or use arrow keys to rotate all maps. Click then scroll to zoom, or use plus and minus. Escape stops wheel zoom. Right-drag or use Shift and the arrow keys to pan. Home restores the paper views. Enter enlarges this figure.');
    view.append(canvas);
    canvas.addEventListener('keydown',e=>{
      if(e.key==='Home')reset();
      if(e.key==='Enter'){
        e.preventDefault();
        enlarge(key,label);
      }
    });
  }
  return {key,canvas,img};
});
const panel=examples.slice(1);
const defaults={yaw:.18,pitch:.94,zoom:1};
const control=orbit(panel.map(view=>view.canvas),defaults,({yaw,pitch,zoom,panX,panY})=>{
  if(!ready||!interactive)return;
  for(const {canvas,cloud} of panel){
    const dims=size(canvas);
    if(!dims)continue;
    const [w,h]=dims;
    const scale=zoom*Math.min(w/scene.span[0],h/scene.span[1]);
    const cam=camera(w*(.5+panX),h*(.5+.01*zoom+panY),scale,scene.center,yaw,pitch);
    // Replica's floor is about 1.5 m below the origin used by the other scenes.
    render(canvas,[{cloud,cam,radius:Math.max(1.45,.028*scale),light:room==='replica'?1.3:1}]);
  }
},{explore,tap(e){
  if(e.pointerType==='mouse')return;
  const item=panel.find(({canvas})=>canvas===e.currentTarget);
  if(item)enlarge(item.key,item.img.alt);
}});
function sync(){
  gallery.classList.toggle('rotating',interactive&&ready);
  $('maps-reset').disabled=!interactive;
  $('ct1-caption').textContent=interactive&&!ready?'Loading the 3D maps…':'';
}
function explore(){
  if(interactive)return;
  interactive=true;sync();
}
function reset(){
  interactive=false;control.reset();sync();
}
$('maps-reset').onclick=reset;
$('maps-in').onclick=()=>control.zoom(1.2);
$('maps-out').onclick=()=>control.zoom(1/1.2);
async function loadMaps(){
  const ticket=++version;
  gallery.setAttribute('aria-busy','true');
  try{
    const clouds=await Promise.all(panel.map(async({key})=>{
      const result=await fetch(root+room+'-'+key+'.bin');
      if(!result.ok)throw Error('Map unavailable');
      return comparisonCloud(await result.arrayBuffer());
    }));
    if(ticket!==version)return;
    panel.forEach((item,i)=>item.cloud=clouds[i]);
    ready=true;sync();control.draw();
  }catch{
    if(ticket!==version)return;
    reset();
    $('ct1-caption').textContent='The 3D preview is unavailable. Select a caption to inspect the original paper views.';
  }finally{
    if(ticket===version)gallery.setAttribute('aria-busy','false');
  }
}
function maps(key){
  room=key;scene=scenes[room];ready=false;
  Object.assign(defaults,{yaw:scene.yaw,pitch:scene.pitch});
  for(const button of document.querySelectorAll('[data-map-room]')){
    button.setAttribute('aria-pressed',button.dataset.mapRoom===room);
  }
  $('map-source').textContent=scene.title+' · Figs. '+(scene.offset<4?'25–26':'27–28');
  for(const item of examples)item.img.src=photo(item.key);
  reset();
  if(visible)loadMaps();
}
// A single selection controls the chart and the corresponding paper figures.
for(const b of document.querySelectorAll('[data-result]')){
  b.addEventListener('click',()=>maps(b.dataset.result));
}
for(const b of document.querySelectorAll('[data-map-room]')){
  b.onclick=()=>document.querySelector('[data-result="'+b.dataset.mapRoom+'"]').click();
}
maps('office');
const watcher=new IntersectionObserver(entries=>{
  if(!entries[0].isIntersecting)return;
  visible=true;watcher.disconnect();loadMaps();
},{rootMargin:'420px'});
watcher.observe(gallery);

// Single example from Appendix CT2 outcomes. Submitted, true, false, unscored, missed, F1.
const counts={
  scenediff:[4,0,4,0,131,'0.000'],khronos:[331,28,3,300,103,'0.346'],
  react:[8,3,4,1,128,'0.043'],glasses:[124,34,38,52,97,'0.335'],
  living:[157,14,99,44,117,'0.115'],ours:[128,74,7,47,57,'0.698']
};
const matcher=$('ct2-method');
let mode=0;
function links(){
  const current=matcher.value;
  const panels=[[current,caption(matcher)],['ours','Preseasoned-SLAM']];
  const label=['submitted','correct','incorrect'][mode];
  $('match-examples').replaceChildren(...panels.map(([k,name])=>{
    const row=counts[k];
    return figure('ct2-'+k+'-'+mode,name,row[mode]+' '+label+' · F1 '+row[5]);
  }));
  const a=counts[current],b=counts.ours;
  $('ct2-source').textContent=current==='living'
    ? 'Living Scenes matches objects on the same two maps as Preseasoned-SLAM. Only the matcher changes.'
    : current==='scenediff'
    ? 'SceneDiff compares the two RGB-D sequences directly and reports only changed objects. Preseasoned-SLAM builds a full object map for each visit.'
    : caption(matcher)+' and Preseasoned-SLAM each build their own maps before matching. The same visits can therefore produce different object shapes and boundaries.';
  $('match-finding').textContent=caption(matcher)+' missed '+a[4]+' matches and submitted '+a[3]+' unscored links. Preseasoned-SLAM missed '+b[4]+' and submitted '+b[3]+' unscored links.';
}
group('links',v=>{mode=+v;links();});
matcher.onchange=links;
links();

function chart(el,rows,column,unit,emphasize){
  el.replaceChildren();
  el.setAttribute('role','list');
  for(const row of rows){
    const label=row[0].split(' (')[0];
    const item=document.createElement('div');
    const percent=unit==='%';
    const value=row[column];
    item.className='bar-row'+(label===emphasize?' ours':'');
    item.setAttribute('role','listitem');
    item.innerHTML='<span>'+label+'</span><div class="bar-track" aria-hidden="true"><div class="bar-fill"></div></div><span class="bar-value">'+(value===null?'—':value+unit)+'</span>';
    item.querySelector('.bar-fill').style.width=(value===null?0:Number(value)*(percent?1:100))+'%';
    el.append(item);
  }
}
const scores=await fetch('assets/task-results.json').then(res=>res.json()).catch(()=>null);
if(scores){
  let place=0;
  const metric=$('match-metric');
  function matches(){
    const col=Number(metric.value),rows=scores.ct2[place],unit=col>=4?'%':'';
    $('match-label').textContent=caption(metric)+' · Preseasoned-SLAM';
    $('match-score').textContent=rows.at(-1)[col]+unit;
    const tolerance=col===8?10:20;
    $('match-about').textContent=col>=8?'Objects correctly matched with motion errors within '+tolerance+' cm and '+tolerance+'°, among objects present in both visits.':
      col>=4?'Accuracy of the predicted change type for '+['added objects.','removed objects.','moved objects.','all changed objects.'][col-4]:
      ['','The fraction of scored links that match the correct object.','The fraction of ground-truth links that were recovered.','Matching F1 balances precision and recall across visits.'][col];
    $('match-scope').textContent=(place?'Conference room':'Office')+' · offline SLAM maps';
    chart($('ct2-chart'),rows,col,unit,'Preseasoned-SLAM');
  }
  group('match-room',value=>{place=+value;matches();});
  metric.onchange=matches;
  matches();

}else{
  $('ct2-chart').textContent='See the manuscript for the full comparison.';
}
