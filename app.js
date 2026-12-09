'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const STORE_KEY = 'pickup-calculator-v1';

  const ZONE_DEFAULTS = [
    { name: 'Basse', f1: 60, f2: 250, min: -3, max: 4 },
    { name: 'Basse-medium', f1: 250, f2: 500, min: -3, max: 4 },
    { name: 'Medium-bas', f1: 500, f2: 1000, min: -3, max: 6 },
    { name: 'Medium-haut', f1: 1000, f2: 2000, min: -4, max: 9 },
    { name: 'Aigu-bas', f1: 2000, f2: 4000, min: -3, max: 12 },
    { name: 'Aigu-haut', f1: 4000, f2: 8000, min: -10, max: 8 }
  ];

  const PALETTE = ['#e6b422', '#2ecc71', '#ff7ab8', '#9b6dff', '#ff8b4d', '#38d6d6', '#c0d638', '#ff5d5d'];
  const FMIN = 20, FMAX = 20000;
  const FREQ_TICKS = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  const FREQ_LABELS = { 50: '50', 100: '100', 200: '200', 500: '500', 1000: '1k', 2000: '2k', 5000: '5k', 10000: '10k', 20000: '20k' };

  const state = {
    params: Object.assign({}, Physics.PRESETS.stratBridge, { name: undefined }),
    zones: JSON.parse(JSON.stringify(ZONE_DEFAULTS)),
    saved: []
  };
  let lastCurve = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      if (s.params) {
        if (s.params.mtl != null && s.params.poleSpan == null) {
          s.params.poleSpan = Math.min(Math.max(s.params.mtl / 2 - Physics.BOBBIN_MARGIN, 40), 120);
          delete s.params.mtl;
        }
        Object.assign(state.params, s.params);
      }
      if (Array.isArray(s.zones) && s.zones.length === 6) state.zones = s.zones;
      if (Array.isArray(s.saved)) state.saved = s.saved;
    } catch (e) { /* ignore */ }
  }
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ params: state.params, zones: state.zones, saved: state.saved })); } catch (e) { /* ignore */ }
  }

  function derived(p) { return Physics.getDerived(p); }
  function currentCurve() {
    const p = Object.assign({}, state.params, derived(state.params));
    return Physics.responseCurve(p);
  }
  function curveFor(params) {
    const p = Object.assign({}, params, derived(params));
    return Physics.responseCurve(p);
  }

  const fmtK = v => v >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 2 : 0) + ' MΩ' : (v / 1e3).toFixed(v / 1e3 >= 100 ? 0 : 1) + ' kΩ';
  const fmtN = v => (v * 1e9).toFixed(0) + ' nF';
  const fmtF = f => f >= 1000 ? (f / 1000).toFixed(f >= 10000 ? 0 : 2) + ' kHz' : Math.round(f) + ' Hz';
  const fmtDb = d => (d >= 0 ? '+' : '') + d.toFixed(1) + ' dB';
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function setupSelects() {
    const awgSel = $('awg');
    Object.keys(Physics.AWG_DIAM).forEach(a => {
      const o = document.createElement('option');
      o.value = a; o.textContent = 'AWG ' + a;
      awgSel.appendChild(o);
    });
    const windSel = $('wind');
    Object.entries(Physics.WIND_TYPES).forEach(([k, v]) => {
      const o = document.createElement('option');
      o.value = k; o.textContent = v.label;
      windSel.appendChild(o);
    });
    const magSel = $('magnet');
    Object.entries(Physics.MAGNET_LABELS).forEach(([k, v]) => {
      const o = document.createElement('option');
      o.value = k; o.textContent = v;
      magSel.appendChild(o);
    });
    const presetSel = $('presetSelect');
    Object.entries(Physics.PRESETS).forEach(([k, v]) => {
      const o = document.createElement('option');
      o.value = k; o.textContent = v.name;
      presetSel.appendChild(o);
    });
  }

  const CONTROLS = [
    { id: 'turns', out: 'turnsOut', fmt: v => Math.round(v), get: p => p.turns, set: (p, v) => { p.turns = +v; } },
    { id: 'awg', get: p => p.awg, set: (p, v) => { p.awg = +v; } },
    { id: 'wind', get: p => p.wind, set: (p, v) => { p.wind = v; } },
    { id: 'poleSpan', out: 'poleSpanOut', fmt: v => (+v).toFixed(1) + ' mm', get: p => p.poleSpan, set: (p, v) => { p.poleSpan = +v; } },    { id: 'magnet', get: p => p.magnet, set: (p, v) => { p.magnet = v; } },
    { id: 'potVol', get: p => String(p.potVol), set: (p, v) => { p.potVol = +v; } },
    { id: 'volPos', out: 'volPosOut', fmt: v => v + '/10', get: p => p.volPos, set: (p, v) => { p.volPos = +v; } },
    { id: 'potTone', get: p => String(p.potTone), set: (p, v) => { p.potTone = +v; } },
    { id: 'tonePos', out: 'tonePosOut', fmt: v => v + '/10', get: p => p.tonePos, set: (p, v) => { p.tonePos = +v; } },
    { id: 'toneCap', get: p => String(p.toneCap), set: (p, v) => { p.toneCap = +v; } },
    { id: 'cabPf', out: 'cabPfOut', fmt: v => Math.round(v) + ' pF', get: p => p.cabPf, set: (p, v) => { p.cabPf = +v; } }
  ];
  const OVERRIDES = [
    { on: 'rdcOvOn', num: 'rdcOv', key: 'rdcOv', scale: 1, unit: 'Ω', clamp: [500, 30000] },
    { on: 'lOvOn', num: 'lOv', key: 'lOv', scale: 1, unit: 'H', clamp: [0.2, 15] },
    { on: 'cOvOn', num: 'cOv', key: 'cOv', scale: 1e-12, unit: 'pF', clamp: [20, 800] }
  ];

  function bindControls() {
    CONTROLS.forEach(c => {
      const el = $(c.id);
      el.addEventListener('input', () => {
        c.set(state.params, el.value);
        if (c.out) $(c.out).textContent = c.fmt(+el.value);
        scheduleRefresh();
      });
    });
    OVERRIDES.forEach(o => {
      const on = $(o.on), num = $(o.num);
      on.addEventListener('change', () => {
        num.disabled = !on.checked;
        if (on.checked) {
          const d = derived(state.params);
          if (o.key === 'rdcOv') num.value = Math.round(d.rdc);
          if (o.key === 'lOv') num.value = d.inductance.toFixed(2);
          if (o.key === 'cOv') num.value = Math.round(d.cp * 1e12);
          state.params[o.key] = +num.value * o.scale;
        } else {
          state.params[o.key] = null;
        }
        scheduleRefresh();
      });
      num.addEventListener('input', () => {
        if (!on.checked) return;
        let v = +num.value;
        if (isNaN(v)) return;
        v = Math.min(Math.max(v, o.clamp[0]), o.clamp[1]);
        state.params[o.key] = v * o.scale;
        scheduleRefresh();
      });
    });
    $('presetSelect').addEventListener('change', e => {
      const k = e.target.value;
      if (!k || !Physics.PRESETS[k]) return;
      state.params = Object.assign({}, Physics.PRESETS[k], { name: undefined });
      syncControls();
      scheduleRefresh();
    });
    $('cordes').addEventListener('change', e => {
      const n = +e.target.value;
      const span = Physics.SPAN_BY_STRINGS[n] || Physics.SPAN_BY_STRINGS[6];
      state.params.poleSpan = span;
      syncControls();
      scheduleRefresh();
    });
    document.querySelectorAll('.qbtn').forEach(b => {
      b.addEventListener('click', () => {
        state.params.poleSpan = +b.dataset.span;
        syncControls();
        scheduleRefresh();
      });
    });
    $('saveConfigBtn').addEventListener('click', saveCurrentConfig);
    $('exportBtn').addEventListener('click', exportJson);
    $('importBtn').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', importJson);
    document.querySelectorAll('.tab').forEach(t => {
      t.addEventListener('click', () => {
        document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
        document.querySelectorAll('.tabpage').forEach(x => x.classList.toggle('active', x.id === 'tab-' + t.dataset.tab));
        scheduleRefresh();
      });
    });
  }

  function syncControls() {
    CONTROLS.forEach(c => {
      const el = $(c.id);
      el.value = c.get(state.params);
      if (c.out) $(c.out).textContent = c.fmt(+el.value);
    });
    const span = state.params.poleSpan != null ? state.params.poleSpan : Physics.SPAN_BY_STRINGS[6];
    let best = 6, bestD = Infinity;
    Object.entries(Physics.SPAN_BY_STRINGS).forEach(([n, s]) => {
      const d = Math.abs(s - span);
      if (d < bestD) { bestD = d; best = n; }
    });
    $('cordes').value = String(best);
    OVERRIDES.forEach(o => {
      const on = $(o.on), num = $(o.num);
      const has = state.params[o.key] != null;
      on.checked = has;
      num.disabled = !has;
      if (has) num.value = state.params[o.key] / o.scale;
    });
  }

  function setupZones() {
    const panel = $('zonesPanel');
    panel.innerHTML = '';
    state.zones.forEach((z, i) => {
      const div = document.createElement('div');
      div.className = 'zone';
      div.innerHTML = `
        <div class="zhead">
          <div><div class="zname">${esc(z.name)}</div><div class="zrange" id="zrange-${i}"></div></div>
          <span class="badge" id="zbadge-${i}"></span>
        </div>
        <div class="zchart-wrap"><canvas id="zchart-${i}"></canvas></div>
        <div class="zfields">
          <div><label>Min (Hz)</label><input type="number" id="zf1-${i}" step="10"></div>
          <div><label>Max (Hz)</label><input type="number" id="zf2-${i}" step="10"></div>
          <div><label>Limite bas (dB)</label><input type="number" id="zmin-${i}" step="0.5"></div>
          <div><label>Limite haut (dB)</label><input type="number" id="zmax-${i}" step="0.5"></div>
        </div>
        <div class="zstat" id="zstat-${i}"></div>`;
      panel.appendChild(div);
      bindZoneChartDrag(i);
      ['f1', 'f2', 'min', 'max'].forEach(k => {
        const inp = $('z' + k + '-' + i);
        inp.value = z[k];
        inp.addEventListener('input', () => {
          const v = parseFloat(inp.value);
          if (!isNaN(v)) { state.zones[i][k] = v; updateZoneRanges(); scheduleRefresh(); }
        });
      });
    });
    updateZoneRanges();
  }
  function updateZoneRanges() {
    state.zones.forEach((z, i) => {
      $('zrange-' + i).textContent = fmtF(z.f1) + ' – ' + fmtF(z.f2);
    });
  }

  function drawZoneChart(i) {
    const cv = $('zchart-' + i);
    if (!cv || !lastCurve) return;
    const z = state.zones[i];
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 38, r: 8, t: 8, b: 8 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;
    const f1 = Math.max(z.f1, FMIN), f2 = Math.min(z.f2, FMAX);
    const idx = [];
    for (let k = 0; k < lastCurve.freqs.length; k++) {
      if (lastCurve.freqs[k] >= f1 && lastCurve.freqs[k] <= f2) idx.push(k);
    }
    if (idx.length < 2) {
      ctx.fillStyle = '#8b98a9'; ctx.font = '11px system-ui';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Bande hors plage', M.l + cw / 2, M.t + ch / 2);
      return;
    }
    let lo = Math.min(z.min, z.max) - 2, hi = Math.max(z.min, z.max) + 2;
    idx.forEach(k => {
      const d = lastCurve.db[k];
      if (d < lo) lo = d - 1;
      if (d > hi) hi = d + 1;
    });
    const xOfF = f => M.l + Math.log(f / f1) / Math.log(f2 / f1) * cw;
    const yOfDb = d => M.t + (hi - d) / (hi - lo) * ch;

    ctx.fillStyle = 'rgba(46,204,113,.13)';
    ctx.fillRect(M.l, yOfDb(z.max), cw, yOfDb(z.min) - yOfDb(z.max));
    ctx.strokeStyle = 'rgba(46,204,113,.6)';
    ctx.setLineDash([4, 3]); ctx.lineWidth = 1.4;
    [z.max, z.min].forEach(lim => {
      ctx.beginPath(); ctx.moveTo(M.l, yOfDb(lim)); ctx.lineTo(M.l + cw, yOfDb(lim)); ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.font = '10px system-ui'; ctx.fillStyle = '#2ecc71';
    ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText('max ' + fmtDb(z.max), M.l + 4, yOfDb(z.max) - 2);
    ctx.textBaseline = 'top';
    ctx.fillText('min ' + fmtDb(z.min), M.l + 4, yOfDb(z.min) + 2);

    ctx.lineWidth = 2; ctx.lineJoin = 'round';
    let prevOk = null;
    for (let j = 0; j < idx.length; j++) {
      const k = idx[j];
      const d = lastCurve.db[k];
      const ok = d <= z.max + 0.05 && d >= z.min - 0.05;
      if (prevOk === null || ok !== prevOk) {
        ctx.strokeStyle = ok ? '#4da3ff' : '#ff5d5d';
        ctx.beginPath();
        if (j > 0) {
          const p = idx[j - 1];
          ctx.moveTo(xOfF(lastCurve.freqs[p]), yOfDb(lastCurve.db[p]));
        } else {
          ctx.moveTo(xOfF(lastCurve.freqs[k]), yOfDb(d));
        }
        prevOk = ok;
      }
      ctx.lineTo(xOfF(lastCurve.freqs[k]), yOfDb(d));
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(255,255,255,.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(M.l, M.t, cw, ch);

    cv._geom = { xOfF, yOfDb, M, cw, ch, lo, hi };
  }

  function drawZoneCharts() {
    state.zones.forEach((z, i) => drawZoneChart(i));
  }

  function bindZoneChartDrag(i) {
    const cv = $('zchart-' + i);
    if (!cv) return;
    function dbAt(e) {
      const g = cv._geom;
      if (!g) return null;
      const rect = cv.getBoundingClientRect();
      const y = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
      const d = g.hi - (y - g.M.t) / g.ch * (g.hi - g.lo);
      return { db: Math.min(Math.max(d, g.lo + 0.5), g.hi - 0.5), y };
    }
    cv.addEventListener('pointerdown', e => {
      const g = cv._geom;
      if (!g) return;
      const r = dbAt(e);
      if (r == null) return;
      const z = state.zones[i];
      const dMax = Math.abs(r.y - g.yOfDb(z.max));
      const dMin = Math.abs(r.y - g.yOfDb(z.min));
      cv._drag = dMax <= dMin ? 'max' : 'min';
      cv.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      if (!cv._drag) return;
      const r = dbAt(e);
      if (r == null) return;
      const z = state.zones[i];
      if (cv._drag === 'max') {
        z.max = Math.max(r.db, z.min + 0.5);
        $('zmax-' + i).value = z.max.toFixed(1);
      } else {
        z.min = Math.min(r.db, z.max - 0.5);
        $('zmin-' + i).value = z.min.toFixed(1);
      }
      scheduleRefresh();
      e.preventDefault();
    });
    const end = () => { cv._drag = null; };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
  }

  function zoneStats(curve) {
    return state.zones.map(z => {
      let max = -Infinity, min = Infinity, n = 0;
      for (let i = 0; i < curve.freqs.length; i++) {
        const f = curve.freqs[i];
        if (f < z.f1 || f > z.f2) continue;
        n++;
        if (curve.db[i] > max) max = curve.db[i];
        if (curve.db[i] < min) min = curve.db[i];
      }
      if (!n) return { empty: true };
      const ok = max <= z.max + 0.05 && min >= z.min - 0.05;
      return { empty: false, max, min, ok };
    });
  }

  function updateZoneBadges(curve) {
    const stats = zoneStats(curve);
    state.zones.forEach((z, i) => {
      const s = stats[i];
      const badge = $('zbadge-' + i), st = $('zstat-' + i);
      if (s.empty) { badge.textContent = '—'; badge.className = 'badge'; st.textContent = 'Aucune donnée dans la bande'; return; }
      badge.textContent = s.ok ? '✓ conforme' : '✗ hors limite';
      badge.className = 'badge ' + (s.ok ? 'ok' : 'bad');
      st.textContent = `courbe : min ${fmtDb(s.min)}, max ${fmtDb(s.max)} — limites ${fmtDb(z.min)} / ${fmtDb(z.max)}`;
    });
  }

  function updateSummary(curve) {
    const d = derived(state.params);
    const peak = Physics.findPeak(curve);
    $('sumRdc').textContent = fmtK(d.rdc);
    $('sumL').textContent = d.inductance.toFixed(2) + ' H';
    $('sumC').textContent = (d.cp * 1e12).toFixed(0) + ' pF';
    $('sumMtl').textContent = Math.round(d.mtl) + ' mm';
    if (peak) {
      $('sumF0').textContent = fmtF(peak.f0);
      $('sumPeak').textContent = fmtDb(peak.peakDb);
      $('sumQ').textContent = Physics.estimateQ(peak.peakDb).toFixed(1);
    } else {
      $('sumF0').textContent = '—';
      $('sumPeak').textContent = '—';
      $('sumQ').textContent = '—';
    }
  }

  function sizeCanvas(cv) {
    const dpr = window.devicePixelRatio || 1;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(rect.width, 10), h = Math.max(rect.height, 10);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  function drawFreqChart() {
    const cv = $('freqChart');
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 46, r: 14, t: 14, b: 28 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;

    const curve = currentCurve();
    let dbMin = -30, dbMax = 15;
    const all = [curve].concat(state.saved.map(s => curveFor(s.params)));
    let lo = Infinity, hi = -Infinity;
    all.forEach(c => c.db.forEach(d => { if (d < lo) lo = d; if (d > hi) hi = d; }));
    dbMin = Math.min(-24, Math.floor((lo - 2) / 6) * 6);
    dbMax = Math.max(9, Math.ceil((hi + 2) / 6) * 6);

    const xOfF = f => M.l + Math.log(f / FMIN) / Math.log(FMAX / FMIN) * cw;
    const yOfDb = d => M.t + (dbMax - d) / (dbMax - dbMin) * ch;

    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    ctx.fillStyle = '#8b98a9';
    ctx.lineWidth = 1;
    FREQ_TICKS.forEach(f => {
      const x = xOfF(f);
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, M.t + ch); ctx.stroke();
      ctx.fillText(FREQ_LABELS[f], x, M.t + ch + 5);
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let d = Math.ceil(dbMin / 6) * 6; d <= dbMax; d += 6) {
      const y = yOfDb(d);
      ctx.strokeStyle = d === 0 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.07)';
      ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(M.l + cw, y); ctx.stroke();
      ctx.fillText(d + '', M.l - 6, y);
    }
    ctx.save();
    ctx.translate(12, M.t + ch / 2); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Niveau (dB)', 0, 0);
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('Fréquence (Hz) — échelle logarithmique', M.l + cw / 2, M.t + ch + 16);

    state.zones.forEach(z => {
      const x1 = xOfF(Math.max(z.f1, FMIN)), x2 = xOfF(Math.min(z.f2, FMAX));
      if (x2 <= x1) return;
      const y1 = yOfDb(Math.min(z.max, dbMax)), y2 = yOfDb(Math.max(z.min, dbMin));
      ctx.fillStyle = 'rgba(46,204,113,.10)';
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
      ctx.strokeStyle = 'rgba(46,204,113,.45)';
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      ctx.setLineDash([]);
    });

    state.saved.forEach(s => {
      const c = curveFor(s.params);
      drawCurve(ctx, c, xOfF, yOfDb, s.color, 1.6);
    });
    drawCurve(ctx, curve, xOfF, yOfDb, '#4da3ff', 2.6);

    const peak = Physics.findPeak(curve);
    if (peak) {
      const px = xOfF(peak.f0), py = yOfDb(peak.peakDb);
      ctx.fillStyle = '#ffd24d';
      ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,210,77,.5)';
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px, M.t + ch); ctx.stroke();
      ctx.fillStyle = '#ffd24d';
      ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      const label = `f₀ = ${fmtF(peak.f0)}  (${fmtDb(peak.peakDb)})`;
      const lx = Math.min(px + 8, M.l + cw - 130);
      ctx.fillText(label, lx, Math.max(py - 6, M.t + 12));
    }

    cv._chart = { xOfF, yOfDb, curve, M, cw, ch, dbMin, dbMax };
  }

  function drawCurve(ctx, curve, xOfF, yOfDb, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < curve.freqs.length; i++) {
      const x = xOfF(curve.freqs[i]), y = yOfDb(curve.db[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawBars() {
    const cv = $('barsChart');
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 40, r: 10, t: 20, b: 36 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;
    if (!lastCurve) return;
    const n = state.zones.length;
    const colW = cw / n;
    const data = state.zones.map(z => {
      let sum = 0, cnt = 0, mn = Infinity, mx = -Infinity;
      for (let k = 0; k < lastCurve.freqs.length; k++) {
        const f = lastCurve.freqs[k];
        if (f < z.f1 || f > z.f2) continue;
        const d = lastCurve.db[k];
        sum += d; cnt++;
        if (d < mn) mn = d;
        if (d > mx) mx = d;
      }
      return { mean: cnt ? sum / cnt : 0, min: cnt ? mn : 0, max: cnt ? mx : 0, empty: !cnt };
    });
    let lo = Infinity, hi = -Infinity;
    state.zones.forEach((z, i) => {
      lo = Math.min(lo, z.min, data[i].min);
      hi = Math.max(hi, z.max, data[i].max);
    });
    lo = Math.floor(lo - 3);
    hi = Math.ceil(hi + 3);
    const yOf = d => M.t + (hi - d) / (hi - lo) * ch;

    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let d = Math.ceil(lo / 3) * 3; d <= hi; d += 3) {
      const y = yOf(d);
      ctx.strokeStyle = Math.abs(d) < 0.001 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.07)';
      ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(M.l + cw, y); ctx.stroke();
      ctx.fillStyle = '#8b98a9';
      ctx.fillText(d + '', M.l - 6, y);
    }

    const short = ['Basse', 'Ba-md', 'Md-bas', 'Md-haut', 'Aig-b', 'Aig-h'];
    state.zones.forEach((z, i) => {
      const x0 = M.l + i * colW, x1 = x0 + colW;
      const bw = Math.min(colW * 0.55, 90);
      const bx = x0 + (colW - bw) / 2;
      const yMaxL = yOf(Math.min(z.max, hi));
      const yMinL = yOf(Math.max(z.min, lo));
      ctx.fillStyle = 'rgba(46,204,113,.13)';
      ctx.fillRect(bx, yMaxL, bw, yMinL - yMaxL);
      const d = data[i];
      const barTop = yOf(Math.min(Math.max(d.mean, lo), hi));
      const base = yOf(lo);
      const ok = d.mean <= z.max + 0.05 && d.mean >= z.min - 0.05;
      ctx.fillStyle = ok ? '#4da3ff' : '#ff5d5d';
      ctx.fillRect(bx, barTop, bw, base - barTop);
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(bx, yOf(d.max));
      ctx.lineTo(bx + bw, yOf(d.max));
      ctx.moveTo(bx, yOf(d.min));
      ctx.lineTo(bx + bw, yOf(d.min));
      ctx.stroke();
      ctx.fillStyle = ok ? '#e6edf3' : '#ff5d5d';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText(fmtDb(d.mean), x0 + colW / 2, Math.max(barTop - 4, 12));
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillStyle = '#8b98a9';
      ctx.textBaseline = 'top';
      ctx.fillText(short[i], x0 + colW / 2, M.t + ch + 6);
      ctx.fillText('max ' + fmtDb(d.max), x0 + colW / 2, M.t + ch + 20);
    });

    ctx.strokeStyle = 'rgba(255,255,255,.15)';
    ctx.strokeRect(M.l, M.t, cw, ch);
    ctx.save();
    ctx.translate(12, M.t + ch / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8b98a9'; ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('Niveau moyen (dB)', 0, 0);
    ctx.restore();
  }

  function bindChartHover() {
    const cv = $('freqChart'), tip = $('chartTip');
    function onMove(e) {
      const c = cv._chart;
      if (!c) return;
      const rect = cv.getBoundingClientRect();
      const cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      const cy = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
      if (cx < c.M.l || cx > c.M.l + c.cw) { tip.hidden = true; return; }
      const f = FMIN * Math.pow(FMAX / FMIN, (cx - c.M.l) / c.cw);
      let idx = 0, best = Infinity;
      for (let i = 0; i < c.curve.freqs.length; i++) {
        const d = Math.abs(Math.log(c.curve.freqs[i] / f));
        if (d < best) { best = d; idx = i; }
      }
      const db = c.curve.db[idx];
      const x = c.xOfF(c.curve.freqs[idx]);
      tip.innerHTML = `<b>${fmtF(c.curve.freqs[idx])}</b> — ${fmtDb(db)}`;
      tip.hidden = false;
      tip.style.left = Math.min(x + 10, rect.width - 110) + 'px';
      tip.style.top = Math.max(c.yOfDb(db) - 34, 4) + 'px';
      cv._hover = { cy };
      drawHoverLine(cy);
    }
    function drawHoverLine(cy) {
      drawFreqChart();
      const c = cv._chart;
      if (!c || cy < c.M.t || cy > c.M.t + c.ch) return;
      const ctx = cv.getContext('2d');
      ctx.strokeStyle = 'rgba(255,255,255,.25)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(c.M.l, cy); ctx.lineTo(c.M.l + c.cw, cy); ctx.stroke();
      ctx.setLineDash([]);
    }
    cv.addEventListener('mousemove', onMove);
    cv.addEventListener('touchmove', e => { onMove(e); e.preventDefault(); }, { passive: false });
    cv.addEventListener('mouseleave', () => { tip.hidden = true; drawFreqChart(); });
    cv.addEventListener('touchend', () => { tip.hidden = true; drawFreqChart(); });
  }

  function saveCurrentConfig() {
    const name = window.prompt('Nom de la configuration à comparer :', 'Config ' + (state.saved.length + 1));
    if (!name) return;
    const color = PALETTE[state.saved.length % PALETTE.length];
    state.saved.push({ name: name.trim(), color, params: JSON.parse(JSON.stringify(state.params)) });
    saveState();
    renderCompare();
    scheduleRefresh();
  }
  function deleteConfig(i) {
    state.saved.splice(i, 1);
    saveState();
    renderCompare();
    scheduleRefresh();
  }

  function renderCompare() {
    const legend = $('compareLegend');
    legend.innerHTML = '';
    const table = $('compareTable');
    if (!state.saved.length) {
      legend.innerHTML = '<span class="hint">Aucune configuration sauvegardée pour le moment.</span>';
      table.innerHTML = '';
      return;
    }
    const cur = state.saved;
    const rows = [
      { label: 'Couleur', get: s => `<span class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${s.color}"></span>` },
      { label: 'Spires', get: s => Math.round(s.params.turns) },
      { label: 'Calibre', get: s => 'AWG ' + s.params.awg },
      { label: 'Bobinage', get: s => Physics.WIND_TYPES[s.params.wind].label },
      { label: 'Aimant', get: s => Physics.MAGNET_LABELS[s.params.magnet] },
      { label: 'RDC', get: s => fmtK(derived(s.params).rdc) },
      { label: 'L', get: s => derived(s.params).inductance.toFixed(2) + ' H' },
      { label: 'C parasite', get: s => (derived(s.params).cp * 1e12).toFixed(0) + ' pF' },
      { label: 'Pot volume', get: s => fmtK(s.params.potVol) },
      { label: 'Condo tone', get: s => fmtN(s.params.toneCap) },
      { label: 'Câble', get: s => s.params.cabPf + ' pF' }
    ];
    let html = '<tr><th>Config.</th>' + cur.map((s, i) => `<th>${esc(s.name)} <span class="del" data-i="${i}" title="Supprimer">✕</span></th>`).join('') + '</tr>';
    rows.forEach(r => {
      html += `<tr><td>${r.label}</td>` + cur.map(s => `<td>${r.get(s)}</td>`).join('') + '</tr>';
    });
    const curP = Object.assign({}, state.params, derived(state.params));
    const peaks = cur.map(s => Physics.findPeak(curveFor(s.params)));
    html += '<tr><td>Pic f₀</td>' + peaks.map(p => `<td>${p ? fmtF(p.f0) : '—'}</td>`).join('') + '</tr>';
    html += '<tr><td>Pic (dB)</td>' + peaks.map(p => `<td>${p ? fmtDb(p.peakDb) : '—'}</td>`).join('') + '</tr>';
    table.innerHTML = html;
    cur.forEach((s, i) => {
      const chip = document.createElement('span');
      chip.className = 'chip';
      chip.innerHTML = `<span class="dot" style="background:${s.color}"></span>${esc(s.name)}<span class="del" data-i="${i}">✕</span>`;
      chip.querySelector('.del').addEventListener('click', () => deleteConfig(i));
      legend.appendChild(chip);
    });
    table.querySelectorAll('.del').forEach(d => d.addEventListener('click', () => deleteConfig(+d.dataset.i)));
    drawCompareChart();
  }

  function drawCompareChart() {
    const cv = $('compareChart');
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 46, r: 14, t: 14, b: 28 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;
    if (!state.saved.length) {
      ctx.fillStyle = '#8b98a9'; ctx.font = '13px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Ajoutez des configurations avec « ＋ Comparer »', M.l + cw / 2, M.t + ch / 2);
      return;
    }
    const all = state.saved.map(s => curveFor(s.params));
    let lo = Infinity, hi = -Infinity;
    all.forEach(c => c.db.forEach(d => { if (d < lo) lo = d; if (d > hi) hi = d; }));
    const dbMin = Math.min(-24, Math.floor((lo - 2) / 6) * 6);
    const dbMax = Math.max(9, Math.ceil((hi + 2) / 6) * 6);
    const xOfF = f => M.l + Math.log(f / FMIN) / Math.log(FMAX / FMIN) * cw;
    const yOfDb = d => M.t + (dbMax - d) / (dbMax - dbMin) * ch;
    ctx.font = '11px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.fillStyle = '#8b98a9';
    FREQ_TICKS.forEach(f => {
      const x = xOfF(f);
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, M.t + ch); ctx.stroke();
      ctx.fillText(FREQ_LABELS[f], x, M.t + ch + 5);
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let d = Math.ceil(dbMin / 6) * 6; d <= dbMax; d += 6) {
      const y = yOfDb(d);
      ctx.strokeStyle = d === 0 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.07)';
      ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(M.l + cw, y); ctx.stroke();
      ctx.fillText(d + '', M.l - 6, y);
    }
    state.saved.forEach((s, i) => drawCurve(ctx, all[i], xOfF, yOfDb, s.color, 2.2));
  }

  const SPEC_PARAMS = {
    turns: { label: 'Nombre de spires', range: v => [Math.max(2000, v - 4000), Math.min(16000, v + 4000)], steps: 41, fmt: v => Math.round(v) },
    poleSpan: { label: 'Entre-axe des plots (mm)', range: v => [Math.max(40, v - 15), Math.min(120, v + 15)], steps: 33, fmt: v => (+v).toFixed(1) + ' mm' },
    volPos: { label: 'Position du volume', range: () => [0, 10], steps: 21, fmt: v => v.toFixed(1) },
    tonePos: { label: 'Position du tone', range: () => [0, 10], steps: 21, fmt: v => v.toFixed(1) },
    cabPf: { label: 'Capacité du câble (pF)', range: () => [0, 1000], steps: 21, fmt: v => Math.round(v) + ' pF' },
    awg: { label: 'Calibre de fil', discrete: [38, 39, 40, 41, 42, 43, 44, 45], fmt: v => 'AWG ' + v },
    magnet: { label: 'Type d\'aimant', discrete: ['alnico2', 'alnico3', 'alnico4', 'alnico5', 'ceramic'], fmt: v => Physics.MAGNET_LABELS[v] },
    wind: { label: 'Type de bobinage', discrete: ['compact', 'regular', 'scatter'], fmt: v => Physics.WIND_TYPES[v].label },
    potVol: { label: 'Pot de volume', discrete: [125000, 250000, 500000, 1000000], fmt: fmtK },
    toneCap: { label: 'Condensateur de tone', discrete: [10e-9, 15e-9, 22e-9, 33e-9, 47e-9, 100e-9], fmt: fmtN }
  };

  function drawSpectrogram() {
    const cv = $('specChart');
    const key = $('specParam').value || 'turns';
    const def = SPEC_PARAMS[key];
    let values;
    if (def.discrete) values = def.discrete.slice();
    else {
      const [a, b] = def.range(state.params[key]);
      values = [];
      for (let i = 0; i < def.steps; i++) values.push(a + (b - a) * i / (def.steps - 1));
    }
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 74, r: 66, t: 14, b: 28 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;
    const cols = Math.min(160, Math.max(60, Math.floor(cw / 4)));
    const rows = values.length;
    const dB_LO = -30, dB_HI = 15;
    const xOfF = f => M.l + Math.log(f / FMIN) / Math.log(FMAX / FMIN) * cw;
    for (let r = 0; r < rows; r++) {
      const params = Object.assign({}, state.params, { [key]: values[r] });
      const p = Object.assign({}, params, derived(params));
      const y = M.t + ch - (r + 0.5) / rows * ch;
      const cellH = ch / rows + 0.5;
      for (let c = 0; c < cols; c++) {
        const f = FMIN * Math.pow(FMAX / FMIN, (c + 0.5) / cols);
        const t = Physics.transfer(f, p);
        const db = 20 * Math.log10(Math.max(Physics.cAbs(t.H) * t.volGain, 1e-9));
        ctx.fillStyle = dbColor(db, dB_LO, dB_HI);
        const x = M.l + c / cols * cw;
        const cellW = cw / cols + 0.5;
        ctx.fillRect(x, y - cellH / 2, cellW, cellH);
      }
    }
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#8b98a9';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    FREQ_TICKS.forEach(f => {
      const x = xOfF(f);
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, M.t + ch); ctx.stroke();
      ctx.fillText(FREQ_LABELS[f], x, M.t + ch + 5);
    });
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    [values[0], values[values.length - 1]].forEach((v, i) => {
      const y = i === 0 ? M.t + ch - 4 : M.t + 4;
      ctx.fillText(def.fmt(v), M.l - 8, y);
    });
    ctx.save();
    ctx.translate(14, M.t + ch / 2); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(def.label, 0, 0);
    ctx.restore();
    const barX = M.l + cw + 12, barW = 14;
    for (let yy = 0; yy < ch; yy++) {
      const db = dB_HI - yy / ch * (dB_HI - dB_LO);
      ctx.fillStyle = dbColor(db, dB_LO, dB_HI);
      ctx.fillRect(barX, M.t + yy, barW, 1.5);
    }
    ctx.fillStyle = '#8b98a9'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('+' + dB_HI + ' dB', barX + barW + 4, M.t + 6);
    ctx.fillText(dB_LO + ' dB', barX + barW + 4, M.t + ch - 5);
    $('specHint').textContent = `Chaque ligne : réponse calculée pour ${def.label.toLowerCase()} = valeur de gauche. Plus c'est chaud (rouge), plus le niveau est élevé à cette fréquence.`;
  }

  function dbColor(db, lo, hi) {
    let t = (db - lo) / (hi - lo);
    t = Math.min(Math.max(t, 0), 1);
    const stops = [
      [0, [18, 24, 66]],
      [0.25, [32, 80, 190]],
      [0.5, [30, 170, 130]],
      [0.7, [190, 200, 60]],
      [0.85, [235, 140, 40]],
      [1, [235, 60, 50]]
    ];
    let a = stops[0], b = stops[stops.length - 1];
    for (let i = 0; i < stops.length - 1; i++) {
      if (t >= stops[i][0] && t <= stops[i + 1][0]) { a = stops[i]; b = stops[i + 1]; break; }
    }
    const u = (t - a[0]) / (b[0] - a[0] || 1);
    const c = a[1].map((v, i) => Math.round(v + (b[1][i] - v) * u));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function drawTimeChart() {
    const cv = $('timeChart');
    const { ctx, w, h } = sizeCanvas(cv);
    ctx.clearRect(0, 0, w, h);
    const M = { l: 46, r: 14, t: 14, b: 28 };
    const cw = w - M.l - M.r, ch = h - M.t - M.b;
    const curve = currentCurve();
    const peak = Physics.findPeak(curve);
    if (!peak) {
      ctx.fillStyle = '#8b98a9'; ctx.font = '13px system-ui'; ctx.textAlign = 'center';
      ctx.fillText('Pas de pic de résonance marqué avec ces réglages.', M.l + cw / 2, M.t + ch / 2);
      return;
    }
    const dur = Physics.responseDuration(peak.peakDb, peak.f0);
    const resp = Physics.stepResponse(peak.peakDb, peak.f0, dur);
    let yMax = 0.1, yMin = -0.1;
    resp.y.forEach(v => { if (v > yMax) yMax = v; if (v < yMin) yMin = v; });
    yMax = Math.ceil((yMax + 0.05) * 4) / 4;
    yMin = Math.floor((yMin - 0.05) * 4) / 4;
    const xOfT = t => M.l + t / dur * cw;
    const yOfV = v => M.t + (yMax - v) / (yMax - yMin) * ch;
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillStyle = '#8b98a9'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.strokeStyle = 'rgba(255,255,255,.07)';
    const nTicks = 6;
    for (let i = 0; i <= nTicks; i++) {
      const t = dur * i / nTicks;
      const x = xOfT(t);
      ctx.beginPath(); ctx.moveTo(x, M.t); ctx.lineTo(x, M.t + ch); ctx.stroke();
      ctx.fillText(t.toFixed(1) + ' ms', x, M.t + ch + 5);
    }
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let v = Math.ceil(yMin * 4) / 4; v <= yMax; v += 0.25) {
      const y = yOfV(v);
      ctx.strokeStyle = Math.abs(v) < 0.001 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.07)';
      ctx.beginPath(); ctx.moveTo(M.l, y); ctx.lineTo(M.l + cw, y); ctx.stroke();
      ctx.fillText(v.toFixed(2), M.l - 6, y);
    }
    ctx.save();
    ctx.translate(12, M.t + ch / 2); ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('Amplitude normalisée', 0, 0);
    ctx.restore();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillText('Temps (ms)', M.l + cw / 2, M.t + ch + 16);

    ctx.strokeStyle = '#4da3ff'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.beginPath();
    resp.t.forEach((t, i) => {
      const x = xOfT(t), y = yOfV(resp.y[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
    const over = Math.max(...resp.y) - 1;
    ctx.fillStyle = '#8b98a9'; ctx.textAlign = 'left';
    ctx.fillText(`f₀ = ${fmtF(peak.f0)} · pic ${fmtDb(peak.peakDb)} · dépassement ${(over * 100).toFixed(0)} %`, M.l + 6, M.t + 4);
  }

  function exportJson() {
    const data = JSON.stringify({ app: 'PickupCalculator', version: 1, params: state.params, zones: state.zones, saved: state.saved }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pickup-config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importJson(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const s = JSON.parse(reader.result);
        if (s.params) Object.assign(state.params, s.params);
        if (Array.isArray(s.zones) && s.zones.length === 6) state.zones = s.zones;
        if (Array.isArray(s.saved)) state.saved = s.saved;
        syncControls(); setupZones(); renderCompare(); scheduleRefresh();
      } catch (err) { window.alert('Fichier JSON invalide.'); }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  let rafPending = false;
  function scheduleRefresh() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      refresh();
    });
  }
  function refresh() {
    const curve = currentCurve();
    lastCurve = curve;
    updateSummary(curve);
    updateZoneBadges(curve);
    drawZoneCharts();
    if (viewMode === 'bars') {
      $('chartTip').hidden = true;
      drawBars();
    } else {
      drawFreqChart();
    }
    const active = document.querySelector('.tabpage.active').id;
    if (active === 'tab-compare') drawCompareChart();
    if (active === 'tab-spec') drawSpectrogram();
    if (active === 'tab-time') drawTimeChart();
    saveState();
  }

  let viewMode = 'curve';
  function setView(v) {
    viewMode = v;
    $('viewCurve').classList.toggle('active', v === 'curve');
    $('viewBars').classList.toggle('active', v === 'bars');
    $('curveWrap').hidden = v !== 'curve';
    $('barsWrap').hidden = v !== 'bars';
    scheduleRefresh();
  }

  window.addEventListener('resize', scheduleRefresh);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  loadState();
  setupSelects();
  bindControls();
  syncControls();
  setupZones();
  const specSel = $('specParam');
  Object.entries(SPEC_PARAMS).forEach(([k, v]) => {
    const o = document.createElement('option');
    o.value = k; o.textContent = v.label;
    specSel.appendChild(o);
  });
  specSel.addEventListener('change', scheduleRefresh);
  $('viewCurve').addEventListener('click', () => setView('curve'));
  $('viewBars').addEventListener('click', () => setView('bars'));
  renderCompare();
  refresh();
})();
