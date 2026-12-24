const $=selector=>document.querySelector(selector);
const panels=[...document.querySelectorAll('.task-outcome')];
function select(panel){
  const group=panel.closest('.result-group');
  for(const tab of group.querySelectorAll('.outcome-tabs button')){
    const target=document.getElementById(tab.getAttribute('aria-controls'));
    const active=target===panel;
    tab.setAttribute('aria-selected',active);
    tab.tabIndex=active?0:-1;
    target.hidden=!active;
  }
}
for(const panel of panels){
  document.getElementById(panel.getAttribute('aria-labelledby')).onclick=()=>{
    select(panel);
    history.replaceState(history.state,'','#'+panel.id);
  };
}
function openResult(){
  const target=document.getElementById(location.hash.slice(1));
  const panel=target?.closest('.task-outcome');
  if(!panel)return;
  select(panel);
  (target===panel?panel.closest('.result-group'):target).scrollIntoView({behavior:'instant'});
}
addEventListener('hashchange',openResult);
// The browser's initial fragment scroll can follow tab initialization.
if(document.readyState==='complete')openResult();
else addEventListener('load',openResult,{once:true});

// Match the manuscript's comparison: ground-truth trajectories in ST1,
// the LLM variants in ST2 and ST3. Keep the two evaluation splits separate.
const metrics={
  st1:{column:9,unit:'%',label:'Change accuracy',
    finding:'When events occur at their usual times, change accuracy is 62.3% with or without event labels. When they occur at unexpected times, adding these labels raises accuracy from 46.8% to 59.5%.'},
  st2:{column:4,unit:'%',label:'Location accuracy',
    finding:'The visit time helps locate unseen objects when events occur at their usual times. When events occur at unexpected times, adding the visit time lowers accuracy from 47.7% to 39.5%. Adding event labels then raises it to 79.9%.'},
  st3:{column:4,unit:'',label:'Event-set F1',
    finding:'Labels from earlier visits help the model infer which events occurred between visits. They raise F1 from 59.3 to 88.9 for events at usual times and from 65.5 to 87.4 for events at unexpected times.'}
};
const conditions={
  st1:['Last map','History (time)','History (time, events)'],
  st2:['History','History (time)','History (time, events)'],
  st3:['History','History (time)','History (time, past events)']
};
function scoresFor(key,table){
  const {column,unit,label,finding}=metrics[key];
  const [original,shifted]=table.map(rows=>rows.slice(-3).map(row=>row[column]));
  const cell=value=>'<td><div class="score-cell"><div aria-hidden="true"><i style="width:'+value+'%"></i></div><b>'+value+unit+'</b></div></td>';
  const rows=conditions[key].map((name,i)=>'<tr><th scope="row">'+name+'</th>'+cell(original[i])+cell(shifted[i])+'</tr>');
  $('[data-scores='+key+']').innerHTML='<table><thead><tr><th scope="col">'+label+'</th><th scope="col">In-distribution <span>(Events at usual times)</span></th><th scope="col">Out-of-distribution <span>(Events at unexpected times)</span></th></tr></thead><tbody>'+rows.join('')+'</tbody></table><p>'+finding+'</p>';
}
try{
  const data=await fetch('assets/task-results.json').then(r=>r.json());
  for(const key of Object.keys(metrics))scoresFor(key,data[key]);
}catch{
  for(const el of document.querySelectorAll('[data-scores]'))el.textContent='See the manuscript for the reported scores.';
}
