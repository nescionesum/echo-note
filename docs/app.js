/* Echo Note UI. Runs in the Android WebView (window.Android present) and on GitHub Pages. */
(function () {
  'use strict';
  const C = window.EchoCore;
  const F = C.FIELDS, O = C.OPT;
  const VERSION = '1.2';
  const LS_STUDY = 'echonote.study.v1', LS_CFG = 'echonote.cfg.v1', LS_UI = 'echonote.ui.v1';
  const A = window.Android || null;
  const isNative = !!A;
  const $ = id => document.getElementById(id);
  document.body.classList.toggle('isNative', isNative);
  $('mode').textContent = isNative ? '(phone app)' : '(viewer)';
  $('ver').textContent = VERSION;

  const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };

  let S = Object.assign(C.newStudy(), load(LS_STUDY) || {});
  let CFG = Object.assign({ owner: 'nescionesum', repo: 'echo-note', branch: 'data', slot: 'latest', token: '', pass: '' }, load(LS_CFG) || {});
  const UI = Object.assign({ open: {}, tab: 'form', noteMode: 'preview', status: { kind: 'new', t: 0 } }, load(LS_UI) || {});
  const saveUI = () => save(LS_UI, UI);
  const haptic = () => { try { if (A && A.haptic) A.haptic(); } catch (e) { /* ignore */ } };

  // ---------- form spec ----------
  const num = (k, hint) => ({ t: 'num', k, hint });
  const pair = (a, b) => ({ t: 'pair', a, b });
  const sel = (k, opts, label, auto) => ({ t: 'sel', k, opts, label, auto });
  const SPEC = [
    { id: 'study', title: 'Study', items: [
      { t: 'chk', k: 'resident', label: 'Performed with resident' },
      { t: 'radio', k: 'quality', opts: O.quality, label: 'Image quality' },
      { t: 'multi', k: 'difficult', opts: O.difficult, label: 'Technically difficult' },
      { t: 'txt', k: 'difficultOther', label: 'Other difficulty' },
      { t: 'multi', k: 'views', opts: O.views, label: 'Views' },
      { t: 'chk', k: 'purpose', label: 'Purpose line (r/o obvious pathology requiring emergent intervention)' },
      { t: 'chk', k: 'eduImages', label: 'Other images for education' }
    ] },
    { id: 'peri', title: 'Pericardium', short: 'Peri', items: [
      { t: 'radio', k: 'effusion', opts: O.effusion, label: 'Effusion' },
      { t: 'chk', k: 'physioEff', label: 'Physiologic pericardial fluid (trivial, anechoic)', when: s => s.effusion !== 'Present' },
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
    { id: 'lv', title: 'LV', items: [
      { t: 'ssel', k: 'lvFunction', opts: O.lvFunction, label: 'Function (gross)' },
      pair(num('lvotVTI'), num('lvotD')), sel('vtiCat', O.vtiCat, 'VTI category', true),
      pair(num('hr'), num('cvp')), pair(num('sbp'), num('dbp')), num('map'),
      { t: 'calc', k: 'co' },
      sel('svrCat', O.svrCat, 'SVR category', true),
      num('epss'), sel('epssCat', O.epssCat, 'EPSS category', true),
      { t: 'radio', k: 'sex', opts: O.sex, label: 'Sex (for MAPSE)' },
      num('mapse', 'MAPSE: <8 mm definitely abnormal; >=12 mm (female) or >=14 mm (male) definitely normal; between = borderline.'),
      sel('mapseCat', O.mapseCat, 'MAPSE category', true)
    ] },
    { id: 'dia', title: 'Diastology', short: 'Diastolic', items: [
      pair(num('mvE'), num('mvA')), pair(num('mvEA'), num('mvDecT', 'E-wave deceleration time. Same value as in the Mitral Valve section. MV pressure half-time = 0.29 x DecT, used for MVA = 220 / PHT when MS is present.')), pair(num('ePrimeLat'), num('ePrimeSep')),
      pair(num('EeLat'), num('EeSep')), num('EeAvg'),
      { t: 'chk', k: 'myoDisease', label: 'Reduced EF, RWMA or concentric LVH (2016: skip Algorithm #1)' },
      num('lavi'), { t: 'laChk', label: 'LAVI > 34 mL/m2 (visual; same as LA dilated in Atria)' }, pair(num('lars'), num('pvSD')), num('ivrt'),
      { t: 'calc', k: 'dia' },
      { t: 'gradeSel', k: 'grade', label: 'Grade' }
    ] },
    { id: 'rv', title: 'RV', items: [
      { t: 'ssel', k: 'rvFunction', opts: O.rvFunction, label: 'Function' },
      { t: 'ssel', k: 'rvDil', opts: O.rvDil, label: 'Dilation (visual)' },
      num('tapse', 'TAPSE: >=17 mm normal, <17 mm abnormal.'), sel('tapseCat', O.tapseCat, 'TAPSE category', true),
      num('rvWall'), sel('rvWallCat', O.rvWallCat, 'Wall category', true),
      num('rvS', "RV S': >=10 cm/s normal, <10 cm/s abnormal."), sel('sCat', O.sCat, "S' category", true)
    ] },
    { id: 'ivc', title: 'IVC', items: [
      pair(num('ivcMax'), num('ivcMin')),
      { t: 'chk', k: 'noSniff', label: 'Unable to sniff (quiet respiration, 20% cut-off)' },
      { t: 'chk', k: 'ppv', label: 'Positive pressure ventilation (collapse not used)' },
      { t: 'chk', k: 'hvCongest', label: 'Dilated hepatic veins with spontaneous contrast / flow reflux (IVC > 2.5 cm: RAP 20)' },
      { t: 'calc', k: 'ivc' },
      Object.assign(sel('ivcCat', O.ivcCat, 'IVC / RAP', true), { hint: 'ASE 2025. Indeterminate = normal IVC without collapse, or dilated IVC with collapse: secondary indices present = 15, absent = 3, unclear = 8. Ventilated: IVC <= 2.1 cm suggests RAP < 10.' }),
      pair(num('tvEprime'), num('hvSD')),
      { t: 'chk', k: 'rvRestrictive', label: 'Restrictive RV filling (very high TV E, small/absent A, E/A > 2, DecT < 120 ms, minimal respiratory variation)' },
      { t: 'chk', k: 'iasBulge', label: 'Interatrial septum bulging into LA throughout cycle' },
      { t: 'calc', k: 'rapSec' }
    ] },
    { id: 'lung', title: 'Lungs', items: [
      { t: 'ssel', k: 'pleuralR', opts: O.pleuralSize, label: 'Pleural effusion, right', noBlank: true },
      { t: 'ssel', k: 'pleuralL', opts: O.pleuralSize, label: 'Pleural effusion, left', noBlank: true },
      { t: 'txt', k: 'pleuralText', label: 'Pleural free text' },
      { t: 'ssel', k: 'blines', opts: O.side, label: 'B-lines (anterior)', noBlank: true },
      { t: 'ssel', k: 'sliding', opts: O.sliding, label: 'Lung sliding', noBlank: true }
    ] },
    { id: 'mv', title: 'Mitral Valve', short: 'MV', items: [
      { t: 'chk', k: 'mac', label: 'Mitral annular calcification present' },
      { t: 'ssel', k: 'mr', opts: O.mr, label: 'Regurgitation', noBlank: true },
      num('mvVTI', 'VTImitral/VTIlvot > 1.4 = severe MR.'), { t: 'calc', k: 'mr' },
      { t: 'ssel', k: 'ms', opts: O.ms, label: 'Stenosis', noBlank: true }, pair(num('mvDecT', 'Same value as E-wave DecT in Diastology. PHT = 0.29 x DecT when PHT is not measured.'), num('mvPHT', 'MVA = 220 / PHT (Hatle). PHT = 0.29 x DecT. Less reliable with significant AR, after balloon valvotomy, abnormal LV compliance or tachycardia. MVA > 1.5 cm2 mild, 1.0-1.5 moderate, < 1.0 severe MS.')),
      { t: 'calc', k: 'mva' }, num('mvMeanPG', 'MS by mean PG (EAE/ASE): < 5 mild, 5-10 moderate, > 10 severe. Flow and HR dependent; MVA is the primary criterion.'),
      sel('msCat', O.msCat, 'MS by mean PG', true)
    ] },
    { id: 'av', title: 'Aortic Valve', short: 'AV', items: [
      { t: 'chk', k: 'avBio', label: 'Bioprosthetic aortic valve', excl: 'avMech' },
      { t: 'chk', k: 'avMech', label: 'Mechanical aortic valve', excl: 'avBio' },
      { t: 'ssel', k: 'ar', opts: O.ar, label: 'Regurgitation', noBlank: true },
      num('arPHT', 'AR by PHT: > 500 ms mild, 200-500 ms moderate, < 200 ms severe.'),
      sel('arCat', O.arCat, 'AR by PHT', true),
      { t: 'ssel', k: 'as', opts: O.as, label: 'Stenosis', noBlank: true },
      pair(num('lvotVTI', 'Same value as LVOT VTI in the LV section.'), num('avVTI')),
      pair(num('lvotVmax'), num('avVmax')),
      pair(num('avMeanPG'), num('avDI', 'DI = LVOT VTI / AV VTI (preferred). If either VTI is missing, LVOT Vmax / AV Vmax is used. Enter a value here to override.')),
      { t: 'calc', k: 'as' },
      Object.assign(sel('asCat', O.asCat, 'AS severity', true), { hint: 'ASE/EACVI 2017. Mild: Vpeak 2.6-2.9 m/s, mean PG < 20, DI > 0.50. Moderate: 3.0-3.9, 20-39, 0.25-0.50. Severe: >= 4.0, >= 40, < 0.25. Vpeak <= 2.5 = no significant AS. Auto uses the most severe parameter.' })
    ] },
    { id: 'aoroot', title: 'Aortic Root', short: 'Ao root', items: [
      { t: 'chk', k: 'aoRootNl', label: 'No obvious aortic root dilation (visual)', excl: 'aoRootDil' },
      { t: 'chk', k: 'aoRootDil', label: 'Aortic root dilated (visual)', excl: 'aoRootNl' },
      num('aoRoot', 'Measured at the sinuses of Valsalva, PLAX, end-diastole, leading edge to leading edge. > 4.0 cm is treated as dilated (common POCUS cut-off). Normal size depends on sex, age and body size: ASE 2015 reference means are about 3.4 +/- 0.3 cm (men) and 3.0 +/- 0.3 cm (women). A measurement overrides the checkboxes in the note.')
    ] },
    { id: 'tv', title: 'Tricuspid Valve', short: 'TV', items: [
      { t: 'ssel', k: 'tr', opts: O.tr, label: 'Regurgitation', noBlank: true },
      pair(num('trVmax'), num('trPG')), { t: 'calc', k: 'tr' }, sel('spapCat', O.spapCat, 'sPAP category', true),
      num('tvE', 'Tricuspid E-wave > 100 cm/s = severe TR.')
    ] },
    { id: 'pv', title: 'Pulmonic Valve', short: 'PV', items: [
      { t: 'ssel', k: 'pr', opts: O.pr, label: 'Regurgitation', noBlank: true },
      num('rvotVTI'),
      num('prVmax', 'mPAP = 4 x (PR peak velocity)^2 + RAP. Peak is the early-diastolic maximum of the PR jet (CW).'),
      Object.assign(num('prEDV', 'dPAP (PADP) = 4 x (PR end-diastolic velocity)^2 + RAP. Measure at end of diastole, just before the next QRS.'),
          { img: 'img/pr-doppler.webp', caption: 'CW Doppler of PR. Green arrow: end-diastolic velocity (dPAP). Red arrow: peak velocity (mPAP).' }),
      { t: 'calc', k: 'pap', label: 'PA pressures', hint: 'mPAP from PR peak velocity when measured; otherwise 0.61 x sPAP + 2 (Chemla), which correlates closely with right heart catheterization. dPAP from PR end-diastolic velocity when measured; otherwise (3 x mPAP - sPAP) / 2, from mPAP = 1/3 sPAP + 2/3 dPAP. mPAP > 20 mmHg flagged (2022 ESC/ERS hemodynamic definition of PH).' }
    ] },
    { id: 'atria', title: 'Atria', items: [
      { t: 'ssel', k: 'la', opts: O.la, label: 'LA', noBlank: true },
      { t: 'laChk', label: 'LAVI > 34 mL/m2 (visual)' },
      { t: 'ssel', k: 'ra', opts: O.ra, label: 'RA', noBlank: true }
    ] },
    { id: 'sum', title: 'Summary', items: [
      { t: 'area', k: 'summary', label: 'Summary lines (one per line, placed first)' },
      { t: 'area', k: 'extra', label: 'Additional line (placed last)' }
    ] }
  ];

  // ---------- abnormal-value flags (match the auto-selection thresholds) ----------
  const lo = c => v => (v < c ? 'low' : null), hi = c => v => (v > c ? 'high' : null);
  const ABN = {
    lvotVTI: lo(18), epss: hi(7), mapse: lo(8), tapse: lo(17), rvS: lo(10), rvWall: hi(5), ivcMax: hi(2.1),
    trVmax: hi(2.8), EeLat: hi(13), EeSep: hi(15), EeAvg: hi(14), mvEA: v => (v >= 2 ? 'high' : null), lavi: hi(34),
    lars: v => (v <= 18 ? 'low' : null), pvSD: v => (v <= 0.67 ? 'low' : null), hvSD: lo(1), tvE: hi(100),
    aoRoot: hi(4.0), avVmax: hi(2.5), avMeanPG: v => (v >= 20 ? 'high' : null), avDI: v => (v <= 0.5 ? 'low' : null),
    mvMeanPG: v => (v >= 5 ? 'high' : null), arPHT: lo(500), map: lo(65), hr: v => (v > 100 ? 'high' : v < 60 ? 'low' : null),
    ePrimeSep: v => (S.guideline === '2025' ? (v <= 6 ? 'low' : null) : (v < 7 ? 'low' : null)),
    ePrimeLat: v => (S.guideline === '2025' ? (v <= 7 ? 'low' : null) : (v < 10 ? 'low' : null))
  };
  const flagOf = (k, v) => (v == null || !ABN[k] ? null : ABN[k](Number(v)));

  // Option text: GOOD/POOR -> Good/Poor on screen; the stored value (and note text) is unchanged.
  const disp = o => (/^[A-Z]{2,}$/.test(o) ? o[0] + o.slice(1).toLowerCase() : o);

  // ---------- render helpers ----------
  const el = (tag, attrs, kids) => {
    const e = document.createElement(tag);
    if (attrs) for (const a in attrs) {
      if (a === 'text') e.textContent = attrs[a]; else if (a === 'cls') e.className = attrs[a];
      else if (a === 'html') e.innerHTML = attrs[a]; else e.setAttribute(a, attrs[a]);
    }
    (kids || []).forEach(k => k && e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k));
    return e;
  };
  const CHEV = '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>';
  const refs = []; // {it, el, update(full, ctx)}
  const secs = []; // {sec, card, badge, chip}

  function row(label, ctrl, full, hint, img, caption) {
    const lab = label ? el('div', { cls: 'lab' }, [label]) : null;
    const r = el('div', { cls: 'row' + (full || !label ? ' full' : '') }, [lab, ctrl]);
    if (hint) {
      const h = el('div', { cls: 'rowHint' }, [el('div', { text: hint }), img ? el('figure', { cls: 'hintFig' }, [
        el('img', { src: img, alt: caption || '', loading: 'lazy' }), caption ? el('figcaption', { text: caption }) : null]) : null]);
      h.hidden = true;
      const b = el('button', { type: 'button', cls: 'info', 'aria-label': 'Info', title: 'Show guidance', text: 'i' });
      b.addEventListener('click', () => { h.hidden = !h.hidden; });
      if (lab) lab.appendChild(b); else r.insertBefore(el('div', { cls: 'lab' }, [b]), r.firstChild);
      r.appendChild(h);
    }
    return r;
  }
  const chipChk = (text, input) => el('div', { cls: 'chips' }, [el('label', null, [input, text])]);

  function build() {
    const body = $('formBody'); body.innerHTML = ''; refs.length = 0; secs.length = 0;
    const idx = $('index'); idx.innerHTML = '';
    for (const sec of SPEC) {
      const badge = el('span', { cls: 'badge' });
      const head = el('button', { type: 'button', cls: 'secHead', 'aria-expanded': 'false' },
        [el('span', { cls: 'secTitle', text: sec.title }), el('span', { cls: 'secRight' }, [badge, el('span', { html: CHEV })])]);
      const bodyEl = el('div', { cls: 'secBody' });
      const card = el('section', { cls: 'card sec', id: 'sec-' + sec.id }, [head, bodyEl]);
      head.addEventListener('click', () => { UI.open[sec.id] = !card.classList.contains('open'); saveUI(); refresh(false); });
      for (const it of sec.items) {
        const node = makeItem(it);
        if (!node) continue;
        bodyEl.appendChild(node.el);
        refs.push(Object.assign({ it }, node));
      }
      body.appendChild(card);
      const chip = el('button', { type: 'button', text: sec.short || sec.title });
      chip.addEventListener('click', () => {
        UI.open[sec.id] = true; saveUI(); refresh(false);
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
      idx.appendChild(chip);
      secs.push({ sec, card, head, badge, chip });
    }
    idx.appendChild(el('span', { cls: 'sp' }));
    const all = el('button', { type: 'button', text: 'Expand all' });
    all.addEventListener('click', () => {
      const anyClosed = secs.some(x => !x.card.classList.contains('open'));
      secs.forEach(x => { UI.open[x.sec.id] = anyClosed; }); saveUI(); refresh(false);
    });
    idx.appendChild(all);
    secs.all = all;
  }

  function makeItem(it) {
    switch (it.t) {
      case 'pair': {
        const a = makeItem(it.a), b = makeItem(it.b);
        return { el: el('div', { cls: 'pair' }, [a.el, b.el]), update(full, ctx) { a.update(full, ctx); b.update(full, ctx); }, keys: [it.a.k, it.b.k] };
      }
      case 'num': {
        const f = F[it.k];
        const inp = el('input', { type: 'text', inputmode: 'decimal', autocomplete: 'off', 'aria-label': f.label });
        const box = el('div', { cls: 'numBox' + (f.unit ? ' hasUnit' : '') }, [inp, f.unit ? el('span', { cls: 'unit', text: f.unit }) : null]);
        const tag = el('span', { cls: 'tag' }); const flag = el('span', { cls: 'tag abn' });
        inp.addEventListener('input', () => {
          const t = inp.value.trim().replace(',', '.');
          if (t === '') { delete S.v[it.k]; delete S.src[it.k]; }
          else if (!isNaN(Number(t))) { S.v[it.k] = Number(t); S.src[it.k] = 'manual'; }
          changed(false);
        });
        const label = f.label.replace(/\s*\(blank = [^)]*\)/, '');
        const blankNote = (f.label.match(/\(blank = ([^)]*)\)/) || [])[1];
        const r = row(label, el('div', { cls: 'numWrap' }, [box, tag, flag]), false, it.hint, it.img, it.caption);
        if (blankNote) inp.title = 'Leave blank to use ' + blankNote;
        return { el: r, keys: [it.k], update(full, ctx) {
          if (full || document.activeElement !== inp) inp.value = S.v[it.k] == null ? '' : String(S.v[it.k]);
          const calc = S.v[it.k] == null && ctx.d[it.k] != null ? Number(ctx.d[it.k]).toFixed(f.dp) : '';
          inp.placeholder = calc || (blankNote ? 'auto' : '');
          const sr = calc ? 'calc' : S.src[it.k];
          inp.classList.toggle('ocr', sr === 'ocr' || sr === 'ocr?');
          inp.classList.toggle('assumed', sr === 'ocr?');
          tag.textContent = sr === 'ocr' ? 'OCR' : sr === 'ocr?' ? 'Unit guessed' : sr === 'calc' ? 'Calculated' : '';
          tag.className = 'tag' + (sr === 'ocr' ? ' ocr' : sr === 'ocr?' ? ' warn' : '');
          tag.hidden = !tag.textContent;
          const fl = flagOf(it.k, S.v[it.k] != null ? S.v[it.k] : ctx.d[it.k]);
          inp.classList.toggle('abn', !!fl);
          flag.textContent = fl === 'low' ? 'Low' : fl === 'high' ? 'High' : ''; flag.hidden = !fl;
        } };
      }
      case 'sel': case 'gradeSel': {
        const s = el('select', { 'aria-label': it.label });
        const note = el('div', { cls: 'autoNote' });
        s.addEventListener('change', () => { if (s.value) S.sel[it.k] = s.value; else delete S.sel[it.k]; changed(false); });
        const r = row(it.label, s, false, it.hint); r.appendChild(note);
        return { el: r, sel: it.k, update(full, ctx) {
          const opts = it.t === 'gradeSel' ? ctx.a._dia.opts : it.opts;
          const auto = it.k === 'grade' ? ctx.a.grade : ctx.a[it.k];
          const cur = S.sel[it.k] || '';
          s.innerHTML = '';
          s.appendChild(el('option', { value: '', text: auto ? 'Auto: ' + auto : 'Auto' }));
          opts.forEach(o => s.appendChild(el('option', { value: o, text: o })));
          if (cur && opts.indexOf(cur) < 0) s.appendChild(el('option', { value: cur, text: cur }));
          s.value = cur;
          note.innerHTML = '';
          if (!cur) note.appendChild(auto ? el('span', null, ['Auto from measurements']) : el('span', null, ['Auto: needs measurements']));
          else {
            note.appendChild(el('span', null, ['Manual override' + (auto && auto !== cur ? '; auto would be: ' : '')]));
            if (auto && auto !== cur) note.appendChild(el('b', { text: auto }));
            const back = el('a', { text: 'Use auto' });
            back.addEventListener('click', () => { delete S.sel[it.k]; changed(true); });
            note.appendChild(back);
          }
        } };
      }
      case 'ssel': {
        const s = el('select', { 'aria-label': it.label });
        if (!it.noBlank) s.appendChild(el('option', { value: '', text: '(omit)' }));
        it.opts.forEach(o => s.appendChild(el('option', { value: o, text: disp(o) })));
        s.addEventListener('change', () => { S[it.k] = s.value; changed(true); });
        const r = row(it.label, s, false, it.hint);
        return { el: r, update() { s.value = S[it.k] || ''; r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'radio': {
        const box = el('div', { cls: 'chips', role: 'radiogroup' });
        const name = 'r_' + it.k;
        const inputs = it.opts.map(o => {
          const i = el('input', { type: 'radio', name, value: o });
          i.addEventListener('change', () => { S[it.k] = o; changed(true); });
          box.appendChild(el('label', null, [i, disp(o)]));
          return i;
        });
        return { el: row(it.label, box, false, it.hint), update() { inputs.forEach(i => { i.checked = S[it.k] === i.value; }); } };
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
          box.appendChild(el('label', null, [i, disp(o)]));
          return i;
        });
        const r = row(it.label, box, false, it.hint);
        return { el: r, update() { inputs.forEach(i => { i.checked = (S[it.k] || []).indexOf(i.value) >= 0; }); r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'chk': {
        const i = el('input', { type: 'checkbox' });
        i.addEventListener('change', () => { S[it.k] = i.checked; if (i.checked && it.excl) S[it.excl] = false; changed(!!it.excl); });
        const r = row(null, chipChk(it.label, i), true, it.hint);
        return { el: r, update() { i.checked = !!S[it.k]; r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'txt': case 'area': {
        const i = el(it.t === 'area' ? 'textarea' : 'input', it.t === 'area' ? { rows: '3' } : { type: 'text' });
        i.addEventListener('input', () => { S[it.k] = i.value; changed(false); });
        const r = row(it.label, i, it.t === 'area', it.hint);
        return { el: r, update(full) { if (full || document.activeElement !== i) i.value = S[it.k] || ''; r.classList.toggle('hide', !!(it.when && !it.when(S))); } };
      }
      case 'laChk': { // mirrors S.la: checked = 'LA dilated'
        const i = el('input', { type: 'checkbox' });
        i.addEventListener('change', () => { S.la = i.checked ? 'LA dilated' : 'No obvious LA dilation'; changed(true); });
        return { el: row(null, chipChk(it.label, i), true), update() { i.checked = S.la === 'LA dilated'; } };
      }
      case 'calc': {
        const p = el('div');
        const r = row(it.label || null, p, true, it.hint);
        return { el: r, update(full, ctx) {
          const c = calcOut(it.k, ctx);
          p.innerHTML = '';
          if (Array.isArray(c)) {
            p.className = 'tiles';
            c.forEach(t => p.appendChild(el('div', { cls: 'tile' + (t.v == null ? ' empty' : '') + (t.abn ? ' abn' : '') }, [
              el('div', { cls: 'tl', text: t.l }),
              el('div', { cls: 'tv' }, [t.v == null ? '-' : t.v, t.u && t.v != null ? el('small', { text: t.u }) : null]),
              t.n ? el('div', { cls: 'tn', text: t.n }) : null])));
          } else { p.className = 'calcText'; p.textContent = c; }
          r.classList.toggle('hide', !!(it.when && !it.when(S)) || (!Array.isArray(c) && !c));
        } };
      }
    }
    return null;
  }

  const fx = (x, n) => (x == null || isNaN(x) ? null : Number(x).toFixed(n));
  function calcOut(k, ctx) {
    const d = ctx.d;
    if (k === 'co') return [
      { l: 'SV', v: fx(d.sv, 0), u: 'mL' },
      { l: 'CO', v: fx(d.co, 1), u: 'L/min' },
      { l: 'SVR', v: fx(d.svr, 0), u: '', abn: d.svr != null && (d.svr < 700 || d.svr > 1500), n: d.svr == null ? '' : d.cvp == null && d.rap != null ? `CVP = RAP est ${d.rap}` : '' },
      { l: 'Minute dist', v: fx(d.minDist, 1), u: 'm/min', abn: d.minDist != null && (d.minDist < 9.7 || d.minDist > 20.5), n: 'normal 9.7-20.5' },
      { l: 'MAP', v: fx(d.map, 0), u: 'mmHg', abn: d.map != null && d.map < 65, n: d.mapCalc ? 'from BP' : '' }
    ];
    if (k === 'ivc') return [
      { l: 'Collapse', v: fx(d.ivcCI, 0), u: '%' },
      { l: 'RAP est', v: d.rap == null ? null : String(d.rap), u: 'mmHg', abn: d.rap != null && d.rap >= 15 }
    ];
    if (k === 'tr') return [
      { l: 'TR PG', v: fx(d.trGrad, 0), u: 'mmHg' },
      { l: 'sPAP', v: fx(d.spap, 0), u: 'mmHg', abn: d.spap != null && d.spap > 40, n: d.trGrad != null && d.spap == null ? 'needs RAP' : '' }
    ];
    if (k === 'as') return [
      { l: 'DI', v: fx(d.avDI, 2), abn: d.avDI != null && d.avDI <= 0.5, n: d.avDIcalc === 'vti' ? 'LVOT / AV VTI' : d.avDIcalc === 'vel' ? 'LVOT / AV peak velocity' : d.avDI != null ? 'entered' : 'needs VTIs or peak velocities' }
    ];
    if (k === 'mva') return [
      { l: 'PHT', v: fx(d.mvPHT, 0), u: 'ms', n: d.mvPHTcalc ? '0.29 x DecT' : d.mvPHT != null ? 'measured' : 'needs PHT or DecT' },
      { l: 'MVA (220/PHT)', v: fx(d.mva, 1), u: 'cm2', abn: d.mva != null && d.mva <= 1.5 && S.ms === 'MS present', n: S.ms === 'MS present' ? '< 1.0 severe' : 'valid only with MS' }
    ];
    if (k === 'mr') return [
      { l: 'VTI MV / LVOT', v: fx(d.mrRatio, 2), abn: d.mrRatio != null && d.mrRatio > 1.4, n: d.mvVTI != null && !d.lvotVTI ? 'enter LVOT VTI' : '> 1.4 severe MR' }
    ];
    if (k === 'tamp') return [
      { l: 'IVC max', v: fx(d.ivcMax, 1), u: 'cm', abn: d.ivcMax > 2.1 },
      { l: 'IVC collapse', v: fx(d.ivcCI, 0), u: '%', abn: d.ivcCI != null && d.ivcCI < 50 },
      { l: 'LVOT VTI', v: fx(d.lvotVTI, 1), u: 'cm', abn: d.lvotVTI != null && d.lvotVTI < 18 }
    ];
    if (k === 'pap') return [
      { l: 'mPAP', v: fx(d.mpap, 0), u: 'mmHg', abn: d.mpap != null && d.mpap > 20, n: d.mpapPR != null ? 'PR peak + RAP' : d.mpapS != null ? '0.61 x sPAP + 2' : 'needs PR + RAP or sPAP' },
      { l: 'dPAP', v: fx(d.dpap, 0), u: 'mmHg', n: d.dpapPR != null ? 'PR end-diastolic + RAP' : d.dpapCalc != null ? '(3 mPAP - sPAP) / 2' : 'needs PR EDV + RAP or sPAP' },
      { l: 'sPAP', v: fx(d.spap, 0), u: 'mmHg', abn: d.spap != null && d.spap > 40, n: d.spap == null ? 'TR section' : 'TR' }
    ];
    if (k === 'rapSec') {
      const p = [];
      if (d.tvEe != null) p.push(`Tricuspid E/e' ${fx(d.tvEe, 1)}` + (d.tvEe > 6 ? ' (> 6, elevated RAP)' : ''));
      else if (d.tvEprime != null) p.push("Tricuspid E/e' needs TV E (Tricuspid section)");
      if (d.hvSD != null && d.hvSD < 1) p.push('HV S/D < 1, elevated RAP');
      if (d.ivcWhy) p.push('Basis: ' + d.ivcWhy);
      return p.join('; ');
    }
    if (k === 'dia') return ctx.a._dia.lines.join(' ');
    return '';
  }

  // ---------- section state ----------
  const pickSel = (ctx, k) => S.sel[k] || ctx.a[k] || '';
  const short = t => (t || '').replace(/\s*\(.*$/, '').replace(/:.*$/, '');
  function secHasData(sec) {
    const keys = [];
    sec.items.forEach(it => { if (it.t === 'num') keys.push(it.k); if (it.t === 'pair') keys.push(it.a.k, it.b.k); });
    if (keys.some(k => S.v[k] != null)) return true;
    if (sec.items.some(it => (it.t === 'sel' || it.t === 'gradeSel') && S.sel[it.k])) return true;
    if (sec.id === 'peri') return S.effusion === 'Present' || !!S.epiFat;
    if (sec.id === 'av') return !!(S.avBio || S.avMech);
    if (sec.id === 'aoroot') return !!(S.aoRootDil || S.aoRootNl);
    if (sec.id === 'sum') return !!((S.summary || '').trim() || (S.extra || '').trim());
    return false;
  }
  function secBadge(id, ctx) {
    const d = ctx.d, a = ctx.a, out = [];
    let flag = false;
    const add = (t, f) => { if (t) { out.push(t); if (f) flag = true; } };
    switch (id) {
      case 'study': add(disp(S.quality || '')); add((S.views || []).length ? (S.views || []).length + ' views' : ''); add(S.resident ? 'with resident' : ''); break;
      case 'peri': add(S.effusion === 'Present' ? 'Effusion' + (S.effSize ? ', ' + short(S.effSize) : '') : 'No effusion', S.effusion === 'Present');
        add(S.effusion === 'Present' && S.tamponade === 'Yes' ? 'tamponade' : '', true); add(S.epiFat ? 'epicardial fat' : ''); add(S.effusion !== 'Present' && S.physioEff ? 'physiologic fluid' : ''); break;
      case 'lv': add(short(S.lvFunction)); add(d.co != null ? `CO ${fx(d.co, 1)}` : ''); add(d.lvotVTI != null ? `VTI ${fx(d.lvotVTI, 1)}` : '', d.lvotVTI < 18); break;
      case 'dia': { const g = S.sel.grade || a.grade; add(g ? short(g) : (d.mvE != null ? 'Grade: needs data' : '')); add(d.mvEA != null ? `E/A ${fx(d.mvEA, 2)}` : ''); break; }
      case 'rv': add(S.rvFunction ? 'Function ' + S.rvFunction : ''); add(S.rvDil && S.rvDil !== 'None' ? S.rvDil + ' dilation' : '', true); add(d.tapse != null ? `TAPSE ${fx(d.tapse, 0)}` : '', d.tapse < 17); break;
      case 'ivc': add(d.ivcMax != null ? `IVC ${fx(d.ivcMax, 1)} cm` : ''); add(d.rap != null ? `RAP ${d.rap}` : '', d.rap >= 15); break;
      case 'lung': add(S.blines && S.blines !== 'None' ? 'B-lines ' + S.blines.toLowerCase() : 'No B-lines', S.blines && S.blines !== 'None');
        add(S.sliding && S.sliding !== 'Present bilaterally' ? 'Sliding ' + S.sliding.toLowerCase() : '', true);
        add((S.pleuralR && S.pleuralR !== 'None') || (S.pleuralL && S.pleuralL !== 'None') ? 'pleural effusion' : '', true); break;
      case 'mv': add(S.mr && S.mr !== 'Not evaluated' ? S.mr : ''); add(S.ms === 'MS present' ? 'MS' : '', true); add(S.mac ? 'MAC' : ''); break;
      case 'av': add(S.avBio ? 'Bioprosthetic' : S.avMech ? 'Mechanical' : ''); add(S.ar && S.ar !== 'Not evaluated' ? S.ar : '');
        add(S.as === 'AS present' ? (pickSel(ctx, 'asCat') || 'AS') : '', true); break;
      case 'aoroot': add(d.aoRoot != null ? `${fx(d.aoRoot, 1)} cm` : '', d.aoRoot > 4.0);
        add(d.aoRoot != null ? (d.aoRoot > 4.0 ? 'dilated' : '') : S.aoRootDil ? 'Dilated (visual)' : S.aoRootNl ? 'Not dilated (visual)' : '', S.aoRootDil || d.aoRoot > 4.0); break;
      case 'tv': add(S.tr && S.tr !== 'Not evaluated' ? S.tr : ''); add(d.spap != null ? `sPAP ${fx(d.spap, 0)}` : '', d.spap > 40); break;
      case 'pv': add(S.pr && S.pr !== 'Not evaluated' ? S.pr : ''); add(d.rvotVTI != null ? `VTI ${fx(d.rvotVTI, 1)}` : '');
        add(d.mpap != null ? `mPAP ${fx(d.mpap, 0)}` : '', d.mpap > 20); add(d.dpap != null ? `dPAP ${fx(d.dpap, 0)}` : ''); break;
      case 'atria': add(S.la === 'LA dilated' ? 'LA dilated' : ''); add(S.ra === 'RA dilated' ? 'RA dilated' : ''); break;
      case 'sum': add((S.summary || '').trim() ? 'custom lines' : ''); break;
    }
    return { text: out.join(' · '), flag };
  }

  // ---------- status chip ----------
  const hhmm = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  function setStatus(kind) { UI.status = { kind, t: Date.now() }; saveUI(); showStatus(); }
  function showStatus() {
    const s = UI.status || { kind: 'new' }, c = $('status');
    const txt = { new: 'New study', unsaved: 'Not posted', posted: 'Posted ' + hhmm(s.t), loaded: 'Loaded ' + hhmm(s.t) }[s.kind] || '';
    c.textContent = txt;
    c.className = 'chip status' + (s.kind === 'unsaved' ? ' unsaved' : s.kind === 'posted' || s.kind === 'loaded' ? ' synced' : '');
    document.title = 'Echo Note' + (s.kind === 'loaded' || s.kind === 'posted' ? ' · ' + txt.toLowerCase() : '');
  }

  // ---------- state changes ----------
  const noteBox = $('note'), preview = $('notePreview');
  let prevLines = null, previewStale = false;
  function changed(full) {
    save(LS_STUDY, S);
    if (UI.status.kind !== 'unsaved') setStatus('unsaved');
    refresh(full);
  }
  function refresh(full) {
    const d = C.compute(S); const a = C.autos(S, d);
    const ctx = { d, a };
    refs.forEach(r => r.update(full, ctx));
    for (const x of secs) {
      const open = UI.open[x.sec.id] != null ? UI.open[x.sec.id] : secHasData(x.sec);
      x.card.classList.toggle('open', open); x.head.setAttribute('aria-expanded', String(open));
      const b = secBadge(x.sec.id, ctx);
      x.badge.textContent = b.text; x.badge.classList.toggle('flag', b.flag);
      x.chip.classList.toggle('has', secHasData(x.sec));
    }
    if (secs.all) secs.all.textContent = secs.some(x => !x.card.classList.contains('open')) ? 'Expand all' : 'Collapse all';
    noteBox.value = C.buildNote(S, ctx);
    if (preview.offsetParent) renderPreview(); else previewStale = true; // skip redraw while hidden
    $('guideline').value = S.guideline || '2016';
  }
  $('guideline').addEventListener('change', e => { S.guideline = e.target.value; delete S.sel.grade; changed(true); });

  // ---------- note preview ----------
  function renderPreview() {
    previewStale = false;
    const lines = noteBox.value.split('\n');
    const old = prevLines && prevLines.length > 1 ? new Set(prevLines) : null;
    preview.innerHTML = '';
    lines.forEach((ln, i) => {
      const lead = ln.match(/^ */)[0].length; const t = ln.trim();
      if (!t) { preview.appendChild(el('div', { cls: 'ln', html: '&nbsp;' })); return; }
      let cls = 'ln', text = t;
      if (i === 0) cls += ' h top';
      else if (/^- /.test(t)) { cls += ' b'; text = t.slice(2); }
      else if (/:$/.test(t) && t.length < 40) cls += ' h';
      else if (/^[A-Z][A-Za-z ]{0,6}$/.test(t)) cls += ' h';
      else cls += ' p';
      if (old && !old.has(ln)) cls += ' chg';
      const div = el('div', { cls, text });
      div.style.setProperty('--d', String(Math.floor(lead / 4)));
      preview.appendChild(div);
    });
    prevLines = lines;
  }
  function setNoteMode(m) {
    UI.noteMode = m; saveUI();
    document.querySelectorAll('#noteMode button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
    preview.hidden = m !== 'preview'; noteBox.hidden = m === 'preview';
    if (m === 'preview' && noteBox.value) { if (preview.offsetParent) renderPreview(); else previewStale = true; }
  }
  document.querySelectorAll('#noteMode button').forEach(b => b.addEventListener('click', () => setNoteMode(b.dataset.mode)));
  noteBox.addEventListener('input', () => { prevLines = null; });
  window.addEventListener('resize', () => { if (previewStale && preview.offsetParent) renderPreview(); });

  // ---------- tabs (narrow screens) ----------
  function setTab(t) {
    UI.tab = t; saveUI();
    document.body.classList.toggle('tab-form', t === 'form'); document.body.classList.toggle('tab-note', t === 'note');
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    window.scrollTo(0, 0);
    if (previewStale && preview.offsetParent) renderPreview();
  }
  document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));

  // ---------- toast / snackbar with undo ----------
  let toastT, undoFn = null;
  function toast(msg, ms, undo) {
    undoFn = undo || null;
    if (A && A.snack) { try { A.snack(String(msg), !!undo); return; } catch (e) { /* fall back */ } }
    $('toastMsg').textContent = msg; $('toastUndo').hidden = !undo; $('toast').hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { $('toast').hidden = true; undoFn = null; }, ms || (undo ? 6000 : 3500));
  }
  function doUndo() { const f = undoFn; undoFn = null; $('toast').hidden = true; if (f) f(); }
  $('toastUndo').addEventListener('click', doUndo);
  function snapshot() {
    const snap = JSON.stringify(S), st = JSON.stringify(UI.status);
    return () => { S = JSON.parse(snap); UI.status = JSON.parse(st); saveUI(); save(LS_STUDY, S); showStatus(); refresh(true); toast('Undone'); };
  }

  // ---------- dialogs ----------
  function ask(msg, okText) {
    return new Promise(res => {
      const d = $('dlgConfirm'); $('confirmMsg').textContent = msg; $('confirmYes').textContent = okText || 'OK';
      d.returnValue = ''; d.onclose = () => res(d.returnValue === 'yes'); d.showModal();
    });
  }

  // ---------- OCR bridge (Android) with review sheet ----------
  let pending = {};
  function showReview() {
    const list = $('reviewList'); list.innerHTML = '';
    const keys = Object.keys(pending);
    keys.forEach(k => {
      const p = pending[k], f = F[k];
      const cb = el('input', { type: 'checkbox' }); cb.checked = p.on;
      cb.addEventListener('change', () => { p.on = cb.checked; updApply(); });
      const cur = S.v[k];
      list.appendChild(el('label', { cls: 'rv' }, [cb, el('span', { cls: 'rl', text: f.label }),
        el('span', { cls: 'rval', text: `${p.v} ${f.unit}`.trim() }),
        el('span', { cls: 'rraw' }, [p.raw, p.assumed ? el('span', { cls: 'tag warn', text: 'Unit guessed' }) : null,
          cur != null && cur !== p.v ? el('span', { cls: 'tag', text: `replaces ${cur}` }) : null,
          flagOf(k, p.v) ? el('span', { cls: 'tag abn', text: flagOf(k, p.v) === 'low' ? 'Low' : 'High' }) : null])]));
    });
    const updApply = () => { $('reviewApply').textContent = `Apply ${keys.filter(k => pending[k].on).length}`; };
    updApply();
    const d = $('dlgReview');
    if (!d.open) d.showModal();
  }
  $('dlgReview').addEventListener('close', () => {
    const d = $('dlgReview'); const keys = Object.keys(pending).filter(k => pending[k].on);
    if (d.returnValue === 'yes' && keys.length) {
      const undo = snapshot();
      keys.forEach(k => { S.v[k] = pending[k].v; S.src[k] = pending[k].assumed ? 'ocr?' : 'ocr'; });
      changed(true); haptic();
      toast(`${keys.length} value${keys.length > 1 ? 's' : ''} filled` + (keys.some(k => pending[k].assumed) ? ', check units guessed' : ''), 6000, undo);
    } else if (Object.keys(pending).length) toast('OCR values discarded');
    pending = {};
  });
  window.EchoBridge = {
    onOcr(page) {
      try {
        const r = C.parseOcr([page]);
        const keys = Object.keys(r.values);
        showUnmatched(r.unmatched);
        if (!keys.length) { if (!Object.keys(pending).length) toast('No known measurements found on this photo.', 5000); return; }
        keys.forEach(k => { pending[k] = Object.assign({ on: true }, r.values[k]); });
        showReview();
      } catch (e) { toast('Parse error: ' + e.message); }
    },
    onError(msg) { toast('OCR error: ' + msg); },
    onCancel() { },
    onUndo() { doUndo(); },
    setInsets(top, bottom) {
      document.documentElement.style.setProperty('--insetTop', top + 'px');
      document.documentElement.style.setProperty('--insetBottom', bottom + 'px');
    }
  };
  let unmatchedAll = [];
  function showUnmatched(list) {
    unmatchedAll = Array.from(new Set(unmatchedAll.concat(list || [])));
    const ul = $('unmatched');
    ul.innerHTML = ''; unmatchedAll.forEach(t => ul.appendChild(el('li', { text: t })));
    $('unmatchedBox').hidden = unmatchedAll.length === 0;
  }
  $('bCam').addEventListener('click', () => A && A.capture());
  $('bPick').addEventListener('click', () => A && A.pick());

  // ---------- copy ----------
  async function copyNote() {
    const text = noteBox.value;
    try {
      if (isNative) A.copy(text);
      else if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(text);
      else { noteBox.hidden = false; noteBox.select(); document.execCommand('copy'); setNoteMode(UI.noteMode); }
    } catch (e) { noteBox.hidden = false; noteBox.select(); document.execCommand('copy'); setNoteMode(UI.noteMode); }
    haptic(); toast('Note copied');
  }
  ['btnCopy', 'btnCopy2', 'bCopy', 'mCopy'].forEach(id => $(id).addEventListener('click', copyNote));

  // ---------- overflow menu ----------
  const menu = $('menu');
  $('btnMenu').addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; });
  document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
  menu.addEventListener('click', () => { menu.hidden = true; });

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
  let busy = false;
  async function post() {
    if (!CFG.pass) return toast('Set a passphrase in Settings first.');
    if (!CFG.token) return toast('Set a GitHub token in Settings to post.');
    if (busy) return; busy = true; toast('Posting...', 20000);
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
      setStatus('posted'); haptic();
      toast('Posted. Open the viewer on your PC and load latest.');
    } catch (e) { toast('Post failed: ' + e.message, 6000); }
    busy = false;
  }
  async function loadLatest() {
    if (!CFG.pass) return toast('Set the passphrase in Settings first.');
    if (busy) return; busy = true; toast('Loading...', 20000);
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
      const undo = snapshot();
      S = Object.assign(C.newStudy(), obj.study);
      UI.open = {}; prevLines = null;
      save(LS_STUDY, S); refresh(true);
      UI.status = { kind: 'loaded', t: Date.now() }; saveUI(); showStatus();
      toast('Loaded study posted ' + new Date(obj.postedAt).toLocaleString(), 6000, undo);
    } catch (e) { toast('Load failed: ' + e.message, 6000); }
    busy = false;
  }
  ['btnLoad', 'mLoad', 'bLoad'].forEach(id => $(id).addEventListener('click', loadLatest));
  ['mPost', 'bPost'].forEach(id => $(id).addEventListener('click', post));

  // ---------- settings ----------
  const cfgMap = { cfgPass: 'pass', cfgToken: 'token', cfgSlot: 'slot', cfgOwner: 'owner', cfgRepo: 'repo', cfgBranch: 'branch' };
  $('mSettings').addEventListener('click', () => {
    for (const id in cfgMap) $(id).value = CFG[cfgMap[id]] || '';
    $('dlgSettings').returnValue = ''; $('dlgSettings').showModal();
  });
  $('dlgSettings').addEventListener('close', () => {
    if ($('dlgSettings').returnValue !== 'save') return;
    for (const id in cfgMap) CFG[cfgMap[id]] = $(id).value.trim();
    save(LS_CFG, CFG); toast('Settings saved on this device');
  });
  $('mNew').addEventListener('click', async () => {
    if (!(await ask('Clear all fields and start a new study?', 'Clear'))) return;
    const undo = snapshot();
    const keepGuideline = S.guideline;
    S = C.newStudy(); S.guideline = keepGuideline; unmatchedAll = []; showUnmatched([]);
    UI.open = {}; prevLines = null;
    save(LS_STUDY, S); refresh(true); setStatus('new');
    toast('New study', 6000, undo);
  });

  // ---------- keyboard shortcuts (viewer) ----------
  document.addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 'c') { e.preventDefault(); copyNote(); } else if (k === 'l') { e.preventDefault(); loadLatest(); } else if (k === 'p') { e.preventDefault(); post(); }
  });

  build();
  setTab(UI.tab || 'form');
  setNoteMode(UI.noteMode || 'preview');
  showStatus();
  refresh(true);

  // Report a crash or interrupted step from the previous session (Android only).
  try {
    const crash = isNative && A.lastCrash ? A.lastCrash() : '';
    if (crash) {
      const box = $('crashBox');
      $('crashText').value = crash;
      box.hidden = false;
      $('btnCrashCopy').addEventListener('click', () => { A.copy(crash); toast('Crash report copied'); });
      $('btnCrashClose').addEventListener('click', () => { box.hidden = true; });
    }
  } catch (e) { /* ignore */ }
  try { if (A && A.ready) A.ready(); } catch (e) { /* ignore */ }
})();
