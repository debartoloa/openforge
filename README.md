# OpenForge

Progressive Web App **zero-build-step** (Vanilla HTML5, CSS3, ES6+ JavaScript) che converte codice OpenSCAD (`.scad`) in file **`.3mf`** e **`.stl`** pronti per la stampa 3D, **100% lato client** senza server e senza override nascosti dei parametri.

**Versione corrente:** `v0.7.0` (pre-release)

## Funzionalità principali

- **Zero override nascosti:** il codice scritto nell'editor viene passato integralmente a `openscad-wasm` senza flag `-D` nascosti e con una nuova istanza WASM pulita a ogni compilazione.
- **Compilazione in Web Worker con font nativi per `text()`:** `openscad-wasm@0.0.4` gira in un thread separato (`worker.js`) con `fontconfig` e i font **Liberation Sans / Mono 2.1.5** (`SIL OFL 1.1`) montati nel FS virtuale (`/fonts/fonts.conf`), più fallback automatico così `text()` non fallisce mai in silenzio.
- **Chiave di compilazione & anti-mesh obsoleta:** ogni modifica al sorgente `.scad` o al testo calcola una nuova `compileKey` e invalida l'export precedente, impedendo di scaricare per errore una vecchia mesh.
- **Doppia esportazione `.3mf` e `.stl` senza ricompilare:** una singola compilazione genera la mesh STL e impacchetta il `.3mf` via **JSZip** (`threeMF.js`); puoi scaricare entrambi i formati con lo stesso nome file impostato in UI.
- **Anteprima 3D interattiva (Three.js + OrbitControls):** viewport Z-up con piano `Z = 0`, assi X/Y/Z, inquadramento automatico, illuminazione CAD dark sci-fi, linee spigoli e controlli rapidi **Centra**, **Griglia** e **Wireframe** — riutilizza la mesh già parsata senza ricompilare.
- **Feedback asincrono & Log trasparente:** FSM esplicita con stati di attesa, spinner, pulsanti disabilitati durante il lavoro, banner di errore persistente con causa specifica (incluso numero di riga se presente) e console `stdout`/`stderr`.
- **Riepilogo mesh:** dimensioni `X × Y × Z` in mm, numero di triangoli/vertici, peso dei file `.3mf` / `.stl` e tempo di compilazione.
- **Drag & Drop & file `.scad`:** caricamento diretto, tasto `Tab` nell'editor, esempio precaricato e pulsante `Pulisci`.
- **Pronta per GitHub Pages & PWA:** `manifest.json` relativo, `sw.js` Network-First, icone PNG `192×192`, `512×512` e `apple-touch-icon` inline Base64.

## Struttura file

```text
openforge/
├── index.html              # Struttura UI e meta tag PWA/iOS
├── style.css               # Tema dark sci-fi / high-tech responsive
├── app.js                  # Controller UI e macchina a stati (FSM)
├── worker.js               # Module Web Worker per openscad-wasm@0.0.4
├── threeMF.js              # Parser STL e generatore archivio .3mf (JSZip)
├── preview3d.js            # Anteprima 3D interattiva (Three.js + OrbitControls)
├── manifest.json           # Web App Manifest (percorsi relativi)
├── sw.js                   # Service Worker Network-First
├── start.bat / start.sh    # Script di avvio server locale cross-platform
├── assets/icons/           # Icone PWA PNG reali (192, 512, 180)
├── assets/fonts/           # Liberation Fonts 2.1.5 (.ttf + OFL-LICENSE.txt) per text()
├── tests/                  # Suite test CLI automatici
├── README.md
├── CHANGELOG.md
└── THIRD_PARTY_LICENSES.md
```

## Avvio locale

I Module Web Worker e il Service Worker richiedono HTTP/HTTPS (non `file://`):

- **Windows:** esegui `start.bat`
- **Linux / macOS:** esegui `./start.sh`
- Oppure manualmente: `python -m http.server 8080` e apri `http://localhost:8080/`

## Test CLI

```bash
node tests/test_suite.mjs
```

Oppure su Linux/macOS/Git Bash: `./tests/run_all.sh`.

## Licenze di terze parti

Vedi [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md) per i dettagli su `openscad-wasm@0.0.4` (`GPL-2.0`), `JSZip@3.10.1` (`MIT`), `three@0.170.0` (`MIT`) e `Liberation Fonts 2.1.5` (`SIL OFL 1.1`).
