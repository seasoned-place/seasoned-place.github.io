import {bindViewport,defaultView,zoomAt} from './viewport.js';
// Orthographic viewing shared by the comparison, correspondence and stage figures.
// Point positions are never inferred from a screen image.
export const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(x,max));
export const dark=()=>document.documentElement.dataset.theme==='dark';
export const palette=['#5582b7','#d79455','#7f9f60','#c97673','#9774ae','#43a195','#a57d62','#77adc5','#bd809e','#939f48','#638d9d','#dfab5e','#8686bd','#b76950','#488b6b','#9ba7ac','#b29669','#648cc9','#67ad95','#b85b7e'];
export const ink=()=>dark()?'#e9edf1':'#26353f';
export const colors=()=>dark()?['#59b6e7','#f99b5b']:['#0072b2','#d55e00'];
export async function packed(path,scale=1000){
  const r=await fetch(path);
  if(!r.ok)throw Error(path);
  const data=new Int16Array(await r.arrayBuffer());
  if(!data.length||data.length%4)throw Error(path+' shape');
  const cloud=new Float32Array(data.length);
  for(let i=0;i<data.length;i+=4){
    for(let j=0;j<3;j++)cloud[i+j]=data[i+j]/scale;
    cloud[i+3]=data[i+3];
  }
  return cloud;
}
// CT1 stores four delta-coded Int16 streams, X/Y/Z (5 mm) and instance.
// Accumulate in Int16 so the signed wraparound also decodes large jumps.
export async function comparisonCloud(buffer){
  const header=new Uint8Array(buffer);
  if(header[0]===31&&header[1]===139){
    const decoded=new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
    buffer=await new Response(decoded).arrayBuffer();
  }
  if(!buffer.byteLength||buffer.byteLength%8)throw Error('Invalid CT1 cloud');
  const deltas=new Int16Array(buffer),points=new Float32Array(deltas.length);
  const count=deltas.length/4;
  for(let j=0;j<4;j++){
    let v=0;
    for(let i=0;i<count;i++){
      v=(v+deltas[j*count+i])<<16>>16;
      points[4*i+j]=j===3?v:v/200;
    }
  }
  return points;
}

export function size(canvas,limit=2){
  const ratio=Math.min(limit,Math.max(1.5,devicePixelRatio));
  const w=Math.round(canvas.clientWidth*ratio),h=Math.round(canvas.clientHeight*ratio);
  if(!w||!h)return null;
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  return [w,h];
}
// Camera coordinates in pixels. Larger z is closer.
export function camera(cx,cy,scale,center,yaw,pitch){
  const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.sin(pitch),b=Math.cos(pitch);
  const m=[c*scale,-s*scale,0,-s*a*scale,-c*a*scale,-b*scale,-s*b,-c*b,a];
  const [x,y,z]=center;
  const u=cx-m[0]*x-m[1]*y,v=cy-m[3]*x-m[4]*y-m[5]*z;
  const project=([i,j,k])=>[m[0]*i+m[1]*j+u,m[3]*i+m[4]*j+m[5]*k+v];
  return {m,u,v,project,scale};
}
function ramp(color){
  const c=parseInt(color.slice(1),16);
  const out=new Uint32Array(160);
  for(let i=0;i<out.length;i++){
    const channel=k=>Math.min(255,Math.round(((c>>k)&255)*(i/100)));
    out[i]=(255<<24)|(channel(0)<<16)|(channel(8)<<8)|channel(16);
  }
  return out;
}
const ramps=palette.map(ramp);
const scratch=new WeakMap();
// Rasterize circular footprints at subpixel centers. Rounding the center to
// integral pixels made whole clusters jump together on slow camera moves.
// Cache coverage, not positions, so changing the camera never resamples a map.
const kernels=new Map(),steps=16;
function footprints(width,radius){
  const key=width+'@'+Math.round(radius*32);
  if(kernels.has(key))return kernels.get(key);
  const r=Math.round(radius*32)/32,extent=Math.ceil(r+.5);
  const table=[];
  for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
    const offsets=[],coverage=[];
    for(let y=-extent;y<=extent;y++)for(let x=-extent;x<=extent;x++){
      const d=Math.hypot(x+.5-(i+.5)/steps,y+.5-(j+.5)/steps);
      const alpha=Math.round(255*clamp(r+.5-d));
      if(alpha){offsets.push(y*width+x);coverage.push(alpha);}
    }
    table.push({offsets:new Int32Array(offsets),coverage:new Uint8Array(coverage)});
  }
  if(kernels.size>=24)kernels.delete(kernels.keys().next().value);
  kernels.set(key,table);
  return table;
}
export function render(canvas,layers){
  const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d');
  let buffer=scratch.get(canvas);
  if(!buffer||buffer.pixels.width!==w||buffer.pixels.height!==h){
    const pixels=ctx.createImageData(w,h);
    buffer={pixels,rgba:new Uint32Array(pixels.data.buffer),z:new Float32Array(w*h)};
    scratch.set(canvas,buffer);
  }
  const {pixels,rgba,z}=buffer;
  rgba.fill(0);z.fill(-Infinity);
  const base=dark()?94:77;
  for(const {cloud,cam,color,radius=1.4,limit=cloud.length,light=1} of layers){
    const {m,u,v,lens}=cam,lut=color?ramp(color):null;
    const r=Math.ceil(radius+.5),table=footprints(w,radius);
    for(let j=0;j<limit;j+=4){
      const X=cloud[j],Y=cloud[j+1],Z=cloud[j+2];
      const d=m[6]*X+m[7]*Y+m[8]*Z;
      let fx=m[0]*X+m[1]*Y+m[2]*Z+u,fy=m[3]*X+m[4]*Y+m[5]*Z+v;
      if(lens){
        // A calibrated view can pull back continuously into the map view.
        const depth=lens.offset-lens.weight*d;
        if(depth<=0)continue;
        fx=lens.cx+lens.fx*fx/depth;
        fy=lens.cy+lens.fy*fy/depth;
      }
      const x=Math.floor(fx),y=Math.floor(fy);
      if(x<r||x>=w-r||y<r||y>=h-r)continue;
      const t=clamp(Math.round((base+Z*21+d*2)*light),45,150);
      const c=(lut||ramps[(cloud[j+3]*7)%ramps.length])[t];
      const offset=y*w+x;
      const {offsets,coverage}=table[((fy-y)*steps|0)*steps+((fx-x)*steps|0)];
      for(let k=0;k<offsets.length;k++){
        const a=offsets[k]+offset,alpha=coverage[k],prev=rgba[a],opacity=prev>>>24;
        if(alpha===255&&d>=z[a]){
          z[a]=d;rgba[a]=c;
        }else if(!opacity){
          z[a]=d;rgba[a]=(c&0xffffff)|(alpha<<24);
        }else if(opacity<255||d>z[a]){
          // A partial edge must not punch a hole in a surface behind it.
          const front=d>z[a],src=front?c:prev,dst=front?prev:c;
          const top=front?alpha:opacity,bottom=(front?opacity:alpha)*(1-top/255);
          const out=top+bottom,mix=top/out;
          if(front&&alpha>=128)z[a]=d;
          if(((src^dst)&0xffffff)===0){
            rgba[a]=(src&0xffffff)|(Math.round(out)<<24);
          }else{
            const rb=Math.round((src&255)*mix+(dst&255)*(1-mix));
            const g=Math.round(((src>>8)&255)*mix+((dst>>8)&255)*(1-mix));
            const b=Math.round(((src>>16)&255)*mix+((dst>>16)&255)*(1-mix));
            rgba[a]=rb|(g<<8)|(b<<16)|(Math.round(out)<<24);
          }
        }
      }
    }
  }
  ctx.putImageData(pixels,0,0);
}
export function orbit(controls,defaults,repaint,{explore,tap}={}){
  const state={...defaultView,...defaults};
  let frame=0;
  function draw(){
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;repaint(state);});
  }
  const reset=()=>{Object.assign(state,defaultView,defaults);draw();};
  const change=()=>{explore?.();draw();};
  function zoom(factor){zoomAt(state,state.zoom*factor);change();}
  for(const canvas of controls){
    bindViewport(canvas,state,{change,tap,rotate(x,y){
      state.yaw+=x*.009;
      state.pitch=clamp(state.pitch+y*.008,.08,1.56);
    }});
    canvas.addEventListener('keydown',e=>{
      if(e.defaultPrevented)return;
      const delta={ArrowUp:[0,.1],ArrowDown:[0,-.1],ArrowLeft:[-.13,0],ArrowRight:[.13,0]}[e.key];
      if(delta){
        e.preventDefault();state.yaw+=delta[0];state.pitch=clamp(state.pitch+delta[1],.08,1.56);change();
      }else if(e.key==='Home'){e.preventDefault();reset();}
    });
  }
  document.addEventListener('themechange',draw);
  new ResizeObserver(draw).observe(controls[0]);
  return {draw,reset,zoom,state};
}
