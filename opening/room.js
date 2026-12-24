// Object-space interpolation of the released poses. All distances are in metres.
const mix = (a,b,t) => a+(b-a)*t;
const clamp = t => Math.max(0,Math.min(1,t));
const smooth = t => (t=clamp(t),t*t*(3-2*t));
const dot = (a,b) => a.reduce((v,x,i)=>v+x*b[i],0);
const norm = a => a.map(x=>x/(Math.hypot(...a)||1));
const hex = c => [1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
const identity=[0,0,0,0,0,0,0,1];

export function frameMatrix(az,el,width,height,center) {
  const c=Math.cos(az),s=Math.sin(az),z=Math.sin(el),r=Math.cos(el);
  const right=[-s,c,0], up=[-z*c,-z*s,r], eye=[r*c,r*s,z];
  const x=2/width, y=2/height;
  return {eye,matrix:new Float32Array([
    right[0]*x,up[0]*y,-eye[0]/10,0, right[1]*x,up[1]*y,-eye[1]/10,0,
    0,up[2]*y,-eye[2]/10,0, -dot(center,right)*x,-dot(center,up)*y,dot(center,eye)/10,1
  ])};
}

function material(name) {
  if (/Monitor|Laptop|Tablet|Keyboard|Desktop tower/.test(name)) return .55;
  if (/Bag|Clothes|Helmet|Controller|Toolbox|Drone|Hanger/.test(name)) return .70;
  if (/Sofa|Trash|Chair|Refrigerator|Cushion/.test(name)) return .83;
  return .94;
}
function poseAt(a,b,t) {
  if (t<=0) return a;
  if (t>=1) return b;
  const q=a.slice(4),r=b.slice(4),sign=dot(q,r)<0?-1:1;
  const rot=norm(q.map((v,i)=>mix(v,sign*r[i],t)));
  const pos=a.slice(1,4).map((v,i)=>mix(v,b[1+i],t));
  // Small things clear the tabletop during an illustrated move, furniture stays grounded.
  if (Math.min(a[3],b[3])>.38) {
    const distance=Math.hypot(a[1]-b[1],a[2]-b[2]);
    pos[2]+=Math.min(.28,distance*.14)*4*t*(1-t);
  }
  return [t<.5?a[0]:b[0],...pos,...rot];
}

export function prepare(data) {
  for (const shot of data.sessions) {
    shot.tint=hex(shot.color);
    shot.objects[0]=identity;
    shot.highlight=new Set(shot.changed);
    shot.departures=new Set(shot.removed);
  }
  return data;
}

function objectsAt(data,from,to,phase) {
  const a=data.sessions[from], b=data.sessions[to];
  const keys=new Set([...Object.keys(a.objects), ...Object.keys(b.objects)]);
  const list=[];
  for (const key of keys) {
    const id=Number(key), x=a.objects[id], y=b.objects[id];
    if(data.overhead?.has(id))continue;
    // Slight stagger within the same beat, with identical endpoints for all IDs.
    const t=smooth((phase-((id*31)%17)*.006)/.9);
    const scale=(!x?smooth(t):!y?1-smooth((t-.12)/.88):1);
    if (scale<.002) continue;
    const p=poseAt(x||y,y||x,t);
    // When the cut skips intervening captures, some visible motion predates
    // the destination event. Show it in transit only. At rest use the exact
    // event annotation again. Ignore tiny pose differences from registration.
    const was=a.highlight.has(id),now=b.highlight.has(id)||(!y&&b.departures.has(id));
    const moving=t>0&&t<1&&(!x||!y||x[0]!==y[0]||
      Math.hypot(x[1]-y[1],x[2]-y[2],x[3]-y[3])>.02||
      Math.abs(dot(x.slice(4),y.slice(4)))<.99905);
    const entering=now||moving;
    const k=smooth(t/.79);
    const tint=was&&entering?(k<.5?a.tint:b.tint):entering?b.tint:a.tint;
    let weight=was&&entering?(a.color===b.color?1:.38+.62*smooth(Math.abs(k-.5)*2)):
               was?1-k:entering?smooth(t/.42):0;
    if(moving&&!now&&y)weight*=smooth((1-t)/.21);
    list.push({mesh:data.meshes[p[0]],position:[p[1],p[2],p[3],scale],rotation:p.slice(4),
      tint:[...tint,weight],surface:id===0?0:material(data.names[id])});
  }
  return list;
}

const roomVertex=`#version 300 es
layout(location=0) in vec3 xyz;
layout(location=1) in vec3 normal;
uniform mat4 view;
uniform vec4 q, locationScale;
out vec3 world, vertexNormal;
vec3 rotateVector(vec3 v) {return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){
  world=rotateVector(xyz*locationScale.w)+locationScale.xyz;
  vertexNormal=rotateVector(normal);
  gl_Position=view*vec4(world,1.);
}`;

const roomFragment=`#version 300 es
precision highp float;
uniform mat4 sun;
uniform sampler2D shadowMap;
uniform vec4 ink;
uniform float base,mode,dark,motion,noiseOffset;
uniform vec3 eye;
in vec3 world,vertexNormal;
layout(location=0) out vec4 color;
layout(location=1) out vec4 mask;
float softShadow(vec3 p) {
  vec3 uv=(sun*vec4(p,1.)).xyz*.5+.5;
  float shade=0.;
  float phi=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))+noiseOffset)*6.283;
  vec2 v=vec2(cos(phi),sin(phi))*.00185;
  for(int i=0;i<12;i++){
    vec2 off=v*sqrt(float(i)+.5);
    float diff=uv.z-texture(shadowMap,uv.xy+off).r;
    shade+=smoothstep(.0007,.0018,diff);
    v=mat2(-.73737,.67549,-.67549,-.73737)*v;
  }
  return shade/12.;
}
void main(){
  vec3 face=normalize(cross(dFdx(world),dFdy(world)));
  if(dot(face,eye)<0.)face=-face;
  vec3 n=normalize(vertexNormal+vec3(.00001));
  if(dot(n,face)<0.)n=-n;
  n=base==0.?face:normalize(mix(face,n,.83*smoothstep(.48,.91,dot(face,n))));
  vec3 light=normalize(vec3(-.36,.49,1.));
  float exposure=max(dot(n,light),0.);
  float shaded=softShadow(world+n*.012);
  float sky=.5+.5*n.z;
  float rim=pow(1.-clamp(dot(n,eye),0.,1.),2.4);
  float shine=pow(max(dot(n,normalize(light+eye)),0.),24.);
  float neutral=base==0.?mix(.94,.39,dark):base*(1.-.18*dark);
  float energy=(.56+.22*sky+.24*exposure)*(1.-shaded*(base==0.?.18:.23));
  vec3 clay=mix(vec3(.86,.90,.974),vec3(1.,.999,.996),sky);
  clay=clay*neutral*energy+vec3(.07*shine+.045*rim);
  vec3 hue=ink.rgb;
  float height=clamp(world.z*.55+.16,0.,1.);
  float pearl=pow(.5+.5*sin(2.9*world.z+1.04*world.x+.5*world.y+motion),2.);
  vec3 satin=mix(hue,vec3(1.),.08+.54*pearl+.12*height);
  vec3 enamel=mix(hue*.38,hue*1.13,.05+.42*sky+.53*exposure)*(1.-.32*shaded);
  enamel+=vec3(.1*shine+.085*rim);
  vec3 material=enamel;
  if(mode>1.5){
    float gleam=smoothstep(.5,1.,exposure*.66+rim*.69+shine*.45);
    float wave=pow(.5+.5*cos(4.*world.z-2.*world.y+motion),5.);
    material=mix(clay,enamel,.06+.64*gleam+.30*wave);
    material+=.13*shine+.12*wave*gleam;
  }else if(mode>.5){
    material=mix(clay,enamel,.09+.32*rim);
  }else{
    material=mix(enamel,satin,.29*sky);
  }
  color=vec4(mix(clay,material,ink.a),1.);
  mask=ink;
}`;

const screenVertex=`#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;

const screenFragment=`#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D picture,depthMap,inkMap;
uniform vec2 pixel;
uniform float metre, edge, mode, noiseOffset;
out vec4 outColor;
float depth(vec2 point){return texture(depthMap,point).r*20.;}
void main(){
  float d=depth(uv);
  vec4 base=texture(picture,uv);
  vec4 paint=texture(inkMap,uv);
  float bound=0.;
  vec3 line=paint.rgb;
  float radius=mode>.5&&mode<1.5?1.5:.78;
  vec2 v=vec2(radius*edge,0.);
  for(int j=0;j<8;j++){
    vec4 neighbor=texture(inkMap,uv+v*pixel);
    float delta=abs(paint.a-neighbor.a);
    if(delta>bound){
      bound=delta;
      if(neighbor.a>paint.a)line=neighbor.rgb;
    }
    v=mat2(.7071,.7071,-.7071,.7071)*v;
  }
  if(d<19.99){
    // Depth comparisons on opposite sides cancel the slope of a flat panel.
    float ao=0.;
    float seed=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584)))+noiseOffset);
    vec2 off=vec2(cos(3.14*seed),sin(3.14*seed));
    for(int i=0;i<10;i++){
      float r=(.009+.0022*pow(float(i)+seed,2.));
      vec2 delta=off*max(1.,r/metre)*pixel;
      float a=d-depth(uv+delta),b=d-depth(uv-delta);
      float curve=smoothstep(.002,.6*r+.005,a+b);
      ao+=curve*(smoothstep(.002,r*.75,a)*(1.-smoothstep(.08,.72,a))
                +smoothstep(.002,r*.75,b)*(1.-smoothstep(.08,.72,b)));
      off=mat2(-.73737,.67549,-.67549,-.73737)*off;
    }
    base.rgb*=1.-min(.36,ao*.036);
  }
  float strength=mode>.5&&mode<1.5?1.:mode>1.5?.52:.30;
  outColor=mix(base,vec4(line,1.),strength*bound);
}`;

function program(gl,vs,fs){
  const p=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p,shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const locations={};
  for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
    const name=gl.getActiveUniform(p,i).name;
    locations[name]=gl.getUniformLocation(p,name);
  }
  return {program:p,...locations};
}

function target(gl,width,height,depthOnly=false){
  const framebuffer=gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
  function attachment(point,format){
    const texture=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texStorage2D(gl.TEXTURE_2D,1,format,width,height);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,point,gl.TEXTURE_2D,texture,0);
    return texture;
  }
  const depth=attachment(gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT24);
  const color=depthOnly?null:attachment(gl.COLOR_ATTACHMENT0,gl.RGBA8);
  const ink=depthOnly?null:attachment(gl.COLOR_ATTACHMENT1,gl.RGBA8);
  gl.drawBuffers(depthOnly?[gl.NONE]:[gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1]);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete room buffer');
  return {framebuffer,color,ink,depth,width,height,dispose(){
    for (const texture of [color,ink,depth])gl.deleteTexture(texture);
    gl.deleteFramebuffer(framebuffer);
  }};
}

// Four subpixel positions with zero mean. Average only identical poses.
const offsets=[[-.375,-.125],[.125,-.375],[.375,.125],[-.125,.375]];
export const sampleCount=offsets.length;

export function resolution(w,h,dpr,detail,limit=4096){
  const scale=detail
    ?Math.min(Math.max(1.6,dpr),3,limit/w,limit/h,3264/w,2000/h,Math.sqrt(5800000/(w*h)))
    :Math.min(Math.max(1.45,dpr),2,1700/w,1024/h);
  return {scale,width:Math.round(w*scale),height:Math.round(h*scale)};
}

export class Room {
  constructor(canvas,data,buffer){
    this.canvas=canvas;
    this.data=data;
    const gl=this.gl=canvas.getContext('webgl2',{antialias:false,alpha:true,preserveDrawingBuffer:true});
    if(!gl)throw Error('WebGL 2 unavailable');
    this.maxSide=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),...gl.getParameter(gl.MAX_VIEWPORT_DIMS));
    this.shadow=program(gl,roomVertex,'#version 300 es\nprecision highp float; void main(){}');
    this.room=program(gl,roomVertex,roomFragment);
    this.finish=program(gl,screenVertex,screenFragment);
    this.sun=frameMatrix(2.204,1.024,13,13,[-.48,-.74,.65]);
    this.shadowMap=target(gl,1536,1536,true);
    this.vertexBuffer=gl.createBuffer();
    this.indexBuffer=gl.createBuffer();
    this.setGeometry(data,buffer);
  }

  setGeometry(data,buffer){
    this.data=data;
    this.shadowKey=null;
    const gl=this.gl;
    const last=data.meshes.at(-1);
    const count=Math.floor(data.indexOffset/9);
    const src=new DataView(buffer),vertices=new Float32Array(6*count);
    for(let i=0;i<count;i++) for(let j=0;j<3;j++){
      vertices[i*6+j]=src.getInt16(i*9+j*2,true)*.001;
      vertices[i*6+3+j]=src.getInt8(i*9+6+j)/127;
    }
    const local=new Uint16Array(buffer,data.indexOffset,last[1]+last[2]),indices=new Uint32Array(local.length);
    for(const [start,offset,size] of data.meshes){
      for(let j=offset;j<offset+size;j++)indices[j]=local[j]+start;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,this.vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    for(let i=0;i<2;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  }

  draw({from,to,phase,mode,x,y,dark,w,h,detail=false,sample=0,camera,viewport}){
    const gl=this.gl;
    const {scale,width,height}=resolution(w,h,devicePixelRatio,detail,this.maxSide);
    if(!this.frame||this.frame.width!==width||this.frame.height!==height){
      this.frame?.dispose();
      this.canvas.width=width;
      this.canvas.height=height;
      this.frame=target(gl,width,height);
    }
    const portrait=w<h;
    const worldWidth=camera?.width??(portrait?11.1:Math.max(12.05,6.98*w/h))/(viewport?.zoom??1);
    const view=camera?.view??frameMatrix(((portrait?-23:61)+x*6)*Math.PI/180,((portrait?52:34)+y*4.2)*Math.PI/180,
                           worldWidth,worldWidth*h/w,portrait?[-.63,-1.2,.79]:[-.63,-.56,1.20]);
    if(viewport){
      view.matrix[12]+=2*viewport.panX;
      view.matrix[13]-=2*viewport.panY;
    }
    if(detail){
      view.matrix[12]+=2*offsets[sample][0]/width;
      view.matrix[13]+=2*offsets[sample][1]/height;
    }
    const objects=objectsAt(this.data,from,to,phase);
    const drawScene=(p,map,cam)=>{
      gl.bindFramebuffer(gl.FRAMEBUFFER,map.framebuffer);
      gl.viewport(0,0,map.width,map.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(p.program);
      gl.uniformMatrix4fv(p.view,false,cam.matrix);
      if(p===this.room) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,this.shadowMap.depth);
        gl.uniform1i(p.shadowMap,0);
        gl.uniformMatrix4fv(p.sun,false,this.sun.matrix);
        gl.uniform3fv(p.eye,cam.eye);
        gl.uniform1f(p.mode,mode);
        gl.uniform1f(p.dark,dark?1:0);
        gl.uniform1f(p.motion,phase*6.2831853);
        gl.uniform1f(p.noiseOffset,sample*.25);
      }
      for(const obj of objects){
        gl.uniform4fv(p.q,obj.rotation);
        gl.uniform4fv(p.locationScale,obj.position);
        if(p===this.room) {
          gl.uniform1f(p.base,obj.surface);
          gl.uniform4fv(p.ink,obj.tint);
        }
        gl.drawElements(gl.TRIANGLES,obj.mesh[2],gl.UNSIGNED_INT,obj.mesh[1]*4);
      }
    };
    gl.enable(gl.DEPTH_TEST);
    const shadowKey=from+'/'+to+'/'+phase;
    if(shadowKey!==this.shadowKey) {
      drawScene(this.shadow,this.shadowMap,this.sun);
      this.shadowKey=shadowKey;
    }
    drawScene(this.room,this.frame,view);
    const p=this.finish;
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(p.program);
    for(const [unit,tex,loc] of [[0,this.frame.color,p.picture],[1,this.frame.depth,p.depthMap],[2,this.frame.ink,p.inkMap]]){
      gl.activeTexture(gl.TEXTURE0+unit);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.uniform1i(loc,unit);
    }
    gl.uniform2f(p.pixel,1/width,1/height);
    gl.uniform1f(p.metre,worldWidth/width);
    gl.uniform1f(p.edge,Math.min(scale,w/720*scale));
    gl.uniform1f(p.mode,mode);
    gl.uniform1f(p.noiseOffset,sample*.25);
    // The drawing buffer is preserved for the scene compression effect.
    // Reuse it for the running average instead of allocating a second frame.
    if(sample>0){
      gl.enable(gl.BLEND);
      gl.blendColor(0,0,0,1/(sample+1));
      gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA);
    }
    gl.drawArrays(gl.TRIANGLES,0,3);
    if(sample>0)gl.disable(gl.BLEND);
  }
}
