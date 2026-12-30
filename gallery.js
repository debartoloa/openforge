/**
 * OpenForge — Modulo Galleria Modelli SCAD
 * Legge il catalogo versionato in ./models/catalog.json e carica i file .scad
 * su richiesta con stati espliciti di caricamento, filtro e gestione errori.
 */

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
 * Inizializza la modale Galleria Modelli SCAD.
 * @param {object} options
 * @param {function} options.onSelectModel ({ model, code, autoCompile }) => void
 * @param {function} options.onLog (level, text) => void
 * @param {function} options.isEngineReady () => boolean
 */
export function createGalleryController({ onSelectModel, onLog, isEngineReady }) {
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
    searchInput: document.getElementById('gallery-search'),
    categoriesWrap: document.getElementById('gallery-categories'),
    stateBox: document.getElementById('gallery-state'),
    stateSpinner: document.getElementById('gallery-state-spinner'),
    stateText: document.getElementById('gallery-state-text'),
    retryBtn: document.getElementById('btn-gallery-retry'),
    grid: document.getElementById('gallery-grid'),
  };

  let models = [];
  let catalogLoaded = false;
  let isLoadingCatalog = false;
  let activeCategory = 'Tutti';
  let searchQuery = '';
  let activeLoadingId = null;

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

  function updateCountBadge() {
    if (dom.countBadge) {
      if (models.length > 0) {
        dom.countBadge.textContent = String(models.length);
        dom.countBadge.hidden = false;
      } else {
        dom.countBadge.hidden = true;
      }
    }
    if (dom.totalPill) {
      dom.totalPill.textContent = `Repo GitHub (${models.length})`;
    }
  }

  function renderCategories() {
    if (!dom.categoriesWrap) return;
    const categories = extractCategories(models);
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
    setStatus('loading', `Caricamento di "${model.file}" dalla galleria...`);

    try {
      const url = `./models/${encodeURIComponent(model.file)}`;
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} nel recupero di ${model.file}`);
      }
      const code = await res.text();
      if (!code || code.trim().length === 0) {
        throw new Error(`Il file ${model.file} nella galleria è vuoto.`);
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

  function renderGrid() {
    if (!dom.grid) return;
    const filtered = filterCatalogModels(models, {
      category: activeCategory,
      query: searchQuery,
    });

    dom.grid.innerHTML = '';

    if (catalogLoaded && filtered.length === 0) {
      setStatus('empty', 'Nessun modello corrisponde ai filtri selezionati.');
      return;
    }

    if (catalogLoaded && !activeLoadingId) {
      setStatus('hidden', '');
    }

    for (const model of filtered) {
      const card = document.createElement('article');
      card.className = 'gallery-card';

      // Anteprima 3D statica con fallback SVG pulito se mancante
      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'gallery-thumb-wrap';

      const catBadge = document.createElement('span');
      catBadge.className = 'gallery-cat-pill';
      catBadge.textContent = model.category || 'Modello';

      const statusBadge = document.createElement('span');
      statusBadge.className = 'gallery-status-pill';
      statusBadge.textContent = 'Pronto 3MF · STL';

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

      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'gallery-tags';
      if (Array.isArray(model.tags)) {
        for (const tag of model.tags) {
          const t = document.createElement('span');
          t.className = 'gallery-tag';
          t.textContent = `#${tag}`;
          tagsWrap.appendChild(t);
        }
      }

      const actions = document.createElement('div');
      actions.className = 'gallery-card-actions';

      const isBusy = activeLoadingId !== null;
      const isThisLoading = activeLoadingId === model.id;

      const btnLoad = document.createElement('button');
      btnLoad.type = 'button';
      btnLoad.className = 'btn btn-secondary btn-compact';
      btnLoad.disabled = isBusy;
      btnLoad.textContent = isThisLoading ? 'Caricamento...' : 'Apri in Editor';
      btnLoad.addEventListener('click', () => selectModel(model, false));

      const btnLoadCompile = document.createElement('button');
      btnLoadCompile.type = 'button';
      btnLoadCompile.className = 'btn btn-gallery-compile btn-compact';
      btnLoadCompile.disabled = isBusy || !canCompile();
      btnLoadCompile.title = canCompile()
        ? 'Carica il modello nell\'editor e avvia subito la compilazione'
        : 'Attendi che il motore OpenSCAD WASM sia pronto';
      btnLoadCompile.textContent = 'Carica e Compila';
      btnLoadCompile.addEventListener('click', () => selectModel(model, true));

      actions.append(btnLoad, btnLoadCompile);
      cardBody.append(title, metaRow, desc, tagsWrap, actions);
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
      const res = await fetch(CATALOG_URL, { cache: 'no-cache' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} nel caricamento di ${CATALOG_URL}`);
      }
      const data = await res.json();
      if (!data || !Array.isArray(data.models)) {
        throw new Error('Formato catalog.json non valido (campo "models" mancante).');
      }

      models = data.models;
      catalogLoaded = true;
      updateCountBadge();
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

  function bindEvents() {
    dom.openBtn?.addEventListener('click', openModal);
    dom.tabStudio?.addEventListener('click', closeModal);
    dom.closeBtn?.addEventListener('click', closeModal);
    dom.retryBtn?.addEventListener('click', () => loadCatalog(true));

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && dom.modal && !dom.modal.hidden) {
        closeModal();
      }
    });

    dom.searchInput?.addEventListener('input', () => {
      searchQuery = dom.searchInput.value;
      renderGrid();
    });
  }

  bindEvents();
  // Pre-carica silenziosamente il conteggio dei modelli all'avvio
  loadCatalog(false);

  return {
    open: openModal,
    close: closeModal,
    reloadCatalog: () => loadCatalog(true),
    refreshControls: () => {
      if (catalogLoaded && dom.modal && !dom.modal.hidden) {
        renderGrid();
      }
    },
  };
}
