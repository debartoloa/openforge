import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseStl,
  build3mfXml,
  sanitizeFilename,
  extractFilenameFromScad,
  validateScadClipboard,
  computeCompileKey,
  applyFastPreviewResolution,
} from '../threeMF.js';
import { filterCatalogModels, extractCategories } from '../gallery.js';
import {
  encodeUtf8Base64,
  decodeBase64Utf8,
  upsertCatalogEntry,
  removeCatalogEntry,
  formatGitHubError,
} from '../githubSync.js';
import { computeSyncPlan, hashScadCode } from '../localStore.js';
import { computeGridSpec } from '../preview3d.js';
import {
  findMatches,
  replaceAllMatches,
  getLineColFromIndex,
  getRangeForLine,
} from '../editorTools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const EXPECTED_VERSION = 'v0.17.0';

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  ${name}\n      ${err.message}`);
    failed += 1;
  }
}

/**
 * Costruisce un cubo STL (20 x 20 x 15 mm, 12 triangoli) sia in formato ASCII che Binary.
 */
function getBoxTriangles() {
  const x0 = 0, x1 = 20;
  const y0 = 0, y1 = 20;
  const z0 = 0, z1 = 15;
  return [
    // bottom
    [[x0,y0,z0],[x1,y1,z0],[x1,y0,z0]], [[x0,y0,z0],[x0,y1,z0],[x1,y1,z0]],
    // top
    [[x0,y0,z1],[x1,y0,z1],[x1,y1,z1]], [[x0,y0,z1],[x1,y1,z1],[x0,y1,z1]],
    // front
    [[x0,y0,z0],[x1,y0,z0],[x1,y0,z1]], [[x0,y0,z0],[x1,y0,z1],[x0,y0,z1]],
    // back
    [[x0,y1,z0],[x1,y1,z1],[x1,y1,z0]], [[x0,y1,z0],[x0,y1,z1],[x1,y1,z1]],
    // left
    [[x0,y0,z0],[x0,y0,z1],[x0,y1,z1]], [[x0,y0,z0],[x0,y1,z1],[x0,y1,z0]],
    // right
    [[x1,y0,z0],[x1,y1,z1],[x1,y0,z1]], [[x1,y0,z0],[x1,y1,z0],[x1,y1,z1]],
  ];
}

function makeAsciiStl(tris) {
  const lines = ['solid box'];
  for (const [a, b, c] of tris) {
    lines.push('  facet normal 0 0 0');
    lines.push('    outer loop');
    lines.push(`      vertex ${a[0]} ${a[1]} ${a[2]}`);
    lines.push(`      vertex ${b[0]} ${b[1]} ${b[2]}`);
    lines.push(`      vertex ${c[0]} ${c[1]} ${c[2]}`);
    lines.push('    endloop');
    lines.push('  endfacet');
  }
  lines.push('endsolid box');
  return lines.join('\n');
}

function makeBinaryStl(tris) {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  view.setUint32(80, tris.length, true);
  let off = 84;
  for (const [a, b, c] of tris) {
    off += 12; // normal
    for (const p of [a, b, c]) {
      view.setFloat32(off, p[0], true);
      view.setFloat32(off + 4, p[1], true);
      view.setFloat32(off + 8, p[2], true);
      off += 12;
    }
    off += 2; // attribute
  }
  return new Uint8Array(buf);
}

// 1. Controllo sintassi JS
for (const file of ['app.js', 'worker.js', 'threeMF.js', 'preview3d.js', 'gallery.js', 'githubSync.js', 'localStore.js', 'editorTools.js', 'sw.js']) {
  test(`Sintassi valida: ${file}`, () => {
    execFileSync(process.execPath, ['--check', path.join(ROOT, file)], { stdio: 'pipe' });
  });
}

// 2. Integrità file PWA e icone PNG
test('Presenza file principali PWA', () => {
  for (const rel of [
    'index.html',
    'style.css',
    'app.js',
    'worker.js',
    'threeMF.js',
    'preview3d.js',
    'gallery.js',
    'githubSync.js',
    'localStore.js',
    'editorTools.js',
    'models/catalog.json',
    'manifest.json',
    'sw.js',
    'README.md',
    'CHANGELOG.md',
    'THIRD_PARTY_LICENSES.md',
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `File mancante: ${rel}`);
  }
});

test('manifest.json valido, percorsi relativi e nessuna icona SVG', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.scope, './');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 4);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, 'image/png', `Icona non PNG: ${icon.src}`);
    assert.ok(!icon.src.toLowerCase().endsWith('.svg'), `SVG vietato nel manifest: ${icon.src}`);
    assert.ok(['any', 'maskable'].includes(icon.purpose), `Purpose non valido: ${icon.purpose}`);
  }
});

test('Icone PNG reali con header valido', () => {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const iconName of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
    const full = path.join(ROOT, 'assets', 'icons', iconName);
    const data = fs.readFileSync(full);
    assert.ok(data.length > 1000, `Icona troppo piccola: ${iconName}`);
    assert.ok(data.subarray(0, 8).equals(pngSig), `Header PNG non valido: ${iconName}`);
  }
});

test(`Allineamento versione ${EXPECTED_VERSION} e branding OpenForge`, () => {
  const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.ok(appJs.includes(`APP_VERSION = '${EXPECTED_VERSION}'`), 'APP_VERSION non allineata');
  assert.ok(swJs.includes(`openforge-${EXPECTED_VERSION}`) || swJs.includes(`SW_VERSION = '${EXPECTED_VERSION}'`), 'CACHE_NAME non allineato');
  assert.ok(html.includes(EXPECTED_VERSION), 'Versione non presente in index.html');
  assert.ok(html.includes('OpenForge'), 'Titolo OpenForge mancante in index.html');
  assert.equal(manifest.short_name, 'OpenForge', 'short_name non aggiornato');
  assert.ok(html.includes('btn-download-3mf') && html.includes('btn-download-stl'), 'Pulsanti .3mf/.stl mancanti');
  assert.ok(html.includes('data:image/png;base64,'), 'apple-touch-icon Base64 mancante in index.html');
});

// 3. Test unitari threeMF.js
const boxTris = getBoxTriangles();

test('parseStl: Binary STL 20x20x15 mm (8 vertici, 12 triangoli)', () => {
  const mesh = parseStl(makeBinaryStl(boxTris));
  assert.equal(mesh.vertexCount, 8);
  assert.equal(mesh.triangleCount, 12);
  assert.equal(mesh.sizeX, 20);
  assert.equal(mesh.sizeY, 20);
  assert.equal(mesh.sizeZ, 15);
});

test('parseStl: ASCII STL 20x20x15 mm (8 vertici, 12 triangoli)', () => {
  const mesh = parseStl(makeAsciiStl(boxTris));
  assert.equal(mesh.vertexCount, 8);
  assert.equal(mesh.triangleCount, 12);
  assert.equal(mesh.sizeX, 20);
  assert.equal(mesh.sizeY, 20);
  assert.equal(mesh.sizeZ, 15);
});

test('build3mfXml: genera 3 XML 3MF standard con escaping sicuro', () => {
  const mesh = parseStl(makeBinaryStl(boxTris));
  const { contentTypesXml, relsXml, modelXml } = build3mfXml(mesh, {
    title: 'Cubo <Test> & "Demo"',
    appName: `OpenForge ${EXPECTED_VERSION}`,
  });

  assert.ok(contentTypesXml.includes('3dmanufacturing-3dmodel+xml'));
  assert.ok(relsXml.includes('Target="/3D/3dmodel.model"'));
  assert.ok(modelXml.includes('unit="millimeter"'));
  assert.ok(modelXml.includes('Cubo &lt;Test&gt; &amp; &quot;Demo&quot;'));
  assert.equal((modelXml.match(/<vertex /g) || []).length, 8);
  assert.equal((modelXml.match(/<triangle /g) || []).length, 12);
});

test('parseStl: lancia errore chiaro su input vuoto', () => {
  assert.throws(() => parseStl(new Uint8Array(0)), /vuoto/i);
});

test('extractFilenameFromScad: estrae da // nome.scad e // File: nome.scad', () => {
  assert.equal(
    extractFilenameFromScad('// 01_doppio_tubolare_traliccio.scad\ncube(10);'),
    '01_doppio_tubolare_traliccio'
  );
  assert.equal(
    extractFilenameFromScad('// File: staffa-motore_v2.scad\ncube(10);'),
    'staffa-motore_v2'
  );
  assert.equal(
    extractFilenameFromScad('/* path/to/supporto:test.scad */\ncube(10);'),
    'supporto_test'
  );
});

test('extractFilenameFromScad: rileva titoli etichettati e commenti descrittivi', () => {
  assert.equal(
    extractFilenameFromScad('// Titolo: Supporto parete sensore\ncube(10);'),
    'Supporto_parete_sensore'
  );
  assert.equal(
    extractFilenameFromScad('// ===\n// Author: Mario\n// Staffa motore - versione 2\ncube(10);'),
    'Staffa_motore'
  );
  assert.equal(
    extractFilenameFromScad('// Pezzo A: Doppia bacchetta parallela (mm)\ncube(10);'),
    'Doppia_bacchetta_parallela'
  );
});

test('extractFilenameFromScad: fallback Untitled se assente nei commenti iniziali', () => {
  assert.equal(extractFilenameFromScad('cube([10, 10, 10]);\n// dopo.scad'), 'Untitled');
  assert.equal(extractFilenameFromScad(''), 'Untitled');
  assert.equal(sanitizeFilename('...'), 'Untitled');
});

test('Service Worker e ciclo vita aggiornamenti PWA', () => {
  const swJs = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(swJs.includes('SKIP_WAITING'), 'sw.js deve gestire SKIP_WAITING');
  assert.ok(swJs.includes('GET_VERSION'), 'sw.js deve esporre GET_VERSION per evitare falsi positivi');
  assert.ok(swJs.includes("cache: 'no-store'"), 'sw.js deve usare no-store per HTML');
  assert.ok(swJs.includes('./preview3d.js?v=0.17.0'), 'preview3d.js mancante nel precache SW');
  assert.ok(swJs.includes('./gallery.js?v=0.17.0'), 'gallery.js mancante nel precache SW');
  assert.ok(swJs.includes('./githubSync.js?v=0.17.0'), 'githubSync.js mancante nel precache SW');
  assert.ok(swJs.includes('./localStore.js?v=0.17.0'), 'localStore.js mancante nel precache SW');
  assert.ok(swJs.includes('./editorTools.js?v=0.17.0'), 'editorTools.js mancante nel precache SW');
  assert.ok(swJs.includes('./models/catalog.json'), 'catalog.json mancante nel precache SW');
  assert.ok(swJs.includes('./assets/fonts/LiberationSans-Bold.ttf'), 'Font LiberationSans-Bold.ttf mancante nel precache SW');
  // Verifica che ogni asset in PRECACHE_ASSETS esista realmente su disco (evita 404 in cache.addAll)
  const precacheMatch = swJs.match(/PRECACHE_ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(precacheMatch, 'PRECACHE_ASSETS non trovato in sw.js');
  for (const m of precacheMatch[1].matchAll(/'([^']+)'/g)) {
    const clean = m[1].split('?')[0];
    if (clean === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, clean)), `Asset precache SW inesistente su disco: ${clean}`);
  }
  assert.ok(appJs.includes("updateViaCache: 'none'"), 'app.js deve usare updateViaCache: none');
  assert.ok(appJs.includes('queryWorkerVersion'), 'app.js deve verificare la versione del SW in attesa');
  assert.ok(appJs.includes('userRequestedReload'), 'app.js deve ricaricare solo su conferma utente');
  assert.ok(appJs.includes('visibilitychange'), 'app.js deve controllare su visibilitychange');
  assert.ok(appJs.includes('controllerchange'), 'app.js deve ricaricare su controllerchange');
  assert.ok(html.includes('id="update-toast"'), 'Toast aggiornamento mancante in index.html');
});

test('validateScadClipboard: accetta OpenSCAD valido e rifiuta non-SCAD', () => {
  assert.equal(validateScadClipboard('cube([10, 10, 10]);').valid, true);
  assert.equal(validateScadClipboard('// pezzo.scad\n$fn = 32;\ndifference() { cylinder(h=10, r=5); }').valid, true);
  assert.equal(validateScadClipboard('x = 10;\ny = 20;').valid, true);
  assert.equal(validateScadClipboard('').valid, false);
  assert.equal(validateScadClipboard('https://example.com/file.scad').valid, false);
  assert.equal(validateScadClipboard('{"name": "test", "size": 10}').valid, false);
  assert.equal(validateScadClipboard('<html><body>Ciao</body></html>').valid, false);
  assert.equal(validateScadClipboard('const x = 10; console.log(x);').valid, false);
  assert.equal(validateScadClipboard('Ciao, questo è un testo normale negli appunti.').valid, false);
});

test('Anteprima 3D Three.js configurata in index.html e preview3d.js', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const previewJs = fs.readFileSync(path.join(ROOT, 'preview3d.js'), 'utf8');
  assert.ok(html.includes('type="importmap"'), 'importmap Three.js mancante in index.html');
  assert.ok(html.includes('three@0.170.0'), 'CDN Three.js 0.170.0 mancante in importmap');
  assert.ok(html.includes('id="preview-canvas-host"'), 'Container viewport 3D mancante');
  assert.ok(previewJs.includes('OrbitControls'), 'OrbitControls mancante in preview3d.js');
  assert.ok(previewJs.includes('camera.up.set(0, 0, 1)'), 'Orientamento Z-up mancante');
});

test('Font Liberation TTF validi in assets/fonts/ e montaggio fontconfig in worker.js', () => {
  const ttfSig = Buffer.from([0x00, 0x01, 0x00, 0x00]);
  const expectedFonts = [
    'LiberationSans-Regular.ttf',
    'LiberationSans-Bold.ttf',
    'LiberationSans-Italic.ttf',
    'LiberationSans-BoldItalic.ttf',
    'LiberationMono-Regular.ttf',
  ];
  for (const name of expectedFonts) {
    const full = path.join(ROOT, 'assets', 'fonts', name);
    assert.ok(fs.existsSync(full), `Font mancante: ${name}`);
    const data = fs.readFileSync(full);
    assert.ok(data.length > 100000, `Font troppo piccolo: ${name}`);
    assert.ok(data.subarray(0, 4).equals(ttfSig), `Header TrueType non valido: ${name}`);
  }
  const workerJs = fs.readFileSync(path.join(ROOT, 'worker.js'), 'utf8');
  assert.ok(workerJs.includes('/fonts/fonts.conf'), 'fonts.conf mancante in worker.js');
  assert.ok(workerJs.includes('classifyStderrLine'), 'Classificazione stderr mancante in worker.js');
});

test('computeCompileKey cambia ad ogni modifica del testo, font o qualityMode', () => {
  const k1 = computeCompileKey('text("VAPE DOCK");', 'liberation-2.1.5', 'full');
  const k2 = computeCompileKey('text("VAPE DOCK 2");', 'liberation-2.1.5', 'full');
  const k3 = computeCompileKey('text("VAPE DOCK");', 'liberation-2.1.6', 'full');
  const k4 = computeCompileKey('text("VAPE DOCK");', 'liberation-2.1.5', 'fast');
  assert.notEqual(k1, k2);
  assert.notEqual(k1, k3);
  assert.notEqual(k1, k4);
  assert.equal(k1, computeCompileKey('text("VAPE DOCK");', 'liberation-2.1.5', 'full'));
});

test('applyFastPreviewResolution: abbassa $fn/fn_res alti preservando esagoni, commenti e stringhe', () => {
  const src = [
    '// $fn = 96 nel commento non va toccato',
    '$fn = 48;',
    'fn_res = 64;',
    'label = "$fn = 100";',
    'cylinder(h=5, r=4, $fn=6); // esagono deve restare 6!',
    'cylinder(h=10, r=8, $fn=90);',
  ].join('\n');
  const res = applyFastPreviewResolution(src, { maxFn: 16 });
  assert.equal(res.modified, true);
  assert.ok(res.code.includes('// $fn = 96 nel commento non va toccato'));
  assert.ok(res.code.includes('$fn = 16;'));
  assert.ok(res.code.includes('fn_res = 16;'));
  assert.ok(res.code.includes('label = "$fn = 100";'));
  assert.ok(res.code.includes('$fn=6);'));
  assert.ok(res.code.includes('$fn=16);'));

  // Script senza parametri di risoluzione -> antepone $fa/$fs
  const bare = applyFastPreviewResolution('sphere(r=10);');
  assert.ok(bare.code.startsWith('$fa = 18; $fs = 1.8;\n'));
});

test('Galleria models/catalog.json: file esistenti, ID univoci e sintassi SCAD valida', () => {
  const catalogPath = path.join(ROOT, 'models', 'catalog.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  assert.ok(Array.isArray(catalog.models) && catalog.models.length >= 5, 'Almeno 5 modelli attesi');

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ids = new Set();
  for (const m of catalog.models) {
    assert.ok(m.id && !ids.has(m.id), `ID mancante o duplicato: ${m.id}`);
    ids.add(m.id);
    assert.ok(m.title && m.file && m.category, `Campi obbligatori mancanti in ${m.id}`);
    const scadPath = path.join(ROOT, 'models', m.file);
    assert.ok(fs.existsSync(scadPath), `File SCAD mancante in models/: ${m.file}`);
    const content = fs.readFileSync(scadPath, 'utf8');
    const check = validateScadClipboard(content);
    assert.equal(check.valid, true, `File ${m.file} non riconosciuto come SCAD: ${check.reason}`);
    assert.ok(m.preview, `Campo preview mancante in ${m.id}`);
    const previewPath = path.join(ROOT, 'models', m.preview);
    assert.ok(fs.existsSync(previewPath), `Anteprima PNG mancante: ${m.preview}`);
    const pngData = fs.readFileSync(previewPath);
    assert.ok(pngData.subarray(0, 8).equals(pngSig), `Header PNG non valido: ${m.preview}`);
  }

  const cats = extractCategories(catalog.models);
  assert.equal(cats[0], 'Tutti');
  assert.ok(cats.includes('Organizer') && cats.includes('Meccanica'));

  assert.ok(filterCatalogModels(catalog.models, { category: 'Organizer' }).length >= 1);
  assert.ok(filterCatalogModels(catalog.models, { query: 'dock' }).length >= 1);
  assert.ok(filterCatalogModels(catalog.models, { query: 'traliccio' }).length >= 2);
});

test('githubSync.js: Base64 UTF-8, upsertCatalogEntry e diagnostica errori HTTP', () => {
  const sample = '// Pezzo novità: 152 × 96 × 68 mm — è ok\ncube(10);';
  assert.equal(decodeBase64Utf8(encodeUtf8Base64(sample)), sample);

  const base = { version: '1.0', models: [{ id: 'a', file: 'a.scad', title: 'A' }] };
  const added = upsertCatalogEntry(base, { id: 'b', file: 'b.scad', title: 'B' });
  assert.equal(added.models.length, 2);
  assert.equal(added.models[0].id, 'b');

  const updated = upsertCatalogEntry(added, { id: 'a', file: 'a.scad', title: 'A v2' });
  assert.equal(updated.models.length, 2);
  assert.equal(updated.models.find((m) => m.id === 'a').title, 'A v2');

  const removed = removeCatalogEntry(updated, 'a');
  assert.equal(removed.models.length, 1);
  assert.equal(removed.models[0].id, 'b');

  assert.match(formatGitHubError(401), /401/);
  assert.match(formatGitHubError(403), /Contents: Read and write/);
  assert.match(formatGitHubError(404), /404/);
});

test('localStore.js: computeSyncPlan distingue autoPull, confirmPull, confirmPush, conflicts e inSync', () => {
  const remoteModels = [
    { id: 'new_remote', file: 'new_remote.scad', title: 'Nuovo Remoto' },
    { id: 'updated_remote', file: 'updated_remote.scad', title: 'Aggiornato Remoto' },
    { id: 'updated_local', file: 'updated_local.scad', title: 'Aggiornato Locale' },
    { id: 'conflict_both', file: 'conflict_both.scad', title: 'Conflitto' },
    { id: 'synced', file: 'synced.scad', title: 'Allineato' },
  ];
  const remoteShaMap = new Map([
    ['new_remote.scad', 'sha-new'],
    ['updated_remote.scad', 'sha-rem-v2'],
    ['updated_local.scad', 'sha-loc-v1'],
    ['conflict_both.scad', 'sha-conf-v2'],
    ['synced.scad', 'sha-ok'],
  ]);
  const localModels = [
    { id: 'updated_remote', file: 'updated_remote.scad', remoteSha: 'sha-rem-v1', dirty: false },
    { id: 'updated_local', file: 'updated_local.scad', remoteSha: 'sha-loc-v1', dirty: true },
    { id: 'conflict_both', file: 'conflict_both.scad', remoteSha: 'sha-conf-v1', dirty: true },
    { id: 'synced', file: 'synced.scad', remoteSha: 'sha-ok', dirty: false },
    { id: 'local_only', file: 'local_only.scad', remoteSha: null, dirty: true, localOnly: true },
  ];

  const plan = computeSyncPlan(localModels, remoteModels, remoteShaMap);
  assert.deepEqual(plan.autoPull.map((x) => x.id), ['new_remote']);
  assert.deepEqual(plan.confirmPullOverwrite.map((x) => x.id), ['updated_remote']);
  assert.deepEqual(plan.confirmPushOverwrite.map((x) => x.id), ['updated_local']);
  assert.deepEqual(plan.confirmPushNew.map((x) => x.id), ['local_only']);
  assert.deepEqual(plan.conflicts.map((x) => x.id), ['conflict_both']);
  assert.deepEqual(plan.inSync.map((x) => x.id), ['synced']);
  assert.notEqual(hashScadCode('cube(10);'), hashScadCode('cube(12);'));
});

test('editorTools.js: Trova, Sostituisci tutto, Riga/Colonna e Vai a riga', () => {
  const sample = 'cube(10);\nCube(20);\ntranslate([0,0,5]) cube(30);';
  assert.equal(findMatches(sample, 'cube', { caseSensitive: false }).length, 3);
  assert.equal(findMatches(sample, 'cube', { caseSensitive: true }).length, 2);

  const rep = replaceAllMatches(sample, 'cube', 'box', { caseSensitive: false });
  assert.equal(rep.count, 3);
  assert.equal(rep.text, 'box(10);\nbox(20);\ntranslate([0,0,5]) box(30);');

  assert.deepEqual(getLineColFromIndex(sample, 0), { line: 1, col: 1 });
  assert.deepEqual(getLineColFromIndex(sample, 10), { line: 2, col: 1 });
  assert.deepEqual(getLineColFromIndex(sample, 14), { line: 2, col: 5 });

  const r2 = getRangeForLine(sample, 2);
  assert.equal(sample.slice(r2.start, r2.end), 'Cube(20);');
});

test('preview3d.js: computeGridSpec sceglie sempre passi tondi e divisioni pari', () => {
  const g1 = computeGridSpec(60);
  assert.equal(g1.stepMm, 5);
  assert.equal(g1.sizeMm % (g1.stepMm * 2), 0);
  assert.equal(g1.divisions * g1.stepMm, g1.sizeMm);

  const g2 = computeGridSpec(180);
  assert.equal(g2.stepMm, 10);
  assert.equal(g2.sizeMm % (g2.stepMm * 2), 0);

  const g3 = computeGridSpec(300);
  assert.equal(g3.stepMm, 20);
  assert.equal(g3.sizeMm % (g3.stepMm * 2), 0);

  const g4 = computeGridSpec(600);
  assert.equal(g4.stepMm, 50);
  assert.equal(g4.sizeMm % (g4.stepMm * 2), 0);

  // Override manuale densità griglia (infittisci / de-infittisci)
  const dense = computeGridSpec(100, 1);
  assert.equal(dense.stepMm, 1);
  assert.equal(dense.canDenser, false);
  assert.equal(dense.canCoarser, true);

  const coarse = computeGridSpec(100, 50);
  assert.equal(coarse.stepMm, 50);
  assert.equal(coarse.canDenser, true);
  assert.equal(coarse.canCoarser, false);
});

console.log(`\nTotale: ${passed} passati, ${failed} falliti.`);
if (failed > 0) process.exit(1);
