const rows=document.querySelector('#quality-rows');
// Warm to cool, in sensor millimeters. Invalid returns have their own color.
const stops=[[255,218,116],[246,123,89],[163,75,143],[74,81,157],[35,55,98]];
const depthRamp=Array.from({length:5501},(_,i)=>{
  const t=i*(stops.length-1)/5500,j=Math.min(stops.length-2,Math.floor(t));
  return stops[j].map((v,k)=>v+(stops[j+1][k]-v)*(t-j));
});
const noReturn=[19,26,34];
function depthAt(p,i){
  const mm=p[i]*256+p[i+1];
  return mm===65535?0:mm;
}
// Match the HSV palette in export_observations.py.
const palette=Array.from({length:256},(_,id)=>{
  const hue=(id*.61803398875%1)*6;
  return [5,3,1].map(n=>{
    const k=(n+hue)%6;
    return .94*(1-.47*Math.max(0,Math.min(k,4-k,1)));
  });
});
const formats=[
  ['instance','RGB','Instances'],
  ['depth','Sensor depth','Rendered depth']
];
function getPixels(image){
  const tmp=document.createElement('canvas');
  const w=tmp.width=image.naturalWidth,h=tmp.height=image.naturalHeight;
  const ctx=tmp.getContext('2d');
  ctx.drawImage(image,0,0);
  return ctx.getImageData(0,0,w,h).data;
}
function colorize(canvas,image,gray=null){
  const ctx=canvas.getContext('2d');
  const data=ctx.createImageData(canvas.width,canvas.height),out=data.data;
  for(let i=0;i<out.length;i+=4){
    if(gray){
      const id=image[i+2],g=gray[i+1],shade=114+g*.63;
      for(let j=0;j<3;j++)out[i+j]=id?palette[id][j]*shade:g;
    }else{
      const mm=depthAt(image,i);
      const rgb=mm?depthRamp[Math.max(0,Math.min(5500,mm-500))]:noReturn;
      out[i]=rgb[0];out[i+1]=rgb[1];out[i+2]=rgb[2];
    }
    out[i+3]=255;
  }
  ctx.putImageData(data,0,0);
}
function divider(place,[mode,left,right]){
  const fig=document.createElement('figure');
  fig.className='check-'+mode;
  fig.innerHTML='<figcaption><b>'+left+'</b><b>'+right+'</b></figcaption><div class="compare"><i></i><input type="range" min="0" max="100" value="50"></div>';
  if(mode==='depth'){
    const key=document.querySelector('#observations .depth-scale').cloneNode(true);
    const missing=document.createElement('span');
    missing.className='no-depth';
    missing.textContent='No data';
    key.append(missing);
    fig.append(key);
  }
  const input=fig.querySelector('input');
  input.setAttribute('aria-label',place.name+' · '+left+' and '+right+' divider');
  return fig;
}
function rowFor(place){
  const row=document.createElement('div');
  row.className='validation';
  row.innerHTML='<div class="validation-title"><h4>'+place.name+'</h4><div class="choice view-index" role="group"></div></div>';
  const picker=row.querySelector('.view-index');
  picker.setAttribute('aria-label',place.name+' examples');
  const figures=formats.map(format=>divider(place,format));
  const inputs=figures.map(f=>f.querySelector('input'));
  const move=value=>{
    row.style.setProperty('--split',value+'%');
    inputs.forEach((input,i)=>{
      input.value=value;
      input.setAttribute('aria-valuetext',value+'% '+formats[i][1]);
    });
  };
  inputs.forEach(input=>input.oninput=()=>move(input.value));
  move(50);
  const error=document.createElement('p');
  error.setAttribute('role','status');
  error.hidden=true;
  row.append(...figures,error);
  const src=async url=>{
    const img=new Image();
    img.src=url;await img.decode();
    return img;
  };
  function canvas(label){
    const c=document.createElement('canvas');
    c.width=1270;c.height=715;c.setAttribute('role','img');c.setAttribute('aria-label',label);
    return c;
  }
  let version=0;
  async function show(v){
    const request=++version;
    const root='assets/quality/'+v.prefix+'-';
    for(const b of picker.children)b.setAttribute('aria-pressed',b.textContent===v.label);
    row.setAttribute('aria-busy','true');
    error.hidden=true;
    try{
      const [rgb,mesh,layers,render]=await Promise.all(['rgb.jpg','mesh.jpg','layers.png','rendered.png'].map(s=>src(root+s)));
      if(request!==version)return;
      const pixels=getPixels(layers),rendered=getPixels(render);
      const labels=canvas('Projected 3D instances'),sensor=canvas('D455 sensor depth'),model=canvas('Depth rendered from mesh');
      colorize(labels,pixels,getPixels(mesh));colorize(sensor,pixels);colorize(model,rendered);
      rgb.alt='RGB · '+v.label;
      const content=[[labels,rgb],[model,sensor]];
      for(const [i,fig] of figures.entries()){
        const box=fig.querySelector('.compare');
        box.querySelectorAll('img,canvas').forEach(el=>el.remove());
        content[i][1].classList.add('rgb');
        box.prepend(...content[i]);
      }
    }catch{
      if(request===version){
        error.hidden=false;
        error.textContent='View unavailable. Choose a frame to retry.';
        row.querySelectorAll('.compare img,.compare canvas').forEach(el=>el.remove());
      }
    }finally{
      if(request===version)row.setAttribute('aria-busy','false');
    }
  }
  for(const view of place.views){
    const b=document.createElement('button');
    b.textContent=view.label;
    b.onclick=()=>show(view);
    picker.append(b);
  }
  rows.append(row);
  return ()=>{if(!version)show(place.views[0]);};
}
const data=await fetch('assets/quality/quality.json').then(r=>r.json()).catch(()=>null);
if(data){
  // Reserve the rows before an in-page jump. Only load imagery near the section.
  const loadRows=Object.values(data.places).map(rowFor);
  const observer=new IntersectionObserver(entries=>{
    if(!entries.some(e=>e.isIntersecting))return;
    observer.disconnect();
    loadRows.forEach(load=>load());
  },{rootMargin:'600px'});
  observer.observe(document.querySelector('#quality'));
}else document.querySelector('#quality-context').textContent='See Appendix B.3 for the measurement protocol.';
