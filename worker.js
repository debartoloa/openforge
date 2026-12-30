/**
 * OpenForge — Web Worker per compilazione OpenSCAD lato client via WASM
 * Usa openscad-wasm@0.0.4 (ES Module su jsDelivr CDN, licenza GPL-2.0)
 * e monta localmente Liberation Fonts 2.1.5 (SIL OFL 1.1) + fontconfig nel FS virtuale.
 * Nessun override nascosto: il codice .scad viene scritto ed eseguito integralmente.
 */

const OPENSCAD_CDN = 'https://cdn.jsdelivr.net/npm/openscad-wasm@0.0.4/openscad.js';
const FONT_BUNDLE_VERSION = 'liberation-2.1.5';
const BUNDLED_FONTS = [
  'LiberationSans-Regular.ttf',
  'LiberationSans-Bold.ttf',
  'LiberationSans-Italic.ttf',
  'LiberationSans-BoldItalic.ttf',
  'LiberationMono-Regular.ttf',
];

const FONTS_CONF_XML = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <dir>/fonts</dir>
  <cachedir>/tmp/fontconfig</cachedir>
  <alias>
    <family>sans-serif</family>
    <prefer><family>Liberation Sans</family></prefer>
  </alias>
  <alias>
    <family>Arial</family>
    <prefer><family>Liberation Sans</family></prefer>
  </alias>
  <alias>
    <family>Helvetica</family>
    <prefer><family>Liberation Sans</family></prefer>
  </alias>
  <alias>
    <family>monospace</family>
    <prefer><family>Liberation Mono</family></prefer>
  </alias>
  <match target="pattern">
    <edit name="family" mode="append_last">
      <string>Liberation Sans</string>
    </edit>
  </match>
</fontconfig>
`;

let createOpenSCADFn = null;
let loadedFonts = null; // Map<string, Uint8Array>
let fontLoadErrors = [];

/**
 * Crea una directory nel FS virtuale Emscripten ignorando EEXIST.
 * @param {object} fs
 * @param {string} dirPath
 */
function ensureDir(fs, dirPath) {
  try {
    fs.mkdir(dirPath);
  } catch {
    // Directory già esistente
  }
}

/**
 * Scarica i font .ttf locali una sola volta per worker e li conserva in memoria.
 */
async function ensureFontsLoaded() {
  if (loadedFonts) return;

  loadedFonts = new Map();
  fontLoadErrors = [];

  await Promise.all(
    BUNDLED_FONTS.map(async (filename) => {
      const fontUrl = new URL(`./assets/fonts/${filename}`, self.location.href).href;
      try {
        const res = await fetch(fontUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} (${fontUrl})`);
        }
        const buf = new Uint8Array(await res.arrayBuffer());
        if (buf.byteLength < 1024) {
          throw new Error(`File font troncato o non valido (${buf.byteLength} B)`);
        }
        loadedFonts.set(filename, buf);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        fontLoadErrors.push(`Impossibile caricare font locale ${filename}: ${msg}`);
      }
    })
  );
}

/**
 * Monta fontconfig (/fonts/fonts.conf, /etc/fonts/fonts.conf) e tutti i .ttf nel FS virtuale WASM.
 * @param {object} core Istanza Emscripten OpenSCAD
 * @returns {number} Numero di file .ttf montati
 */
function mountFonts(core) {
  const fs = core.FS;
  ensureDir(fs, '/fonts');
  ensureDir(fs, '/etc');
  ensureDir(fs, '/etc/fonts');
  ensureDir(fs, '/tmp');
  ensureDir(fs, '/tmp/fontconfig');

  fs.writeFile('/fonts/fonts.conf', FONTS_CONF_XML);
  fs.writeFile('/etc/fonts/fonts.conf', FONTS_CONF_XML);

  let count = 0;
  if (loadedFonts) {
    for (const [filename, bytes] of loadedFonts.entries()) {
      fs.writeFile(`/fonts/${filename}`, bytes);
      count += 1;
    }
  }
  return count;
}

/**
 * Restituisce la firma attiva dei font caricati (inclusa nella compileKey).
 */
function getFontSignature() {
  const names = loadedFonts ? Array.from(loadedFonts.keys()).sort().join(',') : 'none';
  return `${FONT_BUNDLE_VERSION}:${names}`;
}

/**
 * Classifica ogni riga di stderr OpenSCAD per distinguere rumore benigno WASM
 * da veri warning/errori su font, glifi, booleane o geometrie degeneri.
 * @param {string} line
 * @returns {{ level: 'stdout'|'stderr'|'error', isDiagnostic: boolean, category: string|null }}
 */
function classifyStderrLine(line) {
  const lower = line.toLowerCase();

  // Rumore benigno del build Emscripten OpenSCAD-WASM (non deve oscurare veri warning)
  if (
    lower.includes('could not initialize localization') ||
    lower.startsWith('geometries in cache:') ||
    lower.startsWith('geometry cache size') ||
    lower.startsWith('cgal polyhedrons in cache:') ||
    lower.startsWith('cgal cache size') ||
    lower.startsWith('total rendering time:') ||
    lower.startsWith('top level object is a 3d object') ||
    /^\s*(?:convex|facets|triangles|simple)\s*:/i.test(line)
  ) {
    return { level: 'stdout', isDiagnostic: false, category: null };
  }

  // Errori critici su font, sintassi o booleane
  if (
    lower.includes('fontconfig error') ||
    lower.includes("can't get font") ||
    lower.includes('cannot load default config') ||
    lower.includes('missing glyph') ||
    lower.includes('freetype')
  ) {
    return { level: 'error', isDiagnostic: true, category: 'font' };
  }

  if (lower.startsWith('error:') || lower.includes('parser error') || lower.includes('syntax error')) {
    return { level: 'error', isDiagnostic: true, category: 'syntax' };
  }

  // Warning su geometria, manifold, booleane degeneri o oggetti vuoti
  if (
    lower.startsWith('warning:') ||
    lower.includes('not a valid 2-manifold') ||
    lower.includes('degenerate') ||
    lower.includes('self-intersect') ||
    lower.includes('cgal error') ||
    lower.includes('current top level object is empty') ||
    lower.includes('deprecated:')
  ) {
    return { level: 'stderr', isDiagnostic: true, category: 'geometry' };
  }

  return { level: 'stderr', isDiagnostic: false, category: null };
}

/**
 * Estrae un eventuale numero di riga dai log di errore OpenSCAD.
 * @param {string[]} lines
 * @returns {number|null}
 */
function extractLineNumber(lines) {
  for (const line of lines) {
    const match = line.match(/\bline\s+(\d+)\b/i);
    if (match) return Number.parseInt(match[1], 10);
  }
  return null;
}

/**
 * Converte un errore generico in un messaggio leggibile in italiano.
 * @param {unknown} err
 * @returns {{ errorCode: string, message: string, details: string }}
 */
function describeError(err) {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('out of memory') || lower.includes('memory')) {
    return {
      errorCode: 'OUT_OF_MEMORY',
      message: 'Memoria WebAssembly insufficiente per compilare questa geometria.',
      details: `${raw}\nSuggerimento: riduci temporaneamente $fn o semplifica le operazioni minkowski/hull più pesanti.`,
    };
  }

  if (lower.includes('failed to fetch') || lower.includes('network') || lower.includes('load')) {
    return {
      errorCode: 'WASM_LOAD_FAILED',
      message: 'Impossibile scaricare il motore OpenSCAD WASM dal CDN.',
      details: `${raw}\nVerifica la connessione Internet o che cdn.jsdelivr.net non sia bloccato.`,
    };
  }

  return {
    errorCode: 'COMPILE_FAILED',
    message: 'Errore durante la compilazione OpenSCAD.',
    details: raw,
  };
}

/**
 * Carica il modulo ES openscad-wasm dal CDN (una sola volta per worker).
 */
async function ensureEngineLoaded() {
  if (createOpenSCADFn) return;

  self.postMessage({
    type: 'STATUS',
    message: 'Caricamento motore OpenSCAD WASM e font...',
  });

  const mod = await import(OPENSCAD_CDN);
  if (!mod || typeof mod.createOpenSCAD !== 'function') {
    throw new Error('Modulo openscad-wasm caricato ma funzione createOpenSCAD non trovata.');
  }

  createOpenSCADFn = mod.createOpenSCAD;
}

self.addEventListener('message', async (event) => {
  const data = event.data || {};
  const { type, code, jobId, compileKey, qualityMode = 'full' } = data;

  if (type === 'INIT') {
    try {
      await Promise.all([ensureEngineLoaded(), ensureFontsLoaded()]);
      for (const errMsg of fontLoadErrors) {
        self.postMessage({ type: 'LOG', level: 'stderr', text: errMsg, jobId: null });
      }
      self.postMessage({
        type: 'READY',
        cdn: OPENSCAD_CDN,
        fontsLoaded: loadedFonts ? loadedFonts.size : 0,
        fontSignature: getFontSignature(),
      });
    } catch (err) {
      const info = describeError(err);
      self.postMessage({
        type: 'ERROR',
        errorCode: info.errorCode,
        message: info.message,
        details: info.details,
        lineNumber: null,
        jobId: jobId ?? null,
      });
    }
    return;
  }

  if (type === 'COMPILE') {
    const startTime = performance.now();
    const stderrLines = [];
    const diagnosticWarnings = [];

    try {
      if (typeof code !== 'string' || code.trim().length === 0) {
        self.postMessage({
          type: 'ERROR',
          errorCode: 'EMPTY_SCAD',
          message: 'Il codice .scad è vuoto.',
          details: 'Inserisci o carica un file OpenSCAD valido prima di avviare la compilazione.',
          lineNumber: null,
          jobId,
          compileKey,
        });
        return;
      }

      await Promise.all([ensureEngineLoaded(), ensureFontsLoaded()]);

      self.postMessage({
        type: 'STATUS',
        message:
          qualityMode === 'fast'
            ? 'Compilazione anteprima rapida (bozza)...'
            : 'Compilazione geometria a qualità piena...',
        jobId,
      });

      // Nuova istanza pulita a ogni compilazione: zero stato residuo e zero override nascosti
      const openscad = await createOpenSCADFn({
        noInitialRun: true,
        print: (text) => {
          const line = String(text ?? '');
          if (line.length > 0) {
            self.postMessage({ type: 'LOG', level: 'stdout', text: line, jobId });
          }
        },
        printErr: (text) => {
          const line = String(text ?? '');
          if (line.length === 0) return;

          stderrLines.push(line);
          const classified = classifyStderrLine(line);
          if (classified.isDiagnostic) {
            diagnosticWarnings.push({ category: classified.category, message: line });
          }
          self.postMessage({
            type: 'LOG',
            level: classified.level,
            text: line,
            jobId,
          });
        },
      });

      const core = openscad.getInstance();
      if (!core || !core.FS || typeof core.callMain !== 'function') {
        throw new Error('Istanza OpenSCAD WASM non inizializzata correttamente.');
      }

      // Monta fontconfig e Liberation Fonts nel FS virtuale prima della compilazione
      const mountedFontsCount = mountFonts(core);
      if (mountedFontsCount === 0 && /\btext\s*\(/.test(code)) {
        const warnMsg =
          'Nessun font .ttf montato nel FS virtuale WASM: il nodo text() potrebbe non essere renderizzato.';
        diagnosticWarnings.push({ category: 'font', message: warnMsg });
        self.postMessage({ type: 'LOG', level: 'error', text: warnMsg, jobId });
      }

      // Scrive il file esattamente come fornito dall'utente
      core.FS.writeFile('/input.scad', code);

      // Esegue OpenSCAD CLI senza alcun flag -D o override nascosto
      const exitCode = core.callMain(['/input.scad', '-o', '/output.stl']);

      if (exitCode !== 0) {
        const lineNumber = extractLineNumber(stderrLines);
        const message = lineNumber
          ? `Errore OpenSCAD alla riga ${lineNumber} (exit code ${exitCode}).`
          : `Compilazione fallita con exit code ${exitCode}.`;
        self.postMessage({
          type: 'ERROR',
          errorCode: 'OPENSCAD_EXIT_ERROR',
          message,
          details:
            diagnosticWarnings.map((w) => w.message).join('\n') ||
            stderrLines.join('\n') ||
            'Controlla il pannello Console / Log per maggiori dettagli.',
          lineNumber,
          jobId,
          compileKey,
        });
        return;
      }

      let rawStl;
      try {
        rawStl = core.FS.readFile('/output.stl', { encoding: 'binary' });
      } catch {
        const lineNumber = extractLineNumber(stderrLines);
        self.postMessage({
          type: 'ERROR',
          errorCode: 'NO_OUTPUT',
          message: lineNumber
            ? `Nessuna mesh generata (errore alla riga ${lineNumber}).`
            : 'Nessun file STL generato da OpenSCAD.',
          details:
            diagnosticWarnings.map((w) => w.message).join('\n') ||
            stderrLines.join('\n') ||
            'Verifica che il codice contenga almeno un oggetto 3D valido (non solo commenti o primitive 2D).',
          lineNumber,
          jobId,
          compileKey,
        });
        return;
      }

      if (!rawStl || rawStl.byteLength === 0) {
        self.postMessage({
          type: 'ERROR',
          errorCode: 'EMPTY_OUTPUT',
          message: 'OpenSCAD ha generato una mesh vuota (0 byte).',
          details:
            diagnosticWarnings.map((w) => w.message).join('\n') ||
            stderrLines.join('\n') ||
            'La geometria risultante non contiene volume (es. differenza che rimuove tutto il solido).',
          lineNumber: extractLineNumber(stderrLines),
          jobId,
          compileKey,
        });
        return;
      }

      // Copia su un buffer indipendente per il trasferimento zero-copy verso il main thread
      const stlCopy = new Uint8Array(rawStl.byteLength);
      stlCopy.set(rawStl);
      const durationMs = Math.round(performance.now() - startTime);

      self.postMessage(
        {
          type: 'COMPILED',
          stlBuffer: stlCopy,
          durationMs,
          jobId,
          compileKey,
          qualityMode,
          warnings: diagnosticWarnings,
          mountedFontsCount,
        },
        [stlCopy.buffer]
      );
    } catch (err) {
      const info = describeError(err);
      const lineNumber = extractLineNumber(stderrLines);
      self.postMessage({
        type: 'ERROR',
        errorCode: info.errorCode,
        message: lineNumber ? `${info.message} (riga ${lineNumber})` : info.message,
        details: stderrLines.length > 0 ? `${stderrLines.join('\n')}\n${info.details}` : info.details,
        lineNumber,
        jobId,
        compileKey,
      });
    }
  }
});
