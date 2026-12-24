import {$,$$} from './shared.js';
import './film.js';
import './matcher.js';
import {showTask} from './tasks.js';

$$('[data-task]').forEach(button => button.addEventListener('click', () => {
  const panel = document.getElementById(button.getAttribute('aria-controls'));
  activateTab(button, '#'+panel.id);
  showTask(button.dataset.task,panel);
}));
for (const group of $$('.task-tabs')) $('[aria-selected=true]', group).click();
function activateTab(button, panel) {
  $$('[role=tab]', button.closest('[role=tablist]')).forEach(b => { b.setAttribute('aria-selected', String(b === button)); b.tabIndex = b === button ? 0 : -1; });
  $(panel).setAttribute('aria-labelledby', button.id);
}

function openTask() {
  const tab = document.getElementById(location.hash.slice(1));
  if (!tab?.matches('[data-task]')) return;
  tab.click();
  tab.closest('.task-browser').scrollIntoView({behavior:'instant'});
}
for (const link of $$('.task-pipeline a')) link.addEventListener('click', () => {
  if (location.hash === link.hash) openTask();
});
addEventListener('hashchange', openTask);
openTask();

const methods = ["Khronos", "REACT", "OVO", "ConceptGraphs", "Glasses", "Preseasoned-SLAM"];
const results = {"office":{"name":"office","online":[[0.001,0.001],[0.022,0.008],[0.395,0.209],[0.374,0.173],[0.414,0.221],[0.63,0.4]],"offline":[[0.24,0.066],[0.107,0.026],[0.426,0.254],[0.572,0.344],[0.574,0.329],[0.638,0.406]],"mapping":[[0.316,0.122],[0.114,0.041],[0.444,0.29],[0.59,0.389],[0.643,0.474],[0.695,0.514]]},"conference":{"name":"conference room","online":[[0.0,0.0],[0.0,0.0],[0.386,0.174],[0.316,0.101],[0.295,0.105],[0.594,0.37]],"offline":[[0.224,0.037],[0.242,0.03],[0.363,0.213],[0.5,0.234],[0.464,0.21],[0.613,0.4]],"mapping":[[0.252,0.054],[0.345,0.118],[0.393,0.285],[0.522,0.299],[0.582,0.454],[0.66,0.531]]},"scannet":{"name":"ScanNet++ \u00b7 2 scenes","online":[[0.0,0.0],[0.012,0.012],[0.402,0.199],[0.412,0.233],[0.491,0.276],[0.523,0.322]],"offline":[[0.253,0.121],[0.072,0.031],[0.224,0.104],[0.414,0.193],[0.655,0.389],[0.654,0.451]],"mapping":[[0.307,0.155],[0.121,0.061],[0.235,0.1],[0.419,0.191],[0.593,0.41],[0.65,0.518]]},"replica":{"name":"Replica \u00b7 2 scenes","online":[[0.368,0.316],[0.219,0.188],[0.475,0.364],[0.682,0.53],[0.514,0.381],[0.701,0.53]],"offline":[[0.377,0.304],[0.462,0.282],[0.675,0.583],[0.78,0.661],[0.654,0.462],[0.771,0.587]],"mapping":[[0.38,0.292],[0.481,0.329],[0.667,0.573],[0.8,0.626],[0.611,0.407],[0.734,0.606]]}};
let resultDataset = 'office';
$('#bar-chart').innerHTML = methods.map((name, i) => `<div class="bar-row ${i === 5 ? 'ours' : ''}"><span>${name}</span><div class="bar-track"><div class="bar-fill"></div></div><span class="bar-value"></span></div>`).join('');
function updateResults() {
  const setting = $('#result-setting').value, iou = Number($('#result-iou').value), entry = results[resultDataset];
  const values = entry[setting].map(x => x[iou]), max = Math.max(...values), winners = methods.filter((_,i) => values[i] === max); const winner = winners.join(' and ');
  $$('#bar-chart .bar-row').forEach((row, i) => { $('.bar-fill', row).style.width = `${values[i] * 100}%`; $('.bar-value', row).textContent = values[i].toFixed(3); });
  $('#our-score').textContent = values[5].toFixed(3);
  $('#result-explanation').textContent = values[5] === max ? `${winners.length > 1 ? 'Joint-highest' : 'Highest'} instance F1 among the six methods shown in this setting.` : `${winner} leads among the methods shown in this setting.`;
  $('#result-context').textContent = `${setting === 'mapping' ? 'Ground-truth camera trajectories' : setting === 'online' ? 'Online SLAM · real-time replay' : 'Offline SLAM · no time limit'} · ${entry.name}`;
  $('#bar-chart').setAttribute('aria-label', `Instance F1 at IoU ${iou ? '.50' : '.25'}, ${entry.name}, ${setting} setting. ` + methods.map((n, i) => `${n}: ${values[i].toFixed(3)}`).join('; '));
}
$$('[data-result]').forEach(button => button.addEventListener('click', () => { resultDataset = button.dataset.result; $$('[data-result]').forEach(b => b.setAttribute('aria-pressed', String(b === button))); updateResults(); }));
$('#result-setting').addEventListener('change', updateResults); $('#result-iou').addEventListener('change', updateResults); updateResults();

let toastTimer;
function toast(message) { $('#toast').textContent = message; $('#toast').classList.add('visible'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 2800); }
$('#copy-bibtex').addEventListener('click', async () => {
  const text = $('#bibtex').textContent;
  try { await navigator.clipboard.writeText(text); toast('BibTeX copied'); }
  catch { const input = document.createElement('textarea'); input.value = text; document.body.append(input); input.select(); const ok = document.execCommand('copy'); input.remove(); toast(ok ? 'BibTeX copied' : 'Select the reference to copy it.'); }
});
