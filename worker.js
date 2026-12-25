/**
 * SCAD2MF — Web Worker per compilazione OpenSCAD lato client via WASM
 * Usa openscad-wasm@0.0.4 (ES Module su jsDelivr CDN, licenza GPL-2.0).
 * Nessun override nascosto: il codice .scad viene scritto ed eseguito integralmente.
 */

const OPENSCAD_CDN = 'https://cdn.jsdelivr.net/npm/openscad-wasm@0.0.4/openscad.js';

let createOpenSCADFn = null;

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
    message: 'Caricamento motore OpenSCAD WASM...',
  });

  const mod = await import(OPENSCAD_CDN);
  if (!mod || typeof mod.createOpenSCAD !== 'function') {
    throw new Error('Modulo openscad-wasm caricato ma funzione createOpenSCAD non trovata.');
  }

  createOpenSCADFn = mod.createOpenSCAD;
}

self.addEventListener('message', async (event) => {
  const data = event.data || {};
  const { type, code, jobId } = data;

  if (type === 'INIT') {
    try {
      await ensureEngineLoaded();
      self.postMessage({
        type: 'READY',
        cdn: OPENSCAD_CDN,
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

    try {
      if (typeof code !== 'string' || code.trim().length === 0) {
        self.postMessage({
          type: 'ERROR',
          errorCode: 'EMPTY_SCAD',
          message: 'Il codice .scad è vuoto.',
          details: 'Inserisci o carica un file OpenSCAD valido prima di avviare la compilazione.',
          lineNumber: null,
          jobId,
        });
        return;
      }

      await ensureEngineLoaded();

      self.postMessage({
        type: 'STATUS',
        message: 'Compilazione geometria in corso...',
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
          if (line.length > 0) {
            stderrLines.push(line);
            self.postMessage({ type: 'LOG', level: 'stderr', text: line, jobId });
          }
        },
      });

      const core = openscad.getInstance();
      if (!core || !core.FS || typeof core.callMain !== 'function') {
        throw new Error('Istanza OpenSCAD WASM non inizializzata correttamente.');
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
          details: stderrLines.join('\n') || 'Controlla il pannello Console / Log per maggiori dettagli.',
          lineNumber,
          jobId,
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
            stderrLines.join('\n') ||
            'Verifica che il codice contenga almeno un oggetto 3D valido (non solo commenti o primitive 2D).',
          lineNumber,
          jobId,
        });
        return;
      }

      if (!rawStl || rawStl.byteLength === 0) {
        self.postMessage({
          type: 'ERROR',
          errorCode: 'EMPTY_OUTPUT',
          message: 'OpenSCAD ha generato una mesh vuota (0 byte).',
          details:
            stderrLines.join('\n') ||
            'La geometria risultante non contiene volume (es. differenza che rimuove tutto il solido).',
          lineNumber: extractLineNumber(stderrLines),
          jobId,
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
      });
    }
  }
});
