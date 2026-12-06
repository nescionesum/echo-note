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

// IVC -> RAP (ASE 2025)
const ivc = (max, min, noSniff) => { const x = C.newStudy(); x.noSniff = !!noSniff; Object.assign(x.v, { ivcMax: max, ivcMin: min }); return C.compute(x).rap; };
assert.strictEqual(ivc(1.8, 0.8), 3, 'normal, collapsing');
assert.strictEqual(ivc(1.8, 1.5), 8, 'normal, not collapsing = indeterminate');
assert.strictEqual(ivc(2.4, 1.0), 8, 'dilated, collapsing = indeterminate');
assert.strictEqual(ivc(2.3, 2.1), 15, 'dilated > 2.1');
assert.strictEqual(ivc(2.8, 2.6), 20, 'dilated > 2.5');
assert.strictEqual(ivc(1.8, 1.4, true), 3, 'no sniff: 22% >= 20%');
const leg = C.newStudy(); leg.sel.ivcCat = 'IVC > 2.1cm; <50% compression with sniff likely RAP 15 mmHg';
assert.strictEqual(C.compute(leg).rap, 15, 'legacy selection');
const tv = C.newStudy(); Object.assign(tv.v, { tvE: 70, tvEprime: 10, ivcMax: 2 }); assert.strictEqual(C.compute(tv).tvEe, 7);
assert.strictEqual(ivc(1.8, 1.5, false), 8, 'sniff: 17% < 50%');
console.log('IVC tests passed');
