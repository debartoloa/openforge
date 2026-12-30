/**
 * OpenForge — Modulo Galleria Modelli SCAD (4 colonne compatte, eliminazione & sync bidirezionale GitHub)
 * Combina il catalogo del repository (./models/catalog.json) con la cache/modifiche locali in IndexedDB.
 */

import {
  hashScadCode,
  computeSyncPlan,
  getAllLocalModels,
  getLocalModel,
  putLocalModel,
  deleteLocalModel,
} from './localStore.js?v=0.14.2';
import {
  loadSavedConfig,
  fetchRemoteSyncSnapshot,
  fetchRemoteScadFile,
  pushLocalModelToGitHub,
  deleteModelFromGitHub,
} from './githubSync.js?v=0.14.2';

const CATALOG_URL = './models/catalog.json';

/**
 * Filtra i modelli del catalogo per categoria e query di ricerca (titolo, file, descrizione, tag).
 * Funzione pura, testabile in Node CLI senza DOM.
 * @param {Array<object>} models
 * @param {{ query?: string, category?: string }} [filters]
 * @returns {Array<object>}
 */
export function filterCatalogModels(models, filters = {}) {
  if (!Array.isArray(models)) return [];
  const category = String(filters.category || 'Tutti');
  const query = String(filters.query || '').trim().toLowerCase();

  return models.filter((item) => {
    if (category !== 'Tutti' && item.category !== category) {
      return false;
    }
    if (!query) return true;

    const haystack = [
      item.title,
      item.file,
      item.category,
      item.description,
      item.dimensions,
      ...(Array.isArray(item.tags) ? item.tags : []),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();

    return haystack.includes(query);
  });
}

/**
 * Estrae le categorie uniche presenti nel catalogo precedute da "Tutti".
 * @param {Array<object>} models
 * @returns {string[]}
 */
export function extractCategories(models) {
  const set = new Set();
  if (Array.isArray(models)) {
    for (const item of models) {
      if (item && item.category) set.add(item.category);
    }
  }
  return ['Tutti', ...Array.from(set)];
}

/**
 * Inizializza la vista Galleria Modelli SCAD, eliminazione e allineamento bidirezionale GitHub.
 */
export function createGalleryController({ onSelectModel, onLog, isEngineReady, onOpenGitHubCreds }) {
  const log = typeof onLog === 'function' ? onLog : () => {};
  const canCompile = typeof isEngineReady === 'function' ? isEngineReady : () => false;

  const dom = {
    tabStudio: document.getElementById('tab-studio'),
    viewStudio: document.getElementById('view-studio'),
    openBtn: document.getElementById('btn-gallery'),
    countBadge: document.getElementById('gallery-count-badge'),
    totalPill: document.getElementById('gallery-total-pill'),
    modal: document.getElementById('gallery-modal'),
    closeBtn: document.getElementById('btn-gallery-close'),
    syncBtn: document.getElementById('btn-gallery-sync'),
    searchInput: document.getElementById('gallery-search'),
    categoriesWrap: document.getElementById('gallery-categories'),
    stateBox: document.getElementById('gallery-state'),
    stateSpinner: document.getElementById('gallery-state-spinner'),
    stateText: document.getElementById('gallery-state-text'),
    retryBtn: document.getElementById('btn-gallery-retry'),
    grid: document.getElementById('gallery-grid'),

    // Modale conferma eliminazione
    deleteModal: document.getElementById('delete-modal'),
    deleteTitle: document.getElementById('delete-model-name'),
    deleteRemoteCheck: document.getElementById('delete-remote-check'),
    deleteStatus: document.getElementById('delete-status-box'),
    deleteSpinner: document.getElementById('delete-status-spinner'),
    deleteStatusText: document.getElementById('delete-status-text'),
    deleteCancelBtn: document.getElementById('btn-delete-cancel'),
    deleteCloseBtn: document.getElementById('btn-delete-close'),
    deleteConfirmBtn: document.getElementById('btn-delete-confirm'),

    // Modale conferma allineamento GitHub <-> Locale
    syncModal: document.getElementById('sync-modal'),
    syncSummary: document.getElementById('sync-modal-summary'),
    syncList: document.getElementById('sync-modal-list'),
    syncStatus: document.getElementById('sync-status-box'),
    syncSpinner: document.getElementById('sync-status-spinner'),
    syncStatusText: document.getElementById('sync-status-text'),
    syncCancelBtn: document.getElementById('btn-sync-cancel'),
    syncCloseBtn: document.getElementById('btn-sync-close'),
    syncApplyBtn: document.getElementById('btn-sync-apply'),
  };

  let remoteModels = [];
  let localModelsMap = new Map();
  let mergedModels = [];
  let catalogLoaded = false;
  let isLoadingCatalog = false;
  let isSyncing = false;
  let activeCategory = 'Tutti';
  let searchQuery = '';
  let activeLoadingId = null;
  let pendingDeleteModel = null;
  let pendingSyncItems = []; // [{ id, kind, label, badgeText, badgeClass, item }]

  function setStatus(mode, text) {
    if (!dom.stateBox) return;
    if (mode === 'hidden') {
      dom.stateBox.hidden = true;
      return;
    }
    dom.stateBox.hidden = false;
    dom.stateBox.dataset.mode = mode;
    dom.stateText.textContent = text;
    dom.stateSpinner.hidden = mode !== 'loading';
    dom.retryBtn.hidden = mode !== 'error';
  }

  function rebuildMergedModels() {
    const byId = new Map();

    for (const remote of remoteModels) {
      const local = localModelsMap.get(remote.id);
      byId.set(remote.id, {
        ...remote,
        _inRemote: true,
        _inLocal: Boolean(local),
        _dirty: Boolean(local && local.dirty),
        _localOnly: false,
      });
    }

    for (const local of localModelsMap.values()) {
      if (!byId.has(local.id)) {
        byId.set(local.id, {
          ...local,
          _inRemote: false,
          _inLocal: true,
          _dirty: Boolean(local.dirty),
          _localOnly: true,
        });
      }
    }

    mergedModels = Array.from(byId.values());
    updateCountBadge();
  }

  function updateCountBadge() {
    const total = mergedModels.length;
    const dirtyCount = mergedModels.filter((m) => m._dirty).length;
    if (dom.countBadge) {
      if (total > 0) {
        dom.countBadge.textContent = String(total);
        dom.countBadge.hidden = false;
      } else {
        dom.countBadge.hidden = true;
      }
    }
    if (dom.totalPill) {
      dom.totalPill.textContent =
        dirtyCount > 0
          ? `Modelli (${total}) · ${dirtyCount} mod. locali`
          : `Repo GitHub (${total})`;
    }
  }

  function renderCategories() {
    if (!dom.categoriesWrap) return;
    const categories = extractCategories(mergedModels);
    if (!categories.includes(activeCategory)) {
      activeCategory = 'Tutti';
    }

    dom.categoriesWrap.innerHTML = '';
    for (const cat of categories) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-secondary btn-compact gallery-chip${cat === activeCategory ? ' active' : ''}`;
      btn.setAttribute('aria-pressed', String(cat === activeCategory));
      btn.textContent = cat;
      btn.addEventListener('click', () => {
        activeCategory = cat;
        renderCategories();
        renderGrid();
      });
      dom.categoriesWrap.appendChild(btn);
    }
  }

  async function selectModel(model, autoCompile) {
    if (activeLoadingId) return;
    activeLoadingId = model.id;
    renderGrid();
    setStatus('loading', `Caricamento di "${model.file}"...`);

    try {
      let code = null;
      const localRecord = await getLocalModel(model.id);

      if (localRecord && typeof localRecord.code === 'string' && localRecord.code.trim().length > 0) {
        code = localRecord.code;
      } else {
        const url = `./models/${encodeURIComponent(model.file)}`;
        const res = await fetch(url, { cache: 'no-cache' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} nel recupero di ${model.file}`);
        }
        code = await res.text();
        if (!code || code.trim().length === 0) {
          throw new Error(`Il file ${model.file} nella galleria è vuoto.`);
        }
        // Salva una copia locale pulita in IndexedDB
        const saved = {
          id: model.id,
          title: model.title,
          file: model.file,
          category: model.category,
          dimensions: model.dimensions,
          description: model.description,
          tags: model.tags || [],
          added: model.added,
          preview: model.preview || null,
          code,
          codeHash: hashScadCode(code),
          remoteSha: null,
          dirty: false,
          localOnly: false,
          updatedAt: Date.now(),
        };
        await putLocalModel(saved).catch(() => {});
        localModelsMap.set(model.id, saved);
        rebuildMergedModels();
      }

      setStatus('hidden', '');
      closeModal();
      log('info', `Caricato modello dalla galleria: "${model.title}" (${model.file}).`);
      if (typeof onSelectModel === 'function') {
        onSelectModel({ model, code, autoCompile });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log('error', `Errore caricamento modello "${model.file}": ${msg}`);
      setStatus('error', `Impossibile caricare "${model.file}": ${msg}`);
    } finally {
      activeLoadingId = null;
      renderGrid();
    }
  }

  // --- Eliminazione modello ---
  function openDeleteModal(model) {
    if (!dom.deleteModal) return;
    pendingDeleteModel = model;
    dom.deleteTitle.textContent = `${model.title} (${model.file})`;
    dom.deleteRemoteCheck.checked = Boolean(model._inRemote);
    dom.deleteRemoteCheck.disabled = !model._inRemote;
    dom.deleteStatus.hidden = true;
    dom.deleteConfirmBtn.disabled = false;
    dom.deleteCancelBtn.disabled = false;
    dom.deleteModal.hidden = false;
    requestAnimationFrame(() => dom.deleteModal.classList.add('visible'));
  }

  function closeDeleteModal() {
    if (!dom.deleteModal) return;
    dom.deleteModal.classList.remove('visible');
    setTimeout(() => {
      if (!dom.deleteModal.classList.contains('visible')) {
        dom.deleteModal.hidden = true;
      }
    }, 180);
  }

  async function confirmDeleteModel() {
    if (!pendingDeleteModel) return;
    const model = pendingDeleteModel;
    const deleteRemote = dom.deleteRemoteCheck.checked && model._inRemote;

    dom.deleteConfirmBtn.disabled = true;
    dom.deleteCancelBtn.disabled = true;
    dom.deleteStatus.hidden = false;
    dom.deleteStatus.dataset.mode = 'loading';
    dom.deleteSpinner.hidden = false;
    dom.deleteStatusText.textContent = `Eliminazione di "${model.file}"...`;

    try {
      if (deleteRemote) {
        const cfg = loadSavedConfig();
        if (!cfg.token) {
          throw new Error(
            'Token GitHub non configurato: apri "Salva su GitHub" per inserire il Personal Access Token prima di eliminare dal repository.'
          );
        }
        await deleteModelFromGitHub(cfg, model, (stepText) => {
          dom.deleteStatusText.textContent = stepText;
        });
        remoteModels = remoteModels.filter((m) => m.id !== model.id);
      }

      await deleteLocalModel(model.id);
      localModelsMap.delete(model.id);
      rebuildMergedModels();
      renderCategories();
      renderGrid();

      log(
        'success',
        deleteRemote
          ? `Modello "${model.title}" eliminato dal repository GitHub e dalla cache locale.`
          : `Copia locale di "${model.title}" rimossa.`
      );
      closeDeleteModal();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      dom.deleteStatus.dataset.mode = 'error';
      dom.deleteSpinner.hidden = true;
      dom.deleteStatusText.textContent = msg;
      dom.deleteConfirmBtn.disabled = false;
      dom.deleteCancelBtn.disabled = false;
      log('error', `Eliminazione fallita: ${msg}`);
    }
  }

  // --- Allineamento bidirezionale GitHub <-> Locale ---
  function closeSyncModal() {
    if (!dom.syncModal || isSyncing) return;
    dom.syncModal.classList.remove('visible');
    setTimeout(() => {
      if (!dom.syncModal.classList.contains('visible')) {
        dom.syncModal.hidden = true;
      }
    }, 180);
  }

  function openSyncConfirmModal(items, autoPulledCount) {
    if (!dom.syncModal) return;
    pendingSyncItems = items;
    dom.syncSummary.textContent =
      autoPulledCount > 0
        ? `${autoPulledCount} nuovi modelli scaricati automaticamente. Conferma singolarmente le sovrascritture qui sotto:`
        : 'Conferma singolarmente i modelli da sovrascrivere in locale o su GitHub:';

    dom.syncList.innerHTML = '';
    for (let idx = 0; idx < items.length; idx += 1) {
      const entry = items[idx];
      const row = document.createElement('div');
      row.className = 'sync-item-row';

      if (entry.kind === 'CONFLICT') {
        row.innerHTML = `
          <div class="sync-item-info">
            <strong>${entry.title}</strong>
            <code>${entry.file}</code>
            <span class="sync-badge sync-badge-conflict">Conflitto: modificato sia in locale che su GitHub</span>
          </div>
          <select class="gh-input sync-conflict-select" data-idx="${idx}">
            <option value="skip">Salta</option>
            <option value="push">Sovrascrivi su GitHub (tieni locale)</option>
            <option value="pull">Sovrascrivi locale (prendi da GitHub)</option>
          </select>
        `;
      } else {
        const checkedDefault = entry.kind === 'PULL_OVERWRITE' ? 'checked' : '';
        row.innerHTML = `
          <label class="sync-item-check">
            <input type="checkbox" data-idx="${idx}" ${checkedDefault}>
            <div class="sync-item-info">
              <strong>${entry.title}</strong>
              <code>${entry.file}</code>
              <span class="sync-badge ${entry.badgeClass}">${entry.badgeText}</span>
            </div>
          </label>
        `;
      }
      dom.syncList.appendChild(row);
    }

    dom.syncStatus.hidden = true;
    dom.syncApplyBtn.disabled = false;
    dom.syncCancelBtn.disabled = false;
    dom.syncModal.hidden = false;
    requestAnimationFrame(() => dom.syncModal.classList.add('visible'));
  }

  async function runGitHubSync() {
    if (isSyncing) return;
    isSyncing = true;
    if (dom.syncBtn) dom.syncBtn.disabled = true;
    setStatus('loading', 'Confronto modelli locali con il repository GitHub...');

    try {
      const cfg = loadSavedConfig();
      const { catalog, remoteShaMap } = await fetchRemoteSyncSnapshot(cfg);
      remoteModels = Array.isArray(catalog.models) ? catalog.models : [];
      const locals = await getAllLocalModels();
      localModelsMap = new Map(locals.map((m) => [m.id, m]));

      const plan = computeSyncPlan(locals, remoteModels, remoteShaMap);

      // 1. Nuovi modelli sul repo mai scaricati -> scarica automaticamente senza chiedere
      let autoPulled = 0;
      for (const item of plan.autoPull) {
        setStatus('loading', `Download automatico nuovo modello: ${item.remote.file}...`);
        const { code, sha } = await fetchRemoteScadFile(cfg, item.remote.file);
        const rec = {
          ...item.remote,
          code,
          codeHash: hashScadCode(code),
          remoteSha: sha || item.remoteSha,
          dirty: false,
          localOnly: false,
          updatedAt: Date.now(),
        };
        await putLocalModel(rec);
        localModelsMap.set(rec.id, rec);
        autoPulled += 1;
      }

      // Aggiorna SHA remoto sui modelli locali già sincronizzati che non avevano ancora remoteSha salvato
      for (const item of plan.inSync) {
        if (!item.local.remoteSha && item.remoteSha) {
          const updated = { ...item.local, remoteSha: item.remoteSha };
          await putLocalModel(updated);
          localModelsMap.set(updated.id, updated);
        }
      }

      rebuildMergedModels();
      renderCategories();
      renderGrid();

      // 2. Costruisci lista elementi che richiedono conferma esplicita (per singolo modello)
      const toConfirm = [];
      for (const item of plan.confirmPullOverwrite) {
        toConfirm.push({
          id: item.id,
          kind: 'PULL_OVERWRITE',
          title: item.remote.title,
          file: item.remote.file,
          badgeText: 'Più recente su GitHub → sovrascrive copia locale',
          badgeClass: 'sync-badge-pull',
          data: item,
        });
      }
      for (const item of plan.confirmPushOverwrite) {
        toConfirm.push({
          id: item.id,
          kind: 'PUSH_OVERWRITE',
          title: item.local.title || item.remote.title,
          file: item.local.file,
          badgeText: 'Aggiornato in locale → sovrascrive su GitHub',
          badgeClass: 'sync-badge-push',
          data: item,
        });
      }
      for (const item of plan.confirmPushNew) {
        toConfirm.push({
          id: item.id,
          kind: 'PUSH_NEW',
          title: item.local.title || item.local.id,
          file: item.local.file,
          badgeText: 'Solo in locale → carica nuovo modello su GitHub',
          badgeClass: 'sync-badge-push',
          data: item,
        });
      }
      for (const item of plan.conflicts) {
        toConfirm.push({
          id: item.id,
          kind: 'CONFLICT',
          title: item.local.title || item.remote.title,
          file: item.local.file,
          data: item,
        });
      }

      if (toConfirm.length === 0) {
        const msg =
          autoPulled > 0
            ? `Allineamento completato: ${autoPulled} nuovi modelli scaricati da GitHub. Tutto sincronizzato!`
            : 'Galleria già perfettamente allineata con GitHub.';
        setStatus('success', msg);
        log('success', msg);
      } else {
        setStatus('hidden', '');
        isSyncing = false;
        openSyncConfirmModal(toConfirm, autoPulled);
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus('error', `Allineamento GitHub fallito: ${msg}`);
      log('error', `Allineamento GitHub fallito: ${msg}`);
    } finally {
      isSyncing = false;
      if (dom.syncBtn) dom.syncBtn.disabled = false;
    }
  }

  async function applyConfirmedSync() {
    if (isSyncing) return;
    const cfg = loadSavedConfig();

    // Raccoglie le azioni confermate singolarmente dall'utente
    const actions = [];
    for (let idx = 0; idx < pendingSyncItems.length; idx += 1) {
      const entry = pendingSyncItems[idx];
      if (entry.kind === 'CONFLICT') {
        const sel = dom.syncList.querySelector(`select[data-idx="${idx}"]`);
        if (sel && sel.value !== 'skip') {
          actions.push({ action: sel.value, entry });
        }
      } else {
        const cb = dom.syncList.querySelector(`input[type="checkbox"][data-idx="${idx}"]`);
        if (cb && cb.checked) {
          actions.push({
            action: entry.kind === 'PULL_OVERWRITE' ? 'pull' : 'push',
            entry,
          });
        }
      }
    }

    if (actions.length === 0) {
      closeSyncModal();
      return;
    }

    const needsPush = actions.some((a) => a.action === 'push');
    if (needsPush && !cfg.token) {
      dom.syncStatus.hidden = false;
      dom.syncStatus.dataset.mode = 'error';
      dom.syncSpinner.hidden = true;
      dom.syncStatusText.textContent =
        'Serve il Personal Access Token GitHub per sovrascrivere sul repository. Configuralo in "Salva su GitHub".';
      if (typeof onOpenGitHubCreds === 'function') {
        log('stderr', 'Token GitHub mancante per il push dei modelli selezionati.');
      }
      return;
    }

    isSyncing = true;
    dom.syncApplyBtn.disabled = true;
    dom.syncCancelBtn.disabled = true;
    dom.syncStatus.hidden = false;
    dom.syncStatus.dataset.mode = 'loading';
    dom.syncSpinner.hidden = false;

    let pulled = 0;
    let pushed = 0;

    try {
      for (const { action, entry } of actions) {
        if (action === 'pull') {
          dom.syncStatusText.textContent = `Download da GitHub: ${entry.file}...`;
          const remote = entry.data.remote;
          const { code, sha } = await fetchRemoteScadFile(cfg, remote.file);
          const rec = {
            ...remote,
            code,
            codeHash: hashScadCode(code),
            remoteSha: sha || entry.data.remoteSha,
            dirty: false,
            localOnly: false,
            updatedAt: Date.now(),
          };
          await putLocalModel(rec);
          localModelsMap.set(rec.id, rec);
          pulled += 1;
        } else if (action === 'push') {
          dom.syncStatusText.textContent = `Caricamento su GitHub: ${entry.file}...`;
          const local = entry.data.local;
          const { newSha, entry: updatedEntry } = await pushLocalModelToGitHub(cfg, local);
          const rec = {
            ...local,
            ...updatedEntry,
            remoteSha: newSha,
            dirty: false,
            localOnly: false,
            updatedAt: Date.now(),
          };
          await putLocalModel(rec);
          localModelsMap.set(rec.id, rec);
          pushed += 1;
        }
      }

      // Ricarica lo snapshot aggiornato
      const snap = await fetchRemoteSyncSnapshot(cfg);
      remoteModels = Array.isArray(snap.catalog.models) ? snap.catalog.models : remoteModels;
      rebuildMergedModels();
      renderCategories();
      renderGrid();

      const summary = `Allineamento completato (${pulled} scaricati da GitHub, ${pushed} caricati su GitHub).`;
      log('success', summary);
      isSyncing = false;
      closeSyncModal();
      setStatus('success', summary);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      dom.syncStatus.dataset.mode = 'error';
      dom.syncSpinner.hidden = true;
      dom.syncStatusText.textContent = msg;
      dom.syncApplyBtn.disabled = false;
      dom.syncCancelBtn.disabled = false;
      log('error', `Errore durante l'allineamento: ${msg}`);
    } finally {
      isSyncing = false;
    }
  }

  function renderGrid() {
    if (!dom.grid) return;
    const filtered = filterCatalogModels(mergedModels, {
      category: activeCategory,
      query: searchQuery,
    });

    dom.grid.innerHTML = '';

    if (catalogLoaded && filtered.length === 0) {
      setStatus('empty', 'Nessun modello corrisponde ai filtri selezionati.');
      return;
    }

    if (catalogLoaded && !activeLoadingId && !isSyncing && dom.stateBox?.dataset.mode !== 'success') {
      setStatus('hidden', '');
    }

    for (const model of filtered) {
      const card = document.createElement('article');
      card.className = 'gallery-card';

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'gallery-thumb-wrap';

      const catBadge = document.createElement('span');
      catBadge.className = 'gallery-cat-pill';
      catBadge.textContent = model.category || 'Modello';

      const statusBadge = document.createElement('span');
      if (model._dirty) {
        statusBadge.className = 'gallery-status-pill is-dirty';
        statusBadge.textContent = 'Mod. locale';
      } else {
        statusBadge.className = 'gallery-status-pill';
        statusBadge.textContent = '3MF · STL';
      }

      if (model.preview) {
        const img = document.createElement('img');
        img.className = 'gallery-thumb-img';
        img.src = `./models/${model.preview}`;
        img.alt = `Anteprima 3D di ${model.title}`;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.addEventListener('error', () => {
          img.remove();
          thumbWrap.classList.add('thumb-fallback');
        });
        thumbWrap.appendChild(img);
      } else {
        thumbWrap.classList.add('thumb-fallback');
      }

      const top = document.createElement('div');
      top.className = 'gallery-card-top';
      top.append(catBadge, statusBadge);
      thumbWrap.appendChild(top);

      const cardBody = document.createElement('div');
      cardBody.className = 'gallery-card-body';

      const title = document.createElement('h3');
      title.className = 'gallery-card-title';
      title.textContent = model.title;

      const metaRow = document.createElement('div');
      metaRow.className = 'gallery-meta-row';

      const dimBadge = document.createElement('span');
      dimBadge.className = 'gallery-dim-pill';
      dimBadge.textContent = model.dimensions || '—';

      const fileCode = document.createElement('code');
      fileCode.className = 'gallery-card-file';
      fileCode.textContent = model.file;

      metaRow.append(dimBadge, fileCode);

      const desc = document.createElement('p');
      desc.className = 'gallery-card-desc';
      desc.textContent = model.description || '';

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const isBusy = activeLoadingId !== null;
      const isThisLoading = activeLoadingId === model.id;

      const btnLoad = document.createElement('button');
      btnLoad.type = 'button';
      btnLoad.className = 'btn btn-secondary btn-compact';
      btnLoad.disabled = isBusy;
      btnLoad.textContent = isThisLoading ? '...' : 'Apri';
      btnLoad.title = 'Apri il codice nell\'editor';
      btnLoad.addEventListener('click', () => selectModel(model, false));

      const btnLoadCompile = document.createElement('button');
      btnLoadCompile.type = 'button';
      btnLoadCompile.className = 'btn btn-gallery-compile btn-compact';
      btnLoadCompile.disabled = isBusy || !canCompile();
      btnLoadCompile.title = canCompile()
        ? 'Carica e compila subito'
        : 'Attendi che il motore OpenSCAD WASM sia pronto';
      btnLoadCompile.textContent = 'Compila';
      btnLoadCompile.addEventListener('click', () => selectModel(model, true));

      const btnDelete = document.createElement('button');
      btnDelete.type = 'button';
      btnDelete.className = 'btn btn-secondary btn-compact btn-card-delete';
      btnDelete.disabled = isBusy;
      btnDelete.title = `Elimina "${model.title}" dalla galleria`;
      btnDelete.setAttribute('aria-label', `Elimina ${model.title}`);
      btnDelete.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>`;
      btnDelete.addEventListener('click', () => openDeleteModal(model));

      actions.append(btnLoad, btnLoadCompile, btnDelete);
      cardBody.append(title, metaRow, desc, actions);
      card.append(thumbWrap, cardBody);
      dom.grid.appendChild(card);
    }
  }

  async function loadCatalog(force = false) {
    if (isLoadingCatalog) return;
    if (catalogLoaded && !force) return;

    isLoadingCatalog = true;
    setStatus('loading', 'Caricamento galleria modelli SCAD...');

    try {
      const [res, locals] = await Promise.all([
        fetch(CATALOG_URL, { cache: 'no-cache' }),
        getAllLocalModels(),
      ]);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} nel caricamento di ${CATALOG_URL}`);
      }
      const data = await res.json();
      if (!data || !Array.isArray(data.models)) {
        throw new Error('Formato catalog.json non valido (campo "models" mancante).');
      }

      remoteModels = data.models;
      localModelsMap = new Map(locals.map((m) => [m.id, m]));
      catalogLoaded = true;
      rebuildMergedModels();
      renderCategories();
      renderGrid();
      setStatus('hidden', '');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      log('stderr', `Caricamento galleria fallito: ${msg}`);
      setStatus('error', `Impossibile caricare la galleria: ${msg}`);
    } finally {
      isLoadingCatalog = false;
    }
  }

  function setActiveView(view) {
    const showGallery = view === 'gallery';
    if (dom.viewStudio) dom.viewStudio.hidden = showGallery;
    if (dom.modal) dom.modal.hidden = !showGallery;

    if (dom.tabStudio) {
      dom.tabStudio.classList.toggle('active', !showGallery);
      dom.tabStudio.setAttribute('aria-pressed', String(!showGallery));
    }
    if (dom.openBtn) {
      dom.openBtn.classList.toggle('active', showGallery);
      dom.openBtn.setAttribute('aria-pressed', String(showGallery));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openModal() {
    setActiveView('gallery');
    loadCatalog(false);
    if (catalogLoaded) {
      renderGrid();
    }
  }

  function closeModal() {
    setActiveView('studio');
  }

  /**
   * Registra una modifica locale di un modello caricato dalla galleria in IndexedDB.
   */
  async function markLocalEdit(modelMeta, newCode) {
    if (!modelMeta || !modelMeta.id) return;
    const newHash = hashScadCode(newCode);
    const existing = localModelsMap.get(modelMeta.id) || (await getLocalModel(modelMeta.id));
    if (existing && existing.codeHash === newHash) return;

    const updated = {
      ...(existing || modelMeta),
      id: modelMeta.id,
      file: modelMeta.file,
      code: newCode,
      codeHash: newHash,
      dirty: true,
      updatedAt: Date.now(),
    };
    await putLocalModel(updated).catch(() => {});
    localModelsMap.set(updated.id, updated);
    rebuildMergedModels();
  }

  /**
   * Aggiorna la cache locale dopo un "Salva su GitHub" riuscito (stato pulito + nuovo SHA).
   */
  async function markSyncedFromSave({ entry, code, remoteSha }) {
    if (!entry || !entry.id) return;
    const rec = {
      ...entry,
      code,
      codeHash: hashScadCode(code),
      remoteSha: remoteSha || null,
      dirty: false,
      localOnly: false,
      updatedAt: Date.now(),
    };
    await putLocalModel(rec).catch(() => {});
    localModelsMap.set(rec.id, rec);
    await loadCatalog(true);
  }

  function bindEvents() {
    dom.openBtn?.addEventListener('click', openModal);
    dom.tabStudio?.addEventListener('click', closeModal);
    dom.closeBtn?.addEventListener('click', closeModal);
    dom.retryBtn?.addEventListener('click', () => loadCatalog(true));
    dom.syncBtn?.addEventListener('click', runGitHubSync);

    dom.deleteCancelBtn?.addEventListener('click', closeDeleteModal);
    dom.deleteCloseBtn?.addEventListener('click', closeDeleteModal);
    dom.deleteConfirmBtn?.addEventListener('click', confirmDeleteModel);
    dom.deleteModal?.addEventListener('click', (e) => {
      if (e.target === dom.deleteModal) closeDeleteModal();
    });

    dom.syncCancelBtn?.addEventListener('click', closeSyncModal);
    dom.syncCloseBtn?.addEventListener('click', closeSyncModal);
    dom.syncApplyBtn?.addEventListener('click', applyConfirmedSync);
    dom.syncModal?.addEventListener('click', (e) => {
      if (e.target === dom.syncModal) closeSyncModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (dom.deleteModal && !dom.deleteModal.hidden) {
          closeDeleteModal();
        } else if (dom.syncModal && !dom.syncModal.hidden) {
          closeSyncModal();
        } else if (dom.modal && !dom.modal.hidden) {
          closeModal();
        }
      }
    });

    dom.searchInput?.addEventListener('input', () => {
      searchQuery = dom.searchInput.value;
      renderGrid();
    });
  }

  bindEvents();
  loadCatalog(false);

  return {
    open: openModal,
    close: closeModal,
    reloadCatalog: () => loadCatalog(true),
    markLocalEdit,
    markSyncedFromSave,
    refreshControls: () => {
      if (catalogLoaded && dom.modal && !dom.modal.hidden) {
        renderGrid();
      }
    },
  };
}
