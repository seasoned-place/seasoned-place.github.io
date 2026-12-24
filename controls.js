// The native selects remain the data source for all the figure scripts.
// One listbox handles keyboard, pointer and touch input across the article.
const panel=document.createElement('div');
panel.className='option-panel';
panel.hidden=true;
panel.innerHTML='<input type="search" placeholder="Search" autocomplete="off" aria-label="Filter options"><div id="figure-options" role="listbox"></div>';
document.body.append(panel);
const search=panel.firstChild,list=panel.lastChild;
let active,items=[],cursor=-1;
function close(restore=false){
  if(!active)return;
  const {button}=active;
  button.setAttribute('aria-expanded','false');
  active=null;panel.hidden=true;
  search.setAttribute('aria-expanded','false');
  if(restore)button.focus({preventScroll:true});
}
function position(){
  if(!active)return;
  const r=active.button.getBoundingClientRect();
  const edge=12,top=Math.max(edge,document.querySelector('.site-header.revealed')?.getBoundingClientRect().bottom||0);
  const bottom=window.visualViewport?.height||innerHeight;
  if(!r.width||r.bottom<top||r.top>innerHeight)return close();
  const below=bottom-r.bottom-10,above=r.top-top-10;
  const up=below<Math.min(330,list.scrollHeight+62)&&above>below;
  panel.style.width=Math.min(innerWidth-2*edge,Math.max(r.width,search.hidden?204:312))+'px';
  panel.style.maxHeight=Math.max(90,Math.min(up?above:below,398))+'px';
  panel.style.left=Math.max(edge,Math.min(r.left,innerWidth-edge-panel.offsetWidth))+'px';
  panel.style.top=(up?r.top-panel.offsetHeight-6:r.bottom+6)+'px';
}
function point(i){
  items[cursor]?.classList.remove('pointed');
  cursor=i;
  const item=items[i];
  const focus=search.hidden||document.activeElement===list?list:search;
  if(!item){focus.removeAttribute('aria-activedescendant');return;}
  item.classList.add('pointed');
  focus.setAttribute('aria-activedescendant',item.id);
  const delta=item.offsetTop-list.scrollTop;
  if(delta<0)list.scrollTop=item.offsetTop;
  else if(delta+item.offsetHeight>list.clientHeight)list.scrollTop=item.offsetTop+item.offsetHeight-list.clientHeight;
}
function populate(){
  const {select}=active;
  const normalize=s=>s.toLowerCase().replace(/(day|week)\s*(\d+)/g,'$1 $2').replace(/[#·]/g,'');
  const terms=normalize(search.value).trim().split(/\s+/);
  let prev=null;
  const parts=[];
  items=[];
  for(const o of select.options){
    if(o.disabled||o.hidden)continue;
    const text=normalize(o.text);
    if(!terms.every(term=>text.includes(term)))continue;
    if(o.parentElement.tagName==='OPTGROUP'&&prev!==o.parentElement){
      prev=o.parentElement;
      const group=document.createElement('div');group.className='option-day';
      group.textContent=prev.label;parts.push(group);
    }
    const item=document.createElement('div');
    item.id='figure-option-'+o.index;item.setAttribute('role','option');
    item.setAttribute('aria-selected',String(o.selected));
    item.dataset.value=o.value;
    if(o.dataset.color){
      const dot=document.createElement('i');dot.style.background=o.dataset.color;item.append(dot);
    }
    item.append(o.text);
    items.push(item);parts.push(item);
  }
  if(!items.length){const none=document.createElement('p');none.textContent='No matches';parts.push(none);}
  list.replaceChildren(...parts);
  position();
  list.scrollTop=0;
  point(Math.max(0,items.findIndex(i=>i.getAttribute('aria-selected')==='true')));
}
function pick(item){
  if(!item||!active)return;
  const {select}=active;
  close(true);
  if(select.value!==item.dataset.value){
    select.value=item.dataset.value;
    select.dispatchEvent(new Event('input',{bubbles:true}));
    select.dispatchEvent(new Event('change',{bubbles:true}));
  }
}
function open(control){
  if(active===control)return close(true);
  close();
  active=control;
  const {button,select,label}=control;
  panel.hidden=false;
  button.setAttribute('aria-expanded','true');
  search.hidden=select.options.length<=12;
  search.value='';
  for(const target of [search,list])target.removeAttribute('aria-activedescendant');
  list.setAttribute('aria-label',label);list.tabIndex=-1;
  search.placeholder=select.id==='visit'?'Search day, week or event':select.id==='sp-day'?'Search day':'Search name or ID';
  populate();
  // Keep the software keyboard closed until the visitor taps Search.
  const target=search.hidden||matchMedia('(pointer: coarse)').matches?list:search;
  if(!search.hidden){
    search.setAttribute('role','combobox');
    search.setAttribute('aria-controls',list.id);
    search.setAttribute('aria-expanded','true');
  }
  target.focus({preventScroll:true});
  point(cursor);
}
search.oninput=populate;
list.onclick=e=>pick(e.target.closest('[role=option]'));
panel.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();return close(true);}
  if(e.key==='Tab'){close(true);return;}
  if(e.isComposing)return;
  if(e.key==='Enter'||(e.key===' '&&search.hidden)){e.preventDefault();return pick(items[cursor]);}
  if(!items.length)return;
  if(e.target===search&&['Home','End'].includes(e.key))return;
  const index={ArrowDown:cursor+1,ArrowUp:cursor-1,Home:0,End:items.length-1,PageDown:cursor+6,PageUp:cursor-6}[e.key];
  if(index!==undefined){e.preventDefault();point(Math.min(items.length-1,Math.max(0,index)));}
};
document.addEventListener('pointerdown',e=>{
  if(active&&!panel.contains(e.target)&&!active.button.contains(e.target))close();
},true);
document.addEventListener('focusin',e=>{
  if(active&&!panel.contains(e.target)&&!active.button.contains(e.target))close();
});
addEventListener('resize',position);addEventListener('scroll',position);
window.visualViewport?.addEventListener('resize',position);
export function enhanceSelect(select){
  const label=select.getAttribute('aria-label')||select.labels?.[0]?.firstChild?.textContent.trim()||'Selection';
  const button=document.createElement('button');
  button.type='button';button.className='pick-button';button.id=select.id+'-picker';
  button.setAttribute('aria-haspopup','listbox');button.setAttribute('aria-expanded','false');
  button.setAttribute('aria-controls',list.id);
  const name=document.createElement('span');
  button.append(name);
  select.after(button);
  const control={select,button,label};
  function sync(){
    name.textContent=select.selectedOptions[0]?.text||label;
    button.setAttribute('aria-label',label+' · '+name.textContent);
    button.disabled=select.disabled||!select.options.length;
    button.hidden=select.hidden;
    if(active===control){
      if(button.hidden||button.disabled)close();
      else populate();
    }
  }
  button.onclick=()=>open(control);
  button.onkeydown=e=>{
    if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();open(control);}
  };
  select.addEventListener('change',sync);
  select.addEventListener('choicesync',sync);
  new MutationObserver(sync).observe(select,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled','hidden','selected']});
  select.classList.add('pick-source');
  sync();
  return button;
}
for(const select of document.querySelectorAll('main select:not(.sp-stage select)'))enhanceSelect(select);
