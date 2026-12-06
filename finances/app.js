/* Finances — aplicació local. Dades a data/finances.sqlite via api/index.php */
'use strict';

/* ================= Utilitats ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (d = 0) => new Intl.NumberFormat('ca-ES', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: true });
const NF = [0, 1, 2, 3, 4, 6, 8].reduce((o, d) => (o[d] = nf(d), o), {});
const num = (v, d = 0) => v == null || isNaN(v) ? '–' : (NF[d] || nf(d)).format(v);
const eur = (v, d = 0) => v == null || isNaN(v) ? '–' : num(v, d) + ' €';
const signed = (v, d = 0, unit = ' €') => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v), d) + unit;
const pct = (v, d = 1) => v == null || isNaN(v) || !isFinite(v) ? '–' : num(v * 100, d) + '%';
const spct = (v, d = 1) => v == null || isNaN(v) || !isFinite(v) ? '–' : signed(v * 100, d, '%');
const cls = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';
const kEur = v => Math.abs(v) >= 1000 ? num(v / 1000, Math.abs(v) >= 10000 ? 0 : 1) + 'k' : num(v, 0);
const parseNum = s => {
  if (s == null) return null;
  s = String(s).trim().replace(/\s|€|%/g, '');
  if (s === '') return null;
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '');
  const v = parseFloat(s.replace(',', '.'));
  return isNaN(v) ? null : v;
};
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const MONTHS = ['gener', 'febrer', 'març', 'abril', 'maig', 'juny', 'juliol', 'agost', 'setembre', 'octubre', 'novembre', 'desembre'];
const MSHORT = ['gen', 'feb', 'març', 'abr', 'maig', 'juny', 'jul', 'ag', 'set', 'oct', 'nov', 'des'];
const monthLabel = d => `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const monthShort = d => `${MSHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
const dateLabel = s => { if (!s) return '–'; const d = toDate(s); return `${d.getDate()} ${MSHORT[d.getMonth()]} ${d.getFullYear()}`; };
const deMonth = d => (/^[aeiouà]/i.test(MONTHS[d.getMonth()]) ? "d'" : 'de ') + MONTHS[d.getMonth()];
const sum = a => a.reduce((x, y) => x + (y || 0), 0);
const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const SERIES = () => [1, 2, 3, 4, 5, 6, 7, 8].map(i => cssVar('--s' + i));
const MANY = () => [...SERIES(), ...[1, 2, 3, 4, 5, 6, 7, 8].map(i => cssVar('--x' + i))];
const CAT = { liquid: 'Diners al banc', borsa: 'Borsa', cripto: 'Cripto' };
const CAT_COLOR = () => ({ liquid: cssVar('--s1'), borsa: cssVar('--s2'), cripto: cssVar('--s3') });

/* Mode consulta (fitxer per al mòbil): les dades van dins del fitxer i no es poden editar */
let SNAP = window.__FIN_SNAPSHOT__ || null;
let LOCKED = window.__FIN_LOCKED__ || null;
const PWA = !!window.__FIN_PWA__; // app instal·lada al mòbil: les dades es carreguen d'un fitxer
const READONLY = !!(SNAP || LOCKED || PWA);
const RO_MSG = 'Al mòbil només es consulta. Les dades s’editen al PC.';
const RO_PAGES = ['resum', 'historia', 'cartera', 'earn']; // el que es pot veure al mòbil
const editHint = t => READONLY ? '' : t; // textos d'ajuda que parlen d'editar
if (READONLY) document.documentElement.classList.add('readonly');
if (READONLY) { const e = document.querySelector('#nav a[href="#earn"]'); if (e) e.textContent = 'Earn i obj.'; } // cap a la barra de pestanyes

function toast(msg, err) {
  const t = $('#toast'); t.textContent = msg; t.className = 'on' + (err ? ' err' : '');
  clearTimeout(t._h); t._h = setTimeout(() => t.className = '', err ? 6000 : 2600);
}

async function api(a, body) {
  if (READONLY) { if (a === 'state') return JSON.parse(JSON.stringify(SNAP.state)); throw new Error(RO_MSG); }
  const r = await fetch('api/index.php?a=' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  let j; try { j = await r.json(); } catch { throw new Error('El servidor no ha respost bé. Comprova que Laragon està engegat.'); }
  if (!r.ok || j.error) throw new Error(j.error || 'Error ' + r.status);
  return j;
}
const save = (table, row) => api('save', { table, row });
const del = (table, id) => api('delete', { table, id });

/* ================= Estat i càlculs ================= */
let S = {};
async function load() {
  S = await api('state');
  document.documentElement.classList.remove('nodata'); // ja hi ha dades: es pot navegar
  derive();
}

function derive() {
  const accById = Object.fromEntries(S.accounts.map(a => [a.id, a]));
  S.accById = accById;
  const bySnap = {};
  S.balances.forEach(b => (bySnap[b.snapshot_id] ||= {})[b.account_id] = b.amount);
  S.snaps = S.snapshots.map(s => {
    const bal = bySnap[s.id] || {};
    const detailed = Object.keys(bal).length > 0;
    const cats = { liquid: 0, borsa: 0, cripto: 0 };
    for (const [aid, v] of Object.entries(bal)) { const a = accById[aid]; if (a) cats[a.category] += v; }
    const total = detailed ? cats.liquid + cats.borsa + cats.cripto : (s.total_manual || 0);
    return { ...s, d: toDate(s.date), bal, detailed, cats, total };
  }).sort((a, b) => a.d - b.d);
  S.snaps.forEach((s, i) => { const p = S.snaps[i - 1]; s.diff = p ? s.total - p.total : null; s.diffPct = p && p.total ? s.diff / p.total : null; });
  S.last = S.snaps[S.snaps.length - 1];

  // Cartera
  const compById = Object.fromEntries(S.companies.map(c => [c.id, c]));
  S.compById = compById;
  S.positions = S.holdings.map(h => {
    const c = compById[h.company_id] || {};
    const fx = c.price && c.price_eur ? c.price_eur / c.price : 1;
    const value = (c.price_eur || 0) * h.quantity;
    const divEur = (c.dividend || 0) * h.quantity * fx;
    const avg = h.avg_price != null ? +h.avg_price : null;
    const costNative = avg != null ? avg * h.quantity : null;
    const costEur = costNative != null ? costNative * fx : null;
    const profitEur = costEur != null ? value - costEur : null;
    const profitPct = costEur ? profitEur / costEur : null;
    return { ...h, c, value, divEur, divNative: (c.dividend || 0) * h.quantity, months: parseMonths(c.div_months), avg, costNative, costEur, profitEur, profitPct, fx };
  }).filter(p => p.quantity > 0).sort((a, b) => b.value - a.value);
  S.portfolio = sum(S.positions.map(p => p.value));
  S.positions.forEach(p => p.weight = S.portfolio ? p.value / S.portfolio : 0);
  S.divYear = sum(S.positions.map(p => p.divEur));
  S.costTotal = sum(S.positions.map(p => p.costEur || 0));
  S.profitTotal = sum(S.positions.map(p => p.profitEur || 0));
  S.profitPctTotal = S.costTotal ? S.profitTotal / S.costTotal : null;
  S.withCost = S.positions.filter(p => p.costEur != null).length;

  // Earn
  const st = S.settings;
  S.earn = S.earn_items.map(e => {
    const price = e.unit_price ?? (e.units != null ? parseNum(st.b2m_price) : null); // sense preu propi, fa servir el del B2M
    const amount = e.units != null && price != null ? e.units * price : (e.amount || 0);
    const annual = amount * (e.rate || 0);
    return { ...e, unitPrice: price, amountCalc: amount, annual };
  });
  const divMode = st.dividends_mode || 'manual';
  S.borsaAnnual = divMode === 'auto' ? S.divYear : (parseFloat(st.dividends_manual) || 0);
  const groups = {};
  S.earn.forEach(e => (groups[e.grp] ||= []).push(e));
  S.earnGroups = groups;
  S.passiveAnnual = sum(S.earn.map(e => e.annual)) + S.borsaAnnual;
  S.passiveNet = S.passiveAnnual * (1 - (parseFloat(st.tax_rate) || 0));
  S.salaryAnnual = (parseFloat(st.salary_monthly) || 0) * (parseFloat(st.salary_payments) || 0) + (parseFloat(st.salary_bonus) || 0);
  S.tax = parseFloat(st.tax_rate) || 0;
}

function parseMonths(s) {
  if (!s) return [];
  if (/mensual/i.test(s)) return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return [...new Set((String(s).replace(/\.0\b/g, '').match(/\d+/g) || []).map(Number).filter(n => n >= 1 && n <= 12))].sort((a, b) => a - b);
}

/* ================= Formulari modal genèric ================= */
// fields: [{key,label,type:'text'|'num'|'date'|'select'|'textarea'|'check', options:[[v,l]], hint, full}]
function openForm({ title, fields, row = {}, onSubmit, onDelete, submitLabel = 'Desa', extra = {}, intro = '' }) {
  if (READONLY) return toast(RO_MSG);
  const dlg = $('#modal');
  const inp = f => {
    const v = row[f.key];
    const id = 'f_' + f.key;
    if (f.type === 'select') return `<select id="${id}" name="${f.key}">${f.options.map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(v ?? f.default ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    if (f.type === 'textarea') return `<textarea id="${id}" name="${f.key}" rows="2">${esc(v)}</textarea>`;
    if (f.type === 'check') return `<input type="checkbox" id="${id}" name="${f.key}" ${v == null ? (f.default ? 'checked' : '') : (+v ? 'checked' : '')} style="width:auto">`;
    if (f.type === 'num') return `<input id="${id}" name="${f.key}" class="num" inputmode="decimal" autocomplete="off" value="${v == null ? '' : esc(String(+(+v * (f.scale ?? 1)).toFixed(f.dec ?? (f.scale ? 4 : 6))).replace('.', ','))}">`;
    if (f.type === 'date') return `<input id="${id}" name="${f.key}" type="date" value="${esc(v ?? f.default ?? '')}">`;
    if (f.type === 'datalist') return `<input id="${id}" name="${f.key}" list="${id}_l" value="${esc(v ?? '')}" autocomplete="off"><datalist id="${id}_l">${f.options.map(o => `<option value="${esc(o)}">`).join('')}</datalist>`;
    const plain = `<input id="${id}" name="${f.key}" value="${esc(v ?? '')}" autocomplete="off">`;
    if (f.button) return `<div class="ticker-row">${plain}<button type="button" class="btn" data-fbtn="${f.key}">${esc(f.button.label)}</button></div>`;
    return plain;
  };
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${intro ? `<p class="small muted" style="margin:-8px 0 14px">${intro}</p>` : ''}<div class="form-grid">${fields.map(f =>
    `<label class="f ${f.full ? 'full' : ''}" for="f_${f.key}"><span>${esc(f.label)}${f.hint ? ` <small>${esc(f.hint)}</small>` : ''}</span>${inp(f)}</label>`).join('')}</div>
    <div class="foot">${onDelete ? '<button type="button" class="btn danger" data-del>Elimina</button>' : ''}
    <div class="r"><button type="button" class="btn" data-cancel>Cancel·la</button><button class="btn primary" type="submit">${esc(submitLabel)}</button></div></div></form>`;
  const form = $('form', dlg);
  $('[data-cancel]', dlg).onclick = () => dlg.close();
  fields.filter(f => f.button).forEach(f => $(`[data-fbtn="${f.key}"]`, dlg).onclick = ev => f.button.onClick(form, ev.currentTarget, extra));
  if (onDelete) $('[data-del]', dlg).onclick = async () => {
    if (!confirm('Segur que ho vols eliminar?')) return;
    try { await onDelete(); dlg.close(); await refresh('Eliminat'); } catch (e) { toast(e.message, true); }
  };
  form.onsubmit = async ev => {
    ev.preventDefault();
    const out = { ...extra, ...(row.id ? { id: row.id } : {}) };
    for (const f of fields) {
      const el = form.elements[f.key];
      if (f.type === 'check') out[f.key] = el.checked ? 1 : 0;
      else if (f.type === 'num') { const n = parseNum(el.value); out[f.key] = n != null && f.scale ? +(n / f.scale).toFixed(8) : n; }
      else out[f.key] = el.value.trim();
      if (f.required && (out[f.key] == null || out[f.key] === '')) { el.focus(); toast(`Falta: ${f.label}`, true); return; }
    }
    try { await onSubmit(out); dlg.close(); await refresh('Desat'); } catch (e) { toast(e.message, true); }
  };
  dlg.showModal();
  const first = $('input:not([type=checkbox]),select', dlg); if (first) first.focus();
}

async function refresh(msg) {
  await load();
  route(true);
  if (msg) toast(msg);
}

/* ================= Router ================= */
const PAGES = {};
let current = null;
function route(keepScroll) {
  let page = (location.hash.slice(1).split('/')[0]) || 'resum';
  if (READONLY && !RO_PAGES.includes(page)) page = 'resum';
  const fn = PAGES[page] || PAGES.resum;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + page));
  const y = window.scrollY;
  const view = $('#view');
  view.innerHTML = '';
  fn(view, location.hash.slice(1).split('/').slice(1));
  if (READONLY) lockView(view);
  if (keepScroll === true && current === page) window.scrollTo(0, y); else window.scrollTo(0, 0);
  current = page;
}
window.addEventListener('hashchange', () => route());

// Al mòbil: camps desactivats (excepte el selector de mes i el filtre) i nota amb la data de les dades
function lockView(view) {
  $$('input, textarea, select, button[data-mode]', view).forEach(el => { if (!el.matches('#pick, #f-cartera, #s-cartera')) el.disabled = true; });
  const at = SNAP.generated_at ? new Date(SNAP.generated_at.replace(' ', 'T')) : null;
  const old = at && Date.now() - at.getTime() > 35 * 86400000;
  const hm = at ? String(at.getHours()).padStart(2, '0') + ':' + String(at.getMinutes()).padStart(2, '0') : '';
  view.insertAdjacentHTML('afterbegin', PWA
    ? `<div class="ro-note ${old ? 'late' : ''} ro-app"><span>Dades${at ? ` del ${dateLabel(iso(at))} a les ${hm}` : ''}</span><button class="btn sm" type="button" id="pwa-update">Actualitza</button></div>`
    : `<p class="ro-note ${old ? 'late' : ''}">Còpia de consulta${at ? ` del ${dateLabel(iso(at))} a les ${hm}` : ''}. Les dades s’editen al PC.</p>`);
  const up = $('#pwa-update', view);
  if (up) up.onclick = pwaUpdate;
}

const head = (title, sub, actions = '') => `<div class="page-head"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ''}</div><div class="actions">${actions}</div></div>`;
const kpi = (k, v, s = '', vcls = '') => `<div class="panel kpi"><div class="k">${k}</div><div class="v ${vcls}">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
const panel = (title, body, sub = '', extra = '', attrs = '') => `<section class="panel" ${attrs}><header><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${extra}</header>${body}</section>`;

/* ================= Resum ================= */
PAGES.resum = view => {
  const L = S.last;
  if (!L) { view.innerHTML = head('Resum') + '<p class="empty">Encara no hi ha cap mes registrat.</p>'; return; }
  const prev = S.snaps[S.snaps.length - 2];
  const yearStart = S.snaps.find(s => s.d.getFullYear() === L.d.getFullYear()) || S.snaps[0];
  const ytd = L.total - yearStart.total;
  const yearAgo = [...S.snaps].reverse().find(s => s.d <= new Date(L.d.getFullYear() - 1, L.d.getMonth(), L.d.getDate()));
  const now = new Date();
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const registered = L.d >= thisMonth;
  const lastDetailed = [...S.snaps].reverse().find(s => s.detailed) || L;
  const cats = lastDetailed.cats, CC = CAT_COLOR();
  const passiveM = S.passiveAnnual / 12;
  const nextGoal = [...S.goals].sort((a, b) => a.annual - b.annual).find(g => S.passiveNet < g.annual) || S.goals[S.goals.length - 1];
  const nm = now.getMonth() + 1;
  const divThisMonth = sum(S.positions.filter(p => p.months.includes(nm)).map(p => p.divEur / p.months.length));

  view.innerHTML = `
  ${registered
    ? `<div class="ritual done"><p>Ja tens registrat ${monthLabel(thisMonth)}. El proper registre toca l'1 ${deMonth(new Date(now.getFullYear(), now.getMonth() + 1, 1))}.</p><span class="actions">${backupLate() ? `<a class="btn sm" href="#config">Fes la còpia del mes</a>` : ''}<a class="btn sm" href="#banc">Revisa el mes</a></span></div>`
    : `<div class="ritual"><p>Encara no has registrat ${monthLabel(thisMonth)}. Apunta els saldos de cada compte i es calcula tota la resta.</p><a class="btn" href="#banc/nou">Registra ${MONTHS[thisMonth.getMonth()]}</a></div>`}
  <section class="hero">
    <div class="hero-top">
      <div><div class="k">Patrimoni a ${dateLabel(L.date)}</div><div class="big">${num(L.total)}<small>€</small></div></div>
      <div class="deltas">
        <div><span class="k">Respecte el mes anterior</span><b class="${cls(L.diff)}">${signed(L.diff)}</b><span class="small ${cls(L.diff)}">${spct(L.diffPct)}</span></div>
        <div><span class="k">Aquest any</span><b class="${cls(ytd)}">${signed(ytd)}</b><span class="small ${cls(ytd)}">${spct(ytd / yearStart.total)}</span></div>
        ${yearAgo ? `<div><span class="k">En 12 mesos</span><b class="${cls(L.total - yearAgo.total)}">${signed(L.total - yearAgo.total)}</b><span class="small ${cls(L.total - yearAgo.total)}">${spct((L.total - yearAgo.total) / yearAgo.total)}</span></div>` : ''}
      </div>
    </div>
    <div id="c-hist" class="mt"></div>
  </section>
  <div class="grid g2">
    ${panel('On són els diners', `
      <div class="compo">${Object.keys(cats).filter(k => cats[k] > 0).map(k => `<span style="width:${cats[k] / lastDetailed.total * 100}%;background:${CC[k]}" title="${CAT[k]}"></span>`).join('')}</div>
      <div class="compo-legend">${Object.keys(cats).map(k => `<div><i class="sw" style="background:${CC[k]}"></i>${CAT[k]}<br><b>${eur(cats[k])}</b> <span class="muted">${pct(cats[k] / lastDetailed.total)}</span></div>`).join('')}</div>
      <div id="c-cats" class="mt"></div>`, `Saldos de ${dateLabel(lastDetailed.date)} i evolució per tipus`)}
    <div class="stack">
      <div class="grid g2">
        ${kpi('Cartera d’accions', eur(S.portfolio), `${S.positions.length} empreses · <a href="#cartera">veure</a>`)}
        ${kpi('Dividends estimats', eur(S.divYear) + '<span class="muted small"> /any</span>', `Aquest mes: ${eur(divThisMonth)} bruts`)}
        ${kpi('Ingressos passius', eur(passiveM) + '<span class="muted small"> /mes</span>', `${eur(S.passiveAnnual)} l’any · <a href="#earn">detall</a>`)}
        ${kpi('Diners aportats a borsa', eur(-sum(S.transfers.map(t => t.amount))), `${S.transfers.length} moviments · <a href="#aportacions">veure</a>`)}
      </div>
      ${nextGoal ? panel('Objectiu: ' + esc(nextGoal.name), goalHtml(nextGoal, true), `${eur(nextGoal.annual / 12)} nets al mes en ingressos passius`) : ''}
    </div>
  </div>`;

  const H = S.snaps;
  Charts.line($('#c-hist'), {
    x: H.map(s => s.d), series: [{ name: 'Patrimoni', color: cssVar('--s1'), values: H.map(s => s.total) }],
    area: true, yFmt: kEur, tipFmt: v => eur(v), xFmt: d => String(d.getFullYear()), tipXFmt: d => dateLabel(iso(d)), height: 240,
    tipExtra: i => H[i].diff != null ? `<div class="${cls(H[i].diff)}">${signed(H[i].diff)} respecte l’anterior</div>` : ''
  });
  const D = S.snaps.filter(s => s.detailed);
  if (D.length > 1) Charts.bars($('#c-cats'), {
    labels: D.map(s => s.d), stacked: true, height: 180, yFmt: kEur, tipFmt: v => eur(v), xFmt: monthShort, tipLabel: d => monthLabel(d),
    series: ['liquid', 'borsa', 'cripto'].map(k => ({ name: CAT[k], color: CC[k], values: D.map(s => s.cats[k]) }))
  });
};

function goalHtml(g, compact) {
  const m = S.passiveNet / 12, target = g.annual / 12, gross = target / (1 - S.tax); // l objectiu és net: es compara amb els ingressos ja sense la retenció
  const p = target ? Math.min(1, m / target) : 0;
  return `<div class="goal"><div class="goal-top"><span><b>${eur(m)}</b> de ${eur(target)} al mes</span><span class="muted">${pct(m / target, 0)}</span></div>
    <div class="meter" role="progressbar" aria-valuenow="${Math.round(p * 100)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p * 100}%"></i></div>
    <div class="small muted" style="margin-top:6px">Et falten ${eur(Math.max(0, target - m))} nets al mes${compact ? '' : ` · equival a ${eur(gross)} bruts (retenció del ${pct(S.tax, 0)})`}</div></div>`;
}

/* ================= Mes a mes (Banc) ================= */
PAGES.banc = (view, args) => {
  const accounts = S.accounts;
  const detailed = S.snaps.filter(s => s.detailed);
  let snap;
  let isNew = args[0] === 'nou';
  if (isNew) {
    const now = new Date();
    let d = new Date(now.getFullYear(), now.getMonth(), 1);
    while (S.snaps.some(s => s.date === iso(d))) d = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const base = detailed[detailed.length - 1];
    snap = { id: null, date: iso(d), d, bal: { ...(base?.bal || {}) }, detailed: true, note: '' };
  } else {
    const id = +args[0];
    snap = S.snaps.find(s => s.id === id) || detailed[detailed.length - 1] || S.last;
  }
  const idx = S.snaps.indexOf(snap);
  const prev = isNew ? S.snaps[S.snaps.length - 1] : S.snaps[idx - 1];
  const activeAccs = accounts.filter(a => a.active || snap.bal[a.id] != null);
  const options = [...S.snaps].reverse().map(s => `<option value="${s.id}" ${s.id === snap.id ? 'selected' : ''}>${dateLabel(s.date)}${s.detailed ? '' : ' (només total)'}</option>`).join('');

  const rowsFor = cat => activeAccs.filter(a => a.category === cat).map(a => {
    const p = prev?.bal?.[a.id];
    return `<tr><td>${esc(a.name)}${a.active ? '' : ' <span class="chip">inactiu</span>'}</td>
      <td class="n muted">${p != null ? eur(p, 2) : '–'}</td>
      <td class="n"><input class="num bal" data-acc="${a.id}" data-cat="${cat}" inputmode="decimal" value="${snap.bal[a.id] != null ? String(+snap.bal[a.id].toFixed(2)).replace('.', ',') : ''}" aria-label="Saldo ${esc(a.name)}"></td>
      <td class="n diff" data-diff="${a.id}"></td></tr>`;
  }).join('');

  view.innerHTML = head(isNew ? `Nou registre: ${monthLabel(snap.d)}` : 'Mes a mes',
    isNew ? 'Els saldos venen omplerts amb els del darrer mes. Canvia només els que s’hagin mogut i desa.' : 'Saldos de cada compte el dia 1 de cada mes. Els totals i percentatges es calculen sols.',
    `<div class="month-bar">${isNew ? '' : `<select id="pick" aria-label="Mes">${options}</select>`}<a class="btn primary" href="#banc/nou">Nou mes</a></div>`) + `
  <div class="grid g3">
    <section class="panel span2">
      ${snap.detailed ? `
      <div class="form-grid" style="margin-bottom:14px"><label class="f"><span>Data</span><input type="date" id="sdate" value="${snap.date}"></label>
        <label class="f"><span>Nota <small>opcional</small></span><input id="snote" value="${esc(snap.note || '')}"></label></div>
      <div class="table-wrap"><table class="bal-table">
        <thead><tr><th>Compte</th><th class="n">Mes anterior</th><th class="n">Saldo</th><th class="n">Diferència</th></tr></thead>
        ${['liquid', 'borsa', 'cripto'].map(c => `<tbody><tr class="group"><td>${CAT[c]}</td><td></td><td class="n" data-cattot="${c}"></td><td class="n diff" data-catdiff="${c}"></td></tr>${rowsFor(c)}</tbody>`).join('')}
        <tfoot><tr><td>Total</td><td class="n muted">${prev ? eur(prev.total, 2) : ''}</td><td class="n" id="tot"></td><td class="n" id="totdiff"></td></tr></tfoot>
      </table></div>
      <div class="foot actions" style="margin-top:16px;justify-content:space-between">
        ${snap.id ? '<button class="btn danger" id="sdel">Elimina aquest mes</button>' : '<span></span>'}
        <button class="btn primary" id="ssave">${isNew ? 'Desa ' + MONTHS[snap.d.getMonth()] : 'Desa els canvis'}</button></div>
      ` : `
      <p class="callout">Aquest mes ve de l’Excel antic i només en tens el total, sense el detall per comptes.</p>
      <div class="form-grid mt"><label class="f"><span>Data</span><input type="date" id="sdate" value="${snap.date}"></label>
      <label class="f"><span>Total</span><input id="stotal" class="num" inputmode="decimal" value="${String(snap.total_manual ?? '').replace('.', ',')}"></label></div>
      <div class="actions mt" style="justify-content:space-between"><button class="btn danger" id="sdel">Elimina aquest mes</button><button class="btn primary" id="ssave">Desa</button></div>`}
    </section>
    <div class="stack">
      <section class="panel"><header><h2>Repartiment</h2></header><div id="c-donut"></div></section>
      <section class="panel"><header><h2>Proporcions</h2></header><div id="ratios"></div></section>
    </div>
  </div>
  ${panel('Evolució per tipus', '<div id="c-stack"></div>', 'Només els mesos amb detall per comptes', '', 'style="margin-top:16px"')}`;

  if ($('#pick')) $('#pick').onchange = e => location.hash = 'banc/' + e.target.value;

  const recalc = () => {
    if (!snap.detailed) return;
    const cats = { liquid: 0, borsa: 0, cripto: 0 };
    $$('input.bal').forEach(i => {
      const v = parseNum(i.value) || 0; cats[i.dataset.cat] += v;
      const p = prev?.bal?.[i.dataset.acc];
      const cell = $(`[data-diff="${i.dataset.acc}"]`);
      const d = p != null ? v - p : null;
      cell.innerHTML = d ? `<span class="${cls(d)}">${signed(d, 2)}</span>` : '';
    });
    const total = cats.liquid + cats.borsa + cats.cripto;
    for (const c in cats) {
      $(`[data-cattot="${c}"]`).textContent = eur(cats[c], 2);
      const pc = prev?.detailed ? prev.cats[c] : null;
      $(`[data-catdiff="${c}"]`).innerHTML = pc != null ? `<span class="${cls(cats[c] - pc)}">${signed(cats[c] - pc, 2)}</span>` : '';
    }
    $('#tot').textContent = eur(total, 2);
    $('#totdiff').innerHTML = prev ? `<span class="${cls(total - prev.total)}">${signed(total - prev.total, 2)}</span>` : '';
    const CC = CAT_COLOR();
    Charts.donut($('#c-donut'), { items: Object.keys(cats).map(k => ({ label: CAT[k], value: cats[k], color: CC[k] })), fmt: v => eur(v), center: kEur(total) + ' €', centerSub: 'total', size: 150 });
    const inv = cats.borsa + cats.cripto;
    $('#ratios').innerHTML = `<table><tbody>
      <tr><td>Diners al banc</td><td class="n">${pct(cats.liquid / total)}</td></tr>
      <tr><td>Invertit</td><td class="n">${pct(inv / total)}</td></tr>
      <tr><td class="muted">· d’això, borsa</td><td class="n">${pct(cats.borsa / inv)}</td></tr>
      <tr><td class="muted">· d’això, cripto</td><td class="n">${pct(cats.cripto / inv)}</td></tr></tbody></table>`;
  };
  if (snap.detailed) { $$('input.bal').forEach(i => i.addEventListener('input', recalc)); recalc(); }
  else {
    const CC = CAT_COLOR();
    $('#c-donut').innerHTML = '<p class="muted small">Sense detall per comptes.</p>';
    $('#ratios').innerHTML = `<p class="muted small">Total: ${eur(snap.total)}</p>`;
  }

  $('#ssave').onclick = async () => {
    const date = $('#sdate').value;
    if (!date) return toast('Posa la data', true);
    if (S.snaps.some(s => s.date === date && s.id !== snap.id)) return toast('Ja hi ha un registre amb aquesta data', true);
    const body = { id: snap.id, date, note: $('#snote')?.value || null, balances: {} };
    if (snap.detailed) $$('input.bal').forEach(i => body.balances[i.dataset.acc] = parseNum(i.value));
    else body.total_manual = parseNum($('#stotal').value);
    try {
      const r = await api('save_snapshot', body);
      await load(); location.hash = 'banc/' + r.id; toast('Mes desat');
      if (location.hash === '#banc/' + r.id) route();
    } catch (e) { toast(e.message, true); }
  };
  if ($('#sdel')) $('#sdel').onclick = async () => {
    if (!confirm(`Segur que vols eliminar el registre de ${dateLabel(snap.date)}?`)) return;
    try { await api('delete_snapshot', { id: snap.id }); await load(); location.hash = 'banc'; route(); toast('Eliminat'); } catch (e) { toast(e.message, true); }
  };

  const D = S.snaps.filter(s => s.detailed), CC = CAT_COLOR();
  if (D.length) Charts.bars($('#c-stack'), {
    labels: D.map(s => s.d), stacked: true, height: 220, yFmt: kEur, tipFmt: v => eur(v), xFmt: monthShort, tipLabel: monthLabel,
    series: ['liquid', 'borsa', 'cripto'].map(k => ({ name: CAT[k], color: CC[k], values: D.map(s => s.cats[k]) }))
  });
  $('#c-stack').insertAdjacentHTML('beforebegin', `<div class="series-key">${['liquid', 'borsa', 'cripto'].map(k => `<span><i class="sw" style="background:${CC[k]}"></i>${CAT[k]}</span>`).join('')}</div>`);
};

/* ================= Història ================= */
function yearly() {
  const years = [...new Set(S.snaps.map(s => s.d.getFullYear()))].sort();
  return years.map((y, i) => {
    const start = S.snaps.find(s => s.d.getFullYear() === y);
    const nextStart = S.snaps.find(s => s.d.getFullYear() === y + 1);
    const end = nextStart || S.last;
    const open = !nextStart;
    return { year: y, start, end, open, gain: end.total - start.total, pct: (end.total - start.total) / start.total };
  });
}

PAGES.historia = view => {
  const Y = yearly();
  const rows = [...S.snaps].reverse();
  view.innerHTML = head('Història', 'Evolució del patrimoni total mes a mes i any a any.') + `
  <div class="grid g4">
    ${kpi('Patrimoni actual', eur(S.last.total), dateLabel(S.last.date))}
    ${kpi('Des del principi', signed(S.last.total - S.snaps[0].total), `des de ${dateLabel(S.snaps[0].date)}`, cls(1))}
    ${kpi('Millor mes', signed(Math.max(...S.snaps.map(s => s.diff ?? -Infinity))), monthLabel(S.snaps.reduce((a, b) => (b.diff ?? -Infinity) > (a.diff ?? -Infinity) ? b : a).d), 'pos')}
    ${kpi('Pitjor mes', signed(Math.min(...S.snaps.map(s => s.diff ?? Infinity))), monthLabel(S.snaps.reduce((a, b) => (b.diff ?? Infinity) < (a.diff ?? Infinity) ? b : a).d), 'neg')}
  </div>
  <div class="mt">${panel('Patrimoni total', '<div id="c-total"></div>')}</div>
  <div class="mt">${panel('Variació mensual', '<div id="c-diff"></div>', 'Quant ha pujat o baixat cada mes respecte l’anterior')}</div>
  <div class="grid g2 mt">
    ${panel('Any a any', `<div id="c-year"></div><div class="table-wrap mt"><table class="year-t"><thead><tr><th>Any</th><th class="n">Inici</th><th class="n">Final</th><th class="n">Guany</th><th class="n">%</th></tr></thead><tbody>
      ${[...Y].reverse().map(y => `<tr><td>${y.year}${y.open ? ' <span class="chip">en curs</span>' : ''}</td><td class="n">${eur(y.start.total)}</td><td class="n">${eur(y.end.total)}</td><td class="n ${cls(y.gain)}">${signed(y.gain)}</td><td class="n ${cls(y.gain)}">${spct(y.pct)}</td></tr>`).join('')}
      </tbody></table></div>`, 'Valor del primer registre de cada any comparat amb el del següent')}
    ${panel('Tots els registres', `<div class="table-wrap" style="max-height:640px;overflow:auto"><table><thead><tr><th>Data</th><th class="n">Total</th><th class="n">Diferència</th><th class="n">%</th></tr></thead><tbody>
      ${rows.map(s => `<tr class="click" data-id="${s.id}"><td>${dateLabel(s.date)}</td><td class="n">${eur(s.total)}</td><td class="n ${cls(s.diff)}">${signed(s.diff)}</td><td class="n ${cls(s.diff)}">${spct(s.diffPct)}</td></tr>`).join('')}
      </tbody></table></div>`, editHint('Clica una fila per veure-la o editar-la'))}
  </div>`;
  if (!READONLY) $$('tr[data-id]').forEach(tr => tr.onclick = () => location.hash = 'banc/' + tr.dataset.id);
  Charts.line($('#c-total'), { x: S.snaps.map(s => s.d), series: [{ name: 'Total', color: cssVar('--s1'), values: S.snaps.map(s => s.total) }], area: true, yFmt: kEur, tipFmt: v => eur(v), xFmt: d => String(d.getFullYear()), tipXFmt: d => dateLabel(iso(d)), height: 280 });
  const Dd = S.snaps.slice(1);
  Charts.bars($('#c-diff'), { labels: Dd.map(s => s.d), series: [{ name: 'Diferència', values: Dd.map(s => s.diff) }], signColors: { pos: cssVar('--pos-bar'), neg: cssVar('--neg-bar') }, yFmt: kEur, tipFmt: v => signed(v), xFmt: d => d.getMonth() === 0 ? String(d.getFullYear()) : monthShort(d), tipLabel: d => monthLabel(d), height: 220 });
  Charts.bars($('#c-year'), { labels: Y.map(y => y.year + (y.open ? '*' : '')), series: [{ name: 'Guany', values: Y.map(y => y.gain) }], signColors: { pos: cssVar('--pos-bar'), neg: cssVar('--neg-bar') }, yFmt: kEur, tipFmt: v => signed(v), height: 200 });
};

/* ================= Cartera ================= */
function groupBy(items, keyFn) {
  const m = {};
  items.forEach(p => { const k = keyFn(p) || 'Sense dada'; m[k] = (m[k] || 0) + p.value; });
  return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
}

// Noms de país (tal com els escrius) → codi ISO numèric del mapa
const COUNTRY_ISO = {
  'usa': '840', 'eua': '840', 'estats units': '840', 'espanya': '724', 'españa': '724', 'spain': '724', 'frança': '250', 'franca': '250', 'france': '250',
  'alemania': '276', 'alemanya': '276', 'germany': '276', 'holanda': '528', 'països baixos': '528', 'netherlands': '528',
  'italia': '380', 'itàlia': '380', 'italy': '380', 'suïssa': '756', 'suissa': '756', 'switzerland': '756', 'xina': '156', 'china': '156',
  'anglaterra': '826', 'regne unit': '826', 'uk': '826', 'united kingdom': '826', 'irlanda': '372', 'ireland': '372', 'canadà': '124', 'canada': '124',
  'japó': '392', 'japan': '392', 'dinamarca': '208', 'suècia': '752', 'bèlgica': '056', 'portugal': '620', 'luxemburg': '442', 'taiwan': '158',
  'corea del sud': '410', 'brasil': '076', 'austràlia': '036', 'noruega': '578', 'finlàndia': '246', 'mèxic': '484', 'índia': '356', 'israel': '376'
};
const parseSpark = s => { try { return JSON.parse(s || '[]'); } catch { return []; } };
let carteraSort = { key: 'value', dir: -1 };
let carteraFilter = '';

// Actualització automàtica des de Yahoo en obrir la Cartera (com a molt cada 10 minuts)
const LIVE = { busy: false, failedAt: 0, error: '' };
function liveStatus() {
  if (LIVE.busy) return 'Actualitzant les dades de Yahoo…';
  const last = S.settings.holdings_updated_at;
  const ago = last ? Math.round((Date.now() - new Date(last).getTime()) / 60000) : null;
  const when = ago == null ? 'Encara no s’han descarregat dades de Yahoo' : ago < 1 ? 'Dades de Yahoo d’ara mateix' : ago < 60 ? `Dades de Yahoo de fa ${ago} min` : `Dades de Yahoo del ${esc(last.slice(0, 16).replace('T', ' '))}`;
  return `${LIVE.error ? `<span class="neg">${esc(LIVE.error)}</span> · ` : ''}${when}${READONLY ? '' : ' · <a href="#" id="live-now">Actualitza ara</a>'}`;
}
async function liveRefresh(force) {
  if (READONLY || LIVE.busy) return;
  const last = S.settings.holdings_updated_at;
  if (!force && last && Date.now() - new Date(last).getTime() < 10 * 60000) return;
  if (!force && Date.now() - LIVE.failedAt < 10 * 60000) return;
  LIVE.busy = true; LIVE.error = '';
  if ($('#live')) $('#live').innerHTML = liveStatus();
  try {
    const r = await api('refresh_holdings', {});
    if (r.failed.length) LIVE.error = 'No s’han trobat: ' + r.failed.join(', ');
    await load();
  } catch (e) { LIVE.failedAt = Date.now(); LIVE.error = 'No s’ha pogut connectar amb Yahoo (' + e.message + ')'; }
  LIVE.busy = false;
  if (current === 'cartera') route(true);
}

PAGES.cartera = view => {
  const P = S.positions;
  const C = MANY();
  const monthly = Array.from({ length: 12 }, (_, i) => sum(P.filter(p => p.months.includes(i + 1)).map(p => p.divEur / p.months.length)));
  const byCountry = groupBy(P, p => p.c.country);
  const unmapped = byCountry.filter(c => !COUNTRY_ISO[(c.label || '').toLowerCase()]);
  const dayChange = sum(P.map(p => p.c.change_pct != null ? p.value - p.value / (1 + p.c.change_pct / 100) : 0));
  view.innerHTML = head('Cartera d’accions', `<span id="live">${liveStatus()}</span>`,
    `<button class="btn primary" id="add">Afegeix posició</button>`) + `
  <div class="grid g4">
    ${kpi('Valor de la cartera', eur(S.portfolio), `<span class="${cls(dayChange)}">${signed(dayChange)}</span> avui`)}
    ${kpi('Cost invertit', eur(S.costTotal), S.withCost ? `${S.withCost} de ${P.length} posicions amb preu mig` : 'afegeix el preu mig a cada posició')}
    ${kpi('Guany latent', S.withCost ? `<span class="${cls(S.profitTotal)}">${signed(S.profitTotal)}</span>` : '–', S.withCost ? `<span class="${cls(S.profitPctTotal)}">${spct(S.profitPctTotal)}</span> sobre cost${S.withCost < P.length ? ` (${S.withCost}/${P.length})` : ''}` : 'sense preu mig')}
    ${kpi('Dividends bruts anuals', eur(S.divYear), `${eur(S.divYear / 12)} al mes de mitjana`)}
  </div>
  <div class="grid g4 mt">
    ${kpi('Rendiment per dividend', pct(S.divYear / S.portfolio, 2), 'sobre el valor actual')}
    ${kpi('Posicions', P.length, `${new Set(P.map(p => p.c.sector)).size} sectors · ${new Set(P.map(p => p.c.country)).size} països`)}
  </div>
  <div class="mt">${panel('Posicions', P.length ? `<div class="table-wrap sticky-first"><table class="emp"><thead><tr>
      <th data-k="name" class="sortable" tabindex="0" title="Ordena per empresa">Empresa<span class="arr"></span></th><th>Gràfic 1 any</th><th data-k="quantity" class="n sortable" tabindex="0" title="Ordena per accions">Accions<span class="arr"></span></th><th data-k="price" class="n sortable" tabindex="0" title="Ordena per preu">Preu<span class="arr"></span></th><th data-k="avg" class="n sortable" tabindex="0" title="Ordena per preu mig">Preu mig<span class="arr"></span></th><th data-k="change_pct" class="n sortable" tabindex="0" title="Ordena per variació del dia">Avui<span class="arr"></span></th><th data-k="value" class="n sortable" tabindex="0" title="Ordena per valor">Valor<span class="arr"></span></th><th data-k="weight" class="n sortable" tabindex="0" title="Ordena per pes">Pes<span class="arr"></span></th>
      <th data-k="cost" class="n sortable" tabindex="0" title="Ordena per cost">Cost<span class="arr"></span></th><th data-k="profit" class="n sortable" tabindex="0" title="Ordena per guany">Guany<span class="arr"></span></th><th data-k="profitPct" class="n sortable" tabindex="0" title="Ordena per rendibilitat">Rend.<span class="arr"></span></th>
      <th data-k="per" class="n sortable" tabindex="0" title="Ordena per PER">PER<span class="arr"></span></th><th data-k="eps" class="n sortable" tabindex="0" title="Ordena per BPA">BPA<span class="arr"></span></th><th data-k="payout" class="n sortable" tabindex="0" title="Ordena per payout">Payout<span class="arr"></span></th><th data-k="dividend" class="n sortable" tabindex="0" title="Ordena per dividend">Dividend<span class="arr"></span></th><th data-k="yld" class="n sortable" tabindex="0" title="Ordena per rendiment">Rend. div.<span class="arr"></span></th><th data-k="yield5y" class="n sortable" tabindex="0" title="Ordena per rendiment 5 anys">Rend. 5 anys<span class="arr"></span></th><th data-k="divEur" class="n sortable" tabindex="0" title="Ordena per dividends cobrats">Cobres/any<span class="arr"></span></th><th>Mesos</th>
      <th data-k="avg1000" class="n sortable" tabindex="0" title="Ordena per mitjana">Mitjana 1000 s.<span class="arr"></span></th><th>52 setmanes</th></tr></thead><tbody id="cartera-body"></tbody><tfoot id="cartera-foot"></tfoot></table></div><ul class="pos-cards" id="cartera-cards"></ul>`
    : '<p class="empty">Encara no tens cap posició. Prem «Afegeix posició» i cerca l’empresa.</p>', editHint('Clica una fila per editar-la. ') + 'Fes clic a la capçalera per ordenar.', P.length ? `<div class="cartera-tools"><span class="muted small" id="cartera-count"></span><input id="f-cartera" class="search" placeholder="Filtra empresa, sector…" value="${esc(carteraFilter)}" aria-label="Filtra posicions"><select id="s-cartera" class="sort-m" aria-label="Ordena les posicions">${[['value', 'Més valor'], ['profit', 'Més guany'], ['profitPct', 'Més guany %'], ['change_pct', 'Avui'], ['divEur', 'Més dividends'], ['name', 'Nom']].map(([k, l]) => `<option value="${k}" ${carteraSort.key === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : '')}</div>
  ${P.length ? `<div class="grid g2 mt">
    ${panel('Resum cartera', '<div id="c-all"></div>', 'Pes de cada empresa')}
    ${panel('Cartera per sectors', '<div id="c-sec"></div>')}
  </div>
  <div class="grid g2 mt">
    ${panel('Països', '<div id="c-cty"></div>')}
    ${panel('Divises', '<div id="c-cur"></div>')}
  </div>
  <div class="grid g2 mt">
    ${panel('Mapa', '<div id="c-map"></div>' + (unmapped.length ? `<p class="small muted">No surten al mapa: ${unmapped.map(u => esc(u.label)).join(', ')}.</p>` : ''), 'Com més fosc, més pes a la cartera')}
    ${panel('Calendari de dividends', '<div id="c-div"></div>', 'Dividends bruts estimats que cobraràs cada mes, en euros')}
  </div>` : ''}`;

  $('#add').onclick = addPositionDialog;
  const sortVal = (p, k) => {
    const c = p.c;
    switch (k) {
      case 'name': return (c.name || c.ticker || '').toLowerCase();
      case 'quantity': return p.quantity;
      case 'price': return c.price;
      case 'avg': return p.avg;
      case 'change_pct': return c.change_pct;
      case 'value': return p.value;
      case 'weight': return p.weight;
      case 'cost': return p.costEur;
      case 'profit': return p.profitEur;
      case 'profitPct': return p.profitPct;
      case 'per': return c.eps ? c.price / c.eps : null;
      case 'eps': return c.eps;
      case 'payout': return c.payout ?? ((c.eps > 0 && c.dividend) ? c.dividend / c.eps : null);
      case 'dividend': return c.dividend;
      case 'yld': return c.price ? (c.dividend || 0) / c.price : null;
      case 'yield5y': return c.yield5y;
      case 'divEur': return p.divEur;
      case 'avg1000': return c.avg1000;
      default: return null;
    }
  };
  const rowHtml = p => {
    const c = p.c;
    const per = c.eps ? c.price / c.eps : null;
    const payout = c.payout ?? (c.eps > 0 && c.dividend ? c.dividend / c.eps : null);
    const yld = c.price ? (c.dividend || 0) / c.price : null;
    const mid = c.high52 && c.low52 ? (c.high52 + c.low52) / 2 : null;
    const pos = c.high52 && c.low52 && c.high52 > c.low52 ? Math.max(0, Math.min(1, (c.price - c.low52) / (c.high52 - c.low52))) : null;
    return `<tr class="click" data-id="${p.id}">
      <td><b>${esc(c.name)}</b><br><span class="muted small">${esc(c.ticker)}${c.sector ? ' · ' + esc(c.sector) : ''}${c.country ? ' · ' + esc(c.country) : ''}${p.platform ? ' · ' + esc(p.platform) : ''}</span></td>
      <td>${Charts.spark(parseSpark(c.spark))}</td>
      <td class="n">${num(p.quantity, p.quantity % 1 ? 4 : 0)}</td>
      <td class="n">${num(c.price, 2)} <span class="muted small">${esc(c.currency === 'EUR' ? '€' : c.currency)}</span></td>
      <td class="n">${p.avg != null ? num(p.avg, 2) + ` <span class="muted small">${esc(c.currency === 'EUR' ? '€' : c.currency)}</span>` : '<span class="muted">–</span>'}</td>
      <td class="n ${cls(c.change_pct)}">${c.change_pct != null ? signed(c.change_pct, 2, '%') : '–'}</td>
      <td class="n"><b>${eur(p.value)}</b></td><td class="n">${pct(p.weight)}</td>
      <td class="n">${p.costEur != null ? eur(p.costEur) : '–'}</td>
      <td class="n ${cls(p.profitEur)}">${p.profitEur != null ? signed(p.profitEur) : '–'}</td>
      <td class="n ${cls(p.profitPct)}">${p.profitPct != null ? spct(p.profitPct) : '–'}</td>
      <td class="n">${per != null && per > 0 ? num(per, 1) : '–'}</td><td class="n">${c.eps != null ? num(c.eps, 2) : '–'}</td>
      <td class="n">${payout != null ? pct(payout, 0) : '–'}</td><td class="n">${c.dividend ? num(c.dividend, 2) : '–'}</td>
      <td class="n">${yld ? pct(yld, 2) : '–'}</td><td class="n">${c.yield5y != null ? pct(c.yield5y, 2) : '–'}</td>
      <td class="n">${eur(p.divEur)}</td><td class="small">${p.months.map(m => MSHORT[m - 1]).join(', ') || '–'}</td>
      <td class="n">${c.avg1000 != null ? num(c.avg1000, 2) : '–'}</td>
      <td>${pos != null ? `<span class="range" title="Mínim ${num(c.low52, 2)} · mitjana ${num(mid, 2)} · màxim ${num(c.high52, 2)}"><i style="left:calc(${pos * 100}% - 2px)"></i></span><br><span class="small muted">${num(c.low52, 0)} – ${num(c.high52, 0)}</span>` : ''}</td></tr>`;
  };
  // Fitxa per al mòbil: el que importa d'un cop d'ull
  const cardHtml = p => {
    const c = p.c;
    return `<li data-id="${p.id}">
      <div class="pc-main"><b>${esc(c.name)}</b><span class="muted small">${esc(c.ticker)} · ${num(p.quantity, p.quantity % 1 ? 4 : 0)} acc. · ${pct(p.weight)}</span></div>
      <div class="pc-spark">${Charts.spark(parseSpark(c.spark))}</div>
      <div class="pc-val"><b>${eur(p.value)}</b><span class="small ${cls(c.change_pct)}">${c.change_pct != null ? signed(c.change_pct, 2, '%') + ' avui' : '–'}</span></div>
      <div class="pc-foot small"><span>Guany <b class="${cls(p.profitEur)}">${p.profitEur != null ? signed(p.profitEur) + ' (' + spct(p.profitPct) + ')' : '–'}</b></span><span>Dividends <b>${eur(p.divEur)}</b>/any</span></div>
    </li>`;
  };
  const visibleRows = () => {
    const q = carteraFilter.trim().toLowerCase();
    let rows = P.filter(p => {
      if (!q) return true;
      const hay = [p.c.name, p.c.ticker, p.c.sector, p.c.country, p.platform].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
    const { key, dir } = carteraSort;
    rows = [...rows].sort((a, b) => {
      const va = sortVal(a, key), vb = sortVal(b, key);
      if (va == null && vb == null) return 0;
      if (va == null) return 1;
      if (vb == null) return -1;
      if (typeof va === 'string') return va.localeCompare(vb) * dir;
      return (va - vb) * dir;
    });
    return rows;
  };
  const syncArrows = () => {
    $$('th.sortable').forEach(th => {
      const arr = $('.arr', th);
      if (th.dataset.k === carteraSort.key) arr.textContent = carteraSort.dir === 1 ? '▲' : '▼';
      else arr.textContent = '';
    });
  };
  const paint = () => {
    const body = $('#cartera-body');
    if (!body) return;
    const rows = visibleRows();
    body.innerHTML = rows.length ? rows.map(rowHtml).join('') : `<tr><td colspan="21" class="empty">Cap posició coincideix amb el filtre.</td></tr>`;
    $('#cartera-cards').innerHTML = rows.length ? rows.map(cardHtml).join('') : '<li class="empty">Cap posició coincideix amb el filtre.</li>';
    const fv = sum(rows.map(p => p.value));
    const fc = sum(rows.map(p => p.costEur || 0));
    const fp = sum(rows.map(p => p.profitEur || 0));
    const fpct = fc ? fp / fc : null;
    const fd = sum(rows.map(p => p.divEur || 0));
    const fday = sum(rows.map(p => p.c.change_pct != null ? p.value - p.value / (1 + p.c.change_pct / 100) : 0));
    $('#cartera-foot').innerHTML = `<tr><td>Total${rows.length !== P.length ? ` (${rows.length}/${P.length})` : ''}</td><td></td><td></td><td></td><td></td><td class="n ${cls(fday)}">${signed(fday)}</td><td class="n">${eur(fv)}</td><td class="n">${S.portfolio ? pct(fv / S.portfolio) : '–'}</td><td class="n">${eur(fc)}</td><td class="n ${cls(fp)}">${signed(fp)}</td><td class="n ${cls(fpct)}">${spct(fpct)}</td><td></td><td></td><td></td><td></td><td></td><td></td><td class="n">${eur(fd)}</td><td></td><td></td><td></td></tr>`;
    const cc = $('#cartera-count');
    if (cc) cc.textContent = rows.length !== P.length ? `${rows.length} de ${P.length}` : `${P.length} posicions`;
    $$('#cartera-body tr[data-id], #cartera-cards li[data-id]').forEach(tr => tr.onclick = () => editPosition(S.holdings.find(h => h.id === +tr.dataset.id)));
    syncArrows();
  };
  paint();
  $$('th.sortable').forEach(th => {
    const go = () => {
      const k = th.dataset.k;
      if (carteraSort.key === k) carteraSort.dir *= -1;
      else carteraSort = { key: k, dir: k === 'name' ? 1 : -1 };
      paint();
    };
    th.onclick = go;
    th.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
  const ff = $('#f-cartera');
  if (ff) {
    ff.oninput = () => { carteraFilter = ff.value; paint(); };
    $('#s-cartera').onchange = e => { const k = e.target.value; carteraSort = { key: k, dir: k === 'name' ? 1 : -1 }; paint(); };
    ff.onkeydown = e => { if (e.key === 'Escape') { ff.value = ''; carteraFilter = ''; paint(); } };
  }
  const ln = $('#live-now'); if (ln) ln.onclick = e => { e.preventDefault(); liveRefresh(true); };
  liveRefresh(false);
  if (!P.length) return;

  const colored = items => items.map((x, i) => ({ ...x, color: C[i % C.length] }));
  const top = items => items[0] ? pct(items[0].value / S.portfolio, 0) : '';
  Charts.donut($('#c-all'), { items: colored(P.map(p => ({ label: p.c.name, value: p.value }))), fmt: v => eur(v), center: eur(S.portfolio), centerSub: `${P.length} empreses`, size: 210 });
  const sec = colored(groupBy(P, p => p.c.sector));
  Charts.donut($('#c-sec'), { items: sec, fmt: v => eur(v), center: top(sec), centerSub: sec[0]?.label, size: 190 });
  const cty = colored(byCountry);
  Charts.donut($('#c-cty'), { items: cty, fmt: v => eur(v), center: top(cty), centerSub: cty[0]?.label, size: 170 });
  const cur = colored(groupBy(P, p => p.c.currency));
  Charts.donut($('#c-cur'), { items: cur, fmt: v => eur(v), center: top(cur), centerSub: cur[0]?.label, size: 170 });
  const mapVals = {};
  byCountry.forEach(c => { const id = COUNTRY_ISO[(c.label || '').toLowerCase()]; if (id) mapVals[id] = { value: c.value, label: c.label, sub: pct(c.value / S.portfolio) }; });
  Charts.world($('#c-map'), { topoUrl: 'api/index.php?a=world', topo: SNAP?.world, values: mapVals, color: cssVar('--s1'), fmt: v => eur(v) });
  Charts.bars($('#c-div'), { labels: MSHORT, series: [{ name: 'Dividends', color: C[0], values: monthly }], yFmt: v => num(v), tipFmt: v => eur(v, 2), tipLabel: m => MONTHS[MSHORT.indexOf(m)], height: 220, marginLeft: 44 });
};

function platforms() { return [...new Set([...S.holdings.map(h => h.platform), ...S.transfers.map(t => t.platform)].filter(Boolean))]; }

// Afegir posició: cerca a Yahoo per nom o ticker, tria el resultat i posa les accions
function addPositionDialog() {
  if (READONLY) return toast(RO_MSG);
  const dlg = $('#modal');
  let chosen = null, timer = null, seq = 0;
  dlg.innerHTML = `<form method="dialog"><h2>Afegeix posició</h2>
    <label class="f" for="ps-q"><span>Empresa <small>nom o ticker: Inditex, coca cola, KO, BME:ITX…</small></span>
      <div class="ticker-row"><input id="ps-q" autocomplete="off" placeholder="Cerca a Yahoo Finance"><button type="button" class="btn" id="ps-go">Cerca</button></div></label>
    <ul class="results" id="ps-res" role="listbox" aria-label="Resultats"></ul>
    <div class="form-grid mt"><label class="f"><span>Nombre d’accions</span><input id="ps-qty" class="num" inputmode="decimal" autocomplete="off"></label>
      <label class="f"><span>Preu mig compra <small>en divisa de l’empresa, opcional</small></span><input id="ps-avg" class="num" inputmode="decimal" autocomplete="off" placeholder="p. ex. 152,30"></label>
      <label class="f"><span>Plataforma</span><input id="ps-pl" list="ps-pl-l" autocomplete="off"><datalist id="ps-pl-l">${platforms().map(p => `<option value="${esc(p)}">`).join('')}</datalist></label></div>
    <p class="small muted">Si ja tens aquesta empresa a la mateixa plataforma, les accions se sumen i el preu mig es recalcula (mitjana ponderada).</p>
    <div class="foot"><div class="r"><button type="button" class="btn" data-cancel>Cancel·la</button><button class="btn primary" type="submit" id="ps-save">Afegeix</button></div></div></form>`;
  const res = $('#ps-res', dlg);
  const pick = (li) => {
    $$('li', res).forEach(x => x.setAttribute('aria-selected', 'false'));
    li.setAttribute('aria-selected', 'true');
    chosen = { symbol: li.dataset.symbol, name: li.dataset.name };
    $('#ps-qty', dlg).focus();
  };
  const search = async () => {
    const q = $('#ps-q', dlg).value.trim();
    if (q.length < 2) { res.innerHTML = ''; return; }
    const my = ++seq;
    res.innerHTML = '<li class="muted">Cercant…</li>';
    try {
      const list = await api('search', { q });
      if (my !== seq) return;
      chosen = null;
      res.innerHTML = list.length ? list.map(x => `<li role="option" tabindex="0" aria-selected="false" data-symbol="${esc(x.symbol)}" data-name="${esc(x.name)}"><b>${esc(x.name)}</b><span class="muted small">${esc(x.symbol)}${x.exchange ? ' · ' + esc(x.exchange) : ''}${x.type && x.type !== 'EQUITY' ? ' · ' + esc(x.type) : ''}</span></li>`).join('')
        : '<li class="muted">Cap resultat. Prova amb el símbol de Yahoo (p. ex. ITX.MC, MC.PA).</li>';
      $$('li[data-symbol]', res).forEach(li => { li.onclick = () => pick(li); li.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); pick(li); } }; });
      if (list.length === 1) pick($('li[data-symbol]', res));
    } catch (e) { if (my === seq) res.innerHTML = `<li class="neg">${esc(e.message)}</li>`; }
  };
  $('#ps-q', dlg).oninput = () => { clearTimeout(timer); timer = setTimeout(search, 450); };
  $('#ps-q', dlg).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); clearTimeout(timer); search(); } };
  $('#ps-go', dlg).onclick = search;
  $('[data-cancel]', dlg).onclick = () => dlg.close();
  $('form', dlg).onsubmit = async e => {
    e.preventDefault();
    if (!chosen) return toast('Cerca i tria una empresa de la llista', true);
    const quantity = parseNum($('#ps-qty', dlg).value);
    if (!quantity || quantity <= 0) { $('#ps-qty', dlg).focus(); return toast('Posa el nombre d’accions', true); }
    const avg_price = parseNum($('#ps-avg', dlg).value);
    const b = $('#ps-save', dlg); b.disabled = true; b.textContent = 'Descarregant dades…';
    try {
      const r = await api('add_position', { symbol: chosen.symbol, quantity, avg_price, platform: $('#ps-pl', dlg).value.trim() });
      dlg.close(); await refresh(r.added_to_existing ? `Accions sumades a ${chosen.name}` : `${chosen.name} afegida a la cartera`);
    } catch (er) { toast(er.message, true); b.disabled = false; b.textContent = 'Afegeix'; }
  };
  dlg.showModal();
  $('#ps-q', dlg).focus();
}

function editPosition(h) {
  const c = S.compById[h.company_id] || {};
  const sectors = [...new Set(S.companies.map(x => x.sector).filter(Boolean))].sort();
  const countries = [...new Set(S.companies.map(x => x.country).filter(Boolean))].sort();
  const curLabel = c.currency && c.currency !== 'EUR' ? c.currency : '€';
  const p = S.positions.find(x => x.id === h.id);
  openForm({
    title: c.name || 'Posició', row: { ...h, sector: c.sector, country: c.country },
    intro: `${esc(c.ticker || '')} · preu actual: ${c.price != null ? num(c.price, 2) + ' ' + esc(curLabel) : '–'}${p?.profitEur != null ? ` · guany: <b class="${cls(p.profitEur)}">${signed(p.profitEur)} (${spct(p.profitPct)})</b>` : ''} · les dades de mercat s’actualitzen soles des de Yahoo.`,
    fields: [
      { key: 'quantity', label: 'Nombre d’accions', type: 'num', required: true },
      { key: 'avg_price', label: `Preu mig compra (${curLabel})`, type: 'num', hint: 'per acció, en divisa de l’empresa' },
      { key: 'platform', label: 'Plataforma', type: 'datalist', options: platforms() },
      { key: 'sector', label: 'Sector', type: 'datalist', options: sectors },
      { key: 'country', label: 'País', type: 'datalist', options: countries },
    ],
    onSubmit: async r => {
      if (!r.quantity || r.quantity <= 0) { await del('holdings', h.id); return; }
      await save('holdings', { id: h.id, quantity: r.quantity, avg_price: r.avg_price, platform: r.platform });
      await save('companies', { id: c.id, sector: r.sector, country: r.country });
    },
    onDelete: () => del('holdings', h.id)
  });
}

/* ================= Aportacions ================= */
PAGES.aportacions = view => {
  const T = S.transfers;
  const net = -sum(T.map(t => t.amount));
  const byPlat = {};
  T.forEach(t => byPlat[t.platform] = (byPlat[t.platform] || 0) - t.amount);
  const asc = [...T].sort((a, b) => a.date < b.date ? -1 : 1);
  let acc = 0; const cum = asc.map(t => (acc -= t.amount));
  view.innerHTML = head('Aportacions', 'Diners que has mogut cap a les plataformes d’inversió. Negatiu = diners que hi has ficat; positiu = diners que n’has tret.',
    '<a class="btn" href="api/index.php?a=export_transfers">Exporta a Excel</a><button class="btn primary" id="add">Afegeix moviment</button>') + `
  <div class="grid g3">${kpi('Aportat en net', eur(net), `${T.length} moviments`)}
  ${kpi('Valor actual de la borsa', eur((S.last?.detailed ? S.last.cats.borsa : null)), 'segons el darrer mes registrat')}
  ${kpi('Diferència', signed((S.last?.cats?.borsa || 0) - net), 'valor actual menys aportat', cls((S.last?.cats?.borsa || 0) - net))}</div>
  <div class="grid g2 mt">
    ${panel('Aportat acumulat', '<div id="c-cum"></div>')}
    ${panel('Per plataforma', '<div id="c-plat"></div>', 'Diners nets ficats a cada plataforma')}
  </div>
  <div class="mt">${panel('Moviments', `<div class="table-wrap" style="max-height:560px;overflow:auto"><table><thead><tr><th>Data</th><th>Plataforma</th><th class="n">Import</th><th>Nota</th></tr></thead><tbody>
    ${T.map(t => `<tr class="click" data-id="${t.id}"><td>${dateLabel(t.date)}</td><td>${esc(t.platform)}</td><td class="n ${cls(t.amount)}">${signed(t.amount, 2)}</td><td class="small muted">${esc(t.note || '')}</td></tr>`).join('')}
    </tbody></table></div>`)}</div>`;
  Charts.line($('#c-cum'), { x: asc.map(t => toDate(t.date)), series: [{ name: 'Acumulat', color: cssVar('--s1'), values: cum }], area: true, yFmt: kEur, tipFmt: v => eur(v), xFmt: d => String(d.getFullYear()), tipXFmt: d => dateLabel(iso(d)), height: 220 });
  const items = Object.entries(byPlat).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  Charts.bars($('#c-plat'), { labels: items.map(i => i.label), series: [{ name: 'Net', values: items.map(i => i.value) }], signColors: { pos: cssVar('--s1'), neg: cssVar('--other') }, yFmt: kEur, tipFmt: v => eur(v), height: 220 });
  const form = (row = {}) => openForm({
    title: row.id ? 'Edita el moviment' : 'Nou moviment', row: row.id ? row : { date: iso(new Date()) },
    fields: [
      { key: 'date', label: 'Data', type: 'date', required: true },
      { key: 'platform', label: 'Plataforma', type: 'datalist', options: [...new Set(T.map(t => t.platform))], required: true },
      { key: 'amount', label: 'Import', hint: 'negatiu si hi fiques diners', type: 'num', required: true },
      { key: 'note', label: 'Nota' },
    ],
    onSubmit: r => save('transfers', r), onDelete: row.id ? () => del('transfers', row.id) : null
  });
  $('#add').onclick = () => form();
  $$('tr[data-id]').forEach(tr => tr.onclick = () => form(T.find(t => t.id === +tr.dataset.id)));
};

/* ================= Earn i objectius ================= */
PAGES.earn = view => {
  const st = S.settings;
  const mode = st.dividends_mode || 'manual';
  const groupTable = (g, items) => `<div class="table-wrap"><table class="earn-t"><thead><tr><th>${g === 'Bit2me' ? 'Moneda' : 'Entitat'}</th><th class="n">Quantitat</th><th class="n">%</th><th class="n">Anual</th><th class="n">Mensual</th><th class="n">Diari</th></tr></thead><tbody>
    ${items.map(e => `<tr class="click" data-id="${e.id}"><td><b>${esc(e.name)}</b>${e.units != null ? `<br><span class="small muted">${num(e.units, 0)} unitats × ${num(e.unitPrice, 6)} €${e.unit_price == null ? ' (preu B2M)' : ''}</span>` : ''}</td><td class="n">${eur(e.amountCalc, 2)}</td><td class="n">${pct(e.rate, 2)}</td><td class="n">${eur(e.annual, 2)}</td><td class="n">${eur(e.annual / 12, 2)}</td><td class="n">${eur(e.annual / 365, 2)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td>Total</td><td class="n">${eur(sum(items.map(e => e.amountCalc)), 2)}</td><td></td><td class="n">${eur(sum(items.map(e => e.annual)), 2)}</td><td class="n">${eur(sum(items.map(e => e.annual)) / 12, 2)}</td><td class="n">${eur(sum(items.map(e => e.annual)) / 365, 2)}</td></tr></tfoot></table></div>`;
  const origins = [...Object.entries(S.earnGroups).map(([g, it]) => ({ label: g, value: sum(it.map(e => e.annual)) })), { label: 'Dividends borsa', value: S.borsaAnnual }];
  const col = SERIES();
  view.innerHTML = head('Earn i objectius', 'El que et donen els diners sense fer res: interessos, staking i dividends. I quant et falta per a cada objectiu.',
    '<button class="btn primary" id="add">Afegeix producte</button>') + `
  <div class="grid g4">
    ${kpi('Ingressos passius', eur(S.passiveAnnual) + '<span class="muted small"> /any</span>', `${eur(S.passiveAnnual / 12, 2)} al mes · ${eur(S.passiveAnnual / 365, 2)} al dia`)}
    ${kpi('Nòmina', eur(S.salaryAnnual) + '<span class="muted small"> /any</span>', `${eur(+st.salary_monthly)} × ${st.salary_payments} pagues + ${eur(+st.salary_bonus)} objectius`)}
    ${kpi('Total ingressos', eur(S.salaryAnnual + S.passiveAnnual) + '<span class="muted small"> /any</span>', `${eur((S.salaryAnnual + S.passiveAnnual) / 12)} al mes`)}
    ${kpi('Passiu sobre el total', pct(S.passiveAnnual / (S.salaryAnnual + S.passiveAnnual)), 'de cada euro que entra')}
  </div>
  <div class="grid g2 mt">
    ${panel('Objectius', S.goals.map(g => `<div class="goal-wrap"><div class="goal-top"><h3>${esc(g.name)}</h3><span class="muted small">${eur(g.annual / 12)} nets al mes${READONLY ? '' : ` · <a href="#" data-goal="${g.id}">edita</a>`}</span></div>${goalHtml(g)}</div>`).join('') +
      '<button class="btn sm mt" id="addgoal">Afegeix objectiu</button>', `Ingressos passius mensuals nets (−${pct(S.tax, 0)} de retenció) comparats amb l’objectiu`)}
    ${panel('D’on surt', '<div id="c-orig"></div>', 'Ingressos passius anuals per origen')}
  </div>
  ${S.earnGroups.Bit2me ? `<div class="mt">${panel('Bit2me Earn', groupTable('Bit2me', S.earnGroups.Bit2me), editHint('Clica una fila per editar-la'),
      `<label class="f b2m-price"><span>Preu del B2M (€)</span><input id="b2mprice" class="num" inputmode="decimal" value="${String(st.b2m_price ?? '').replace('.', ',')}"></label>`)}</div>` : ''}
  <div class="grid g2 mt">
    ${Object.entries(S.earnGroups).filter(([g]) => g !== 'Bit2me').map(([g, it]) => panel(esc(g), groupTable(g, it), editHint('Clica una fila per editar-la'))).join('')}
    ${panel('Dividends de borsa', `<div class="seg" role="group" aria-label="Origen dels dividends"><button data-mode="manual" class="${mode === 'manual' ? 'on' : ''}">Xifra manual</button><button data-mode="auto" class="${mode === 'auto' ? 'on' : ''}">Calculat de la cartera</button></div>
      <div class="form-grid mt"><label class="f"><span>Dividends anuals (manual)</span><input id="divman" class="num" inputmode="decimal" value="${String(st.dividends_manual ?? '').replace('.', ',')}"></label>
      <div><div class="small muted">Calculat de la cartera</div><b>${eur(S.divYear, 2)}</b> bruts l’any</div></div>
      <p class="small muted">S’està fent servir: <b>${eur(S.borsaAnnual, 2)}</b> l’any (${eur(S.borsaAnnual / 12, 2)} al mes).</p>`)}
  </div>`;
  Charts.donut($('#c-orig'), { items: origins.map((o, i) => ({ ...o, color: col[i] })), fmt: v => eur(v), center: eur(S.passiveAnnual / 12), centerSub: 'al mes', size: 170 });

  const form = (row = {}) => openForm({
    title: row.id ? row.name : 'Nou producte', row,
    fields: [
      { key: 'name', label: 'Nom', required: true },
      { key: 'grp', label: 'Grup', type: 'datalist', options: Object.keys(S.earnGroups), default: 'Bit2me' },
      { key: 'amount', label: 'Quantitat en €', type: 'num', hint: 'si no fas servir unitats' },
      { key: 'rate', label: 'Rendiment anual (%)', hint: 'p. ex. 5 per un 5%', type: 'num', scale: 100, required: true },
      { key: 'units', label: 'Unitats', hint: 'opcional, p. ex. tokens B2M', type: 'num' },
      { key: 'unit_price', label: 'Preu per unitat (€)', type: 'num', hint: 'buit = preu B2M' },
    ],
    onSubmit: r => save('earn_items', { ...r, grp: r.grp || 'Bit2me' }), onDelete: row.id ? () => del('earn_items', row.id) : null
  });
  $('#add').onclick = () => form();
  $$('tr[data-id]').forEach(tr => tr.onclick = () => form(S.earn_items.find(e => e.id === +tr.dataset.id)));
  const goalForm = (row = {}) => openForm({
    title: row.id ? 'Objectiu ' + row.name : 'Nou objectiu', row,
    fields: [{ key: 'name', label: 'Nom', required: true }, { key: 'annual', label: 'Quant vols guanyar al mes, net (€)', hint: 'ingressos passius ja amb impostos descomptats', type: 'num', scale: 1 / 12, dec: 2, required: true }],
    onSubmit: r => save('goals', r), onDelete: row.id ? () => del('goals', row.id) : null
  });
  $$('[data-goal]').forEach(a => a.onclick = e => { e.preventDefault(); goalForm(S.goals.find(g => g.id === +a.dataset.goal)); });
  $('#addgoal').onclick = () => goalForm();
  $$('[data-mode]').forEach(b => b.onclick = async () => { await api('save_settings', { dividends_mode: b.dataset.mode }); refresh(); });
  const bp = $('#b2mprice');
  if (bp) bp.onchange = async e => { await api('save_settings', { b2m_price: parseNum(e.target.value) ?? 0 }); refresh('Preu del B2M desat'); };
  $('#divman').onchange = async e => { await api('save_settings', { dividends_manual: parseNum(e.target.value) ?? 0 }); refresh('Desat'); };
};

/* ================= Bit2me (registre d'unitats) ================= */
let criptoAll = false;
PAGES.cripto = view => {
  const L = S.crypto_log;
  const allDates = [...new Set(L.map(r => r.date))].sort();
  const lastAll = allDates[allDates.length - 1];
  const activeAssets = [...new Set(L.filter(r => r.date === lastAll).map(r => r.asset))];
  const allAssets = [...new Set(L.map(r => r.asset))];
  const assets = criptoAll ? allAssets : activeAssets;
  const dates = allDates.filter(d => L.some(r => r.date === d && assets.includes(r.asset)));
  const val = (d, a) => L.find(r => r.date === d && r.asset === a)?.quantity ?? null;
  const lastD = dates[dates.length - 1], prevD = dates[dates.length - 2];
  view.innerHTML = head('Bit2me', 'Unitats de cada cripto que tens a Bit2me, mes a mes. Serveix per veure quant et genera l’staking.',
    `${allAssets.length > activeAssets.length ? `<div class="seg"><button data-all="0" class="${criptoAll ? '' : 'on'}">Actuals</button><button data-all="1" class="${criptoAll ? 'on' : ''}">Totes (${allAssets.length})</button></div>` : ''}<button class="btn primary" id="add">Registra un mes</button>`) + `
  <div class="grid g3">${assets.map(a => {
    const v = val(lastD, a), p = val(prevD, a);
    return kpi(esc(a), num(v, v < 10 ? 6 : 0), p != null ? `<span class="${cls(v - p)}">${signed(v - p, v < 10 ? 6 : 0, '')}</span> respecte ${dateLabel(prevD)}` : '');
  }).join('')}</div>
  <div class="grid g3 mt">${assets.map((a, i) => panel(esc(a), `<div id="c-a${i}"></div>`, 'Unitats')).join('')}</div>
  <div class="mt">${panel('Registres', `<div class="table-wrap" style="max-height:560px;overflow:auto"><table><thead><tr><th>Data</th>${assets.map(a => `<th class="n">${esc(a)}</th><th class="n">Diferència</th>`).join('')}</tr></thead><tbody>
    ${[...dates].reverse().map((d, i, arr) => `<tr class="click" data-date="${d}"><td style="white-space:nowrap">${dateLabel(d)}</td>${assets.map(a => { const v = val(d, a), p = val(arr[i + 1], a); return `<td class="n">${num(v, v != null && v < 10 ? 8 : 2)}</td><td class="n ${cls(v - p)}">${p != null && v != null ? signed(v - p, v < 10 ? 8 : 2, '') : ''}</td>`; }).join('')}</tr>`).join('')}
    </tbody></table></div>`, 'Clica una fila per editar-la')}</div>`;
  assets.forEach((a, i) => {
    const ds = dates.filter(d => val(d, a) != null);
    Charts.line($(`#c-a${i}`), { x: ds.map(toDate), series: [{ name: a, color: SERIES()[0], values: ds.map(d => val(d, a)) }], zero: false, yFmt: v => v === 0 ? '0' : v < 10 ? num(v, 3) : kEur(v), tipFmt: v => num(v, v < 10 ? 8 : 2), xFmt: d => monthShort(d), tipXFmt: d => dateLabel(iso(d)), height: 170, marginLeft: 52 });
  });
  const monthForm = date => {
    const isNew = !date;
    const base = isNew ? lastD : date;
    const d0 = isNew ? iso(new Date(new Date().getFullYear(), new Date().getMonth(), 1)) : date;
    const row = { date: d0 };
    assets.forEach(a => row['a_' + a] = val(base, a));
    openForm({
      title: isNew ? 'Registra un mes' : 'Registre de ' + dateLabel(date), row,
      fields: [{ key: 'date', label: 'Data', type: 'date', required: true, full: true }, ...assets.map(a => ({ key: 'a_' + a, label: a, type: 'num', dec: 10 })), { key: 'a__new', label: 'Nova moneda', hint: 'nom, opcional' }, { key: 'a__newq', label: 'Unitats noves', type: 'num' }],
      onSubmit: async r => {
        const existing = L.filter(x => x.date === (date || r.date));
        for (const x of existing) await del('crypto_log', x.id);
        for (const a of assets) if (r['a_' + a] != null) await save('crypto_log', { date: r.date, asset: a, quantity: r['a_' + a] });
        if (r.a__new && r.a__newq != null) await save('crypto_log', { date: r.date, asset: r.a__new, quantity: r.a__newq });
      },
      onDelete: isNew ? null : async () => { for (const x of L.filter(x => x.date === date)) await del('crypto_log', x.id); }
    });
  };
  $$('[data-all]').forEach(b => b.onclick = () => { criptoAll = b.dataset.all === '1'; route(true); });
  $('#add').onclick = () => monthForm();
  $$('tr[data-date]').forEach(tr => tr.onclick = () => monthForm(tr.dataset.date));
};

/* ================= Configuració ================= */
PAGES.config = view => {
  if (READONLY) { location.hash = 'resum'; return; }
  const st = S.settings;
  view.innerHTML = head('Configuració', 'Comptes, nòmina i còpies de seguretat.') + `
  <div class="grid g2">
    ${panel('Comptes', `<div class="table-wrap"><table><thead><tr><th>Compte</th><th>Tipus</th><th class="n">Ordre</th><th>Actiu</th></tr></thead><tbody>
      ${S.accounts.map(a => `<tr class="click" data-id="${a.id}"><td>${esc(a.name)}</td><td>${CAT[a.category]}</td><td class="n">${a.sort}</td><td>${a.active ? '<span class="tick-ok">✓</span>' : '<span class="muted">no</span>'}</td></tr>`).join('')}
      </tbody></table></div><button class="btn sm mt" id="addacc">Afegeix compte</button>`, 'Els comptes inactius ja no surten als mesos nous però es conserven a l’historial')}
    <div class="stack">
      ${panel('Nòmina i impostos', `<form id="sform" class="form-grid">
        <label class="f"><span>Nòmina mensual neta</span><input class="num" name="salary_monthly" inputmode="decimal" value="${esc(st.salary_monthly)}"></label>
        <label class="f"><span>Pagues l’any</span><input class="num" name="salary_payments" inputmode="decimal" value="${esc(st.salary_payments)}"></label>
        <label class="f"><span>Objectius / bonus anual</span><input class="num" name="salary_bonus" inputmode="decimal" value="${esc(st.salary_bonus)}"></label>
        <label class="f"><span>Retenció sobre rendiments (%)</span><input class="num" name="tax_rate" inputmode="decimal" value="${esc(String(+(parseFloat(st.tax_rate) * 100).toFixed(4)).replace('.', ','))}"></label>
        <div class="full"><button class="btn primary">Desa</button></div></form>`)}
      ${panel('Còpies de seguretat', `<div class="backup-rows">
        <div class="backup-row">
          <div><h3>Exporta les dades</h3><p>Un fitxer <code>.sql</code> amb l’estructura i totes les dades. Fes-ne un cada mes i guarda’l fora d’aquest ordinador.</p>
            <p class="backup-last ${backupLate() ? 'late' : ''}" style="margin-top:6px">${backupLabel()}</p></div>
          <div class="actions"><a class="btn primary" id="exp" href="api/index.php?a=export_sql" download>${ICON.down}Exporta (.sql)</a></div>
        </div>
        <div class="backup-row">
          <div><h3>Importa una còpia</h3><p>Per recuperar dades o portar-les a un altre ordinador. Accepta fitxers <code>.sql</code> i <code>.sqlite</code> exportats des d’aquí.</p></div>
          <div class="actions"><button class="btn" id="imp" type="button">${ICON.up}Importa…</button></div>
        </div>
        <div class="backup-row">
          <div><p>També pots baixar el fitxer de base de dades tal qual, per obrir-lo amb DB Browser for SQLite o HeidiSQL.</p></div>
          <div class="actions"><a class="btn sm" id="expdb" href="api/index.php?a=backup" download>Baixa el .sqlite</a></div>
        </div></div>`)}
      ${mobilePanel()}
    </div>
  </div>`;
  const accForm = (row = {}) => openForm({
    title: row.id ? row.name : 'Nou compte', row: row.id ? row : { active: 1, sort: S.accounts.length },
    fields: [{ key: 'name', label: 'Nom', required: true }, { key: 'category', label: 'Tipus', type: 'select', options: Object.entries(CAT) },
      { key: 'sort', label: 'Ordre', type: 'num' }, { key: 'active', label: 'Actiu', type: 'check', default: true }],
    onSubmit: r => save('accounts', r), onDelete: row.id ? () => del('accounts', row.id) : null
  });
  $$('tr[data-id]').forEach(tr => tr.onclick = () => accForm(S.accounts.find(a => a.id === +tr.dataset.id)));
  $('#addacc').onclick = () => accForm();
  ['#exp', '#expdb'].forEach(s => $(s).addEventListener('click', () => setTimeout(() => refresh('Còpia exportada'), 1500)));
  $('#imp').onclick = importDialog;
  $('#mform').onsubmit = async e => {
    e.preventDefault();
    const f = e.target, btn = $('button[type=submit]', f);
    btn.disabled = true;
    try {
      const r = await api('mobile_settings', { dir: f.dir.value.trim(), password: f.pw.value, clear_password: f.nopw?.checked || false });
      await refresh(r.path ? 'Fitxer del mòbil actualitzat' : 'Desat. Sense carpeta: baixa el fitxer i passa’l al mòbil.');
    } catch (er) { toast(er.message, true); btn.disabled = false; }
  };
  $('#sform').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    for (const k in fd) fd[k] = parseNum(fd[k]);
    if (fd.tax_rate != null) fd.tax_rate = +(fd.tax_rate / 100).toFixed(10); // es mostra en %, es desa en tant per u
    try { await api('save_settings', fd); refresh('Desat'); } catch (er) { toast(er.message, true); }
  };
};

/* ================= Consulta al mòbil ================= */
function mobilePanel() {
  const st = S.settings, hasPw = !!st.mobile_has_password, dir = st.mobile_dir || '';
  const status = st.mobile_error
    ? `<p class="warn" style="margin:0 0 14px">No s’ha pogut actualitzar el fitxer: ${esc(st.mobile_error)}</p>`
    : dir && st.mobile_synced_at
      ? `<p class="backup-last" style="margin:0 0 14px">Actualitzat el ${dateLabel(st.mobile_synced_at.slice(0, 10))} a les ${st.mobile_synced_at.slice(11, 16)}. Es torna a generar sol cada cop que canvies alguna dada.</p>`
      : '';
  return panel('Consulta al mòbil', `${status}
    <form id="mform" class="form-grid">
      <label class="f full"><span>Carpeta on es desa el fitxer <small>la que sincronitzes amb el mòbil</small></span>
        <input name="dir" value="${esc(dir)}" placeholder="C:\\Users\\…\\Syncthing\\Finances" autocomplete="off" spellcheck="false"></label>
      <label class="f"><span>Contrasenya del fitxer <small>${hasPw ? 'buit = es manté l’actual' : 'recomanada'}</small></span>
        <input name="pw" type="password" autocomplete="new-password" placeholder="${hasPw ? '••••••••' : ''}"></label>
      ${hasPw ? '<label class="f check"><input type="checkbox" name="nopw"><span>Treu la contrasenya</span></label>' : '<div></div>'}
      <div class="full actions"><button class="btn primary" type="submit">Desa i genera ara</button>
        <a class="btn" href="api/index.php?a=mobile_download" download>${ICON.down}Baixa el fitxer</a></div>
    </form>
    <details class="howto"><summary>Com tenir-lo al mòbil</summary>
      <ol>
        <li>Instal·la <b>Syncthing</b> al PC i al mòbil (gratuït; els aparells es parlen directament, sense passar per cap servidor).</li>
        <li>Al PC, comparteix una carpeta amb el mòbil com a <b>Només enviar</b>, i al mòbil accepta-la com a <b>Només rebre</b>. Posa aquí la ruta d’aquesta carpeta.</li>
        <li>Al mòbil, obre <code>finances-mobil.html</code> amb Chrome. Funciona sense connexió i amb el PC apagat; tindràs les dades de l’última vegada que tots dos aparells van coincidir encesos.</li>
      </ol>
      <p>Sense Syncthing també funciona: baixa el fitxer i envia-te’l (correu, cable…). El fitxer conté totes les teves dades: posa-hi contrasenya.</p>
    </details>`, 'Una còpia només per consultar, que s’obre sense servidor ni connexió');
}

/* ================= Còpies de seguretat ================= */
const ICON = {
  down: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2v8m0 0L4.5 6.5M8 10l3.5-3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  up: '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 11V3m0 0L4.5 6.5M8 3l3.5 3.5M3 13h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const lastBackup = () => S.settings.last_backup_at ? new Date(S.settings.last_backup_at.replace(' ', 'T')) : null;
function backupLate() {
  const d = lastBackup(), now = new Date();
  return !d || d < new Date(now.getFullYear(), now.getMonth(), 1);
}
function backupLabel() {
  const d = lastBackup();
  if (!d) return 'Encara no has exportat cap còpia.';
  return `Última còpia: ${dateLabel(iso(d))}${backupLate() ? ` · falta la ${deMonth(new Date())}` : ''}`;
}

function importDialog() {
  if (READONLY) return toast(RO_MSG);
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog" id="impform">
    <h2>Importa una còpia</h2>
    <p class="warn"><b>Substituirà totes les dades actuals</b> pel contingut del fitxer. Abans es desa una còpia automàtica de les dades d’ara a <code>data/backups/</code>.</p>
    <label class="drop" id="drop"><input type="file" name="file" accept=".sql,.sqlite,.db,.sqlite3" required>
      <b id="dropname">Tria el fitxer o arrossega’l aquí</b><span class="small">.sql o .sqlite exportat des de Finances</span></label>
    <div class="foot"><div class="r"><button class="btn" value="cancel" formnovalidate>Cancel·la</button><button class="btn danger solid" id="impgo" value="go" disabled>Substitueix les dades</button></div></div>
  </form>`;
  const input = $('input[type=file]', dlg), drop = $('#drop', dlg), go = $('#impgo', dlg);
  const pick = f => { $('#dropname', dlg).textContent = f ? `${f.name} · ${num(f.size / 1024, 0)} KB` : 'Tria el fitxer o arrossega’l aquí'; go.disabled = !f; };
  input.onchange = () => pick(input.files[0]);
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) { input.files = e.dataTransfer.files; pick(input.files[0]); } };
  $('#impform', dlg).onsubmit = async e => {
    if (e.submitter?.value !== 'go') return;
    e.preventDefault();
    go.disabled = true; go.textContent = 'Important…';
    try {
      const fd = new FormData(); fd.append('file', input.files[0]);
      const r = await fetch('api/index.php?a=import', { method: 'POST', body: fd });
      let j; try { j = await r.json(); } catch { throw new Error('El servidor no ha respost bé. Comprova que Laragon està engegat.'); }
      if (!r.ok || j.error) throw new Error(j.error || 'Error ' + r.status);
      dlg.close();
      await refresh(`Importat: ${j.counts.snapshots} mesos, ${j.counts.companies} empreses, ${j.counts.transfers} moviments`);
    } catch (er) { toast(er.message, true); go.disabled = false; go.textContent = 'Substitueix les dades'; }
  };
  dlg.showModal();
}

/* ================= Fitxer del mòbil protegit amb contrasenya ================= */
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function decryptSnapshot(pw) {
  if (!window.crypto?.subtle) { // navegador sense crypto.subtle: desxifrat propi (decrypt-fallback.js)
    const key = FinDecrypt.pbkdf2(pw, b64(LOCKED.salt), LOCKED.iter);
    return JSON.parse(new TextDecoder().decode(FinDecrypt.gcmDecrypt(key, b64(LOCKED.iv), b64(LOCKED.data))));
  }
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const aes = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64(LOCKED.salt), iterations: LOCKED.iter, hash: 'SHA-256' }, key, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(LOCKED.iv) }, aes, b64(LOCKED.data));
  return JSON.parse(new TextDecoder().decode(plain));
}
function unlockScreen() {
  document.documentElement.classList.add('nodata');
  const view = $('#view');
  if (!window.crypto?.subtle && !window.FinDecrypt) {
    view.innerHTML = '<div class="panel unlock"><h2>No es pot obrir</h2><p>Aquest navegador no pot obrir fitxers protegits amb contrasenya. Prova-ho amb Chrome, o genera el fitxer sense contrasenya.</p></div>';
    return;
  }
  view.innerHTML = `<form class="panel unlock" id="unlock"><h2>Finances</h2><p class="muted">Escriu la contrasenya que vas posar al PC en generar aquest fitxer.</p>
    <label class="f"><span>Contrasenya</span><input type="password" id="pw" autocomplete="current-password" required></label>
    ${PWA ? '<label class="f check mt"><input type="checkbox" id="remember"><span>Recorda-la en aquest mòbil</span></label>' : ''}
    <button class="btn primary mt">Obre</button>
    ${PWA ? '<p class="small mt"><a href="#" id="pwa-other">Carrega un altre fitxer</a></p>' : ''}</form>`;
  if ($('#pwa-other')) $('#pwa-other').onclick = e => { e.preventDefault(); pwaUpdate(); };
  $('#pw').focus();
  $('#unlock').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#unlock .btn'); btn.disabled = true; btn.textContent = 'Obrint…';
    await new Promise(r => setTimeout(r, 30)); // deixa pintar «Obrint…» abans del càlcul
    try { SNAP = await decryptSnapshot($('#pw').value); }
    catch { btn.disabled = false; btn.textContent = 'Obre'; return toast('Contrasenya incorrecta', true); }
    if (PWA && $('#remember')?.checked) localStorage.setItem('fin.pw', $('#pw').value);
    await load(); route();
  };
}

/* ================= App instal·lada (PWA) ================= */
// Les dades es guarden al mòbil tal com arriben del PC (xifrades si el fitxer té contrasenya)
const pwaStore = {
  get() { try { return JSON.parse(localStorage.getItem('fin.payload')); } catch { return null; } },
  set(v) { localStorage.setItem('fin.payload', JSON.stringify(v)); }
};
function parseDataFile(text) {
  let m = text.match(/window\.__FIN_LOCKED__=(\{.*?\});/);
  if (m) return { locked: JSON.parse(m[1]) };
  m = text.match(/window\.__FIN_SNAPSHOT__=([\s\S]*?);<\/script>/);
  if (m) return { snapshot: JSON.parse(m[1]) };
  throw new Error('Aquest no és el fitxer finances-mobil.html que genera el PC.');
}
function pickDataFile() {
  return new Promise((resolve, reject) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.html,text/html';
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      try { resolve(parseDataFile(await f.text())); } catch (e) { reject(e); }
    };
    inp.click();
  });
}
async function pwaUpdate() {
  try {
    const payload = await pickDataFile();
    const prevPw = localStorage.getItem('fin.pw');
    pwaStore.set(payload);
    await pwaBoot();
    if (SNAP) toast('Dades actualitzades');
    else if (prevPw) toast('Aquest fitxer té una altra contrasenya', true);
  } catch (e) { toast(e.message, true); }
}
function pwaSetup() {
  document.documentElement.classList.add('nodata');
  $('#view').innerHTML = `<div class="panel unlock"><h2>Finances</h2>
    <p>Per començar, tria el fitxer <code>finances-mobil.html</code> que el PC desa a la carpeta de Syncthing.</p>
    <p class="small muted">Les dades es queden només en aquest mòbil. Per tenir-les al dia, prem «Actualitza» quan Syncthing hagi portat un fitxer nou.</p>
    <button class="btn primary" type="button" id="pwa-pick">Tria el fitxer</button></div>`;
  $('#pwa-pick').onclick = pwaUpdate;
}
async function pwaBoot() {
  const p = pwaStore.get();
  if (!p) return pwaSetup();
  if (p.snapshot) { SNAP = p.snapshot; LOCKED = null; }
  else {
    LOCKED = p.locked; SNAP = null;
    const pw = localStorage.getItem('fin.pw');
    if (pw) { try { SNAP = await decryptSnapshot(pw); } catch { localStorage.removeItem('fin.pw'); } }
    if (!SNAP) return unlockScreen();
  }
  await load(); route();
}

/* ================= Inici ================= */
(async () => {
  if (PWA) return pwaBoot().catch(e => { $('#view').innerHTML = `<div class="panel unlock"><h2>No es poden mostrar les dades</h2><p>${esc(e.message)}</p></div>`; });
  if (LOCKED && !SNAP) return unlockScreen();
  try { await load(); route(); }
  catch (e) { $('#view').innerHTML = `<div class="panel"><h2>No es poden carregar les dades</h2><p>${esc(e.message)}</p><p class="muted small">Obre la web des de Laragon (p. ex. http://localhost/finances/ o http://finances.test), no fent doble clic a l’index.html.</p></div>`; }
})();
