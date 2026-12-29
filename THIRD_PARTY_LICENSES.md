# Third-Party Licenses

OpenForge carica via CDN le seguenti librerie open source senza includerne i sorgenti nel repository.

## openscad-wasm (`0.0.4`)
- **Origine:** `https://cdn.jsdelivr.net/npm/openscad-wasm@0.0.4/openscad.js`
- **Licenza:** GNU General Public License v2.0 (`GPL-2.0`)
- **Uso:** Compilazione lato client del codice OpenSCAD (`.scad`) in mesh STL dentro un Web Worker (`worker.js`).
- **Nota:** Licenza confermata esplicitamente dall'utente prima dell'integrazione.

## JSZip (`3.10.1`)
- **Origine:** `https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js`
- **Licenza:** Dual license `MIT` / `GPLv3` (utilizzata sotto **MIT License**)
- **Uso:** Generazione e compressione DEFLATE dell'archivio `.3mf` (`[Content_Types].xml`, `_rels/.rels`, `3D/3dmodel.model`) in `threeMF.js`.

## Three.js (`0.170.0`)
- **Origine:** `https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js` e `examples/jsm/controls/OrbitControls.js`
- **Licenza:** **MIT License**
- **Uso:** Rendering WebGL e navigazione 3D interattiva (orbit, zoom, pan) nell'anteprima del modello compilato (`preview3d.js`).

## Liberation Fonts (`2.1.5`)
- **Origine:** `https://github.com/liberationfonts/liberation-fonts` (file `.ttf` inclusi in `assets/fonts/` insieme a `OFL-LICENSE.txt`)
- **Licenza:** **SIL Open Font License 1.1 (`OFL-1.1`)**
- **Uso:** Montati nel filesystem virtuale Emscripten (`/fonts` + `fonts.conf`) dentro `worker.js` per il supporto nativo del nodo OpenSCAD `text()` (Regular, Bold, Italic, BoldItalic, Mono) anche offline.
