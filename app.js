{
'use strict';
const KEY = 'saTracker.v1';
const STAGES = ['Concept', 'PD', 'PFD', 'FD', 'IFC', 'C/T&C', 'DLP'];
const STAGE_FULL = ['Conceptual / Updated Concept Design', 'Preliminary Design', 'Pre-Final Design', 'Final Design', 'IFC', 'Construction, T&C', 'DLP'];
const STATUS = [
  ['Not started', '#9aa8b8'],
  ['In preparation', '#4fb3e8'],
  ['Submitted', '#2a6fdb'],
  ['Under review', '#8a63d2'],
  ['Comments to address', '#ff7a1a'],
  ['Accepted', '#2e9e5b'],
  ['Not applicable', '#cfd6de']
];
const DONE = new Set(['Submitted', 'Under review', 'Accepted', 'Not applicable']);
const COL = Object.fromEntries(STATUS);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtD = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };

let DATA = [];
let ED = {};
try { ED = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { ED = {}; }
const F = { q: '', pkg: 'All', status: '', doc: '', stage: '', type: '', resp: '', late: false, mine: false };
let sortBy = 'id', view = 'list', undo = null;

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ED)); } catch (e) { toast('Could not save on this device'); } };
const ed = id => ED[id] || {};
const stOf = d => ed(d.id).status || 'Not started';
const isLate = d => { const e = ed(d.id); return !!e.plan && e.plan < today() && !DONE.has(stOf(d)); };

function match(d) {
  const e = ed(d.id);
  if (F.pkg !== 'All' && d.pkg !== F.pkg) return false;
  if (F.status && stOf(d) !== F.status) return false;
  if (F.doc && d.doc !== F.doc) return false;
  if (F.type && d.type !== F.type) return false;
  if (F.resp && d.resp !== F.resp) return false;
  if (F.stage !== '' && !d.st[+F.stage]) return false;
  if (F.late && !isLate(d)) return false;
  if (F.mine && !ED[d.id]) return false;
  if (F.q) {
    const hay = [d.id, d.name, d.clause, d.doc, d.type, d.due, d.notes, d.resp, d.rev, e.ref, e.notes, e.owner].join(' ').toLowerCase();
    return F.q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
  }
  return true;
}

function sorted(arr) {
  const a = arr.slice();
  if (sortBy === 'plan') a.sort((x, y) => (ed(x.id).plan || '9999').localeCompare(ed(y.id).plan || '9999') || x.id.localeCompare(y.id));
  else if (sortBy === 'upd') a.sort((x, y) => (ed(y.id).ts || 0) - (ed(x.id).ts || 0) || x.id.localeCompare(y.id));
  else if (sortBy === 'status') { const o = STATUS.map(s => s[0]); a.sort((x, y) => o.indexOf(stOf(x)) - o.indexOf(stOf(y)) || x.id.localeCompare(y.id)); }
  return a;
}

function counts(arr) {
  const c = Object.fromEntries(STATUS.map(s => [s[0], 0]));
  arr.forEach(d => c[stOf(d)]++);
  return c;
}

function trackHTML(c, total) {
  return STATUS.map(([s, col]) => c[s] ? `<i style="width:${(c[s] / total * 100).toFixed(2)}%;background:${col}" title="${esc(s)}: ${c[s]}"></i>` : '').join('');
}

function renderBand() {
  const pool = DATA.filter(d => F.pkg === 'All' || d.pkg === F.pkg);
  const c = counts(pool), n = pool.length || 1;
  const late = pool.filter(isLate).length;
  const open = pool.length - c['Accepted'] - c['Not applicable'];
  $('#figs').innerHTML = `
    <div class="fig"><b>${pool.length}</b><span>Deliverables</span></div>
    <div class="fig"><b>${open}</b><span>Still open</span></div>
    <div class="fig"><b>${Math.round(c['Accepted'] / n * 100)}%</b><span>Accepted</span></div>
    <div class="fig ${late ? 'late' : ''}"><b>${late}</b><span>Overdue</span></div>`;
  $('#track').innerHTML = trackHTML(c, n);
  $('#legend').innerHTML = STATUS.map(([s, col]) => `<button data-s="${esc(s)}"><span class="dot" style="background:${col}"></span>${esc(s)} ${c[s]}</button>`).join('');
  const pk = ['All', ...new Set(DATA.map(d => d.pkg))];
  $('#pkgs').innerHTML = pk.map(p => `<button class="chip" aria-pressed="${F.pkg === p}" data-p="${esc(p)}">${p === 'All' ? 'All packages' : esc(p)}</button>`).join('');
}

function cardHTML(d) {
  const e = ed(d.id), s = stOf(d), late = isLate(d);
  const line = d.st.map((v, i) => `<div class="stn ${v ? 'on ' + esc(v.split('/')[0]) : ''}" title="${esc(STAGE_FULL[i])}${v ? ': ' + esc(v) : ''}"><i></i>${STAGES[i]}</div>`).join('');
  const dt = e.plan ? `<span class="date ${late ? 'late' : ''}">${late ? 'Overdue · ' : 'Due '}${fmtD(e.plan)}</span>` : (e.sub ? `<span class="date">Sent ${fmtD(e.sub)}</span>` : '');
  return `<button class="card" data-id="${esc(d.id)}">
    <div class="meta"><span class="id">${esc(d.id)}</span><span class="pk ${esc(d.pkg)}">${esc(d.pkg)}</span><span>${esc(d.type)}</span>${e.ref ? `<span>· ${esc(e.ref)}${e.revn ? ' ' + esc(e.revn) : ''}</span>` : ''}</div>
    <h3>${esc(d.name)}</h3>
    <div class="src">${esc(d.doc)} · ${esc(d.clause)}</div>
    <div class="line">${line}</div>
    <div class="foot"><span class="pill"><span class="dot" style="background:${COL[s]}"></span>${esc(s)}</span>${dt}</div>
  </button>`;
}

function renderList() {
  const rows = sorted(DATA.filter(match));
  $('#cnt').textContent = `${rows.length} of ${DATA.length} shown`;
  $('#list').innerHTML = rows.length ? rows.map(cardHTML).join('') : `<div class="empty">No deliverables match. <button class="btn" id="clr">Clear filters</button></div>`;
  const n = ['status', 'doc', 'stage', 'type', 'resp'].filter(k => F[k] !== '').length + (F.late ? 1 : 0) + (F.mine ? 1 : 0);
  $('#fn').hidden = !n; $('#fn').textContent = n;
}

function group(by, label) {
  const pool = DATA.filter(match);
  const m = new Map();
  pool.forEach(d => { const k = by(d); if (k == null) return; [].concat(k).forEach(kk => { if (!m.has(kk)) m.set(kk, []); m.get(kk).push(d); }); });
  return `<div class="sec"><h2>${label}</h2>${[...m].map(([k, arr]) => {
    const c = counts(arr);
    return `<div class="row"><div class="t"><span>${esc(k)}</span><span class="num">${c['Accepted']}/${arr.length}</span></div><div class="minitrack" style="grid-column:1/-1">${trackHTML(c, arr.length)}</div></div>`;
  }).join('') || '<div class="empty">Nothing to show</div>'}</div>`;
}

function renderSum() {
  const stageKeys = d => d.st.map((v, i) => v ? STAGE_FULL[i] : null).filter(Boolean);
  $('#vSum').innerHTML =
    `<p class="count">Counts follow the search and filters above. Figures on the right are accepted out of total.</p>` +
    group(d => d.doc, 'By source document') +
    group(stageKeys, 'By design stage (submission due)') +
    group(d => d.type, 'By type') +
    group(d => d.resp, 'By responsible party');
}

function render() {
  renderBand();
  if (view === 'list') renderList(); else renderSum();
}

/* ---------- detail sheet ---------- */
function openDetail(id) {
  const d = DATA.find(x => x.id === id); if (!d) return;
  const e = ed(id);
  const opt = (v, sel) => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`;
  const hist = (e.hist || []).slice(-8).reverse().map(h => `<li>${new Date(h.t).toLocaleString()} · ${esc(h.m)}</li>`).join('');
  $('#dlg').innerHTML = `
    <div class="sh"><div style="flex:1"><div class="meta"><span class="id">${esc(d.id)}</span><span class="pk ${esc(d.pkg)}">${esc(d.pkg)}</span><span>${esc(d.type)}</span></div><h2 style="margin-top:4px">${esc(d.name)}</h2></div><button class="x" data-close aria-label="Close">×</button></div>
    <div class="sb">
      <div class="st7">${d.st.map((v, i) => `<div title="${esc(STAGE_FULL[i])}"><b>${esc(v) || '·'}</b>${STAGES[i]}</div>`).join('')}</div>
      <dl class="kv">
        <dt>Source</dt><dd>${esc(d.doc)}</dd>
        <dt>Clause</dt><dd>${esc(d.clause)}</dd>
        ${d.due ? `<dt>Due / trigger</dt><dd>${esc(d.due)}</dd>` : ''}
        ${d.freq ? `<dt>Updates</dt><dd>${esc(d.freq)}</dd>` : ''}
        <dt>Prepared by</dt><dd>${esc(d.resp)}</dd>
        <dt>Acceptance</dt><dd>${esc(d.rev)}</dd>
        ${d.notes ? `<dt>Spec notes</dt><dd>${esc(d.notes)}</dd>` : ''}
      </dl>
      <form class="frm" id="ef">
        <label class="w">Status<select name="status">${STATUS.map(s => opt(s[0], e.status || 'Not started')).join('')}</select></label>
        <label>Planned submission<input type="date" name="plan" value="${esc(e.plan || '')}"></label>
        <label>Actual submission<input type="date" name="sub" value="${esc(e.sub || '')}"></label>
        <label>Accepted on<input type="date" name="acc" value="${esc(e.acc || '')}"></label>
        <label>Revision<input name="revn" value="${esc(e.revn || '')}" placeholder="e.g. Rev 02"></label>
        <label class="w">Submission / document ref<input name="ref" value="${esc(e.ref || d.ref || '')}" placeholder="e.g. PML-SRSC-CMC1-…"></label>
        <label class="w">Action owner<input name="owner" value="${esc(e.owner || '')}"></label>
        <label class="w">My notes<textarea name="notes" placeholder="Comments, next steps, review outcome">${esc(e.notes || '')}</textarea></label>
      </form>
      <div class="acts"><button class="btn p" id="saveBtn">Save</button><button class="btn" data-close>Cancel</button>${ED[id] ? '<button class="btn d" id="clrBtn">Clear my updates</button>' : ''}</div>
      ${hist ? `<ul class="hist">${hist}</ul>` : ''}
    </div>`;
  $('#dlg').dataset.id = id;
  $('#dlg').showModal();
}

function saveDetail() {
  const id = $('#dlg').dataset.id;
  const fd = new FormData($('#ef'));
  const prev = ED[id] ? JSON.parse(JSON.stringify(ED[id])) : null;
  const n = { ...(ED[id] || {}) };
  const changes = [];
  for (const [k, v] of fd) { const val = String(v).trim(); if ((n[k] || '') !== val) { changes.push(k === 'status' ? `Status → ${val}` : k); n[k] = val; } }
  if (!changes.length) { $('#dlg').close(); return; }
  if (n.status === 'Submitted' && !n.sub) n.sub = today();
  if (n.status === 'Accepted' && !n.acc) n.acc = today();
  n.ts = Date.now();
  n.hist = [...(n.hist || []), { t: n.ts, m: changes.map(c => c === 'plan' ? 'planned date' : c === 'sub' ? 'submission date' : c === 'acc' ? 'acceptance date' : c === 'revn' ? 'revision' : c).join(', ') }].slice(-30);
  ED[id] = n; save();
  undo = () => { if (prev) ED[id] = prev; else delete ED[id]; save(); render(); };
  $('#dlg').close(); render(); toast(`${id} saved`, true);
}

/* ---------- filters ---------- */
function openFilters() {
  const uniq = k => [...new Set(DATA.map(d => d[k]).filter(Boolean))].sort();
  const sel = (name, label, opts, cur) => `<label class="w">${label}<select name="${name}"><option value="">Any</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  $('#flt').innerHTML = `
    <div class="sh"><h2>Filters</h2><button class="x" data-close aria-label="Close">×</button></div>
    <div class="sb"><form class="frm" id="ff">
      ${sel('status', 'Status', STATUS.map(s => [s[0], s[0]]), F.status)}
      ${sel('doc', 'Source document', uniq('doc').map(v => [v, v]), F.doc)}
      ${sel('stage', 'Due at stage', STAGE_FULL.map((s, i) => [i, s]), F.stage)}
      ${sel('type', 'Type', uniq('type').map(v => [v, v]), F.type)}
      ${sel('resp', 'Prepared by', uniq('resp').map(v => [v, v]), F.resp)}
      <label class="w" style="flex-direction:row;align-items:center;gap:10px;color:var(--ink)"><input type="checkbox" name="late" ${F.late ? 'checked' : ''} style="width:22px;height:22px">Overdue only</label>
      <label class="w" style="flex-direction:row;align-items:center;gap:10px;color:var(--ink)"><input type="checkbox" name="mine" ${F.mine ? 'checked' : ''} style="width:22px;height:22px">Only ones I have updated</label>
    </form>
    <div class="acts"><button class="btn p" id="fApply">Show results</button><button class="btn" id="fReset">Reset</button></div></div>`;
  $('#flt').showModal();
}
function applyFilters() {
  const fd = new FormData($('#ff'));
  ['status', 'doc', 'stage', 'type', 'resp'].forEach(k => F[k] = fd.get(k) || '');
  F.late = !!fd.get('late'); F.mine = !!fd.get('mine');
  $('#flt').close(); setView('list');
}
function resetFilters() { Object.assign(F, { status: '', doc: '', stage: '', type: '', resp: '', late: false, mine: false, q: '' }); $('#q').value = ''; }

/* ---------- export / backup ---------- */
function rowsOut() {
  return DATA.map(d => {
    const e = ed(d.id);
    const r = { ID: d.id, Package: d.pkg, 'Source document': d.doc, 'Clause ref': d.clause, Deliverable: d.name, Type: d.type };
    STAGE_FULL.forEach((s, i) => r[s] = d.st[i]);
    Object.assign(r, { 'Due / trigger': d.due, 'Frequency / updates': d.freq, 'Responsible (prepares)': d.resp, 'Reviewer / acceptance': d.rev, 'Spec notes and gaps': d.notes,
      Status: stOf(d), 'Planned submission': e.plan || '', 'Actual submission': e.sub || '', 'Accepted on': e.acc || '', Revision: e.revn || '', 'Submission ref': e.ref || d.ref || '', 'Action owner': e.owner || '', 'My notes': e.notes || '', Overdue: isLate(d) ? 'Yes' : '', 'Last updated': e.ts ? new Date(e.ts).toLocaleString() : '' });
    return r;
  });
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
const stamp = () => today();
function exportCSV() {
  const rows = rowsOut(), h = Object.keys(rows[0]);
  const q = v => /[",\n\r]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  const csv = '﻿' + [h.map(q).join(','), ...rows.map(r => h.map(k => q(r[k] ?? '')).join(','))].join('\r\n');
  download(new Blob([csv], { type: 'text/csv' }), `SA-deliverables-${stamp()}.csv`);
}
function loadXLSX() {
  return window.XLSX ? Promise.resolve() : new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = res; s.onerror = rej; document.head.appendChild(s);
  });
}
async function exportXLSX() {
  toast('Preparing Excel file…');
  try {
    await loadXLSX();
    const ws = XLSX.utils.json_to_sheet(rowsOut());
    ws['!cols'] = Object.keys(rowsOut()[0]).map(k => ({ wch: ['Deliverable', 'Due / trigger', 'Spec notes and gaps', 'My notes', 'Source document'].includes(k) ? 40 : 14 }));
    ws['!autofilter'] = { ref: ws['!ref'] };
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Tracker');
    XLSX.writeFile(wb, `SA-deliverables-${stamp()}.xlsx`);
    toast('Excel file saved');
  } catch (e) { toast('Excel needs a connection the first time. CSV works offline.'); }
}
function backup() { download(new Blob([JSON.stringify({ app: 'sa-tracker', v: 1, at: new Date().toISOString(), edits: ED }, null, 1)], { type: 'application/json' }), `SA-tracker-backup-${stamp()}.json`); }
function restore(file) {
  const r = new FileReader();
  r.onload = () => {
    try {
      const j = JSON.parse(r.result); const e = j.edits || j;
      if (typeof e !== 'object' || Array.isArray(e)) throw 0;
      const ids = new Set(DATA.map(d => d.id)); let n = 0;
      for (const [k, v] of Object.entries(e)) if (ids.has(k) && v && typeof v === 'object') { ED[k] = v; n++; }
      save(); render(); toast(`Restored ${n} deliverables`);
    } catch (x) { toast('That file is not a tracker backup'); }
  };
  r.readAsText(file);
}

function openMenu() {
  $('#menu').innerHTML = `<div class="sh"><h2>Data</h2><button class="x" data-close aria-label="Close">×</button></div><div class="sb">
    <button data-a="xlsx"><span>Export to Excel<small>Full register plus your status, dates and notes</small></span></button>
    <button data-a="csv"><span>Export to CSV<small>Same columns, works offline</small></span></button>
    <button data-a="bak"><span>Back up my updates<small>Save a file to move updates to another phone or laptop</small></span></button>
    <button data-a="res"><span>Restore from backup<small>Load a backup file; matching deliverables are overwritten</small></span></button>
    <button data-a="wipe" style="color:#c4361b"><span>Clear all my updates<small>Returns every deliverable to Not started</small></span></button>
    <p class="count" style="margin-top:14px">Updates are saved on this device only. Register source: PML SA Deliverables Register v1 (CMC1 + STC), ${DATA.length} deliverables.</p>
  </div>`;
  $('#menu').showModal();
}
function confirmBox(msg, yes, fn) {
  $('#cfm').innerHTML = `<div class="sb"><h2 style="font-size:20px;margin-bottom:8px">${esc(msg)}</h2><p class="count">This cannot be undone unless you have a backup.</p><div class="acts"><button class="btn d" id="cy">${esc(yes)}</button><button class="btn" data-close>Cancel</button></div></div>`;
  $('#cfm').showModal();
  $('#cy').onclick = () => { $('#cfm').close(); fn(); };
}

let tt;
function toast(m, canUndo) {
  $('#tmsg').textContent = m; $('#tact').hidden = !canUndo; $('#toast').classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => $('#toast').classList.remove('on'), canUndo ? 6000 : 3000);
}

function setView(v) {
  view = v;
  $('#tList').setAttribute('aria-selected', v === 'list'); $('#tSum').setAttribute('aria-selected', v === 'sum');
  $('#vList').hidden = v !== 'list'; $('#vSum').hidden = v !== 'sum';
  render();
}

/* ---------- events ---------- */
document.addEventListener('click', ev => {
  const t = ev.target;
  if (t.closest('[data-close]')) { t.closest('dialog').close(); return; }
  if (t.tagName === 'DIALOG') { t.close(); return; } // backdrop tap
  const c = t.closest('.card'); if (c) return openDetail(c.dataset.id);
  const p = t.closest('[data-p]'); if (p) { F.pkg = p.dataset.p; return render(); }
  const s = t.closest('#legend [data-s]'); if (s) { F.status = F.status === s.dataset.s ? '' : s.dataset.s; return setView('list'); }
  if (t.closest('#saveBtn')) return saveDetail();
  if (t.closest('#clrBtn')) { const id = $('#dlg').dataset.id; const prev = ED[id]; delete ED[id]; save(); undo = () => { ED[id] = prev; save(); render(); }; $('#dlg').close(); render(); return toast('Updates cleared', true); }
  if (t.closest('#fApply')) return applyFilters();
  if (t.closest('#fReset')) { resetFilters(); $('#flt').close(); return setView('list'); }
  if (t.closest('#clr')) { resetFilters(); return render(); }
  const a = t.closest('#menu [data-a]');
  if (a) {
    const k = a.dataset.a; $('#menu').close();
    if (k === 'xlsx') exportXLSX(); else if (k === 'csv') exportCSV(); else if (k === 'bak') backup(); else if (k === 'res') $('#file').click();
    else if (k === 'wipe') confirmBox('Clear all your updates?', 'Clear all', () => { ED = {}; save(); render(); toast('All updates cleared'); });
  }
});
$('#menuBtn').onclick = openMenu;
$('#fltBtn').onclick = openFilters;
$('#tList').onclick = () => setView('list');
$('#tSum').onclick = () => setView('sum');
$('#sort').onchange = e => { sortBy = e.target.value; renderList(); };
let qt; $('#q').oninput = e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value.trim(); view === 'list' ? renderList() : renderSum(); }, 120); };
$('#file').onchange = e => { if (e.target.files[0]) restore(e.target.files[0]); e.target.value = ''; };
$('#tact').onclick = () => { if (undo) { undo(); undo = null; } $('#toast').classList.remove('on'); };
const net = () => document.body.classList.toggle('off', !navigator.onLine);
addEventListener('online', net); addEventListener('offline', net); net();
addEventListener('storage', ev => { if (ev.key === KEY) { try { ED = JSON.parse(ev.newValue || '{}'); } catch (x) {} render(); } });

/* install prompt (Android / desktop Chrome) */
let deferred;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; $('#instBtn').classList.add('on'); });
$('#instBtn').onclick = async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; $('#instBtn').classList.remove('on'); };
addEventListener('appinstalled', () => $('#instBtn').classList.remove('on'));

if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

fetch('data.json').then(r => r.json()).then(j => { DATA = j; render(); }).catch(() => { $('#list').innerHTML = '<div class="empty">Could not load the register. Open the app once while online.</div>'; });
}
