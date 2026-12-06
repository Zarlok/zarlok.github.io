// Petita llibreria de gràfics SVG, sense dependències (funciona sense internet).
// lineChart, barChart (vertical/horitzontal/apilat), hbar, donut. Tots amb tooltip en passar el ratolí.
const Charts = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  let tip;

  function svgEl(tag, attrs = {}, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function tooltip(html, ev) {
    if (!tip) { tip = document.createElement('div'); tip.className = 'chart-tip'; document.body.appendChild(tip); }
    if (html === null) { tip.style.opacity = 0; return; }
    tip.innerHTML = html;
    tip.style.opacity = 1;
    const r = tip.getBoundingClientRect();
    let x = ev.clientX + 14, y = ev.clientY + 14;
    if (x + r.width > window.innerWidth - 8) x = ev.clientX - r.width - 14;
    if (y + r.height > window.innerHeight - 8) y = ev.clientY - r.height - 14;
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }

  function niceStep(range, count) {
    const raw = range / Math.max(count, 1);
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }
  function ticks(min, max, count = 5) {
    if (min === max) { max = min + 1; }
    const step = niceStep(max - min, count);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
    return out;
  }

  // Munta el gràfic i el redibuixa quan canvia la mida del contenidor
  function mount(container, draw) {
    container.innerHTML = '';
    container.classList.add('chart');
    const render = () => {
      const w = container.clientWidth;
      if (!w) return;
      if (container.__w === w) return;
      container.__w = w;
      container.innerHTML = '';
      draw(w);
    };
    if (container.__ro) container.__ro.disconnect();
    container.__ro = new ResizeObserver(render);
    container.__ro.observe(container);
    container.__w = 0;
    render();
  }

  function roundedRect(x, y, w, h, r, side) {
    // side: 'top' | 'bottom' | 'right' | 'left' — extrem arrodonit (el de les dades)
    r = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    if (side === 'top') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    if (side === 'bottom') return `M${x},${y}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w - r}Q${x + w},${y + h} ${x + w},${y + h - r}V${y}Z`;
    if (side === 'right') return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
    return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`;
  }

  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const swatch = c => `<i class="sw" style="background:${c}"></i>`;

  /* ---------- Línia / àrea ---------- */
  // opts: { x: [Date|string], series: [{name,color,values}], area, yFmt, xFmt, tipXFmt, height, zero }
  function line(container, opts) {
    const H = opts.height || 260;
    mount(container, W => {
      const m = { l: opts.marginLeft || 64, r: 16, t: 14, b: 28 };
      const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opts.label || '' }, container);
      const isTime = opts.x[0] instanceof Date;
      const xs = opts.x.map((d, i) => isTime ? d.getTime() : i);
      const xMin = Math.min(...xs), xMax = Math.max(...xs);
      const all = opts.series.flatMap(s => s.values).filter(v => v != null);
      let yMin = Math.min(...all), yMax = Math.max(...all);
      if (opts.zero !== false && yMin > 0) yMin = 0;
      const yt = ticks(yMin, yMax, opts.yTicks || 4);
      yMin = yt[0]; yMax = yt[yt.length - 1];
      const X = v => m.l + (xMax === xMin ? 0.5 : (v - xMin) / (xMax - xMin)) * (W - m.l - m.r);
      const Y = v => m.t + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - m.t - m.b);
      const g = svgEl('g', {}, svg);
      yt.forEach(v => {
        svgEl('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? 'axis' : 'grid' }, g);
        svgEl('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', class: 'tick' }, g).textContent = (opts.yFmt || String)(v);
      });
      // etiquetes X
      const nLab = Math.max(2, Math.floor((W - m.l - m.r) / 90));
      const y0 = isTime ? new Date(xMin).getFullYear() : 0, y1 = isTime ? new Date(xMax).getFullYear() : 0;
      if (isTime && y1 - y0 >= 2) {
        // una marca per any (1 de gener), saltant-ne si no hi caben
        const every = Math.max(1, Math.ceil((y1 - y0 + 1) / nLab));
        for (let y = y0 + 1; y <= y1; y += every) {
          const t = new Date(y, 0, 1).getTime();
          svgEl('line', { x1: X(t), x2: X(t), y1: H - m.b, y2: H - m.b + 4, class: 'axis' }, g);
          svgEl('text', { x: X(t), y: H - 8, 'text-anchor': 'middle', class: 'tick' }, g).textContent = y;
        }
      } else {
        const stepI = Math.max(1, Math.ceil(opts.x.length / nLab));
        for (let i = 0; i < opts.x.length; i += stepI) {
          svgEl('text', { x: X(xs[i]), y: H - 8, 'text-anchor': 'middle', class: 'tick' }, g).textContent = (opts.xFmt || String)(opts.x[i]);
        }
      }
      opts.series.forEach((s, si) => {
        let d = '', started = false;
        s.values.forEach((v, i) => { if (v == null) { started = false; return; } d += (started ? 'L' : 'M') + X(xs[i]) + ',' + Y(v); started = true; });
        if (opts.area && si === 0 && opts.series.length === 1) {
          const idx = s.values.map((v, i) => v == null ? -1 : i).filter(i => i >= 0);
          const gid = 'grad' + Math.random().toString(36).slice(2);
          const defs = svgEl('defs', {}, svg);
          const lg = svgEl('linearGradient', { id: gid, x1: 0, x2: 0, y1: 0, y2: 1 }, defs);
          svgEl('stop', { offset: '0%', 'stop-color': s.color, 'stop-opacity': 0.22 }, lg);
          svgEl('stop', { offset: '100%', 'stop-color': s.color, 'stop-opacity': 0.02 }, lg);
          svgEl('path', { d: d + `L${X(xs[idx[idx.length - 1]])},${Y(Math.max(yMin, 0))}L${X(xs[idx[0]])},${Y(Math.max(yMin, 0))}Z`, fill: `url(#${gid})` }, g);
        }
        svgEl('path', { d, fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, g);
        // punt final
        const last = s.values.length - 1 - [...s.values].reverse().findIndex(v => v != null);
        if (last >= 0 && last < s.values.length) svgEl('circle', { cx: X(xs[last]), cy: Y(s.values[last]), r: 4, fill: s.color, class: 'ring' }, g);
      });
      // capa de hover
      const hover = svgEl('g', { class: 'hover', style: 'display:none' }, svg);
      const vline = svgEl('line', { y1: m.t, y2: H - m.b, class: 'crosshair' }, hover);
      const dots = opts.series.map(s => svgEl('circle', { r: 4.5, fill: s.color, class: 'ring' }, hover));
      const hit = svgEl('rect', { x: m.l, y: 0, width: W - m.l - m.r, height: H, fill: 'transparent' }, svg);
      const move = ev => {
        const pt = svg.getBoundingClientRect();
        const px = (ev.clientX - pt.left);
        let best = 0, bd = Infinity;
        xs.forEach((v, i) => { const dd = Math.abs(X(v) - px); if (dd < bd) { bd = dd; best = i; } });
        hover.style.display = '';
        vline.setAttribute('x1', X(xs[best])); vline.setAttribute('x2', X(xs[best]));
        let html = `<b>${esc((opts.tipXFmt || opts.xFmt || String)(opts.x[best]))}</b>`;
        opts.series.forEach((s, si) => {
          const v = s.values[best];
          if (v == null) { dots[si].style.display = 'none'; return; }
          dots[si].style.display = ''; dots[si].setAttribute('cx', X(xs[best])); dots[si].setAttribute('cy', Y(v));
          html += `<div>${opts.series.length > 1 ? swatch(s.color) + esc(s.name) + ': ' : ''}<b>${esc((opts.tipFmt || opts.yFmt || String)(v))}</b></div>`;
        });
        if (opts.tipExtra) html += opts.tipExtra(best);
        tooltip(html, ev);
      };
      hit.addEventListener('pointermove', move);
      hit.addEventListener('pointerleave', () => { hover.style.display = 'none'; tooltip(null); });
    });
  }

  /* ---------- Barres verticals (simples, amb signe, o apilades) ---------- */
  // opts: { labels, series:[{name,color,values}], stacked, signColors:{pos,neg}, yFmt, xFmt, height, tipLabel }
  function bars(container, opts) {
    const H = opts.height || 240;
    mount(container, W => {
      const m = { l: opts.marginLeft || 60, r: 12, t: 14, b: 28 };
      const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, container);
      const n = opts.labels.length;
      const sums = opts.labels.map((_, i) => opts.stacked ? opts.series.reduce((a, s) => a + Math.max(0, s.values[i] || 0), 0) : null);
      const all = opts.stacked ? sums : opts.series.flatMap(s => s.values);
      const yt = ticks(Math.min(0, ...all), Math.max(0, ...all), opts.yTicks || 4);
      const yMin = yt[0], yMax = yt[yt.length - 1];
      const Y = v => m.t + (1 - (v - yMin) / (yMax - yMin || 1)) * (H - m.t - m.b);
      const band = (W - m.l - m.r) / n;
      const groups = opts.stacked ? 1 : opts.series.length;
      const bw = Math.max(2, Math.min(36, band * 0.7 / groups));
      const g = svgEl('g', {}, svg);
      yt.forEach(v => {
        svgEl('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? 'axis' : 'grid' }, g);
        svgEl('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', class: 'tick' }, g).textContent = (opts.yFmt || String)(v);
      });
      const nLab = Math.max(2, Math.floor((W - m.l - m.r) / 64));
      const stepI = Math.max(1, Math.ceil(n / nLab));
      opts.labels.forEach((lab, i) => {
        const cx = m.l + band * (i + 0.5);
        if (i % stepI === 0) svgEl('text', { x: cx, y: H - 8, 'text-anchor': 'middle', class: 'tick' }, g).textContent = (opts.xFmt || String)(lab);
        const col = svgEl('g', { class: 'barcol' }, g);
        if (opts.stacked) {
          let acc = 0;
          const segs = opts.series.map(s => ({ s, v: Math.max(0, s.values[i] || 0) })).filter(x => x.v > 0);
          segs.forEach((x, k) => {
            const y0 = Y(acc), y1 = Y(acc + x.v);
            const top = k === segs.length - 1;
            const h = Math.max(0, y0 - y1 - (k > 0 ? 2 : 0));
            svgEl('path', { d: top ? roundedRect(cx - bw / 2, y1, bw, h, 4, 'top') : `M${cx - bw / 2},${y1}h${bw}v${h}h${-bw}Z`, fill: x.s.color }, col);
            acc += x.v;
          });
        } else {
          opts.series.forEach((s, si) => {
            const v = s.values[i]; if (v == null) return;
            const x = cx - (bw * groups) / 2 + si * bw + 1;
            const color = opts.signColors ? (v >= 0 ? opts.signColors.pos : opts.signColors.neg) : s.color;
            const y = Y(Math.max(0, v)), h = Math.abs(Y(v) - Y(0));
            svgEl('path', { d: roundedRect(x, y, bw - 2, Math.max(h, 1), 3, v >= 0 ? 'top' : 'bottom'), fill: color }, col);
          });
        }
        const hit = svgEl('rect', { x: m.l + band * i, y: m.t, width: band, height: H - m.t - m.b, fill: 'transparent' }, col);
        hit.addEventListener('pointermove', ev => {
          col.classList.add('on');
          let html = `<b>${esc((opts.tipLabel || opts.xFmt || String)(lab))}</b>`;
          opts.series.forEach(s => {
            const v = s.values[i]; if (v == null) return;
            html += `<div>${opts.series.length > 1 ? swatch(s.color) + esc(s.name) + ': ' : ''}<b>${esc((opts.tipFmt || opts.yFmt || String)(v))}</b></div>`;
          });
          if (opts.stacked) html += `<div class="muted">Total: <b>${esc((opts.tipFmt || opts.yFmt || String)(sums[i]))}</b></div>`;
          tooltip(html, ev);
        });
        hit.addEventListener('pointerleave', () => { col.classList.remove('on'); tooltip(null); });
      });
    });
  }

  /* ---------- Barres horitzontals amb etiqueta directa ---------- */
  // opts: { items:[{label,value,color?,sub?}], fmt, color, labelWidth }
  function hbars(container, opts) {
    const rowH = 30;
    mount(container, W => {
      const items = opts.items;
      const H = items.length * rowH + 4;
      const lw = Math.min(opts.labelWidth || 150, W * 0.4);
      const vw = 86;
      const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}` }, container);
      const max = Math.max(...items.map(i => i.value), 0) || 1;
      const X = v => (v / max) * (W - lw - vw - 8);
      items.forEach((it, i) => {
        const y = i * rowH + 2;
        const row = svgEl('g', { class: 'barcol' }, svg);
        svgEl('text', { x: lw - 10, y: y + rowH / 2 + 4, 'text-anchor': 'end', class: 'lab' }, row).textContent = it.label;
        svgEl('rect', { x: lw, y: y + 6, width: W - lw - vw - 8, height: rowH - 12, rx: 3, class: 'track' }, row);
        if (it.value > 0) svgEl('path', { d: roundedRect(lw, y + 6, Math.max(X(it.value), 2), rowH - 12, 4, 'right'), fill: it.color || opts.color }, row);
        svgEl('text', { x: W - 4, y: y + rowH / 2 + 4, 'text-anchor': 'end', class: 'val' }, row).textContent = it.text ?? (opts.fmt || String)(it.value);
        const hit = svgEl('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, row);
        hit.addEventListener('pointermove', ev => { row.classList.add('on'); tooltip(`<b>${esc(it.label)}</b><div>${esc(it.text ?? (opts.fmt || String)(it.value))}${it.sub ? ' · ' + esc(it.sub) : ''}</div>`, ev); });
        hit.addEventListener('pointerleave', () => { row.classList.remove('on'); tooltip(null); });
      });
    });
  }

  /* ---------- Donut amb llegenda ---------- */
  // opts: { items:[{label,value,color}], fmt, center, centerSub }
  function donut(container, opts) {
    container.innerHTML = '';
    container.classList.add('donut-wrap');
    const size = opts.size || 180, r = size / 2, ir = r * 0.62;
    const total = opts.items.reduce((a, b) => a + b.value, 0) || 1;
    const box = document.createElement('div'); box.className = 'donut'; container.appendChild(box);
    const svg = svgEl('svg', { width: size, height: size, viewBox: `0 0 ${size} ${size}` }, box);
    let a0 = -Math.PI / 2;
    const legend = document.createElement('ul'); legend.className = 'legend';
    opts.items.forEach(it => {
      const a1 = a0 + (it.value / total) * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, ang) => [r + rad * Math.cos(ang), r + rad * Math.sin(ang)];
      let d;
      if (it.value / total > 0.9999) {
        d = `M${r},${r - r}A${r},${r} 0 1 1 ${r - 0.01},${0}Z M${r},${r - ir}A${ir},${ir} 0 1 0 ${r + 0.01},${r - ir}Z`;
      } else {
        const [x0, y0] = p(r, a0), [x1, y1] = p(r, a1), [x2, y2] = p(ir, a1), [x3, y3] = p(ir, a0);
        d = `M${x0},${y0}A${r},${r} 0 ${large} 1 ${x1},${y1}L${x2},${y2}A${ir},${ir} 0 ${large} 0 ${x3},${y3}Z`;
      }
      const path = svgEl('path', { d, fill: it.color, class: 'slice', 'fill-rule': 'evenodd' }, svg);
      const pct = it.value / total * 100;
      const li = document.createElement('li');
      li.innerHTML = `${swatch(it.color)}<span class="l">${esc(it.label)}</span><span class="v">${esc((opts.fmt || String)(it.value))}</span><span class="p">${pct.toFixed(1).replace('.', ',')}%</span>`;
      legend.appendChild(li);
      const on = ev => { path.classList.add('on'); li.classList.add('on'); tooltip(`<b>${esc(it.label)}</b><div>${esc((opts.fmt || String)(it.value))} · ${pct.toFixed(1).replace('.', ',')}%</div>`, ev); };
      const off = () => { path.classList.remove('on'); li.classList.remove('on'); tooltip(null); };
      path.addEventListener('pointermove', on); path.addEventListener('pointerleave', off);
      li.addEventListener('pointermove', on); li.addEventListener('pointerleave', off);
      a0 = a1;
    });
    if (opts.center) {
      const c = document.createElement('div'); c.className = 'donut-center';
      c.innerHTML = `<b>${esc(opts.center)}</b>${opts.centerSub ? `<span>${esc(opts.centerSub)}</span>` : ''}`;
      box.appendChild(c);
    }
    container.appendChild(legend);
  }


  /* ---------- Mini gràfic (sparkline) per a taules ---------- */
  function spark(values, w = 96, h = 28) {
    const v = (values || []).filter(x => x != null);
    if (v.length < 2) return '';
    const min = Math.min(...v), max = Math.max(...v);
    const X = i => 1 + i / (v.length - 1) * (w - 2), Y = x => 2 + (1 - (x - min) / (max - min || 1)) * (h - 4);
    const up = v[v.length - 1] >= v[0];
    const d = v.map((x, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(x).toFixed(1)).join('');
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="var(${up ? '--pos' : '--neg'})" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
  }

  /* ---------- Mapa del món (TopoJSON de world-atlas) ---------- */
  function topoFeatures(topo, name) {
    const t = topo.transform;
    const arcs = topo.arcs.map(arc => {
      if (!t) return arc;
      let x = 0, y = 0;
      return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * t.scale[0] + t.translate[0], y * t.scale[1] + t.translate[1]]; });
    });
    const ring = idx => {
      const pts = [];
      idx.forEach((i, k) => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; pts.push(...(k ? a.slice(1) : a)); });
      return pts;
    };
    const obj = topo.objects[name] || Object.values(topo.objects)[0];
    return obj.geometries.map(g => ({
      id: String(g.id), name: g.properties?.name,
      polys: g.type === 'Polygon' ? [g.arcs.map(ring)] : g.type === 'MultiPolygon' ? g.arcs.map(p => p.map(ring)) : []
    }));
  }
  let worldCache = null;
  // opts: { topoUrl | topo, values: {id: {value, label, sub}}, color, fmt }
  async function world(container, opts) {
    container.innerHTML = '<p class="muted small">Carregant el mapa…</p>';
    try {
      if (!worldCache) {
        let j = opts.topo; // al fitxer del mòbil el mapa ja ve inclòs
        if (!j) {
          const r = await fetch(opts.topoUrl);
          j = await r.json();
          if (!r.ok || j.error) throw new Error(j.error || 'Error ' + r.status);
        }
        worldCache = topoFeatures(j, 'countries');
      }
    } catch (e) { container.innerHTML = `<p class="muted small">No s’ha pogut carregar el mapa: ${esc(e.message)}</p>`; return; }
    const feats = worldCache.filter(f => f.id !== '010'); // sense l'Antàrtida
    const max = Math.max(...Object.values(opts.values).map(v => v.value), 1);
    mount(container, W => {
      const lat0 = 84, lat1 = -57;
      const H = Math.round(W * (lat0 - lat1) / 360);
      const X = lon => (lon + 180) / 360 * W, Y = lat => (lat0 - lat) / (lat0 - lat1) * H;
      const svg = svgEl('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'map', role: 'img', 'aria-label': 'Mapa de la cartera per país' }, container);
      feats.forEach(f => {
        let d = '';
        f.polys.forEach(poly => poly.forEach(r => {
          let prev = null;
          r.forEach(([lon, lat], i) => {
            const jump = prev && Math.abs(lon - prev) > 180; // no dibuixar línies que travessin el mapa
            d += (i === 0 || jump ? 'M' : 'L') + X(lon).toFixed(1) + ',' + Y(lat).toFixed(1);
            prev = lon;
          });
          d += 'Z';
        }));
        const v = opts.values[f.id];
        const p = svgEl('path', { d, 'fill-rule': 'evenodd', class: v ? 'land on' : 'land' }, svg);
        if (v) {
          p.style.fill = opts.color;
          p.style.fillOpacity = (0.35 + 0.65 * v.value / max).toFixed(2);
          p.addEventListener('pointermove', ev => tooltip(`<b>${esc(v.label)}</b><div>${esc((opts.fmt || String)(v.value))}${v.sub ? ' · ' + esc(v.sub) : ''}</div>`, ev));
          p.addEventListener('pointerleave', () => tooltip(null));
        }
      });
    });
  }

  return { line, bars, hbars, donut, tooltip, spark, world };
})();
