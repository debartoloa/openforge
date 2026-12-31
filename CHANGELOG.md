# Changelog

Tutti i cambiamenti rilevanti di **OpenForge** sono documentati in questo file secondo il formato *Keep a Changelog* e Semantic Versioning.

## [0.17.0] - 2026-12-31

### Added
- **Controlli densità griglia (`+` / `−`) in modalità full screen dell'Anteprima 3D** (`preview3d.js`, `index.html`, `style.css`, `app.js`): accanto alla legenda `□ 1 quad. = X mm` compaiono i pulsanti per infittire (`+`, fino a `1 mm`) o de-infittire (`−`, fino a `50 mm`) la griglia in tempo reale, con limite automatico anti-lag (`≤ 200` divisioni) e aggiornamento immediato della legenda.

## [0.16.0] - 2026-12-31

### Added
- **Indicatore dinamico della scala griglia nel viewport 3D** (`preview3d.js`, `index.html`, `style.css`, `app.js`): accanto a `X Y Z↑ | Piano Z=0` compare `□ 1 quad. = X mm` con tooltip sulla misura complessiva del piano.
- Funzione pura `computeGridSpec()` con passi sempre tondi (`5`, `10`, `20`, `50 mm`) e divisioni pari simmetriche, coperta da test unitario in `tests/test_suite.mjs`.

## [0.15.8] - 2026-12-31

### Added
- Aggiunto pulsante **Copia** (`#btn-copy-scad`) nella toolbar principale dell'Editor OpenSCAD (tra *Pulisci & Incolla* e *Pulisci*), con feedback temporaneo *"Copiato!"*, gestione editor vuoto e funzione condivisa con il pulsante *Copia* della barra Notepad.

## [0.15.7] - 2026-12-30

### Fixed
- **Rilevamento aggiornamenti PWA più robusto (`app.js`):**
  - Aumentato timeout di `queryWorkerVersion` a 3 s e rimossa la soppressione silenziosa se il worker in `waiting` non risponde in tempo.
  - Aggiunto controllo anche sulla versione del `controller` attivo (nel caso il SW sia già passato a una versione più nuova rispetto alla pagina aperta).
  - Aggiunto controllo automatico periodico ogni 60 s a scheda visibile e controllo manuale immediato cliccando sul badge versione in alto.

## [0.15.6] - 2026-12-30

### Fixed
- Aggiunto listener `mouseenter` / `mouseleave` (`.scroll-hover` + `scrollTop = scrollTop`) sui riquadri scrollabili in `app.js` per forzare su Chromium il repaint istantaneo del thumb della scrollbar al solo passaggio del mouse, senza bisogno di cliccare.

## [0.15.5] - 2026-12-30

### Changed
- Pulsanti **Espandi / Riduci** uniformati come icona flottante quadrata (`38×38px`, solo icona) nell'angolo **in basso a destra** dentro entrambi i riquadri: **Editor OpenSCAD** (`.editor-wrapper`) e **Anteprima 3D** (`.preview-viewport`).

## [0.15.4] - 2026-12-30

### Fixed
- **Visibilità immediata del thumb scrollbar al solo passaggio del mouse (`style.css`):** usato `box-shadow: inset 0 0 0 10px var(--scrollbar-thumb)` su `::-webkit-scrollbar-thumb` così Chromium ridisegna istantaneamente il cursore stondato al solo `:hover` sul riquadro, senza dover prima cliccare all'interno.

## [0.15.3] - 2026-12-30

### Changed
- Spostato il pulsante **Espandi / Riduci** dell'Editor OpenSCAD dalla barra superiore all'angolo in basso a destra nel footer del riquadro (accanto al badge *Zero override nascosti*).

## [0.15.2] - 2026-12-30

### Changed
- **Scrollbar sempre visibile in modalità Full Screen dell'Editor** (`style.css`): quando l'editor OpenSCAD è espanso a tutto schermo (`.panel-editor.is-fullscreen`), la barra di scorrimento resta sempre visibile in tinta ciano (mantenendo invece l'auto-hide nella vista normale).

## [0.15.1] - 2026-12-30

### Fixed
- **Blocco aggiornamento Service Worker dopo eliminazione modelli Galleria (`sw.js`):** rimossi i singoli file dinamici `models/*.scad` e `models/previews/*.png` da `PRECACHE_ASSETS` (che causavano un 404 atomico in `cache.addAll()` quando un modello veniva eliminato dal repo, impedendo l'installazione delle nuove versioni PWA). Aggiunta verifica automatica in `tests/test_suite.mjs` su tutti gli asset in `PRECACHE_ASSETS`.
- Reso più evidente il pulsante **Espandi / Riduci** dell'Editor OpenSCAD con bordo/icona ciano ed etichetta testuale esplicita.

## [0.15.0] - 2026-12-30

### Added
- **Editor codice OpenSCAD a schermo intero modale (modalità Notepad):** pulsante **Espandi / Riduci** nell'header dell'editor (`#btn-editor-expand`) con vista modale fullscreen (`is-fullscreen`), chiusura via icona, backdrop o `Esc`.
- **Barra strumenti Notepad** (`#editor-notepad-bar` + `editorTools.js`): **Trova** con contatore occorrenze e navigazione `↑` / `↓` (`Ctrl+F`), toggle **Maiuscole/Minuscole (`Aa`)**, **Sostituisci** e **Sostituisci tutto** (`Ctrl+H`), **Vai a riga** (`Ctrl+G`), toggle **A capo automatico**, **Copia tutto**, pulsante rapido **Compila** in fullscreen e indicatore **`Riga X, Col Y`** in tempo reale nel footer dell'editor.
- Test unitari dedicati per `editorTools.js` in `tests/test_suite.mjs`.

## [0.14.5] - 2026-12-30

### Fixed
- Corretta la scomparsa automatica delle scrollbar (`style.css`): rimossi `:focus` e `.panel:hover` (che le lasciavano visibili anche col mouse fuori dal riquadro) e applicato `:hover::-webkit-scrollbar-thumb` direttamente sull'elemento scrollabile per un nascondimento immediato in uscita del mouse su Chromium.

## [0.14.4] - 2026-12-30

### Changed
- Spessore delle scrollbar aumentato da `11px` a `14px` (`style.css`).

## [0.14.3] - 2026-12-30

### Changed
- **Scrollbar più grandi e comode da afferrare** (`style.css`): spessore aumentato da `7px` a `11px` e lunghezza minima del thumb (`min-height` / `min-width`) impostata a `44px`.

## [0.14.2] - 2026-12-30

### Fixed
- Risolta la mancata visibilità delle scrollbar auto-hide su Chrome/Edge 121+: sostituito `@supports not selector(::-webkit-scrollbar)` (che valutava `true` per falso negativo in Chromium disattivando `::-webkit-scrollbar*`) con `@supports (-moz-appearance: none)` dedicato solo a Firefox e pilotato il colore del thumb via custom property CSS `--sb-thumb` su `.panel:hover` / `:hover` / `:focus`.

## [0.14.1] - 2026-12-30

### Changed
- **Scrollbar personalizzate auto-hide in tinta col tema** (`style.css`): rimosse le barre grigie/bianche native con freccette; nei riquadri scrollabili interni (Editor `.scad`, Console/Log, modali e Galleria) la scrollbar resta invisibile a riposo e riappare sottile e arrotondata in ciano solo al passaggio del mouse nel riquadro (supporto Chromium/Safari + fallback `@supports not selector(::-webkit-scrollbar)` per Firefox).

## [0.14.0] - 2026-12-30

### Added
- **Pulsante cestino di eliminazione su ogni card della Galleria** (`btn-card-delete`) con modale di conferma esplicita (`#delete-modal`): rimuove il modello dalla copia locale IndexedDB e, se il token GitHub è configurato, elimina `models/<file>.scad`, l'anteprima PNG e aggiorna `models/catalog.json` sul repository.
- **Allineamento bidirezionale GitHub ↔ Locale (`Allinea GitHub`)** con archivio locale **IndexedDB** (`localStore.js`):
  - Scarica automaticamente i modelli nuovi presenti su GitHub ma mai scaricati in locale.
  - Mostra la modale di conferma per singolo modello (`#sync-modal`) quando un modello su GitHub è più recente della copia locale oppure quando un modello modificato in locale andrebbe a sovrascrivere la versione su GitHub (con scelta per singolo elemento anche in caso di conflitto).
- Tracciamento automatico delle modifiche locali ai modelli aperti dalla Galleria con badge ambra `Mod. locale`.

### Changed
- **Griglia Galleria compatta a 4 colonne** su desktop (`> 1120px`), 3 su laptop (`820–1120px`), 2 su tablet (`540–820px`) e 1 su mobile, con card, tipografia e azioni più snelle (`Apri` | `Compila` | icona cestino).

## [0.13.0] - 2026-12-30

### Added
- Pulsante flottante **Espandi / Riduci a tutto schermo** direttamente nell'angolo in alto a destra del canvas **Anteprima 3D**, con vista modale fullscreen (`is-fullscreen`), controlli completi (orbit, zoom, pan, Centra, Griglia, Wireframe) e chiusura tramite icona, backdrop o tasto `Esc`.

## [0.12.1] - 2026-12-30

### Changed
- Layout comandi Hero ristrutturato: **Compila** è ora un pulsante quadrato dominante a sinistra del blocco azioni, affiancato a destra da **Anteprima rapida**, **Scarica .3MF / .STL** e **Salva su GitHub**.
- Migliorato l'impatto visivo di **Salva su GitHub** con gradiente smeraldo/ciano, bordo luminoso e icona evidenziata.

## [0.12.0] - 2026-12-30

### Added
- Pulsante **Salva su GitHub** con icona nel Hero Command Banner e modale dedicata (`githubSync.js`) per caricare direttamente dal browser il file `models/<id>.scad`, l'anteprima 3D PNG dal viewport WebGL (`preview3d.captureSnapshotBase64()`) e aggiornare automaticamente `models/catalog.json` tramite GitHub REST API.
- Gestione credenziali GitHub (Owner, Repository, Branch, Personal Access Token) salvate solo in locale (`localStorage`) con opzione mostra/nascondi token, checkbox di salvataggio e pulsante **Rimuovi token**.
- `preserveDrawingBuffer: true` in `preview3d.js` per consentire la cattura istantanea dell'anteprima 3D.

## [0.11.1] - 2026-12-30

### Changed
- Rimossa la dicitura tecnica `$fn ≤ 16` dal toggle, dal badge *Bozza* e dai log UI: ora mostrano etichette essenziali e chiare (`Anteprima rapida` / `Bozza`).

## [0.11.0] - 2026-12-30

### Added
- **Modalità Anteprima rapida (`$fn ≤ 16`) attiva di default:** switch dedicato nel Hero Command Banner che riduce in modo non distruttivo `$fn`, `fn_res`, `$fa` e `$fs` su una copia in memoria (`applyFastPreviewResolution()` in `threeMF.js`), preservando commenti, stringhe e poligoni bassi (es. `$fn = 6`).
- Badge ambra espliciti **`Bozza · $fn ≤ 16`** sull'header di Anteprima 3D e **`Bozza (export: qualità piena)`** su Riepilogo Mesh quando la mesh visualizzata è a bassa risoluzione.
- **Export sempre a qualità piena:** cliccando **Scarica .3MF** o **Scarica .STL** da una bozza, OpenForge ricompila automaticamente il codice originale a qualità piena, aggiorna la vista e scarica il file; se già a qualità piena riutilizza i buffer pronti senza ricalcolare.

## [0.10.0] - 2026-12-29

### Changed
- Restyling visivo completo dell'interfaccia (**Studio 3D & .SCAD** + **Galleria Modelli**):
  - Header sticky con barra di navigazione centrale a pillole (`Studio 3D & .SCAD` / `Galleria Modelli`) e icona brand con glow smeraldo/ciano.
  - Nuovo **Hero Command Banner** in cima allo Studio con nome file, stato FSM integrato e pulsanti **Compila**, **Scarica .3MF** e **Scarica .STL** subito accessibili above-the-fold.
  - Viewport **Anteprima 3D** ampliato (`400px`) come protagonista della colonna destra.
  - **Galleria Modelli** promossa a vista dedicata a pagina intera (3 colonne su desktop) con pillole categoria ambra, badge stato smeraldo e badge dimensioni monospace ciano.

## [0.9.0] - 2026-12-29

### Added
- **Anteprime 3D statiche automatiche** (`models/previews/*.png`) in ogni card della Galleria (`gallery.js` + `style.css`), con badge categoria/dimensioni in overlay e fallback pulito se mancanti.
- Script zero-dipendenze `scripts/generate_previews.mjs` che compila automaticamente ogni nuovo `.scad` di `models/catalog.json` via `openscad-wasm` + Liberation Fonts e rasterizza una miniatura isometrica 480×300 (2× SSAA, Z-buffer, griglia `Z = 0`, luci CAD e spigoli).
- Precache offline delle miniature PNG in `sw.js` (`openforge-v0.9.0`) e validazione PNG automatica in `tests/test_suite.mjs`.

## [0.8.0] - 2026-12-29

### Added
- **Galleria Modelli SCAD** (`gallery.js` + `models/catalog.json` + `models/*.scad`): modale apribile dal pulsante **Galleria** nell'header (con badge conteggio), ricerca in tempo reale, filtri per categoria dinamici e pulsanti **Carica** e **Carica e Compila** su ogni card.
- Catalogo iniziale salvato nel repository (`models/`): `vape_dock.scad`, `01_doppio_tubolare_traliccio.scad`, `02_manicotto_giunto_linea.scad`, `03_giunto_terminale_clip.scad`, `cubo_smussato_test.scad`.
- Precache offline di `gallery.js`, `models/catalog.json` e tutti i modelli `.scad` in `sw.js` (`openforge-v0.8.0`).
- Test automatici di integrità del catalogo `models/catalog.json`, esistenza/validità di tutti i file `.scad` referenziati e filtri di `gallery.js`.

## [0.7.0] - 2026-12-29

### Fixed
- Risolto il bug per cui il nodo OpenSCAD `text()` spariva silenziosamente nell'anteprima 3D e negli export `.stl`/`.3mf`: `openscad-wasm@0.0.4` ha `fontconfig` attivo ma senza `fonts.conf` né font `.ttf` montati nel FS virtuale.

### Added
- Inclusi localmente i font **Liberation Fonts 2.1.5** (`SIL OFL 1.1`) in `assets/fonts/` (`LiberationSans` Regular/Bold/Italic/BoldItalic + `LiberationMono-Regular`), precachati da `sw.js` e montati automaticamente in `/fonts` + `/fonts/fonts.conf` (con alias `sans-serif`/`Arial`/`Helvetica`/`monospace` e fallback catch-all `Liberation Sans`) a ogni compilazione in `worker.js`.
- Classificazione intelligente `stderr` in `worker.js` (`classifyStderrLine`): declassa il rumore benigno WASM (es. `Could not initialize localization`) e mette in chiara evidenza eventuali warning/errori su font, glifi mancanti o booleane degeneri.
- Chiave di compilazione deterministica `computeCompileKey(code, fontSignature)` in `threeMF.js` + invalidazione automatica della mesh/export precedente in `app.js` a ogni modifica del sorgente `.scad`.

## [0.6.2] - 2026-12-29

### Changed
- Migliorata l'estrazione automatica del titolo/nome file in `extractFilenameFromScad()` (`threeMF.js`): oltre ai riferimenti espliciti `.scad`, rileva titoli etichettati (`Titolo:`, `Title:`, `Nome:`, `Modello:`, `Pezzo A:`, ecc.) oppure la prima riga di commento descrittiva utile ignorando separatori, autore, licenza e data.

## [0.6.1] - 2026-12-29

### Changed
- Rimosso il pulsante **Esempio** dalla toolbar dell'editor.
- L'editor salva automaticamente l'ultimo codice inserito (e l'eventuale nome file) in `localStorage` e lo ricarica all'avvio successivo.

## [0.6.0] - 2026-12-29

### Added
- Pulsante **Pulisci & Incolla** nella toolbar dell'editor: legge gli appunti, verifica in modo euristico che il contenuto sia compatibile con OpenSCAD (`validateScadClipboard()` in `threeMF.js`) **prima** di svuotare l'editor, preserva il codice esistente in caso di contenuto non valido o permessi negati e aggiorna automaticamente il nome file.

## [0.5.3] - 2026-12-26

### Fixed
- Migliorata la leggibilità delle facce inferiori (`Z < 0`) nel viewport 3D (`preview3d.js`): aggiunta una luce direzionale morbida dal basso (`bottomLight`), calibrato il colore inferiore della `HemisphereLight` (`0x475569`) e rafforzato il contrasto di `EdgesGeometry` (`0x0c4a6e`, opacità `0.65`).

## [0.5.2] - 2026-12-26

### Fixed
- Eliminato il falso positivo del toast **"Nuova versione di OpenForge disponibile!"** dopo un deploy: `app.js` interroga il Service Worker in attesa via `GET_VERSION` e mostra il banner **solo** se la versione del SW è diversa da `APP_VERSION`. Se la pagina è già aggiornata (via network-first), il nuovo SW viene attivato silenziosamente senza toast e senza reload; `controllerchange` ricarica la pagina una sola volta e solo dopo il clic su **Aggiorna ora**.

## [0.5.1] - 2026-12-26

### Changed
- Pulsante principale rinominato da **"Compila ed Esporta .3MF"** a **"Compila"**: rimosso il download automatico a fine compilazione, così l'utente può ispezionare il modello in anteprima 3D e scegliere quando scaricare `.3mf` o `.stl`.

## [0.5.0] - 2026-12-26

### Added
- Anteprima 3D interattiva (`preview3d.js`) basata su **Three.js `0.170.0`** + **`OrbitControls`** caricati via `importmap` CDN (zero-build-step).
- Orientamento **Z-up** coerente con OpenSCAD e slicer 3D, griglia dinamica sul piano `Z = 0`, assi X/Y/Z colorati e auto-inquadramento isometrico.
- Illuminazione studio CAD dark sci-fi con `EdgesGeometry` per evidenziare spigoli, fori e dettagli.
- Controlli rapidi **Centra**, **Griglia** e **Wireframe**, overlay di attesa/placeholder/errore WebGL e logging diagnostico senza bloccare l'export `.3mf`/`.stl`.
- `create3mfBlob()` in `threeMF.js` restituisce anche `meshData` già parsata per evitare qualsiasi doppio parsing o ricompilazione.

## [0.4.2] - 2026-12-25

### Fixed
- Ripristinato correttamente `position: sticky; top: 0; z-index: 100` su `.app-header` sostituendo `overflow-x: hidden` con `overflow-x: clip` su `html, body`, con sfondo semi-trasparente scuro + `backdrop-filter: blur(12px)` e bordo inferiore netto.

## [0.4.1] - 2026-12-25

### Changed
- Rilascio patch di test (`v0.4.1`) per verificare il rilevamento automatico dell'aggiornamento PWA (`openforge-v0.4.1`) e il toast `SKIP_WAITING`.

## [0.4.0] - 2026-12-25

### Added
- Controllo automatico degli aggiornamenti PWA tramite Service Worker all'avvio e su `visibilitychange` (`updateViaCache: 'none'` e `cache: 'no-store'` per la navigazione HTML).
- Indicatore discreto `"Controllo..."` vicino al badge versione durante la verifica e logging non bloccante in console se offline.
- Toast animato `"Nuova versione di OpenForge disponibile!"` con pulsanti **Aggiorna ora** (`SKIP_WAITING` + spinner + reload automatico su `controllerchange`) e **Più tardi**.

## [0.3.0] - 2026-12-25

### Added
- Rilevamento automatico del nome file di output dal codice `.scad`: priorità a file caricato da disco/drag&drop, quindi commenti nelle prime righe (es. `// nome_file.scad` o `// File: nome_file.scad`), con fallback `Untitled` e protezione dalle sovrascritture se l'utente ha modificato il nome manualmente.

## [0.2.0] - 2026-12-25

### Changed
- Progetto rinominato da **SCAD2MF** a **OpenForge** in UI (`index.html`), `manifest.json`, log (`app.js`), `sw.js` (`openforge-v0.2.0`), script di avvio e documentazione.

### Added
- Esportazione in **`.stl`** oltre a **`.3mf`** riutilizzando la stessa compilazione `openscad-wasm` (zero ricompilazioni) tramite i pulsanti dedicati **Scarica .3MF** e **Scarica .STL** con lo stesso nome file impostato dall'utente.
- Riquadro **Dimensione .STL** nel Riepilogo Mesh.

## [0.1.0] - 2026-12-25

### Added
- Prima release PWA zero-build-step (Vanilla HTML5, CSS3, ES6+ JS) pronta per GitHub Pages.
- Editor OpenSCAD monospace con drag & drop, caricamento file `.scad`, supporto `Tab`, pulsanti `Esempio` e `Pulisci`.
- Esempio precaricato `cubo_smussato_test.scad` (20 × 20 × 15 mm).
- Motore di compilazione `openscad-wasm@0.0.4` isolato in Module Web Worker (`worker.js`) con nuova istanza pulita a ogni compilazione e zero flag `-D` nascosti.
- Modulo ES6 `threeMF.js` per parsing STL (Binary e ASCII), deduplicazione vertici, bounding box `X × Y × Z` e impacchettamento archivio `.3mf` standard con `JSZip@3.10.1`.
- Macchina a stati esplicita (FSM) con spinner, stati di attesa, pulsante export disabilitato durante loading/compilazione e banner di errore persistente con pulsante `Riprova`.
- Pannello Console / Log per `stdout`, `stderr`, warning ed errori con copia e pulizia rapida.
- Riepilogo mesh (dimensioni in mm, triangoli, vertici, dimensione `.3mf`, tempo di compilazione).
- Icone PWA PNG reali (`192×192`, `512×512`, `180×180` inline Base64), `manifest.json` relativo, `sw.js` Network-First e flusso in-app `Installa App`.
- Script di avvio locale `start.bat` e `start.sh`.
- Suite di test CLI automatici in `tests/` (`test_suite.mjs`, `run_all.sh`).
- Documentazione `README.md` e `THIRD_PARTY_LICENSES.md`.
