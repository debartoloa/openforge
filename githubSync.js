/**
 * OpenForge — Modulo salvataggio/caricamento modelli su GitHub (REST API v3)
 * Salva direttamente nel repository:
 *   1) models/<id>.scad
 *   2) models/previews/<id>.png (se disponibile anteprima 3D nel viewport)
 *   3) models/catalog.json (aggiornamento catalogo Galleria)
 *
 * Credenziali (Personal Access Token + owner/repo/branch) gestite esclusivamente
 * in locale via localStorage, mai salvate nel repository.
 */

import { sanitizeFilename } from './threeMF.js?v=0.14.3';

const STORAGE_KEY_GH = 'openforge_github_creds_v1';
const DEFAULT_CONFIG = Object.freeze({
  owner: 'debartoloa',
  repo: 'openforge',
  branch: 'main',
});

/**
 * Codifica una stringa UTF-8 (inclusi caratteri accentati/simboli) in Base64 standard.
 * Compatibile sia con browser che con Node.js.
 * @param {string} text
 * @returns {string}
 */
export function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decodifica una stringa Base64 (anche con newline GitHub API) in UTF-8.
 * @param {string} base64
 * @returns {string}
 */
export function decodeBase64Utf8(base64) {
  const clean = String(base64 ?? '').replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Inserisce o aggiorna una voce modello in catalog.json (nuovi modelli in cima).
 * Funzione pura, testabile in Node CLI.
 * @param {{ version?: string, models?: Array<object> }} catalog
 * @param {object} entry
 * @returns {{ version: string, models: Array<object> }}
 */
export function upsertCatalogEntry(catalog, entry) {
  const version = (catalog && catalog.version) || '1.0';
  const existing = Array.isArray(catalog?.models) ? [...catalog.models] : [];
  const idx = existing.findIndex((m) => m.id === entry.id || m.file === entry.file);

  if (idx >= 0) {
    existing[idx] = { ...existing[idx], ...entry };
  } else {
    existing.unshift(entry);
  }

  return { version, models: existing };
}

/**
 * Rimuove una voce modello da catalog.json per id o nome file.
 * Funzione pura, testabile in Node CLI.
 * @param {{ version?: string, models?: Array<object> }} catalog
 * @param {string} idOrFile
 * @returns {{ version: string, models: Array<object> }}
 */
export function removeCatalogEntry(catalog, idOrFile) {
  const version = (catalog && catalog.version) || '1.0';
  const existing = Array.isArray(catalog?.models) ? catalog.models : [];
  return {
    version,
    models: existing.filter((m) => m.id !== idOrFile && m.file !== idOrFile),
  };
}

/**
 * Converte uno status HTTP GitHub API in un messaggio diagnostico leggibile in italiano.
 * @param {number} status
 * @param {string} [apiMessage]
 * @returns {string}
 */
export function formatGitHubError(status, apiMessage = '') {
  const detail = apiMessage ? ` (${apiMessage})` : '';
  if (status === 401) {
    return `Token GitHub non valido o scaduto (HTTP 401)${detail}. Controlla il Personal Access Token.`;
  }
  if (status === 403) {
    return `Permessi insufficienti sul repository (HTTP 403)${detail}. Verifica che il token abbia "Contents: Read and write".`;
  }
  if (status === 404) {
    return `Repository o branch non trovato (HTTP 404)${detail}. Controlla Owner, Repository, Branch e accesso del token.`;
  }
  if (status === 409) {
    return `Conflitto di aggiornamento sul file (HTTP 409)${detail}. Riprova tra un istante.`;
  }
  if (status === 422) {
    return `Richiesta rifiutata da GitHub (HTTP 422)${detail}.`;
  }
  return `Errore GitHub API HTTP ${status}${detail}.`;
}

/**
 * Legge le credenziali GitHub salvate in localStorage (se presenti).
 */
export function loadSavedConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_GH);
    if (!raw) return { ...DEFAULT_CONFIG, token: '', remember: true };
    const parsed = JSON.parse(raw);
    return {
      owner: parsed.owner || DEFAULT_CONFIG.owner,
      repo: parsed.repo || DEFAULT_CONFIG.repo,
      branch: parsed.branch || DEFAULT_CONFIG.branch,
      token: parsed.token || '',
      remember: true,
    };
  } catch {
    return { ...DEFAULT_CONFIG, token: '', remember: true };
  }
}

/**
 * Salva o rimuove le credenziali GitHub da localStorage.
 */
function saveConfigToStorage(cfg, remember) {
  try {
    if (!remember) {
      localStorage.removeItem(STORAGE_KEY_GH);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY_GH,
      JSON.stringify({
        owner: cfg.owner,
        repo: cfg.repo,
        branch: cfg.branch,
        token: cfg.token,
      })
    );
  } catch {
    // Ignora errori storage in modalità privata
  }
}

function clearSavedConfig() {
  try {
    localStorage.removeItem(STORAGE_KEY_GH);
  } catch {
    // Ignora
  }
}

/**
 * Recupera SHA (e opzionalmente contenuto) di un file esistente su GitHub.
 */
async function githubGetFile(cfg, repoPath) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${repoPath}?ref=${encodeURIComponent(cfg.branch)}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (cfg.token) {
    headers.Authorization = `Bearer ${cfg.token}`;
  }
  const res = await fetch(url, { headers, cache: 'no-store' });

  if (res.status === 404) {
    return null;
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatGitHubError(res.status, body.message));
  }
  return body;
}

/**
 * Elimina un file esistente su GitHub tramite Contents API.
 */
async function githubDeleteFile(cfg, repoPath, existingSha, commitMessage) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${repoPath}`;
  const res = await fetch(url, {
    method: 'DELETE',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      message: commitMessage,
      sha: existingSha,
      branch: cfg.branch,
    }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatGitHubError(res.status, body.message));
  }
  return body;
}

/**
 * Legge dal repository remoto catalog.json e la mappa file -> SHA in models/.
 * Funziona anche senza token sui repository pubblici.
 */
export async function fetchRemoteSyncSnapshot(cfg = loadSavedConfig()) {
  const catalogFile = await githubGetFile(cfg, 'models/catalog.json');
  const catalog =
    catalogFile && catalogFile.content
      ? JSON.parse(decodeBase64Utf8(catalogFile.content))
      : { version: '1.0', models: [] };

  const dirEntries = await githubGetFile(cfg, 'models');
  const remoteShaMap = {};
  if (Array.isArray(dirEntries)) {
    for (const item of dirEntries) {
      if (item && item.type === 'file' && item.name && item.sha) {
        remoteShaMap[item.name] = item.sha;
      }
    }
  }

  return {
    catalog,
    catalogSha: catalogFile?.sha || null,
    remoteShaMap,
  };
}

/**
 * Scarica il testo .scad e il relativo SHA direttamente da GitHub.
 */
export async function fetchRemoteScadFile(cfg, filename) {
  const fileObj = await githubGetFile(cfg, `models/${filename}`);
  if (!fileObj || !fileObj.content) {
    throw new Error(`File models/${filename} non trovato sul repository remoto.`);
  }
  return {
    code: decodeBase64Utf8(fileObj.content),
    sha: fileObj.sha,
  };
}

/**
 * Carica o sovrascrive un modello locale su GitHub (incluso catalog.json).
 */
export async function pushLocalModelToGitHub(cfg, record) {
  if (!cfg || !cfg.token) {
    throw new Error('Token GitHub mancante. Configura le credenziali in "Salva su GitHub".');
  }

  const scadRepoPath = `models/${record.file}`;
  const existingScad = await githubGetFile(cfg, scadRepoPath);
  const putRes = await githubPutFile(
    cfg,
    scadRepoPath,
    encodeUtf8Base64(record.code),
    `${existingScad ? 'chore' : 'feat'}: sync ${record.file} via OpenForge`,
    existingScad?.sha || null
  );

  const catalogFile = await githubGetFile(cfg, 'models/catalog.json');
  const catalogData =
    catalogFile && catalogFile.content
      ? JSON.parse(decodeBase64Utf8(catalogFile.content))
      : { version: '1.0', models: [] };

  const entry = {
    id: record.id,
    title: record.title || record.id,
    file: record.file,
    category: record.category || 'Altro',
    dimensions: record.dimensions || '—',
    description: record.description || '',
    tags: Array.isArray(record.tags) ? record.tags : [],
    added: record.added || new Date().toISOString().split('T')[0],
  };
  if (record.preview) {
    entry.preview = record.preview;
  }

  const updatedCatalog = upsertCatalogEntry(catalogData, entry);
  await githubPutFile(
    cfg,
    'models/catalog.json',
    encodeUtf8Base64(`${JSON.stringify(updatedCatalog, null, 2)}\n`),
    `chore: sync catalog entry for ${record.id} via OpenForge`,
    catalogFile?.sha || null
  );

  return {
    newSha: putRes?.content?.sha || null,
    entry,
  };
}

/**
 * Elimina un modello dal repository GitHub (.scad, preview PNG se presente e voce in catalog.json).
 */
export async function deleteModelFromGitHub(cfg, model, onStep = () => {}) {
  if (!cfg || !cfg.token) {
    throw new Error('Token GitHub mancante. Inserisci il Personal Access Token in "Salva su GitHub" per eliminare dal repository.');
  }

  const scadPath = `models/${model.file}`;
  onStep(`Eliminazione ${scadPath}...`);
  const existingScad = await githubGetFile(cfg, scadPath);
  if (existingScad && existingScad.sha) {
    await githubDeleteFile(cfg, scadPath, existingScad.sha, `chore: delete ${model.file} via OpenForge`);
  }

  if (model.preview) {
    const previewPath = `models/${model.preview}`;
    onStep(`Eliminazione ${previewPath}...`);
    const existingPreview = await githubGetFile(cfg, previewPath);
    if (existingPreview && existingPreview.sha) {
      await githubDeleteFile(cfg, previewPath, existingPreview.sha, `chore: delete preview for ${model.id} via OpenForge`);
    }
  }

  onStep('Aggiornamento models/catalog.json...');
  const catalogFile = await githubGetFile(cfg, 'models/catalog.json');
  if (catalogFile && catalogFile.content) {
    const catalogData = JSON.parse(decodeBase64Utf8(catalogFile.content));
    const updated = removeCatalogEntry(catalogData, model.id);
    await githubPutFile(
      cfg,
      'models/catalog.json',
      encodeUtf8Base64(`${JSON.stringify(updated, null, 2)}\n`),
      `chore: remove ${model.id} from gallery catalog via OpenForge`,
      catalogFile.sha
    );
  }
}

/**
 * Crea o aggiorna un file su GitHub tramite Contents API (contenuto già in Base64).
 */
async function githubPutFile(cfg, repoPath, base64Content, commitMessage, existingSha = null) {
  const url = `https://api.github.com/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/contents/${repoPath}`;
  const payload = {
    message: commitMessage,
    content: base64Content,
    branch: cfg.branch,
  };
  if (existingSha) {
    payload.sha = existingSha;
  }

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${cfg.token}`,
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify(payload),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(formatGitHubError(res.status, body.message));
  }
  return body;
}

/**
 * Inizializza la modale "Salva su GitHub" e il salvataggio credenziali locale.
 */
export function createGitHubSyncController({
  getScadCode,
  getModelMeta,
  capturePreviewBase64,
  onLog,
  onSaved,
}) {
  const log = typeof onLog === 'function' ? onLog : () => {};

  const dom = {
    openBtn: document.getElementById('btn-github-save'),
    modal: document.getElementById('github-modal'),
    closeBtn: document.getElementById('btn-gh-close'),
    cancelBtn: document.getElementById('btn-gh-cancel'),
    submitBtn: document.getElementById('btn-gh-submit'),

    credsSummary: document.getElementById('gh-creds-summary'),
    credsSummaryText: document.getElementById('gh-creds-summary-text'),
    credsToggleBtn: document.getElementById('btn-gh-edit-creds'),
    credsPanel: document.getElementById('gh-creds-panel'),
    ownerInput: document.getElementById('gh-owner'),
    repoInput: document.getElementById('gh-repo'),
    branchInput: document.getElementById('gh-branch'),
    tokenInput: document.getElementById('gh-token'),
    toggleTokenVisBtn: document.getElementById('btn-gh-toggle-token'),
    rememberCheck: document.getElementById('gh-remember-creds'),
    clearCredsBtn: document.getElementById('btn-gh-clear-creds'),

    titleInput: document.getElementById('gh-model-title'),
    slugInput: document.getElementById('gh-model-slug'),
    categoryInput: document.getElementById('gh-model-category'),
    dimsInput: document.getElementById('gh-model-dims'),
    descInput: document.getElementById('gh-model-desc'),
    tagsInput: document.getElementById('gh-model-tags'),
    includePreviewCheck: document.getElementById('gh-include-preview'),
    previewHint: document.getElementById('gh-preview-hint'),

    statusBox: document.getElementById('gh-status-box'),
    statusSpinner: document.getElementById('gh-status-spinner'),
    statusText: document.getElementById('gh-status-text'),
    statusLink: document.getElementById('gh-status-link'),
  };

  let isUploading = false;
  let sessionConfig = loadSavedConfig();

  function setStatus(mode, text, linkHref = '') {
    if (!dom.statusBox) return;
    if (mode === 'hidden') {
      dom.statusBox.hidden = true;
      return;
    }
    dom.statusBox.hidden = false;
    dom.statusBox.dataset.mode = mode;
    dom.statusText.textContent = text;
    dom.statusSpinner.hidden = mode !== 'loading';
    if (linkHref) {
      dom.statusLink.href = linkHref;
      dom.statusLink.hidden = false;
    } else {
      dom.statusLink.hidden = true;
    }
  }

  function syncCredsUI(forceExpand = false) {
    const hasToken = Boolean(sessionConfig.token && sessionConfig.token.trim().length > 0);
    dom.ownerInput.value = sessionConfig.owner;
    dom.repoInput.value = sessionConfig.repo;
    dom.branchInput.value = sessionConfig.branch;
    dom.tokenInput.value = sessionConfig.token;
    dom.rememberCheck.checked = sessionConfig.remember;

    if (hasToken && !forceExpand) {
      dom.credsSummary.hidden = false;
      dom.credsSummaryText.textContent = `Credenziali pronte · ${sessionConfig.owner}/${sessionConfig.repo} (${sessionConfig.branch})`;
      dom.credsPanel.hidden = true;
    } else {
      dom.credsSummary.hidden = !hasToken;
      if (hasToken) {
        dom.credsSummaryText.textContent = `Credenziali pronte · ${sessionConfig.owner}/${sessionConfig.repo} (${sessionConfig.branch})`;
      }
      dom.credsPanel.hidden = false;
    }
  }

  function openModal() {
    if (!dom.modal) return;
    const code = typeof getScadCode === 'function' ? getScadCode() : '';
    if (!code || code.trim().length === 0) {
      log('error', 'Salvataggio su GitHub annullato: l\'editor .scad è vuoto.');
      return;
    }

    sessionConfig = loadSavedConfig();
    syncCredsUI(false);

    const meta = typeof getModelMeta === 'function' ? getModelMeta() : {};
    const slug = sanitizeFilename(meta.filename || 'modello_openforge', 'modello_openforge');
    dom.slugInput.value = slug;
    dom.titleInput.value = meta.title || slug.replaceAll('_', ' ');
    dom.dimsInput.value = meta.dimensions || '';
    if (!dom.descInput.value.trim()) {
      dom.descInput.value = `Modello OpenSCAD (${slug}.scad) salvato da OpenForge.`;
    }

    const hasPreview = Boolean(meta.hasPreview);
    dom.includePreviewCheck.checked = hasPreview;
    dom.includePreviewCheck.disabled = !hasPreview;
    dom.previewHint.textContent = hasPreview
      ? 'Verrà salvata anche l\'immagine 3D attuale del viewport.'
      : 'Compila prima il modello se vuoi salvare anche l\'anteprima 3D.';

    setStatus('hidden', '');
    dom.submitBtn.disabled = false;
    dom.modal.hidden = false;
    requestAnimationFrame(() => dom.modal.classList.add('visible'));
  }

  function closeModal() {
    if (!dom.modal || isUploading) return;
    dom.modal.classList.remove('visible');
    setTimeout(() => {
      if (!dom.modal.classList.contains('visible')) {
        dom.modal.hidden = true;
      }
    }, 200);
  }

  async function handleSave() {
    if (isUploading) return;

    const code = typeof getScadCode === 'function' ? getScadCode() : '';
    if (!code || code.trim().length === 0) {
      setStatus('error', 'Il codice .scad nell\'editor è vuoto.');
      return;
    }

    const cfg = {
      owner: dom.ownerInput.value.trim(),
      repo: dom.repoInput.value.trim(),
      branch: dom.branchInput.value.trim() || 'main',
      token: dom.tokenInput.value.trim(),
      remember: dom.rememberCheck.checked,
    };

    if (!cfg.owner || !cfg.repo || !cfg.token) {
      syncCredsUI(true);
      setStatus(
        'error',
        'Inserisci Owner, Repository e Personal Access Token GitHub (permesso "Contents: Read and write") per continuare.'
      );
      return;
    }

    const slug = sanitizeFilename(dom.slugInput.value, 'modello_openforge').toLowerCase();
    const title = dom.titleInput.value.trim() || slug;
    const category = dom.categoryInput.value.trim() || 'Altro';
    const dimensions = dom.dimsInput.value.trim() || '—';
    const description = dom.descInput.value.trim() || `Modello OpenSCAD ${title}.`;
    const tags = dom.tagsInput.value
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    sessionConfig = cfg;
    saveConfigToStorage(cfg, cfg.remember);

    isUploading = true;
    dom.submitBtn.disabled = true;
    dom.cancelBtn.disabled = true;
    dom.closeBtn.disabled = true;

    try {
      const scadFilename = `${slug}.scad`;
      const scadRepoPath = `models/${scadFilename}`;

      // 1. Carica / aggiorna il file .scad
      setStatus('loading', `Caricamento di ${scadRepoPath} su GitHub...`);
      const existingScad = await githubGetFile(cfg, scadRepoPath);
      const scadRes = await githubPutFile(
        cfg,
        scadRepoPath,
        encodeUtf8Base64(code),
        `${existingScad ? 'chore' : 'feat'}: save ${scadFilename} via OpenForge`,
        existingScad?.sha || null
      );

      // 2. Opzionale: carica anteprima 3D PNG catturata dal viewport WebGL
      let previewRel = null;
      if (dom.includePreviewCheck.checked && typeof capturePreviewBase64 === 'function') {
        const pngBase64 = capturePreviewBase64(480, 300);
        if (pngBase64) {
          const previewRepoPath = `models/previews/${slug}.png`;
          setStatus('loading', `Caricamento anteprima 3D (${previewRepoPath})...`);
          const existingPng = await githubGetFile(cfg, previewRepoPath);
          await githubPutFile(
            cfg,
            previewRepoPath,
            pngBase64,
            `chore: save 3D preview for ${slug} via OpenForge`,
            existingPng?.sha || null
          );
          previewRel = `previews/${slug}.png`;
        }
      }

      // 3. Aggiorna models/catalog.json
      setStatus('loading', 'Aggiornamento models/catalog.json...');
      const catalogFile = await githubGetFile(cfg, 'models/catalog.json');
      let catalogData = { version: '1.0', models: [] };
      if (catalogFile && catalogFile.content) {
        catalogData = JSON.parse(decodeBase64Utf8(catalogFile.content));
      }

      const today = new Date().toISOString().split('T')[0];
      const newEntry = {
        id: slug,
        title,
        file: scadFilename,
        category,
        dimensions,
        description,
        tags: tags.length > 0 ? tags : [category.toLowerCase(), 'openforge'],
        added: today,
      };
      if (previewRel) {
        newEntry.preview = previewRel;
      }

      const updatedCatalog = upsertCatalogEntry(catalogData, newEntry);
      await githubPutFile(
        cfg,
        'models/catalog.json',
        encodeUtf8Base64(`${JSON.stringify(updatedCatalog, null, 2)}\n`),
        `feat: register ${slug} in gallery catalog via OpenForge`,
        catalogFile?.sha || null
      );

      const fileHtmlUrl =
        scadRes?.content?.html_url ||
        `https://github.com/${cfg.owner}/${cfg.repo}/blob/${cfg.branch}/${scadRepoPath}`;

      setStatus(
        'success',
        `Salvato "${scadFilename}" e aggiornata la Galleria su ${cfg.owner}/${cfg.repo}!`,
        fileHtmlUrl
      );
      log(
        'success',
        `Modello "${title}" (${scadFilename}) caricato su GitHub (${cfg.owner}/${cfg.repo}@${cfg.branch}).`
      );
      syncCredsUI(false);

      if (typeof onSaved === 'function') {
        onSaved({
          slug,
          title,
          file: scadFilename,
          entry: newEntry,
          code,
          remoteSha: scadRes?.content?.sha || null,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus('error', msg);
      log('error', `Salvataggio su GitHub fallito: ${msg}`);
    } finally {
      isUploading = false;
      dom.submitBtn.disabled = false;
      dom.cancelBtn.disabled = false;
      dom.closeBtn.disabled = false;
    }
  }

  function bindEvents() {
    dom.openBtn?.addEventListener('click', openModal);
    dom.closeBtn?.addEventListener('click', closeModal);
    dom.cancelBtn?.addEventListener('click', closeModal);
    dom.submitBtn?.addEventListener('click', handleSave);

    dom.modal?.addEventListener('click', (event) => {
      if (event.target === dom.modal) closeModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dom.modal && !dom.modal.hidden) {
        closeModal();
      }
    });

    dom.credsToggleBtn?.addEventListener('click', () => {
      dom.credsPanel.hidden = !dom.credsPanel.hidden;
    });

    dom.toggleTokenVisBtn?.addEventListener('click', () => {
      const isPwd = dom.tokenInput.type === 'password';
      dom.tokenInput.type = isPwd ? 'text' : 'password';
      dom.toggleTokenVisBtn.textContent = isPwd ? 'Nascondi' : 'Mostra';
    });

    dom.clearCredsBtn?.addEventListener('click', () => {
      clearSavedConfig();
      sessionConfig = { ...DEFAULT_CONFIG, token: '', remember: true };
      syncCredsUI(true);
      setStatus('hidden', '');
      log('info', 'Credenziali GitHub rimosse dalla memoria locale del browser.');
    });
  }

  bindEvents();

  return {
    open: openModal,
    close: closeModal,
  };
}
