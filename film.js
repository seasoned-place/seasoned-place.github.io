import {scrub} from './scrub.js';

const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const labels={
  office:'Office · Day 08 · Experiment',
  conference:'Conference room · Week 05 · Full lab meeting'
};
const films=[...document.querySelectorAll('video.paper-film')];
const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const icon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';

// The static host may return a full 200 response even for a Range request.
// Load each short clip once near the viewport. A blob URL gives the media
// decoder random access on that host, including native fullscreen seeking.
function setup(video){
  const chooser=video.closest('.mapping-film');
  const controls=document.createElement('div');
  controls.className='transport film-controls';
  const name=chooser?'SLAM video':'Overview';
  controls.innerHTML='<button class="run" type="button" disabled>Play</button><input type="range" min="0" max="1" step="0.01" value="0" disabled aria-label="'+name+' playback position"><output>0:00</output>'+
    (chooser?'':'<button class="film-icon sound" type="button"></button>')+
    '<button class="film-icon expand" type="button" aria-label="Full screen" title="Full screen">'+icon('M8 4H4v4m12-4h4v4M4 16v4h4m12-4v4h-4')+'</button>';
  video.after(controls);
  const run=controls.querySelector('.run'),seek=controls.querySelector('input');
  const clock=controls.querySelector('output'),sound=controls.querySelector('.sound'),expand=controls.querySelector('.expand');
  let src=video.getAttribute('src'),url,request,visible=false,auto=!reduce.matches,dragging=false,resume=false,target=null;
  video.controls=false;
  function sync(){
    const t=target??video.currentTime;
    if(!dragging&&target===null)seek.value=t;
    if(!run.disabled)run.textContent=video.ended?'Replay':video.paused?'Play':'Pause';
    clock.textContent=time(t)+(video.duration>0?' / '+time(video.duration):'');
    seek.setAttribute('aria-valuetext',clock.textContent);
  }
  function update(){
    if(document.hidden||!visible){
      if(!video.paused)video.pause();
    }else if(auto&&video.muted&&!dragging&&target===null&&video.paused&&!video.ended&&!run.disabled){
      video.play().catch(()=>{});
    }
  }
  function fail(){
    run.disabled=false;
    seek.disabled=true;
    run.textContent='Retry';
    clock.textContent='Video unavailable';
  }
  async function load(path){
    src=path;
    request?.abort();
    const controller=request=new AbortController();
    target=null;dragging=resume=false;
    video.pause();
    video.removeAttribute('src');
    video.load();
    if(url)URL.revokeObjectURL(url);
    url=null;
    run.disabled=seek.disabled=true;
    seek.value=0;
    run.textContent='Loading';
    clock.textContent='0:00';
    try{
      const response=await fetch(path,{signal:controller.signal});
      if(!response.ok)throw Error(path);
      const bytes=await response.blob();
      if(controller!==request)return;
      url=URL.createObjectURL(bytes.type.startsWith('video/')?bytes:new Blob([bytes],{type:'video/mp4'}));
      video.preload='auto';
      video.src=url;
      video.load();
    }catch{if(controller===request)fail();}
  }
  video.addEventListener('loadedmetadata',()=>{
    if(video.currentSrc!==url||!Number.isFinite(video.duration))return;
    seek.max=video.duration;
    seek.disabled=run.disabled=false;
    sync();update();
  });
  video.addEventListener('error',()=>{if(url&&video.currentSrc===url)fail();});
  video.addEventListener('play',()=>{
    for(const other of films)if(other!==video&&!other.paused)other.pause();
    sync();
  });
  for(const type of ['timeupdate','ended','pause'])video.addEventListener(type,sync);
  // Do not continually cancel an unfinished decode. Show the most recent
  // requested frame next, then resume only if playing before the drag.
  function settle(){
    if(target===null||video.seeking)return;
    if(Math.abs(video.currentTime-target)>.004){
      video.currentTime=target;
      return;
    }
    if(dragging)return;
    target=null;
    sync();
    if(resume&&visible&&!document.hidden&&!video.ended)video.play().catch(sync);
    resume=false;
  }
  video.addEventListener('seeked',settle);
  scrub(seek,{
    start(){
      if(target===null)resume=!video.paused;
      dragging=true;
      video.pause();
    },
    move(value){
      // A looping MP4 at the duration wraps straight back to frame zero.
      target=Math.min(value,video.duration-(video.loop?1/60:0));
      sync();settle();
    },
    finish(){dragging=false;settle();}
  });
  run.onclick=()=>{
    if(seek.disabled){load(src);return;}
    auto=video.paused;
    if(video.paused)video.play().catch(sync);
    else video.pause();
  };
  video.onclick=()=>{if(!video.controls)run.click();};
  if(sound){
    function volume(){
      const label=video.muted?'Unmute narration':'Mute narration';
      sound.setAttribute('aria-label',label);sound.title=label;
      sound.innerHTML=icon('M3 9v6h4l5 4V5L7 9H3Z '+(video.muted?'M16 10l5 5m0-5-5 5':'M16 9q3 3 0 6m3-9q6 6 0 12'));
    }
    sound.onclick=()=>video.muted=!video.muted;
    video.addEventListener('volumechange',volume);
    volume();
  }
  document.addEventListener('fullscreenchange',()=>{video.controls=document.fullscreenElement===video;});
  if(document.fullscreenEnabled&&video.requestFullscreen){
    expand.onclick=()=>video.requestFullscreen().catch(()=>{video.controls=true;});
  }else if(video.webkitEnterFullscreen)expand.onclick=()=>video.webkitEnterFullscreen();
  else expand.remove();
  const near=new IntersectionObserver(([entry])=>{
    if(!entry.isIntersecting)return;
    near.disconnect();if(!request)load(src);
  },{rootMargin:'520px'});
  near.observe(video);
  new IntersectionObserver(([entry])=>{
    visible=entry.intersectionRatio>=.35;update();
  },{threshold:[0,.35]}).observe(video);
  document.addEventListener('visibilitychange',update);
  reduce.addEventListener('change',()=>{if(reduce.matches){auto=false;video.pause();}});
  if(!chooser)return;
  const buttons=chooser.querySelectorAll('[data-film]');
  for(const button of buttons)button.onclick=()=>{
    if(button.getAttribute('aria-pressed')==='true')return;
    for(const b of buttons)b.setAttribute('aria-pressed',String(b===button));
    const room=button.dataset.film;
    chooser.querySelector('#movie-source').textContent=labels[room];
    video.poster='assets/film/'+room+'.webp?v=2';
    auto=!reduce.matches;
    load('assets/film/'+room+'.mp4?v=2');
  };
}
films.forEach(setup);
