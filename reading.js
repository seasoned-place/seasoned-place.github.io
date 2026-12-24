const chapters=document.querySelectorAll('.system-group');
const controls=[];
const target=()=>document.getElementById(location.hash.slice(1));

for(const chapter of chapters){
  const panels=Array.from(chapter.querySelectorAll('[data-view]'));
  if(panels.length<2)continue;
  const selector=document.createElement('div');
  selector.className='figure-picker';
  selector.setAttribute('role','tablist');
  selector.setAttribute('aria-label',chapter.querySelector('h2,h3').textContent+' figures');
  const heading=chapter.querySelector('.room-chooser, .part-heading')||chapter.querySelector('.section-heading');
  heading.after(selector);
  let active=panels.find(p=>p.contains(target()))||panels[0];
  chapter.classList.add('tabbed');
  function select(panel){
    if(panel)active=panel;
    panels.forEach((p,i)=>{
      const button=selector.children[i];
      p.hidden=p!==active;
      button.setAttribute('aria-selected',String(p===active));
      button.tabIndex=p===active?0:-1;
      p.setAttribute('role','tabpanel');
      p.setAttribute('aria-labelledby',button.id);
    });
  }
  for(const panel of panels){
    const option=document.createElement('button');
    option.id=panel.id+'-view-tab';
    option.setAttribute('role','tab');
    option.textContent=panel.dataset.view;
    option.setAttribute('aria-controls',panel.id);
    option.onclick=()=>{
      select(panel);
      history.replaceState(history.state,'','#'+panel.id);
    };
    selector.append(option);
  }
  select();
  controls.push({select,panels});
}
addEventListener('hashchange',()=>{
  const item=target();
  if(!item)return;
  const more=item.closest('details');
  if(more)more.open=true;
  for(const {panels,select} of controls){
    const panel=panels.find(p=>p.contains(item));
    if(panel?.hidden){select(panel);requestAnimationFrame(()=>item.scrollIntoView());}
  }
});

const expanded=target()?.closest('details');
if(expanded)expanded.open=true;

// Both paper diagrams open in the same accessible viewer.
const diagram=document.getElementById('enlarge');
if(diagram){
  diagram.onclick=e=>{if(e.target===diagram)diagram.close();};
  diagram.addEventListener('close',()=>diagram.classList.remove('pipeline-detail','system-detail'));
  for(const zoom of document.querySelectorAll('[data-zoom]')){
    zoom.onclick=()=>{
      const image=zoom.querySelector('img'),full=diagram.querySelector('img');
      document.getElementById('enlarge-label').textContent=zoom.dataset.zoom;
      full.src=image.src;
      full.alt=image.alt;
      diagram.classList.toggle('pipeline-detail',zoom.classList.contains('pipeline-image'));
      diagram.classList.toggle('system-detail',zoom.classList.contains('system-figure'));
      diagram.showModal();
      full.parentElement.scrollTo(0,0);
    };
  }
}
