// Opt-in, local-only editing. Export changes against the original file rather
// than the live document, which contains generated charts, menus and canvases.
const style=document.createElement('link');
style.rel='stylesheet';style.href='edit.css';document.head.append(style);
const panel=document.createElement('aside');
panel.id='copy-editor';
panel.lang='ko';
panel.setAttribute('aria-label','문구 편집');
panel.innerHTML='<div class="edit-tools"><strong>문구 편집</strong><span role="status">원문 불러오는 중…</span><button data-action="preview" disabled>미리보기</button><button data-action="export" disabled>파일 저장</button></div>'+
  '<div class="edit-field" hidden><label for="copy-input">선택한 문구</label><textarea spellcheck="false" id="copy-input" rows="4"></textarea>'+
  '<p>**굵게** · *기울임* · ***굵은 기울임*** · Enter로 줄바꿈</p><div><button data-action="reset">이 문구 되돌리기</button><button data-action="done">완료</button></div></div>'+
  '<p class="edit-help">바꿀 제목이나 문단을 누르세요. 초안은 이 브라우저에만 저장됩니다.</p>';
document.body.append(panel);
const $=selector=>panel.querySelector(selector);
const status=$('[role=status]'),help=$('.edit-help'),field=$('.edit-field'),input=$('textarea');
const toggle=$('[data-action=preview]'),save=$('[data-action=export]');
const storageKey='seasoned-place:copy:1';
const entries=new Map();
let source,selected,preview=false,draft={};
try{draft=JSON.parse(localStorage.getItem(storageKey))||{};}catch{}

// Only formatting tokens below are accepted. Pasted HTML remains literal text.
function formatted(text){
  const holder=document.createElement('div');
  for(const part of text.split(/(\*\*\*[^*\n]+\*\*\*|\*\*[^*\n]+\*\*|\*[^*\n]+\*|\n)/)){
    if(part==='\n')holder.append(' ',document.createElement('br'));
    else if(part.length>2&&part.startsWith('*')&&part.endsWith('*')){
      const n=part.startsWith('***')?3:part.startsWith('**')?2:1;
      const el=document.createElement(n===1?'em':'strong');
      const inner=n===3?el.appendChild(document.createElement('em')):el;
      inner.textContent=part.slice(n,-n);
      holder.append(el);
    }else holder.append(part);
  }
  return holder;
}
function editableBlocks(){
  // The article's headings, paragraphs and captions do not nest. Keep source
  // offsets so downloads preserve everything outside the edited text verbatim.
  const seen=new Set(),template=document.createElement('template');
  for(const m of source.matchAll(/<(h[1-5]|p|figcaption|summary)\b[^>]*>([\s\S]*?)<\/\1>/gi)){
    template.innerHTML=m[0];
    const original=template.content.firstElementChild;
    if(!original?.textContent.trim()||original.matches('[aria-live],[role=status],.sr-only,[data-context-headline],[data-context-conclusion],[data-context-count],#module-title,#module-body,#quality-context,#match-description,#result-explanation'))continue;
    // Retain non-editable chapter numbers, task badges and trailing links.
    const before=m[2].match(/^(?:<span>\d\d<\/span>)?\s*/)[0];
    const after=m[2].match(/\s*(?:<(span|a|small)\b[^>]*>[^<]*<\/\1>)?$/)[0];
    const inner=m[2].slice(before.length,m[2].length-after.length);
    if(!inner.trim()||/<(?!\/?(?:em|strong)>|br>)/i.test(inner))continue;
    const node=[...document.querySelectorAll('main '+m[1])].find(e=>!seen.has(e)&&e.innerHTML===original.innerHTML);
    if(!node)continue;
    seen.add(node);
    const start=m.index+m[0].indexOf('>')+1+before.length;
    template.innerHTML=inner.replaceAll('<br>','\n').replace(/<\/?strong>/g,'**').replace(/<\/?em>/g,'*');
    const text=template.content.textContent.replace(/ +\n/g,'\n');
    const key=(node.closest('section[id]')?.id||'page')+'|'+m[1]+'|'+text;
    const value=Object.hasOwn(draft,key)&&typeof draft[key]==='string'&&draft[key].trim()?draft[key]:text;
    const entry={node,key,original:original.innerHTML,start,end:start+inner.length,text,value,before,after};
    entries.set(node,entry);
    node.dataset.copy='';
    render(entry);
  }
}
function render(entry){
  const {node,value,text,before,after}=entry;
  const changed=value!==text;
  // Before and after are fixed wrappers from the source. User input is
  // serialized from text nodes and the formatting elements created above.
  node.innerHTML=changed?before+formatted(value).innerHTML+after:entry.original;
  node.toggleAttribute('data-draft',changed);
}
function update(){
  const changes=[...entries.values()].filter(e=>e.text!==e.value);
  status.textContent=changes.length?'초안 '+changes.length+'개':'원문';
  save.disabled=!changes.length;
  try{
    localStorage.setItem(storageKey,JSON.stringify(Object.fromEntries(changes.map(e=>[e.key,e.value]))));
  }catch{status.textContent='자동 저장 불가';}
}
function show(node){
  selected=entries.get(node);
  document.querySelector('[data-editing]')?.removeAttribute('data-editing');
  field.hidden=!selected;
  if(selected){
    node.dataset.editing='';
    input.value=selected.value;
    input.focus({preventScroll:true});
    help.textContent='입력하면 이 브라우저에 자동 저장됩니다. 공개 페이지에는 반영되지 않습니다.';
    const r=node.getBoundingClientRect();
    if(r.bottom>panel.getBoundingClientRect().top-12)node.scrollIntoView({block:'start',behavior:'instant'});
  }else{
    help.textContent=preview?'초안을 미리 보는 중입니다. 공개 페이지에는 반영되지 않습니다.':'바꿀 제목이나 문단을 누르세요. 초안은 이 브라우저에만 저장됩니다.';
  }
}
input.oninput=()=>{
  if(!selected)return;
  selected.value=input.value.trim()||selected.text;
  render(selected);
  update();
};
$('[data-action=reset]').onclick=()=>{
  input.value=selected.text;input.oninput();input.focus();
};
$('[data-action=done]').onclick=()=>show(null);
toggle.onclick=()=>{
  preview=!preview;
  toggle.textContent=preview?'편집하기':'미리보기';
  document.body.classList.toggle('copy-mode',!preview);
  show(null);
};
save.onclick=()=>{
  let output=source;
  for(const entry of [...entries.values()].reverse()){
    if(entry.value===entry.text)continue;
    output=output.slice(0,entry.start)+formatted(entry.value).innerHTML+output.slice(entry.end);
  }
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([output],{type:'text/html;charset=utf-8'}));
  link.download='index.html';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  help.textContent='index.html을 내보냈습니다. 저장소 최상위의 index.html을 교체하고 main에 푸시하면 공개됩니다.';
};
document.addEventListener('click',e=>{
  const node=e.target.closest('[data-copy]');
  if(preview||!node||e.target.closest('a,button,input'))return;
  e.preventDefault();e.stopPropagation();
  show(node);
},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&selected)show(null);
});
try{
  const response=await fetch('./',{cache:'no-store'});
  if(!response.ok)throw Error();
  source=await response.text();
  editableBlocks();
  if(!entries.size)throw Error();
  document.body.classList.add('copy-mode');
  toggle.disabled=false;
  update();
}catch{
  status.textContent='원문 로드 실패';
  help.textContent='페이지를 새로고침해 주세요. 기존 초안은 유지됩니다.';
}
