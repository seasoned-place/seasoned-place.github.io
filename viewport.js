// View offsets are fractions of the CSS viewport. Apply them during projection,
// so a click, a 3D point and its annotation always share one coordinate system.
const clamp=(x,low,high)=>Math.max(low,Math.min(high,x));
export const defaultView=Object.freeze({zoom:1,panX:0,panY:0});

function pan(state,x,y){
  const limit=.3+.4*state.zoom;
  state.panX=clamp(x,-limit,limit);
  state.panY=clamp(y,-limit,limit);
}

// x and y are relative to the center. Preserve the point under the cursor.
export function zoomAt(state,desired,x=0,y=0,minZoom=.6){
  const next=clamp(desired,minZoom,5);
  if(next===state.zoom)return false;
  const ratio=next/state.zoom;
  state.zoom=next;
  pan(state,x+(state.panX-x)*ratio,y+(state.panY-y)*ratio);
  return true;
}

export function bindViewport(canvas,state,{
  change,rotate,tap,enabled=()=>true,bounds=()=>canvas.getBoundingClientRect(),minZoom=.6
}){
  let drag=null;
  function wheel(e){
    if(!enabled(e)||e.ctrlKey||e.metaKey||!e.deltaY||!e.cancelable)return;
    const box=bounds();
    if(!box.width||!box.height)return;
    const unit=e.deltaMode===1?16:e.deltaMode===2?box.height:1;
    const factor=Math.exp(-.002*clamp(e.deltaY*unit,-300,300));
    if(!zoomAt(state,state.zoom*factor,(e.clientX-box.left)/box.width-.5,
        (e.clientY-box.top)/box.height-.5,minZoom))return;
    e.preventDefault();
    change();
  }
  // Keep normal page scrolling until a deliberate click inside this viewer.
  function enableWheel(){
    canvas.focus({preventScroll:true});
    canvas.dataset.wheelZoom='';
    canvas.addEventListener('wheel',wheel,{passive:false});
    window.addEventListener('blur',releaseWheel);
  }
  function releaseWheel(){
    delete canvas.dataset.wheelZoom;
    canvas.removeEventListener('wheel',wheel);
    window.removeEventListener('blur',releaseWheel);
  }
  canvas.addEventListener('pointerleave',releaseWheel);
  canvas.addEventListener('blur',releaseWheel);
  canvas.addEventListener('contextmenu',e=>{
    if(drag?.pan||enabled(e))e.preventDefault();
  });
  canvas.addEventListener('pointerdown',e=>{
    if(drag||!e.isPrimary||!enabled(e))return;
    const pan=e.button===2||(e.ctrlKey&&e.pointerType==='mouse'&&e.button===0);
    if(!pan&&(e.button!==0||!rotate))return;
    if(pan){
      e.preventDefault();
      canvas.dataset.panning='';
    }
    canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,pan,x:e.clientX,y:e.clientY,moved:false};
  });
  function move(e){
    if(!drag||drag.id!==e.pointerId)return;
    const x=e.clientX-drag.x,y=e.clientY-drag.y;
    if(!x&&!y)return;
    if(!drag.pan&&!drag.moved&&Math.hypot(x,y)<5)return;
    if(drag.pan){
      const box=bounds();
      if(!box.width||!box.height)return;
      pan(state,state.panX+x/box.width,state.panY+y/box.height);
    }else rotate(x,y);
    drag.x=e.clientX;drag.y=e.clientY;drag.moved=true;
    change();
  }
  function cancel(e){
    if(!drag||drag.id!==e.pointerId)return;
    drag=null;
    delete canvas.dataset.panning;
  }
  canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    move(e);
    const select=!drag.pan&&!drag.moved&&e.button===0;
    cancel(e);
    if(select){
      if(e.pointerType==='mouse')enableWheel();
      tap?.(e);
    }
  });
  for(const type of ['pointercancel','lostpointercapture'])canvas.addEventListener(type,cancel);
  canvas.addEventListener('keydown',e=>{
    if(e.target!==canvas||e.ctrlKey||e.metaKey||e.altKey||!enabled(e))return;
    if(e.key==='Escape'){releaseWheel();return;}
    const offset={ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]}[e.key];
    if(e.shiftKey&&offset)pan(state,state.panX+offset[0],state.panY+offset[1]);
    else if(['+','=','-'].includes(e.key))zoomAt(state,state.zoom*(e.key==='-'?1/1.2:1.2),0,0,minZoom);
    else return;
    e.preventDefault();
    change();
  });
}
