# Echo Note

Turns photos of the GE Venue measurement report into a POCUS cardiac/IVC/lung note in my Epic template format.

- **Android app** (`android/`): takes a photo or picks images, runs on-device OCR (ML Kit, bundled model, offline), fills the form, and posts the study encrypted to this repo.
- **Viewer** (`docs/`, GitHub Pages): the same page on a PC. "Load latest" pulls and decrypts the posted study; "Copy note" copies the text for Epic.

## Privacy

- Photos are deleted from the app cache right after OCR and are never uploaded.
- Only allowlisted measurement labels are kept (see `FIELDS` in `docs/core.js`). Names, MRNs and dates have no matching label and are discarded.
- Posted data is AES-256-GCM encrypted in the browser/app with a key derived from your passphrase (PBKDF2-SHA256, 310k iterations). The passphrase never leaves the device. The file lives at `data/<slot>.enc.json` on the `data` branch and is overwritten on each post.

## Setup

1. Repo secrets (once): `KEYSTORE_B64` and `KEYSTORE_PASSWORD` so every APK build is signed with the same key (updates install over the old version).
2. Install the APK from the latest Release on the phone.
3. Create a fine-grained token: GitHub > Settings > Developer settings > Fine-grained tokens. Repository access: only `echo-note`. Permissions: Contents = Read and write. Paste it into the app's Settings with a passphrase.
4. On the PC, open https://nescionesum.github.io/echo-note/, enter the same passphrase in Settings (no token needed).

## Thresholds used for auto-selection (override any dropdown)

| Item | Rule |
|---|---|
| LVOT VTI | Low if < 18 cm |
| EPSS | Abnormal if > 7 mm |
| MAPSE | Reduced if < 8 mm; normal if >= 12 mm (female) or >= 14 mm (male, also used when sex not set); borderline between |
| TAPSE | Low if < 17 mm |
| RV S' | Low if < 10 cm/s |
| RV free wall | <= 5 mm normal, 5-10 mm acute, > 10 mm chronic |
| IVC / RAP (ASE 2025 right heart, Fig 3) | Sniff: <= 2.1 cm and >= 50% collapse = 3; > 2.1 cm and < 50% = 15 (20 if > 2.5 cm with dilated hepatic veins and spontaneous contrast/reflux checked); otherwise indeterminate. Quiet respiration: 20% cut-off; <= 2.1 cm: >= 20% = 3, < 20% = 8; > 2.1 cm: >= 20% = 8, < 20% = 15. Positive pressure ventilation: collapse ignored, treated as indeterminate. Small/collapsed (< 3) is manual |
| Indeterminate RAP | Secondary indices: tricuspid E/e' > 6, hepatic vein S/D < 1, restrictive RV filling, IAS bulging into LA, RA dilated. Any present = 15; TV E/e' and HV S/D both measured and normal with none present = 3; otherwise 8. Basis printed in the note when auto |
| LAVI | Measured LAVI > 34 positive. Without a measurement, the "LAVI > 34 (visual)" checkbox (mirrors LA dilated in Atria) counts as positive; not dilated counts as not obtained |
| MS by mean PG (EAE/ASE) | < 5 mmHg mild, 5-10 moderate, > 10 severe |
| MAP | Entered directly, or (SBP + 2 x DBP) / 3 when left blank and SBP/DBP entered |
| SVR | 80 x (MAP - CVP) / CO; CVP defaults to RAP estimate; < 700 low, > 1500 high |
| VTImitral/VTIlvot | Calculated from MV VTI and LVOT VTI; > 1.4 = severe MR (form hint only) |
| sPAP | 4v^2 + RAP; > 40 mild, > 50 moderate, > 60 severe |
| MV PHT / MVA | PHT entered, else 0.29 x E-wave DecT; MVA = 220 / PHT. Calculated PHT and MVA printed only when MS present |
| Aortic root | Measured > 4.0 cm = dilated (overrides the visual checkboxes in the note) |
| Dimensionless index | Entered, else LVOT VTI / AV VTI (preferred), else LVOT Vmax / AV Vmax; method printed in the note |
| mPAP | 4 x PR peak velocity^2 + RAP when measured; otherwise 0.61 x sPAP + 2 (Chemla). Both printed when available. > 20 mmHg flagged on screen |
| dPAP | 4 x PR end-diastolic velocity^2 + RAP when measured; otherwise (3 x mPAP - sPAP) / 2 |
| E/e' single site | lateral > 13, septal > 15, average > 14 |
| 2016 Algorithm #1 | septal e' < 7 or lateral e' < 10, E/e', TR > 2.8, LAVI > 34; > 50% positive = DD |
| 2025 LAP | e' reduced (septal <= 6, lateral <= 7, average <= 6.5), E/e', PASP >= 35 or TR >= 2.8; then PV S/D <= 0.67, LARS <= 18%, LAVI > 34, IVRT <= 70 |

## Note output

- MAPSE and MR ratio reference text shows in the form only. The note carries the value and its category, e.g. `MAPSE 5 mm (Reduced)`, `No obvious MR. VTImitral/VTIlvot 1.50`. TAPSE, RV S', AS and tricuspid E-wave lines still include their cutoffs.
- Regurgitation (mitral, aortic, tricuspid, pulmonic) defaults to "Not evaluated", which is left out of the note. Any other selection prints as chosen.
- A measurement that requires a jet overrides "Not evaluated": TR Vmax or TR max PG prints `Tricuspid regurgitation: present.`; AR PHT prints `Aortic regurgitation: present.` An explicit dropdown choice always wins.
- Clear (top bar) and New study (Settings) both reset the study; tap twice to confirm.
- The Pulmonic Valve heading is printed only when PR is evaluated or RVOT VTI is entered.

Tests: `node tests/core.test.js`
