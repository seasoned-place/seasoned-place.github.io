// Each session becomes one layer. Its pieces stay together until the logo assembles.
export const mix=(a,b,k)=>a+(b-a)*k;
export const clamp=k=>Math.max(0,Math.min(1,k));
export const smooth=k=>(k=clamp(k),k*k*(3-2*k));
export const ease=k=>(k=clamp(k),k<.5?4*k*k*k:1-4*(1-k)**3);
// First let the room tell a whole day's story. Hold the empty desks at Off
// before accelerating across the remaining dates.
const firstDay=[2.16,2.24,2.05,1.74,1.29,1.06,1.18,.96,.89,1.32];
export const period=6.4;
export const aspect=1100/640;
const pad=n=>String(n).padStart(2,'0');

// Split either a whole square or a single thin layer without changing its hue.
function tiles(rects,aspect=1){
  if(!rects.length)return [];
  const cols=Math.min(rects.length,Math.round(Math.sqrt(rects.length*aspect)));
  const pieces=[];
  for(let col=0;col<cols;col++){
    const rows=Math.floor(rects.length/cols)+(col<rects.length%cols?1:0);
    for(let row=0;row<rows;row++){
      pieces.push({target:rects[pieces.length],x:col/cols,y:row/rows,w:1/cols,h:1/rows});
    }
  }
  return pieces;
}

// Keep the catalogue independent of the edited sequence. The viewer can
// inspect every real capture, including the initial Clean scan.
const selections=new Map([[2,2],[3,3],[4,4],[5,8],[6,5],[7,7],[8,5],[9,3],[10,1],[15,2],[16,2],[25,8],[30,10]]);

// Four actions tell the first morning's story. Later visits bring in the
// remaining event colors, repeat a few routines and end with the office at rest.
// Key = recorded day * 100 + event number. Durations are in real seconds.
const highlights=new Map([
  [101,1.60],[102,1.48],[103,1.02],[104,.90],
  [205,.72],[305,.69],[507,.63],[902,.56],[1502,.53],[2508,.52],[3010,.65]
]);

export function sequence(shots,logo,cut='days'){
  const days=[],groups=[],beats=[],info=[];
  for(const [index,shot] of shots.entries()){
    if(days.at(-1)?.day!==shot.day)days.push({day:shot.day,indices:[]});
    const day=days.at(-1);
    day.indices.push(index);
    info.push({index,shot,day,ordinal:day.indices.length,dayIndex:days.length-1});
  }
  const first=days.find(d=>d.day===1);
  if(first.indices.length!==firstDay.length)throw Error('DAY 01 must contain ten sessions');
  const short=cut==='highlights';
  let time=0;
  for(const entry of info){
    const {index,shot}=entry;
    if(!shot.day)continue;
    const seconds=highlights.get(shot.day*100+shot.number);
    if(short?!seconds:cut!=='events'&&shot.day>1&&selections.get(shot.day)!==shot.number)continue;
    let group=groups.find(g=>g.name===shot.group);
    if(!group){
      group={name:shot.group,index:groups.length,color:shot.color,items:[]};
      groups.push(group);
    }
    const later=beats.length-firstDay.length;
    const duration=short ? seconds : shot.day===1 ? firstDay[beats.length] :
      index===shots.length-1 ? .65 : .46+.25*Math.exp(-later/4);
    const span=short ? Math.min(.71,duration*(beats.length<3 ? .45 : .60)) : Math.min(.91,duration*(shot.day===1 ? .54 : .68));
    const beat={...entry,group,level:group.items.length,start:time,end:time+duration,span};
    beat.drop=beat.end-span;
    beat.settled=beat.start+(beat.drop-beat.start)*.76;
    group.items.push(beat);
    beats.push(beat);
    time+=duration;
  }
  // Each whole stack becomes one square. Tile the square with its own
  // letters' rectangles so even a long cut needs exactly 212 destinations.
  for(const group of groups){
    const targets=logo.blocks.filter(b=>b.fill.toLowerCase()===group.color).sort((a,b)=>a.x-b.x||a.y-b.y);
    group.pieces=tiles(targets);
    group.left=targets[0].x;
    group.right=targets.at(-1).x+targets.at(-1).width;
    // Bisect the actual gaps in the artwork for the horizontal band.
    const columns=[...new Set(targets.map(b=>b.x))];
    for(const p of group.pieces){
      const {x,width}=p.target;
      const i=columns.indexOf(x);
      p.start=i===0?group.left:(columns[i-1]+width+x)/2;
      p.end=i===columns.length-1?group.right:(x+width+columns[i+1])/2;
    }
    const chunk=n=>Math.round(n*targets.length/group.items.length);
    for(const beat of group.items){
      beat.pieces=tiles(targets.slice(chunk(beat.level),chunk(beat.level+1)),2.8);
    }
  }
  if(groups.reduce((n,g)=>n+g.pieces.length,0)!==logo.blocks.length)throw Error('Logo palette mismatch');
  return {beats,groups,logo,info,days,first:first.indices[0],firstCount:beats.filter(b=>b.shot.day===1).length,
          cut,stack:time,assemble:time+.24,squares:time+1.04,large:time+2.69,dock:time+(short?3.19:3.62),finish:+(time+(short?4.10:4.96)).toFixed(2)};
}

// Preserve the event when changing dates. Among repeated sessions choose the
// nearest recorded event number, falling back to the nearest available slot.
export function acrossDays(story,index,dayIndex){
  const {days,info}=story;
  const current=info[index].shot;
  const choices=days[(dayIndex+days.length)%days.length].indices;
  const distance=i=>(info[i].shot.event===current.event?0:100)+Math.abs(info[i].shot.number-current.number);
  return choices.reduce((best,i)=>distance(i)<distance(best)?i:best);
}

export function progress(story,time,origin=story.first){
  const {beats,assemble,dock,finish,first}=story;
  const docked=smooth((time-dock)/(finish-dock));
  if(time>=finish){
    const loop=(time-finish)/period;
    const phase=clamp(((loop%1)*period-4.14)/2.26);
    const wrap=n=>n<story.info.length?n:first+(n-first)%(story.info.length-first);
    const index=wrap(origin+Math.floor(loop)),next=wrap(index+1);
    return {index:phase<.5?index:next,from:index,to:next,phase,docked,scene:1,stage:'live'};
  }
  const index=beats.findIndex(b=>time<b.end);
  if(index<0){
    return {index:first,from:first,to:first,phase:0,docked,scene:smooth((docked-.28)/.71),
      stage:time<assemble?'stack':time<dock?'logo':'dock'};
  }
  const beat=beats[index];
  const fraction=clamp((time-beat.drop)/beat.span);
  const end=index===beats.length-1;
  // The complete outgoing view contracts. The new room resolves in the same
  // coordinates, so the object motion always starts from the previous pose.
  const outgoing=fraction>0;
  const from=outgoing?index:Math.max(0,index-1);
  const to=outgoing?Math.min(index+1,beats.length-1):index;
  const a=beats[from],b=beats[to],rapid=clamp((from-2)/6);
  const shift=a.drop+a.span*mix(.54,.35,rapid);
  const land=b.start+(b.drop-b.start)*.67;
  const phase=from===to?0:clamp((time-shift)/(land-shift));
  // At the accelerated cadence the room underneath stays visible so the
  // repeated deposits do not turn into a sequence of bright flashes.
  const fade=smooth((fraction-mix(.35,.20,rapid))/mix(.41,.32,rapid));
  const scene=!outgoing?1:end?0:mix(.58*rapid,1,fade);
  return {index:beat.index,from:a.index,to:b.index,phase,docked,scene,fraction,beat,stage:outgoing?'compress':'visit'};
}

export function layout(w,h,live,lab,three,groups){
  const narrow=w<660;
  const padX=narrow?20:Math.max(32,Math.round(w*.035));
  const top=lab?(narrow?84:72):54;
  const bottom=lab?(narrow?94:78):(narrow?76:66);
  const area=h-top-bottom;
  const portrait=three&&w<760&&h/w>1.25;
  const ratio=portrait?.89:aspect;
  const columns=narrow?4:8;
  const span=Math.min(896,w-(narrow?32:Math.min(200,w*.10)));
  const lane=span/columns;
  const size=Math.round(Math.min(narrow?24:36,lane*(narrow?.30:.39)));
  const maxLayers=Math.max(...groups.map(g=>g.items.length));
  const thickness=Math.min(Math.round(size*.32),Math.floor((narrow?66:96)/maxLayers));
  const depth=Math.round(size*.21);
  const labelGap=narrow?14:19;
  const tallest=items=>Math.max(...items.map(g=>g.items.length))*thickness+depth;
  const base=h-bottom-(narrow?30:36);
  // Reserve the actual height of each row, including its tallest stack.
  const firstBase=narrow?base-tallest(groups.slice(columns))-labelGap-14:base;
  const bank=beat=>{
    const i=beat.group.index;
    const center=Math.round(w/2+(i%columns-(columns-1)*.5)*lane);
    const bottom=i<columns?firstBase:base;
    // The lower edge of layer n+1 and the upper edge of layer n coincide.
    return {x:center-depth/2,y:bottom-(beat.level+.5)*thickness,
            size,thickness,depth,labelX:center,labelY:bottom+labelGap};
  };
  const available=mix(firstBase-top-tallest(groups.slice(0,columns)),area,live);
  const width=Math.min(w*(narrow?.99:.91),available*ratio,1570);
  const height=width/ratio;
  const cx=w/2,cy=top+available*(narrow?.50:.505);
  const targetWidth=Math.min(w*(narrow?.93:.82),1180);
  const smallWidth=Math.min(narrow?w*.43:Math.max(w*.215,234),330);
  const mark={w:mix(targetWidth,smallWidth,live),x:mix(cx,padX+smallWidth/2,live),
              y:mix(h*.48,h-(lab?bottom+20:narrow?40:48),live)};
  return {w,h,width,height,cx,cy,bank,narrow,mark};
}

function brick(ctx,x,y,width,height,d,color,seam){
  const a=width/2,b=height/2;
  ctx.save();
  ctx.translate(x,y);
  function face(points,shade){
    ctx.beginPath();
    for(const [u,v] of points)ctx.lineTo(u,v);
    ctx.closePath();
    ctx.fillStyle=color;
    ctx.fill();
    ctx.fillStyle=shade;
    ctx.fill();
  }
  if(d>.02){
    face([[-a,-b],[-a+d,-b-d],[a+d,-b-d],[a,-b]],'#fff5');
    face([[a,-b],[a+d,-b-d],[a+d,b-d],[a,b]],'#0c182e3d');
  }
  ctx.fillStyle=color;
  ctx.fillRect(-a,-b,width,height);
  if(seam&&d>0){
    // Align the fine joints of tall stacks with pixel centres.
    const edge=height<=4 ? b-.5 : b;
    ctx.beginPath();
    ctx.moveTo(-a,edge);
    ctx.lineTo(a,edge);
    ctx.lineTo(a+d,edge-d);
    ctx.strokeStyle='rgba(255,255,255,'+(.78*Math.min(1,d))+')';
    ctx.lineWidth=Math.max(.64,Math.min(height*.19,1.35));
    ctx.stroke();
  }
  ctx.restore();
}

// The block is drawn at the contracting room's centre, never detached from it.
export function contraction(progress,design){
  const {beat,fraction}=progress;
  const {cx,cy,width,height,bank}=design;
  const at=bank(beat);
  const t=smooth(fraction);
  const k=1-(1-t)**1.68;
  const x=mix(cx,at.x,smooth(fraction/.87)**1.47);
  const y=mix(cy,at.y,t)+Math.sin(t*Math.PI)*height*.082;
  const w=mix(width,at.size,k);
  const h=mix(height,at.thickness,1-(1-t)**2.18);
  const solid=smooth((fraction-.61)/.20);
  const scale=mix(1.58,1,smooth((fraction-.61)/.27));
  return {x,y,w,h,solid,size:at.size*scale,thickness:at.thickness*scale,depth:at.depth*smooth((fraction-.68)/.19)};
}

// A keeps the older, separated layers. C sends each layer directly into
// its letters, timed by the lettering's reading order rather than event order.
function unfoldLayers(ctx,group,frame,wave){
  const {bank,w,h,ox,oy,scale,logo,elapsed}=frame;
  const count=group.items.length;
  const elapsedA=elapsed-.24;
  const pull=smooth(elapsedA/.55);
  for(const beat of group.items){
    const {x,y,size,thickness,depth}=bank(beat);
    const offset=(count-1)/2-beat.level;
    const tx=wave?x:mix(x,w*.5+(group.index-3.5)*Math.min(w*.099,73),pull);
    const ty=wave?y:mix(y,h*.48+offset*(thickness+2),pull);
    // Lift the top of each stack first, then release the lower layers.
    const start=group.left/logo.width*1.04+(count-beat.level-1)/count*.13;
    const flat=wave?smooth((elapsed-start)/.16):pull;
    if(flat<1)brick(ctx,tx,ty,size,thickness,depth*(1-flat),group.color,beat.level>0);
    if(wave?flat<1:elapsedA<.18)continue;
    for(const p of beat.pieces){
      const b=p.target;
      const delay=wave?start+.16+p.x*.17+p.y*.04:.41+.34*Math.abs(b.x/logo.width-.5)+.09*p.y;
      const t=wave?smooth((elapsed-delay)/1.02):ease((elapsedA-delay)/1.32);
      const arc=wave?Math.min(115,h*.13)*(1-p.y*.50):size*(.68+(1-p.y)*.5);
      const px=mix(tx+(p.x-.5)*size,ox+b.x*scale,t);
      const py=mix(ty+(p.y-.5)*thickness,oy+b.y*scale,t)-Math.sin(Math.PI*t)*arc;
      ctx.fillStyle=b.fill;
      ctx.fillRect(px,py,mix(p.w*size+.25,b.width*scale,t),mix(p.h*thickness+.25,b.height*scale,t));
    }
  }
}

// D joins the stacks into a single baseline. Every band has the same
// horizontal bounds as the part of the wordmark that will open from it.
function unfoldBand(ctx,group,frame){
  const {bank,ox,oy,scale,logo,elapsed}=frame;
  const left=ox+group.left*scale,width=(group.right-group.left)*scale;
  const mid=oy+logo.height*scale/2,height=group.pieces[0].target.height*scale;
  const pull=smooth(elapsed/.85);
  if(pull<1){
    const layer=height/group.items.length;
    for(const beat of group.items){
      const {x,y,size,thickness,depth}=bank(beat);
      brick(ctx,mix(x,left+width/2,pull),mix(y,mid+height/2-(beat.level+.5)*layer,pull),
        mix(size,width,pull),mix(thickness,layer,pull),depth*(1-pull),group.color,beat.level>0);
    }
    return;
  }
  ctx.fillStyle=group.color;
  for(const piece of group.pieces){
    const b=piece.target;
    const distance=Math.abs((b.x+b.width/2)/logo.width-.5)*2;
    const t=smooth((elapsed-1.02-.54*distance)/.82);
    // At rest each column spans its share of the original, unbroken band.
    const l=ox+piece.start*scale;
    const r=ox+piece.end*scale;
    ctx.fillRect(mix(l,ox+b.x*scale,t),mix(mid-height/2,oy+b.y*scale,t),
      mix(r-l+.25,b.width*scale,t),height);
  }
}

// Rotate a solid stack about its horizontal axis. The projection at angle 0
// is the same oblique view as brick(). At 90° the top square faces the viewer.
// Each slab retains its width, depth and thickness in object space.
function turnStack(ctx,group,frame,tx,ty,side){
  const {bank,elapsed}=frame;
  const base=bank(group.items[0]);
  const count=group.items.length;
  const angle=smooth((elapsed-.055)/.765)*Math.PI/2;
  const c=Math.cos(angle),s=Math.sin(angle);
  const k=base.depth/base.size*c;
  const travel=smooth(elapsed/.82);
  const cx=mix(base.x+base.depth/2,tx,travel);
  const cy=mix(base.y-((count-1)*base.thickness+base.depth)/2,ty,travel);
  const zoom=mix(1,side/base.size,travel);
  const a=base.size/2,top=-count*base.thickness/2;
  const point=(x,y,z)=>{
    const back=k*(y*s+z*c);
    return [cx+zoom*(x+back),cy+zoom*(y*c-z*s-back)];
  };
  const face=(corners,shade)=>{
    ctx.beginPath();
    for(const p of corners)ctx.lineTo(...p);
    ctx.closePath();
    ctx.fillStyle=group.color;
    ctx.fill();
    if(shade){ctx.fillStyle=shade;ctx.fill();}
  };
  face([point(-a,top,-a),point(-a,top,a),point(a,top,a),point(a,top,-a)],'rgba(255,255,255,'+c*.33+')');
  face([point(a,top,-a),point(a,top,a),point(a,-top,a),point(a,-top,-a)],'#0c182e3d');
  face([point(-a,top,-a),point(a,top,-a),point(a,-top,-a),point(-a,-top,-a)]);
  ctx.strokeStyle='rgba(255,255,255,'+c*.78+')';
  ctx.lineWidth=Math.min(1.35,Math.max(.64,base.thickness*.19));
  ctx.beginPath();
  for(let i=1;i<count;i++){
    const y=top+i*base.thickness;
    ctx.moveTo(...point(-a,y,-a));
    ctx.lineTo(...point(a,y,-a));
    ctx.lineTo(...point(a,y,a));
  }
  ctx.stroke();
}

// Every letter pixel starts as a whole copy of the top face. Only the
// leading few edges behind the front square are visible at any one time.
function releaseSquares(ctx,group,frame,tx,ty,side){
  const {elapsed,ox,oy,scale}=frame;
  const pieces=group.pieces;
  const first=1.06+.04*group.index/7;
  const interval=.535/(pieces.length-1);
  const fan=smooth((elapsed-.82)/.16);
  const leading=Math.max(0,(elapsed-first)/interval);
  for(let i=pieces.length-1;i>=0;i--){
    if(i-leading>4)continue;
    const age=elapsed-first-interval*i;
    const depth=Math.max(0,i-leading)*fan;
    const offset=depth*side*.049;
    const b=pieces[i].target;
    const phase=clamp(age/.77);
    const flight=smooth(phase);
    const shrink=1-(1-phase)**3;
    const w=mix(side,b.width*scale,shrink),h=mix(side,b.height*scale,shrink);
    const x=mix(tx+offset,ox+(b.x+b.width/2)*scale,flight);
    const lift=side*(1.12+.55*(1-i/pieces.length));
    const y=mix(ty-offset,oy+(b.y+b.height/2)*scale,flight)-Math.sin(Math.PI*phase)*lift;
    ctx.fillStyle=b.fill;
    ctx.fillRect(x-w/2,y-h/2,w,h);
    if(phase<.64&&fan>0){
      ctx.strokeStyle='rgba(255,255,255,'+(.74*fan*(1-smooth(phase/.64)))+')';
      ctx.lineWidth=Math.max(.65,side*.028);
      ctx.strokeRect(x-w/2,y-h/2,w,h);
    }
  }
}

export function drawArchive(ctx,story,layout,state,time,transition='turn') {
  const {logo,groups,assemble}=story;
  const {mark,w,h,bank,narrow}=layout;
  const scale=mark.w/logo.width;
  const ox=mark.x-mark.w/2,oy=mark.y-logo.height*scale/2;
  const dark=document.documentElement.dataset.theme==='dark';
  const pull=smooth((time-assemble)/(story.squares-assemble));
  const labelAlpha=1-smooth((time-assemble)/.31);
  const spacing=Math.min(w*.105,82);
  const side=Math.min(spacing*.68,48);
  if(time>=story.large) {
    for(const rect of logo.blocks) {
      ctx.fillStyle=rect.fill;
      ctx.fillRect(ox+rect.x*scale,oy+rect.y*scale,rect.width*scale,rect.height*scale);
    }
    return;
  }
  const frame={bank,w,h,ox,oy,scale,logo,elapsed:time-assemble};
  for(const group of groups){
    if(time>=assemble){
      if(transition==='layers'||transition==='wave'){
        unfoldLayers(ctx,group,frame,transition==='wave');
        continue;
      }
      if(transition==='band'){
        unfoldBand(ctx,group,frame);
        continue;
      }
    }
    const tx=w*.5+(group.index-(groups.length-1)*.5)*spacing,ty=h*.48;
    if(transition==='turn'&&time>=assemble){
      if(frame.elapsed<.82)turnStack(ctx,group,frame,tx,ty,side);
      else releaseSquares(ctx,group,frame,tx,ty,side);
      continue;
    }
    if(pull<1){
      for(const beat of group.items){
        if(time<beat.end)break;
        const {x,y,size,thickness,depth}=bank(beat);
        const layer=side/group.items.length;
        const offset=side/2-(beat.level+.5)*layer;
        brick(ctx,mix(x,tx,pull),mix(y,ty+offset,pull),mix(size,side,pull),
              mix(thickness,layer,pull),depth*(1-pull),group.color,beat.level>0);
      }
    }else if(time<story.squares+.25){
      ctx.fillStyle=group.color;
      ctx.fillRect(tx-side/2,ty-side/2,side,side);
    }else{
      for(const piece of group.pieces){
        const {target:b}=piece;
        const delay=.14*Math.abs((b.x/logo.width)-.5)*2+.08*piece.y;
        const t=ease((time-story.squares-.25-delay)/1.16);
        const px=mix(tx+(piece.x-.5)*side,ox+b.x*scale,t);
        const py=mix(ty+(piece.y-.5)*side,oy+b.y*scale,t)-Math.sin(Math.PI*t)*side*(.52+(1-piece.y)*.48);
        ctx.fillStyle=b.fill;
        ctx.fillRect(px,py,mix(piece.w*side+.25,b.width*scale,t),mix(piece.h*side+.25,b.height*scale,t));
      }
    }
  }
  if(state.stage==='compress'){
    const box=contraction(state,layout);
    if(box.solid>0){
      ctx.globalAlpha=box.solid;
      brick(ctx,box.x,box.y,box.size,box.thickness,box.depth,state.beat.shot.color,state.beat.level>0);
      ctx.globalAlpha=1;
    }
  }
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  ctx.fillStyle=dark?'#d5dce1':'#454d55';
  ctx.font=(narrow?'12':'14')+'px Inter, sans-serif';
  for(const group of groups){
    const first=group.items[0],anchor=bank(first);
    if(time<first.drop)continue;
    ctx.globalAlpha=labelAlpha*smooth(((time-first.drop)/first.span-.36)*2.3);
    ctx.fillText(group.name,anchor.labelX,anchor.labelY);
  }
  ctx.globalAlpha=1;
}

export function counter(entry){
  return pad(entry.ordinal)+' / '+pad(entry.day.indices.length);
}
export function tag(entry){
  const {day,event}=entry.shot;
  return 'Day '+pad(day)+' · '+event+' '+counter(entry);
}
