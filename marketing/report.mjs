import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'added/marketing';
const rows = readdirSync(dir).filter(f => /^\d+\.json$/.test(f))
  .map(file => JSON.parse(readFileSync(join(dir, file), 'utf8')));
if (!rows.length) throw Error('No drafts in ' + dir);
const escape = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const rerun = rows.some(r => r.previous !== undefined);
const group = row => row.accepted.some(c => c.external) ? 'Web evidence' :
  row.accepted.some(c => c.date) ? 'Steam evidence' : row.marketing ? 'Baseline only' : 'No draft';
const groups = ['All', 'Development', 'Reception', 'Web evidence', 'Steam evidence', 'Baseline only', 'No draft'];
const matches = (r,g) => g === 'All' || (g === 'Development' ? r.development?.length : g === 'Reception' ? r.reception?.length : group(r) === g);
const examples = ['2541550', '2725260', '2107540', '1569580', '300340'];
const order = r => r.development?.length ? -1 : examples.includes(r.app) ? examples.indexOf(r.app) : examples.length + groups.indexOf(group(r));
rows.sort((a,b) => order(a) - order(b) || a.name.localeCompare(b.name));
const total = key => rows.reduce((n,r) => n + r[key], 0);
console.log(rows.length, 'games,', total('searches'), 'searches, $' + total('costUSD').toFixed(3), 'estimated');
function source(c) {
  const url = new URL(c.source);
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Invalid source');
  return `<div><a href="${escape(url.href)}" target="_blank" rel="noreferrer">${escape(url.hostname.replace(/^www\./,''))} ↗</a>
    <small>${escape(c.date || ({ dev: 'Developer', pub: 'Publisher', posts: 'Steam news', timing: 'Demo' })[c.id] || 'Prior game')}</small><br>${escape(c.evidence)}</div>`;
}
function row(r) {
  const conflict = /no demo/i.test(r.before) && /\bdemo\b/i.test(r.marketing);
  const held = r.reception ?? [];
  return `<tr data-development="${r.development?.length || 0}" data-reception="${held.length}" data-group="${group(r)}"><th scope="row">${escape(r.name)}<small>${group(r)}</small></th>
    <td><div class="original">${escape(r.before || 'No saved note')}</div>
    ${rerun ? '<div class="first">' + (escape(r.previous ?? '') || '<em>No draft</em>') + '</div>' : ''}</td>
    <td>${escape(r.marketing) || '<em>No supported clue. Keep the original.</em>'}
    ${held.length ? '<aside><b>Reception · internal only</b>' + held.map(c => '<div>' + (c.unverified ? '<i>Earlier pass · unverified</i><br>' : '') + escape(c.text) + '</div>').join('') + '</aside>' : ''}
    ${conflict ? '<small class="warning">Check demo availability · The saved note found no demo.</small>' : ''}
    <details><summary>Evidence &amp; checks${r.rejected.length ? ' · ' + r.rejected.length + ' filtered' : ''}</summary>
    <small>${r.searches} search${r.searches === 1 ? '' : 'es'} · Before ${escape(r.cutoff)}</small>
    ${r.announcements?.length ? '<details><summary>Steam posts (' + r.announcements.length + ')</summary>' + r.announcements.map(a => '<div>' + escape(a.date) + ' · ' + escape(a.topic) + '<br>' + escape(a.title || 'Title withheld') + '</div>').join('') + '</details>' : ''}
    ${r.accepted.map(source).join('')}${(r.development ?? []).filter(c => !r.accepted.some(a => a.source === c.source && a.evidence === c.evidence)).map(c => '<h4>Additional development evidence</h4>' + escape(c.text) + source(c)).join('')}${held.length ? '<h4>Reception sources</h4>' + held.map(source).join('') : ''}${r.rejected.map(c => '<div>Filtered · ' + escape(c.why) + '</div>').join('')}</details></td></tr>`;
}
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Flopcast · Behind the game</title>
<style>
body{margin:0;color:var(--foreground,#262726);font:14px/1.48 var(--font-sans,system-ui)}
main{max-width:1200px;margin:auto;--line:var(--border,#d9ddd9);--soft:var(--muted-foreground,#636964);--ink:var(--success,#086954)}
header,nav{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
header{justify-content:space-between}
aside{margin-top:12px;padding:10px 12px;background:var(--secondary,#f5f1eb);border-radius:var(--radius,8px);color:var(--foreground,#343434);font-size:13px}
aside b{display:block;color:color-mix(in srgb,var(--warning,#974706) 55%,currentColor);font-size:11px;text-transform:uppercase;letter-spacing:.05em;margin-bottom:4px}
aside div+div{margin-top:6px}
.first{display:none}
[data-mode=first] .original{display:none}
[data-mode=first] .first{display:block}
[data-mode=both] .first{display:block;margin-top:12px;padding-top:10px;border-top:1px solid var(--line)}
[data-mode=both] .first:before{content:'Previous pass';display:block;font-size:12px;font-weight:bold}
select{background:var(--background,white);color:inherit;font:inherit;font-weight:bold;border:1px solid var(--line);border-radius:6px;padding:4px;max-width:100%}
label{display:flex;align-items:center;gap:8px;font-size:13px}
strong{font: bold 23px Georgia,serif;letter-spacing:-.6px}
p{margin:8px 0 14px;color:var(--soft);font-size:13px}
input,button{border:1px solid var(--line);color:inherit;background:transparent;font:inherit;font-size:12px;padding:7px 10px;border-radius:var(--radius,7px)}
button,summary{cursor:pointer}
button[aria-pressed=true]{background:var(--foreground,#262726);color:var(--background,white);border-color:transparent}
section{margin-top:12px;max-height:860px;overflow:auto}
table{border-collapse:separate;border-spacing:0;width:100%;table-layout:fixed;text-align:left}
th,td{vertical-align:top;padding:16px 12px 16px 0;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th:first-child{width:18%}
thead th{position:sticky;top:0;background:var(--background,white);padding-block:10px;font-size:12px;border-top:1px solid var(--line)}
tbody th{font: bold 17px/1.2 Georgia,serif}
td:nth-child(2){color:color-mix(in srgb,currentColor 75%,var(--background,white))}
tr>:last-child{padding-left:12px;border-left:2px solid var(--ink);background-color:color-mix(in srgb,var(--ink) 5%,var(--background,white))}
thead th:last-child{color:var(--ink)}
small,details{display:block;color:var(--soft);font:normal 12px/1.45 var(--font-sans,system-ui);margin-top:7px}
details div{margin-top:8px}details small{display:inline}
.warning{color:color-mix(in srgb,var(--warning,#974706) 50%,var(--foreground,#262726));font-weight:600}summary,a,thead th:last-child,td:last-child:before{color:color-mix(in srgb,var(--ink) 48%,var(--foreground,#262726));font-weight:600}
@media(max-width:560px){
thead{display:none}table,tbody,tbody th,td,tr:not([hidden]){display:block}
tbody th:first-child{width:auto;border:0;padding-bottom:0}th small{display:inline;margin-left:10px}
td{border:0;padding:10px 0}td:before{display:block;font:bold 11px system-ui;margin-bottom:4px;content:'BEFORE'}
td:last-child:before{content:'AFTER · NEW DRAFT'}
input{width:100%}}
@media print{section{max-height:none;overflow:visible}nav,input{display:none}tr{break-inside:avoid}}
</style><main><header><strong>Behind the game · ${rows.length} games</strong><input type="search" placeholder="Find a game or clue" aria-label="Find a game or clue"></header>
<p>Development clues require pre-launch evidence. Studio size and game team size are tracked separately. Reception stays out of the game. Check web claims before publishing.</p>
${rerun ? '<label>Compare against <select><option value="first">Previous pass</option><option value="saved">Original saved notes</option><option value="both">Both earlier versions</option></select></label>' : ''}
<nav style="margin-top:12px">${groups.map((g,i) => {
  const count = rows.filter(r => matches(r,g)).length;
  return count ? `<button aria-pressed="${!i}" data-filter="${g}">${g} · ${count}</button>` : '';
}).join('')}</nav>
<section data-mode="${rerun ? 'first' : 'saved'}" tabindex="0" aria-label="Comparison"><table><thead><tr><th>Game</th><th id="before">Before · ${rerun ? 'Previous pass' : 'Saved'}</th><th>After · New draft</th></tr></thead><tbody>${rows.map(row).join('')}</tbody></table>
<p hidden role="status">No matches. Try a different search or filter.</p></section></main>
<script>
const input=document.querySelector('input'), buttons=document.querySelectorAll('button'), rows=[...document.querySelectorAll('tbody tr')];
const mode=document.querySelector('select');
if(mode) mode.onchange=()=>{
  document.querySelector('section').dataset.mode=mode.value;
  document.getElementById('before').textContent='Before · '+({first:'Previous pass',saved:'Saved',both:'Both versions'})[mode.value];
};
function update(){
  const filter=document.querySelector('[aria-pressed=true]').dataset.filter;
  for(const row of rows) row.hidden=(filter==='Development' ? !Number(row.dataset.development) : filter==='Reception' ? !Number(row.dataset.reception) : filter!=='All' && row.dataset.group!==filter)||!row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());
  document.querySelector('section p').hidden=rows.some(row=>!row.hidden);
  document.querySelector('section').scrollTop=0;
}
buttons.forEach(button=>button.onclick=()=>{buttons.forEach(b=>b.setAttribute('aria-pressed',b===button));update()});
input.oninput=update;
</script></html>`;
writeFileSync(join(dir, 'comparison.html'), html);
