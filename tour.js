// Sampled walks stay seekable. Each binary block is a short run of independent
// WebP / WebP / lossless ID PNG triples, indexed by the manifest's byte ranges.
import {read} from './geometry.js';

const blocks=new Map();
let sensorIndex;
function sensors(){
  return sensorIndex??=read('assets/observations/sensors.json').catch(e=>{sensorIndex=null;throw e;});
}
function block(key,part,stream='walk'){
  const path='assets/observations/'+key+'-'+stream+'-'+part+'.bin';
  if(!blocks.has(path)){
    if(blocks.size>=8)blocks.delete(blocks.keys().next().value);
    const request=read(path,true).catch(error=>{
      if(blocks.get(path)===request)blocks.delete(path);
      throw error;
    });
    blocks.set(path,request);
  }
  return blocks.get(path);
}

export async function frameImages(key,frame,index){
  const sample=(await sensors())[key][index];
  if(sample.frame!==frame.frame)throw Error('Mismatched sensor frame');
  const [segment,pos,len]=sample.data;
  const [aux,bytes]=await Promise.all([block(key,segment,'sensors'),frame.data&&block(key,frame.data[0])]);
  const urls=[];
  const release=()=>urls.forEach(url=>URL.revokeObjectURL(url));
  let paths;
  if(frame.data){
    const [,offset,...sizes]=frame.data;
    let start=offset;
    paths=sizes.map((size,i)=>{
      const blob=new Blob([new Uint8Array(bytes,start,size)],{type:i===2?'image/png':'image/webp'});
      start+=size;
      const url=URL.createObjectURL(blob);
      urls.push(url);
      return url;
    });
  }else{
    paths=['rgb.webp','map.webp','id.png'].map(suffix=>'assets/observations/'+key+'-'+frame.frame+'-'+suffix);
  }
  try{
    const url=URL.createObjectURL(new Blob([new Uint8Array(aux,pos,len)],{type:'image/webp'}));
    urls.push(url);paths.push(url);
    const images=await Promise.all(paths.map(async src=>{
      const img=new Image();
      img.src=src;
      await img.decode();
      return img;
    }));
    return {images,release};
  }catch(err){release();throw err;}
}

export function warmBlock(key,frames,i){
  // Only prefetch during playback, never on first page load.
  const next=(i+4)%frames.length;
  const upcoming=frames[next]?.data;
  sensors().then(all=>block(key,all[key][next].data[0],'sensors')).catch(()=>{});
  if(upcoming)block(key,upcoming[0]).catch(()=>{});
}
