'use strict';
const Physics = (() => {
  const RHO_CU = 1.724e-8;
  const AWG_DIAM = { 38: 0.1007, 39: 0.0897, 40: 0.0799, 41: 0.0711, 42: 0.0633, 43: 0.0564, 44: 0.0502, 45: 0.0447 };
  const MAGNET_LF = { alnico2: 0.97, alnico3: 0.95, alnico4: 1.0, alnico5: 1.0, ceramic: 1.03 };
  const MAGNET_LABELS = { alnico2: 'Alnico 2', alnico3: 'Alnico 3', alnico4: 'Alnico 4', alnico5: 'Alnico 5', ceramic: 'Céramique' };
  const WIND_TYPES = {
    compact: { label: 'Compact', cF: 1.0, rF: 1.0 },
    regular: { label: 'Régulier (hélicoïdal)', cF: 0.85, rF: 1.02 },
    scatter: { label: 'Scatter', cF: 0.7, rF: 1.06 }
  };
  const AMP_INPUT_R = 1e6;
  const BOBBIN_MARGIN = 16;
  const SPAN_BY_STRINGS = { 6: 50, 7: 59, 8: 68, 10: 86 };
  const PU_TYPES = {
    single: { label: 'Single coil', coils: 1, margin: 16 },
    humbucker: { label: 'Humbucker (2 bobines série)', coils: 2, margin: 16 },
    p90: { label: 'P-90', coils: 1, margin: 34 },
    p94: { label: 'P-94 (format humbucker)', coils: 1, margin: 16 }
  };

  function wireDiameterMm(awg) { return AWG_DIAM[awg] || AWG_DIAM[42]; }

  function computeMtl(poleSpan, type) {
    const m = (PU_TYPES[type] || PU_TYPES.single).margin;
    return 2 * (poleSpan + m);
  }

  function computeRdc(turns, awg, mtlMm, wind) {
    const d = wireDiameterMm(awg) * 1e-3;
    const area = Math.PI / 4 * d * d;
    const len = turns * (mtlMm * 1e-3);
    return RHO_CU * len / area * (WIND_TYPES[wind] ? WIND_TYPES[wind].rF : 1);
  }

  function computeL(turns, magnet) {
    const f = MAGNET_LF[magnet] || 1;
    return 0.2 * Math.pow(turns / 1000, 1.25) * f;
  }

  function computeCp(turns, awg, wind, coils) {
    const w = WIND_TYPES[wind] || WIND_TYPES.compact;
    const gF = Math.pow(wireDiameterMm(awg) / AWG_DIAM[42], 0.4);
    const n = coils === 2 ? 2 : 1;
    const cCoil = 138e-12 * Math.pow(turns / n / 8000, 0.4) * gF * w.cF;
    return cCoil / n;
  }

  function cR(r) { return { re: r, im: 0 }; }
  function cAdd(a, b) { return { re: a.re + b.re, im: a.im + b.im }; }
  function cMul(a, b) { return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }; }
  function cDiv(a, b) {
    const d = b.re * b.re + b.im * b.im;
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  }
  function cAbs(a) { return Math.hypot(a.re, a.im); }
  function cSer(a, b) { return cAdd(a, b); }
  function cPar(a, b) { return cDiv(cMul(a, b), cAdd(a, b)); }
  function cInd(w, l) { return { re: 0, im: w * l }; }
  function cCap(w, c) { return { re: 0, im: -1 / (w * c) }; }

  function loadImpedance(f, p) {
    const w = 2 * Math.PI * f;
    const rVol = p.potVol * Math.max(p.volPos / 10, 0.02);
    let z = cR(rVol);
    const rTone = p.potTone * (p.tonePos / 10);
    if (p.toneCap > 0) z = cPar(z, cSer(cR(rTone), cCap(w, p.toneCap)));
    z = cPar(z, cR(AMP_INPUT_R));
    if (p.cabPf > 0) z = cPar(z, cCap(w, p.cabPf * 1e-12));
    return z;
  }

  function transfer(f, p) {
    const w = 2 * Math.PI * f;
    const zW = cSer(cR(p.rdc), cInd(w, p.inductance));
    let zPar = loadImpedance(f, p);
    if (p.cp > 0) zPar = cPar(zPar, cCap(w, p.cp));
    const volGain = Math.max(p.volPos / 10, 0);
    return { H: cDiv(zPar, cAdd(zW, zPar)), volGain };
  }

  function getDerived(params) {
    const type = PU_TYPES[params.type] ? params.type : 'single';
    const t = PU_TYPES[type];
    const mtl = computeMtl(params.poleSpan != null ? params.poleSpan : SPAN_BY_STRINGS[6], type);
    const rdc = params.rdcOv != null ? params.rdcOv : computeRdc(params.turns, params.awg, mtl, params.wind);
    const inductance = params.lOv != null ? params.lOv : computeL(params.turns, params.magnet);
    const cp = params.cOv != null ? params.cOv : computeCp(params.turns, params.awg, params.wind, t.coils);
    return { rdc, inductance, cp, mtl, type };
  }

  function responseCurve(p, n) {
    n = n || 360;
    const fmin = 20, fmax = 20000;
    const freqs = [], db = [];
    for (let i = 0; i < n; i++) {
      const f = fmin * Math.pow(fmax / fmin, i / (n - 1));
      const t = transfer(f, p);
      const mag = cAbs(t.H) * t.volGain;
      freqs.push(f);
      db.push(20 * Math.log10(Math.max(mag, 1e-9)));
    }
    return { freqs, db };
  }

  function findPeak(curve) {
    let idx = -1, max = -Infinity;
    for (let i = 0; i < curve.freqs.length; i++) {
      if (curve.freqs[i] < 400) continue;
      if (curve.db[i] > max) { max = curve.db[i]; idx = i; }
    }
    if (idx < 0 || max < 0.25) return null;
    return { f0: curve.freqs[idx], peakDb: max };
  }

  function estimateQ(peakDb) { return Math.pow(10, peakDb / 20); }

  function stepResponse(peakDb, f0, durMs, n) {
    n = n || 420;
    const q = Math.max(estimateQ(peakDb), 0.5);
    const zeta = Math.min(Math.max(1 / (2 * q), 0.02), 2);
    const w0 = 2 * Math.PI * f0;
    const t = [], y = [];
    const sq = Math.sqrt(Math.abs(1 - zeta * zeta));
    for (let i = 0; i < n; i++) {
      const tt = (i / (n - 1)) * durMs / 1000;
      let v;
      if (zeta < 1) {
        v = 1 - Math.exp(-zeta * w0 * tt) * (Math.cos(sq * w0 * tt) + (zeta / sq) * Math.sin(sq * w0 * tt));
      } else {
        const s = Math.sqrt(zeta * zeta - 1);
        v = 1 - Math.exp(-zeta * w0 * tt) * (Math.cosh(s * w0 * tt) + (zeta / s) * Math.sinh(s * w0 * tt));
      }
      t.push(tt * 1000);
      y.push(v);
    }
    return { t, y };
  }

  function responseDuration(peakDb, f0) {
    const q = Math.max(estimateQ(peakDb), 0.5);
    const zeta = Math.min(Math.max(1 / (2 * q), 0.02), 2);
    const dur = 5 / (zeta * f0) * 1000;
    return Math.min(Math.max(dur, 1.5), 30);
  }

  const PRESETS = {
    stratNeck: {
      name: 'Strat vintage — manche',
      turns: 7900, awg: 42, wind: 'compact', poleSpan: 50, magnet: 'alnico5', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 22e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    stratMid: {
      name: 'Strat vintage — middle',
      turns: 7800, awg: 42, wind: 'compact', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 22e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    stratBridge: {
      name: 'Strat vintage — chevalet',
      turns: 8300, awg: 42, wind: 'compact', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 22e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    pv65: {
      name: "Fender Pure Vintage '65 (Strat)",
      turns: 8100, awg: 42, wind: 'regular', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 22e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    p90Neck: {
      name: 'P-90 — manche',
      turns: 8300, awg: 42, wind: 'compact', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'p90',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: 5.3, cOv: null
    },
    p90Bridge: {
      name: 'P-90 — chevalet',
      turns: 9350, awg: 42, wind: 'compact', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'p90',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: 5.7, cOv: null
    },
    paf: {
      name: 'Humbucker PAF',
      turns: 11200, awg: 42, wind: 'regular', poleSpan: 50, magnet: 'alnico2', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: null, cOv: null
    },
    hot: {
      name: 'Hot humbucker moderne',
      turns: 13000, awg: 43, wind: 'compact', poleSpan: 52, magnet: 'ceramic', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 47e-9, cabPf: 400,
      rdcOv: null, lOv: null, cOv: null
    },
    teleNeck: {
      name: 'Tele vintage — manche',
      turns: 8700, awg: 42, wind: 'compact', poleSpan: 50, magnet: 'alnico3', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 47e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    teleBridge: {
      name: 'Tele vintage — chevalet',
      turns: 9250, awg: 42, wind: 'compact', poleSpan: 52, magnet: 'alnico3', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 47e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    pv65: {
      name: "Fender Pure Vintage '65 (Strat)",
      turns: 8100, awg: 42, wind: 'regular', poleSpan: 52, magnet: 'alnico5', coils: 1, type: 'single',
      potVol: 250000, volPos: 10, potTone: 250000, tonePos: 10, toneCap: 22e-9, cabPf: 500,
      rdcOv: null, lOv: null, cOv: null
    },
    jb: {
      name: 'Seymour Duncan SH-4 JB (chevalet)',
      turns: 19000, awg: 42, wind: 'compact', poleSpan: 50, magnet: 'alnico5', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: 16400, lOv: null, cOv: null
    },
    jazz: {
      name: 'Seymour Duncan SH-2 Jazz (manche)',
      turns: 10400, awg: 42, wind: 'regular', poleSpan: 50, magnet: 'alnico5', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: null, cOv: null
    },
    df: {
      name: 'Seymour Duncan Dirty Fingers (SH-8, chevalet)',
      turns: 16450, awg: 42, wind: 'compact', poleSpan: 50, magnet: 'ceramic', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: 14610, lOv: null, cOv: null
    },
    gibson59Neck: {
      name: "Gibson '59 PAF — manche",
      turns: 10650, awg: 42, wind: 'regular', poleSpan: 50, magnet: 'alnico4', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: null, cOv: null
    },
    gibson59Bridge: {
      name: "Gibson '59 PAF — chevalet",
      turns: 11900, awg: 42, wind: 'regular', poleSpan: 50, magnet: 'alnico4', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: null, cOv: null
    },
    superD: {
      name: 'DiMarzio Super Distortion (DP100)',
      turns: 14600, awg: 43, wind: 'compact', poleSpan: 52, magnet: 'ceramic', coils: 2, type: 'humbucker',
      potVol: 500000, volPos: 10, potTone: 500000, tonePos: 10, toneCap: 22e-9, cabPf: 400,
      rdcOv: null, lOv: 6.6, cOv: null
    }
  };

  return {
    RHO_CU, AWG_DIAM, MAGNET_LABELS, WIND_TYPES, AMP_INPUT_R,
    wireDiameterMm, computeMtl, computeRdc, computeL, computeCp, getDerived,
    BOBBIN_MARGIN, SPAN_BY_STRINGS, PU_TYPES,
    transfer, responseCurve, findPeak, estimateQ, stepResponse, responseDuration,
    PRESETS, cAbs
  };
})();
if (typeof module !== 'undefined') module.exports = Physics;
