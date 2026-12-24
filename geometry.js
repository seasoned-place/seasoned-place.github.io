import {bindViewport,defaultView,zoomAt} from './viewport.js';
import {prepare, frameMatrix, Room} from './opening/room.js';

export async function read(path, binary=false){
  const r=await fetch(path);
  if(!r.ok)throw Error(path+' '+r.status);
  return binary?r.arrayBuffer():r.json();
}

function floor(){
  // The conference room floor is a visual reference, outside the instance catalog.
  const buffer=new ArrayBuffer(48), view=new DataView(buffer);
  [[-3966,-4294],[3966,-4294],[3966,4294],[-3966,4294]].forEach(([x,y],i)=>{
    view.setInt16(i*9,x,true);
    view.setInt16(i*9+2,y,true);
    view.setInt8(i*9+8,127);
  });
  new Uint16Array(buffer,36).set([0,1,2,0,2,3]);
  return [{meshes:[[0,0,6]],indexOffset:36},buffer];
}

async function historyMesh(prefix){
  const data=await read(prefix+'.bin',true);
  const bytes=new Uint8Array(data);
  if(bytes[0]!==31||bytes[1]!==139)return data;
  const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

export async function roomData(place){
  const prefix='assets/history/'+place;
  const office=place==='office';
  const [data,extra,[base,buffer]]=await Promise.all([
    read(prefix+'.json'),historyMesh(prefix),
    office?Promise.all([read('opening/office.json'),read('opening/office.bin',true)]):floor()
  ]);
  if(office)data.sessions.forEach((s,i)=>{
    if(s.source!==base.sessions[i].source)throw Error('Inconsistent capture order');
    Object.assign(s.objects,base.sessions[i].objects);
  });
  // Two packed streams, each with 9-byte vertices and aligned 16-bit local indices.
  const baseCount=Math.floor(base.indexOffset/9);
  let vertex=baseCount, index=(buffer.byteLength-base.indexOffset)/2;
  data.meshes=base.meshes;
  for(const [n,k] of data.parts){
    data.meshes.push([vertex,index,k]);
    vertex+=n;
    index+=k;
  }
  data.indexOffset=vertex*9+vertex%2;
  const packed=new Uint8Array(data.indexOffset+2*index);
  const extraLength=(vertex-baseCount)*9;
  packed.set(new Uint8Array(buffer,0,baseCount*9));
  packed.set(new Uint8Array(extra,0,extraLength),baseCount*9);
  packed.set(new Uint8Array(buffer,base.indexOffset),data.indexOffset);
  packed.set(new Uint8Array(extra,extraLength+extraLength%2),data.indexOffset+buffer.byteLength-base.indexOffset);
  data.vertices=new DataView(packed.buffer);
  data.indices=new Uint16Array(packed.buffer,data.indexOffset);
  data.place=place;
  data.names={};
  data.overhead=new Set();
  for(const [id,[name]] of Object.entries(data.catalog)){
    data.names[id]=name;
    if(/ceiling/i.test(name))data.overhead.add(+id);
  }
  return prepare(data);
}

const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function vertex(data,index){
  return [0,2,4].map(j=>data.vertices.getInt16(9*index+j,true)*.001);
}
function world(point,pose){
  const [x,y,z]=point,[,a,b,c,i,j,k,w]=pose;
  const u=2*(j*z-k*y),v=2*(k*x-i*z),r=2*(i*y-j*x);
  return [a+x+w*u+j*r-k*v,b+y+w*v+k*u-i*r,c+z+w*r+i*v-j*u];
}
function meshInfo(data,index){
  const [start,offset,count]=data.meshes[index];
  const length=(data.meshes[index+1]?.[0]??Math.floor(data.indexOffset/9))-start;
  const points=Array.from({length},(_,k)=>vertex(data,start+k));
  const center=[0,1,2].map(j=>{
    let a=Infinity,b=-Infinity;
    for(const p of points){a=Math.min(a,p[j]);b=Math.max(b,p[j]);}
    return (a+b)/2;
  });
  let radius=0;
  for(const p of points){
    for(let j=0;j<3;j++)p[j]-=center[j];
    radius=Math.max(radius,Math.hypot(...p));
  }
  return {index,points,center,radius,triangles:data.indices.subarray(offset,offset+count)};
}
export function viewControls(canvas,draw,defaults,onTap){
  const state={};
  let queued=false;
  function request(){
    if(!queued)requestAnimationFrame(()=>{queued=false;draw(state);});
    queued=true;
  }
  function reset(){Object.assign(state,defaultView,defaults());request();}
  function rotate(x,y){
    state.az-=x*.009;
    state.el=clamp(state.el+y*.008,-1.45,1.55);
  }
  bindViewport(canvas,state,{change:request,rotate,tap:onTap});
  canvas.onkeydown=e=>{
    if(e.defaultPrevented)return;
    if(e.key==='Home'){e.preventDefault();return reset();}
    const keys={ArrowLeft:[-.15,0],ArrowRight:[.15,0],ArrowDown:[0,-.12],ArrowUp:[0,.12]};
    if(!keys[e.key])return;
    e.preventDefault();
    const [x,y]=keys[e.key];
    state.az+=x;
    state.el=clamp(state.el+y,-1.45,1.55);
    request();
  };
  new ResizeObserver(request).observe(canvas);
  reset();
  function zoomBy(change){
    zoomAt(state,state.zoom+change);
    request();
  }
  return {reset,request,zoomBy};
}

// Rasterize the same indexed triangles on browsers without WebGL 2.
const tone=Uint8Array.from({length:256},(_,v)=>{
  const x=255*(v/255)**.83;
  return Math.round(x>194?194+.76*(x-194):x);
});
function raster(pixels,depth,points,faces,rgb,colors=null,texture=null){
  const {width:w,height:h}=pixels;
  for(let i=0;i<faces.length;i+=3){
    const [a,b,c]=points[faces[i]],[x,y,z]=points[faces[i+1]],[u,v,t]=points[faces[i+2]];
    const nx=(y-b)*(t-c)-(z-c)*(v-b),ny=(z-c)*(u-a)-(x-a)*(t-c),nz=(x-a)*(v-b)-(y-b)*(u-a);
    if(Math.abs(nz)<.0001)continue;
    const light=Math.sign(nz)*(.42*nx+.67*ny+.6*nz)/Math.hypot(nx,ny,nz);
    const value=colors ? .79+.26*Math.max(0,light) : .55+.52*Math.max(0,light);
    const p0=faces[i]*3,p1=faces[i+1]*3,p2=faces[i+2]*3;
    let u0,v0,ux,uy,vx,vy;
    if(texture){
      const {uv}=texture;
      const q0=faces[i]*2,q1=faces[i+1]*2,q2=faces[i+2]*2;
      u0=uv[q0];v0=uv[q0+1];
      ux=uv[q1]-u0;uy=uv[q2]-u0;
      vx=uv[q1+1]-v0;vy=uv[q2+1]-v0;
    }
    const right=Math.min(w-1,Math.max(a,x,u)),bottom=Math.min(h-1,Math.max(b,y,v));
    for(let j=Math.max(0,Math.ceil(Math.min(b,y,v)));j<=bottom;j++){
      for(let k=Math.max(0,Math.ceil(Math.min(a,x,u)));k<=right;k++){
        const s=((k-a)*(v-b)-(j-b)*(u-a))/nz;
        const r=((x-a)*(j-b)-(y-b)*(k-a))/nz;
        if(s<0||r<0||s+r>1)continue;
        const d=c+s*(z-c)+r*(t-c),ix=j*w+k;
        if(d>=depth[ix])continue;
        depth[ix]=d;
        if(texture){
          const {width,height,data}=texture;
          const tu=clamp(u0+s*ux+r*uy,0,width-1.001),tv=clamp(v0+s*vx+r*vy,0,height-1.001);
          const left=tu|0,top=tv|0,du=tu-left,dv=tv-top;
          const at=4*(top*width+left),below=at+4*width;
          for(let n=0;n<3;n++){
            const topColor=data[at+n]*(1-du)+data[at+n+4]*du;
            const bottomColor=data[below+n]*(1-du)+data[below+n+4]*du;
            pixels.data[4*ix+n]=tone[Math.round((1-dv)*topColor+dv*bottomColor)]*value;
          }
        }else{
          for(let n=0;n<3;n++){
            const base=colors ? colors[p0+n]*(1-s-r)+colors[p1+n]*s+colors[p2+n]*r : rgb[n];
            pixels.data[4*ix+n]=base*value;
          }
        }
        pixels.data[4*ix+3]=255;
      }
    }
  }
}

function softwareRoom(ctx,data,shot,camera,width,dark){
  const {canvas}=ctx,m=camera.matrix;
  const w=canvas.width=Math.round(canvas.clientWidth*1.5),h=canvas.height=Math.round(canvas.clientHeight*1.5);
  const pixels=ctx.createImageData(w,h),depth=new Float32Array(w*h).fill(Infinity);
  for(const [key,pose] of Object.entries(shot.objects)){
    const id=+key;
    if(data.overhead.has(id))continue;
    const index=pose[0],[start,offset,n]=data.meshes[index];
    const end=data.meshes[index+1]?.[0]??Math.floor(data.indexOffset/9);
    const points=[];
    for(let i=start;i<end;i++){
      const [x,y,z]=world(vertex(data,i),pose);
      points.push([(1+x*m[0]+y*m[4]+z*m[8]+m[12])*w/2,
        (1-x*m[1]-y*m[5]-z*m[9]-m[13])*h/2,
        (x*m[2]+y*m[6]+z*m[10])*10*w/width]);
    }
    const base=id===0?(dark?68:226):/Monitor|Laptop|Keyboard|Tablet/.test(data.names[id])?139:dark?178:204;
    const color=shot.highlight.has(id)?shot.tint.map(c=>c*234+17):[base,base+3,base+7];
    raster(pixels,depth,points,data.indices.subarray(offset,offset+n),color);
  }
  ctx.putImageData(pixels,0,0);
}

export function unpackInstance(buffer,info){
  const {n,faces}=info;
  const end=n*9+faces*6+(info.atlas?4*n:0);
  if(info.atlas?buffer.byteLength<=end:buffer.byteLength!==end)throw Error('Invalid instance geometry');
  const positions=new Int16Array(buffer,0,n*3);
  const points=Array.from({length:n},(_,i)=>[positions[3*i]/32000,positions[3*i+1]/32000,positions[3*i+2]/32000]);
  const triangles=new Uint16Array(buffer,n*6,faces*3);
  const colors=new Uint8Array(buffer,end-3*n,3*n).map(v=>tone[v]);
  const mesh={points,triangles,colors};
  if(info.atlas){
    const [width,height]=info.atlas;
    const packed=new Uint16Array(buffer,(n+faces)*6,n*2);
    mesh.uv=Float32Array.from(packed,(v,i)=>v*(i%2?height:width)/65535-.5);
    mesh.encoded=new Uint8Array(buffer,end);
  }
  return mesh;
}

export async function readTexture(mesh,[width,height]){
  const bitmap=await createImageBitmap(new Blob([mesh.encoded],{type:'image/webp'}));
  try{
    if(bitmap.width!==width||bitmap.height!==height)throw Error('Invalid texture dimensions');
    const target=document.createElement('canvas');
    target.width=width;target.height=height;
    const ctx=target.getContext('2d');
    ctx.drawImage(bitmap,0,0);
    mesh.texture={uv:mesh.uv,width,height,data:ctx.getImageData(0,0,width,height).data};
  }finally{bitmap.close();}
}

// Face the working side of large fitted furniture when the catalog first opens.
const officeAzimuths={26:.69,27:.46,30:1.15,45:2.1,59:-.21,62:.86,63:.12,71:.48,72:.32,
  77:.68,94:2.74,104:1.29,111:1.29,123:-1.15};
const conferenceAzimuths={26:2.44,29:2.44,34:2.42,38:2.43,43:-.28,83:-1.06,84:-1.06};
export function portraitAngle(label,place,id){
  const camera={az:(place==='office'?officeAzimuths:conferenceAzimuths)[id]??-.66,el:.41,zoom:1};
  if(/Drone|Controller|Keyboard|Book|Plate|Mouse|Tablet|Paper|Remote controller/.test(label))camera.el=.79;
  if(/chair|Chair|Coffee machine|Helmet|Stool/.test(label))camera.el=.32;
  if(label==='Plate')camera.el=.47;
  if(label==='Book pile')camera.el=.26;
  if(label==='Paper'){camera.az=-1.43;camera.el=1.19;}
  if(place==='office'&&[26,45,62,63,71,72,123].includes(id))camera.el=.28;
  if(place==='conference'&&(id>=93||[36,37,38].includes(id)))camera.el=-.62;
  if(place==='conference'&&[27,30].includes(id))camera.el=.28;
  return camera;
}

// The selected mesh and each library thumbnail share one color and depth renderer.
export function drawPortrait(ctx,mesh,{az,el,zoom,panX=0,panY=0,orbit=false,geometry=false},w,h){
  const {matrix:m}=frameMatrix(az,el,2,2,[0,0,0]);
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  const points=mesh.points.map(([x,y,z])=>{
    const u=x*m[0]+y*m[4],v=-x*m[1]-y*m[5]-z*m[9],d=10*(x*m[2]+y*m[6]+z*m[10]);
    l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
    return [u,v,d];
  });
  // Thumbnails fill their tile. During inspection the pivot and scale remain
  // fixed as the user turns a tall, thin or asymmetric shape.
  const scale=orbit ? .475*zoom*Math.min(w,h)/(mesh.radius||1):
    .87*zoom*Math.min(w/(r-l),h/(b-t),Math.min(w,h)/1.26);
  const cx=orbit?0:(r+l)*.5,cy=orbit?0:(b+t)*.5;
  for(const p of points){
    p[0]=w*(.5+panX)+scale*(p[0]-cx);
    p[1]=h*(.5+panY)+scale*(p[1]-cy);
    p[2]*=scale;
  }
  const pixels=ctx.createImageData(w,h);
  const depth=new Float32Array(w*h).fill(Infinity);
  if(geometry)raster(pixels,depth,points,mesh.triangles,[190,197,204]);
  else raster(pixels,depth,points,mesh.triangles,mesh.base,mesh.colors,mesh.texture);
  ctx.putImageData(pixels,0,0);
}

// Use the room mesh if the higher-detail model is still loading or unavailable.
export function objectViewer(canvas){
  const ctx=canvas.getContext('2d');
  let mesh,room,id,version=0,geometry=false;
  const view=viewControls(canvas,orientation=>{
    if(!mesh||!canvas.clientWidth||!canvas.clientHeight)return;
    const w=canvas.width=Math.min(1152,canvas.clientWidth*2);
    const h=canvas.height=Math.round(w*canvas.clientHeight/canvas.clientWidth);
    drawPortrait(ctx,mesh,{...orientation,orbit:true,geometry},w,h);
  },()=>portraitAngle(room?.names[id]||'',room?.place,id));
  return {
    reset:view.reset,
    zoom:view.zoomBy,
    setGeometry(value){geometry=value;view.request();},
    async select(data,object,index,info){
      const token=++version;
      room=data;id=object;
      mesh=meshInfo(data,index);
      mesh.base=[192,196,200];
      view.reset();
      if(!info)return false;
      const path=info.meshFile??(data.place+'/'+object+'.bin');
      const buffer=await read('assets/library/'+path,true);
      if(token!==version)return false;
      const model=unpackInstance(buffer,info);
      if(model.encoded)await readTexture(model,info.atlas).catch(()=>{}); // Vertex colors remain available.
      if(token!==version)return false;
      mesh=model;
      view.request();
      return model.texture?'texture':'vertices';
    }
  };
}

// Orthographic hit test in the same frame as the renderer. Project only on
// click, retaining the nearest triangle even if it belongs to the room shell.
export function pickInstance(data,shot,m,x,y){
  let nearest=Infinity,selected=null;
  const points=new Float32Array(65536*3);
  for(const [key,pose] of Object.entries(shot.objects)){
    if(data.overhead.has(+key))continue;
    const index=pose[0],[start,offset,n]=data.meshes[index];
    const end=data.meshes[index+1]?.[0]??Math.floor(data.indexOffset/9);
    const project=p=>{
      const [a,b,c]=world(p,pose);
      return [0,1,2].map(k=>m[k]*a+m[4+k]*b+m[8+k]*c+m[12+k]);
    };
    const o=project([0,0,0]);
    const [u,v,w]=[[1,0,0],[0,1,0],[0,0,1]].map(p=>project(p).map((q,k)=>(q-o[k])*.001));
    o[0]-=x;o[1]-=y;
    let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity;
    const vertices=data.vertices;
    for(let i=start,p=0;i<end;i++,p+=3){
      const a=vertices.getInt16(9*i,true),b=vertices.getInt16(9*i+2,true),c=vertices.getInt16(9*i+4,true);
      for(let k=0;k<3;k++)points[p+k]=o[k]+a*u[k]+b*v[k]+c*w[k];
      xmin=Math.min(xmin,points[p]);xmax=Math.max(xmax,points[p]);
      ymin=Math.min(ymin,points[p+1]);ymax=Math.max(ymax,points[p+1]);
    }
    if(xmin>0||xmax<0||ymin>0||ymax<0)continue;
    for(let i=offset;i<offset+n;i+=3){
      const a=data.indices[i]*3,b=data.indices[i+1]*3,c=data.indices[i+2]*3;
      const ax=points[a],ay=points[a+1],bx=points[b],by=points[b+1],cx=points[c],cy=points[c+1];
      const wa=bx*cy-by*cx,wb=cx*ay-cy*ax,wc=ax*by-ay*bx;
      const area=wa+wb+wc;
      if(!area||wa*area<0||wb*area<0||wc*area<0)continue;
      const z=(wa*points[a+2]+wb*points[b+2]+wc*points[c+2])/area;
      if(z<nearest){nearest=z;selected=+key;}
    }
  }
  return selected;
}
export function roomViewer(canvas,pin,hint,onPick){
  let matrix;
  let data,renderer,from,to,selected,mesh,started,ctx,inView=false;
  const gestures=Array.from(hint.childNodes);
  const defaults=()=>data?.place==='conference'?{az:-1.13,el:.85,zoom:1}:{az:1.06,el:.71,zoom:1};
  const view=viewControls(canvas,({az,el,zoom,panX,panY})=>{
    if(!data||!inView||!canvas.clientWidth)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const isOffice=data.place==='office';
    const width=Math.max(isOffice?11.9:12.45,(isOffice?8.15:10.4)*w/h)/zoom;
    const camera=frameMatrix(az,Math.max(.28,el),width,width*h/w,isOffice?[-.63,-.56,1.38]:[0,0,.95]);
    camera.matrix[12]+=2*panX;
    camera.matrix[13]-=2*panY;
    const phase=Math.min(1,(performance.now()-started)/520);
    const dark=document.documentElement.dataset.theme==='dark';
    matrix=phase===1?camera.matrix:null;
    const s=data.sessions[to];
    const project=([x,y,z])=>{
      const m=camera.matrix;
      return [(1+x*m[0]+y*m[4]+z*m[8]+m[12])*w/2,(1-x*m[1]-y*m[5]-z*m[9]-m[13])*h/2];
    };
    if(renderer){
      renderer.draw({from,to,phase,mode:0,x:0,y:0,dark,w,h,camera:{width,view:camera}});
    }else{
      softwareRoom(ctx,data,s,camera,width,dark);
    }
    if(phase<1){pin.hidden=true;view.request();return;}
    const pose=s.objects[selected];
    pin.hidden=!pose||data.overhead.has(selected);
    if(!pin.hidden){
      if(mesh?.index!==pose[0])mesh=meshInfo(data,pose[0]);
      const [x,y]=project(world(mesh.center,pose));
      pin.hidden=x<0||x>w||y<0||y>h;
      pin.style.left=x+'px';pin.style.top=y+'px';pin.textContent='#'+selected;
    }
  },defaults,e=>{
    if(!matrix||!data)return;
    const box=canvas.getBoundingClientRect();
    const instance=pickInstance(data,data.sessions[to],matrix,2*(e.clientX-box.left)/box.width-1,1-2*(e.clientY-box.top)/box.height);
    if(instance&&data.catalog[instance])onPick(instance);
  });
  new IntersectionObserver(([entry])=>{
    inView=entry.isIntersecting;
    if(inView)view.request();
  },{rootMargin:'150px'}).observe(canvas);
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    hint.textContent='Waiting for the 3D view to recover…';
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    if(data){
      renderer=new Room(canvas,data,data.vertices.buffer);
      hint.replaceChildren(...gestures);
      view.request();
    }
  });
  new MutationObserver(view.request).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  return {
    reset:view.reset,
    show(room,index,id,animate){
      const changed=data!==room;
      if(changed){
        data=room;mesh=null;
        if(renderer)renderer.setGeometry(data,data.vertices.buffer);
        else if(!ctx){
          try{renderer=new Room(canvas,data,data.vertices.buffer);}
          catch(err){
            ctx=canvas.getContext('2d');
            if(!ctx)throw err;
            hint.replaceChildren(...gestures);
          }
        }
        view.reset();
      }
      selected=id;
      from=changed?index:to;
      to=index;
      started=animate&&!changed&&renderer&&!matchMedia('(prefers-reduced-motion: reduce)').matches?performance.now():-1000;
      view.request();
    }
  };
}
