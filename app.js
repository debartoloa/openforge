/**
 * OpenForge — Controller principale (Vanilla ES6+ Module, Zero Build Step)
 * Architettura FSM esplicita + Web Worker OpenSCAD WASM + Export .3MF / .STL lato client.
 */

import {
  create3mfBlob,
  sanitizeFilename,
  extractFilenameFromScad,
  validateScadClipboard,
  computeCompileKey,
  applyFastPreviewResolution,
} from './threeMF.js?v=0.17.0';
import { createPreview3D } from './preview3d.js?v=0.17.0';
import { createGalleryController } from './gallery.js?v=0.17.0';
import { createGitHubSyncController } from './githubSync.js?v=0.17.0';
import {
  findMatches,
  replaceAllMatches,
  getLineColFromIndex,
  getRangeForLine,
} from './editorTools.js?v=0.17.0';

export const APP_VERSION = 'v0.17.0';
const COMPILE_TIMEOUT_MS = 90000;
const STORAGE_KEY_CODE = 'openforge_last_scad';
const STORAGE_KEY_FILENAME = 'openforge_last_filename';

const EXAMPLE_SCAD = `// cubo_smussato_test.scad — Esempio OpenForge v0.17.0 (20 x 20 x 15 mm)
// Tutto ciò che vedi qui viene compilato esattamente così, senza override nascosti.

larghezza = 20;
profondita = 20;
altezza = 15;
raggio_smusso = 2.5;
$fn = 28;

module cubo_smussato(x, y, z, r) {
  dx = x / 2 - r;
  dy = y / 2 - r;
  dz = z / 2 - r;

  hull() {
    for (sx = [-dx, dx], sy = [-dy, dy], sz = [-dz, dz]) {
      translate([sx, sy, sz])
        sphere(r = r);
    }
  }
}

translate([0, 0, altezza / 2])
  cubo_smussato(larghezza, profondita, altezza, raggio_smusso);
`;

// Macchina a Stati Finiti (FSM) esplicita
const AppState = Object.freeze({
  BOOTING: 'BOOTING',
  LOADING_WASM: 'LOADING_WASM',
  READY: 'READY',
  COMPILING: 'COMPILING',
  PACKAGING_3MF: 'PACKAGING_3MF',
  SUCCESS: 'SUCCESS',
  ERROR: 'ERROR',
});

const STATE_LABELS = Object.freeze({
  [AppState.BOOTING]: { pill: 'Avvio...', label: 'Inizializzazione interfaccia...', sub: 'Preparazione worker OpenSCAD.' },
  [AppState.LOADING_WASM]: { pill: 'Caricamento WASM', label: 'Caricamento motore OpenSCAD WASM...', sub: 'Download iniziale dal CDN (potrebbe richiedere qualche secondo).' },
  [AppState.READY]: { pill: 'Pronto', label: 'Motore OpenSCAD pronto', sub: 'Premi "Compila" per generare il modello.' },
  [AppState.COMPILING]: { pill: 'Compilazione...', label: 'Compilazione geometria in corso...', sub: 'Esecuzione in Web Worker (UI non bloccata).' },
  [AppState.PACKAGING_3MF]: { pill: 'Generazione .3MF', label: 'Generazione archivio 3MF...', sub: 'Creazione XML standard e compressione ZIP.' },
  [AppState.SUCCESS]: { pill: 'Completato', label: 'Modello pronto (.3MF e .STL)', sub: 'Puoi scaricare entrambi i formati senza ricompilare.' },
  [AppState.ERROR]: { pill: 'Errore', label: 'Operazione interrotta', sub: 'Leggi il pannello errore e il log per i dettagli.' },
});

// Stato applicativo
let currentState = AppState.BOOTING;
let worker = null;
let engineReady = false;
let activeJobId = 0;
let activeCompileKey = null;
let workerFontSignature = 'liberation-2.1.5';
let compileTimer = null;
let lastCompiled = null; // { compileKey, qualityMode, threeMfBlob, stlBlob }
let fastPreviewEnabled = true;
let pendingExportFormat = null; // null | '3mf' | 'stl'
let deferredInstallPrompt = null;
let filenameManuallyEdited = false;
let loadedFileBaseName = null;
let preview3d = null;
let previewHasMesh = false;
let previewGridVisible = true;
let previewWireframe = false;
let previewFullscreen = false;
let editorFullscreen = false;
let notepadOpen = false;
let replaceRowOpen = false;
let findCaseSensitive = false;
let editorWordWrap = true;
let findMatchesCache = [];
let findActiveIndex = -1;
let gallery = null;
let githubSync = null;
let activeGalleryModel = null;
let localEditSaveTimer = null;

// Riferimenti DOM
const el = {
  versionBadge: document.getElementById('version-badge'),
  footerVersion: document.getElementById('footer-version'),
  statusPill: document.getElementById('status-pill'),
  statusPillText: document.getElementById('status-pill-text'),
  stateCard: document.getElementById('state-card'),
  stateLabel: document.getElementById('state-label'),
  stateSub: document.getElementById('state-sub'),

  editorPanel: document.getElementById('editor-panel'),
  editorFsBackdrop: document.getElementById('editor-fs-backdrop'),
  editor: document.getElementById('scad-editor'),
  editorWrapper: document.getElementById('editor-wrapper'),
  editorStats: document.getElementById('editor-stats'),
  editorCursorPos: document.getElementById('editor-cursor-pos'),
  fileInput: document.getElementById('file-input'),
  btnLoadFile: document.getElementById('btn-load-file'),
  btnClearPaste: document.getElementById('btn-clear-paste'),
  btnCopyScad: document.getElementById('btn-copy-scad'),
  btnClear: document.getElementById('btn-clear'),
  btnEditorFindToggle: document.getElementById('btn-editor-find-toggle'),
  btnEditorExpand: document.getElementById('btn-editor-expand'),
  iconEditorExpand: document.getElementById('icon-editor-expand'),
  iconEditorCollapse: document.getElementById('icon-editor-collapse'),
  labelEditorExpand: document.getElementById('label-editor-expand'),

  editorNotepadBar: document.getElementById('editor-notepad-bar'),
  editorFindInput: document.getElementById('editor-find-input'),
  editorFindCount: document.getElementById('editor-find-count'),
  btnFindPrev: document.getElementById('btn-find-prev'),
  btnFindNext: document.getElementById('btn-find-next'),
  btnFindCase: document.getElementById('btn-find-case'),
  btnReplaceToggle: document.getElementById('btn-replace-toggle'),
  editorGotoInput: document.getElementById('editor-goto-input'),
  btnEditorGoto: document.getElementById('btn-editor-goto'),
  btnEditorWrap: document.getElementById('btn-editor-wrap'),
  btnEditorCopy: document.getElementById('btn-editor-copy'),
  btnEditorCompileFs: document.getElementById('btn-editor-compile-fs'),
  btnNotepadClose: document.getElementById('btn-notepad-close'),
  editorReplaceRow: document.getElementById('editor-replace-row'),
  editorReplaceInput: document.getElementById('editor-replace-input'),
  btnReplaceOne: document.getElementById('btn-replace-one'),
  btnReplaceAll: document.getElementById('btn-replace-all'),

  outputName: document.getElementById('output-filename'),
  btnFastPreview: document.getElementById('btn-fast-preview'),
  btnExport: document.getElementById('btn-export'),
  btnDownload3mf: document.getElementById('btn-download-3mf'),
  btnDownloadStl: document.getElementById('btn-download-stl'),
  previewDraftBadge: document.getElementById('preview-draft-badge'),
  meshDraftBadge: document.getElementById('mesh-draft-badge'),

  errorBanner: document.getElementById('error-banner'),
  errorTitle: document.getElementById('error-title'),
  errorDetail: document.getElementById('error-detail'),
  btnRetry: document.getElementById('btn-retry'),
  btnDismissError: document.getElementById('btn-dismiss-error'),

  metricDims: document.getElementById('metric-dims'),
  metricTris: document.getElementById('metric-tris'),
  metricVerts: document.getElementById('metric-verts'),
  metricSize: document.getElementById('metric-size'),
  metricStlSize: document.getElementById('metric-stl-size'),
  metricTime: document.getElementById('metric-time'),

  consoleOutput: document.getElementById('console-output'),
  btnCopyLog: document.getElementById('btn-copy-log'),
  btnClearLog: document.getElementById('btn-clear-log'),

  btnInstall: document.getElementById('btn-install'),
  installHint: document.getElementById('install-hint'),
  installHintText: document.getElementById('install-hint-text'),
  btnCloseHint: document.getElementById('btn-close-hint'),

  updateCheckBadge: document.getElementById('update-check-badge'),
  updateToast: document.getElementById('update-toast'),
  updateToastTitle: document.getElementById('update-toast-title'),
  updateToastSub: document.getElementById('update-toast-sub'),
  updateToastSpinner: document.getElementById('update-toast-spinner'),
  updateToastSvg: document.getElementById('update-toast-svg'),
  btnUpdateNow: document.getElementById('btn-update-now'),
  btnUpdateLater: document.getElementById('btn-update-later'),
  btnUpdateClose: document.getElementById('btn-update-close'),

  previewPanel: document.getElementById('preview-panel'),
  previewFsBackdrop: document.getElementById('preview-fs-backdrop'),
  btnPreviewExpand: document.getElementById('btn-preview-expand'),
  iconPreviewExpand: document.getElementById('icon-preview-expand'),
  iconPreviewCollapse: document.getElementById('icon-preview-collapse'),
  previewHost: document.getElementById('preview-canvas-host'),
  previewOverlay: document.getElementById('preview-overlay'),
  previewOverlayTitle: document.getElementById('preview-overlay-title'),
  previewOverlaySub: document.getElementById('preview-overlay-sub'),
  btnPreviewReset: document.getElementById('btn-preview-reset'),
  btnPreviewGrid: document.getElementById('btn-preview-grid'),
  btnPreviewWireframe: document.getElementById('btn-preview-wireframe'),
  previewGridScale: document.getElementById('preview-grid-scale'),
  previewGridScaleText: document.getElementById('preview-grid-scale-text'),
  btnGridDenser: document.getElementById('btn-grid-denser'),
  btnGridCoarser: document.getElementById('btn-grid-coarser'),
};

/**
 * Aggiorna lo stato visivo dell'overlay sopra il viewport 3D.
 * mode: 'empty' | 'loading' | 'error' | 'hidden'
 */
function setPreviewOverlay(mode, title = '', sub = '') {
  if (!el.previewOverlay) return;
  if (mode === 'hidden') {
    el.previewOverlay.hidden = true;
    return;
  }
  el.previewOverlay.hidden = false;
  el.previewOverlay.dataset.mode = mode;
  if (title) el.previewOverlayTitle.textContent = title;
  if (sub) el.previewOverlaySub.textContent = sub;
}

/**
 * Aggiorna lo stato abilitato/attivo dei controlli rapidi del viewport 3D.
 */
function syncPreviewControls() {
  if (el.btnPreviewReset) el.btnPreviewReset.disabled = !previewHasMesh;
  if (el.btnPreviewWireframe) {
    el.btnPreviewWireframe.disabled = !previewHasMesh;
    el.btnPreviewWireframe.classList.toggle('active', previewWireframe);
    el.btnPreviewWireframe.setAttribute('aria-pressed', String(previewWireframe));
  }
  if (el.btnPreviewGrid) {
    el.btnPreviewGrid.classList.toggle('active', previewGridVisible);
    el.btnPreviewGrid.setAttribute('aria-pressed', String(previewGridVisible));
  }
  if (el.previewGridScale) {
    el.previewGridScale.classList.toggle('is-hidden', !previewGridVisible);
  }
}

/**
 * Aggiorna lo stato visivo del toggle Anteprima rapida e dei badge Bozza.
 */
function syncFastPreviewUI() {
  if (el.btnFastPreview) {
    el.btnFastPreview.classList.toggle('active', fastPreviewEnabled);
    el.btnFastPreview.setAttribute('aria-pressed', String(fastPreviewEnabled));
  }
  const isDraftMesh = Boolean(lastCompiled && lastCompiled.qualityMode === 'fast');
  if (el.previewDraftBadge) el.previewDraftBadge.hidden = !isDraftMesh;
  if (el.meshDraftBadge) el.meshDraftBadge.hidden = !isDraftMesh;
}

/**
 * Formatta l'ora corrente in HH:MM:SS per i log console.
 */
function timestampNow() {
  return new Date().toLocaleTimeString('it-IT', { hour12: false });
}

/**
 * Formatta byte in stringa leggibile (B / KB / MB).
 */
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Aggiorna automaticamente il nome file di output se l'utente non lo ha modificato a mano.
 * Priorità: 1) file caricato da disco/drop, 2) commento `.scad` in testa al codice, 3) `Untitled`.
 */
function syncAutoFilename() {
  if (filenameManuallyEdited) return;
  if (loadedFileBaseName) {
    el.outputName.value = loadedFileBaseName;
    return;
  }
  el.outputName.value = extractFilenameFromScad(el.editor.value, 'Untitled');
}

/**
 * Salva l'ultimo codice inserito (e opzionalmente il nome file) in localStorage.
 */
function persistEditorState() {
  try {
    localStorage.setItem(STORAGE_KEY_CODE, el.editor.value);
    if (loadedFileBaseName || filenameManuallyEdited) {
      localStorage.setItem(STORAGE_KEY_FILENAME, el.outputName.value);
    } else {
      localStorage.removeItem(STORAGE_KEY_FILENAME);
    }
  } catch {
    // Modalità privata o quota esaurita: ignora silenziosamente
  }
}

/**
 * Aggiunge una riga al pannello Console / Log.
 */
function appendLog(level, message) {
  const row = document.createElement('div');
  row.className = `log-line ${level}`;

  const time = document.createElement('span');
  time.className = 'log-time';
  time.textContent = timestampNow();

  const tag = document.createElement('span');
  tag.className = 'log-tag';
  tag.textContent = level.toUpperCase();

  const text = document.createElement('span');
  text.className = 'log-msg';
  text.textContent = message;

  row.append(time, tag, text);
  el.consoleOutput.appendChild(row);
  el.consoleOutput.scrollTop = el.consoleOutput.scrollHeight;
}

/**
 * Mostra il banner di errore persistente.
 */
function showErrorBanner(title, details) {
  el.errorTitle.textContent = title;
  el.errorDetail.textContent = details || 'Verifica la Console / Log per ulteriori informazioni.';
  el.errorBanner.classList.add('visible');
}

/**
 * Nasconde il banner di errore.
 */
function hideErrorBanner() {
  el.errorBanner.classList.remove('visible');
}

/**
 * Aggiorna il contatore righe/caratteri dell'editor.
 */
function updateEditorStats() {
  const text = el.editor.value;
  const lines = text.length === 0 ? 0 : text.split('\n').length;
  el.editorStats.textContent = `${lines} righe · ${text.length} caratteri`;
  updateEditorCursorPos();
}

/**
 * Aggiorna l'indicatore Riga / Colonna nel footer dell'editor.
 */
function updateEditorCursorPos() {
  if (!el.editorCursorPos) return;
  const { line, col } = getLineColFromIndex(el.editor.value, el.editor.selectionStart || 0);
  el.editorCursorPos.textContent = `Riga ${line}, Col ${col}`;
}

/**
 * Transizione centralizzata della FSM con aggiornamento UI coerente.
 */
function transitionTo(nextState, info = {}) {
  const prevState = currentState;
  currentState = nextState;

  const meta = STATE_LABELS[nextState] || STATE_LABELS[AppState.ERROR];
  const isBusy =
    nextState === AppState.BOOTING ||
    nextState === AppState.LOADING_WASM ||
    nextState === AppState.COMPILING ||
    nextState === AppState.PACKAGING_3MF;

  el.statusPill.dataset.state = nextState;
  el.statusPillText.textContent = info.pill || meta.pill;

  el.stateCard.dataset.state = nextState;
  el.stateCard.dataset.busy = String(isBusy);
  el.stateLabel.textContent = info.label || meta.label;
  el.stateSub.textContent = info.sub || meta.sub;

  // Pulsante export abilitato solo se motore pronto (o stato terminale non bloccante)
  const canExport =
    !isBusy &&
    (engineReady || nextState === AppState.ERROR) &&
    nextState !== AppState.LOADING_WASM;
  el.btnExport.disabled = !canExport;
  el.btnDownload3mf.disabled = !lastCompiled || isBusy;
  el.btnDownloadStl.disabled = !lastCompiled || isBusy;

  if (nextState === AppState.ERROR) {
    showErrorBanner(info.errorTitle || 'Errore', info.errorDetails || '');
    if (!previewHasMesh) {
      setPreviewOverlay(
        'empty',
        'Nessun modello da mostrare',
        'Correggi gli errori nel codice .scad e avvia di nuovo la compilazione.'
      );
    }
  } else if (nextState === AppState.COMPILING || nextState === AppState.PACKAGING_3MF) {
    hideErrorBanner();
    setPreviewOverlay(
      'loading',
      'Aggiornamento anteprima 3D in corso...',
      nextState === AppState.COMPILING
        ? 'Compilazione della geometria OpenSCAD nel worker.'
        : 'Costruzione mesh e inquadramento automatico.'
    );
  } else if (nextState === AppState.LOADING_WASM) {
    hideErrorBanner();
  }

  console.debug(`[OpenForge FSM] ${prevState} -> ${nextState}`);
}

/**
 * Inizializza (o riavvia) il Web Worker OpenSCAD WASM.
 */
function initWorker() {
  if (compileTimer) {
    clearTimeout(compileTimer);
    compileTimer = null;
  }

  if (worker) {
    worker.terminate();
    worker = null;
  }

  engineReady = false;
  transitionTo(AppState.LOADING_WASM);
  appendLog('info', 'Avvio Web Worker e caricamento openscad-wasm@0.0.4...');

  try {
    worker = new Worker('./worker.js?v=0.17.0', { type: 'module' });
  } catch (err) {
    appendLog('error', `Creazione Web Worker fallita: ${err.message}`);
    transitionTo(AppState.ERROR, {
      errorTitle: 'Web Worker non disponibile',
      errorDetails: `${err.message}\nAssicurati di servire l'app tramite HTTP/HTTPS (non file://).`,
    });
    return;
  }

  worker.addEventListener('message', handleWorkerMessage);
  worker.addEventListener('error', (errEvent) => {
    clearCompileTimer();
    const msg = errEvent.message || 'Errore imprevisto nel Web Worker.';
    appendLog('error', `Worker error: ${msg}`);
    transitionTo(AppState.ERROR, {
      errorTitle: 'Errore critico del Web Worker',
      errorDetails: msg,
    });
  });

  worker.postMessage({ type: 'INIT' });
}

function clearCompileTimer() {
  if (compileTimer) {
    clearTimeout(compileTimer);
    compileTimer = null;
  }
}

/**
 * Gestisce i messaggi provenienti dal Web Worker.
 */
async function handleWorkerMessage(event) {
  const data = event.data || {};

  if (data.type === 'STATUS') {
    if (currentState === AppState.LOADING_WASM) {
      el.stateLabel.textContent = data.message;
    } else if (currentState === AppState.COMPILING) {
      el.stateLabel.textContent = data.message;
    }
    return;
  }

  if (data.type === 'LOG') {
    const level =
      data.level === 'error' ? 'error' : data.level === 'stderr' ? 'stderr' : 'stdout';
    appendLog(level, data.text);
    return;
  }

  if (data.type === 'READY') {
    engineReady = true;
    if (data.fontSignature) {
      workerFontSignature = data.fontSignature;
    }
    const fontNote =
      typeof data.fontsLoaded === 'number' && data.fontsLoaded > 0
        ? `${data.fontsLoaded} font Liberation montati`
        : 'attenzione: nessun font montato';
    appendLog('success', `Motore OpenSCAD WASM pronto (${fontNote}, zero override attivi).`);
    transitionTo(AppState.READY);
    gallery?.refreshControls();
    return;
  }

  if (data.type === 'ERROR') {
    clearCompileTimer();
    pendingExportFormat = null;
    const title = data.message || 'Errore durante la compilazione OpenSCAD.';
    appendLog('error', title);
    if (data.details) {
      appendLog('error', data.details);
    }
    // Se fallisce il caricamento WASM, il motore non è pronto; altrimenti resta pronto per ritentare
    if (data.errorCode === 'WASM_LOAD_FAILED') {
      engineReady = false;
    }
    transitionTo(AppState.ERROR, {
      errorTitle: title,
      errorDetails: data.details,
    });
    return;
  }

  if (data.type === 'COMPILED') {
    clearCompileTimer();
    if (data.jobId !== activeJobId || (data.compileKey && data.compileKey !== activeCompileKey)) {
      return;
    }

    const baseName = sanitizeFilename(el.outputName.value);
    const out3mf = `${baseName}.3mf`;
    const outStl = `${baseName}.stl`;
    transitionTo(AppState.PACKAGING_3MF);
    appendLog('info', `Mesh STL compilata in ${data.durationMs} ms. Generazione archivio ${out3mf}...`);

    try {
      const stlBlob = new Blob([data.stlBuffer], { type: 'model/stl' });
      const { blob: threeMfBlob, stats, meshData } = await create3mfBlob(data.stlBuffer, {
        title: baseName,
        appName: `OpenForge ${APP_VERSION}`,
      });

      const resolvedQuality = data.qualityMode === 'fast' ? 'fast' : 'full';
      lastCompiled = {
        compileKey: data.compileKey || activeCompileKey,
        qualityMode: resolvedQuality,
        threeMfBlob,
        stlBlob,
      };
      updateMeshSummary(stats, stlBlob.size, data.durationMs);
      syncFastPreviewUI();

      // Aggiorna anteprima 3D riutilizzando meshData già parsata (errori WebGL non bloccano il download)
      if (preview3d) {
        try {
          await preview3d.updateMesh(meshData);
          previewHasMesh = true;
          syncPreviewControls();
          setPreviewOverlay('hidden');
        } catch (previewErr) {
          const pMsg = previewErr instanceof Error ? previewErr.message : String(previewErr);
          appendLog('stderr', `Anteprima 3D non disponibile: ${pMsg}`);
          setPreviewOverlay('error', 'Anteprima 3D non disponibile', pMsg);
        }
      }

      const warnings = Array.isArray(data.warnings) ? data.warnings : [];
      const fontWarnings = warnings.filter((w) => w.category === 'font');
      if (fontWarnings.length > 0) {
        appendLog(
          'error',
          `Attenzione font (${fontWarnings.length}): verifica i dettagli nella Console — un font o glifo potrebbe mancare.`
        );
      } else if (warnings.length > 0) {
        appendLog(
          'stderr',
          `Compilazione completata con ${warnings.length} avvisi OpenSCAD (vedi Console sopra).`
        );
      }

      const qualityTag = resolvedQuality === 'fast' ? 'BOZZA' : 'QUALITA PIENA';
      appendLog(
        'success',
        `Compilazione completata [${qualityTag}]: pronti ${out3mf} (${formatBytes(stats.fileSizeBytes)}) e ${outStl} (${formatBytes(stlBlob.size)}) — ${stats.sizeX.toFixed(2)} × ${stats.sizeY.toFixed(2)} × ${stats.sizeZ.toFixed(2)} mm, ${stats.triangleCount.toLocaleString('it-IT')} triangoli.`
      );

      // Se l'utente aveva richiesto un export da una bozza, avvia subito il download a qualità piena
      const requestedFormat = pendingExportFormat;
      pendingExportFormat = null;
      if (requestedFormat && resolvedQuality === 'full') {
        const targetBlob = requestedFormat === 'stl' ? stlBlob : threeMfBlob;
        const targetName = requestedFormat === 'stl' ? outStl : out3mf;
        triggerDownload(targetBlob, targetName);
        appendLog('success', `Download a qualità piena avviato: ${targetName}`);
      }

      transitionTo(AppState.SUCCESS, {
        label:
          warnings.length > 0
            ? `Compilato con ${warnings.length} avvisi`
            : resolvedQuality === 'fast'
              ? 'Anteprima rapida pronta (bozza)'
              : 'Compilazione completata (qualità piena)',
        sub:
          warnings.length > 0
            ? 'Controlla i warning nella Console prima di stampare.'
            : resolvedQuality === 'fast'
              ? 'Visualizzazione a bassa risoluzione: cliccando Scarica .3MF o .STL verrà rigenerato a qualità piena.'
              : 'File pronti a qualità piena: usa "Scarica .3MF" o "Scarica .STL" quando vuoi.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog('error', `Errore creazione .3MF: ${msg}`);
      transitionTo(AppState.ERROR, {
        errorTitle: 'Errore nella generazione del file .3MF',
        errorDetails: msg,
      });
    }
  }
}

/**
 * Aggiorna la card Riepilogo Mesh con le statistiche del modello esportato.
 */
function updateMeshSummary(stats, stlBytes, durationMs) {
  el.metricDims.textContent = `${stats.sizeX.toFixed(2)} × ${stats.sizeY.toFixed(2)} × ${stats.sizeZ.toFixed(2)} mm`;
  el.metricTris.textContent = stats.triangleCount.toLocaleString('it-IT');
  el.metricVerts.textContent = stats.vertexCount.toLocaleString('it-IT');
  el.metricSize.textContent = formatBytes(stats.fileSizeBytes);
  el.metricStlSize.textContent = formatBytes(stlBytes);
  el.metricTime.textContent = `${(durationMs / 1000).toFixed(2)} s`;
}

/**
 * Avvia il download di un Blob nel browser.
 */
function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Avvia la compilazione del codice .scad corrente.
 * @param {{ forceFullQuality?: boolean, pendingFormat?: '3mf'|'stl'|null }} [opts]
 */
function startCompile(opts = {}) {
  const code = el.editor.value;
  if (activeGalleryModel && code.trim().length > 0) {
    gallery?.markLocalEdit(activeGalleryModel, code);
  }
  if (!code || code.trim().length === 0) {
    appendLog('error', 'Compilazione annullata: il codice .scad è vuoto.');
    transitionTo(AppState.ERROR, {
      errorTitle: 'Codice .scad vuoto',
      errorDetails: 'Incolla codice OpenSCAD nell\'editor oppure carica un file .scad prima di esportare.',
    });
    return;
  }

  if (!engineReady || !worker) {
    initWorker();
    return;
  }

  const qualityMode = !opts.forceFullQuality && fastPreviewEnabled ? 'fast' : 'full';
  const codeToCompile =
    qualityMode === 'fast' ? applyFastPreviewResolution(code, { maxFn: 16 }).code : code;

  activeJobId += 1;
  const jobId = activeJobId;
  const compileKey = computeCompileKey(code, workerFontSignature, qualityMode);
  activeCompileKey = compileKey;
  pendingExportFormat = opts.pendingFormat || null;
  lastCompiled = null; // Invalida eventuali file della compilazione precedente
  syncFastPreviewUI();

  transitionTo(AppState.COMPILING, {
    label:
      qualityMode === 'fast'
        ? 'Compilazione anteprima rapida (bozza)...'
        : pendingExportFormat
          ? `Compilazione a qualità piena per .${pendingExportFormat.toUpperCase()}...`
          : 'Compilazione geometria a qualità piena...',
  });
  appendLog(
    'info',
    `Avvio compilazione #${jobId} [${qualityMode === 'fast' ? 'BOZZA' : 'QUALITA PIENA'} · ${compileKey.slice(0, 8)}] (${sanitizeFilename(el.outputName.value)}.3mf)...`
  );

  compileTimer = setTimeout(() => {
    pendingExportFormat = null;
    appendLog('error', `Timeout compilazione superato (${COMPILE_TIMEOUT_MS / 1000}s). Riavvio worker consigliato.`);
    initWorker();
    transitionTo(AppState.ERROR, {
      errorTitle: `Timeout compilazione (${COMPILE_TIMEOUT_MS / 1000}s)`,
      errorDetails: 'La geometria richiede troppo tempo nel browser. Riduci $fn o semplifica le operazioni booleane e riprova.',
    });
  }, COMPILE_TIMEOUT_MS);

  worker.postMessage({
    type: 'COMPILE',
    code: codeToCompile,
    jobId,
    compileKey,
    qualityMode,
  });
}

/**
 * Invalida la mesh/export precedente se il sorgente attuale è diverso da quello compilato.
 */
function invalidateCompiledIfChanged() {
  if (!lastCompiled) return;
  const currentKey = computeCompileKey(el.editor.value, workerFontSignature, lastCompiled.qualityMode);
  if (lastCompiled.compileKey !== currentKey) {
    lastCompiled = null;
    syncFastPreviewUI();
    el.btnDownload3mf.disabled = true;
    el.btnDownloadStl.disabled = true;
    if (currentState === AppState.SUCCESS) {
      transitionTo(AppState.READY, {
        label: 'Codice modificato',
        sub: 'Premi "Compila" per rigenerare anteprima, .3MF e .STL aggiornati.',
      });
    }
  }
}

/**
 * Esporta .3MF o .STL garantendo sempre la qualità piena definita nel codice originale.
 */
function handleExportDownload(format) {
  if (!lastCompiled) return;
  if (lastCompiled.qualityMode === 'full') {
    const filename = `${sanitizeFilename(el.outputName.value)}.${format}`;
    const blob = format === 'stl' ? lastCompiled.stlBlob : lastCompiled.threeMfBlob;
    triggerDownload(blob, filename);
    appendLog('info', `Download .${format.toUpperCase()} (qualità piena) avviato: ${filename}`);
    return;
  }

  // L'ultima compilazione era in Anteprima rapida: ricompila automaticamente a qualità piena!
  appendLog(
    'info',
    `Anteprima attuale in bozza: ricompilazione automatica a qualità piena prima del download .${format.toUpperCase()}...`
  );
  startCompile({ forceFullQuality: true, pendingFormat: format });
}

/**
 * Carica un file .scad selezionato o trascinato nell'editor.
 */
async function loadScadFile(file) {
  if (!file) return;
  try {
    const content = await file.text();
    activeGalleryModel = null;
    el.editor.value = content;
    loadedFileBaseName = sanitizeFilename(file.name, 'Untitled');
    filenameManuallyEdited = false;
    el.outputName.value = loadedFileBaseName;
    updateEditorStats();
    persistEditorState();
    invalidateCompiledIfChanged();
    hideErrorBanner();
    appendLog('info', `Caricato file "${file.name}" (${formatBytes(file.size)}).`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendLog('error', `Lettura file fallita: ${msg}`);
    showErrorBanner('Impossibile leggere il file .scad', msg);
  }
}

/**
 * Mostra/nasconde il discreto indicatore di controllo aggiornamenti vicino al badge versione.
 */
function setUpdateCheckBusy(isChecking) {
  if (!el.updateCheckBadge) return;
  el.updateCheckBadge.hidden = !isChecking;
}

/**
 * Interroga un Service Worker per conoscerne la stringa di versione (es. "v0.5.2").
 */
function queryWorkerVersion(sw) {
  return new Promise((resolve) => {
    if (!sw) {
      resolve(null);
      return;
    }

    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      resolve(null);
    }, 3000);

    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      const version = event.data && event.data.type === 'VERSION' ? event.data.version : null;
      resolve(version);
    };

    try {
      sw.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

/**
 * Mostra il toast animato di aggiornamento disponibile.
 */
function showUpdateToast(waitingWorker, newVersion, onConfirmUpdate) {
  if (!waitingWorker || !el.updateToast) return;

  el.updateToast.hidden = false;
  el.updateToastTitle.textContent = newVersion
    ? `Nuova versione di OpenForge disponibile (${newVersion})!`
    : 'Nuova versione di OpenForge disponibile!';
  el.updateToastSub.textContent = 'Aggiorna ora per applicare le ultime novità e la nuova cache.';
  el.updateToastSpinner.hidden = true;
  el.updateToastSvg.hidden = false;
  el.btnUpdateNow.disabled = false;
  el.btnUpdateLater.disabled = false;

  // Forza un frame prima di aggiungere .visible per attivare la transizione slide-up/fade-in
  requestAnimationFrame(() => {
    el.updateToast.classList.add('visible');
  });

  const hideToast = () => {
    el.updateToast.classList.remove('visible');
    setTimeout(() => {
      if (!el.updateToast.classList.contains('visible')) {
        el.updateToast.hidden = true;
      }
    }, 300);
  };

  el.btnUpdateLater.onclick = hideToast;
  el.btnUpdateClose.onclick = hideToast;
  el.btnUpdateNow.onclick = () => {
    el.updateToastTitle.textContent = 'Aggiornamento in corso...';
    el.updateToastSub.textContent = 'Attivazione nuovo Service Worker e ricaricamento pagina.';
    el.updateToastSpinner.hidden = false;
    el.updateToastSvg.hidden = true;
    el.btnUpdateNow.disabled = true;
    el.btnUpdateLater.disabled = true;
    appendLog('info', 'Applicazione aggiornamento PWA in corso...');
    if (typeof onConfirmUpdate === 'function') {
      onConfirmUpdate();
    }
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };
}

/**
 * Registra il Service Worker e gestisce il controllo automatico aggiornamenti (avvio + visibilitychange).
 */
function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!window.isSecureContext) {
    appendLog('info', 'Contesto non HTTPS/localhost: Service Worker offline disattivato.');
    return;
  }

  let userRequestedReload = false;
  let isReloading = false;
  let lastCheckedWaiting = null;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Ricarica una sola volta e SOLO se l'utente ha premuto "Aggiorna ora"
    if (!userRequestedReload || isReloading) return;
    isReloading = true;
    window.location.reload();
  });

  const evaluateWaitingWorker = async (waitingWorker) => {
    if (!waitingWorker || !navigator.serviceWorker.controller) return;
    if (waitingWorker === lastCheckedWaiting) return;

    const swVersion = await queryWorkerVersion(waitingWorker);

    // Se la pagina è già alla stessa versione (caricata via network-first), nessun falso positivo:
    // attiva silenziosamente il nuovo SW senza mostrare il toast e senza ricaricare la pagina.
    if (swVersion === APP_VERSION) {
      lastCheckedWaiting = waitingWorker;
      appendLog('info', `Service Worker ${swVersion} allineato alla pagina corrente.`);
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
      return;
    }

    // Anche se swVersion è null (timeout risveglio SW), non sopprimere mai un vero waitingWorker
    lastCheckedWaiting = waitingWorker;
    appendLog(
      'info',
      swVersion
        ? `Nuova versione di OpenForge pronta (${swVersion}, in uso ${APP_VERSION}).`
        : `Nuova versione di OpenForge pronta (in uso ${APP_VERSION}).`
    );
    showUpdateToast(waitingWorker, swVersion, () => {
      userRequestedReload = true;
    });
  };

  const watchInstallingWorker = (installing) => {
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker.controller) {
        evaluateWaitingWorker(installing);
      }
    });
  };

  const checkForUpdates = async (registration, manual = false) => {
    setUpdateCheckBusy(true);
    try {
      await registration.update();
      if (registration.waiting && navigator.serviceWorker.controller) {
        await evaluateWaitingWorker(registration.waiting);
        return;
      }
      // Caso in cui il controller è già passato a una versione più nuova (es. in un'altra tab)
      if (navigator.serviceWorker.controller) {
        const activeVer = await queryWorkerVersion(navigator.serviceWorker.controller);
        if (activeVer && activeVer !== APP_VERSION) {
          appendLog('info', `Nuova versione attiva nel Service Worker (${activeVer}, pagina su ${APP_VERSION}).`);
          showUpdateToast(
            { postMessage: () => window.location.reload() },
            activeVer,
            () => {
              userRequestedReload = true;
            }
          );
          return;
        }
      }
      if (manual) {
        appendLog('info', `OpenForge ${APP_VERSION} è già aggiornato all'ultima versione disponibile.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      appendLog('info', `Controllo aggiornamenti saltato (offline o rete non raggiungibile): ${msg}`);
    } finally {
      setUpdateCheckBusy(false);
    }
  };

  navigator.serviceWorker
    .register('./sw.js', { scope: './', updateViaCache: 'none' })
    .then((registration) => {
      console.debug('[OpenForge] SW registrato:', registration.scope);

      if (registration.waiting && navigator.serviceWorker.controller) {
        evaluateWaitingWorker(registration.waiting);
      }

      if (registration.installing) {
        watchInstallingWorker(registration.installing);
      }

      registration.addEventListener('updatefound', () => {
        watchInstallingWorker(registration.installing);
      });

      // Controllo immediato all'avvio, al rientro nella scheda, ogni 60s e al click sul badge versione
      checkForUpdates(registration);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          checkForUpdates(registration);
        }
      });
      setInterval(() => {
        if (document.visibilityState === 'visible') {
          checkForUpdates(registration);
        }
      }, 60000);
      if (el.versionBadge) {
        el.versionBadge.title = 'Clicca per controllare subito eventuali aggiornamenti';
        el.versionBadge.style.cursor = 'pointer';
        el.versionBadge.addEventListener('click', () => checkForUpdates(registration, true));
      }
    })
    .catch((err) => {
      console.warn('SW registration failed:', err);
      appendLog('stderr', `Registrazione Service Worker non riuscita: ${err.message}`);
    });
}

/**
 * Gestione installazione PWA in-app (beforeinstallprompt + fallback iOS/altri browser).
 */
function setupInstallFlow() {
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  if (isStandalone) {
    el.btnInstall.style.display = 'none';
    return;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    el.btnInstall.style.display = 'none';
    el.installHint.classList.remove('visible');
    appendLog('success', 'OpenForge installata sul dispositivo.');
  });

  el.btnInstall.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      appendLog('info', `Esito installazione PWA: ${outcome}`);
      deferredInstallPrompt = null;
      return;
    }

    const ua = navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    el.installHintText.textContent = isIos
      ? 'Per installare su iOS: apri in Safari, tocca Condividi → "Aggiungi alla schermata Home".'
      : 'Usa il menu del browser (⋮ → "Installa app" o "Aggiungi alla schermata Home", fuori dalla modalità incognito).';
    el.installHint.classList.add('visible');
  });

  el.btnCloseHint.addEventListener('click', () => {
    el.installHint.classList.remove('visible');
  });
}

/**
 * Collega tutti gli eventi dell'interfaccia.
 */
function bindEvents() {
  el.outputName.addEventListener('input', () => {
    filenameManuallyEdited = true;
    persistEditorState();
  });

  el.editor.addEventListener('input', () => {
    updateEditorStats();
    syncAutoFilename();
    persistEditorState();
    invalidateCompiledIfChanged();
    if (notepadOpen && el.editorFindInput?.value) {
      refreshFindMatches(false);
    }
    if (activeGalleryModel) {
      if (localEditSaveTimer) clearTimeout(localEditSaveTimer);
      localEditSaveTimer = setTimeout(() => {
        if (activeGalleryModel) {
          gallery?.markLocalEdit(activeGalleryModel, el.editor.value);
        }
      }, 450);
    }
  });

  ['keyup', 'click', 'select'].forEach((evt) => {
    el.editor.addEventListener(evt, updateEditorCursorPos);
  });

  // --- Modalità Notepad & Schermo Intero Editor ---
  const scrollEditorToIndex = (index) => {
    const { line } = getLineColFromIndex(el.editor.value, index);
    const style = window.getComputedStyle(el.editor);
    const lh = Number.parseFloat(style.lineHeight) || 22;
    const targetTop = Math.max(0, (line - 4) * lh);
    el.editor.scrollTop = targetTop;
  };

  const selectRangeInEditor = (start, end, focusEditor = true) => {
    if (focusEditor) el.editor.focus();
    el.editor.setSelectionRange(start, end);
    scrollEditorToIndex(start);
    updateEditorCursorPos();
  };

  const updateFindCounterUI = () => {
    if (!el.editorFindCount) return;
    const query = el.editorFindInput?.value || '';
    const total = findMatchesCache.length;
    el.editorFindCount.classList.remove('has-matches', 'no-matches');
    if (!query) {
      el.editorFindCount.textContent = '0';
      return;
    }
    if (total === 0) {
      el.editorFindCount.textContent = '0';
      el.editorFindCount.classList.add('no-matches');
      return;
    }
    const current = findActiveIndex >= 0 ? findActiveIndex + 1 : 0;
    el.editorFindCount.textContent = `${current}/${total}`;
    el.editorFindCount.classList.add('has-matches');
  };

  const refreshFindMatches = (jumpToFirst = false, focusEditor = false) => {
    const query = el.editorFindInput?.value || '';
    findMatchesCache = findMatches(el.editor.value, query, { caseSensitive: findCaseSensitive });
    if (findMatchesCache.length === 0) {
      findActiveIndex = -1;
      updateFindCounterUI();
      return;
    }
    if (jumpToFirst || findActiveIndex < 0 || findActiveIndex >= findMatchesCache.length) {
      const cursor = el.editor.selectionStart || 0;
      const nextIdx = findMatchesCache.findIndex((m) => m.start >= cursor);
      findActiveIndex = nextIdx >= 0 ? nextIdx : 0;
    }
    updateFindCounterUI();
    if (jumpToFirst) {
      const m = findMatchesCache[findActiveIndex];
      selectRangeInEditor(m.start, m.end, focusEditor);
    }
  };

  const stepFindMatch = (delta) => {
    const query = el.editorFindInput?.value || '';
    if (!query) {
      el.editorFindInput?.focus();
      return;
    }
    if (findMatchesCache.length === 0) {
      refreshFindMatches(true, true);
      return;
    }
    findActiveIndex = (findActiveIndex + delta + findMatchesCache.length) % findMatchesCache.length;
    const m = findMatchesCache[findActiveIndex];
    updateFindCounterUI();
    selectRangeInEditor(m.start, m.end, true);
  };

  const setReplaceRowVisible = (visible) => {
    replaceRowOpen = Boolean(visible);
    if (el.editorReplaceRow) el.editorReplaceRow.hidden = !replaceRowOpen;
    if (el.btnReplaceToggle) {
      el.btnReplaceToggle.classList.toggle('active', replaceRowOpen);
      el.btnReplaceToggle.setAttribute('aria-pressed', String(replaceRowOpen));
    }
  };

  const setNotepadOpen = (open, { showReplace = false, focusFind = false } = {}) => {
    notepadOpen = Boolean(open);
    if (el.editorNotepadBar) el.editorNotepadBar.hidden = !notepadOpen;
    if (el.btnEditorFindToggle) {
      el.btnEditorFindToggle.classList.toggle('active', notepadOpen);
      el.btnEditorFindToggle.setAttribute('aria-pressed', String(notepadOpen));
    }
    if (notepadOpen) {
      if (showReplace) setReplaceRowVisible(true);
      const selStart = el.editor.selectionStart || 0;
      const selEnd = el.editor.selectionEnd || 0;
      if (selEnd > selStart && selEnd - selStart <= 80 && el.editorFindInput) {
        const selected = el.editor.value.slice(selStart, selEnd);
        if (!selected.includes('\n')) {
          el.editorFindInput.value = selected;
        }
      }
      refreshFindMatches(false);
      if (focusFind && el.editorFindInput) {
        el.editorFindInput.focus();
        el.editorFindInput.select();
      }
    }
  };

  const setEditorFullscreen = (enabled) => {
    editorFullscreen = Boolean(enabled);
    el.editorPanel?.classList.toggle('is-fullscreen', editorFullscreen);
    if (el.editorFsBackdrop) el.editorFsBackdrop.hidden = !editorFullscreen;
    if (el.iconEditorExpand) el.iconEditorExpand.hidden = editorFullscreen;
    if (el.iconEditorCollapse) el.iconEditorCollapse.hidden = !editorFullscreen;
    if (el.labelEditorExpand) el.labelEditorExpand.textContent = editorFullscreen ? 'Riduci' : 'Espandi';
    if (el.btnEditorExpand) {
      el.btnEditorExpand.setAttribute('aria-pressed', String(editorFullscreen));
      el.btnEditorExpand.setAttribute(
        'aria-label',
        editorFullscreen ? 'Riduci editor codice' : 'Espandi editor codice a tutto schermo'
      );
      el.btnEditorExpand.title = editorFullscreen
        ? 'Riduci editor (Esc)'
        : 'Espandi editor a tutto schermo (Esc per uscire)';
    }
    if (editorFullscreen) {
      setNotepadOpen(true, { focusFind: false });
      el.editor.focus();
    }
  };

  el.btnEditorExpand?.addEventListener('click', () => setEditorFullscreen(!editorFullscreen));
  el.editorFsBackdrop?.addEventListener('click', () => setEditorFullscreen(false));

  el.btnEditorFindToggle?.addEventListener('click', () => {
    setNotepadOpen(!notepadOpen, { focusFind: true });
  });

  el.btnNotepadClose?.addEventListener('click', () => {
    setNotepadOpen(false);
    el.editor.focus();
  });

  el.editorFindInput?.addEventListener('input', () => {
    refreshFindMatches(true, false);
  });

  el.editorFindInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      stepFindMatch(event.shiftKey ? -1 : 1);
    }
  });

  el.btnFindPrev?.addEventListener('click', () => stepFindMatch(-1));
  el.btnFindNext?.addEventListener('click', () => stepFindMatch(1));

  el.btnFindCase?.addEventListener('click', () => {
    findCaseSensitive = !findCaseSensitive;
    el.btnFindCase.classList.toggle('active', findCaseSensitive);
    el.btnFindCase.setAttribute('aria-pressed', String(findCaseSensitive));
    refreshFindMatches(true, false);
  });

  el.btnReplaceToggle?.addEventListener('click', () => {
    setReplaceRowVisible(!replaceRowOpen);
    if (replaceRowOpen) el.editorReplaceInput?.focus();
  });

  el.btnReplaceOne?.addEventListener('click', () => {
    const query = el.editorFindInput?.value || '';
    if (!query) return;
    const replacement = el.editorReplaceInput?.value ?? '';
    refreshFindMatches(false);
    if (findMatchesCache.length === 0) return;
    const idx = findActiveIndex >= 0 ? findActiveIndex : 0;
    const m = findMatchesCache[idx];
    const currentText = el.editor.value;
    el.editor.value = currentText.slice(0, m.start) + replacement + currentText.slice(m.end);
    updateEditorStats();
    syncAutoFilename();
    persistEditorState();
    invalidateCompiledIfChanged();
    if (activeGalleryModel) gallery?.markLocalEdit(activeGalleryModel, el.editor.value);
    const nextCursor = m.start + replacement.length;
    el.editor.setSelectionRange(nextCursor, nextCursor);
    refreshFindMatches(true, true);
  });

  el.btnReplaceAll?.addEventListener('click', () => {
    const query = el.editorFindInput?.value || '';
    if (!query) return;
    const replacement = el.editorReplaceInput?.value ?? '';
    const { text, count } = replaceAllMatches(el.editor.value, query, replacement, {
      caseSensitive: findCaseSensitive,
    });
    if (count === 0) {
      appendLog('info', `Nessuna occorrenza trovata per "${query}".`);
      return;
    }
    el.editor.value = text;
    updateEditorStats();
    syncAutoFilename();
    persistEditorState();
    invalidateCompiledIfChanged();
    if (activeGalleryModel) gallery?.markLocalEdit(activeGalleryModel, el.editor.value);
    refreshFindMatches(false);
    appendLog('success', `Sostituite ${count} occorrenze di "${query}".`);
  });

  const jumpToLine = () => {
    const lineNum = Number.parseInt(el.editorGotoInput?.value || '', 10);
    if (!Number.isFinite(lineNum) || lineNum < 1) return;
    const range = getRangeForLine(el.editor.value, lineNum);
    selectRangeInEditor(range.start, range.end, true);
  };

  el.btnEditorGoto?.addEventListener('click', jumpToLine);
  el.editorGotoInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      jumpToLine();
    }
  });

  el.btnEditorWrap?.addEventListener('click', () => {
    editorWordWrap = !editorWordWrap;
    el.editor.classList.toggle('no-wrap', !editorWordWrap);
    el.btnEditorWrap.classList.toggle('active', editorWordWrap);
    el.btnEditorWrap.setAttribute('aria-pressed', String(editorWordWrap));
  });

  const copyEditorCode = async (triggerBtn) => {
    const code = el.editor.value;
    if (!code || code.length === 0) {
      appendLog('info', 'Editor vuoto: nessun codice da copiare.');
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      appendLog('success', 'Codice OpenSCAD copiato negli appunti.');
      const label = triggerBtn?.querySelector('span');
      if (label) {
        if (!label.dataset.origText) label.dataset.origText = label.textContent;
        label.textContent = 'Copiato!';
        triggerBtn.disabled = true;
        setTimeout(() => {
          label.textContent = label.dataset.origText;
          triggerBtn.disabled = false;
        }, 1400);
      }
    } catch {
      appendLog('stderr', 'Impossibile accedere agli appunti del browser.');
    }
  };

  el.btnCopyScad?.addEventListener('click', () => copyEditorCode(el.btnCopyScad));
  el.btnEditorCopy?.addEventListener('click', () => copyEditorCode(el.btnEditorCopy));

  el.btnEditorCompileFs?.addEventListener('click', () => {
    setEditorFullscreen(false);
    startCompile();
  });

  // Supporto tasto Tab dentro la textarea
  el.editor.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const start = el.editor.selectionStart;
      const end = el.editor.selectionEnd;
      el.editor.value = `${el.editor.value.slice(0, start)}  ${el.editor.value.slice(end)}`;
      el.editor.selectionStart = el.editor.selectionEnd = start + 2;
      updateEditorStats();
    }
  });

  // Caricamento file da pulsante
  el.btnLoadFile.addEventListener('click', () => el.fileInput.click());
  el.fileInput.addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    loadScadFile(file);
    el.fileInput.value = '';
  });

  // Drag & Drop sull'editor
  ['dragenter', 'dragover'].forEach((evtName) => {
    el.editorWrapper.addEventListener(evtName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.editorWrapper.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evtName) => {
    el.editorWrapper.addEventListener(evtName, (event) => {
      event.preventDefault();
      event.stopPropagation();
      el.editorWrapper.classList.remove('drag-over');
    });
  });

  el.editorWrapper.addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) loadScadFile(file);
  });

  // Esempio rimosso: il ripristino avviene automaticamente da localStorage in bootstrap()

  el.btnClearPaste?.addEventListener('click', async () => {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      const msg =
        'Lettura appunti non supportata in questo browser o contesto (richiede HTTPS o localhost).';
      appendLog('error', msg);
      showErrorBanner('Impossibile leggere gli appunti', msg);
      return;
    }

    let clipboardText = '';
    try {
      clipboardText = await navigator.clipboard.readText();
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      const msg = `Permesso di lettura degli appunti negato o non disponibile. (${detail})`;
      appendLog('error', msg);
      showErrorBanner(
        'Accesso agli appunti negato',
        `${msg}\nL'editor esistente non è stato modificato. Puoi incollare manualmente con Ctrl+V.`
      );
      return;
    }

    const check = validateScadClipboard(clipboardText);
    if (!check.valid) {
      appendLog('stderr', `Pulisci & Incolla annullato: ${check.reason}`);
      showErrorBanner(
        'Contenuto degli appunti non compatibile con OpenSCAD',
        `${check.reason}\nL'editor esistente è stato mantenuto intatto.`
      );
      return;
    }

    activeGalleryModel = null;
    loadedFileBaseName = null;
    filenameManuallyEdited = false;
    el.editor.value = clipboardText;
    updateEditorStats();
    syncAutoFilename();
    persistEditorState();
    invalidateCompiledIfChanged();
    hideErrorBanner();

    if (preview3d) {
      preview3d.clear();
      previewHasMesh = false;
      syncPreviewControls();
      setPreviewOverlay(
        'empty',
        'Nuovo codice incollato',
        'Premi "Compila" per generare e ispezionare il modello 3D.'
      );
    }

    const detectedName = el.outputName.value || 'Untitled';
    appendLog('success', `Pulisci & Incolla completato (${check.reason} Nome file: ${detectedName}).`);
  });

  el.btnClear.addEventListener('click', () => {
    activeGalleryModel = null;
    loadedFileBaseName = null;
    filenameManuallyEdited = false;
    el.editor.value = '';
    updateEditorStats();
    syncAutoFilename();
    persistEditorState();
    invalidateCompiledIfChanged();
    if (preview3d) {
      preview3d.clear();
      previewHasMesh = false;
      syncPreviewControls();
      setPreviewOverlay(
        'empty',
        'Nessun modello compilato',
        'Premi "Compila" per ispezionare la geometria 3D.'
      );
    }
    appendLog('info', 'Editor svuotato.');
  });

  // Controlli rapidi anteprima 3D
  el.btnPreviewReset?.addEventListener('click', () => {
    if (preview3d && previewHasMesh) {
      preview3d.resetView();
    }
  });

  el.btnPreviewGrid?.addEventListener('click', () => {
    previewGridVisible = !previewGridVisible;
    if (preview3d) preview3d.setGridVisible(previewGridVisible);
    syncPreviewControls();
  });

  el.btnGridDenser?.addEventListener('click', () => {
    if (!previewGridVisible) {
      previewGridVisible = true;
      preview3d?.setGridVisible(true);
      syncPreviewControls();
    }
    preview3d?.stepGridDensity(-1);
  });

  el.btnGridCoarser?.addEventListener('click', () => {
    if (!previewGridVisible) {
      previewGridVisible = true;
      preview3d?.setGridVisible(true);
      syncPreviewControls();
    }
    preview3d?.stepGridDensity(1);
  });

  el.btnPreviewWireframe?.addEventListener('click', () => {
    if (!previewHasMesh) return;
    previewWireframe = !previewWireframe;
    if (preview3d) preview3d.setWireframe(previewWireframe);
    syncPreviewControls();
  });

  const setPreviewFullscreen = (enabled) => {
    previewFullscreen = Boolean(enabled);
    el.previewPanel?.classList.toggle('is-fullscreen', previewFullscreen);
    if (el.previewFsBackdrop) el.previewFsBackdrop.hidden = !previewFullscreen;
    if (el.iconPreviewExpand) el.iconPreviewExpand.hidden = previewFullscreen;
    if (el.iconPreviewCollapse) el.iconPreviewCollapse.hidden = !previewFullscreen;
    if (el.btnPreviewExpand) {
      el.btnPreviewExpand.setAttribute('aria-pressed', String(previewFullscreen));
      el.btnPreviewExpand.setAttribute(
        'aria-label',
        previewFullscreen ? 'Riduci anteprima 3D' : 'Espandi anteprima 3D a tutto schermo'
      );
      el.btnPreviewExpand.title = previewFullscreen
        ? 'Riduci anteprima (Esc)'
        : 'Espandi a tutto schermo (Esc per uscire)';
    }
  };

  el.btnPreviewExpand?.addEventListener('click', () => {
    setPreviewFullscreen(!previewFullscreen);
  });

  el.previewFsBackdrop?.addEventListener('click', () => {
    setPreviewFullscreen(false);
  });

  document.addEventListener('keydown', (event) => {
    // Scorciatoie Notepad (Ctrl/Cmd + F, H, G) quando l'editor è attivo o in fullscreen
    const inEditorArea =
      editorFullscreen ||
      document.activeElement === el.editor ||
      el.editorPanel?.contains(document.activeElement);

    if ((event.ctrlKey || event.metaKey) && inEditorArea) {
      const key = event.key.toLowerCase();
      if (key === 'f') {
        event.preventDefault();
        setNotepadOpen(true, { focusFind: true });
        return;
      }
      if (key === 'h') {
        event.preventDefault();
        setNotepadOpen(true, { showReplace: true, focusFind: true });
        return;
      }
      if (key === 'g') {
        event.preventDefault();
        setNotepadOpen(true, { focusFind: false });
        el.editorGotoInput?.focus();
        el.editorGotoInput?.select();
        return;
      }
    }

    if (event.key === 'Escape') {
      if (previewFullscreen) {
        setPreviewFullscreen(false);
      } else if (editorFullscreen) {
        if (notepadOpen && document.activeElement !== el.editor) {
          el.editor.focus();
        } else {
          setEditorFullscreen(false);
        }
      } else if (notepadOpen) {
        setNotepadOpen(false);
      }
    }
  });

  // Toggle Anteprima rapida
  el.btnFastPreview?.addEventListener('click', () => {
    fastPreviewEnabled = !fastPreviewEnabled;
    syncFastPreviewUI();
    appendLog(
      'info',
      fastPreviewEnabled
        ? 'Modalità Anteprima rapida attiva. Il download .3MF/.STL userà comunque qualità piena.'
        : 'Modalità Qualità piena ripristinata.'
    );
  });

  // Export & Download (.3MF / .STL sempre a qualità piena)
  el.btnExport.addEventListener('click', () => startCompile());
  el.btnDownload3mf.addEventListener('click', () => handleExportDownload('3mf'));
  el.btnDownloadStl.addEventListener('click', () => handleExportDownload('stl'));

  // Banner errore
  el.btnRetry.addEventListener('click', () => {
    hideErrorBanner();
    if (!engineReady) {
      initWorker();
    } else {
      startCompile();
    }
  });

  el.btnDismissError.addEventListener('click', hideErrorBanner);

  // Controlli console
  el.btnCopyLog.addEventListener('click', async () => {
    const lines = Array.from(el.consoleOutput.querySelectorAll('.log-line')).map(
      (node) => node.textContent.trim()
    );
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      appendLog('info', 'Log copiato negli appunti.');
    } catch {
      appendLog('stderr', 'Impossibile accedere agli appunti del browser.');
    }
  });

  el.btnClearLog.addEventListener('click', () => {
    el.consoleOutput.innerHTML = '';
    appendLog('info', 'Console pulita.');
  });
}

// Bootstrap applicazione
function bootstrap() {
  el.versionBadge.textContent = APP_VERSION;
  el.footerVersion.textContent = APP_VERSION;

  let savedCode = null;
  let savedFilename = null;
  try {
    savedCode = localStorage.getItem(STORAGE_KEY_CODE);
    savedFilename = localStorage.getItem(STORAGE_KEY_FILENAME);
  } catch {
    savedCode = null;
    savedFilename = null;
  }

  if (savedCode !== null) {
    el.editor.value = savedCode;
    if (savedFilename) {
      el.outputName.value = savedFilename;
      filenameManuallyEdited = true;
    } else {
      syncAutoFilename();
    }
  } else {
    el.editor.value = EXAMPLE_SCAD;
    syncAutoFilename();
  }
  updateEditorStats();

  if (el.previewHost) {
    preview3d = createPreview3D(el.previewHost, {
      onLog: appendLog,
      onError: (msg) => setPreviewOverlay('error', 'Errore anteprima WebGL', msg),
      onGridChange: ({ sizeMm, stepMm, canDenser, canCoarser }) => {
        if (el.previewGridScaleText) {
          el.previewGridScaleText.textContent = `1 quad. = ${stepMm} mm`;
        }
        if (el.previewGridScale) {
          el.previewGridScale.title = `Ogni quadratino della griglia misura ${stepMm} mm (piano ${sizeMm} × ${sizeMm} mm)`;
        }
        if (el.btnGridDenser) el.btnGridDenser.disabled = !canDenser;
        if (el.btnGridCoarser) el.btnGridCoarser.disabled = !canCoarser;
      },
    });
    syncPreviewControls();
    setPreviewOverlay(
      'empty',
      'Nessun modello compilato',
      'Premi "Compila ed Esporta .3MF" per ispezionare la geometria 3D.'
    );
  }

  bindEvents();
  // Forza il repaint immediato del thumb scrollbar su Chromium al solo mouseenter/mouseleave
  document
    .querySelectorAll('.scad-editor, .console-output, .sync-modal-list, .modal-panel, .gallery-view')
    .forEach((node) => {
      node.addEventListener('mouseenter', () => {
        node.classList.add('scroll-hover');
        // Forza invalidazione del layer scrollbar in Chromium senza spostare lo scroll
        const top = node.scrollTop;
        node.scrollTop = top;
      });
      node.addEventListener('mouseleave', () => {
        node.classList.remove('scroll-hover');
        const top = node.scrollTop;
        node.scrollTop = top;
      });
    });
  syncFastPreviewUI();
  gallery = createGalleryController({
    onLog: appendLog,
    isEngineReady: () => engineReady,
    onOpenGitHubCreds: () => githubSync?.open(),
    onSelectModel: ({ model, code, autoCompile }) => {
      activeGalleryModel = model;
      loadedFileBaseName = sanitizeFilename(model.file, 'Untitled');
      filenameManuallyEdited = false;
      el.editor.value = code;
      el.outputName.value = loadedFileBaseName;
      updateEditorStats();
      persistEditorState();
      invalidateCompiledIfChanged();
      hideErrorBanner();

      if (preview3d) {
        preview3d.clear();
        previewHasMesh = false;
        syncPreviewControls();
        setPreviewOverlay(
          'empty',
          `Caricato: ${model.title}`,
          autoCompile
            ? 'Avvio compilazione in corso...'
            : 'Premi "Compila" per generare e ispezionare il modello 3D.'
        );
      }

      if (autoCompile) {
        startCompile();
      }
    },
  });

  githubSync = createGitHubSyncController({
    getScadCode: () => el.editor.value,
    getModelMeta: () => {
      const dimsText = el.metricDims?.textContent || '';
      const validDims = dimsText && !dimsText.includes('—') ? dimsText : '';
      return {
        filename: el.outputName.value || extractFilenameFromScad(el.editor.value, 'Untitled'),
        title: (el.outputName.value || 'Modello OpenSCAD').replaceAll('_', ' '),
        dimensions: validDims,
        hasPreview: previewHasMesh,
      };
    },
    capturePreviewBase64: (w, h) => (preview3d && previewHasMesh ? preview3d.captureSnapshotBase64(w, h) : null),
    onLog: appendLog,
    onSaved: (payload) => {
      if (payload?.entry) {
        activeGalleryModel = payload.entry;
        gallery?.markSyncedFromSave(payload);
      } else {
        gallery?.reloadCatalog();
      }
    },
  });

  setupInstallFlow();
  registerServiceWorker();

  appendLog('info', `OpenForge ${APP_VERSION} avviato (zero-build-step, 100% lato client).`);
  initWorker();
}

bootstrap();
