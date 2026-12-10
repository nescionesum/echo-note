/* Echo Note UI. Runs in the Android WebView (window.Android present) and on GitHub Pages. */
(function () {
  'use strict';
  const C = window.EchoCore;
  const F = C.FIELDS, O = C.OPT;
  const VERSION = '1.1';
  const LS_STUDY = 'echonote.study.v1', LS_CFG = 'echonote.cfg.v1';
  const isNative = !!window.Android;
  document.body.classList.toggle('isNative', isNative);
  document.getElementById('mode').textContent = isNative ? '(phone)' : '(viewer)';
  document.getElementById('ver').textContent = 'Version ' + VERSION;

  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };

  let S = Object.assign(C.newStudy(), load(LS_STUDY) || {});
  let CFG = Object.assign({ owner: 'nescionesum', repo: 'echo-note', branch: 'data', slot: 'latest', token: '', pass: '' }, load(LS_CFG) || {});

  // ---------- form spec ----------
  const num = (k, hint) => ({ t: 'num', k, hint });
  const sel = (k, opts, label, auto) => ({ t: 'sel', k, opts, label, auto });
  const SPEC = [
    { title: 'Study', items: [
      { t: 'chk', k: 'resident', label: 'Performed with resident' },
      { t: 'radio', k: 'quality', opts: O.quality, label: 'Image quality' },
      { t: 'multi', k: 'difficult', opts: O.difficult, label: 'Technically difficult' },
      { t: 'txt', k: 'difficultOther', label: 'Other difficulty' },
      { t: 'multi', k: 'views', opts: O.views, label: 'Views' },
      { t: 'chk', k: 'purpose', label: 'Purpose line (r/o obvious pathology requiring emergent intervention)' },
      { t: 'chk', k: 'eduImages', label: 'Other images for education' }
    ] },
    { title: 'Pericardium', items: [
      { t: 'radio', k: 'effusion', opts: O.effusion, label: 'Effusion' },
      { t: 'chk', k: 'epiFat', label: 'Epicardial fat present' },
      { t: 'ssel', k: 'effSize', opts: O.effSize, label: 'Size', when: s => s.effusion === 'Present' },
      { t: 'ssel', k: 'effQuality', opts: O.effQuality, label: 'Quality', when: s => s.effusion === 'Present' },
      { t: 'ssel', k: 'effLocation', opts: O.effLocation, label: 'Location', when: s => s.effusion === 'Present' },
      { t: 'txt', k: 'effLocationText', label: 'Location (free text)', when: s => s.effusion === 'Present' },
      { t: 'ssel', k: 'tamponade', opts: O.tamponade, label: 'Suggestive of tamponade', noBlank: true, when: s => s.effusion === 'Present' },
      { t: 'multi', k: 'tampFor', opts: O.tampFor, label: 'Supports tamponade', when: s => s.effusion === 'Present',
        hint: 'Chamber collapse (RVdC, RAsC) is more sensitive and specific than inflow variation. RVdC: confirm it is diastole (TV open), not RV contraction. RAsC: during ventricular systole; > 1/3 of cycle is more specific. Plethoric IVC in > 95%; normal or small IVC possible in low-pressure tamponade (hypovolemia). Inflow variation thresholds vary: MV E > 25-30%, TV E > 40-60%; PPV may reduce variation. Size does not correlate with tamponade (small, rapid effusions in trauma). Beware epicardial fat pad. Supportive pattern: effusion + elevated RAP (IVC/HV) + small LV in systole and diastole. Definitive confirmation is improvement after pericardiocentesis.' },
      { t: 'multi', k: 'tampAgainst', opts: O.tampAgainst, label: 'Against tamponade', when: s => s.effusion === 'Present' },
      { t: 'calc', k: 'tamp', when: s => s.effusion === 'Present' }
    ] },
    { title: 'LV', items: [
      { t: 'ssel', k: 'lvFunction', opts: O.lvFunction, label: 'Function (gross)' },
      num('lvotVTI'), sel('vtiCat', O.vtiCat, 'VTI category', true),
      num('lvotD'), num('hr'), num('sbp'), num('dbp'), num('map'), num('cvp'),
      { t: 'calc', k: 'co' },
      sel('svrCat', O.svrCat, 'SVR category', true),
      num('epss'), sel('epssCat', O.epssCat, 'EPSS category', true),
      { t: 'radio', k: 'sex', opts: O.sex, label: 'Sex (for MAPSE)' },
      num('mapse', 'MAPSE: <8 mm definitely abnormal; >=12 mm (female) or >=14 mm (male) definitely normal; between = borderline.'),
      sel('mapseCat', O.mapseCat, 'MAPSE category', true)
    ] },
    { title: 'Diastology', items: [
      num('mvE'), num('mvA'), num('mvEA'), num('ePrimeLat'), num('ePrimeSep'),
      num('EeLat'), num('EeSep'), num('EeAvg'),
      { t: 'chk', k: 'myoDisease', label: 'Reduced EF, RWMA or concentric LVH (2016: skip Algorithm #1)' },
      num('lavi'), { t: 'laChk', label: 'LAVI > 34 mL/m2 (visual; same as LA dilated in Atria)' }, num('lars'), num('pvSD'), num('ivrt'),
      { t: 'calc', k: 'dia' },
      { t: 'gradeSel', k: 'grade', label: 'Grade' }
    ] },
    { title: 'RV', items: [
      { t: 'ssel', k: 'rvFunction', opts: O.rvFunction, label: 'Function' },
      num('tapse', 'TAPSE: >=17 mm normal, <17 mm abnormal.'), sel('tapseCat', O.tapseCat, 'TAPSE category', true),
      num('rvWall'), sel('rvWallCat', O.rvWallCat, 'Wall category', true),
      num('rvS', "RV S': >=10 cm/s normal, <10 cm/s abnormal."), sel('sCat', O.sCat, "S' category", true)
    ] },
    { title: 'IVC', items: [
      num('ivcMax'), num('ivcMin'),
      { t: 'chk', k: 'noSniff', label: 'Unable to sniff (quiet respiration, 20% cut-off)' },
      { t: 'chk', k: 'ppv', label: 'Positive pressure ventilation (collapse not used)' },
      { t: 'chk', k: 'hvCongest', label: 'Dilated hepatic veins with spontaneous contrast / flow reflux (IVC > 2.5 cm: RAP 20)' },
      { t: 'calc', k: 'ivc' },
      Object.assign(sel('ivcCat', O.ivcCat, 'IVC / RAP', true), { hint: 'ASE 2025. Indeterminate = normal IVC without collapse, or dilated IVC with collapse: secondary indices present = 15, absent = 3, unclear = 8. Ventilated: IVC <= 2.1 cm suggests RAP < 10.' }),
      num('tvEprime'), num('hvSD'),
      { t: 'chk', k: 'rvRestrictive', label: 'Restrictive RV filling (very high TV E, small/absent A, E/A > 2, DecT < 120 ms, minimal respiratory variation)' },
      { t: 'chk', k: 'iasBulge', label: 'Interatrial septum bulging into LA throughout cycle' },
      { t: 'calc', k: 'rapSec' }
    ] },
    { title: 'Lungs', items: [
      { t: 'ssel', k: 'pleuralR', opts: O.pleuralSize, label: 'Pleural effusion, right', noBlank: true },
      { t: 'ssel', k: 'pleuralL', opts: O.pleuralSize, label: 'Pleural effusion, left', noBlank: true },
      { t: 'txt', k: 'pleuralText', label: 'Pleural free text' },
      { t: 'ssel', k: 'blines', opts: O.side, label: 'B-lines (anterior)', noBlank: true },
      { t: 'ssel', k: 'sliding', opts: O.sliding, label: 'Lung sliding', noBlank: true }
    ] },
    { title: 'Mitral Valve', items: [
      num('mvDecT'),
      { t: 'chk', k: 'mac', label: 'Mitral annular calcification present' },
      { t: 'ssel', k: 'mr', opts: O.mr, label: 'Regurgitation', noBlank: true },
      num('mvVTI', 'VTImitral/VTIlvot > 1.4 = severe MR.'), { t: 'calc', k: 'mr' },
      { t: 'ssel', k: 'ms', opts: O.ms, label: 'Stenosis', noBlank: true }, num('mvPHT'),
      num('mvMeanPG', 'MS by mean PG (EAE/ASE): < 5 mild, 5-10 moderate, > 10 severe. Flow and HR dependent; MVA is the primary criterion.'),
      sel('msCat', O.msCat, 'MS by mean PG', true)
    ] },
    { title: 'Aortic Valve', items: [
      { t: 'chk', k: 'avBio', label: 'Bioprosthetic aortic valve', excl: 'avMech' },
      { t: 'chk', k: 'avMech', label: 'Mechanical aortic valve', excl: 'avBio' },
      { t: 'ssel', k: 'ar', opts: O.ar, label: 'Regurgitation', noBlank: true },
      num('arPHT', 'AR by PHT: > 500 ms mild, 200-500 ms moderate, < 200 ms severe.'),
      sel('arCat', O.arCat, 'AR by PHT', true),
      { t: 'ssel', k: 'as', opts: O.as, label: 'Stenosis', noBlank: true },
      num('avVmax'), num('avMeanPG'), num('avVTI'), num('avDI'), { t: 'calc', k: 'as' },
      Object.assign(sel('asCat', O.asCat, 'AS severity', true), { hint: 'ASE/EACVI 2017. Mild: Vpeak 2.6-2.9 m/s, mean PG < 20, DI > 0.50. Moderate: 3.0-3.9, 20-39, 0.25-0.50. Severe: >= 4.0, >= 40, < 0.25. Vpeak <= 2.5 = no significant AS. Auto uses the most severe parameter.' })
    ] },
    { title: 'Tricuspid Valve', items: [
      { t: 'ssel', k: 'tr', opts: O.tr, label: 'Regurgitation', noBlank: true },
      num('trVmax'), num('trPG'), { t: 'calc', k: 'tr' }, sel('spapCat', O.spapCat, 'sPAP category', true),
      num('tvE', 'Tricuspid E-wave > 100 cm/s = severe TR.')
    ] },
    { title: 'Pulmonic Valve', items: [
      { t: 'ssel', k: 'pr', opts: O.pr, label: 'Regurgitation', noBlank: true },
      num('rvotVTI')
    ] },
    { title: 'Atria', items: [
      { t: 'ssel', k: 'la', opts: O.la, label: 'LA', noBlank: true },
      { t: 'laChk', label: 'LAVI > 34 mL/m2 (visual)' },
      { t: 'ssel', k: 'ra', opts: O.ra, label: 'RA', noBlank: true }
    ] },
    { title: 'Summary', items: [
      { t: 'area', k: 'summary', label: 'Summary lines (one per line, placed first)' },
      { t: 'area', k: 'extra', label: 'Additional line (placed last)' }
    ] }
  ];

  // ---------- render ----------
  const formCol = document.getElementById('formCol');
  const el = (tag, attrs, kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const a in attrs) { if (a === 'text') e.textContent = attrs[a]; else if (a === 'cls') e.className = attrs[a]; else e.setAttribute(a, attrs[a]); }
    (kids || []).forEach(k => k && e.appendChild(k));
    return e;
  };
  const refs = []; // {item, node, update()}

  function row(label, ctrl, full) {
    return el('div', { cls: 'row' + (full ? ' full' : '') }, [label ? el('label', { text: label }) : null, ctrl]);
  }

  function build() {
    formCol.innerHTML = '';
    refs.length = 0;
    for (const sec of SPEC) {
      const fs = el('fieldset', null, [el('legend', { text: sec.title })]);
      for (const it of sec.items) {
        const node = makeItem(it);
        if (node && it.hint) node.el.appendChild(el('div', { cls: 'hint rowHint', text: it.hint }));
        if (node) fs.appendChild(node.el);
        if (node) refs.push(Object.assign({ it }, node));
      }
      formCol.appendChild(fs);
    }
  }

  function makeItem(it) {
    switch (it.t) {
      case 'num': {
        const f = F[it.k];
        const inp = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off' });
        const src = el('span', { cls: 'src' });
        inp.addEventListener('input', () => {
          const t = inp.value.trim().replace(',', '.');
          if (t === '') { delete S.v[it.k]; delete S.src[it.k]; }
          else if (!isNaN(Number(t))) { S.v[it.k] = Number(t); S.src[it.k] = 'manual'; }
          changed(false);
        });
        const r = row(f.label, el('div', { cls: 'num' }, [inp, el('span', { cls: 'unit', text: f.unit }), src]));
        return { el: r, update(full, ctx) {
          if (full || document.activeElement !== inp) inp.value = S.v[it.k] == null ? '' : String(S.v[it.k]);
          const calc = S.v[it.k] == null && ctx && ctx.d[it.k] != null ? Number(ctx.d[it.k]).toFixed(f.dp) : '';
          inp.placeholder = calc;
          const sr = calc ? 'calc' : S.src[it.k];
          inp.classList.toggle('ocr', sr === 'ocr' || sr === 'ocr?');
          inp.classList.toggle('assumed', sr === 'ocr?');
          src.textContent = sr === 'ocr' ? 'OCR' : sr === 'ocr?' ? 'OCR, unit guessed' : sr === 'calc' ? 'calculated' : '';
        } };
      }
      case 'sel': case 'gradeSel': {
        const s = el('select');
        s.addEventListener('change', () => { if (s.value) S.sel[it.k] = s.value; else delete S.sel[it.k]; changed(false); });
        return { el: row(it.label, s), update(full, ctx) {
          const opts = it.t === 'gradeSel' ? ctx.a._dia.opts : it.opts;
          const auto = it.k === 'grade' ? ctx.a.grade : ctx.a[it.k];
          const cur = S.sel[it.k] || '';
          s.innerHTML = '';
          s.appendChild(el('option', { value: '', text: auto ? 'Auto: ' + auto : 'Auto: (not enough data)' }));
          opts.forEach(o => s.appendChild(el('option', { value: o, text: o })));
          if (cur && opts.indexOf(cur) < 0) { s.appendChild(el('option', { value: cur, text: cur })); }
          s.value = cur;
        } };
      }
      case 'ssel': {
        const s = el('select');
        if (!it.noBlank) s.appendChild(el('option', { value: '', text: '(omit)' }));
        it.opts.forEach(o => s.appendChild(el('option', { value: o, text: o })));
        s.addEventListener('change', () => { S[it.k] = s.value; changed(true); });
        const r = row(it.label, s);
        return { el: r, update() { s.value = S[it.k] || ''; r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'radio': {
        const box = el('div', { cls: 'chips' });
        const name = 'r_' + it.k;
        const inputs = it.opts.map(o => {
          const i = el('input', { type: 'radio', name, value: o });
          i.addEventListener('change', () => { S[it.k] = o; changed(true); });
          box.appendChild(el('label', null, [i, document.createTextNode(o)]));
          return i;
        });
        return { el: row(it.label, box), update() { inputs.forEach(i => { i.checked = S[it.k] === i.value; }); } };
      }
      case 'multi': {
        const box = el('div', { cls: 'chips' });
        const inputs = it.opts.map(o => {
          const i = el('input', { type: 'checkbox', value: o });
          i.addEventListener('change', () => {
            const set = new Set(S[it.k] || []);
            if (i.checked) set.add(o); else set.delete(o);
            S[it.k] = it.opts.filter(x => set.has(x)); changed(false);
          });
          box.appendChild(el('label', null, [i, document.createTextNode(o)]));
          return i;
        });
        const r = row(it.label, box);
        return { el: r, update() { inputs.forEach(i => { i.checked = (S[it.k] || []).indexOf(i.value) >= 0; }); r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'chk': {
        const i = el('input', { type: 'checkbox' });
        i.addEventListener('change', () => { S[it.k] = i.checked; if (i.checked && it.excl) S[it.excl] = false; changed(!!it.excl); });
        return { el: row(null, el('label', { cls: 'chips' }, [el('label', null, [i, document.createTextNode(it.label)])]), true), update() { i.checked = !!S[it.k]; } };
      }
      case 'txt': case 'area': {
        const i = el(it.t === 'area' ? 'textarea' : 'input', it.t === 'area' ? { rows: '3' } : { type: 'text' });
        if (it.t === 'area') i.style.width = '100%';
        i.addEventListener('input', () => { S[it.k] = i.value; changed(false); });
        const r = row(it.label, i, it.t === 'area');
        return { el: r, update(full) { if (full || document.activeElement !== i) i.value = S[it.k] || ''; r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'laChk': { // mirrors S.la: checked = 'LA dilated'
        const i = el('input', { type: 'checkbox' });
        i.addEventListener('change', () => { S.la = i.checked ? 'LA dilated' : 'No obvious LA dilation'; changed(true); });
        return { el: row(null, el('label', { cls: 'chips' }, [el('label', null, [i, document.createTextNode(it.label)])]), true), update() { i.checked = S.la === 'LA dilated'; } };
      }
      case 'calc': {
        const p = el('div', { cls: 'calc' });
        const r = row(null, p, true);
        return { el: r, update(full, ctx) { p.textContent = calcText(it.k, ctx); r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
    }
    return null;
  }

  function calcText(k, ctx) {
    const d = ctx.d; const f = (x, n) => (x == null ? '-' : Number(x).toFixed(n));
    if (k === 'co') return (d.mapCalc ? `MAP ${f(d.map, 0)} mmHg (from BP), ` : '') + `SV ${f(d.sv, 0)} mL, CO ${f(d.co, 1)} L/min, SVR ${f(d.svr, 0)}, Minute distance ${f(d.minDist, 1)} m/min (normal 9.7-20.5)` + (d.cvp == null && d.rap != null ? ` (CVP = RAP est ${d.rap})` : '');
    if (k === 'rapSec') {
      const p = [];
      if (d.tvEe != null) p.push(`Tricuspid E/e' ${f(d.tvEe, 1)}` + (d.tvEe > 6 ? ' (> 6, elevated RAP)' : ''));
      else if (d.tvEprime != null) p.push("Tricuspid E/e' needs TV E (Tricuspid section)");
      if (d.hvSD != null && d.hvSD < 1) p.push('HV S/D < 1, elevated RAP');
      if (d.ivcWhy) p.push('Basis: ' + d.ivcWhy);
      return p.join('; ');
    }
    if (k === 'tamp') return (d.ivcMax == null ? 'IVC: not measured' :
      `IVC: max ${f(d.ivcMax, 1)} cm, collapse ${f(d.ivcCI, 0)}%` + (d.ivcMax > 2.1 && d.ivcCI != null && d.ivcCI < 50 ? ' (plethoric)' : '')) +
      '; ' + (d.lvotVTI == null ? 'LVOT VTI: not measured' : `LVOT VTI ${f(d.lvotVTI, 1)} cm` + (d.lvotVTI < 18 ? ' (low)' : ''));
    if (k === 'ivc') return `Collapsibility ${f(d.ivcCI, 0)}%, RAP est ${d.rap == null ? '-' : d.rap} mmHg`;
    if (k === 'tr') return `TR PG ${f(d.trGrad, 0)} mmHg, sPAP ${f(d.spap, 0)} mmHg`;
    if (k === 'as') return `DI ${f(d.avDI, 2)}` + (d.avDIcalc ? ' (LVOT VTI / AV VTI)' : d.avDI == null && d.avVTI != null && !d.lvotVTI ? ' (enter LVOT VTI)' : '');
    if (k === 'mr') return `VTImitral/VTIlvot ${f(d.mrRatio, 2)}` + (d.mvVTI != null && !d.lvotVTI ? ' (enter LVOT VTI)' : '');
    if (k === 'dia') return ctx.a._dia.lines.join(' ');
    return '';
  }

  // ---------- state changes ----------
  const noteBox = document.getElementById('note');
  function changed(full) {
    save(LS_STUDY, S);
    refresh(full);
  }
  function refresh(full) {
    const d = C.compute(S); const a = C.autos(S, d);
    const ctx = { d, a };
    refs.forEach(r => r.update(full, ctx));
    noteBox.value = C.buildNote(S);
    document.getElementById('guideline').value = S.guideline || '2016';
  }
  document.getElementById('guideline').addEventListener('change', e => {
    S.guideline = e.target.value; delete S.sel.grade; changed(true);
  });

  // ---------- toast ----------
  let toastT;
  function toast(msg, ms) {
    const t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms || 3500);
  }

  // ---------- OCR bridge (Android) ----------
  window.EchoBridge = {
    onOcr(page) {
      try {
        const r = C.parseOcr([page]);
        const keys = Object.keys(r.values);
        keys.forEach(k => { S.v[k] = r.values[k].v; S.src[k] = r.values[k].assumed ? 'ocr?' : 'ocr'; });
        changed(true);
        showUnmatched(r.unmatched);
        toast(keys.length ? `Found ${keys.length}: ` + keys.map(k => F[k].label).join(', ') : 'No known measurements found on this photo.', 5000);
      } catch (e) { toast('Parse error: ' + e.message); }
    },
    onError(msg) { toast('OCR error: ' + msg); },
    onCancel() { }
  };
  let unmatchedAll = [];
  function showUnmatched(list) {
    unmatchedAll = Array.from(new Set(unmatchedAll.concat(list || [])));
    const box = document.getElementById('unmatchedBox'); const ul = document.getElementById('unmatched');
    ul.innerHTML = ''; unmatchedAll.forEach(t => ul.appendChild(el('li', { text: t })));
    box.hidden = unmatchedAll.length === 0;
  }
  document.getElementById('btnCam').addEventListener('click', () => window.Android && window.Android.capture());
  document.getElementById('btnPick').addEventListener('click', () => window.Android && window.Android.pick());

  // ---------- copy ----------
  document.getElementById('btnCopy').addEventListener('click', async () => {
    const text = noteBox.value;
    try {
      if (isNative) window.Android.copy(text);
      else if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else { noteBox.select(); document.execCommand('copy'); }
      toast('Note copied');
    } catch (e) { noteBox.select(); document.execCommand('copy'); toast('Note copied'); }
  });

  // ---------- crypto ----------
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = buf => { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function keyFrom(pass, salt, iter) {
    const base = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function encryptObj(obj, pass) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 310000;
    const key = await keyFrom(pass, salt, iter);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(obj)));
    return { v: 1, kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  }
  async function decryptObj(box, pass) {
    const key = await keyFrom(pass, unb64(box.salt), box.iter);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.ct));
    return JSON.parse(dec.decode(pt));
  }

  // ---------- GitHub post / load ----------
  const apiUrl = () => `https://api.github.com/repos/${encodeURIComponent(CFG.owner)}/${encodeURIComponent(CFG.repo)}/contents/data/${encodeURIComponent(CFG.slot || 'latest')}.enc.json`;

  document.getElementById('btnPost').addEventListener('click', async () => {
    if (!CFG.pass) return toast('Set a passphrase in Settings first.');
    if (!CFG.token) return toast('Set a GitHub token in Settings to post.');
    const btn = document.getElementById('btnPost'); btn.disabled = true;
    try {
      const boxed = await encryptObj({ study: S, note: noteBox.value, postedAt: new Date().toISOString(), app: VERSION }, CFG.pass);
      const h = { Authorization: 'Bearer ' + CFG.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      let sha;
      const g = await fetch(apiUrl() + '?ref=' + encodeURIComponent(CFG.branch), { headers: h, cache: 'no-store' });
      if (g.ok) sha = (await g.json()).sha; else if (g.status !== 404) throw new Error('GitHub ' + g.status);
      const body = { message: 'update ' + (CFG.slot || 'latest'), content: btoa(JSON.stringify(boxed)), branch: CFG.branch };
      if (sha) body.sha = sha;
      const p = await fetch(apiUrl(), { method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, h), body: JSON.stringify(body) });
      if (!p.ok) throw new Error('GitHub ' + p.status + ' ' + (await p.text()).slice(0, 120));
      toast('Posted. Open the viewer on your PC and tap Load latest.');
    } catch (e) { toast('Post failed: ' + e.message, 6000); }
    btn.disabled = false;
  });

  document.getElementById('btnLoad').addEventListener('click', async () => {
    if (!CFG.pass) return toast('Set the passphrase in Settings first.');
    const btn = document.getElementById('btnLoad'); btn.disabled = true;
    try {
      const h = { Accept: 'application/vnd.github.raw+json' };
      if (CFG.token) h.Authorization = 'Bearer ' + CFG.token;
      let r = await fetch(apiUrl() + '?ref=' + encodeURIComponent(CFG.branch) + '&t=' + Date.now(), { headers: h, cache: 'no-store' });
      if (r.status === 403 || r.status === 429) {
        r = await fetch(`https://raw.githubusercontent.com/${CFG.owner}/${CFG.repo}/${CFG.branch}/data/${CFG.slot || 'latest'}.enc.json?t=${Date.now()}`, { cache: 'no-store' });
      }
      if (r.status === 404) throw new Error('nothing posted yet for slot "' + CFG.slot + '"');
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const boxed = await r.json();
      let obj;
      try { obj = await decryptObj(boxed, CFG.pass); } catch (e) { throw new Error('wrong passphrase'); }
      S = Object.assign(C.newStudy(), obj.study);
      changed(true);
      const when = new Date(obj.postedAt);
      toast('Loaded study posted ' + when.toLocaleString());
    } catch (e) { toast('Load failed: ' + e.message, 6000); }
    btn.disabled = false;
  });

  // ---------- settings ----------
  const cfgMap = { cfgPass: 'pass', cfgToken: 'token', cfgSlot: 'slot', cfgOwner: 'owner', cfgRepo: 'repo', cfgBranch: 'branch' };
  for (const id in cfgMap) document.getElementById(id).value = CFG[cfgMap[id]] || '';
  document.getElementById('btnSaveCfg').addEventListener('click', () => {
    for (const id in cfgMap) CFG[cfgMap[id]] = document.getElementById(id).value.trim();
    save(LS_CFG, CFG); toast('Settings saved on this device');
  });
  function newStudyClick() {
    if (!confirmNew()) return;
    const keepGuideline = S.guideline;
    S = C.newStudy(); S.guideline = keepGuideline; unmatchedAll = []; showUnmatched([]);
    changed(true); toast('New study');
  }
  document.getElementById('btnNew').addEventListener('click', newStudyClick);
  document.getElementById('btnClear').addEventListener('click', newStudyClick);
  let armed = 0;
  function confirmNew() { // two taps instead of confirm(); dialogs are unreliable in WebView
    const now = Date.now();
    if (now - armed < 3000) { armed = 0; return true; }
    armed = now; toast('Tap again to clear'); return false;
  }

  build();
  refresh(true);

  // Report a crash or interrupted step from the previous session (Android only).
  try {
    const crash = isNative && window.Android.lastCrash ? window.Android.lastCrash() : '';
    if (crash) {
      const box = document.getElementById('crashBox');
      document.getElementById('crashText').value = crash;
      box.hidden = false;
      document.getElementById('btnCrashCopy').addEventListener('click', () => { window.Android.copy(crash); toast('Crash report copied'); });
      document.getElementById('btnCrashClose').addEventListener('click', () => { box.hidden = true; });
    }
  } catch (e) { /* ignore */ }
})();
