/* Echo Note core: OCR row parsing, unit normalization, calculations,
   diastolic algorithms (ASE/EACVI 2016 and ASE 2025), and note text.
   Shared by the Android app (WebView) and the GitHub Pages viewer. */
(function (root) {
  'use strict';

  // ---------- helpers ----------
  const has = v => v !== null && v !== undefined && v !== '' && !Number.isNaN(Number(v));
  const N = v => (has(v) ? Number(v) : null);
  const rnd = (x, d = 1) => (x == null ? null : Math.round(x * Math.pow(10, d)) / Math.pow(10, d));
  const fmt = (x, d = 1) => (x == null ? '' : Number(x).toFixed(d));

  // ---------- field definitions ----------
  // kind decides unit conversion. pats are tested against the compacted label
  // (lowercase, only a-z 0-9 ' / % kept). Fields without pats are manual only.
  const FIELDS = {
    hr:        { label: 'HR', unit: 'bpm', kind: 'raw', dp: 0, pats: [/^hr$/, /^hr\(/, /^heartrate/] },
    mvE:       { label: 'MV E', unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^mvevel/, /^mve$/, /^mvepeak/, /^evel$/] },
    mvA:       { label: 'MV A', unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^mvavel/, /^mva$/, /^mvapeak/, /^avel$/] },
    mvEA:      { label: 'E/A', unit: '', kind: 'raw', dp: 2, pats: [/^mve\/aratio/, /^e\/aratio/, /^mve\/a$/, /^e\/a$/] },
    mvDecT:    { label: 'E-wave DecT', unit: 'ms', kind: 'raw', dp: 0, pats: [/^mvdect/, /^dect/] },
    ePrimeLat: { label: "e' lateral", unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^e'?lat/, /^lat(eral)?e'/, /^mvlate'/, /^lat$/] },
    ePrimeSep: { label: "e' septal", unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^e'?sep/, /^e'?med/, /^sep(tal)?e'/, /^sept?$/] },
    EeLat:     { label: "E/e' lateral", unit: '', kind: 'raw', dp: 1, pats: [/^e\/e'?lat/] },
    EeSep:     { label: "E/e' septal", unit: '', kind: 'raw', dp: 1, pats: [/^e\/e'?sep/, /^e\/e'?med/] },
    EeAvg:     { label: "E/e' average", unit: '', kind: 'raw', dp: 1, pats: [/^e\/e'?av/, /^e\/e'?$/, /^e\/e'?ratio/] },
    lvotVTI:   { label: 'LVOT VTI', unit: 'cm', kind: 'cm', dp: 1, pats: [/^lvotvti/] },
    lvotVmax:  { label: 'LVOT Vmax', unit: 'm/s', kind: 'velm', dp: 2, pats: [/^lvotvmax/] },
    lvotD:     { label: 'LVOT diameter', unit: 'cm', kind: 'cm', dp: 2, cmIfOver: 5, pats: [/^lvotdiam/, /^lvotd$/, /^lvotdia/] },
    sbp:       { label: 'Systolic BP', unit: 'mmHg', kind: 'raw', dp: 0, pats: [] },
    dbp:       { label: 'Diastolic BP', unit: 'mmHg', kind: 'raw', dp: 0, pats: [] },
    map:       { label: 'MAP (blank = from SBP/DBP)', unit: 'mmHg', kind: 'raw', dp: 0, pats: [] },
    cvp:       { label: 'CVP (blank = RAP from IVC)', unit: 'mmHg', kind: 'raw', dp: 0, pats: [] },
    epss:      { label: 'EPSS', unit: 'mm', kind: 'mm', dp: 0, pats: [/^epss/] },
    mapse:     { label: 'MAPSE', unit: 'mm', kind: 'mm', dp: 0, mmIfUnder: 4, pats: [/^mapse/] },
    tapse:     { label: 'TAPSE', unit: 'mm', kind: 'mm', dp: 0, mmIfUnder: 5, pats: [/^tapse/] },
    rvWall:    { label: 'RV free wall', unit: 'mm', kind: 'mm', dp: 1, mmIfUnder: 1.6, pats: [/^rv(fw|wall|wt|freewall)/] },
    rvS:       { label: "RV S'", unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^(rv|tv|tdi)?s'/, /^rvs$/] },
    ivcMax:    { label: 'IVC max', unit: 'cm', kind: 'cm', dp: 1, cmIfOver: 5, pats: [/^ivc(diam?|d)?max/, /^ivcexp/, /^ivcd(iam)?$/] },
    ivcMin:    { label: 'IVC min', unit: 'cm', kind: 'cm', dp: 1, cmIfOver: 5, pats: [/^ivc(diam?|d)?min/, /^ivcinsp/, /^ivcsniff/] },
    trVmax:    { label: 'TR Vmax', unit: 'm/s', kind: 'velm', dp: 2, pats: [/^trvmax/, /^trmaxvel/, /^trvel/, /^trv$/] },
    trPG:      { label: 'TR max PG', unit: 'mmHg', kind: 'raw', dp: 0, pats: [/^trmaxpg/, /^trpg/] },
    tvE:       { label: 'TV E', unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^tvevel/, /^tve$/] },
    tvEprime:  { label: "TV e' (RV lateral)", unit: 'cm/s', kind: 'velcm', dp: 0, pats: [/^tve'/, /^rve'/, /^tvlate'/] },
    hvSD:      { label: 'Hepatic vein S/D', unit: '', kind: 'raw', dp: 2, pats: [/^hvs\/d/] },
    prVmax:    { label: 'PR peak velocity', unit: 'm/s', kind: 'velm', dp: 2, pats: [/^prvmax/, /^prmaxvel/, /^prpeakvel/] },
    prEDV:     { label: 'PR end-diastolic velocity', unit: 'm/s', kind: 'velm', dp: 2, pats: [/^pr(ed|end)(v|vel|diast)/, /^predv/] },
    rvotVTI:   { label: 'RVOT VTI', unit: 'cm', kind: 'cm', dp: 1, pats: [/^rvotvti/, /^pvvti/] },
    mvVTI:     { label: 'MV VTI', unit: 'cm', kind: 'cm', dp: 1, pats: [/^mvvti/] },
    mvPHT:     { label: 'MV PHT (blank = 0.29 x DecT)', unit: 'ms', kind: 'raw', dp: 0, pats: [/^mvpht/, /^mspht/] },
    mvMeanPG:  { label: 'MV mean PG', unit: 'mmHg', kind: 'raw', dp: 1, pats: [/^mvmeanpg/] },
    arPHT:     { label: 'AR PHT', unit: 'ms', kind: 'raw', dp: 0, pats: [/^(ar|ai|av|ao)pht/] },
    avVmax:    { label: 'AV Vmax', unit: 'm/s', kind: 'velm', dp: 2, pats: [/^avvmax/, /^aovmax/] },
    avMeanPG:  { label: 'AV mean PG', unit: 'mmHg', kind: 'raw', dp: 0, pats: [/^avmeanpg/, /^aomeanpg/] },
    avVTI:     { label: 'AV VTI', unit: 'cm', kind: 'cm', dp: 1, pats: [/^avvti/, /^aovti/] },
    aoRoot:    { label: 'Aortic root diameter', unit: 'cm', kind: 'cm', dp: 1, cmIfOver: 8, pats: [/^ao(root|rt|r)(diam|dia|d|$)/, /^aorticroot/, /^sov(diam|d)?$/] },
    avDI:      { label: 'Dimensionless index (blank = from VTIs, else peak velocities)', unit: '', kind: 'raw', dp: 2, pats: [/^dvi/, /^di$/, /^dimensionless/] },
    lavi:      { label: 'LA vol index', unit: 'mL/m²', kind: 'raw', dp: 0, pats: [/^lavi/, /^la(vol|v)i/, /^lavol.*ind/] },
    lars:      { label: 'LA reservoir strain', unit: '%', kind: 'raw', dp: 0, pats: [/^lars/, /^lasr/, /^lastrain/] },
    pvSD:      { label: 'PV S/D', unit: '', kind: 'raw', dp: 2, pats: [/^pvs\/d/] },
    ivrt:      { label: 'IVRT', unit: 'ms', kind: 'raw', dp: 0, pats: [/^ivrt/] }
  };

  // ---------- unit normalization ----------
  function normUnit(u) {
    if (!u) return '';
    u = u.toLowerCase().replace('²', '2');
    if (/^(m\/s|mis|m\/5)$/.test(u)) return 'm/s';
    if (/^cm\/s$/.test(u)) return 'cm/s';
    if (/^mm\/s$/.test(u)) return 'mm/s';
    if (/^mmhg$/.test(u)) return 'mmhg';
    if (/^(cm|mm|ms|bpm|%)$/.test(u)) return u;
    if (/^ml\/m2$/.test(u)) return 'ml/m2';
    return u;
  }

  function convert(key, n, unit) {
    const f = FIELDS[key]; const u = normUnit(unit);
    let assumed = false;
    switch (f.kind) {
      case 'velcm':
        if (u === 'm/s') n *= 100; else if (u === 'mm/s') n /= 10;
        else if (!u && n < 3) { n *= 100; assumed = true; }
        break;
      case 'velm':
        if (u === 'cm/s') n /= 100;
        else if (!u && n > 20) { n /= 100; assumed = true; }
        break;
      case 'cm':
        if (u === 'mm') n /= 10;
        else if (!u && f.cmIfOver && n > f.cmIfOver) { n /= 10; assumed = true; }
        break;
      case 'mm':
        if (u === 'cm') n *= 10;
        else if (!u && f.mmIfUnder && n < f.mmIfUnder) { n *= 10; assumed = true; }
        break;
    }
    return { v: rnd(n, 4), assumed };
  }

  // ---------- OCR parsing ----------
  const UNIT_RE = '(m\\/s2|m\\/s|mis|cm\\/s|mm\\/s|mmhg|bpm|ml\\/m2|ml\\/m²|cm2|cm²|cm|mm|ms|%)';
  const NUM_RE = new RegExp('(?:^|\\s)(-?\\d+(?:[.,]\\d+)?)\\s*' + UNIT_RE + '?(?![a-z0-9])', 'i');

  function clean(t) {
    return String(t || '').replace(/[’‘`´]/g, "'").replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function compact(label) {
    return label.toLowerCase().replace(/[^a-z0-9'\/%]/g, '');
  }
  function splitLine(t) {
    t = clean(t);
    const m = NUM_RE.exec(t);
    if (!m) return { label: t, num: null, unit: '' };
    return {
      label: t.slice(0, m.index).trim(),
      num: Number(m[1].replace(',', '.')),
      unit: m[2] || '',
      rest: t.slice(m.index).trim()
    };
  }
  // Known labels on the GE report that are deliberately not used.
  const IGNORE = [/^lvotvmean/, /^lvotmaxpg/, /^lvotmeanpg/, /^lvotenv/, /^mvdecslope/, /^mve\/avel/, /^pv(vmax|vmean|maxpg|meanpg|env)/];
  function matchField(label) {
    const c = compact(label);
    if (!c) return null;
    for (const k in FIELDS) {
      for (const p of FIELDS[k].pats) if (p.test(c)) return k;
    }
    return null;
  }
  function median(a) {
    if (!a.length) return 0;
    const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  // page = { lines: [{t, x, y, w, h, a}] } in pixel coords; a = angle in degrees.
  // Returns { values: {key: {v, raw, assumed}}, unmatched: [text] }.
  // Only allowlisted measurement labels are kept. Text without a unit is never
  // reported, so names, MRNs and dates are dropped.
  function parseOcr(pages) {
    const values = {}; const unmatched = [];
    for (const page of pages) {
      const lines = (page.lines || []).filter(l => l && l.t);
      const ang = median(lines.map(l => Number(l.a) || 0)) * Math.PI / 180;
      const cs = Math.cos(ang), sn = Math.sin(ang);
      const L = lines.map((l, i) => {
        const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
        return {
          i, raw: clean(l.t), h: l.h, w: l.w,
          rx: cs * cx + sn * cy, ry: -sn * cx + cs * cy,
          sp: splitLine(l.t), used: false
        };
      });
      for (const a of L) {
        const key = matchField(a.sp.label);
        if (!key) continue;
        let num = a.sp.num, unit = a.sp.unit, rawTxt = a.raw;
        if (num == null) {
          const tol = 0.6 * a.h;
          const cands = L.filter(b => b !== a && !b.used && b.sp.label === '' && b.sp.num != null &&
            Math.abs(b.ry - a.ry) < Math.max(tol, 0.6 * b.h) && b.rx > a.rx)
            .sort((p, q) => p.rx - q.rx);
          if (!cands.length) continue;
          const b = cands[0]; b.used = true;
          num = b.sp.num; unit = b.sp.unit; rawTxt = a.raw + ' ' + b.raw;
        }
        a.used = true;
        const c = convert(key, num, unit);
        values[key] = { v: c.v, raw: rawTxt, assumed: c.assumed };
      }
      // Report unrecognized measurement-like rows (label + number + unit) so labels can be added later.
      for (const a of L) {
        if (a.used || !a.sp.label || a.sp.num == null || !a.sp.unit) continue;
        if (IGNORE.some(p => p.test(compact(a.sp.label)))) continue;
        unmatched.push(a.raw);
      }
      for (const a of L) {
        if (a.used || a.sp.num != null || !a.sp.label || a.sp.label.length > 30) continue;
        if (IGNORE.some(p => p.test(compact(a.sp.label)))) continue;
        const cands = L.filter(b => b !== a && !b.used && b.sp.label === '' && b.sp.num != null && b.sp.unit &&
          Math.abs(b.ry - a.ry) < 0.6 * Math.max(a.h, b.h) && b.rx > a.rx).sort((p, q) => p.rx - q.rx);
        if (cands.length) unmatched.push(a.raw + ' ' + cands[0].raw);
      }
    }
    return { values, unmatched };
  }

  // ---------- study model ----------
  const NE = 'Not evaluated'; // regurgitation default: left out of the note
  function newStudy() {
    return {
      v: {}, src: {}, sel: {},
      guideline: '2016',
      resident: true, eduImages: true,
      quality: '', difficult: [], difficultOther: '', views: ['Apical', 'PS', 'SX', 'IVC'], purpose: true, sex: '',
      effusion: 'None', physioEff: false, epiFat: false, effSize: '', effQuality: '', effLocation: '', effLocationText: '',
      tamponade: 'No', tampFor: [], tampAgainst: [],
      lvFunction: '', myoDisease: false, noSniff: false, ppv: false, hvCongest: false, rvRestrictive: false, iasBulge: false,
      rvFunction: 'grossly normal', rvDil: '',
      pleuralR: 'None', pleuralL: 'None', pleuralText: '', blines: 'None', sliding: 'Present bilaterally',
      mac: false, avBio: false, avMech: false, aoRootNl: false, aoRootDil: false, mr: NE, ms: 'No obvious MS', ar: NE, as: 'No obvious AS', tr: NE, pr: NE,
      la: 'No obvious LA dilation', ra: 'No obvious RA dilation',
      summary: '', extra: '',
      created: new Date().toISOString()
    };
  }

  // ---------- option lists (text matches the Epic template) ----------
  const OPT = {
    quality: ['GOOD', 'POOR'],
    difficult: ['Obesity', 'Lung Interference', 'RV pacer wire obfuscation'],
    views: ['Apical', 'PS', 'SX', 'IVC'],
    sex: ['Female', 'Male'],
    pleuralSize: ['None', 'Small', 'Moderate', 'Large'],
    sCat: ['Normal', 'Low'],
    effSize: ['trivial (seen only in systole)', 'small (<10mm)', 'moderate (10-20mm)', 'large (>20mm)', 'very large (>25mm)'],
    effQuality: ['simple', 'loculated', 'hypoechoic', 'hyperechoic'],
    effLocation: ['local', 'global', 'Dependent on RV / hepatic border'],
    tamponade: ['No', 'Yes'],
    tampFor: ['Swinging heart', 'RVdC (RV diastolic collapse)', 'RAsC (RA systolic collapse > 1/3 of cycle)', 'LA collapse',
      'Plethoric IVC (> 2.1 cm, < 50% collapse)', 'Small LV cavity (systole and diastole)', 'Low LVOT VTI',
      'MV E respiratory variation > 25%', 'TV E respiratory variation > 40%', 'Respiratory septal shift',
      'HV systolic-predominant flow (blunted D wave)', 'HV expiratory diastolic flow reversal', 'Venous congestion (VEXUS)'],
    tampAgainst: ['No RA/RV collapse', 'IVC collapse > 50%', 'No significant inflow respiratory variation'],
    lvFunction: ['Hyperdynamic (EF >70%)', 'Normal (EF 55-70%)', 'Low-Normal (EF 50-54%)', 'Reduced (EF 30-49%)', 'Severely Reduced (EF <30%)'],
    vtiCat: ['Normal', 'Low'],
    svrCat: ['<700 = Low SVR = Distributive Shock', '700-1500 = SVR within normal range', '>1500 = High SVR = Hypovolemia, Vasopressor use, Vasodilator needed'],
    epssCat: ['Normal', 'Abnormal'],
    mapseCat: ['Normal', 'Borderline', 'Reduced'],
    grade2016: ['Normal diastolic function', 'Grade 1: E/A<0.8+E<50, normal LAP',
      'Grade 2: E/A<0.8+E>50 or 0.8<E/A<2.0 and E/e\'>14 +/- TRmax>2.8 +/- LA Vol Ind>34; 2 or 3', 'Grade 3: E/A>2', 'Indeterminate'],
    grade2025: ['Normal diastolic function, normal LAP', 'Grade 1: impaired relaxation, normal LAP',
      'Grade 2: impaired relaxation, mildly-moderately elevated LAP (E/A <2)', 'Grade 3: markedly elevated LAP, restrictive filling (E/A >=2)', 'Indeterminate'],
    rvFunction: ['grossly normal', 'mildly reduced', 'severely reduced'],
    rvDil: ['None', 'Mild', 'Moderate', 'Severe'],
    tapseCat: ['Normal', 'Low'],
    rvWallCat: ['Normal RV free wall thickness is 3-4 mm', 'RV free wall thickening begins at 48 hours and can be 4-8 mm', 'Chronic RV free wall thickening is > 10 mm'],
    // ASE 2025 right heart guideline categories
    ivcCat: ['RAP < 3 mmHg (IVC small, collapsed)', 'RAP 0-5 (3) mmHg', 'RAP 5-10 (8) mmHg', 'RAP 10-20 (15) mmHg', 'RAP 20 mmHg'],
    msCat: ['Mean PG < 5 mmHg: mild MS if present', 'Mean PG 5-10 mmHg: moderate MS', 'Mean PG > 10 mmHg: severe MS'],
    spapCat: ['sPAP <= 40; no pulmonary hypertension by TR estimate', 'sPAP > 40; mild pulmonary hypertension', 'sPAP > 50; moderate pulmonary hypertension', 'sPAP > 60; severe pulmonary hypertension'],
    side: ['None', 'Right', 'Left', 'Bilateral'],
    sliding: ['Present bilaterally', 'Absent right', 'Absent left', 'Absent bilaterally'],
    mr: [NE, 'No obvious MR', 'MR present', 'Trace MR', 'Mild MR', 'Moderate MR', 'Severe MR'], ms: ['No obvious MS', 'MS present'],
    ar: [NE, 'No obvious AR', 'AR present', 'Trace AR', 'Mild AR', 'Moderate AR', 'Severe AR'], as: ['No obvious AS', 'AS present'],
    tr: [NE, 'No obvious TR', 'TR present', 'Trace TR', 'Mild TR', 'Moderate TR', 'Severe TR', 'Torrential TR'],
    arCat: ['PHT > 500 ms: mild AR', 'PHT 200-500 ms: moderate AR', 'PHT < 200 ms: severe AR'],
    asCat: ['No significant AS', 'Mild AS', 'Moderate AS', 'Severe AS', 'No more than mild AS'],
    pr: [NE, 'No obvious PR', 'PR present'],
    la: ['No obvious LA dilation', 'LA dilated'], ra: ['No obvious RA dilation', 'RA dilated'],
    effusion: ['None', 'Present']
  };
  const RAP_OF_IVC = [3, 3, 8, 15, 20];
  // option text used before the 2025 categories, mapped to the new index
  const IVC_LEGACY = {
    'IVC small, collapsed; RAP < 3 mmHg': 0,
    'IVC normal (<= 2.1 cm), collapse >= 50%; RAP 0-5 (3) mmHg': 1,
    'IVC indeterminate; RAP 5-10 (8) mmHg': 2,
    'IVC dilated (> 2.1 cm), collapse < 50%; RAP 10-20 (15) mmHg': 3,
    'IVC dilated (> 2.5 cm), collapse < 50%; RAP 20 mmHg': 4,
    'IVC < 2.1cm; >50% compression w/ sniff likely RAP 3 mmHg': 1,
    'IVC > 2.1cm; >50% compression w/ sniff likely RAP 8 mmHg': 2,
    'IVC < 2.1cm; <50% compression w/ sniff likely RAP 8 mmHg': 2,
    'IVC > 2.1cm; <50% compression with sniff likely RAP 15 mmHg': 3
  };

  // ---------- calculations ----------
  function compute(s) {
    const d = {};
    for (const k in FIELDS) d[k] = N(s.v[k]);
    // E/A
    if (d.mvEA == null && d.mvE != null && d.mvA) d.mvEA = d.mvE / d.mvA;
    // e' average
    d.ePrimeAvg = (d.ePrimeLat != null && d.ePrimeSep != null) ? (d.ePrimeLat + d.ePrimeSep) / 2 : null;
    if (d.EeLat == null && d.mvE != null && d.ePrimeLat) d.EeLat = d.mvE / d.ePrimeLat;
    if (d.EeSep == null && d.mvE != null && d.ePrimeSep) d.EeSep = d.mvE / d.ePrimeSep;
    if (d.EeAvg == null && d.mvE != null && d.ePrimeAvg) d.EeAvg = d.mvE / d.ePrimeAvg;
    // CO
    if (d.lvotVTI != null && d.lvotD != null) {
      d.lvotArea = Math.PI * Math.pow(d.lvotD / 2, 2);
      d.sv = d.lvotVTI * d.lvotArea;
      if (d.hr != null) d.co = d.sv * d.hr / 1000;
    }
    // Minute distance (m/min): LVOT VTI (cm) x HR / 100; needs no LVOT diameter
    if (d.lvotVTI != null && d.hr != null) d.minDist = d.lvotVTI * d.hr / 100;
    // IVC
    if (d.ivcMax != null && d.ivcMin != null && d.ivcMax > 0) d.ivcCI = (d.ivcMax - d.ivcMin) / d.ivcMax * 100;
    if (d.tvE != null && d.tvEprime) d.tvEe = d.tvE / d.tvEprime;
    ivcRap(s, d);
    let ivcSel = d.ivcAuto;
    if (s.sel.ivcCat) ivcSel = s.sel.ivcCat in IVC_LEGACY ? IVC_LEGACY[s.sel.ivcCat] : OPT.ivcCat.indexOf(s.sel.ivcCat);
    d.ivcIdx = ivcSel == null || ivcSel < 0 ? null : ivcSel;
    d.rap = d.ivcIdx == null ? null : RAP_OF_IVC[d.ivcIdx];
    // LA size for diastology: measured LAVI, else visual 'LA dilated' (> 34) counts as positive only
    if (d.lavi != null) { d.laBig = d.lavi > 34; d.laTxt = `LAVI ${fmt(d.lavi, 0)}`; }
    else if (s.la === 'LA dilated') { d.laBig = true; d.laTxt = 'LAVI visually > 34'; }
    else d.laBig = null;
    // MAP from SBP/DBP when not entered directly
    if (d.map == null && d.sbp != null && d.dbp != null) { d.map = (d.sbp + 2 * d.dbp) / 3; d.mapCalc = true; }
    // SVR
    d.cvpUsed = d.cvp != null ? d.cvp : d.rap;
    if (d.map != null && d.cvpUsed != null && d.co) d.svr = 80 * (d.map - d.cvpUsed) / d.co;
    // TR
    d.trGrad = d.trPG != null ? d.trPG : (d.trVmax != null ? 4 * d.trVmax * d.trVmax : null);
    if (d.trVmax == null && d.trPG != null) d.trVmaxCalc = Math.sqrt(d.trPG / 4);
    d.trV = d.trVmax != null ? d.trVmax : (d.trVmaxCalc != null ? d.trVmaxCalc : null);
    if (d.trGrad != null && d.rap != null) d.spap = d.trGrad + d.rap;
    // PA pressures from PR and TR
    if (d.prVmax != null && d.rap != null) d.mpapPR = 4 * d.prVmax * d.prVmax + d.rap;
    if (d.spap != null) d.mpapS = 0.61 * d.spap + 2;
    d.mpap = d.mpapPR != null ? d.mpapPR : d.mpapS != null ? d.mpapS : null;
    if (d.prEDV != null && d.rap != null) d.dpapPR = 4 * d.prEDV * d.prEDV + d.rap;
    if (d.spap != null && d.mpap != null) d.dpapCalc = (3 * d.mpap - d.spap) / 2;
    d.dpap = d.dpapPR != null ? d.dpapPR : d.dpapCalc != null ? d.dpapCalc : null;
    // MV pressure half-time: entered, else 0.29 x E-wave DecT (Hatle); MVA = 220 / PHT
    if (d.mvPHT == null && d.mvDecT != null) { d.mvPHT = 0.29 * d.mvDecT; d.mvPHTcalc = true; }
    if (d.mvPHT) d.mva = 220 / d.mvPHT;
    // MR ratio
    if (d.mvVTI != null && d.lvotVTI) d.mrRatio = d.mvVTI / d.lvotVTI;
    // AS dimensionless index: entered, else LVOT VTI / AV VTI
    // AS dimensionless index: entered, else LVOT VTI / AV VTI (preferred), else LVOT Vmax / AV Vmax
    if (d.avDI == null && d.lvotVTI != null && d.avVTI) { d.avDI = d.lvotVTI / d.avVTI; d.avDIcalc = 'vti'; }
    else if (d.avDI == null && d.lvotVmax != null && d.avVmax) { d.avDI = d.lvotVmax / d.avVmax; d.avDIcalc = 'vel'; }
    return d;
  }

  // ASE 2025 right heart guideline, RAP algorithm (Figure 3, Table 4).
  // Sets d.ivcAuto (index into OPT.ivcCat), d.ivcWhy (basis text), d.secPos/d.secNeg.
  function ivcRap(s, d) {
    d.ivcAuto = null; d.ivcWhy = '';
    const pos = [], neg = [];
    if (d.tvEe != null) (d.tvEe > 6 ? pos : neg).push(`tricuspid E/e' ${fmt(d.tvEe, 1)}`);
    if (d.hvSD != null) (d.hvSD < 1 ? pos : neg).push(`HV S/D ${fmt(d.hvSD, 2)}`);
    if (s.rvRestrictive) pos.push('restrictive RV filling');
    if (s.iasBulge) pos.push('interatrial septum bulging into LA');
    if (s.ra === 'RA dilated') pos.push('RA enlargement');
    d.secPos = pos; d.secNeg = neg;
    // indeterminate: positive -> 15, TV E/e' and HV S/D both normal and nothing positive -> 3, else 8
    const resolve = why => {
      if (pos.length) { d.ivcAuto = 3; d.ivcWhy = `${why}; secondary indices present (${pos.join(', ')}): upgraded`; }
      else if (d.tvEe != null && d.hvSD != null) { d.ivcAuto = 1; d.ivcWhy = `${why}; secondary indices absent (${neg.join(', ')}): downgraded`; }
      else { d.ivcAuto = 2; d.ivcWhy = why + (neg.length ? `; secondary indices unclear (${neg.join(', ')} normal)` : '; secondary indices not assessed'); }
    };
    if (d.ivcMax == null) return;
    const big = d.ivcMax > 2.1, size = big ? `IVC ${fmt(d.ivcMax, 1)} cm (> 2.1)` : `IVC ${fmt(d.ivcMax, 1)} cm (<= 2.1)`;
    if (s.ppv) return resolve(size + ', positive pressure ventilation (collapse not used)');
    if (d.ivcCI == null) return;
    const ci = fmt(d.ivcCI, 0) + '%';
    const congest = big && d.ivcMax > 2.5 && s.hvCongest;
    if (s.noSniff) { // quiet respiration, 20% cut-off
      const coll = d.ivcCI >= 20, b = `${size}, ${ci} variation with quiet respiration (${coll ? '>=' : '<'} 20%)`;
      if (!big) { d.ivcAuto = coll ? 1 : 2; d.ivcWhy = b; }
      else if (coll) { d.ivcAuto = 2; d.ivcWhy = b; }
      else { d.ivcAuto = congest ? 4 : 3; d.ivcWhy = b + (congest ? ', dilated hepatic veins with stagnant flow/reflux' : ''); }
      return;
    }
    const coll = d.ivcCI >= 50, b = `${size}, ${ci} collapse with sniff (${coll ? '>=' : '<'} 50%)`;
    if (!big && coll) { d.ivcAuto = 1; d.ivcWhy = b; }
    else if (big && !coll) { d.ivcAuto = congest ? 4 : 3; d.ivcWhy = b + (congest ? ', dilated hepatic veins with spontaneous contrast/reflux' : ''); }
    else resolve(b + ': indeterminate');
  }

  // auto categories; returns option text or ''
  function autos(s, d) {
    const a = {};
    if (d.lvotVTI != null) a.vtiCat = d.lvotVTI < 18 ? 'Low' : 'Normal';
    if (d.svr != null) a.svrCat = d.svr < 700 ? OPT.svrCat[0] : d.svr > 1500 ? OPT.svrCat[2] : OPT.svrCat[1];
    if (d.epss != null) a.epssCat = d.epss > 7 ? 'Abnormal' : 'Normal';
    if (d.mapse != null) {
      const nl = s.sex === 'Female' ? 12 : 14; // no sex given: use the stricter male cutoff
      a.mapseCat = d.mapse < 8 ? 'Reduced' : d.mapse >= nl ? 'Normal' : 'Borderline';
    }
    if (d.rvS != null) a.sCat = d.rvS < 10 ? 'Low' : 'Normal';
    if (d.tapse != null) a.tapseCat = d.tapse < 17 ? 'Low' : 'Normal';
    if (d.rvWall != null) a.rvWallCat = d.rvWall <= 5 ? OPT.rvWallCat[0] : d.rvWall <= 10 ? OPT.rvWallCat[1] : OPT.rvWallCat[2];
    if (d.ivcAuto != null) a.ivcCat = OPT.ivcCat[d.ivcAuto];
    if (d.mvMeanPG != null) a.msCat = d.mvMeanPG > 10 ? OPT.msCat[2] : d.mvMeanPG >= 5 ? OPT.msCat[1] : OPT.msCat[0];
    if (d.arPHT != null) a.arCat = d.arPHT < 200 ? OPT.arCat[2] : d.arPHT <= 500 ? OPT.arCat[1] : OPT.arCat[0];
    const asIdx = asGrade(d);
    if (asIdx != null) a.asCat = OPT.asCat[asIdx];
    if (d.spap != null) a.spapCat = d.spap > 60 ? OPT.spapCat[3] : d.spap > 50 ? OPT.spapCat[2] : d.spap > 40 ? OPT.spapCat[1] : OPT.spapCat[0];
    const dia = s.guideline === '2025' ? dia2025(s, d) : dia2016(s, d);
    a.grade = dia.grade;
    a._dia = dia;
    return a;
  }
  // AS grade (ASE/EACVI 2017), most severe available parameter. Index into OPT.asCat.
  // Vpeak: <= 2.5 none, 2.6-2.9 mild, 3.0-3.9 moderate, >= 4 severe.
  // Mean PG: < 20 mild or less, 20-39 moderate, >= 40 severe. DI: > 0.50 mild or less, 0.25-0.50 moderate, < 0.25 severe.
  function asGrade(d) {
    const g = [];
    if (d.avMeanPG != null) g.push(d.avMeanPG >= 40 ? 3 : d.avMeanPG >= 20 ? 2 : 1);
    if (d.avDI != null) g.push(d.avDI < 0.25 ? 3 : d.avDI <= 0.5 ? 2 : 1);
    const other = g.length ? Math.max.apply(null, g) : null;
    if (d.avVmax != null) {
      const v = d.avVmax >= 4 ? 3 : d.avVmax >= 3 ? 2 : d.avVmax >= 2.6 ? 1 : 0;
      return other != null && other > Math.max(v, 1) ? other : v;
    }
    if (other == null) return null;
    return other === 1 ? 4 : other;
  }
  const pick = (s, a, k) => s.sel[k] || a[k] || '';

  // E/e' with site-appropriate cutoff
  function eeInfo(d) {
    if (d.EeAvg != null) return { v: d.EeAvg, site: 'average', cut: 14 };
    if (d.EeLat != null) return { v: d.EeLat, site: 'lateral', cut: 13 };
    if (d.EeSep != null) return { v: d.EeSep, site: 'septal', cut: 15 };
    return null;
  }

  // ----- ASE/EACVI 2016 -----
  function dia2016(s, d) {
    const lines = []; const crit = [];
    const ee = eeInfo(d);
    if (ee) crit.push({ name: `E/e' ${ee.site} ${fmt(ee.v)} (positive if >${ee.cut})`, pos: ee.v > ee.cut });
    if (d.ePrimeSep != null || d.ePrimeLat != null) {
      const pos = (d.ePrimeSep != null && d.ePrimeSep < 7) || (d.ePrimeLat != null && d.ePrimeLat < 10);
      const parts = [];
      if (d.ePrimeSep != null) parts.push(`septal e' ${fmt(d.ePrimeSep, 0)} (positive if <7)`);
      if (d.ePrimeLat != null) parts.push(`lateral e' ${fmt(d.ePrimeLat, 0)} (positive if <10)`);
      crit.push({ name: parts.join(', '), pos });
    }
    if (d.trV != null) crit.push({ name: `TR ${fmt(d.trV, 1)} m/s (positive if >2.8)`, pos: d.trV > 2.8 });
    if (d.laBig != null) crit.push({ name: `${d.laTxt} (positive if >34)`, pos: d.laBig });
    const missing = [];
    if (!ee) missing.push("E/e'"); if (d.ePrimeSep == null && d.ePrimeLat == null) missing.push("e'");
    if (d.trV == null) missing.push('TR velocity'); if (d.laBig == null) missing.push('LAVI');

    let alg1 = null;
    if (!s.myoDisease && crit.length) {
      const p = crit.filter(c => c.pos).length; const n = crit.length;
      alg1 = p / n > 0.5 ? 'dd' : p / n < 0.5 ? 'normal' : 'indeterminate';
      lines.push(`Algorithm #1 (EF>50, no RWMA, no concentric LVH): ${p} of ${n} available criteria positive.`);
      lines.push('Positive: ' + (crit.filter(c => c.pos).map(c => c.name).join('; ') || 'none') +
        '. Negative: ' + (crit.filter(c => !c.pos).map(c => c.name).join('; ') || 'none') + '.');
      if (missing.length) lines.push('Not obtained: ' + missing.join(', ') + '.');
      lines.push('Algorithm #1 result: ' + (alg1 === 'dd' ? 'diastolic dysfunction' : alg1 === 'normal' ? 'normal diastolic function' : 'indeterminate') + '.');
    }
    let grade = '';
    if (alg1 === 'normal') grade = OPT.grade2016[0];
    else if (s.myoDisease || alg1 === 'dd' || alg1 === 'indeterminate') {
      const g = grade2016(d, ee);
      lines.push('Algorithm #2 (grading' + (s.myoDisease ? ', reduced EF or myocardial disease' : '') + '): ' + g.why);
      grade = g.grade;
    } else {
      grade = '';
    }
    return { lines, grade, opts: OPT.grade2016, title: 'ASE/EACVI 2016' };
  }
  function grade2016(d, ee) {
    const E = d.mvE, EA = d.mvEA;
    if (EA == null || E == null) return { grade: OPT.grade2016[4], why: 'E and A velocities needed; indeterminate.' };
    if (EA <= 0.8 && E <= 50) return { grade: OPT.grade2016[1], why: `E/A ${fmt(EA, 2)}, E ${fmt(E, 0)} cm/s.` };
    if (EA >= 2) return { grade: OPT.grade2016[3], why: `E/A ${fmt(EA, 2)}.` };
    const c = [];
    if (ee) c.push({ n: `E/e' ${ee.site} ${fmt(ee.v)}`, p: ee.v > ee.cut });
    if (d.trV != null) c.push({ n: `TR ${fmt(d.trV, 1)} m/s`, p: d.trV > 2.8 });
    if (d.laBig != null) c.push({ n: d.laTxt, p: d.laBig });
    const pos = c.filter(x => x.p).length, neg = c.length - pos;
    const desc = `E/A ${fmt(EA, 2)}, E ${fmt(E, 0)} cm/s; ` + (c.length ? c.map(x => x.n + (x.p ? ' (+)' : ' (-)')).join(', ') : 'no LAP criteria available');
    let grade;
    if (c.length === 3) grade = pos >= 2 ? OPT.grade2016[2] : OPT.grade2016[1];
    else if (c.length === 2) grade = pos === 2 ? OPT.grade2016[2] : neg === 2 ? OPT.grade2016[1] : OPT.grade2016[4];
    else grade = OPT.grade2016[4];
    return { grade, why: desc + '.' };
  }

  // ----- ASE 2025 (sinus rhythm LAP algorithm) -----
  function dia2025(s, d) {
    const lines = [];
    // Step 1: e' reduced (septal <=6, lateral <=7, average <=6.5)
    let eRed = null, eTxt = '';
    if (d.ePrimeAvg != null) { eRed = d.ePrimeAvg <= 6.5; eTxt = `average e' ${fmt(d.ePrimeAvg)} cm/s (<=6.5)`; }
    else if (d.ePrimeSep != null) { eRed = d.ePrimeSep <= 6; eTxt = `septal e' ${fmt(d.ePrimeSep, 0)} cm/s (<=6)`; }
    else if (d.ePrimeLat != null) { eRed = d.ePrimeLat <= 7; eTxt = `lateral e' ${fmt(d.ePrimeLat, 0)} cm/s (<=7)`; }
    const ee = eeInfo(d);
    const eeHigh = ee ? ee.v > ee.cut : null;
    let pHigh = null, pTxt = '';
    if (d.spap != null) { pHigh = d.spap >= 35; pTxt = `PASP ${fmt(d.spap, 0)} mmHg (>=35)`; }
    else if (d.trV != null) { pHigh = d.trV >= 2.8; pTxt = `TR ${fmt(d.trV, 1)} m/s (>=2.8)`; }
    const main = [
      { n: "e'", t: eTxt, v: eRed },
      { n: "E/e'", t: ee ? `E/e' ${ee.site} ${fmt(ee.v)} (>${ee.cut})` : '', v: eeHigh },
      { n: 'PASP/TR', t: pTxt, v: pHigh }
    ];
    const known = main.filter(m => m.v !== null);
    const abn = known.filter(m => m.v);
    const say = (t, v) => { const m = /^(.*) \(([^)]*)\)$/.exec(t); return m ? `${m[1]} ${v ? 'abnormal' : 'normal'} (abnormal if ${m[2]})` : `${t} ${v ? 'abnormal' : 'normal'}`; };
    lines.push('Primary: ' + (known.length ? known.map(m => say(m.t, m.v)).join('; ') : 'none available') + '.');
    const miss = main.filter(m => m.v === null).map(m => m.n);
    if (miss.length) lines.push('Not obtained: ' + miss.join(', ') + '.');

    // supplemental
    const sup = [];
    if (d.pvSD != null) sup.push({ t: `PV S/D ${fmt(d.pvSD, 2)} (<=0.67)`, v: d.pvSD <= 0.67 });
    if (d.lars != null) sup.push({ t: `LARS ${fmt(d.lars, 0)}% (<=18)`, v: d.lars <= 18 });
    if (d.laBig != null) sup.push({ t: `${d.laTxt} (>34)`, v: d.laBig });
    if (d.ivrt != null) sup.push({ t: `IVRT ${fmt(d.ivrt, 0)} ms (<=70)`, v: d.ivrt <= 70 });

    const EA = d.mvEA;
    let lap = null; // 'normal' | 'elevated' | 'indeterminate'
    let why = '';
    if (known.length === 3 && abn.length === 0) { lap = 'normal'; why = 'all primary variables normal'; }
    else if (known.length === 3 && abn.length === 3) { lap = 'elevated'; why = 'all three primary variables abnormal'; }
    else if (known.length === 3 && abn.length === 1 && eRed && EA != null && EA <= 0.8) { lap = 'normal'; why = "reduced e' only with E/A <=0.8"; }
    else if (known.length >= 2 && abn.length === 0) { lap = 'normal'; why = 'available primary variables normal (limited data)'; }
    else {
      if (sup.length) {
        const sp = sup.filter(x => x.v);
        lines.push('Additional: ' + sup.map(x => say(x.t, x.v)).join('; ') + '.');
        lap = sp.length ? 'elevated' : 'normal';
        why = sp.length ? 'additional variable(s) abnormal' : 'additional variables normal';
      } else {
        lap = 'indeterminate';
        why = known.length < 2 ? 'insufficient primary data' : 'mixed primary findings; no PV S/D, LARS, LAVI or IVRT available';
      }
    }
    let grade;
    if (lap === 'elevated') {
      if (EA == null) grade = 'Indeterminate';
      else grade = EA >= 2 ? OPT.grade2025[3] : OPT.grade2025[2];
    } else if (lap === 'normal') {
      grade = eRed ? OPT.grade2025[1] : OPT.grade2025[0];
    } else grade = OPT.grade2025[4];
    if (lap === 'elevated' && EA == null) grade = OPT.grade2025[4];
    lines.push(`LAP estimate: ${lap} (${why})` + (EA != null ? `; E/A ${fmt(EA, 2)}.` : '.'));
    return { lines, grade, opts: OPT.grade2025, title: 'ASE 2025' };
  }

  // ---------- note ----------

  // Regurgitation line: '' when not evaluated, unless a measurement implies a jet.
  function regurg(v, implied) {
    if (v && v !== NE) return v + '.';
    return implied || '';
  }

  // Tamponade findings as in-line descriptors: text before ' (', first letter lowered unless an abbreviation
  function tampList(arr) {
    return (arr || []).map(x => x.replace(/\s*\(.*$/, '')).map(x => /^[A-Z][a-z]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x).join(', ');
  }

  function buildNote(s, pre) {
    const d = pre ? pre.d : compute(s); const a = pre ? pre.a : autos(s, d); const P = k => pick(s, a, k);
    const o = []; const I = '    '; const I2 = '        ';
    const val = (k, dp) => (d[k] == null ? null : fmt(d[k], dp != null ? dp : (FIELDS[k] ? FIELDS[k].dp : 1)));
    const push = (cond, text) => { if (cond) o.push(text); };

    o.push('POCUS Cardiac/IVC+Lung:');
    o.push('- TTE was performed at bedside by myself' + (s.resident ? ' and resident.' : '.'));
    push(s.quality, '- Image Quality: ' + s.quality);
    const diff = (s.difficult || []).concat(s.difficultOther ? [s.difficultOther] : []);
    push(diff.length, '- Technically difficult due to: ' + diff.join(', '));
    push((s.views || []).length, '- Views obtained/attempted: ' + s.views.join(', '));
    push(s.purpose !== false, '- Main purpose of this study was to r/o obvious pathology requiring emergent intervention.');
    push(s.eduImages, '- Other images obtained for educational reasons.');
    o.push('- Findings:');

    // Pericardium
    if (s.effusion === 'Present') {
      o.push(I + 'There was a pericardial effusion:');
      push(s.effSize, I2 + 'Measure size in end-diastole: ' + s.effSize);
      push(s.effQuality, I2 + 'Quality of effusion: ' + s.effQuality);
      const loc = [s.effLocation, (s.effLocationText || '').trim()].filter(Boolean).join('; ');
      push(loc, I2 + 'Location of effusion: ' + loc);
      const tf = tampList(s.tampFor), ta = tampList(s.tampAgainst);
      const yes = s.tamponade === 'Yes';
      o.push(I2 + 'Suggestive of tamponade: ' + (yes ? 'Yes' : 'No') + (tf ? (yes ? ` (${tf})` : `. Isolated findings: ${tf}`) : ''));
      push(ta, I2 + 'Findings against tamponade: ' + ta);
    } else o.push(I + (s.physioEff ? 'Trace anechoic pericardial fluid, consistent with physiologic effusion. No pathologic pericardial effusion.' : 'There was no obvious pericardial effusion.'));
    push(s.epiFat, I + 'Epicardial fat present.');

    // LV
    o.push(I + 'LV');
    push(s.lvFunction, I2 + 'Function: grossly ' + s.lvFunction + ' appearing.');
    if (d.lvotVTI != null) o.push(I2 + `LVOT VTI ${val('lvotVTI')} cm` + (P('vtiCat') ? ` (${P('vtiCat')})` : ''));
    push(d.lvotD != null, I2 + `LVOT Diameter: ${val('lvotD', 2)} cm`);
    if (d.co != null) o.push(I2 + `CO: ${fmt(d.co, 1)} L/min (SV ${fmt(d.sv, 0)} mL x HR ${fmt(d.hr, 0)})`);
    else if (d.sv != null) o.push(I2 + `SV: ${fmt(d.sv, 0)} mL`);
    if (d.minDist != null) o.push(I2 + `Minute distance: ${fmt(d.minDist, 1)} m/min (VTI ${fmt(d.lvotVTI, 1)} cm x HR ${fmt(d.hr, 0)}; normal 9.7-20.5 m/min)`);
    if (d.svr != null) o.push(I2 + `SVR = 80 x (MAP ${fmt(d.map, 0)}${d.mapCalc ? ` [BP ${fmt(d.sbp, 0)}/${fmt(d.dbp, 0)}]` : ''} - CVP ${fmt(d.cvpUsed, 0)}${d.cvp == null ? ' [RAP est]' : ''}) / (CO ${fmt(d.co, 1)}) = ${fmt(d.svr, 0)}` + (P('svrCat') ? ` (${P('svrCat')})` : ''));
    if (d.epss != null) o.push(I2 + `EPSS ${val('epss')} mm` + (P('epssCat') ? ` (${P('epssCat')})` : ''));
    if (d.mapse != null) o.push(I2 + `MAPSE ${val('mapse')} mm` + (P('mapseCat') ? ` (${P('mapseCat')})` : ''));
    push(d.mvE != null, I2 + `E-Wave ${val('mvE')} cm/s`);
    push(d.mvA != null, I2 + `A-Wave ${val('mvA')} cm/s`);
    push(d.mvEA != null, I2 + `E/A Ratio ${fmt(d.mvEA, 2)}`);
    push(d.mvDecT != null, I2 + `E-wave DecT ${val('mvDecT')} ms`);
    const ep = [];
    if (d.ePrimeSep != null) ep.push(`septal ${fmt(d.ePrimeSep, 0)}`);
    if (d.ePrimeLat != null) ep.push(`lateral ${fmt(d.ePrimeLat, 0)}`);
    if (d.ePrimeAvg != null) ep.push(`average ${fmt(d.ePrimeAvg, 1)}`);
    push(ep.length, I2 + `E' ${ep.join(', ')} cm/s`);
    const er = [];
    if (d.EeSep != null) er.push(`septal ${fmt(d.EeSep, 1)}`);
    if (d.EeLat != null) er.push(`lateral ${fmt(d.EeLat, 1)}`);
    if (d.EeAvg != null) er.push(`average ${fmt(d.EeAvg, 1)}`);
    push(er.length, I2 + `E/E' Ratio ${er.join(', ')}`);

    // Diastology
    const dia = a._dia;
    const gsel = s.sel.grade || a.grade;
    const hasDia = d.mvE != null || d.ePrimeLat != null || d.ePrimeSep != null || s.sel.grade;
    if (hasDia) {
      o.push(`Diastology (${dia.title}):`);
      dia.lines.forEach(l => o.push(I + l));
      push(gsel, I + gsel);
    }

    // RV
    o.push(I + 'RV');
    push(s.rvFunction, I2 + 'Function ' + s.rvFunction);
    push(s.rvDil, I2 + (s.rvDil === 'None' ? 'No RV dilation (visual).' : `${s.rvDil} RV dilation (visual).`));
    if (d.tapse != null) o.push(I2 + `TAPSE ${val('tapse')} mm` + (P('tapseCat') ? ` (${P('tapseCat')})` : '') + ' [>=17 mm normal, <17 mm abnormal]');
    if (d.rvWall != null) o.push(I2 + `RV Wall Thickness: ${val('rvWall')} mm` + (P('rvWallCat') ? ` (${P('rvWallCat')})` : ''));
    push(d.rvS != null, I2 + `S' = ${val('rvS')} cm/s` + (P('sCat') ? ` (${P('sCat')})` : '') + ' [>=10 cm/s normal, <10 abnormal]');

    // IVC
    if (P('ivcCat') || d.ivcMax != null) {
      o.push(I + 'IVC: ' + (P('ivcCat') || ''));
      push(!s.sel.ivcCat && d.ivcWhy, I2 + 'Basis: ' + d.ivcWhy + '.');
      push(d.ivcMax != null, I2 + `IVC Max: ${val('ivcMax')} cm`);
      push(d.ivcMin != null, I2 + `IVC Min: ${val('ivcMin')} cm`);
      push(d.ivcCI != null, I2 + `CI: ${fmt(d.ivcCI, 0)}%` + (s.noSniff ? ' (quiet breathing, 20% cut-off)' : ''));
      push(d.tvEe != null, I2 + `Tricuspid E/e' ${fmt(d.tvEe, 1)}`);
      push(d.hvSD != null, I2 + `Hepatic vein S/D ${val('hvSD')}`);
    }

    // Lungs
    o.push(I + 'Lungs:');
    const pe = [];
    if (s.pleuralR && s.pleuralR !== 'None') pe.push(`a ${s.pleuralR.toLowerCase()} right pleural effusion`);
    if (s.pleuralL && s.pleuralL !== 'None') pe.push(`a ${s.pleuralL.toLowerCase()} left pleural effusion`);
    o.push(I2 + (pe.length ? `There was ${pe.join(' and ')}.` : 'There was no obvious pleural effusion.'));
    if (s.pleuralText && s.pleuralText.trim()) o.push(I2 + s.pleuralText.trim());
    o.push(I2 + (s.blines === 'None' ? 'B-lines were not present anteriorly bilaterally at upper BLUE-point' :
      `B-lines were present anteriorly at upper BLUE-point (${s.blines.toLowerCase()}).`));
    o.push(I2 + (s.sliding === 'Present bilaterally' ? 'Bilateral anterior lung sliding bilaterally present at upper BLUE-point (no PTX)' :
      `Lung sliding ${s.sliding.toLowerCase()} at upper BLUE-point.`));

    // Mitral
    o.push(I + 'Mitral Valve:');
    push(s.mac, I2 + 'Mitral annular calcification present.');
    const mr = [regurg(s.mr)];
    if (d.mrRatio != null) mr.push(`VTImitral/VTIlvot ${fmt(d.mrRatio, 2)}`);
    push(mr.filter(Boolean).length, I2 + mr.filter(Boolean).join(' '));
    let ms = s.ms + '.';
    // Calculated PHT and MVA are printed only when MS is marked present (220/PHT is not meaningful otherwise).
    const msOn = s.ms === 'MS present';
    if (d.mvPHT != null && (!d.mvPHTcalc || msOn)) ms += ` PHT ${fmt(d.mvPHT, 0)} ms` + (d.mvPHTcalc ? ` (0.29 x DecT ${val('mvDecT')} ms)` : '');
    if (d.mva != null && msOn) ms += ` MVA ${fmt(d.mva, 1)} cm2 (220/PHT)`;
    if (d.mvMeanPG != null) ms += ` Mean PG ${val('mvMeanPG')} mmHg` + (P('msCat') ? ` (${P('msCat').replace(/^Mean PG [^:]*: /, '')})` : '');
    o.push(I2 + ms);
    // Aortic
    o.push(I + 'Aortic Valve:');
    push(s.avBio, I2 + 'Bioprosthetic aortic valve present.');
    push(s.avMech, I2 + 'Mechanical aortic valve present.');
    const ar = [regurg(s.ar, d.arPHT != null && 'Aortic regurgitation: present.')];
    if (d.arPHT != null) ar.push(`PHT ${val('arPHT')} ms` + (P('arCat') ? ` (${P('arCat').replace(/^PHT [^:]*: /, '')})` : ''));
    push(ar.filter(Boolean).length, I2 + ar.filter(Boolean).join(' '));
    let as = s.as + '.';
    if (d.avVmax != null) as += ` Vpeak ${val('avVmax')} m/s`;
    if (d.avMeanPG != null) as += ` Mean PG ${val('avMeanPG')} mmHg`;
    if (d.avDI != null) as += ` DI ${fmt(d.avDI, 2)}` + (d.avDIcalc === 'vti' ? ` (LVOT VTI ${val('lvotVTI')} / AV VTI ${val('avVTI')} cm)`
      : d.avDIcalc === 'vel' ? ` (LVOT Vmax ${val('lvotVmax')} / AV Vmax ${val('avVmax')} m/s)` : '');
    if (s.as === 'AS present' && P('asCat')) as += ` (${P('asCat')})`;
    o.push(I2 + as);
    // Aortic root: measured > 4.0 cm = dilated; otherwise the visual checkbox
    if (d.aoRoot != null || s.aoRootDil || s.aoRootNl) {
      o.push(I + 'Aortic Root:');
      if (d.aoRoot != null) o.push(I2 + `Aortic root ${val('aoRoot')} cm` + (d.aoRoot > 4.0 ? ' (dilated, > 4.0 cm).' : ' (not dilated, <= 4.0 cm).'));
      else o.push(I2 + (s.aoRootDil ? 'Aortic root dilated (visual).' : 'No obvious aortic root dilation (visual).'));
    }
    // Tricuspid
    o.push(I + 'Tricuspid Valve:');
    const tr = regurg(s.tr, d.trGrad != null && 'Tricuspid regurgitation: present.');
    push(tr, I2 + tr);
    if (d.trGrad == null && d.tvE == null) o.push(I2 + 'TR velocity not obtained.');
    if (d.trGrad != null) {
      o.push(I2 + `TRmax: ${fmt(d.trGrad, 0)} mmHg` + (d.trV != null ? ` (TR Vmax ${fmt(d.trV, 2)} m/s)` : ''));
      if (d.spap != null) o.push(I2 + `sPAP (TRmax PG + RAP ${fmt(d.rap, 0)}) = ${fmt(d.spap, 0)} mmHg.` + (P('spapCat') ? ' ' + P('spapCat') : ''));
      else o.push(I2 + 'sPAP: RAP not estimated (no IVC assessment).');
    }
    if (d.tvE != null) o.push(I2 + `Tricuspid E-wave ${val('tvE')} cm/s`);
    // Pulmonic
    if (regurg(s.pr) || d.rvotVTI != null || d.prVmax != null || d.prEDV != null || d.mpap != null) {
      o.push(I + 'Pulmonic Valve:');
      push(regurg(s.pr), I2 + regurg(s.pr));
      push(d.rvotVTI != null, I2 + `RVOT VTI ${val('rvotVTI')} cm`);
      const rapTxt = `RAP ${fmt(d.rap, 0)}`;
      if (d.mpapPR != null) o.push(I2 + `mPAP (4 x PR peak vel ${val('prVmax')} m/s squared + ${rapTxt}) = ${fmt(d.mpapPR, 0)} mmHg.`);
      else if (d.prVmax != null) o.push(I2 + `PR peak velocity ${val('prVmax')} m/s; mPAP not estimated (no RAP).`);
      if (d.mpapS != null) o.push(I2 + `mPAP (0.61 x sPAP ${fmt(d.spap, 0)} + 2) = ${fmt(d.mpapS, 0)} mmHg.`);
      if (d.dpapPR != null) o.push(I2 + `dPAP (4 x PR end-diastolic vel ${val('prEDV')} m/s squared + ${rapTxt}) = ${fmt(d.dpapPR, 0)} mmHg.`);
      else if (d.prEDV != null) o.push(I2 + `PR end-diastolic velocity ${val('prEDV')} m/s; dPAP not estimated (no RAP).`);
      if (d.dpapPR == null && d.dpapCalc != null) o.push(I2 + `dPAP ((3 x mPAP ${fmt(d.mpap, 0)} - sPAP ${fmt(d.spap, 0)}) / 2) = ${fmt(d.dpapCalc, 0)} mmHg.`);
    }
    // LA / RA
    o.push(I + 'LA');
    o.push(I2 + s.la + '.' + (d.lavi != null ? ` LAVI ${val('lavi')} mL/m2` : s.la === 'LA dilated' ? ' LAVI visually > 34 mL/m2' : ''));
    o.push(I + 'RA');
    o.push(I2 + s.ra + '.');

    // Summary
    o.push('Summary:');
    if (s.summary && s.summary.trim()) s.summary.trim().split(/\n+/).forEach(l => o.push('- ' + l.trim()));
    const plump = d.ivcIdx >= 3 || (d.ivcMax != null && d.ivcMax > 2.1 && d.ivcCI != null && d.ivcCI < 50);
    if (s.blines === 'None' && !plump) o.push('- There were no obvious signs of fluid overload (B-lines, plump IVC)');
    else {
      const f = [];
      if (s.blines !== 'None') f.push(`B-lines (${s.blines.toLowerCase()})`);
      if (plump) f.push('plump IVC');
      o.push('- Signs of possible fluid overload: ' + f.join(', '));
    }
    o.push(s.sliding === 'Present bilaterally' ? '- There was no obvious anterior pneumothorax' :
      `- Lung sliding ${s.sliding.toLowerCase()}; evaluate for pneumothorax`);
    if (s.effusion !== 'Present') o.push('- There was no large pericardial effusion');
    else {
      const tf = tampList(s.tampFor), ta = tampList(s.tampAgainst);
      const yes = s.tamponade === 'Yes';
      let t = tf ? `findings suggestive of pericardial tamponade include: ${tf}` : yes ? 'suggestive of pericardial tamponade' : 'no findings suggestive of pericardial tamponade';
      if (ta) t += `; findings against: ${ta}`;
      o.push(`- There was a ${s.effSize ? s.effSize.replace(/\s*\(.*\)/, '') : ''} pericardial effusion`.replace(/\s+/g, ' ') + ` (${t})`);
    }
    if (s.extra && s.extra.trim()) o.push('- ' + s.extra.trim());
    return o.join('\n');
  }

  const api = { FIELDS, OPT, newStudy, parseOcr, splitLine, matchField, compute, autos, buildNote, convert };
  root.EchoCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
