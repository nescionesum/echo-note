// Minimal regression tests for docs/core.js (run: node tests/core.test.js)
const assert = require('assert');
const C = require('../docs/core.js');
const page = require('./fixtures/ge-venue-doppler.json');

const r = C.parseOcr([page]);
const want = { mvE: 57, mvA: 58, mvEA: 0.97, ePrimeLat: 8, EeLat: 7.26, lvotVTI: 22.8, hr: 61, mvDecT: 145 };
for (const k in want) assert.strictEqual(r.values[k] && r.values[k].v, want[k], k);

// No identifiers survive: a header row with a name/MRN is ignored.
const hdr = C.parseOcr([{ lines: [{ t: 'DOE, JOHN MRN 12345678', x: 0, y: 0, w: 300, h: 20, a: 0 },
  { t: 'DOB 01/02/1950', x: 0, y: 30, w: 200, h: 20, a: 0 }] }]);
assert.deepStrictEqual(Object.keys(hdr.values), []);
assert.deepStrictEqual(hdr.unmatched, []);

// Calculations
const s = C.newStudy();
Object.assign(s.v, { lvotVTI: 20, lvotD: 2.0, hr: 100, map: 65, ivcMax: 2.4, ivcMin: 2.2, trVmax: 3 });
const d = C.compute(s);
assert.ok(Math.abs(d.co - 6.28) < 0.01, 'CO');
assert.strictEqual(d.rap, 15, 'RAP plump IVC');
assert.strictEqual(d.spap, 51, 'sPAP');
assert.ok(Math.abs(d.svr - 80 * 50 / d.co) < 0.01, 'SVR');
assert.strictEqual(d.minDist, 20, 'minute distance');
const md = C.newStudy(); Object.assign(md.v, { lvotVTI: 18, hr: 80 });
assert.ok(Math.abs(C.compute(md).minDist - 14.4) < 1e-9, 'minute distance without LVOT diameter');

// 2016 grading: E/A >= 2 -> grade 3
const g = C.newStudy(); g.myoDisease = true; Object.assign(g.v, { mvE: 100, mvA: 40 });
assert.ok(/Grade 3/.test(C.autos(g, C.compute(g)).grade));
// 2025: reduced e', high E/e', high TR -> elevated LAP, E/A<2 -> grade 2
const h = C.newStudy(); h.guideline = '2025'; Object.assign(h.v, { mvE: 90, mvA: 80, ePrimeSep: 5, trVmax: 3.0 });
assert.ok(/Grade 2/.test(C.autos(h, C.compute(h)).grade));
// 2025: all normal -> normal
const n = C.newStudy(); n.guideline = '2025'; Object.assign(n.v, { mvE: 70, mvA: 50, ePrimeLat: 12, ePrimeSep: 9, trVmax: 2.2 });
assert.ok(/^Normal/.test(C.autos(n, C.compute(n)).grade));

assert.ok(C.buildNote(s).startsWith('POCUS Cardiac/IVC+Lung:'));
console.log('core tests passed');

// Regurgitation: 'Not evaluated' is the default and stays out of the note
const rg = C.newStudy();
let note = C.buildNote(rg);
assert.ok(!/Not evaluated|regurgitation|obvious (MR|AR|TR|PR)/.test(note), 'NE omitted');
assert.ok(!/Pulmonic Valve/.test(note), 'empty pulmonic section omitted');
// TR velocity implies TR; AR PHT implies AR
Object.assign(rg.v, { trVmax: 2.5, arPHT: 400 });
note = C.buildNote(rg);
assert.ok(/Tricuspid regurgitation: present\./.test(note), 'TR implied');
assert.ok(/Aortic regurgitation: present\. PHT 400 ms/.test(note), 'AR implied');
// explicit choice wins and prints
rg.tr = 'No obvious TR'; rg.pr = 'PR present'; rg.mr = 'No obvious MR';
note = C.buildNote(rg);
assert.ok(/No obvious TR\./.test(note) && /PR present\./.test(note) && /No obvious MR\./.test(note));
console.log('regurgitation tests passed');

// MAP from SBP/DBP; direct MAP wins
const bp = C.newStudy(); Object.assign(bp.v, { sbp: 120, dbp: 60 });
assert.strictEqual(C.compute(bp).map, 80, 'MAP from BP');
bp.v.map = 70; assert.strictEqual(C.compute(bp).map, 70, 'direct MAP wins');
console.log('MAP tests passed');

// IVC -> RAP (ASE 2025, Figure 3)
const mk = (max, min, o) => { const x = Object.assign(C.newStudy(), o || {}); Object.assign(x.v, { ivcMax: max, ivcMin: min }, (o && o.v) || {}); return x; };
const rap = (max, min, o) => C.compute(mk(max, min, o)).rap;
assert.strictEqual(rap(1.8, 0.8), 3, 'normal, collapsing');
assert.strictEqual(rap(1.8, 1.5), 8, 'indeterminate, no secondary indices');
assert.strictEqual(rap(2.4, 1.0), 8, 'dilated, collapsing = indeterminate');
assert.strictEqual(rap(2.3, 2.1), 15, 'dilated, not collapsing');
assert.strictEqual(rap(2.8, 2.6), 15, '> 2.5 without hepatic vein findings stays 15');
assert.strictEqual(rap(2.8, 2.6, { hvCongest: true }), 20, '> 2.5 with hepatic vein findings');
// indeterminate resolved by secondary indices
assert.strictEqual(rap(1.8, 1.5, { v: { tvE: 70, tvEprime: 10 } }), 15, "TV E/e' > 6 upgrades");
assert.strictEqual(rap(1.8, 1.5, { v: { tvE: 40, tvEprime: 10, hvSD: 1.4 } }), 3, 'both normal downgrades');
assert.strictEqual(rap(1.8, 1.5, { v: { hvSD: 1.4 } }), 8, 'one normal index: unclear');
assert.strictEqual(rap(1.8, 1.5, { ra: 'RA dilated' }), 15, 'RA enlargement upgrades');
// quiet respiration (unable to sniff)
assert.strictEqual(rap(1.8, 1.4, { noSniff: true }), 3, 'normal, >= 20%');
assert.strictEqual(rap(1.8, 1.6, { noSniff: true }), 8, 'normal, < 20%');
assert.strictEqual(rap(2.4, 1.8, { noSniff: true }), 8, 'dilated, >= 20%');
assert.strictEqual(rap(2.4, 2.2, { noSniff: true }), 15, 'dilated, < 20%');
// ventilated: collapse ignored, secondary indices decide
assert.strictEqual(rap(1.8, 0.8, { ppv: true }), 8, 'PPV, no indices');
assert.strictEqual(rap(1.8, 0.8, { ppv: true, rvRestrictive: true }), 15, 'PPV, restrictive filling');
const leg = C.newStudy(); leg.sel.ivcCat = 'IVC > 2.1cm; <50% compression with sniff likely RAP 15 mmHg';
assert.strictEqual(C.compute(leg).rap, 15, 'legacy selection');
assert.ok(/Basis: IVC 1\.8 cm \(<= 2\.1\), 17% collapse with sniff \(< 50%\): indeterminate; secondary indices present \(tricuspid E\/e' 7\.0\): upgraded\./
  .test(C.buildNote(mk(1.8, 1.5, { v: { tvE: 70, tvEprime: 10 } }))), 'basis line');

// MS by mean PG
const msg = pg => { const x = C.newStudy(); x.v.mvMeanPG = pg; return C.buildNote(x); };
assert.ok(/Mean PG 3\.0 mmHg \(mild MS if present\)/.test(msg(3)));
assert.ok(/Mean PG 5\.0 mmHg \(moderate MS\)/.test(msg(5)));
assert.ok(/Mean PG 12\.0 mmHg \(severe MS\)/.test(msg(12)));
console.log('IVC and MS tests passed');

// Visual LA dilation counts as LAVI > 34 when no LAVI measured
const la = C.newStudy(); la.la = 'LA dilated'; Object.assign(la.v, { mvE: 70, mvA: 60, ePrimeSep: 9, ePrimeLat: 12, trVmax: 2.5 });
assert.ok(/LAVI visually > 34 \(positive if >34\)/.test(C.buildNote(la)), 'visual LA in 2016');
assert.ok(/LA dilated\. LAVI visually > 34 mL\/m2/.test(C.buildNote(la)), 'LA line');
la.la = 'No obvious LA dilation'; assert.ok(/Not obtained:.*LAVI/.test(C.buildNote(la)), 'not dilated = not obtained');
console.log('LA tests passed');

// Valves: MAC, AR auto by PHT, AS auto grade and DI
const vv = C.newStudy(); vv.mac = true; vv.ar = 'Moderate AR'; vv.tr = 'Torrential TR'; vv.as = 'AS present';
Object.assign(vv.v, { arPHT: 150, avVmax: 3.2, avMeanPG: 42, lvotVTI: 20, avVTI: 100, tvE: 110 });
note = C.buildNote(vv);
assert.ok(/Mitral annular calcification present\./.test(note), 'MAC');
assert.ok(/Moderate AR\. PHT 150 ms \(severe AR\)/.test(note), 'AR PHT auto');
assert.ok(/Vpeak 3\.20 m\/s Mean PG 42 mmHg DI 0\.20 \(LVOT VTI 20\.0 \/ AV VTI 100\.0 cm\) \(Severe AS\)/.test(note), 'AS auto: most severe');
assert.ok(/Torrential TR\./.test(note) && !/= severe/.test(note), 'TR torrential, no thresholds');
const v2 = C.newStudy(); v2.v.avVmax = 2.0; assert.strictEqual(C.autos(v2, C.compute(v2)).asCat, 'No significant AS');
v2.v = { avMeanPG: 10 }; assert.strictEqual(C.autos(v2, C.compute(v2)).asCat, 'No more than mild AS');
v2.v = { avVmax: 2.8, avMeanPG: 15 }; assert.strictEqual(C.autos(v2, C.compute(v2)).asCat, 'Mild AS');
console.log('valve tests passed');
const v3 = C.newStudy(); v3.v.avVmax = 4.2;
assert.ok(!/Severe AS/.test(C.buildNote(v3)), 'AS grade hidden unless AS present');
v3.as = 'AS present'; assert.ok(/AS present\. Vpeak 4\.20 m\/s \(Severe AS\)/.test(C.buildNote(v3)), 'AS grade shown');
console.log('AS print tests passed');

// Pericardial tamponade descriptors
const tp = C.newStudy(); tp.effusion = 'Present'; tp.effSize = 'moderate (10-20mm)';
note = C.buildNote(tp);
assert.ok(/Suggestive of tamponade: No$/m.test(note), 'tamponade default No');
assert.ok(/- There was a moderate pericardial effusion \(no findings suggestive of pericardial tamponade\)/.test(note));
tp.tamponade = 'Yes'; tp.tampFor = [C.OPT.tampFor[0], C.OPT.tampFor[1], C.OPT.tampFor[2]];
note = C.buildNote(tp);
assert.ok(/- There was a moderate pericardial effusion \(findings suggestive of pericardial tamponade include: swinging heart, RVdC, RAsC\)/.test(note), note);
assert.ok(/Suggestive of tamponade: Yes \(swinging heart, RVdC, RAsC\)/.test(note));
assert.ok(!/tamponade/.test(C.buildNote(C.newStudy())), 'no effusion: no tamponade text');
console.log('tamponade tests passed');

// GE Venue IVC 2D measurement page: "IVC Diam Min/Max" with value and m1 columns
const ivcPage = { lines: [
  { t: 'IVC Diam Min', x: 185, y: 880, w: 270, h: 40, a: 0 }, { t: '1.0 cm', x: 725, y: 880, w: 135, h: 40, a: 0 },
  { t: 'Av', x: 985, y: 880, w: 60, h: 40, a: 0 }, { t: '1.0', x: 1185, y: 880, w: 90, h: 40, a: 0 },
  { t: 'IVC Diam Max', x: 185, y: 935, w: 280, h: 40, a: 0 }, { t: '1.2 cm', x: 725, y: 935, w: 135, h: 40, a: 0 },
  { t: 'Av', x: 985, y: 935, w: 60, h: 40, a: 0 }, { t: '1.2', x: 1185, y: 935, w: 90, h: 40, a: 0 },
  { t: 'IVC CI', x: 185, y: 990, w: 120, h: 40, a: 0 }, { t: '0.17', x: 700, y: 990, w: 85, h: 40, a: 0 }] };
const ri = C.parseOcr([ivcPage]);
assert.strictEqual(ri.values.ivcMin.v, 1.0, 'IVC Diam Min');
assert.strictEqual(ri.values.ivcMax.v, 1.2, 'IVC Diam Max');
assert.strictEqual(C.parseOcr([{ lines: [{ t: 'IVC Diam Max 2.3 cm', x: 0, y: 0, w: 300, h: 20, a: 0 }] }]).values.ivcMax.v, 2.3);
console.log('GE IVC page test passed');

// Prosthetic aortic valve
const pv = C.newStudy(); pv.avBio = true;
assert.ok(/Aortic Valve:\n\s+Bioprosthetic aortic valve present\./.test(C.buildNote(pv)));
pv.avBio = false; pv.avMech = true;
assert.ok(/Mechanical aortic valve present\./.test(C.buildNote(pv)) && !/Bioprosthetic/.test(C.buildNote(pv)));
assert.ok(!/aortic valve present/.test(C.buildNote(C.newStudy())));
console.log('prosthetic AV tests passed');

// GE pulmonic trace: PV VTI -> RVOT VTI; other PV rows ignored
const pvr = C.parseOcr([{ lines: [
  { t: 'PV Vmax', x: 195, y: 1185, w: 170, h: 40, a: 0 }, { t: '0.71 m/s', x: 668, y: 1185, w: 165, h: 40, a: 0 },
  { t: 'PV maxPG', x: 195, y: 1285, w: 210, h: 40, a: 0 }, { t: '2.02 mmHg', x: 668, y: 1285, w: 220, h: 40, a: 0 },
  { t: 'PV VTI', x: 200, y: 1440, w: 125, h: 40, a: 0 }, { t: '12.5 cm', x: 670, y: 1440, w: 150, h: 40, a: 0 },
  { t: 'Av', x: 930, y: 1440, w: 60, h: 40, a: 0 }, { t: '12.5', x: 1130, y: 1440, w: 90, h: 40, a: 0 }] }]);
assert.strictEqual(pvr.values.rvotVTI.v, 12.5, 'PV VTI');
assert.deepStrictEqual(pvr.unmatched, []);
console.log('PV VTI test passed');

// Epicardial fat
const ef = C.newStudy(); ef.epiFat = true;
assert.ok(/no obvious pericardial effusion\.\n\s+Epicardial fat present\./.test(C.buildNote(ef)));
assert.ok(!/Epicardial fat/.test(C.buildNote(C.newStudy())));
console.log('epicardial fat test passed');

// Physiologic pericardial fluid
const pf = C.newStudy(); pf.physioEff = true;
assert.ok(/Trace anechoic pericardial fluid, consistent with physiologic effusion\. No pathologic pericardial effusion\./.test(C.buildNote(pf)));
assert.ok(!/no obvious pericardial effusion/.test(C.buildNote(pf)));
pf.effusion = 'Present';
assert.ok(!/physiologic effusion/.test(C.buildNote(pf)));
console.log('physiologic pericardial fluid test passed');

// PA pressures: PR-based and sPAP-based
const pa = C.newStudy(); pa.sel.ivcCat = C.OPT.ivcCat[1]; // RAP 3
Object.assign(pa.v, { prVmax: 2.16, prEDV: 1.2, trVmax: 3.0 });
let dp = C.compute(pa);
assert.ok(Math.abs(dp.mpapPR - (4 * 2.16 * 2.16 + 3)) < 1e-9 && Math.abs(dp.dpapPR - (4 * 1.44 + 3)) < 1e-9);
assert.ok(Math.abs(dp.spap - 39) < 1e-9 && Math.abs(dp.mpapS - (0.61 * 39 + 2)) < 1e-9);
let nt = C.buildNote(pa);
assert.ok(/Pulmonic Valve:\n.*mPAP \(4 x PR peak vel 2\.16 m\/s squared \+ RAP 3\) = 22 mmHg\./.test(nt), nt);
assert.ok(/mPAP \(0\.61 x sPAP 39 \+ 2\) = 26 mmHg\./.test(nt));
assert.ok(/dPAP \(4 x PR end-diastolic vel 1\.20 m\/s squared \+ RAP 3\) = 9 mmHg\./.test(nt));
const pb = C.newStudy(); pb.sel.ivcCat = C.OPT.ivcCat[1]; pb.v.trVmax = 3.0;
dp = C.compute(pb); // sPAP 39, mPAP 25.79, dPAP (77.37-39)/2
assert.ok(Math.abs(dp.dpap - (3 * (0.61 * 39 + 2) - 39) / 2) < 1e-9);
assert.ok(/dPAP \(\(3 x mPAP 26 - sPAP 39\) \/ 2\) = 19 mmHg\./.test(C.buildNote(pb)));
assert.strictEqual(C.matchField('PR Vmax'), 'prVmax');
assert.ok(!/Pulmonic Valve/.test(C.buildNote(C.newStudy())));
console.log('PA pressure tests passed');

// Dimensionless index: VTI preferred, velocity fallback, entered value wins
const di = C.newStudy(); Object.assign(di.v, { lvotVmax: 0.9, avVmax: 3.6 });
let dd = C.compute(di); assert.ok(Math.abs(dd.avDI - 0.25) < 1e-9 && dd.avDIcalc === 'vel');
di.as = 'AS present';
assert.ok(/DI 0\.25 \(LVOT Vmax 0\.90 \/ AV Vmax 3\.60 m\/s\)/.test(C.buildNote(di)));
Object.assign(di.v, { lvotVTI: 20, avVTI: 50 });
dd = C.compute(di); assert.ok(Math.abs(dd.avDI - 0.4) < 1e-9 && dd.avDIcalc === 'vti');
assert.ok(/DI 0\.40 \(LVOT VTI 20\.0 \/ AV VTI 50\.0 cm\)/.test(C.buildNote(di)));
di.v.avDI = 0.3; dd = C.compute(di); assert.ok(dd.avDI === 0.3 && !dd.avDIcalc);
console.log('DI tests passed');

// RV dilation (visual)
const rd = C.newStudy();
assert.ok(!/RV dilation/.test(C.buildNote(rd)));
rd.rvDil = 'Moderate'; assert.ok(/Function grossly normal\n\s+Moderate RV dilation \(visual\)\./.test(C.buildNote(rd)));
rd.rvDil = 'None'; assert.ok(/No RV dilation \(visual\)\./.test(C.buildNote(rd)));
console.log('RV dilation tests passed');

// Aortic root
const ar = C.newStudy();
assert.ok(!/Aortic Root/.test(C.buildNote(ar)));
ar.aoRootDil = true; assert.ok(/Aortic Root:\n\s+Aortic root dilated \(visual\)\./.test(C.buildNote(ar)));
ar.v.aoRoot = 4.3; assert.ok(/Aortic root 4\.3 cm \(dilated, > 4\.0 cm\)\./.test(C.buildNote(ar)));
ar.v.aoRoot = 3.4; assert.ok(/Aortic root 3\.4 cm \(not dilated, <= 4\.0 cm\)\./.test(C.buildNote(ar)));
assert.strictEqual(C.matchField('Ao Root Diam'), 'aoRoot');
assert.strictEqual(C.parseOcr([{ lines: [{ t: 'Ao Root Diam 36 mm', x: 0, y: 0, w: 300, h: 20, a: 0 }] }]).values.aoRoot.v, 3.6);
assert.strictEqual(C.matchField('Ao Vmax'), 'avVmax');
console.log('aortic root tests passed');

// DecT in the LV block; PHT = 0.29 x DecT; MVA = 220/PHT only printed with MS present
const mt = C.newStudy(); Object.assign(mt.v, { mvE: 120, mvA: 90, mvDecT: 760 });
let mdt = C.compute(mt);
assert.ok(Math.abs(mdt.mvPHT - 220.4) < 1e-9 && mdt.mvPHTcalc && Math.abs(mdt.mva - 220 / 220.4) < 1e-9);
let mnt = C.buildNote(mt);
assert.ok(/E\/A Ratio 1\.33\n\s+E-wave DecT 760 ms/.test(mnt), mnt);
assert.ok(!/PHT|MVA/.test(mnt));
mt.ms = 'MS present'; mnt = C.buildNote(mt);
assert.ok(/MS present\. PHT 220 ms \(0\.29 x DecT 760 ms\) MVA 1\.0 cm2 \(220\/PHT\)/.test(mnt), mnt);
mt.v.mvPHT = 110; mnt = C.buildNote(mt);
assert.ok(/MS present\. PHT 110 ms MVA 2\.0 cm2 \(220\/PHT\)/.test(mnt), mnt);
mt.ms = 'No obvious MS'; assert.ok(/No obvious MS\. PHT 110 ms/.test(C.buildNote(mt)));
console.log('DecT/PHT tests passed');
