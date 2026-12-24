// Figure 4 panels are from the manuscript PDF. Text and connectors scale with
// the individual examples. These are task definitions, not method predictions.
function panel(file,x,y,w,h){
  return `<image href="assets/tasks/${file}.png" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
}

function frames(visit){
  // Keep all three frames visible even in a narrow column.
  return [1,2,3].map((i)=>{
    const x=(i-1)*102,y=(i-1)*55;
    return `<g transform="translate(${x} ${y})">
      <rect x="-3" y="-3" width="380" height="240" fill="white" stroke="#8b9aa6" stroke-width="1.5"/>
      ${panel(visit+'-frame-'+i,0,0,374,234)}
    </g>`;
  }).join('');
}

// Centers of the three correspondence markers in Fig. 4a, measured in
// the original 757 × 377 pixel coordinates of each visit.
const matches=[[126,243,119,235],[294,81,437,83],[638,240,471,134]];
function visits(linked){
  const pairs=matches.map(([ax,ay,bx,by])=>{
    const y=by+408;
    return `<path d="M${ax} ${ay} L${bx} ${y}" fill="none" stroke="white" stroke-width="13"/>
      <path d="M${ax} ${ay} L${bx} ${y}" fill="none" stroke="#384752" stroke-width="6.5"/>
      <circle cx="${ax}" cy="${ay}" r="13"/><circle cx="${bx}" cy="${y}" r="13"/>`;
  }).join('');
  return `<text x="28" y="129">Visit A</text><text x="28" y="359">Visit B</text>
    <g transform="translate(188 14) scale(.56)">
      ${panel('visit-a',0,0,757,377)}
      ${panel('visit-b',0,408,757,377)}
      <g fill="#18242b" stroke="white" stroke-width="5">${linked?pairs:''}</g>
    </g>`;
}

// The two runs of colors on either side of the ellipsis follow Fig. 4b.
const colors=['#0072b2','#d55e00','#cc79a7','#009e73','#e69f00','#56b4e9','#999','#f0e442','#bcbcbc'];
function historyStrip(){
  const sections=[[0,1,2,3,4,4,5,4,4,6,0,1,2,3,4],[7,5,3,7,6,0,1,2,3,4,7,7,7,8,6,0]];
  const bands=sections.map((ids,s)=>ids.map((id,i)=>
    `<rect x="65" y="${s*193+i*11+61}" width="54" height="9.8" fill="${colors[id]}"/>`
  ).join('')).join('');
  return `<text x="92" y="42" text-anchor="middle">History</text>${bands}
    <g fill="#65727e"><circle cx="92" cy="231" r="2.6"/><circle cx="92" cy="239" r="2.6"/><circle cx="92" cy="247" r="2.6"/></g>
    <path d="M180 238h36m-18-18v36" fill="none" stroke="#65727e" stroke-width="3"/>`;
}

function events(x,y,scale){
  return `<g transform="translate(${x} ${y}) scale(${scale})" font-size="35" font-weight="550">
    <text x="-40" text-anchor="end" fill="#cb5600">Meeting</text>
    <path d="M-21-11H18M8-21l11 10L8-1" stroke="#42505a" stroke-width="3" fill="none"/>
    <text x="40" fill="#ba528c">Meal</text>
  </g>`;
}

// The monitor is #50 in the history. CT1 intentionally has no global ID.
// Endpoints are measured on the instance rasters underlying Figure 4.
function pin(x,y,u,v,label,color='#253443'){
  const w=label.length*14.2+42;
  return `<path d="M${x} ${y} L${u} ${v}" fill="none" stroke="white" stroke-width="9"/>
    <path d="M${x} ${y} L${u} ${v}" fill="none" stroke="${color}" stroke-width="4"/>
    <circle cx="${x}" cy="${y}" r="9" fill="${color}" stroke="white" stroke-width="4"/>
    <rect x="${u-w/2}" y="${v-25}" width="${w}" height="50" rx="9" fill="${color}"/>
    <text text-anchor="middle" x="${u}" y="${v+9}" fill="white" font-size="27">${label}</text>`;
}
function sessionMap(){
  return panel('visit-a',14,53,772,384)+pin(314,132,154,52,'Session-local ID');
}
function seasonedMap(){
  return panel('current',14,53,772,384)+pin(312,130,161,52,'Persistent ID #50','#00689d')
    +'<text x="26" y="439" font-size="27" fill="#00689d">Same monitor as in the history</text>';
}
// Both rasters in Fig. 4b use the same crop. These paths follow the Office
// visibility mask in design_final_05.py (Day 09, after the meal), at width 772.
function completedMap(){
  return `<g transform="translate(14 42)">
    ${panel('current',0,0,772,384)}
    <path class="known-region" d="M262,64 250,65 202,80 200,83 199,98 58,134 58,176 13,188 13,236 4,238 4,249 98,342 105,340 117,351 359,290 360,281 370,266 386,262 386,257 393,254 380,237 333,192 333,175 297,139 272,137 273,95 268,95 268,82 264,81Z" fill="#fff" opacity=".33"/>
    <g class="partial-cover">${panel('partial',0,0,772,384)}</g>
    <path class="predicted-region" d="M573,7 546,14 542,13 538,16 538,26 529,29 529,43 520,45 500,25 487,27 485,24 485,27 480,29 477,21 474,19 471,32 426,43 424,40 420,40 419,45 411,45 411,47 393,52 386,47 372,51 365,59 361,55 349,57 347,63 337,66 336,80 328,72 328,50 268,64 268,95 273,95 273,137 297,138 333,175 333,192 381,237 393,254 387,257 386,262 371,266 360,281 359,289 368,288 459,380 767,302 767,241 764,238 764,194 751,181 738,184 737,173 699,137 683,141 682,157 675,150 673,150 673,148 634,109 634,63 609,39 591,43 590,24Z" fill="none" stroke="#0072b2" stroke-width="3.6" stroke-linejoin="round"/>
  </g>`;
}

function interval(){
  // The two event types are the output. The endpoint markers bound the query.
  return `<g text-anchor="middle" fill="#40535f">
    <text x="135" y="162" font-size="32">Previous visit</text>
    <text x="666" y="162" font-size="32">Current visit</text>
    <path d="M135 191V226 M666 191V226" stroke="#93a5b1" stroke-width="3"/>
    <g fill="#889ba8"><circle cx="49" cy="236" r="4"/><circle cx="68" cy="236" r="4"/><circle cx="87" cy="236" r="4"/></g>
    <path d="M135 236H666 M636 221L657 236L636 251" stroke="#506773" fill="none" stroke-width="4" stroke-linejoin="round"/>
    <g stroke="#fff" stroke-width="5">
      <circle cx="135" cy="236" r="12"/><circle cx="666" cy="236" r="12"/>
      <circle cx="300" cy="236" r="17" fill="#d55e00"/><circle cx="500" cy="236" r="17" fill="#cc79a7"/>
    </g>
    <text x="300" y="316" fill="#bd5000" font-size="41" font-weight="600">Meeting</text>
    <path d="M396 303H433 M421 291L433 303L421 315" stroke="#506773" fill="none" stroke-width="3.5" stroke-linejoin="round"/>
    <text x="500" y="316" fill="#ac5183" font-size="41" font-weight="600">Meal</text>
  </g>`;
}
const tasks={
  ct1:{
    verb:'Build',
    input:['Sensor measurements from one visit, plus the camera trajectory if known.',
      'Three camera frames from a single visit to the office.',
      ()=>'<g transform="translate(76 36) scale(1.12)">'+frames('visit')+'</g>'],
    output:['A 3D semantic map with IDs local to this visit. SLAM also estimates the camera trajectory.',
      'The monitor receives an ID that is valid only within this visit.',sessionMap]
  },
  ct2:{
    verb:'Match',
    input:['Maps or sensor measurements from two visits. Each map has its own object IDs and coordinate frame.',
      'The office maps from visits A and B before association.',()=>visits(false)],
    output:['Object matches, 6DoF motion for moved objects and a list of objects that appeared or disappeared.',
      'Three example lines connect the same objects across the two maps.',()=>visits(true)]
  },
  st1:{
    verb:'Build',
    input:['Past maps, recent events and new sensor measurements, plus the camera trajectory if known.',
      'A history of color-coded visits, a meeting followed by a meal, and current camera frames.',
      ()=>historyStrip()+events(543,69,1)+'<g transform="translate(256 106) scale(.89)">'+frames('current')+'</g>'],
    output:['A 3D map in the same reference frame as earlier visits. Objects keep their IDs across visits. SLAM also estimates the trajectory.',
      'Monitor #50 keeps the ID it had in earlier maps.',seasonedMap]
  },
  st2:{
    verb:'Predict',
    input:['The history of the room, recent events and a partial map. Hatching marks the region outside the current view.',
      'Earlier visits, the meeting and meal, and a map with only the desk area visible.',
      ()=>historyStrip()+events(543,79,1)+panel('partial',245,121,540,270)],
    output:['The blue outline marks the predicted region. Each unseen object is assigned to a support or container, or marked absent.',
      'The blue outline marks the part of the room completed from history and recent events.',completedMap]
  },
  st3:{
    verb:'Infer',
    input:['The history of the room and its current map. The events since the last visit are unknown.',
      'The current room layout and earlier visits, without the intervening event labels.',
      ()=>historyStrip()+panel('current',240,99,548,273)],
    output:['The sequence of events that took place between visits.',
      'Between the previous and current visits, a meeting took place, followed by a meal.',interval]
  }
};

// On mobile the output can start below the fold. Play the reveal once
// when it becomes visible, including when arriving via a Figure 4 link.
const reveal=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(entry.intersectionRatio<.4)continue;
    entry.target.classList.remove('await-reveal');
    reveal.unobserve(entry.target);
  }
},{threshold:.4});

function illustration(container,heading,description,content){
  const button=document.createElement('button');
  button.type='button';
  button.className='task-art';
  button.setAttribute('aria-label','Enlarge '+heading+'. '+description);
  button.innerHTML=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 468" role="img" aria-label="${description}">${content()}</svg>`;
  button.onclick=()=>{
    const dialog=document.getElementById('enlarge');
    const copy=button.firstElementChild.cloneNode(true);
    copy.classList.add('task-detail');
    dialog.querySelector('#enlarge-label').textContent=heading;
    dialog.querySelector('.enlarged-view').append(copy);
    dialog.addEventListener('close',()=>copy.remove(),{once:true});
    dialog.showModal();
  };
  if(container.firstElementChild)reveal.unobserve(container.firstElementChild);
  container.replaceChildren(button);
  if(content===completedMap){
    button.classList.add('await-reveal');
    reveal.observe(button);
  }
}
export function showTask(key,element){
  const task=tasks[key];
  element.querySelector('.task-category').textContent=key.toUpperCase();
  element.querySelector('.task-verb').textContent=task.verb;
  for(const side of ['input','output']){
    const [copy,description,content]=task[side];
    element.querySelector('.task-'+side).textContent=copy;
    const heading=document.querySelector('#task-'+key).textContent.trim()+' · '+(side==='input'?'Input':'Output');
    illustration(element.querySelector('.'+side+'-image'),heading,description,content);
  }
}
