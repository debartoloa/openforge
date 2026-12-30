/**
 * OpenForge — Archivio locale IndexedDB per i modelli della Galleria
 * e motore di pianificazione allineamento bidirezionale GitHub <-> Locale.
 */

const DB_NAME = 'openforge_models_db';
const DB_VERSION = 1;
const STORE_NAME = 'models';

/**
 * Calcola un hash veloce deterministico del codice .scad per rilevare modifiche reali.
 * @param {string} text
 * @returns {string}
 */
export function hashScadCode(text) {
  const s = String(text ?? '').replace(/\r\n/g, '\n');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Calcola il piano di sincronizzazione tra modelli locali e repository GitHub.
 * Funzione pura, testabile in Node CLI senza browser.
 *
 * Regole:
 *  - Modello nuovo su GitHub (mai scaricato in locale) -> autoPull (scarica subito senza chiedere)
 *  - Modello modificato su GitHub (SHA cambiato) e locale pulito -> confirmPullOverwrite (chiede conferma)
 *  - Modello modificato in locale (dirty) e GitHub invariato -> confirmPushOverwrite (chiede conferma)
 *  - Modello presente solo in locale -> confirmPushNew (chiede conferma prima di caricare su GitHub)
 *  - Entrambi modificati (dirty + SHA remoto diverso) -> conflicts (chiede scelta per singolo modello)
 *
 * @param {Array<object>} localModels
 * @param {Array<object>} remoteModels
 * @param {Record<string, string>} remoteShaMap Mappa file -> blob SHA GitHub
 */
export function computeSyncPlan(localModels = [], remoteModels = [], remoteShaMap = {}) {
  const localById = new Map(localModels.map((m) => [m.id, m]));
  const remoteById = new Map(remoteModels.map((m) => [m.id, m]));

  const autoPull = [];
  const confirmPullOverwrite = [];
  const confirmPushOverwrite = [];
  const confirmPushNew = [];
  const conflicts = [];
  const inSync = [];

  for (const remote of remoteModels) {
    const remoteSha =
      remoteShaMap instanceof Map
        ? remoteShaMap.get(remote.file) || null
        : remoteShaMap[remote.file] || null;
    const local = localById.get(remote.id);

    if (!local) {
      autoPull.push({ id: remote.id, remote, remoteSha });
      continue;
    }

    const remoteChanged = Boolean(remoteSha && local.remoteSha && remoteSha !== local.remoteSha);
    const localChanged = Boolean(local.dirty);

    if (localChanged && remoteChanged) {
      conflicts.push({ id: remote.id, local, remote, remoteSha });
    } else if (localChanged) {
      confirmPushOverwrite.push({ id: remote.id, local, remote, remoteSha });
    } else if (remoteChanged) {
      confirmPullOverwrite.push({ id: remote.id, local, remote, remoteSha });
    } else {
      inSync.push({ id: remote.id, local, remote, remoteSha });
    }
  }

  for (const local of localModels) {
    if (!remoteById.has(local.id)) {
      if (local.dirty || local.localOnly) {
        confirmPushNew.push({ id: local.id, local });
      }
    }
  }

  return {
    autoPull,
    confirmPullOverwrite,
    confirmPushOverwrite,
    confirmPushNew,
    conflicts,
    inSync,
  };
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponibile in questo browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Errore apertura IndexedDB.'));
  });
}

export async function getAllLocalModels() {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function getLocalModel(id) {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function putLocalModel(record) {
  const db = await openDatabase();
  return await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteLocalModel(id) {
  try {
    const db = await openDatabase();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    return false;
  }
}
