/* CBS Monitor: revenue, performance and forecasts for the BeadyPop CBS stall.
   Reads the CBS Command Centre Google Sheet live (when shared by link) or the built-in snapshot,
   works offline, and keeps sales logged on the phone until they reach the sheet. */
'use strict';

const VERSION = '1.1.0';
const DEFAULT_SHEET = '1Qi69NeTojzE3uipX8_LeBOupevn2cUJC-oEouON7dU0';
const TABS = {sales: 'Sales Log', nights: 'Nights', forecast: 'Forecast', customers: 'Customers'};
const RANGES = {sales: 'A1:O3000', nights: 'A1:O500', forecast: 'A1:I500', customers: 'A1:H200'};
const LS = {settings: 'cbs.settings', cache: 'cbs.cache', entries: 'cbs.entries', target: 'cbs.target', params: 'cbs.params', install: 'cbs.installHint', theme: 'cbs.theme'};

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

const S = {
  settings: load(LS.settings, {live: false, sheet: DEFAULT_SHEET}),
  params: Object.assign({mon: '', wk: 'latest', ch: '', fam: '', pay: '', sim_n: 2, sim_h: 5.5, sim_rain: 40, sim_pay: false}, load(LS.params, {})),
  target: load(LS.target, null),
  entries: load(LS.entries, []),
  data: null, source: '', asOf: '', liveError: '',
  tab: 'home', q: '', showAll: false, D: null,
};

/* ================= helpers ================= */
const M = {Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12'};
const pad = (n) => String(n).padStart(2, '0');
const day = (s) => {
  s = String(s || '').trim();
  let m = /(\d{1,2}) ([A-Z][a-z]{2}) (\d{4})/.exec(s);
  if (m) return `${m[3]}-${M[m[2]]}-${pad(m[1])}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s); // Malaysian sheets write day first
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return null;
};
const time = (s) => { const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?$/i.exec(String(s || '').trim()); if (!m) return null; let h = +m[1]; if (m[3]) { const pm = /p/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; } return pad(h) + ':' + m[2]; };
const num = (s) => { const t = String(s ?? '').replace(/RM|,|\s|%/g, ''); if (t === '') return null; const n = +t.replace(/[()]/g, ''); return isNaN(n) ? null : (/^\(.*\)$/.test(t) ? -n : n); };
const getter = (head) => (r, n) => { const i = head.indexOf(n); return i < 0 ? '' : String(r[i] ?? '').trim(); };
const wkNum = (w) => +String(w || '').replace(/\D/g, '') || 0;
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const dayFmt = d3.utcFormat('%a %-d %b');
const nightName = (iso) => iso ? dayFmt(new Date(iso + 'T00:00:00Z')) : '';
const range = (a, b) => {
  if (!a) return '';
  const f = d3.utcFormat('%-d %b'), A = new Date(a + 'T00:00:00Z'), B = new Date((b || a) + 'T00:00:00Z');
  return a === b || !b ? f(A) : (A.getUTCMonth() === B.getUTCMonth() ? `${A.getUTCDate()}–${f(B)}` : `${f(A)} – ${f(B)}`);
};
const rm = (v, dp) => v == null || isNaN(v) ? '—' : (v < 0 ? '−' : '') + 'RM' + d3.format(`,.${dp == null ? (Math.abs(v) < 100 && v % 1 ? 2 : 0) : dp}f`)(Math.abs(v));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const C = (i) => [css('--acc'), css('--acc2'), css('--acc3')][i % 3];
const motion = () => { try { return matchMedia('(prefers-reduced-motion: no-preference)').matches; } catch { return false; } };
const played = new Set();
const first = (name) => { if (played.has(name)) return false; played.add(name); return motion(); };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const toast = (msg) => { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); };
const condition = (weather, upcoming) => {
  const w = String(weather || '').toLowerCase();
  if (upcoming || !w || /^forecast|not recorded/.test(w)) return 'Unknown';
  if (/rain|drizzle|shower/.test(w)) return /opened|then (dry|clear)|before|after the rain/.test(w) ? 'Rain, then cleared' : 'Rain while trading';
  return 'Dry';
};
const resultClass = (t) => /above/i.test(t) ? 'ok' : /below|no sales/i.test(t) ? 'bad' : '';

/* ================= statistics ================= */
const lgamma = (z) => {
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i);
  const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
};
const betacf = (a, b, x) => {
  const F = 1e-300; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < F) d = F; d = 1 / d; let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m; let aa = m * (b - m) * x / ((a - 1 + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + 1 + m2));
    d = 1 + aa * d; if (Math.abs(d) < F) d = F; c = 1 + aa / c; if (Math.abs(c) < F) c = F; d = 1 / d; const del = d * c; h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
};
const ibeta = (x, a, b) => {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
};
const pTwo = (t, df) => df > 0 && isFinite(t) ? ibeta(df / (df + t * t), df / 2, 0.5) : null;
const T95 = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.160, 2.145, 2.131, 2.120, 2.110, 2.101, 2.093, 2.086, 2.080, 2.074, 2.069, 2.064, 2.060, 2.056, 2.052, 2.048, 2.045, 2.042];
const t95 = (df) => df < 1 ? 12.706 : df <= 30 ? T95[Math.floor(df) - 1] : 1.96 + 2.4 / df;
const meanCI = (v) => {
  const n = v.length, m = d3.mean(v);
  if (n < 2) return {n, mean: m ?? null, lo: null, hi: null};
  const h = t95(n - 1) * d3.deviation(v) / Math.sqrt(n);
  return {n, mean: m, lo: m - h, hi: m + h};
};
const welch = (a, b) => {
  if (a.length < 2 || b.length < 2) return null;
  const ma = d3.mean(a), mb = d3.mean(b), sa = d3.variance(a) / a.length, sb = d3.variance(b) / b.length;
  const se = Math.sqrt(sa + sb), df = (sa + sb) ** 2 / (sa ** 2 / (a.length - 1) + sb ** 2 / (b.length - 1)), t = (ma - mb) / se;
  return {diff: ma - mb, lo: ma - mb - t95(df) * se, hi: ma - mb + t95(df) * se, p: pTwo(t, df)};
};
const wilson = (k, n) => {
  if (!n) return {lo: null, hi: null};
  const z = 1.96, ph = k / n, d = 1 + z * z / n, c = ph + z * z / (2 * n), s = z * Math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n));
  return {lo: (c - s) / d, hi: (c + s) / d};
};
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const normal = (r) => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const gamma = (k, r) => {
  if (k < 1) return gamma(k + 1, r) * Math.pow(r(), 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) { let x, v; do { x = normal(r); v = 1 + c * x; } while (v <= 0); v = v * v * v; const u = r(); if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; }
};
const poisson = (lam, r) => {
  if (lam <= 0) return 0;
  if (lam > 40) return Math.max(0, Math.round(lam + Math.sqrt(lam) * normal(r)));
  const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1;
};

/* ================= loaders: sheet values to typed rows ================= */
const loaders = {
  sales(v) {
    const get = getter(v[0].map(String)), rows = [];
    v.slice(1).forEach((r, i) => {
      const item = get(r, 'Item'), paid = num(get(r, 'Paid (RM)'));
      if (!item && paid == null) return;
      const t = time(get(r, 'Time')), wk = get(r, 'Weekend'), saleNo = get(r, 'Sale no.');
      rows.push({row: i + 2, date: day(get(r, 'Date')), time: t, hour: t ? +t.slice(0, 2) : null, item, family: get(r, 'Product family') || 'Other',
        pieces: num(get(r, 'Pieces')) ?? 0, paid: paid ?? 0, payment: get(r, 'Payment') || 'Not recorded', channel: get(r, 'Channel') || 'Walk-in',
        sale_no: saleNo, customer: get(r, 'Customer'), notes: get(r, 'Notes'), weekend: wk,
        sale_key: get(r, 'Sale key') || (saleNo ? `${wk}|${saleNo}` : `${wk}|R${i + 2}`)});
    });
    return rows;
  },
  nights(v) {
    const get = getter(v[0].map(String));
    return v.slice(1).filter((r) => get(r, 'Date')).map((r) => ({
      date: day(get(r, 'Date')), weekend: get(r, 'Weekend'), venue: get(r, 'Venue'), start: get(r, 'Start'), end: get(r, 'End'),
      hours: num(get(r, 'Hours')) ?? 0, weather: get(r, 'Weather'), payday: get(r, 'Payday'), rent: num(get(r, 'Stall rent (RM)')) ?? 0,
      walkin: num(get(r, 'Walk-in revenue (RM)')) ?? 0, phone: num(get(r, 'Phone orders (RM)')) ?? 0})).filter((n) => n.date);
  },
  forecast(v) {
    const get = getter(v[0].map(String));
    return v.slice(1).filter((r) => get(r, 'Weekend')).map((r) => ({
      weekend: get(r, 'Weekend'), date: day(get(r, 'Date')), night: get(r, 'Night'), assumption: get(r, 'Weather and payday assumed'),
      p10: num(get(r, 'P10 (RM)')), p50: num(get(r, 'Median (RM)')), p90: num(get(r, 'P90 (RM)')), actual: num(get(r, 'Actual walk-in (RM)')), result: get(r, 'Result')}));
  },
  customers(v) {
    const get = getter(v[0].map(String));
    return v.slice(1).filter((r) => get(r, 'Customer')).map((r) => ({
      customer: get(r, 'Customer'), nights: num(get(r, 'Nights bought')) ?? 0, spent: num(get(r, 'Total spent (RM)')) ?? 0,
      last: day(get(r, 'Last purchase')), notes: get(r, 'Notes')}));
  },
};
const parseTabs = (tabs) => {
  const out = {};
  for (const [k, name] of Object.entries(TABS)) {
    const v = tabs[name] && tabs[name].values;
    out[k] = Array.isArray(v) && v.length ? loaders[k](v) : [];
  }
  return out;
};

/* ================= data sources ================= */
const sheetId = (s) => { const m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(s || ''); return m ? m[1] : String(s || '').trim(); };
const fetchLive = async (id) => {
  const tabs = {};
  await Promise.all(Object.entries(TABS).map(async ([k, name]) => {
    const url = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(id)}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(name)}&range=${RANGES[k]}`;
    const res = await fetch(url, {cache: 'no-store', credentials: 'omit'});
    const text = await res.text();
    if (!res.ok || /^\s*</.test(text)) throw new Error(`The ${name} tab could not be read. Is the sheet shared as "Anyone with the link"?`);
    tabs[name] = {values: d3.csvParseRows(text)};
  }));
  if (!tabs['Sales Log'].values.length || tabs['Sales Log'].values[0].indexOf('Paid (RM)') < 0) throw new Error('The Sales Log tab did not have the expected columns.');
  return tabs;
};
const fetchSnapshot = async () => {
  const res = await fetch('data/snapshot.json', {cache: 'no-cache'});
  if (!res.ok) throw new Error('snapshot');
  return res.json();
};

const loadData = async (manual) => {
  const btn = $('#btn-refresh'); btn.classList.add('spin');
  S.liveError = '';
  try {
    if (S.settings.live) {
      try {
        const tabs = await fetchLive(sheetId(S.settings.sheet) || DEFAULT_SHEET);
        S.data = parseTabs(tabs); S.source = 'live'; S.asOf = new Date().toISOString();
        save(LS.cache, {tabs, at: S.asOf});
        if (manual) toast('Up to date with the Google Sheet');
        return;
      } catch (e) {
        S.liveError = navigator.onLine === false ? 'You are offline.' : (e.message || 'The sheet could not be read.');
        const cache = load(LS.cache, null);
        if (cache && cache.tabs) { S.data = parseTabs(cache.tabs); S.source = 'cache'; S.asOf = cache.at; if (manual) toast('Showing the last data read; ' + S.liveError); return; }
      }
    }
    const snap = await fetchSnapshot();
    S.data = parseTabs(snap.tabs); S.source = 'snapshot'; S.asOf = snap.asOf;
    if (manual && !S.liveError) toast('Showing the built-in copy. Turn on live reading in Settings.');
    if (manual && S.liveError) toast(S.liveError);
  } catch {
    S.data = S.data || {sales: [], nights: [], forecast: [], customers: []};
    toast('No data could be loaded.');
  } finally {
    btn.classList.remove('spin');
    reconcileEntries();
    renderAll();
  }
};

/* entries logged on this phone drop off once the same line is in the sheet */
const sameLine = (e, r) => r.date === e.date && Math.abs(r.paid - (+e.paid || 0)) < 0.001 && r.item.trim().toLowerCase() === String(e.item).trim().toLowerCase();
const reconcileEntries = () => {
  if (!S.data || (S.source !== 'live' && S.source !== 'cache' && S.source !== 'snapshot')) return;
  let changed = false;
  S.entries.forEach((e) => { const found = S.data.sales.some((r) => sameLine(e, r)); if (found && e.status !== 'sheet') { e.status = 'sheet'; changed = true; } });
  if (changed) { S.entries = S.entries.filter((e) => e.status !== 'sheet'); save(LS.entries, S.entries); }
};

/* ================= calculations ================= */
const weekendsWithSales = (sales, mon) => [...new Set(sales.filter((r) => !mon || (r.date || '').slice(0, 7) === mon).map((r) => r.weekend).filter(Boolean))].sort((a, b) => wkNum(a) - wkNum(b));
const resolve = (sales, p) => {
  const list = weekendsWithSales(sales, p.mon), w = p.wk || 'latest';
  if (w === 'all' || !list.length) return {wk: 'all', prev: null, list};
  const cur = w === 'latest' || !list.includes(w) ? list[list.length - 1] : w, i = list.indexOf(cur);
  return {wk: cur, prev: i > 0 ? list[i - 1] : null, list};
};
const inMonth = (date, p) => !p.mon || (date || '').slice(0, 7) === p.mon;
const keep = (r, p, skip) => inMonth(r.date, p) && (skip === 'ch' || !p.ch || r.channel === p.ch) && (skip === 'fam' || !p.fam || r.family === p.fam) && (skip === 'pay' || !p.pay || r.payment === p.pay);

const buildNights = (sales, nights, forecast, p) => {
  const td = today();
  return nights.filter((n) => inMonth(n.date, p)).map((n) => {
    const lines = sales.filter((r) => r.date === n.date && keep(r, p));
    const walkin = d3.sum(lines.filter((r) => r.channel === 'Walk-in'), (r) => r.paid), other = d3.sum(lines.filter((r) => r.channel !== 'Walk-in'), (r) => r.paid);
    const f = forecast.find((x) => x.date === n.date), upcoming = n.date > td;
    return {date: n.date, night: nightName(n.date), dow: new Date(n.date + 'T00:00:00Z').getUTCDay(), weekend: n.weekend, hours: n.hours, weather: n.weather,
      condition: condition(n.weather, upcoming), payday: n.payday, upcoming, walkin, other, rent: n.rent, net: walkin + other - n.rent,
      sales: new Set(lines.filter((r) => r.channel === 'Walk-in').map((r) => r.sale_key)).size,
      rph: n.hours ? walkin / n.hours : null, p10: f ? f.p10 : null, p50: f ? f.p50 : null, p90: f ? f.p90 : null, result: f ? f.result : '', assumption: f ? f.assumption : ''};
  });
};

let simCache = {key: '', draws: []};
const simulate = (sales, nights, p) => {
  const td = today();
  const nn = Math.max(1, Math.min(3, +p.sim_n || 2)), H = Math.max(1, +p.sim_h || 5.5), rain = Math.max(0, Math.min(1, (+p.sim_rain || 0) / 100)), pay = !!p.sim_pay;
  const key = [nn, H, rain, pay, sales.length, d3.sum(sales, (r) => r.paid), nights.length].join('|');
  if (simCache.key === key) return simCache.draws;
  const walk = sales.filter((r) => r.channel === 'Walk-in');
  const perNight = nights.filter((n) => n.date <= td && n.hours > 0).map((n) => ({cond: condition(n.weather, false), hours: n.hours, sales: new Set(walk.filter((r) => r.date === n.date).map((r) => r.sale_key)).size})).filter((n) => n.cond !== 'Unknown');
  const dry = perNight.filter((n) => n.cond !== 'Rain while trading'), wet = perNight.filter((n) => n.cond === 'Rain while trading');
  const kd = d3.sum(dry, (n) => n.sales) + 0.5, hd = d3.sum(dry, (n) => n.hours) + 0.5, kr = d3.sum(wet, (n) => n.sales) + 0.5, hr = d3.sum(wet, (n) => n.hours) + 0.5;
  const paydayDates = new Set(nights.filter((n) => n.payday && n.payday !== 'No').map((n) => n.date));
  const basketOf = (rows) => d3.rollups(rows, (g) => d3.sum(g, (r) => r.paid), (r) => r.sale_key).map((d) => d[1]);
  let pool = basketOf(walk); const payPool = basketOf(walk.filter((r) => paydayDates.has(r.date)));
  if (pay && payPool.length >= 10) pool = payPool;
  const out = [];
  if (pool.length) {
    const r = rng(20261205 + nn * 7 + Math.round(H * 10) + Math.round(rain * 100) * 31 + (pay ? 5 : 0)), slots = Math.max(1, Math.round(H)), slotH = H / slots;
    for (let i = 0; i < 4000; i++) {
      let total = 0;
      for (let k = 0; k < nn; k++) {
        const ld = gamma(kd, r) / hd, lr = gamma(kr, r) / hr; let rh = 0;
        for (let j = 0; j < slots; j++) if (r() < rain) rh += slotH;
        const n = poisson(ld * (H - rh) + lr * rh, r);
        for (let c = 0; c < n; c++) total += pool[Math.floor(r() * pool.length)];
      }
      out.push(total);
    }
    out.sort((a, b) => a - b);
  }
  simCache = {key, draws: out};
  return out;
};

const compute = () => {
  const p = S.params, {sales, nights, forecast, customers} = S.data;
  /* all sales: sheet lines plus ones logged on this phone that are not in the sheet yet */
  const known = new Map(nights.map((n) => [n.date, n.weekend])), maxW = d3.max(nights, (n) => wkNum(n.weekend)) || 0;
  const weekendOf = (date) => {
    if (known.has(date)) return known.get(date);
    const d = new Date(date + 'T00:00:00Z');
    for (let back = 1; back <= 2; back++) { const q = new Date(d - back * 864e5).toISOString().slice(0, 10); if (known.has(q)) return known.get(q); }
    return 'W' + (maxW + 1);
  };
  const waiting = S.entries.filter((e) => e.status !== 'sheet' && e.date && e.item).map((e, i) => ({
    row: 100000 + i, date: e.date, time: e.time || null, hour: e.time ? +e.time.slice(0, 2) : null, item: e.item, family: e.family || 'Other',
    pieces: +e.pieces || 0, paid: +e.paid || 0, payment: e.payment || 'Not recorded', channel: e.channel || 'Walk-in', sale_no: '', customer: e.customer || '',
    notes: 'Logged on this phone' + (e.notes ? '; ' + e.notes : ''), weekend: weekendOf(e.date), sale_key: 'E' + e.id, local: true}));
  const all = sales.concat(waiting);
  const s = resolve(all, p);
  const sel = all.filter((r) => (s.wk === 'all' || r.weekend === s.wk) && keep(r, p));

  const figures = (wk) => {
    const lines = all.filter((r) => (wk === 'all' || r.weekend === wk) && keep(r, p));
    const sessions = nights.filter((n) => (wk === 'all' ? s.list.includes(n.weekend) : n.weekend === wk) && inMonth(n.date, p));
    const walk = lines.filter((r) => r.channel === 'Walk-in');
    const baskets = d3.rollups(walk, (g) => d3.sum(g, (r) => r.paid), (r) => r.sale_key).map((d) => d[1]);
    const total = d3.sum(lines, (r) => r.paid), walkin = d3.sum(walk, (r) => r.paid), hours = d3.sum(sessions, (n) => n.hours), rent = d3.sum(sessions, (n) => n.rent);
    return {total, walkin, sales: baskets.length, avg: baskets.length ? walkin / baskets.length : null, median: baskets.length ? d3.median(baskets) : null,
      rph: hours ? walkin / hours : null, hours, rent, net: total - rent, weekends: wk === 'all' ? s.list.length : 1};
  };
  const cur = figures(s.wk), prev = s.prev ? figures(s.prev) : null;
  const better = {total: 1, walkin: 1, sales: 1, avg: 1, median: 1, rph: 1, net: 1, rent: -1};
  const kpi = {};
  Object.keys(cur).forEach((k) => {
    const value = cur[k], before = prev ? prev[k] : null, change = value != null && before ? (value - before) / Math.abs(before) : null;
    kpi[k] = {value, prev: before, change_pct: change == null ? null : Math.round(Math.abs(change) * 100), direction: change == null ? '' : change > 0.005 ? 'up' : change < -0.005 ? 'down' : 'level',
      tone: change == null || !better[k] || Math.abs(change) < 0.005 ? '' : change * better[k] > 0 ? 'good' : 'bad', per_wk: s.wk === 'all' && s.list.length ? value / s.list.length : null};
  });

  const weekends = [...new Set([...nights.filter((n) => inMonth(n.date, p)).map((n) => n.weekend), ...forecast.filter((f) => !f.date || inMonth(f.date, p)).map((f) => f.weekend)].filter(Boolean))].sort((a, b) => wkNum(a) - wkNum(b));
  const weekly = weekends.map((weekend) => {
    const lines = all.filter((r) => r.weekend === weekend && keep(r, p)), sessions = nights.filter((n) => n.weekend === weekend && inMonth(n.date, p));
    const by = (c) => d3.sum(lines.filter((r) => r.channel === c), (r) => r.paid);
    const total = d3.sum(lines, (r) => r.paid), walkin = by('Walk-in'), rent = d3.sum(sessions, (n) => n.rent), hours = d3.sum(sessions, (n) => n.hours);
    const baskets = new Set(lines.filter((r) => r.channel === 'Walk-in').map((r) => r.sale_key)).size;
    const dates = sessions.map((n) => n.date).sort(), f = forecast.find((x) => x.weekend === weekend && !x.date);
    return {weekend, first: dates[0] || null, last: dates[dates.length - 1] || null, walkin, event: by('Event'), phone: by('Phone order'), total, rent, net: total - rent, hours,
      rph: hours ? walkin / hours : null, sales: baskets, avg: baskets ? walkin / baskets : null, p10: f ? f.p10 : null, p50: f ? f.p50 : null, p90: f ? f.p90 : null,
      result: f ? f.result : '', assumption: f ? f.assumption : '', traded: s.list.includes(weekend), selected: s.wk === 'all' || s.wk === weekend};
  });
  const traded = weekly.filter((w) => w.traded), best = d3.greatest(traded, (w) => w.total), target = +S.target > 0 ? +S.target : null;
  const wkinsight = {best: best ? best.weekend : '', best_total: best ? best.total : null, weekends: traded.length, target, hits: target == null ? null : traded.filter((w) => w.walkin >= target).length};

  const nightly = buildNights(all, nights, forecast, p), nightall = buildNights(all, nights, forecast, {...p, mon: ''});
  const weather = ['Dry', 'Rain, then cleared', 'Rain while trading'].map((c) => {
    const g = nightall.filter((n) => n.condition === c && n.hours > 0), hours = d3.sum(g, (n) => n.hours), walkin = d3.sum(g, (n) => n.walkin);
    return {condition: c, sessions: g.length, rph: hours ? walkin / hours : null};
  }).filter((d) => d.sessions);
  const walkSel = sel.filter((r) => r.channel === 'Walk-in' && r.hour != null && r.hour >= 18);
  const hours = d3.rollups(walkSel, (g) => d3.sum(g, (r) => r.paid), (r) => r.date, (r) => r.hour).flatMap(([date, hrs]) => hrs.map(([hour, revenue]) => ({date, hour, revenue})));
  const hTotal = d3.sum(hours, (h) => h.revenue);
  const hourshare = [18, 19, 20, 21, 22, 23].map((hour) => { const revenue = d3.sum(hours.filter((h) => h.hour === hour), (h) => h.revenue); return {hour, revenue, share_pct: hTotal ? Math.round(revenue / hTotal * 100) : 0}; });
  const mix = (skip, field) => {
    const lines = all.filter((r) => (s.wk === 'all' || r.weekend === s.wk) && keep(r, p, skip)), total = d3.sum(lines, (r) => r.paid);
    return d3.rollups(lines, (g) => d3.sum(g, (r) => r.paid), (r) => r[field]).map(([k, revenue]) => ({label: k, revenue, share_pct: total ? Math.round(revenue / total * 100) : 0})).sort((a, b) => b.revenue - a.revenue);
  };
  const basketVals = d3.rollups(sel.filter((r) => r.channel === 'Walk-in'), (g) => d3.sum(g, (r) => r.paid), (r) => r.sale_key).map((d) => d[1]);
  const baskets = [['RM1–5', 0, 5], ['RM6–10', 5, 10], ['RM11–15', 10, 15], ['RM16–20', 15, 20], ['RM21–30', 20, 30], ['RM31–50', 30, 50], ['Over RM50', 50, Infinity]]
    .map(([bin, lo, hi]) => { const count = basketVals.filter((v) => v > lo && v <= hi).length; return {label: bin, count, share_pct: basketVals.length ? Math.round(count / basketVals.length * 100) : 0}; });
  const name = (t) => { t = String(t).replace(/\([^)]*\)/g, '').replace(/["“”]/g, '').replace(/\s+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  const items = d3.rollups(sel, (g) => ({lines: g.length, pieces: d3.sum(g, (r) => r.pieces), revenue: d3.sum(g, (r) => r.paid), family: d3.greatest(d3.rollups(g, (x) => x.length, (r) => r.family), (d) => d[1])[0]}), (r) => name(r.item))
    .map(([item, v]) => ({item, ...v})).sort((a, b) => b.revenue - a.revenue).slice(0, 10);

  /* statistics on every month */
  const pts = nightall.filter((n) => !n.upcoming && n.hours > 0 && n.rph != null).sort((a, b) => a.date.localeCompare(b.date));
  let trend = pts.map((n) => ({...n, fit: null, lo: null, hi: null})), trendstats = {n: pts.length};
  if (pts.length >= 3) {
    const x0 = Date.parse(pts[0].date), xs = pts.map((n) => (Date.parse(n.date) - x0) / 864e5), ys = pts.map((n) => n.rph);
    const mx = d3.mean(xs), my = d3.mean(ys), sxx = d3.sum(xs, (x) => (x - mx) ** 2), sxy = d3.sum(xs, (x, i) => (x - mx) * (ys[i] - my)), syy = d3.sum(ys, (y) => (y - my) ** 2);
    const b = sxx ? sxy / sxx : 0, a = my - b * mx, n = xs.length, sse = d3.sum(xs, (x, i) => (ys[i] - a - b * x) ** 2), sres = Math.sqrt(sse / Math.max(1, n - 2)), t = t95(n - 2);
    trend = pts.map((pt, i) => { const fit = a + b * xs[i], h = t * sres * Math.sqrt(1 / n + (sxx ? (xs[i] - mx) ** 2 / sxx : 0)); return {...pt, fit, lo: fit - h, hi: fit + h}; });
    const se = sxx ? Math.sqrt(sse / (n - 2) / sxx) : null;
    trendstats = {slope_week: b * 7, r2: syy ? 1 - sse / syy : null, p: se ? pTwo(b / se, n - 2) : null, n, mean: my, sd: d3.deviation(ys)};
  }
  const past = nightall.filter((n) => n.hours > 0 && n.condition !== 'Unknown');
  const wet = past.filter((n) => n.condition === 'Rain while trading'), dryish = past.filter((n) => n.condition !== 'Rain while trading');
  const wtest = [['No rain while trading', dryish], ['Rain while trading', wet]].map(([group, g]) => ({label: group, ...meanCI(g.map((n) => n.rph))})).filter((d) => d.n);
  const wstats = welch(wet.map((n) => n.rph), dryish.map((n) => n.rph));
  const dowPast = nightall.filter((n) => !n.upcoming && n.hours >= 3 && n.rph != null);
  const dow = [[5, 'Friday'], [6, 'Saturday'], [0, 'Sunday']].map(([d, label]) => ({label, ...meanCI(dowPast.filter((n) => n.dow === d).map((n) => n.rph))})).filter((d) => d.n);
  const cg = nightall.filter((n) => !n.upcoming && n.p10 != null && n.p90 != null);
  const below = cg.filter((n) => n.walkin < n.p10).length, above = cg.filter((n) => n.walkin > n.p90).length, within = cg.length - below - above, w = wilson(within, cg.length);
  const calib = {n: cg.length, below, within, above, hit_pct: cg.length ? Math.round(within / cg.length * 100) : null, hit_lo: w.lo == null ? null : Math.round(w.lo * 100), hit_hi: w.hi == null ? null : Math.round(w.hi * 100),
    mae: cg.length ? d3.mean(cg, (n) => Math.abs(n.walkin - n.p50)) : null, bias: cg.length ? d3.mean(cg, (n) => n.walkin - n.p50) : null};

  const draws = simulate(all, nights, p);
  let simbins = [], simstats = null;
  if (draws.length) {
    const top = draws[Math.floor(draws.length * 0.995)] || 1, step = Math.max(10, Math.ceil(top / 22 / 10) * 10), bins = new Map();
    draws.forEach((v) => { const lo = Math.min(Math.floor(v / step), Math.floor(top / step)) * step; bins.set(lo, (bins.get(lo) || 0) + 1); });
    simbins = [...bins].sort((a, b) => a[0] - b[0]).map(([lo, count]) => ({lo, hi: lo + step, share_pct: count / draws.length * 100}));
    const q = (k) => Math.round(draws[Math.min(draws.length - 1, Math.floor(draws.length * k))]);
    simstats = {p10: q(0.1), p50: q(0.5), p90: q(0.9), target, chance: target == null ? null : Math.round(draws.filter((v) => v >= target).length / draws.length * 100)};
  }
  const upcoming = forecast.filter((f) => f.date && f.date > today()).sort((a, b) => a.date.localeCompare(b.date));
  const upWk = upcoming.length ? upcoming[0].weekend : null;

  return {all, s, sel, kpi, weekly, wkinsight, nightly, nightall, weather, hours, hourshare, families: mix('fam', 'family'), payments: mix('pay', 'payment'), baskets, basketVals,
    items, customers, trend, trendstats, wtest, wstats, dow, calib, simbins, simstats, waiting,
    upcoming: upWk ? {weekend: upWk, nights: upcoming.filter((f) => f.weekend === upWk), total: forecast.find((f) => f.weekend === upWk && !f.date)} : null};
};

/* ================= drawing helpers ================= */
const tipAt = (host, tip, ev, html) => {
  tip.innerHTML = html; tip.hidden = false;
  const b = host.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top;
  tip.style.left = Math.max(0, Math.min(b.width - tip.offsetWidth, x + 12)) + 'px';
  tip.style.top = Math.max(0, y - tip.offsetHeight - 12) + 'px';
};
const newTip = (host) => { const t = el('div', 'tip'); t.hidden = true; host.append(t); return t; };
const empty = (host, text) => { host.replaceChildren(el('p', 'empty', text)); };
const barRows = (host, rows, o) => {
  host.replaceChildren();
  if (!rows.length) { empty(host, o.empty); return; }
  const max = o.max || d3.max(rows, (d) => d[o.value]) || 1;
  rows.forEach((d, i) => {
    const row = el('div', 'brow'), track = el('div', 't'), fill = el('i'), val = el('div', 'v');
    fill.style.width = Math.max(0, d[o.value] / max * 100) + '%'; fill.style.background = o.color ? o.color(d, i) : C(0); fill.style.animationDelay = `${i * 70}ms`;
    track.append(fill); val.append(el('span', '', o.fmt(d[o.value])));
    if (o.small) val.append(el('small', '', o.small(d)));
    row.append(el('div', '', d.label), track, val); host.append(row);
  });
};
const stats = (host, items) => {
  host.replaceChildren(...items.map(([label, value]) => { const s = el('div', 'stat'); s.append(el('span', '', label), el('b', '', value)); return s; }));
};
const fmtP = (v) => v == null ? '—' : v < 0.01 ? '<0.01' : v.toFixed(2);

/* ================= render: home ================= */
const renderHome = (D) => {
  const {kpi, s} = D, all = s.wk === 'all', p = S.params;
  $('#hero-title').textContent = all ? 'All weekends' : `${s.wk} · ${(() => { const w = D.weekly.find((x) => x.weekend === s.wk); return w && w.first ? range(w.first, w.last) : ''; })()}`;
  const take = $('#takeaway'); take.replaceChildren();
  const b = (t) => el('b', '', t), txt = (t) => document.createTextNode(t);
  if (all) {
    take.append(txt('Across '), b(String(kpi.weekends.value)), txt(' weekends the stall has taken '), b(rm(kpi.total.value, 0)), txt(', of which '), b(rm(kpi.walkin.value, 0)), txt(' came from walk-in customers, at '), b(rm(kpi.rph.value, 2)), txt(' a trading hour.'));
  } else {
    take.append(txt('Took '), b(rm(kpi.total.value, 0)), txt(' in total'));
    if (s.prev && kpi.total.change_pct != null) take.append(txt(`, ${kpi.total.direction === 'level' ? 'level with' : kpi.total.direction + ' '}`), b(kpi.total.direction === 'level' ? '' : kpi.total.change_pct + '%'), txt(` on ${s.prev}`));
    take.append(txt('. '));
    if (kpi.walkin.value && kpi.rph.value != null) {
      take.append(txt('Walk-in sales of '), b(rm(kpi.walkin.value, 0)), txt(' came in at '), b(rm(kpi.rph.value, 2)), txt(' a trading hour'));
      const w = D.weekly.find((x) => x.weekend === s.wk), res = w ? w.result : '';
      if (!(p.ch || p.fam || p.pay) && w) take.append(txt(', ' + (!res || /awaiting/i.test(res) ? 'with no forecast to compare' : /above range/i.test(res) ? 'above the forecast range' : /below range/i.test(res) ? 'below the forecast range' : /median/i.test(res) ? res.toLowerCase() + ' of the forecast' : 'within the forecast range')));
      take.append(txt('.'));
    }
  }

  const defs = [['total', 'Total revenue', 0], ['walkin', 'Walk-in revenue', 0], ['sales', 'Walk-in sales', null], ['avg', 'Average sale', 2], ['rph', 'Walk-in per hour', 2], ['net', 'After rent', 0]];
  const host = $('#kpis'); host.replaceChildren();
  const fmt = (k, v, dp) => v == null || isNaN(v) ? '—' : dp == null ? d3.format(',.0f')(v) : rm(v, dp);
  defs.forEach(([k, label, dp]) => {
    const d = kpi[k], card = el('div', 'kpi'), f = el('div', 'f');
    card.append(el('div', 'l', label));
    const v = el('div', 'v', fmt(k, d.value, dp)); card.append(v);
    if (!all && s.prev && d.change_pct != null) {
      const chg = el('span', 'chg ' + d.tone, `${d.direction === 'up' ? '▲' : d.direction === 'down' ? '▼' : ''} ${d.change_pct}%`); f.append(chg, txt(` vs ${s.prev}`));
    } else if (all && d.per_wk != null) f.append(txt(`${k === 'sales' ? d3.format(',.1f')(d.per_wk) : rm(d.per_wk, 0)} a weekend`));
    if (k === 'avg' && kpi.median.value != null) f.append(txt(` · typical ${rm(kpi.median.value, 2)}`));
    if (k === 'rph' && kpi.hours.value) f.append(txt(` · ${d3.format(',.1~f')(kpi.hours.value)} h`));
    if (k === 'net' && kpi.rent.value) f.append(txt(` · rent ${rm(kpi.rent.value, 0)}`));
    card.append(f);
    const sp = el('div', 'spark'); card.append(sp); host.append(card);
    requestAnimationFrame(() => drawSpark(sp, D.weekly, k));
    if (first('kv-' + k) && d.value != null) countUp(v, d.value, (x) => fmt(k, x, dp));
  });

  drawWeekly($('#ch-weekly'), D);
  const wi = D.wkinsight, ins = $('#wk-insight'); ins.replaceChildren();
  if (wi.best) {
    ins.append(txt('Best weekend so far is '), b(wi.best), txt(' at '), b(rm(wi.best_total, 0)), txt('.'));
    if (wi.target) ins.append(txt(' '), b(String(wi.hits)), txt(' of '), b(String(wi.weekends)), txt(' weekends reached the walk-in target of '), b(rm(wi.target, 0)), txt('.'));
  }
  const ti = $('#t-input'); if (document.activeElement !== ti) ti.value = S.target || '';

  drawForecast($('#ch-forecast'), D);
  const fc = $('#fc-insight'); fc.replaceChildren();
  if (D.calib.n) fc.append(txt('Across every forecast night, '), b(String(D.calib.within)), txt(' of '), b(String(D.calib.n)), txt(' landed inside the range.'));

  const up = D.upcoming, uc = $('#upcoming-card'), box = $('#upcoming');
  uc.hidden = !up; box.replaceChildren();
  if (up) {
    const list = el('div', 'nights');
    up.nights.forEach((n) => {
      const r = el('div', 'night');
      r.append(el('div', 'd', nightName(n.date)), el('div', 'w', n.assumption));
      const m = el('div', 'm'); m.append(el('b', '', rm(n.p50, 0)), el('span', '', `${rm(n.p10, 0)}–${rm(n.p90, 0)}`)); r.append(m);
      list.append(r);
    });
    box.append(list);
    if (up.total) { const pp = el('p', 'insight'); pp.append(txt(`${up.weekend} walk-in forecast: most likely `), b(rm(up.total.p50, 0)), txt(', 8 times in 10 between '), b(rm(up.total.p10, 0)), txt(' and '), b(rm(up.total.p90, 0)), txt('.')); box.append(pp); }
  }
};
const countUp = (node, to, fmt) => {
  const t0 = performance.now(), dur = 800;
  const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); node.textContent = fmt(to * e); if (k < 1) requestAnimationFrame(step); else node.textContent = fmt(to); };
  requestAnimationFrame(step);
};
const drawSpark = (host, weekly, k) => {
  host.replaceChildren();
  const rows = weekly.filter((d) => d.traded && d[k] != null);
  if (rows.length < 2) return;
  const W = host.clientWidth || 140, H = 28, x = d3.scalePoint().domain(rows.map((d) => d.weekend)).range([2, W - 4]), y = d3.scaleLinear().domain(d3.extent(rows, (d) => d[k])).nice().range([H - 3, 3]);
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('aria-hidden', 'true');
  svg.append('path').attr('d', d3.area().x((d) => x(d.weekend)).y0(H).y1((d) => y(d[k]))(rows)).style('fill', C(0)).style('opacity', 0.1);
  svg.append('path').attr('d', d3.line().x((d) => x(d.weekend)).y((d) => y(d[k]))(rows)).style('fill', 'none').style('stroke', C(0)).style('stroke-width', 1.6);
  svg.selectAll('circle').data(rows.filter((d) => d.selected && rows.some((z) => !z.selected))).join('circle').attr('cx', (d) => x(d.weekend)).attr('cy', (d) => y(d[k])).attr('r', 3).style('fill', C(0));
};

const drawWeekly = (host, D) => {
  host.replaceChildren();
  const rows = D.weekly.filter((d) => d.traded || d.p50 != null);
  if (!rows.length) { empty(host, 'No weekends in view.'); return; }
  const target = D.wkinsight.target, anim = first('weekly');
  const W = host.clientWidth || 340, H = 260, m = {t: 24, r: 4, b: 24, l: 48};
  const x = d3.scaleBand().domain(rows.map((d) => d.weekend)).range([m.l, W - m.r]).padding(0.28);
  const y = d3.scaleLinear().domain([0, (d3.max(rows, (d) => Math.max(d.total, d.p90 || 0, target || 0)) || 1) * 1.1]).nice().range([H - m.b, m.t]);
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Revenue by weekend stacked by channel with forecast range and target');
  svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', css('--grid'));
  svg.append('g').selectAll('text').data(y.ticks(4)).join('text').attr('x', m.l - 6).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end').text((t) => rm(t, 0));
  const col = svg.append('g').selectAll('g').data(rows).join('g').style('opacity', (d) => d.selected ? 1 : 0.4);
  col.filter((d) => d.p10 != null).append('rect').attr('x', (d) => x(d.weekend) - 3).attr('width', x.bandwidth() + 6).attr('y', (d) => y(d.p90)).attr('height', (d) => Math.max(1, y(d.p10) - y(d.p90))).attr('rx', 3).style('fill', css('--band')).style('opacity', 0.6);
  col.each(function (d, i) {
    let base = 0; const g = d3.select(this);
    [['walkin', 0], ['event', 1], ['phone', 2]].forEach(([k, c]) => {
      const v = d[k]; if (!v) return;
      const rect = g.append('rect').attr('x', x(d.weekend)).attr('width', x.bandwidth()).style('fill', C(c));
      if (anim) rect.attr('y', y(base)).attr('height', 0).transition().delay(i * 70 + c * 140).duration(650).ease(d3.easeCubicOut).attr('y', y(base + v)).attr('height', Math.max(0, y(base) - y(base + v)));
      else rect.attr('y', y(base + v)).attr('height', Math.max(0, y(base) - y(base + v)));
      base += v;
    });
  });
  col.filter((d) => d.p50 != null).append('line').attr('x1', (d) => x(d.weekend) - 3).attr('x2', (d) => x(d.weekend) + x.bandwidth() + 3).attr('y1', (d) => y(d.p50)).attr('y2', (d) => y(d.p50)).style('stroke', css('--fg')).style('stroke-width', 1.3).style('stroke-dasharray', '4 3').style('opacity', 0.7);
  const small = x.bandwidth() < 34;
  col.append('text').attr('class', 'strong').attr('x', (d) => x(d.weekend) + x.bandwidth() / 2).attr('y', (d) => y(Math.max(d.total, d.traded ? 0 : (d.p90 || 0))) - 5).attr('text-anchor', 'middle')
    .style('font-size', small ? '9px' : '11px').text((d) => d.traded ? (small ? d3.format('~s')(d.total) : rm(d.total, 0)) : 'Fcst');
  if (target) {
    const ty = y(target);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', ty).attr('y2', ty).style('stroke', css('--bad')).style('stroke-width', 1.5);
    svg.append('text').attr('x', W - m.r).attr('y', ty - 5).attr('text-anchor', 'end').attr('class', 'strong').style('fill', css('--bad')).text(`Target ${rm(target, 0)}`);
  }
  svg.append('g').selectAll('text').data(rows).join('text').attr('x', (d) => x(d.weekend) + x.bandwidth() / 2).attr('y', H - 6).attr('text-anchor', 'middle').attr('class', (d) => d.selected && rows.some((z) => !z.selected) ? 'strong' : null).text((d) => d.weekend);
  const tip = newTip(host);
  svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (d) => x(d.weekend) - x.step() * x.paddingInner() / 2).attr('width', x.step()).attr('y', m.t).attr('height', H - m.t - m.b).style('fill', 'transparent').style('cursor', 'pointer')
    .on('pointermove pointerdown', (ev, d) => tipAt(host, tip, ev, `<b>${esc(d.weekend)}</b> · ${esc(range(d.first, d.last))}<br><span>Walk-in</span> ${rm(d.walkin, 0)}${d.event ? `<br><span>Event</span> ${rm(d.event, 0)}` : ''}${d.phone ? `<br><span>Phone order</span> ${rm(d.phone, 0)}` : ''}<br><span>Total</span> ${rm(d.total, 0)} · <span>after rent</span> ${rm(d.net, 0)}${d.p50 != null ? `<br><span>Forecast</span> ${rm(d.p10, 0)}–${rm(d.p90, 0)}, median ${rm(d.p50, 0)}` : ''}${target && d.traded ? `<br><span>Target</span> ${d.walkin >= target ? 'reached' : 'missed by ' + rm(target - d.walkin, 0)}` : ''}`))
    .on('pointerleave', () => { tip.hidden = true; })
    .on('click', (ev, d) => { if (d.traded) setParams({wk: S.params.wk === d.weekend ? 'latest' : d.weekend}); });
};

const drawForecast = (host, D) => {
  host.replaceChildren();
  const rows = D.nightly.filter((d) => d.p50 != null && (D.s.wk === 'all' || d.weekend === D.s.wk));
  if (!rows.length) { empty(host, 'No forecast for this weekend.'); return; }
  const W = host.clientWidth || 340, rowH = 42, m = {t: 6, r: 40, b: 22, l: 92}, H = m.t + m.b + rows.length * rowH;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => Math.max(d.p90, d.walkin)) * 1.05]).nice().range([m.l, W - m.r]);
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Forecast range, median and actual walk-in revenue by night');
  svg.append('g').selectAll('line').data(x.ticks(3)).join('line').attr('x1', x).attr('x2', x).attr('y1', m.t).attr('y2', H - m.b).style('stroke', css('--grid'));
  svg.append('g').selectAll('text').data(x.ticks(3)).join('text').attr('x', x).attr('y', H - 5).attr('text-anchor', 'middle').text((t) => rm(t, 0));
  const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH})`);
  g.append('text').attr('class', 'strong').attr('x', 0).attr('y', 16).text((d) => d.night);
  g.append('text').attr('x', 0).attr('y', 31).text((d) => d.upcoming ? 'Upcoming' : (d.result || '').replace(/ \(below range\)/, ''));
  g.append('rect').attr('x', (d) => x(d.p10)).attr('width', (d) => Math.max(2, x(d.p90) - x(d.p10))).attr('y', 10).attr('height', 14).attr('rx', 7).style('fill', css('--band')).style('opacity', 0.75);
  g.append('line').attr('x1', (d) => x(d.p50)).attr('x2', (d) => x(d.p50)).attr('y1', 6).attr('y2', 28).style('stroke', css('--fg')).style('stroke-width', 2);
  const done = g.filter((d) => !d.upcoming);
  const dot = done.append('circle').attr('cy', 17).attr('r', 6).style('fill', (d) => d.walkin < d.p10 ? css('--bad') : d.walkin > d.p90 ? css('--ok') : C(0)).style('stroke', css('--panel')).style('stroke-width', 2);
  if (first('fc')) dot.attr('cx', x(0)).transition().delay((d, i) => i * 100).duration(800).ease(d3.easeBackOut.overshoot(1.2)).attr('cx', (d) => x(d.walkin)); else dot.attr('cx', (d) => x(d.walkin));
  done.append('text').attr('class', 'strong').attr('x', (d) => x(d.walkin) + (x(d.walkin) > W - m.r - 10 ? -9 : 9)).attr('text-anchor', (d) => x(d.walkin) > W - m.r - 10 ? 'end' : 'start').attr('y', 6).text((d) => rm(d.walkin, 0));
};

/* ================= render: insights ================= */
const renderInsights = (D) => {
  const heat = $('#heat'); heat.replaceChildren();
  const nights = D.nightly.filter((d) => !d.upcoming && d.hours > 0 && (D.s.wk === 'all' || d.weekend === D.s.wk));
  const hrs = [18, 19, 20, 21, 22, 23], max = d3.max(D.hours, (d) => d.revenue) || 1;
  if (!nights.length) empty(heat, 'No trading nights in view.');
  else {
    const t = el('table', 'table heat'), head = t.createTHead().insertRow();
    head.append(el('th', '', 'Night')); hrs.forEach((h) => head.append(el('th', '', `${h - 12}pm`)));
    const body = t.createTBody();
    nights.forEach((nt) => {
      const tr = body.insertRow(); tr.insertCell().textContent = nt.night.replace(/^(\w{3}) /, '$1 ');
      hrs.forEach((h) => {
        const td = tr.insertCell(), d = D.hours.find((x) => x.date === nt.date && x.hour === h), div = el('div');
        if (d) { const k = d.revenue / max; div.style.background = `color-mix(in srgb, ${C(0)} ${Math.round(12 + k * 78)}%, transparent)`; div.style.color = k > 0.55 ? '#fff' : css('--fg'); div.textContent = d3.format(',')(d.revenue); }
        else div.style.background = `color-mix(in srgb, ${css('--muted')} 8%, transparent)`;
        td.append(div);
      });
    });
    const tr = body.insertRow(); tr.insertCell().textContent = 'Share';
    hrs.forEach((h) => { const d = D.hourshare.find((x) => x.hour === h), div = el('div', '', d ? d.share_pct + '%' : ''); div.style.color = css('--muted'); tr.insertCell().append(div); });
    heat.append(t);
  }
  const peak = $('#peak'), top = d3.greatest(D.hourshare, (d) => d.revenue); peak.replaceChildren();
  if (top && top.revenue) peak.append(document.createTextNode('The busiest hour in view is '), el('b', '', `${top.hour - 12} PM`), document.createTextNode(', with '), el('b', '', top.share_pct + '%'), document.createTextNode(' of walk-in takings.'));

  barRows($('#bars-weather'), D.weather.map((d) => ({...d, label: d.condition})), {value: 'rph', fmt: (v) => rm(v, 2) + '/h', small: (d) => `${d.sessions} nights`, empty: 'No past sessions yet.',
    color: (d) => d.condition === 'Dry' ? C(0) : d.condition === 'Rain while trading' ? css('--bad') : css('--band')});
  barRows($('#bars-fam'), D.families, {value: 'revenue', fmt: (v) => rm(v, 0), small: (d) => d.share_pct + '%', empty: 'No sales in view.', color: (d, i) => C(i)});
  const payCol = (p) => p === 'QR' ? C(0) : p === 'Cash' ? C(1) : p === 'TnG' ? C(2) : css('--band');
  barRows($('#bars-pay'), D.payments, {value: 'revenue', fmt: (v) => rm(v, 0), small: (d) => d.share_pct + '%', empty: 'No sales in view.', color: (d) => payCol(d.label)});
  barRows($('#bars-basket'), D.baskets.some((d) => d.count) ? D.baskets : [], {value: 'count', fmt: (v) => String(v), small: (d) => d.share_pct + '%', empty: 'No walk-in sales in view.', color: () => C(1)});
  const bi = $('#basket-insight'); bi.replaceChildren();
  if (D.kpi.median.value != null) bi.append(document.createTextNode('The typical sale is '), el('b', '', rm(D.kpi.median.value, 2)), document.createTextNode('.'));

  const ti = $('#tb-items'); ti.replaceChildren();
  if (!D.items.length) { const td = ti.insertRow().insertCell(); td.colSpan = 4; td.textContent = 'No sales in view.'; }
  D.items.forEach((d) => { const tr = ti.insertRow(); const c = tr.insertCell(); c.append(document.createTextNode(d.item), el('small', '', d.family)); [d.lines, d.pieces].forEach((v) => { const td = tr.insertCell(); td.className = 'n'; td.textContent = d3.format(',')(v); }); const r = tr.insertCell(); r.className = 'n'; r.textContent = rm(d.revenue, 0); });

  const tc = $('#tb-customers'); tc.replaceChildren();
  const cust = D.customers.slice().sort((a, b) => b.spent - a.spent);
  $('#customers-note').textContent = S.source === 'snapshot' ? 'Customer names are kept out of the built-in copy. Turn on live reading in Settings to see them.' : 'From the Customers tab of the sheet.';
  if (!cust.length) { const td = tc.insertRow().insertCell(); td.colSpan = 4; td.textContent = S.source === 'snapshot' ? 'Available when reading the sheet live.' : 'No customers recorded yet.'; }
  cust.forEach((d) => { const tr = tc.insertRow(); const c = tr.insertCell(); c.append(document.createTextNode(d.customer)); if (d.notes) c.append(el('small', '', d.notes)); const v = tr.insertCell(); v.className = 'n'; v.textContent = d.nights; const sp = tr.insertCell(); sp.className = 'n'; sp.textContent = rm(d.spent, 0); tr.insertCell().textContent = d.last ? nightName(d.last) : '—'; });
};

/* ================= render: lab ================= */
const ciChart = (host, rows, o) => {
  host.replaceChildren();
  if (!rows.length) { empty(host, 'Not enough nights yet.'); return; }
  const W = host.clientWidth || 320, rowH = 44, m = {t: 6, r: 14, b: 22, l: o.left || 120}, H = m.t + m.b + rows.length * rowH;
  const x = d3.scaleLinear().domain([0, (d3.max(rows, (d) => d.hi ?? d.mean) || 1) * 1.08]).nice().range([m.l, W - m.r]);
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', o.aria);
  svg.append('g').selectAll('line').data(x.ticks(3)).join('line').attr('x1', x).attr('x2', x).attr('y1', m.t).attr('y2', H - m.b).style('stroke', css('--grid'));
  svg.append('g').selectAll('text').data(x.ticks(3)).join('text').attr('x', x).attr('y', H - 5).attr('text-anchor', 'middle').text((t) => rm(t, 0));
  const g = svg.append('g').selectAll('g').data(rows).join('g').attr('transform', (d, i) => `translate(0,${m.t + i * rowH + 18})`);
  g.append('text').attr('class', 'strong').attr('x', 0).attr('y', -2).text((d) => d.label);
  g.append('text').attr('x', 0).attr('y', 13).text((d) => `${d.n} ${d.n === 1 ? 'night' : 'nights'}`);
  g.filter((d) => d.lo != null).append('line').attr('x1', (d) => x(Math.max(0, d.lo))).attr('x2', (d) => x(d.hi)).style('stroke', (d, i) => o.color(d, i)).style('stroke-width', 3).style('stroke-linecap', 'round').style('opacity', 0.45);
  g.append('circle').attr('cx', (d) => x(d.mean)).attr('r', 6).style('fill', (d, i) => o.color(d, i)).style('stroke', css('--panel')).style('stroke-width', 2);
  g.append('text').attr('class', 'strong').attr('x', (d) => Math.min(W - m.r - 10, x(d.mean))).attr('y', -9).attr('text-anchor', 'middle').text((d) => rm(d.mean, 0));
};
const renderLab = (D) => {
  const p = S.params;
  $('#o-n').textContent = p.sim_n; $('#o-h').textContent = p.sim_h + ' h'; $('#o-rain').textContent = p.sim_rain + '%';
  ['n', 'h', 'rain'].forEach((k) => { const i = $('#s-' + k); if (document.activeElement !== i) i.value = p['sim_' + k]; });
  $('#s-pay').checked = !!p.sim_pay;
  const ss = D.simstats;
  stats($('#sim-stats'), [['Low case (P10)', ss ? rm(ss.p10, 0) : '—'], ['Most likely', ss ? rm(ss.p50, 0) : '—'], ['High case (P90)', ss ? rm(ss.p90, 0) : '—'], ['Chance of target', ss && ss.chance != null ? ss.chance + '%' : 'Set a target']]);
  drawSim($('#ch-sim'), D);
  const si = $('#sim-insight'); si.replaceChildren();
  if (ss) si.append(document.createTextNode('With these settings the weekend most likely brings '), el('b', '', rm(ss.p50, 0)), document.createTextNode(' from walk-in customers, and 8 times in 10 between '), el('b', '', rm(ss.p10, 0)), document.createTextNode(' and '), el('b', '', rm(ss.p90, 0)), document.createTextNode('.'));

  drawTrend($('#ch-trend'), D);
  const t = D.trendstats;
  stats($('#trend-stats'), [['Change a week', t.slope_week != null ? rm(t.slope_week, 2) : '—'], ['R²', t.r2 != null ? t.r2.toFixed(2) : '—'], ['p-value', fmtP(t.p)], ['Nights', String(t.n)], ['Average RM/h', t.mean != null ? rm(t.mean, 2) : '—'], ['Spread (SD)', t.sd != null ? rm(t.sd, 2) : '—']]);
  const ti = $('#trend-insight'); ti.replaceChildren();
  if (t.slope_week != null) ti.append(document.createTextNode(`The trend is ${t.slope_week > 0 ? 'rising' : t.slope_week < 0 ? 'falling' : 'flat'} by `), el('b', '', rm(Math.abs(t.slope_week), 2)), document.createTextNode(` an hour each week (p = ${fmtP(t.p)}), ${t.p == null ? 'with too few nights to test' : t.p < 0.05 ? 'a real trend by the usual 5% test' : 'not yet distinguishable from night-to-night noise'}.`));

  ciChart($('#ch-rain'), D.wtest, {left: 150, aria: 'Takings per hour with and without rain while trading', color: (d) => /^Rain/.test(d.label) ? css('--bad') : C(0)});
  const ri = $('#rain-insight'), w = D.wstats; ri.replaceChildren();
  if (w) ri.append(document.createTextNode('Rain while trading changes takings by '), el('b', '', rm(w.diff, 2)), document.createTextNode(' an hour (95% CI '), el('b', '', rm(w.lo, 2)), document.createTextNode(' to '), el('b', '', rm(w.hi, 2)), document.createTextNode(`; p = ${fmtP(w.p)}).`));
  ciChart($('#ch-dow'), D.dow, {left: 90, aria: 'Takings per hour by night of the week', color: (d, i) => C(i)});

  const c = D.calib;
  barRows($('#bars-calib'), c.n ? [{label: 'Below range', v: c.below, k: 'below'}, {label: 'Inside range', v: c.within, k: 'within'}, {label: 'Above range', v: c.above, k: 'above'}] : [],
    {value: 'v', max: c.n, fmt: (v) => String(v), small: (d) => `${Math.round(d.v / c.n * 100)}% · expect ${d.k === 'within' ? 80 : 10}%`, empty: 'No past nights with a forecast yet.', color: (d) => d.k === 'within' ? C(0) : d.k === 'below' ? css('--bad') : css('--ok')});
  stats($('#calib-stats'), [['Hit rate', c.hit_pct != null ? `${c.hit_pct}%` : '—'], ['95% interval', c.hit_lo != null ? `${c.hit_lo}–${c.hit_hi}%` : '—'], ['Typical miss', rm(c.mae, 0)], ['Bias', rm(c.bias, 0)]]);
};
const drawSim = (host, D) => {
  host.replaceChildren();
  const rows = D.simbins, st = D.simstats;
  if (!rows.length) { empty(host, 'Not enough past sales to simulate yet.'); return; }
  const W = host.clientWidth || 340, H = 240, m = {t: 30, r: 8, b: 24, l: 34};
  const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.hi)]).range([m.l, W - m.r]), y = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.share_pct) * 1.15]).nice().range([H - m.b, m.t]);
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Distribution of simulated weekend walk-in revenue');
  svg.append('g').selectAll('line').data(y.ticks(3)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', css('--grid'));
  svg.append('g').selectAll('text').data(y.ticks(3)).join('text').attr('x', m.l - 5).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end').text((t) => t + '%');
  svg.append('g').selectAll('text').data(x.ticks(W < 420 ? 4 : 7)).join('text').attr('x', x).attr('y', H - 6).attr('text-anchor', 'middle').text((t) => rm(t, 0));
  const bars = svg.append('g').selectAll('rect').data(rows).join('rect').attr('x', (d) => x(d.lo) + 1).attr('width', (d) => Math.max(1, x(d.hi) - x(d.lo) - 2)).attr('rx', 2)
    .style('fill', (d) => st && (d.hi <= st.p10 || d.lo >= st.p90) ? css('--band') : C(0));
  if (motion()) bars.attr('y', y(0)).attr('height', 0).transition().delay((d, i) => i * 18).duration(550).ease(d3.easeCubicOut).attr('y', (d) => y(d.share_pct)).attr('height', (d) => y(0) - y(d.share_pct));
  else bars.attr('y', (d) => y(d.share_pct)).attr('height', (d) => y(0) - y(d.share_pct));
  const mark = (v, label, color, row) => {
    if (v == null) return;
    svg.append('line').attr('x1', x(v)).attr('x2', x(v)).attr('y1', m.t - 4 + row * 12).attr('y2', H - m.b).style('stroke', color).style('stroke-width', 1.5).style('stroke-dasharray', row ? null : '4 3');
    svg.append('text').attr('x', x(v)).attr('y', m.t - 8 + row * 12).attr('text-anchor', x(v) > W - 70 ? 'end' : x(v) < 70 ? 'start' : 'middle').attr('class', 'strong').style('fill', color).text(label);
  };
  if (st) { mark(st.p50, `Most likely ${rm(st.p50, 0)}`, css('--fg'), 0); mark(st.target, `Target ${rm(st.target, 0)}`, css('--bad'), 1); }
  const tip = newTip(host);
  bars.on('pointermove pointerdown', (ev, d) => tipAt(host, tip, ev, `<b>${rm(d.lo, 0)}–${rm(d.hi, 0)}</b><br><span>Share of simulated weekends</span> ${d.share_pct.toFixed(1)}%`)).on('pointerleave', () => { tip.hidden = true; });
};
const drawTrend = (host, D) => {
  host.replaceChildren();
  const rows = D.trend;
  if (rows.length < 3) { empty(host, 'At least three trading nights are needed for a trend.'); return; }
  const W = host.clientWidth || 340, H = 240, m = {t: 12, r: 10, b: 24, l: 44};
  const x = d3.scaleUtc().domain(d3.extent(rows, (d) => new Date(d.date + 'T00:00:00Z'))).range([m.l + 6, W - m.r - 6]);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (d) => Math.max(d.rph, d.hi || 0)) * 1.1]).nice().range([H - m.b, m.t]);
  const X = (d) => x(new Date(d.date + 'T00:00:00Z'));
  const svg = d3.select(host).append('svg').attr('width', W).attr('height', H).attr('role', 'img').attr('aria-label', 'Walk-in revenue per hour by night with a trend line');
  svg.append('g').selectAll('line').data(y.ticks(4)).join('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y).attr('y2', y).style('stroke', css('--grid'));
  svg.append('g').selectAll('text').data(y.ticks(4)).join('text').attr('x', m.l - 6).attr('y', (t) => y(t) + 4).attr('text-anchor', 'end').text((t) => rm(t, 0));
  svg.append('g').selectAll('text').data(x.ticks(W < 420 ? 3 : 6)).join('text').attr('x', x).attr('y', H - 6).attr('text-anchor', 'middle').text((t) => d3.utcFormat('%-d %b')(t));
  if (rows[0].fit != null) {
    svg.append('path').attr('d', d3.area().x(X).y0((d) => y(d.lo)).y1((d) => y(d.hi))(rows)).style('fill', C(0)).style('opacity', 0.12);
    const line = svg.append('path').attr('d', d3.line().x(X).y((d) => y(d.fit))(rows)).style('fill', 'none').style('stroke', C(0)).style('stroke-width', 2.2);
    if (first('trend')) { const L = line.node().getTotalLength(); line.style('stroke-dasharray', `${L} ${L}`).style('stroke-dashoffset', L).transition().duration(1100).ease(d3.easeCubicOut).style('stroke-dashoffset', 0); }
  }
  const col = (c) => c === 'Rain while trading' ? css('--bad') : c === 'Rain, then cleared' ? css('--warn') : C(0);
  const dots = svg.append('g').selectAll('circle').data(rows).join('circle').attr('cx', X).attr('cy', (d) => y(d.rph)).attr('r', 5.5).style('fill', (d) => col(d.condition)).style('stroke', css('--panel')).style('stroke-width', 1.5);
  const tip = newTip(host);
  dots.on('pointermove pointerdown', (ev, d) => tipAt(host, tip, ev, `<b>${esc(d.night)}</b><br><span>RM per hour</span> ${rm(d.rph, 2)}<br><span>Trend</span> ${d.fit == null ? '—' : rm(d.fit, 2)}<br><span>${esc(d.condition)}</span>`)).on('pointerleave', () => { tip.hidden = true; });
};

/* ================= render: sales ================= */
const renderSales = (D) => {
  const fams = [...new Set(D.all.map((d) => d.family))].sort();
  const lf = $('#lf-fam'), keepV = lf.value;
  lf.replaceChildren(...(fams.length ? fams : ['Name items', 'Phone chains & loops', 'Key chains, figurines & charms', 'Hair accessories', 'Other']).map((f) => new Option(f, f)));
  lf.value = keepV || (fams.includes('Name items') ? 'Name items' : lf.value);
  const names = [...new Set(D.all.map((d) => d.item.replace(/\([^)]*\)/g, '').trim()))].sort();
  $('#item-list').replaceChildren(...names.map((n) => new Option(n)));
  const dt = $('#lf-date'); if (!dt.value) dt.value = today();
  const tm = $('#lf-time'); if (!tm.value && document.activeElement !== tm) { const n = new Date(); tm.value = `${pad(n.getHours())}:${pad(n.getMinutes())}`; }

  const wb = $('#waiting-box'), waiting = S.entries.filter((e) => e.status !== 'sheet');
  wb.hidden = !waiting.length; $('#waiting-count').textContent = waiting.length;
  const tw = $('#tb-waiting'); tw.replaceChildren();
  waiting.slice().sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))).forEach((e) => {
    const tr = tw.insertRow(); tr.insertCell().textContent = nightName(e.date); tr.insertCell().textContent = e.time || '—'; tr.insertCell().textContent = e.item;
    const p = tr.insertCell(); p.className = 'n'; p.textContent = rm(+e.paid, (+e.paid) % 1 ? 2 : 0);
    const x = tr.insertCell(); const btn = el('button', 'icon-btn small', '✕'); btn.type = 'button'; btn.setAttribute('aria-label', 'Remove this sale'); btn.addEventListener('click', () => { S.entries = S.entries.filter((z) => z.id !== e.id); save(LS.entries, S.entries); renderAll(); }); x.append(btn);
  });
  $('#btn-open-sheet').href = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId(S.settings.sheet) || DEFAULT_SHEET)}/edit`;
  $('#btn-share').hidden = !navigator.share;

  const nl = $('#nights-list'); nl.replaceChildren();
  const rows = D.nightly.filter((d) => D.s.wk === 'all' || d.weekend === D.s.wk).slice().reverse();
  if (!rows.length) empty(nl, 'No sessions in view.');
  rows.forEach((d) => {
    const r = el('div', 'night');
    r.append(el('div', 'd', `${d.night} · ${d.weekend}`), el('div', 'w', `${d3.format('.1~f')(d.hours)} h · ${d.weather || 'Weather not recorded'}`));
    const m = el('div', 'm'); m.append(el('b', '', d.upcoming ? '—' : rm(d.walkin, 0)), el('span', '', d.upcoming || d.rph == null ? 'walk-in' : rm(d.rph, 2) + '/h')); r.append(m);
    const res = el('div', 'r');
    res.append(el('span', 'pill ' + resultClass(d.result), d.upcoming ? 'Upcoming' : (d.result || 'No forecast')));
    if (d.p50 != null) res.append(document.createTextNode(`Forecast ${rm(d.p50, 0)}`));
    if (d.other) res.append(document.createTextNode(`· Event and phone ${rm(d.other, 0)}`));
    if (!d.upcoming) res.append(document.createTextNode(`· After rent ${rm(d.net, 0)}`));
    r.append(res); nl.append(r);
  });

  const tb = $('#tb-log'); tb.replaceChildren();
  const q = S.q;
  let lines = D.sel.filter((d) => !q || `${d.item} ${d.notes} ${d.customer} ${d.family}`.toLowerCase().includes(q))
    .slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.time || '').localeCompare(a.time || '') || b.row - a.row);
  if (!lines.length) { const td = tb.insertRow().insertCell(); td.colSpan = 4; td.textContent = q ? 'No lines match that search.' : 'No sales in view.'; }
  const total = lines.length; if (!S.showAll) lines = lines.slice(0, 25);
  $('#log-more').textContent = S.showAll ? 'Latest 25' : `Show all ${total}`;
  $('#log-more').hidden = total <= 25 && !S.showAll;
  lines.forEach((d) => {
    const tr = tb.insertRow();
    const w = tr.insertCell(); w.append(document.createTextNode(nightName(d.date))); w.append(el('small', '', d.time || '—'));
    const it = tr.insertCell(); it.append(document.createTextNode(d.item)); it.append(el('small', '', `${d.family} · ${d.channel}${d.local ? ' · on this phone' : ''}`));
    const p = tr.insertCell(); p.className = 'n'; p.textContent = rm(d.paid, d.paid % 1 ? 2 : 0);
    tr.insertCell().textContent = d.payment;
  });
};

/* ================= render: settings ================= */
const renderSettings = () => {
  $('#set-live').checked = !!S.settings.live;
  const ss = $('#set-sheet'); if (document.activeElement !== ss) ss.value = S.settings.sheet || DEFAULT_SHEET;
  const at = S.asOf ? new Date(S.asOf) : null, when = at && !isNaN(at) ? at.toLocaleString(undefined, {day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'}) : '';
  $('#data-status').textContent = S.source === 'live' ? `Reading the Google Sheet live. Last read ${when}.`
    : S.source === 'cache' ? `Showing the last data read from the sheet (${when}). ${S.liveError}`
      : `Showing the copy built into the app (${S.asOf ? new Date(S.asOf + 'T00:00:00').toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'}) : ''}).${S.liveError ? ' ' + S.liveError : ''}`;
  $('#app-version').textContent = 'v' + VERSION;
};

const renderBadge = () => {
  const b = $('#data-badge');
  b.className = 'badge ' + (S.source === 'live' ? 'live' : S.source === 'cache' ? 'off' : 'snap');
  const at = S.asOf ? new Date(S.source === 'snapshot' ? S.asOf + 'T00:00:00' : S.asOf) : null;
  const when = at && !isNaN(at) ? at.toLocaleDateString(undefined, {day: 'numeric', month: 'short'}) : '';
  b.textContent = S.source === 'live' ? 'Live from the sheet' : S.source === 'cache' ? `Saved copy · ${when}` : `Built-in copy · ${when}`;
};

/* ================= filters ================= */
const fillFilters = (D) => {
  const p = S.params, all = D.all;
  const months = [...new Set(all.map((d) => (d.date || '').slice(0, 7)).filter(Boolean))].sort().reverse(), mf = d3.utcFormat('%B %Y');
  $('#f-mon').replaceChildren(new Option('All months', ''), ...months.map((m) => new Option(mf(new Date(m + '-01T00:00:00Z')), m)));
  $('#f-mon').value = p.mon || '';
  const list = weekendsWithSales(all, p.mon), latest = list[list.length - 1];
  $('#f-wk').replaceChildren(new Option(latest ? `Latest (${latest})` : 'Latest', 'latest'), new Option('All weekends', 'all'), ...list.slice().reverse().map((w) => new Option(w, w)));
  $('#f-wk').value = p.wk === 'all' || p.wk === 'latest' || list.includes(p.wk) ? p.wk : 'latest';
  const opts = (k) => [...new Set(all.map((d) => d[k]))].sort();
  $('#f-fam').replaceChildren(new Option('All families', ''), ...opts('family').map((f) => new Option(f, f))); $('#f-fam').value = p.fam || '';
  $('#f-pay').replaceChildren(new Option('All payments', ''), ...opts('payment').map((f) => new Option(f, f))); $('#f-pay').value = p.pay || '';
  $('#f-ch').value = p.ch || '';
  $('#filter-dot').hidden = !(p.mon || (p.wk && p.wk !== 'latest') || p.ch || p.fam || p.pay);
};
const setParams = (patch) => { Object.assign(S.params, patch); save(LS.params, S.params); renderAll(); };

/* ================= main render ================= */
const renderAll = () => {
  if (!S.data) return;
  const D = S.D = compute();
  renderBadge(); fillFilters(D); renderSettings();
  renderView(D);
};
const renderView = (D = S.D) => {
  if (!D) return;
  ({home: renderHome, insights: renderInsights, lab: renderLab, sales: renderSales, settings: () => {}})[S.tab](D);
};
const showTab = (tab) => {
  S.tab = tab;
  $$('.view').forEach((v) => { v.hidden = v.dataset.view !== tab; });
  $$('.tabs button').forEach((b) => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  if (location.hash.slice(1) !== tab) history.replaceState(null, '', '#' + tab);
  window.scrollTo({top: 0});
  renderView();
};

/* ================= events ================= */
const wire = () => {
  $$('.tabs button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  $('#data-badge').addEventListener('click', () => showTab('settings'));
  $('#btn-refresh').addEventListener('click', () => loadData(true));
  const fl = $('#filters'), fb = $('#btn-filters');
  const toggle = (open) => { fl.hidden = !open; fb.setAttribute('aria-expanded', String(open)); };
  fb.addEventListener('click', () => toggle(fl.hidden));
  $('#f-done').addEventListener('click', () => toggle(false));
  $('#f-mon').addEventListener('change', (e) => setParams({mon: e.target.value, wk: 'latest'}));
  $('#f-wk').addEventListener('change', (e) => setParams({wk: e.target.value}));
  $('#f-ch').addEventListener('change', (e) => setParams({ch: e.target.value}));
  $('#f-fam').addEventListener('change', (e) => setParams({fam: e.target.value}));
  $('#f-pay').addEventListener('change', (e) => setParams({pay: e.target.value}));
  $('#f-reset').addEventListener('click', () => setParams({mon: '', wk: 'latest', ch: '', fam: '', pay: ''}));

  $('#t-save').addEventListener('click', () => { const v = +$('#t-input').value; S.target = v > 0 ? v : null; save(LS.target, S.target); toast(S.target ? `Target set to ${rm(S.target, 0)}` : 'Target cleared'); renderAll(); });

  let simTimer = null;
  const sim = (k, v) => { $('#o-' + k).textContent = k === 'rain' ? v + '%' : k === 'h' ? v + ' h' : v; clearTimeout(simTimer); simTimer = setTimeout(() => setParams({['sim_' + k]: +v}), 200); };
  ['n', 'h', 'rain'].forEach((k) => $('#s-' + k).addEventListener('input', (e) => sim(k, e.target.value)));
  $('#s-pay').addEventListener('change', (e) => setParams({sim_pay: e.target.checked}));

  $('#log-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const val = (id) => ($(id).value || '').trim();
    const sale = {id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), date: val('#lf-date'), time: val('#lf-time'), item: val('#lf-item'), family: val('#lf-fam') || 'Other',
      pieces: Number(val('#lf-pcs')) || 0, paid: Number(val('#lf-paid')), payment: val('#lf-pay') || 'QR', channel: val('#lf-ch') || 'Walk-in', customer: val('#lf-cust'), notes: val('#lf-notes'),
      status: 'waiting', created_at: new Date().toISOString()};
    const msg = $('#lf-msg');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sale.date) || !sale.item || val('#lf-paid') === '' || !(sale.paid >= 0)) { msg.className = 'msg bad'; msg.textContent = 'Add a date, an item and the amount paid.'; msg.hidden = false; return; }
    S.entries.push(sale); save(LS.entries, S.entries);
    msg.className = 'msg ok'; msg.textContent = `Saved ${rm(sale.paid, sale.paid % 1 ? 2 : 0)} for ${sale.item}. It counts in every figure now.`; msg.hidden = false;
    ['#lf-item', '#lf-paid', '#lf-cust', '#lf-notes', '#lf-time'].forEach((id) => { $(id).value = ''; });
    $('#lf-pcs').value = 1;
    if (navigator.vibrate) navigator.vibrate(30);
    renderAll();
  });
  const rowsTSV = () => S.entries.filter((e) => e.status !== 'sheet').sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))).map((e) => {
    const d = new Date(e.date + 'T00:00:00Z'), sheetDate = `${d3.utcFormat('%a')(d)} ${d.getUTCDate()} ${d3.utcFormat('%b')(d)} ${d.getUTCFullYear()}`;
    const t = e.time ? (() => { const [h, m] = e.time.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; })() : '';
    return [sheetDate, t, e.item, e.family, e.pieces, e.paid, e.payment, e.channel, '', e.customer || '', e.notes || ''].map((v) => String(v).replace(/[\t\n]/g, ' ')).join('\t');
  }).join('\n');
  $('#btn-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(rowsTSV()); toast('Copied. Paste into the first empty row of the Sales Log tab.'); }
    catch { toast('Copy did not work here; try Share instead.'); }
  });
  $('#btn-share').addEventListener('click', async () => { try { await navigator.share({title: 'CBS sales to add', text: rowsTSV()}); } catch { /* cancelled */ } });

  $('#log-q').addEventListener('input', (e) => { S.q = e.target.value.trim().toLowerCase(); renderView(); });
  $('#log-more').addEventListener('click', () => { S.showAll = !S.showAll; renderView(); });

  $('#set-save').addEventListener('click', () => {
    S.settings = {live: $('#set-live').checked, sheet: sheetId($('#set-sheet').value) || DEFAULT_SHEET};
    save(LS.settings, S.settings); loadData(true);
  });
  $('#set-clear').addEventListener('click', () => {
    if (!S.entries.length) { toast('Nothing logged on this phone.'); return; }
    const b = $('#set-clear');
    if (b.dataset.armed) { S.entries = []; save(LS.entries, S.entries); delete b.dataset.armed; b.textContent = 'Clear logged sales'; toast('Logged sales cleared'); renderAll(); return; }
    b.dataset.armed = '1'; b.textContent = 'Tap again to clear'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Clear logged sales'; }, 4000);
  });

  let rt = null, lastW = innerWidth;
  addEventListener('resize', () => { if (Math.abs(innerWidth - lastW) < 2) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(() => renderView(), 180); });
  addEventListener('online', () => { if (S.settings.live) loadData(false); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.settings.live && S.asOf && Date.now() - Date.parse(S.asOf) > 10 * 60e3) loadData(false); });
  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    $('meta[name=theme-color]').content = t === 'dark' ? '#0f1115' : '#f5f4f0';
    const b = $('#btn-theme'), label = t === 'dark' ? 'Switch to light mode' : 'Switch to night mode';
    b.setAttribute('aria-label', label); b.title = label;
  };
  applyTheme(load(LS.theme, 'dark'));
  $('#btn-theme').addEventListener('click', () => {
    const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    save(LS.theme, t); applyTheme(t); renderView();
  });
};

/* ================= install & service worker ================= */
const installHints = () => {
  const hint = $('#install-hint'), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone || load(LS.install, false)) return;
  let deferred = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; $('#btn-install').hidden = false; $('#install-text').textContent = 'Install CBS Monitor on your phone for one-tap access, even offline.'; hint.hidden = false; });
  if (/iphone|ipad|ipod/i.test(navigator.userAgent)) { $('#install-text').textContent = 'To install: tap Share, then "Add to Home Screen".'; hint.hidden = false; }
  $('#btn-install').addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice; deferred = null; hint.hidden = true; });
  $('#install-close').addEventListener('click', () => { hint.hidden = true; save(LS.install, true); });
  addEventListener('appinstalled', () => { hint.hidden = true; save(LS.install, true); });
};
if ('serviceWorker' in navigator) {
  addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('A new version is ready. Close and reopen the app to use it.'); });
      });
    }).catch(() => { /* offline support unavailable */ });
  });
}

wire();
installHints();
showTab(['home', 'insights', 'lab', 'sales', 'settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home');
loadData(false);
