const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const scenes = new Set();
const neutral = () => document.documentElement.dataset.theme === 'dark' ? [.88,.91,.93] : [.17,.21,.25];
// Highlight the chapter containing the top of the reading area.
const nav=$('#chapters'),menu=$('#chapters-toggle');
const chapterLinks=$$('a',nav).map(link=>({link,section:$(link.hash)}));
let selected;
function highlightChapter(){
  const line=Math.min(190,innerHeight*.27);
  const active=chapterLinks.find(({section})=>{
    const rect=section.getBoundingClientRect();
    return rect.top<=line&&rect.bottom>line;
  })?.link;
  if(selected===active)return;
  selected?.removeAttribute('aria-current');
  active?.setAttribute('aria-current','location');
  selected=active;
}
const closeMenu=()=>menu.setAttribute('aria-expanded','false');
menu.addEventListener('click',()=>menu.setAttribute('aria-expanded',String(menu.getAttribute('aria-expanded')!=='true')));
nav.addEventListener('click',closeMenu);
document.addEventListener('click',e=>{if(!menu.contains(e.target))closeMenu();});
document.addEventListener('focusin',e=>{if(!nav.contains(e.target)&&!menu.contains(e.target))closeMenu();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&menu.getAttribute('aria-expanded')==='true'){closeMenu();menu.focus();}
});
addEventListener('scroll',highlightChapter,{passive:true});
addEventListener('resize',()=>{closeMenu();highlightChapter();});
highlightChapter();

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  try { localStorage.setItem('seasoned-theme', theme); } catch {}
  $('#theme-toggle').setAttribute('aria-pressed', String(theme === 'dark'));
  $('#theme-toggle').setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#14181c' : '#fafbfc';
  for (const scene of scenes) scene.requestRender();
  document.dispatchEvent(new Event('themechange'));
}
$('#theme-toggle').addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));
setTheme(document.documentElement.dataset.theme || 'light');

$$('.task-tabs, .outcome-tabs, .stage-nav, .figure-picker').forEach(list => list.addEventListener('keydown', e => {
  const buttons = $$('[role=tab]', list), index = buttons.indexOf(document.activeElement);
  if (index < 0) return;
  let next;
  if (['ArrowRight', 'ArrowDown'].includes(e.key)) next = (index + 1) % buttons.length;
  if (['ArrowLeft', 'ArrowUp'].includes(e.key)) next = (index - 1 + buttons.length) % buttons.length;
  if (e.key === 'Home') next = 0; if (e.key === 'End') next = buttons.length - 1;
  if (next != null) { e.preventDefault(); buttons[next].focus(); buttons[next].click(); }
}));

// Use the visible reference on each page as the clipboard source.
let toastTimer;
$('#copy-bibtex')?.addEventListener('click', async () => {
  const reference=$('#bibtex'),toast=$('#toast');
  let copied=false;
  try {
    await navigator.clipboard.writeText(reference.textContent);
    copied=true;
  } catch {
    const selection=window.getSelection();
    selection.selectAllChildren(reference);
    copied=document.execCommand?.('copy');
    if(copied)selection.removeAllRanges();
  }
  toast.textContent=copied?'BibTeX copied':'Reference selected. Copy it with your browser.';
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>toast.classList.remove('visible'),2800);
});

export {$,$$,clamp,scenes,neutral};
