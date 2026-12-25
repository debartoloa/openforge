# Test CLI — OpenForge

Suite automatica di verifica offline/locale per la PWA **OpenForge**.

## Esecuzione

```bash
node tests/test_suite.mjs
```

Oppure tramite script unico (Linux/macOS/Git Bash):

```bash
./tests/run_all.sh
```

## Copertura

1. **Sintassi JS:** controllo `node --check` su `app.js`, `worker.js`, `threeMF.js` e `sw.js`.
2. **Integrità PWA:** presenza di `index.html`, `manifest.json`, `sw.js`, validità JSON del manifest, assenza di icone SVG nel manifest, header `\x89PNG` valido per `icon-192.png`, `icon-512.png`, `apple-touch-icon.png`, e allineamento versione `v0.1.0`.
3. **Test unitari `threeMF.js`:** parsing Binary STL e ASCII STL di un cubo `20 × 20 × 15 mm`, verifica bounding box, deduplicazione vertici (`8` vertici, `12` triangoli), XML 3MF standard (`[Content_Types].xml`, `_rels/.rels`, `3D/3dmodel.model`) ed escaping XML sicuro.
