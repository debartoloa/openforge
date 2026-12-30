/**
 * SCAD2MF — Modulo ES6 per parsing STL (Binary / ASCII) e generazione archivio .3mf
 * Standard: 3MF Core Specification 1.2.3
 * Dipendenza esterna: JSZip (caricato via CDN in pagina, licenza MIT)
 */

const VERTEX_SCALE = 1e5; // Quantizzazione 0.00001 mm per deduplicazione vertici

/**
 * Esegue l'escape dei caratteri speciali XML.
 * @param {string} value
 * @returns {string}
 */
function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

/**
 * Formatta un numero floating-point in stringa decimale compatta e pulita per XML.
 * @param {number} n
 * @returns {string}
 */
function formatCoord(n) {
  const safe = Math.abs(n) < 1e-9 ? 0 : n;
  return Number(safe.toFixed(5)).toString();
}

/**
 * Converte un input binario (Uint8Array / ArrayBuffer / string) in Uint8Array.
 * @param {Uint8Array|ArrayBuffer|string} input
 * @returns {Uint8Array}
 */
function normalizeBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (typeof input === 'string') return new TextEncoder().encode(input);
  throw new TypeError('Formato STL non valido: atteso Uint8Array, ArrayBuffer o stringa.');
}

/**
 * Verifica se il buffer corrisponde rigorosamente a un STL binario.
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
function isBinaryStl(bytes) {
  if (bytes.byteLength < 84) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const triCount = view.getUint32(80, true);
  return 84 + triCount * 50 === bytes.byteLength;
}

/**
 * Crea un accumulatore mesh con deduplicazione dei vertici e bounding box.
 */
function createMeshBuilder() {
  const vertexMap = new Map();
  const vertices = [];
  const triangles = [];

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  function addVertex(x, y, z) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error('Coordinate vertice non valide (NaN o Infinity) nella mesh STL.');
    }

    const qx = Math.round(x * VERTEX_SCALE);
    const qy = Math.round(y * VERTEX_SCALE);
    const qz = Math.round(z * VERTEX_SCALE);
    const key = `${qx},${qy},${qz}`;

    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;

    const index = vertices.length;
    vertexMap.set(key, index);
    vertices.push([x, y, z]);

    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;

    return index;
  }

  function addTriangle(ax, ay, az, bx, by, bz, cx, cy, cz) {
    const v1 = addVertex(ax, ay, az);
    const v2 = addVertex(bx, by, bz);
    const v3 = addVertex(cx, cy, cz);
    // Scarta triangoli degeneri (due o più vertici coincidenti)
    if (v1 === v2 || v2 === v3 || v1 === v3) return;
    triangles.push([v1, v2, v3]);
  }

  function finalize() {
    if (triangles.length === 0) {
      throw new Error(
        'La mesh risultante è vuota (0 triangoli). Verifica che il codice .scad generi un solido 3D valido e non solo geometria 2D.'
      );
    }

    return {
      vertices,
      triangles,
      bounds: { minX, minY, minZ, maxX, maxY, maxZ },
      sizeX: maxX - minX,
      sizeY: maxY - minY,
      sizeZ: maxZ - minZ,
      vertexCount: vertices.length,
      triangleCount: triangles.length,
    };
  }

  return { addTriangle, finalize };
}

/**
 * Esegue il parsing di un file STL (rileva automaticamente Binary o ASCII).
 * @param {Uint8Array|ArrayBuffer|string} stlInput
 * @returns {object} Dati mesh deduplicati e bounding box in mm
 */
export function parseStl(stlInput) {
  const bytes = normalizeBytes(stlInput);
  if (bytes.byteLength === 0) {
    throw new Error('File STL vuoto (0 byte) restituito da OpenSCAD.');
  }

  const builder = createMeshBuilder();

  if (isBinaryStl(bytes)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const triCount = view.getUint32(80, true);
    let offset = 84;

    for (let i = 0; i < triCount; i += 1) {
      // Salta la normale (12 byte: 3 × Float32)
      offset += 12;

      const ax = view.getFloat32(offset, true);
      const ay = view.getFloat32(offset + 4, true);
      const az = view.getFloat32(offset + 8, true);

      const bx = view.getFloat32(offset + 12, true);
      const by = view.getFloat32(offset + 16, true);
      const bz = view.getFloat32(offset + 20, true);

      const cx = view.getFloat32(offset + 24, true);
      const cy = view.getFloat32(offset + 28, true);
      const cz = view.getFloat32(offset + 32, true);

      // Salta attributo (2 byte)
      offset += 38;

      builder.addTriangle(ax, ay, az, bx, by, bz, cx, cy, cz);
    }
  } else {
    const text = new TextDecoder('utf-8').decode(bytes);
    const vertexRegex = /vertex\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:[eE][-+]?\d+)?)/g;
    const coords = [];
    let match;

    while ((match = vertexRegex.exec(text)) !== null) {
      coords.push(
        Number.parseFloat(match[1]),
        Number.parseFloat(match[2]),
        Number.parseFloat(match[3])
      );
      if (coords.length === 9) {
        builder.addTriangle(
          coords[0], coords[1], coords[2],
          coords[3], coords[4], coords[5],
          coords[6], coords[7], coords[8]
        );
        coords.length = 0;
      }
    }
  }

  return builder.finalize();
}

/**
 * Genera i 3 file XML standard di un archivio .3mf (Core Spec 1.2.3).
 * @param {object} meshData Output di parseStl()
 * @param {object} [options]
 * @param {string} [options.title='model']
 * @param {string} [options.appName='SCAD2MF v0.1.0']
 * @returns {{ contentTypesXml: string, relsXml: string, modelXml: string }}
 */
export function sanitizeFilename(raw, fallback = 'Untitled') {
  const cleaned = String(raw ?? '')
    .trim()
    .replace(/\.(scad|3mf|stl)$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^[_.]+|[_.]+$/g, '');
  return cleaned || fallback;
}

/**
 * Pulisce e tronca un testo libero estratto dai commenti per usarlo come nome file sicuro.
 * @param {string} text
 * @param {number} [maxLen=48]
 * @returns {string}
 */
function normalizeTitleCandidate(text, maxLen = 48) {
  let cleaned = String(text ?? '')
    .replace(/\*\/$/g, '')
    .replace(/^\*+\s*/, '')
    .replace(/\([^)]*\)/g, ' ') // rimuove note tra parentesi (es. unità o misure)
    .replace(/\s+(?:—|–|\|)\s+.+$/, '') // mantiene solo la parte principale prima del separatore
    .replace(/\s+-\s+.+$/, (match, offset) => (offset >= 4 ? '' : match))
    .replace(/[.,;:!?'"`]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (cleaned.length > maxLen) {
    const cut = cleaned.slice(0, maxLen);
    const lastSpace = cut.lastIndexOf(' ');
    cleaned = (lastSpace >= 12 ? cut.slice(0, lastSpace) : cut).trim();
  }

  return cleaned;
}

/**
 * Estrae automaticamente un nome file dalle prime righe di commento di un `.scad`.
 * Priorità:
 *   1) Riferimento esplicito `.scad` (es. `// nome_file.scad`, `// File: nome_file.scad`).
 *   2) Etichetta titolo/nome/modello/pezzo (es. `// Titolo: Supporto parete`, `// Pezzo A: ...`).
 *   3) Prima riga di commento descrittiva utile (ignorando separatori, licenze, autore, data, TODO).
 *   4) Fallback (`'Untitled'`).
 * @param {string} code
 * @param {string} [fallback='Untitled']
 * @returns {string}
 */
export function extractFilenameFromScad(code, fallback = 'Untitled') {
  if (typeof code !== 'string' || code.trim().length === 0) {
    return fallback;
  }

  const lines = code.split(/\r?\n/).slice(0, 15);
  let inBlockComment = false;
  const commentLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let commentText = null;
    if (inBlockComment) {
      commentText = trimmed.replace(/\*\/.*$/, '').replace(/^\*+\s*/, '').trim();
      if (trimmed.includes('*/')) inBlockComment = false;
    } else if (trimmed.startsWith('//')) {
      commentText = trimmed.slice(2).trim();
    } else if (trimmed.startsWith('/*')) {
      commentText = trimmed.slice(2).replace(/\*\/.*$/, '').trim();
      if (!trimmed.includes('*/')) inBlockComment = true;
    } else {
      // Interrompe appena inizia codice OpenSCAD non commentato
      break;
    }

    if (commentText) {
      commentLines.push(commentText);
    }
  }

  if (commentLines.length === 0) {
    return fallback;
  }

  // 1. Riferimento esplicito a un file .scad
  for (const commentText of commentLines) {
    const match = commentText.match(/([^\s"'`<>|*?]+\.scad)(?=[\s"'`),;*]|$)/i);
    if (match) {
      const base = match[1].split(/[\\/]/).pop();
      return sanitizeFilename(base, fallback);
    }
  }

  // 2. Titolo/nome con etichetta esplicita
  const labeledRe =
    /^(?:title|titolo|name|nome|model|modello|project|progetto|object|oggetto|part|pezzo(?:\s+[a-z0-9]+)?)\s*[:=\-]\s*(.+)$/i;
  for (const commentText of commentLines) {
    const m = commentText.match(labeledRe);
    if (m) {
      const candidate = normalizeTitleCandidate(m[1]);
      if (candidate.length >= 3 && /[a-zA-Z0-9À-ÿ]/.test(candidate)) {
        return sanitizeFilename(candidate, fallback);
      }
    }
  }

  // 3. Prima riga di commento descrittiva utile
  const ignoreRe =
    /^(?:[-=_*#~./\\|\s]+|(?:author|autore|license|licenza|copyright|date|data|version|versione|url|http|https|todo|fixme|note|nota|warning|attenzione|parametri|parameters)\b.*|v?\d+(?:\.\d+)+.*)$/i;

  for (const commentText of commentLines) {
    if (ignoreRe.test(commentText)) continue;
    if (/^https?:\/\//i.test(commentText)) continue;
    if (/^\$f[nas]\s*=/.test(commentText)) continue;

    const candidate = normalizeTitleCandidate(commentText);
    if (candidate.length >= 3 && /[a-zA-ZÀ-ÿ]/.test(candidate)) {
      return sanitizeFilename(candidate, fallback);
    }
  }

  return fallback;
}

/**
 * Verifica in modo euristico se un testo degli appunti è compatibile con un listato OpenSCAD (.scad).
 * Restituisce `{ valid: boolean, reason: string }`.
 * @param {string} rawText
 * @returns {{ valid: boolean, reason: string }}
 */
export function validateScadClipboard(rawText) {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return {
      valid: false,
      reason: 'Gli appunti sono vuoti.',
    };
  }

  const text = rawText.trim();

  // Esclude URL isolati
  if (/^https?:\/\/\S+$/i.test(text)) {
    return {
      valid: false,
      reason: 'Gli appunti contengono un URL, non un listato OpenSCAD.',
    };
  }

  // Esclude documenti HTML / XML / SVG
  if (/^(?:<!doctype\s+html|<html|<body|<head|<div|<span|<svg|<\?xml)/i.test(text)) {
    return {
      valid: false,
      reason: 'Gli appunti contengono HTML/XML/SVG, non codice OpenSCAD.',
    };
  }

  // Esclude JSON puro
  if (
    (text.startsWith('{') && text.endsWith('}')) ||
    (text.startsWith('[') && text.endsWith(']'))
  ) {
    try {
      JSON.parse(text);
      return {
        valid: false,
        reason: 'Gli appunti contengono dati JSON, non codice OpenSCAD.',
      };
    } catch {
      // Non è JSON valido, continua il controllo OpenSCAD
    }
  }

  // Esclude chiaramente altri linguaggi comuni
  const nonScadPatterns = [
    { re: /\b(?:console\.log|document\.getElementById|window\.addEventListener)\s*\(/, label: 'JavaScript' },
    { re: /^\s*(?:const|let|var)\s+[a-zA-Z_$][\w$]*\s*=/m, label: 'JavaScript/TypeScript' },
    { re: /^\s*(?:def\s+[a-zA-Z_]\w*\s*\(|from\s+[\w.]+\s+import\s+)/m, label: 'Python' },
    { re: /^\s*(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b/im, label: 'SQL' },
  ];
  for (const { re, label } of nonScadPatterns) {
    if (re.test(text)) {
      return {
        valid: false,
        reason: `Il contenuto sembra codice ${label}, non OpenSCAD (.scad).`,
      };
    }
  }

  // Segnali tipici OpenSCAD: primitive, trasformazioni, booleane, moduli e variabili speciali
  const scadKeywordCallRe =
    /\b(?:cube|sphere|cylinder|polyhedron|square|circle|polygon|union|difference|intersection|hull|minkowski|translate|rotate|scale|mirror|multmatrix|color|offset|linear_extrude|rotate_extrude|projection|render|resize|surface|echo|assert|import)\s*\(/;
  const scadDeclRe = /^\s*(?:module|function)\s+[a-zA-Z_]\w*\s*\(/m;
  const scadIncludeRe = /^\s*(?:include|use)\s*<[^>]+>/m;
  const scadSpecialVarRe = /\$f[nas]\s*=/;
  const scadAssignmentRe = /^\s*[a-zA-Z_]\w*\s*=\s*[^;=\n]+;/m;

  const hasKeywordCall = scadKeywordCallRe.test(text);
  const hasDecl = scadDeclRe.test(text);
  const hasInclude = scadIncludeRe.test(text);
  const hasSpecialVar = scadSpecialVarRe.test(text);
  const hasAssignment = scadAssignmentRe.test(text);

  if (hasKeywordCall || hasDecl || hasInclude || hasSpecialVar) {
    return { valid: true, reason: 'Codice OpenSCAD rilevato.' };
  }

  if (hasAssignment && (text.includes(';') || text.includes('//') || text.includes('/*'))) {
    return { valid: true, reason: 'Assegnazioni OpenSCAD rilevate.' };
  }

  return {
    valid: false,
    reason:
      'Il contenuto degli appunti non sembra un listato OpenSCAD valido (nessuna primitiva, modulo, include o assegnazione rilevata).',
  };
}

/**
 * Riduce in modo non distruttivo la risoluzione delle curve su una copia in memoria del codice .scad
 * per velocizzare l'anteprima rapida, preservando commenti, stringhe e poligoni bassi (es. $fn=6 esagoni).
 * @param {string} code
 * @param {{ maxFn?: number, minFa?: number, minFs?: number }} [opts]
 * @returns {{ code: string, modified: boolean, maxFn: number }}
 */
export function applyFastPreviewResolution(code, opts = {}) {
  const maxFn = Number.isFinite(opts.maxFn) ? opts.maxFn : 16;
  const minFa = Number.isFinite(opts.minFa) ? opts.minFa : 18;
  const minFs = Number.isFinite(opts.minFs) ? opts.minFs : 1.8;

  if (typeof code !== 'string' || code.length === 0) {
    return { code: '', modified: false, maxFn };
  }

  let modified = false;
  let sawAnyResolutionParam = false;

  // Tokenizza preservando commenti (//, /* */) e stringhe ("...") intatti
  const tokenRe = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[^/"']+|./g;
  const parts = code.match(tokenRe) || [code];

  const transformed = parts
    .map((part) => {
      if (part.startsWith('//') || part.startsWith('/*') || part.startsWith('"')) {
        return part;
      }

      let chunk = part;

      // 1. Cap di $fn = <N> (globale o inline) solo se N > maxFn (preserva esagoni/triangoli)
      chunk = chunk.replace(/(\$fn\s*=\s*)(\d+(?:\.\d+)?)/g, (full, prefix, numStr) => {
        sawAnyResolutionParam = true;
        const val = Number.parseFloat(numStr);
        if (val > maxFn) {
          modified = true;
          return `${prefix}${maxFn}`;
        }
        return full;
      });

      // 2. Cap di variabili comuni di risoluzione (es. fn_res = 48;) solo se > maxFn
      chunk = chunk.replace(
        /(\b(?:fn_res|fn_detail|fn_curve|curve_fn)\s*=\s*)(\d+(?:\.\d+)?)/gi,
        (full, prefix, numStr) => {
          sawAnyResolutionParam = true;
          const val = Number.parseFloat(numStr);
          if (val > maxFn) {
            modified = true;
            return `${prefix}${maxFn}`;
          }
          return full;
        }
      );

      // 3. Alza $fa troppo bassi (< minFa)
      chunk = chunk.replace(/(\$fa\s*=\s*)(\d+(?:\.\d+)?)/g, (full, prefix, numStr) => {
        sawAnyResolutionParam = true;
        const val = Number.parseFloat(numStr);
        if (val > 0 && val < minFa) {
          modified = true;
          return `${prefix}${minFa}`;
        }
        return full;
      });

      // 4. Alza $fs troppo piccoli (< minFs)
      chunk = chunk.replace(/(\$fs\s*=\s*)(\d+(?:\.\d+)?)/g, (full, prefix, numStr) => {
        sawAnyResolutionParam = true;
        const val = Number.parseFloat(numStr);
        if (val > 0 && val < minFs) {
          modified = true;
          return `${prefix}${minFs}`;
        }
        return full;
      });

      return chunk;
    })
    .join('');

  // Se lo script non definisce nessun parametro di risoluzione, antepone $fa/$fs rapidi
  if (!sawAnyResolutionParam) {
    modified = true;
    return {
      code: `$fa = ${minFa}; $fs = ${minFs};\n${transformed}`,
      modified,
      maxFn,
    };
  }

  return { code: transformed, modified, maxFn };
}

/**
 * Calcola una chiave deterministica (dual FNV-1a 32-bit + lunghezza) sull'intero sorgente .scad,
 * sulla firma dei font montati e sulla modalità di qualità ('full' | 'fast').
 * @param {string} code
 * @param {string} [fontSignature='liberation-2.1.5']
 * @param {string} [qualityMode='full']
 * @returns {string}
 */
export function computeCompileKey(code, fontSignature = 'liberation-2.1.5', qualityMode = 'full') {
  const input = `${qualityMode}\u0000${fontSignature}\u0000${String(code ?? '')}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}-${String(code ?? '').length}`;
}

export function build3mfXml(meshData, options = {}) {
  const title = escapeXml(options.title || 'model');
  const appName = escapeXml(options.appName || 'OpenForge v0.13.0');
  const creationDate = new Date().toISOString().split('T')[0];

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  const vertexLines = meshData.vertices.map(
    ([x, y, z]) =>
      `          <vertex x="${formatCoord(x)}" y="${formatCoord(y)}" z="${formatCoord(z)}"/>`
  );

  const triangleLines = meshData.triangles.map(
    ([v1, v2, v3]) =>
      `          <triangle v1="${v1}" v2="${v2}" v3="${v3}"/>`
  );

  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="it-IT" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
  <metadata name="Title">${title}</metadata>
  <metadata name="Application">${appName}</metadata>
  <metadata name="CreationDate">${creationDate}</metadata>
  <resources>
    <object id="1" type="model" name="${title}">
      <mesh>
        <vertices>
${vertexLines.join('\n')}
        </vertices>
        <triangles>
${triangleLines.join('\n')}
        </triangles>
      </mesh>
    </object>
  </resources>
  <build>
    <item objectid="1"/>
  </build>
</model>`;

  return { contentTypesXml, relsXml, modelXml };
}

/**
 * Converte un buffer STL in un archivio .3mf pronto per la stampa 3D.
 * @param {Uint8Array|ArrayBuffer|string} stlInput
 * @param {object} [options]
 * @param {string} [options.title='model']
 * @param {string} [options.appName='SCAD2MF v0.1.0']
 * @param {Function} [options.JSZip] Istanza opzionale di JSZip (altrimenti usa globalThis.JSZip)
 * @returns {Promise<{ blob: Blob, stats: object, meshData: object }>}
 */
export async function create3mfBlob(stlInput, options = {}) {
  const ZipLib = options.JSZip || globalThis.JSZip;
  if (!ZipLib) {
    throw new Error(
      'Libreria JSZip non caricata. Verifica la connessione Internet o ricarica la pagina.'
    );
  }

  const meshData = parseStl(stlInput);
  const { contentTypesXml, relsXml, modelXml } = build3mfXml(meshData, options);

  const zip = new ZipLib();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('3D/3dmodel.model', modelXml);

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'model/3mf',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    stats: {
      sizeX: meshData.sizeX,
      sizeY: meshData.sizeY,
      sizeZ: meshData.sizeZ,
      vertexCount: meshData.vertexCount,
      triangleCount: meshData.triangleCount,
      fileSizeBytes: blob.size,
    },
    meshData,
  };
}
