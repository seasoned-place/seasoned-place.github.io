// All playback timelines keep their native range and keyboard semantics.
// A pointer drag owns the playhead until release, even outside the track.
export function scrub(range,{start=()=>{},move,finish=()=>{}}){
  let pointer=null,rect;
  range.style.touchAction='none';
  const update=e=>{
    const x=Math.max(0,Math.min(1,(e.clientX-rect.left-8)/Math.max(1,rect.width-16)));
    const previous=range.value;
    range.value=Number(range.min)+x*(Number(range.max)-Number(range.min));
    if(range.value!==previous||e.type==='pointerdown')move(range.valueAsNumber);
  };
  range.addEventListener('pointerdown',e=>{
    if(range.disabled||!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    // Capture the track before a Pause/Play label or a clock changes width.
    rect=range.getBoundingClientRect();
    if(e.pointerType!=='touch')range.focus({preventScroll:true});
    pointer=e.pointerId;
    range.dataset.scrubbing='';
    range.setPointerCapture(pointer);
    start();
    update(e);
  });
  range.addEventListener('pointermove',e=>{if(pointer===e.pointerId)update(e);});
  function end(e){
    if(e.pointerId!==pointer)return;
    if(e.type==='pointerup')update(e);
    pointer=null;
    delete range.dataset.scrubbing;
    finish(range.valueAsNumber);
  }
  for(const type of ['pointerup','pointercancel','lostpointercapture'])range.addEventListener(type,end);
  range.addEventListener('input',()=>{
    if(pointer!==null)return;
    start();
    move(range.valueAsNumber);
    finish(range.valueAsNumber);
  });
}
