# OpenForge

Progressive Web App **zero-build-step** (Vanilla HTML5, CSS3, ES6+ JavaScript) che converte codice OpenSCAD (`.scad`) in file **`.3mf`** e **`.stl`** pronti per la stampa 3D, **100% lato client** senza server e senza override nascosti dei parametri.

**Versione corrente:** `v0.15.2` (pre-release)

## Funzionalità principali

- **Zero override nascosti:** il codice scritto nell'editor viene passato integralmente a `openscad-wasm` senza flag `-D` nascosti e con una nuova istanza WASM pulita a ogni compilazione.
- **Compilazione in Web Worker con font nativi per `text()`:** `openscad-wasm@0.0.4` gira in un thread separato (`worker.js`) con `fontconfig` e i font **Liberation Sans / Mono 2.1.5** (`SIL OFL 1.1`) montati nel FS virtuale (`/fonts/fonts.conf`), più fallback automatico così `text()` non fallisce mai in silenzio.
- **Chiave di compilazione & anti-mesh obsoleta:** ogni modifica al sorgente `.scad` o al testo calcola una nuova `compileKey` e invalida l'export precedente, impedendo di scaricare per errore una vecchia mesh.
- **Anteprima rapida predefinita con export sempre a qualità piena:** lo switch **Anteprima rapida** è attivo di default per velocizzare la compilazione durante le modifiche (senza alterare l'editor e preservando poligoni bassi); cliccando **Scarica .3MF** o **Scarica .STL** da una bozza, OpenForge ricompila automaticamente alla qualità piena originale prima del download.
- **Doppia esportazione `.3mf` e `.stl` senza ricompilare:** una singola compilazione a qualità piena genera la mesh STL e impacchetta il `.3mf` via **JSZip** (`threeMF.js`); puoi scaricare entrambi i formati con lo stesso nome file impostato in UI.
- **Anteprima 3D interattiva (Three.js + OrbitControls):** viewport Z-up con piano `Z = 0`, assi X/Y/Z, inquadramento automatico, illuminazione CAD dark sci-fi, linee spigoli e controlli rapidi **Centra**, **Griglia** e **Wireframe** — riutilizza la mesh già parsata senza ricompilare.
- **Salvataggio diretto su GitHub (`Salva su GitHub`):** carica il `.scad` in `models/`, cattura e carica l'anteprima 3D PNG dal viewport WebGL (`models/previews/`) e aggiorna automaticamente `models/catalog.json` tramite GitHub REST API, con salvataggio opzionale delle credenziali (Personal Access Token + owner/repo/branch) in `localStorage`.
- **Galleria Modelli SCAD compatta (4 colonne), eliminazione e allineamento GitHub (`models/`):** catalogo versionato sul repository (`models/catalog.json` + file `.scad`) con griglia compatta a 4 card per riga su desktop, ricerca testuale, filtri per categoria, pulsanti **Apri**, **Compila** ed **Elimina** (icona cestino con conferma), mirror locale in **IndexedDB** (`localStore.js`) e pulsante **Allinea GitHub** (download automatico dei nuovi modelli da GitHub, conferma esplicita per singolo modello prima di sovrascrivere copie locali o aggiornare/sovrascrivere file su GitHub).
- **Feedback asincrono & Log trasparente:** FSM esplicita con stati di attesa, spinner, pulsanti disabilitati durante il lavoro, banner di errore persistente con causa specifica (incluso numero di riga se presente) e console `stdout`/`stderr`.
- **Riepilogo mesh:** dimensioni `X × Y × Z` in mm, numero di triangoli/vertici, peso dei file `.3mf` / `.stl` e tempo di compilazione.
- **Editor codice a schermo intero modale (modalità Notepad):** pulsante **Espandi / Riduci** sull'editor `.scad` con barra strumenti integrata per **Trova** (`Ctrl+F`), **Sostituisci / Sostituisci tutto** (`Ctrl+H`), **Maiuscole/Minuscole (`Aa`)**, **Vai a riga** (`Ctrl+G`), toggle **A capo automatico**, **Copia**, **Compila** rapido e indicatore `Riga / Colonna` in tempo reale.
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
├── gallery.js              # Galleria Modelli SCAD (4 col, eliminazione, allineamento GitHub)
├── githubSync.js           # Salvataggio, eliminazione e sync modelli via GitHub REST API
├── localStore.js           # Mirror locale IndexedDB e pianificazione sync bidirezionale
├── editorTools.js          # Utility Notepad (Trova, Sostituisci, Vai a riga, Riga/Colonna)
├── manifest.json           # Web App Manifest (percorsi relativi)
├── sw.js                   # Service Worker Network-First
├── start.bat / start.sh    # Script di avvio server locale cross-platform
├── models/                 # Galleria modelli .scad, catalog.json e anteprime statiche previews/*.png
├── scripts/                # Generatore automatico miniature 3D (generate_previews.mjs)
├── assets/icons/           # Icone PWA PNG reali (192, 512, 180)
├── assets/fonts/           # Liberation Fonts 2.1.5 (.ttf + OFL-LICENSE.txt) per text()
├── tests/                  # Suite test CLI automatici
├── README.md
├── CHANGELOG.md
└── THIRD_PARTY_LICENSES.md
```

## Aggiungere un nuovo modello alla Galleria

1. Copia il file `.scad` nella cartella `models/` (es. `models/mio_supporto.scad`).
2. Aggiungi la relativa voce nell'array `models` di `models/catalog.json` (`id`, `title`, `file`, `category`, `dimensions`, `description`, `tags`, `added`).
3. Genera automaticamente la sua miniatura 3D statica eseguendo:
   ```bash
   node scripts/generate_previews.mjs
   ```
   *(usa `--force` per rigenerare tutte le miniature; compila con `openscad-wasm` + font Liberation e salva `models/previews/<id>.png`)*.
4. Aggiungi `./models/mio_supporto.scad` e `./models/previews/<id>.png` a `PRECACHE_ASSETS` in `sw.js`, esegui `node tests/test_suite.mjs` e fai push.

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
