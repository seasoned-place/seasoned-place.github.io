import {scrub} from './scrub.js';
import {camera,clamp,colors,ink,packed,render} from './cloud.js';
import {pair} from './pair.js';

const W=1100,H=620;
const smooth=t=>(t=clamp(t),t*t*(3-2*t));
const lerp=(x,y,t)=>x+(y-x)*t;
const blend=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));
const root='assets/stages/';
const cloud=name=>packed(root+name+'.bin');
const photo=async name=>{
  const img=new Image();
  img.src='assets/'+name;
  await img.decode();
  return img;
};
const json=path=>fetch('assets/'+path).then(r=>r.json());
function dot(ctx,[x,y],color,r=4){
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle=color;ctx.fill();
}
function link(ctx,a,b,color,t){
  if(t<=0)return;
  const p=blend(a,b,smooth(t));
  ctx.lineWidth=2.2;
  ctx.strokeStyle=color;
  ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...p);ctx.stroke();
  dot(ctx,a,color,5);dot(ctx,p,color,5);
}
function tag(ctx,text,x,y,color=ink()){
  ctx.font='500 27px Inter,sans-serif';ctx.textAlign='center';ctx.fillStyle=color;
  ctx.fillText(text,x,y);
}
function fade(ctx,alpha,paint){
  ctx.save();ctx.globalAlpha=clamp(alpha);paint();ctx.restore();
}
function frame(ctx,img,x,y,w,h){
  ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,10);ctx.clip();
  ctx.drawImage(img,x,y,w,h);ctx.restore();
}
const names={mapper:'semantic SLAM',matcher:'cross-session matcher'};
const film={
  mapper:[
    ['Per-frame perception','YOLOE segments objects in each RGB frame. Depth lifts the masks into 3D. DeDoDe supplies keypoints, while DINOv3 and SigLIP 2 describe object appearance.','RGB-D → instance masks and 3D points'],
    ['Tracking','Keypoint matches between frames give an initial camera pose. The tracker associates the detected monitor with instance #293 and uses its landmark matches to refine the pose.','Frame-to-frame matching and pose refinement'],
    ['Local mapping','The monitor has two IDs. After local bundle adjustment refines keyframe poses and landmarks, map refinement uses surface overlap and appearance to merge #295 into #293.','Two instances → one monitor'],
    ['Loop closure','On a revisit, the system recognizes an earlier keyframe. Pose-graph optimization distributes the correction along the trajectory, reducing accumulated drift.','Estimated camera trajectory · top view']
  ],
  matcher:[
    ['Map alignment','Point-to-plane ICP with a Tukey loss aligns the Work and Meeting session maps. The matcher can now compare object surfaces in a shared coordinate frame.','Blue · Work     /     Orange · Meeting'],
    ['Object association','The sofa block matches in place. For the stool, depth images show that its old location is now empty. The matcher uses appearance to find its counterpart elsewhere.','In-place matches and depth evidence'],
    ['Scene delta estimation','The matcher scores candidate rigid motions against the no-motion hypothesis. Here the stool moved, while the sofa block stayed in place. The scene delta also records additions and removals.','Blue · Work     /     Orange · Meeting']
  ]
};

// Show both parts of a single module on one continuous time axis.
function paired(first,second){
  return t=>t<.5?first(2*t):second(2*t-1);
}

function loopClosure(ctx,solve){
  const {before,after}=solve;
  const x=before.map(p=>p[0]),y=before.map(p=>p[1]);
  const cx=(Math.min(...x)+Math.max(...x))/2,cy=(Math.min(...y)+Math.max(...y))/2;
  const scale=Math.min(500/(Math.max(...x)-Math.min(...x)),420/(Math.max(...y)-Math.min(...y)));
  const a=before.at(-1),b=after.at(-1);
  const plan=([u,v])=>[290+(u-cx)*scale,300-(v-cy)*scale];
  const zoom=([u,v])=>[838+(u-(a[0]+b[0])/2)*560,296-(v-(a[1]+b[1])/2)*560];
  function path(points,project,color,width,dashed=false){
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineJoin='round';ctx.setLineDash(dashed?[10,7]:[]);
    ctx.beginPath();
    points.forEach((pt,i)=>i?ctx.lineTo(...project(pt)):ctx.moveTo(...project(pt)));
    ctx.stroke();ctx.setLineDash([]);
  }
  return t=>{
    ctx.clearRect(0,0,W,H);
    const k=smooth((t-.18)*1.85),now=before.map((q,i)=>blend(q,after[i],k));
    tag(ctx,'Office · Day 15',290,49);tag(ctx,'Revisit · Keyframe 385',838,49);
    path(before,plan,'#8998a5',3,true);path(now,plan,colors()[0],4);
    dot(ctx,plan(now[264]),colors()[1],9);
    dot(ctx,plan(now.at(-1)),colors()[0],8);
    ctx.save();ctx.beginPath();ctx.roundRect(600,84,470,420,15);ctx.clip();
    path(before.slice(-27),zoom,'#8998a5',5,true);
    path(now.slice(-27),zoom,colors()[0],6);
    dot(ctx,zoom(a),'#8998a5',11);dot(ctx,zoom(now.at(-1)),colors()[0],12);
    ctx.restore();
    tag(ctx,'Earlier keyframe 264',290,568,colors()[1]);
    tag(ctx,'Before',735,568,'#8998a5');tag(ctx,'Corrected',925,568,colors()[0]);
  };
}

// All three monitor clouds are in the tracking camera's coordinates. The
// second observation starts in its own camera and returns to the common one.
function monitorView(record,center,width,amount=0){
  const {merge,crop,intrinsics:[fx,fy,cx,cy]}=record;
  const [x,y,w]=blend(crop,merge.crop,amount);
  const scale=width/w,left=center-width/2,top=326-width/2;
  const pixel=([u,v])=>[left+(u-x+.5)*scale,top+(v-y+.5)*scale];
  const [u,v]=pixel([cx,cy]);
  const angle=Math.hypot(...merge.rotation);
  const [i,j,k]=merge.rotation.map(d=>d/angle);
  const c=Math.cos(angle*amount),s=Math.sin(angle*amount),r=1-c;
  const [tx,ty,tz]=merge.translation.map(d=>d*amount);
  // The renderer uses negative camera depth, and pixel coordinates increase down.
  const cam={m:[c+i*i*r,i*j*r-k*s,i*k*r+j*s,
                j*i*r+k*s,c+j*j*r,j*k*r-i*s,
                -(k*i*r-j*s),-(k*j*r+i*s),-(c+k*k*r)],u:tx,v:ty,
    lens:{fx:fx*scale,fy:fy*scale,cx:u,cy:v,offset:tz,weight:1}};
  function observation(ctx,image){
    ctx.save();
    ctx.beginPath();ctx.roundRect(left,top,width,width,14);ctx.clip();
    ctx.drawImage(image,x,y,w,w,left,top,width,width);
    ctx.restore();
  }
  return {cam,pixel,observation};
}

async function mapperStages(canvas){
  const ctx=canvas.getContext('2d');
  const record=await json('stages/landmarks.json');
  const {frame:fid,merge,instance}=record;
  const rgb=n=>photo('stages/frame-'+n+'.webp');
  const [current,previous,other,mask,points,prior,old,fresh,online]=await Promise.all([
    rgb(fid),rgb(record.previous),rgb(merge.view),photo('stages/instances.png'),
    cloud('detections'),cloud('monitor-prior'),cloud('monitor-'+instance),
    cloud('monitor-'+merge.absorbed),json('online/record.json')
  ]);
  // The lifted observations are in camera coordinates (x right, y down, z forward).
  for(let i=0;i<points.length;i+=4){
    const y=points[i+1];points[i+1]=points[i+2];points[i+2]=-y;
  }
  // Carry the monitor's blue mask through tracking and the merge.
  const onMonitor=(_,i)=>points[i-i%4+3]===instance;
  const monitor=points.filter(onMonitor),otherObjects=points.filter((v,i)=>!onMonitor(v,i));
  const [fx,fy,cx,cy]=record.intrinsics;
  const left=monitorView(record,275,444),right=monitorView(record,825,444);
  const outline=record.contour.map(left.pixel);
  const landmarkPairs=record.selected.map(i=>{
    const [x,y,X,Y,Z]=record.points[i];
    return [left.pixel([x,y]),right.pixel([cx+fx*X/Z,cy+fy*Y/Z])];
  }).sort((a,b)=>a[0][1]-b[0][1]);
  const frames=[
    t=>{
      // First expose the points in the RGB camera's own pixel coordinates.
      // Hold the pose through the crossfade, then orbit and reduce perspective.
      const reveal=smooth((t-.365)/.14),p=smooth((t-.505)/.445);
      if(reveal>0){
        const cam=camera(0,0,1,[-.18*p,1.2*p,-.11*p],.21*p,.25*p);
        const f=fx*W/1270;
        cam.lens={fx:f,fy:lerp(fy*H/715,f,p),
          cx:lerp((cx+.5)*W/1270,W*.5,p),cy:lerp((cy+.5)*H/715,H*.5,p),
          weight:1-p,offset:p*f/355};
        render(canvas,[{cloud:otherObjects,cam,radius:4.1},{cloud:monitor,cam,radius:4.1,color:colors()[0]}]);
      }
      if(reveal<1)fade(ctx,1-reveal,()=>{
        ctx.drawImage(current,0,0,W,H);
        ctx.save();ctx.scale(W/1270,H/715);
        ctx.beginPath();ctx.rect(0,0,1270*smooth(t*3.3),715);ctx.clip();
        ctx.drawImage(mask,0,0);
        for(const point of record.keypoints)dot(ctx,point,'#fff',2.5);
        ctx.restore();
      });
    },
    t=>{
      ctx.clearRect(0,0,W,H);
      const w=518,h=292;
      frame(ctx,previous,18,151,w,h);frame(ctx,current,564,151,w,h);
      tag(ctx,'Frame '+record.previous,277,112);tag(ctx,'Frame '+fid,823,112);
      record.matches.forEach(([x,y,u,v],j)=>{
        const a=[18+x*w/1270,151+y*h/715],b=[564+u*w/1270,151+v*h/715];
        link(ctx,a,b,j%2?'#00ba9d':'#f9ad47',smooth((t-.45*j/record.matches.length)*3));
      });
      tag(ctx,'Frame-to-frame correspondences',550,525);
    },
    t=>{
      const overlay=smooth((t-.65)/.23);
      const blue=colors()[0];
      render(canvas,[{cloud:prior,cam:right.cam,color:blue,radius:3.9}]);
      // Keep the actual detection on the left. Reveal the same view under
      // the projected prior on the right so the silhouette can be checked.
      fade(ctx,overlay,()=>{
        ctx.globalCompositeOperation='destination-over';
        right.observation(ctx,current);
      });
      left.observation(ctx,current);
      ctx.beginPath();
      for(const [x,y] of outline)ctx.lineTo(x,y);
      ctx.closePath();ctx.lineJoin='round';
      ctx.fillStyle='#56b4e922';ctx.fill();
      ctx.strokeStyle='#74d4ff';ctx.lineWidth=3;ctx.stroke();
      tag(ctx,'Detection',275,69);
      tag(ctx,'Map instance #'+instance,825,69);
      landmarkPairs.forEach(([a,b],j)=>{
        const progress=smooth((t-.33*j/landmarkPairs.length)*5);
        if(!progress)return;
        const end=blend(a,b,progress);
        fade(ctx,1-overlay,()=>{
          ctx.lineWidth=1.8;ctx.strokeStyle='#d6862cbc';
          ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...end);ctx.stroke();
        });
        for(const p of [a,end]){
          dot(ctx,p,'#fff',6);dot(ctx,p,'#eb8125',4.3);
        }
      });
    },
    t=>{
      const reveal=smooth((t-.06)/.16),turn=smooth((t-.32)/.24),join=smooth((t-.51)/.28);
      const x=lerp(275,550,join),w=lerp(444,490,join);
      const a=monitorView(record,x,w),b=monitorView(record,W-x,w,1-turn);
      const [blue,orange]=colors();
      render(canvas,[{cloud:old,cam:a.cam,color:blue,radius:3.7},
                     {cloud:fresh,cam:b.cam,color:orange,radius:3.7}]);
      // The two partial maps move into a common camera, without a fitted
      // translation or a separate scale adjustment for either point cloud.
      if(t<.32){
        const photos=()=>{a.observation(ctx,current);b.observation(ctx,other);};
        fade(ctx,1-smooth((t-.19)/.13),()=>{
          ctx.globalCompositeOperation='destination-over';photos();
        });
        fade(ctx,1-reveal,photos);
      }
      fade(ctx,1-smooth((t-.52)/.1),()=>{
        tag(ctx,'Instance #'+instance,275,69,blue);
        tag(ctx,'Instance #'+merge.absorbed,825,69,orange);
      });
      fade(ctx,smooth((t-.69)/.1),()=>tag(ctx,'Merged instance #'+merge.survivor,550,53));
    }
  ];
  return [frames[0],t=>t<.33?frames[1](t/.33):frames[2]((t-.33)/.67),frames[3],loopClosure(ctx,online.solves[1])];
}
async function matcherStages(canvas){
  const ctx=canvas.getContext('2d');
  const [{a,b,evidence},sa,sb,ka,kb,depth]=await Promise.all([
    pair(),...['sa','sb','ka','kb'].map(cloud),photo('stages/depth-frame.webp')
  ]);
  const T=evidence.motion,angle=Math.atan2(T[1][0],T[0][0]),moving=sa.slice();
  const pivot=[-2.94,-2.99,.31];
  const end=T.slice(0,3).map(row=>row[0]*pivot[0]+row[1]*pivot[1]+row[2]*pivot[2]+row[3]);
  const frames=[
    t=>{
      const p=smooth((t-.12)*1.6),scale=lerp(46,66,p);
      render(canvas,[a,b].map((cloud,i)=>({cloud,color:colors()[i],radius:1.85,
        cam:camera(550+(i?1:-1)*(1-p)*262,308,scale,[-.73,-.61,.83],-.2+t*.2,.91)})));
    },
    t=>{
      const cam=camera(550,310,198,[-3.48,-2.3,.34],-.3+t*.48,1.01);
      render(canvas,[ka,kb,sa,sb].map((cloud,i)=>({cloud,cam,color:colors()[i%2],radius:2.65,
        limit:i%2?Math.round(cloud.length/4*smooth(t*2.5))*4:cloud.length})));
      tag(ctx,'Sofa block',231,237);tag(ctx,'Stool',844,477);
      link(ctx,[312,249],cam.project([-3.5,-2.02,.4]),ink(),t*6);
      link(ctx,[794,465],cam.project([-2.96,-3.06,.39]),ink(),(t-.27)*5);
    },
    t=>{
      ctx.drawImage(depth,0,0,W,H);
      const count=Math.round(smooth(t*1.7)*evidence.projections.length);
      for(const [x,y,status] of evidence.projections.slice(0,count)){
        const pt=[x*W/1270,y*H/715];
        dot(ctx,pt,'white',4.5);dot(ctx,pt,['#9c9c9c','#162329','#da1972'][status],3.2);
      }
    },
    t=>{
      // Interpolate only the display of the recorded rigid transform.
      const p=smooth((t-.17)*1.64),c=Math.cos(angle*p),s=Math.sin(angle*p),target=blend(pivot,end,p);
      for(let i=0;i<sa.length;i+=4){
        const x=sa[i]-pivot[0],y=sa[i+1]-pivot[1];
        moving[i]=target[0]+x*c-y*s;moving[i+1]=target[1]+x*s+y*c;
        moving[i+2]=target[2]+sa[i+2]-pivot[2];
      }
      const cam=camera(550,300,700,blend([-3.23,-2.8,.32],end,p),-.09+.24*t,.32);
      render(canvas,[moving,sb].map((cloud,i)=>({cloud,cam,color:colors()[i],radius:3.2})));
    }
  ];
  return [frames[0],paired(frames[1],frames[2]),frames[3]];
}
const motion=matchMedia('(prefers-reduced-motion: reduce)');
function connect(root){
  const kind=root.dataset.walkthrough;
  const stages=film[kind],tabs=[...root.querySelectorAll('[role=tab]')];
  const canvas=root.querySelector('canvas'),toggle=root.querySelector('.stage-play');
  const $=s=>root.querySelector(s);
  canvas.width=W;canvas.height=H;
  let drawings,current=0,elapsed=0,playing=!motion.matches,visible=false,last=0,frame=0;
  let poster=motion.matches;
  const duration=7200;
  const track=document.createElement('div');
  track.className='transport stage-track';
  track.innerHTML='<input type="range" min="0" value="0" step="10" aria-label="'+names[kind]+' playback position"><output></output>';
  $('.stage-controls').before(track);
  const seek=track.querySelector('input'),clock=track.querySelector('output');
  seek.max=stages.length*duration;
  scrub(seek,{
    start(){playing=poster=false;},
    move(ms){
      current=Math.min(Math.floor(ms/duration),stages.length-1);
      elapsed=ms-current*duration;
      describe();refresh();
    }
  });
  const still=()=>duration*(kind==='mapper'?[.36,.68,.9,.82][current]:.82);
  function describe(){
    const [title,body,tag]=stages[current];
    tabs.forEach((b,i)=>{b.setAttribute('aria-selected',i===current);b.tabIndex=i===current?0:-1;});
    $('.stage-panel').setAttribute('aria-labelledby',tabs[current].id);
    $('.stage-counter').textContent='0'+(current+1)+' / 0'+stages.length;
    $('h4').textContent=title;$('.stage-description p').textContent=body;
    $('.stage-key').textContent=tag;
    canvas.setAttribute('aria-label',title+'. '+tag);
  }
  function draw(){
    const p=elapsed/duration;
    const ms=current*duration+elapsed;
    seek.value=ms;
    clock.textContent=(ms/1000).toFixed(1)+' / '+(seek.max/1000).toFixed(1)+' s';
    seek.setAttribute('aria-valuetext',stages[current][0]+' · '+clock.textContent);
    drawings?.[current](p);
    tabs[current].style.setProperty('--progress',p*100+'%');
    toggle.textContent=playing?'Pause':'Play';
    toggle.setAttribute('aria-label',(playing?'Pause ':'Play ')+names[kind]+' stages');
  }
  function tick(now){
    if(!last||now-last>=15){
      if(last)elapsed+=Math.min(now-last,160);
      last=now;
      if(elapsed>=duration){current=(current+1)%stages.length;elapsed=0;describe();}
      draw();
    }
    frame=requestAnimationFrame(tick);
  }
  function refresh(){
    cancelAnimationFrame(frame);last=0;
    if(!drawings)return;
    draw();
    if(playing&&visible&&!document.hidden)frame=requestAnimationFrame(tick);
  }
  tabs.forEach((b,i)=>b.onclick=()=>{
    current=i;poster=!playing;elapsed=playing?0:still();describe();refresh();
  });
  toggle.onclick=()=>{
    if(poster){elapsed=0;poster=false;}
    playing=!playing;refresh();
  };
  document.addEventListener('visibilitychange',refresh);
  document.addEventListener('themechange',refresh);
  motion.addEventListener('change',()=>{if(motion.matches){playing=false;poster=true;elapsed=still();refresh();}});
  describe();
  if(!playing)elapsed=still();
  let pending;
  new IntersectionObserver(async ([entry])=>{
    visible=entry.isIntersecting;
    if(visible&&!drawings){
      $('.stage-note').textContent='Loading recorded examples…';
      try{
        pending??=(kind==='mapper'?mapperStages:matcherStages)(canvas);
        drawings=await pending;
        $('.stage-note').textContent='';
      }catch{
        pending=null;$('.stage-note').textContent='The recorded examples could not load. Scroll back to retry.';
      }
    }
    refresh();
  },{threshold:.1}).observe(root);
}
document.querySelectorAll('[data-walkthrough]').forEach(connect);
