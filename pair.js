let promise;
async function load(path,binary=false){
  const r=await fetch('assets/'+path);
  if(!r.ok)throw Error(path);
  if(!binary)return r.json();
  const raw=new Float32Array(await r.arrayBuffer());
  const cloud=new Float32Array(raw.length/7*4);
  for(let i=0,k=0;i<raw.length;i+=7){
    cloud[k++]=raw[i];cloud[k++]=raw[i+1];cloud[k++]=raw[i+2];cloud[k++]=raw[i+6];
  }
  return cloud;
}
export function pair(){
  return promise??=Promise.all([load('scene.json'),load('stages/evidence.json'),load('a.bin',true),load('b.bin',true)])
    .then(([scene,evidence,a,b])=>({scene,evidence,a,b})).catch(error=>{promise=null;throw error;});
}
