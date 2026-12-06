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
| MAPSE | Reduced if < 10 mm |
| TAPSE | Low if < 17 mm |
| RV free wall | <= 5 mm normal, 5-10 mm acute, > 10 mm chronic |
| IVC | 2.1 cm and 50% collapse; RAP 3 / 8 / 8 / 15 |
| SVR | 80 x (MAP - CVP) / CO; CVP defaults to RAP estimate; < 700 low, > 1500 high |
| sPAP | 4v^2 + RAP; > 40 mild, > 50 moderate, > 60 severe |
| E/e' single site | lateral > 13, septal > 15, average > 14 |
| 2016 Algorithm #1 | septal e' < 7 or lateral e' < 10, E/e', TR > 2.8, LAVI > 34; > 50% positive = DD |
| 2025 LAP | e' reduced (septal <= 6, lateral <= 7, average <= 6.5), E/e', PASP >= 35 or TR >= 2.8; then PV S/D <= 0.67, LARS <= 18%, LAVI > 34, IVRT <= 70 |

Tests: `node tests/core.test.js`
