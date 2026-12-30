/**
 * OpenForge — Utility pure per modalità Notepad dell'editor OpenSCAD
 * (Trova, Sostituisci, Sostituisci tutto, Vai a riga, posizione Riga/Colonna).
 * Modulo ES6 privo di dipendenze DOM, testabile direttamente in Node CLI.
 */

/**
 * Trova tutte le occorrenze di `query` in `text`.
 * @param {string} text
 * @param {string} query
 * @param {{ caseSensitive?: boolean }} [opts]
 * @returns {Array<{ start: number, end: number }>}
 */
export function findMatches(text, query, opts = {}) {
  if (typeof text !== 'string' || typeof query !== 'string' || query.length === 0) {
    return [];
  }
  const caseSensitive = Boolean(opts.caseSensitive);
  const haystack = caseSensitive ? text : text.toLowerCase();
  const needle = caseSensitive ? query : query.toLowerCase();

  const matches = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const idx = haystack.indexOf(needle, pos);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + needle.length });
    pos = idx + needle.length;
  }
  return matches;
}

/**
 * Sostituisce tutte le occorrenze di `query` con `replacement`.
 * @param {string} text
 * @param {string} query
 * @param {string} replacement
 * @param {{ caseSensitive?: boolean }} [opts]
 * @returns {{ text: string, count: number }}
 */
export function replaceAllMatches(text, query, replacement, opts = {}) {
  const matches = findMatches(text, query, opts);
  if (matches.length === 0) {
    return { text: String(text ?? ''), count: 0 };
  }
  const rep = String(replacement ?? '');
  let out = '';
  let lastEnd = 0;
  for (const m of matches) {
    out += text.slice(lastEnd, m.start) + rep;
    lastEnd = m.end;
  }
  out += text.slice(lastEnd);
  return { text: out, count: matches.length };
}

/**
 * Calcola Riga e Colonna (1-based) a partire dall'indice del cursore.
 * @param {string} text
 * @param {number} index
 * @returns {{ line: number, col: number }}
 */
export function getLineColFromIndex(text, index) {
  const safeText = String(text ?? '');
  const clamped = Math.max(0, Math.min(Number(index) || 0, safeText.length));
  const before = safeText.slice(0, clamped);
  const lastNl = before.lastIndexOf('\n');
  let line = 1;
  for (let i = 0; i < before.length; i += 1) {
    if (before.charCodeAt(i) === 10) line += 1;
  }
  const col = lastNl === -1 ? clamped + 1 : clamped - lastNl;
  return { line, col };
}

/**
 * Restituisce gli indici `{ start, end }` della riga `lineNumber` (1-based).
 * @param {string} text
 * @param {number} lineNumber
 * @returns {{ start: number, end: number, line: number }}
 */
export function getRangeForLine(text, lineNumber) {
  const safeText = String(text ?? '');
  const lines = safeText.split('\n');
  const target = Math.max(1, Math.min(Math.floor(Number(lineNumber) || 1), lines.length));
  let offset = 0;
  for (let i = 0; i < target - 1; i += 1) {
    offset += lines[i].length + 1;
  }
  return {
    start: offset,
    end: offset + lines[target - 1].length,
    line: target,
  };
}
