import {objectViewer} from './geometry.js';

// Start with a mix of object types. The rest of each collection follows catalog ID order.
const featured={
  office:[69,48,80,8,65,52,1,124,173,60,49,144,41,47,64,237,21,7,66,174],
  conference:[79,1,73,57,81,21,49,72,82,45,59,15,46,27,47,68]
};
// Presentation choices only. All annotated instances stay available for
// picking in the RGB pair and tracking in the visit explorer.
const omitted={
  office:new Set([5,6,43,55,56,67,129,130,131,132,133,134,151,160,170,184,227,233,242]),
  conference:new Set([2,3,4,5,6,7,8,9,10,11,12,13,14,16,17,18,19,20,22,23,24,25,26,28,29,32,33,36,37,38,39,40,41,42,52,56,63,65,69,74,76,78])
};
export function inGallery(room,id){
  const shape=room.library[id]?.shape;
  return (shape==='mesh'||shape==='fitted')&&!omitted[room.place].has(+id)&&
    !(room.place==='conference'&&id>=83);
}
const labels={scan:'Mesh color',material:'Model color',rgbd:'RGB-D color',geometry:'Geometry only'};
const $=id=>document.getElementById(id);

export function instanceLibrary(onSelect){
  const grid=$('library-grid'),search=$('library-search'),canvas=$('object-preview');
  const viewer=objectViewer(canvas);
  $('object-reset').onclick=viewer.reset;
  $('object-in').onclick=()=>viewer.zoom(.2);
  $('object-out').onclick=()=>viewer.zoom(-.2);
  const modes=[...document.querySelectorAll('[data-mesh-mode]')];
  for(const b of modes)b.onclick=()=>{
    for(const option of modes)option.setAttribute('aria-pressed',option===b);
    viewer.setGeometry(b.dataset.meshMode==='geometry');
  };
  let data,selected,buttons=[],active,pending=0;
  // The gallery is long. Load only rows in or just outside its own viewport.
  const previews=new IntersectionObserver(entries=>{
    for(const {isIntersecting,target} of entries){
      if(!isIntersecting)continue;
      target.src=target.dataset.src;
      previews.unobserve(target);
    }
  },{root:grid,rootMargin:'175px 0px'});
  const name=i=>data.names[i]+' #'+i;
  function reveal(item){
    if(!item||!grid.clientHeight)return;
    const top=item.offsetTop-grid.scrollTop;
    if(top<0)grid.scrollTop+=top;
    else if(top+item.offsetHeight>grid.clientHeight)grid.scrollTop+=top+item.offsetHeight-grid.clientHeight;
  }
  function tabStop(button){
    if(active)active.tabIndex=-1;
    active=button;
    if(active)active.tabIndex=0;
  }
  function filter(){
    const q=search.value.trim().toLowerCase();
    const items=buttons.filter(b=>!q||(/^#?\d+$/.test(q)
      ? +b.value===+q.replace('#','') : b.title.toLowerCase().includes(q)));
    previews.disconnect();
    grid.replaceChildren(...items);
    for(const b of items)if(!b.firstChild.src)previews.observe(b.firstChild);
    grid.scrollTop=0;
    if(!items.length){
      const message=document.createElement('p');
      message.setAttribute('role','status');
      message.textContent='No objects found. Try another name or ID.';
      grid.append(message);
    }
    tabStop(items.includes(selected)?selected:items[0]);
  }
  search.oninput=filter;
  search.onkeydown=e=>{
    if(!active)return;
    if(e.key==='Enter'){e.preventDefault();active.click();}
    if(e.key==='ArrowDown'){e.preventDefault();active.focus();}
  };
  grid.onclick=e=>{
    const button=e.target.closest('button');
    if(button)onSelect(+button.value);
  };
  grid.onkeydown=e=>{
    const items=[...grid.children],i=items.indexOf(e.target);
    if(i<0)return;
    const cols=getComputedStyle(grid).gridTemplateColumns.split(' ').length;
    const j={ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-cols,ArrowDown:i+cols,Home:0,End:items.length-1}[e.key];
    if(j===undefined)return;
    e.preventDefault();
    if(items[j]){
      tabStop(items[j]);
      active.focus({preventScroll:true});
      reveal(active);
    }
  };
  new ResizeObserver(()=>reveal(active)).observe(grid);
  return {
    loading(){
      pending++;
      search.disabled=true;
      grid.inert=true;
      previews.disconnect();
      $('object-feedback').textContent='Loading room…';
    },
    populate(room){
      data=room;
      const ids=new Set([...featured[data.place],...Object.keys(data.catalog).map(Number)]);
      buttons=[...ids].filter(i=>data.catalog[i]&&inGallery(data,i)).map(i=>{
        const b=document.createElement('button');
        b.type='button';b.value=i;b.title=name(i);b.tabIndex=-1;
        b.setAttribute('aria-label',name(i));
        b.setAttribute('aria-pressed','false');
        const img=new Image(228,178);
        img.alt='';img.loading='lazy';img.decoding='async';
        img.dataset.src='assets/library/'+data.place+'/'+i+'.webp';
        const label=document.createElement('span'),number=document.createElement('small');
        label.textContent=data.names[i];number.textContent='#'+i;
        b.append(img,label,number);
        return b;
      });
      grid.inert=false;
      search.disabled=false;
      search.value='';
      filter();
    },
    async select(id,index){
      const token=++pending;
      selected?.setAttribute('aria-pressed','false');
      selected=buttons.find(b=>+b.value===id);
      selected.setAttribute('aria-pressed','true');
      if(!grid.contains(selected)){search.value='';filter();}
      tabStop(selected);
      reveal(selected);
      const visits=data.sessions.reduce((n,s)=>n+Number(Boolean(s.objects[id])),0);
      const info=data.library[id];
      $('selected-name').textContent=name(id);
      $('selected-meta').textContent=visits+(visits===1?' visit':' visits');
      canvas.setAttribute('aria-label',name(id)+'. Drag or use arrow keys to rotate. Click then scroll to zoom, or use plus and minus. Escape stops wheel zoom. Right-drag or use Shift and the arrow keys to pan. Home resets the view.');
      const feedback=$('object-feedback');
      feedback.textContent='Loading mesh…';
      const ready=await viewer.select(data,id,index,info).catch(()=>false);
      if(pending!==token)return;
      feedback.textContent=ready?'':'Showing the room mesh';
      if(!ready)return;
      const photos=ready==='texture'&&info.photoCoverage;
      $('selected-meta').textContent+=' · '+(photos?'Photo color':labels[info.color]);
    }
  };
}
