/**
 * OpenForge — Generatore automatico anteprime statiche 3D (.png) per la Galleria
 * Compila ogni modello .scad in models/catalog.json tramite openscad-wasm@0.0.4
 * (+ font Liberation locali) e rasterizza una miniatura isometrica 480x300 (2x SSAA,
 * Z-buffer, illuminazione CAD dark sci-fi, griglia Z=0 e rilevamento spigoli).
 *
 * Uso:
 *   node scripts/generate_previews.mjs           # genera solo le anteprime mancanti
 *   node scripts/generate_previews.mjs --force   # rigenera tutte le anteprime
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseStl } from '../threeMF.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT, 'models');
const PREVIEWS_DIR = path.join(MODELS_DIR, 'previews');
const FONTS_DIR = path.join(ROOT, 'assets', 'fonts');
const CATALOG_PATH = path.join(MODELS_DIR, 'catalog.json');
const OPENSCAD_CDN = 'https://cdn.jsdelivr.net/npm/openscad-wasm@0.0.4/openscad.js';

const OUT_W = 480;
const OUT_H = 300;
const SS = 2; // 2x2 supersampling anti-aliasing

const FORCE = process.argv.includes('--force');

// Estrae FONTS_CONF_XML direttamente da worker.js per coerenza 1:1
const workerSource = fs.readFileSync(path.join(ROOT, 'worker.js'), 'utf8');
const confMatch = workerSource.match(/const FONTS_CONF_XML = `([\s\S]*?)`;/);
if (!confMatch) {
  throw new Error('Impossibile leggere FONTS_CONF_XML da worker.js');
}
const FONTS_CONF_XML = confMatch[1];

/**
 * Scarica (una sola volta nella cache temp OS) e importa openscad-wasm@0.0.4.
 */
async function loadOpenSCAD() {
  const cacheFile = path.join(os.tmpdir(), 'openforge_openscad_wasm_004.mjs');
  if (!fs.existsSync(cacheFile) || fs.statSync(cacheFile).size < 1_000_000) {
    console.log('Download openscad-wasm@0.0.4 in cache locale...');
    const res = await fetch(OPENSCAD_CDN);
    if (!res.ok) throw new Error(`HTTP ${res.status} scaricando ${OPENSCAD_CDN}`);
    const text = await res.text();
    fs.writeFileSync(cacheFile, text, 'utf8');
  }
  const mod = await import(pathToFileURL(cacheFile).href);
  return mod.createOpenSCAD;
}

/**
 * Monta i font Liberation locali nel FS virtuale WASM.
 */
function mountFonts(core) {
  for (const dir of ['/fonts', '/etc', '/etc/fonts', '/tmp', '/tmp/fontconfig']) {
    try { core.FS.mkdir(dir); } catch {}
  }
  core.FS.writeFile('/fonts/fonts.conf', FONTS_CONF_XML);
  core.FS.writeFile('/etc/fonts/fonts.conf', FONTS_CONF_XML);
  for (const file of fs.readdirSync(FONTS_DIR)) {
    if (file.endsWith('.ttf')) {
      core.FS.writeFile(`/fonts/${file}`, fs.readFileSync(path.join(FONTS_DIR, file)));
    }
  }
}

/**
 * Compila un file .scad e restituisce la mesh parsata da parseStl().
 */
async function compileScadToMesh(createOpenSCAD, scadCode) {
  const stderr = [];
  const inst = await createOpenSCAD({
    noInitialRun: true,
    print: () => {},
    printErr: (t) => stderr.push(String(t)),
  });
  const core = inst.getInstance();
  mountFonts(core);
  core.FS.writeFile('/input.scad', scadCode);
  const rc = core.callMain(['/input.scad', '-o', '/output.stl']);
  if (rc !== 0) {
    throw new Error(`OpenSCAD exit code ${rc}:\n${stderr.join('\n')}`);
  }
  const stl = core.FS.readFile('/output.stl', { encoding: 'binary' });
  return parseStl(stl);
}

// --- Matematica vettoriale 3D ---
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Disegna una linea anti-aliased sul buffer colore (usata per la griglia Z=0).
 */
function drawLine(rgb, w, h, x0, y0, x1, y1, col, alpha) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)));
  if (steps <= 0 || steps > 4000) return;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const px = Math.round(x0 + dx * t);
    const py = Math.round(y0 + dy * t);
    if (px < 0 || px >= w || py < 0 || py >= h) continue;
    const idx = (py * w + px) * 3;
    rgb[idx] = Math.round(rgb[idx] * (1 - alpha) + col[0] * alpha);
    rgb[idx + 1] = Math.round(rgb[idx + 1] * (1 - alpha) + col[1] * alpha);
    rgb[idx + 2] = Math.round(rgb[idx + 2] * (1 - alpha) + col[2] * alpha);
  }
}

/**
 * Rasterizza la mesh in una miniatura PNG isometrica dark sci-fi (Z-up, griglia Z=0,
 * luci studio CAD e rilevamento spigoli su depth/normal buffer).
 */
function renderMeshToRgb(mesh) {
  const W = OUT_W * SS;
  const H = OUT_H * SS;
  const rgb = new Uint8Array(W * H * 3);
  const zbuf = new Float32Array(W * H).fill(Infinity);
  const nbuf = new Float32Array(W * H * 3); // normali per edge detection

  // 1. Sfondo radiale dark sci-fi
  for (let y = 0; y < H; y += 1) {
    const ny = (y / H - 0.45) * 1.6;
    for (let x = 0; x < W; x += 1) {
      const nx = (x / W - 0.5) * 1.6;
      const d = Math.min(1, Math.hypot(nx, ny));
      const glow = (1 - d) * (1 - d);
      const idx = (y * W + x) * 3;
      rgb[idx] = Math.round(6 + glow * 8);
      rgb[idx + 1] = Math.round(10 + glow * 20);
      rgb[idx + 2] = Math.round(18 + glow * 32);
    }
  }

  // 2. Camera prospettica Z-up centrata sul modello
  const { minX, minY, minZ, maxX, maxY, maxZ } = mesh.bounds;
  const center = [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2];

  // Vista 3/4 frontale (+X leggermente a destra, -Y frontale così si legge il testo, +Z alto)
  const viewDir = norm([0.46, -0.92, 0.54]);
  const worldUp = [0, 0, 1];
  const camRight = norm(cross(scale(viewDir, -1), worldUp));
  const camUp = norm(cross(camRight, scale(viewDir, -1)));
  const camFwd = scale(viewDir, -1); // guarda verso il centro

  // Calcola raggio effettivo in coordinate camera per riempire bene il frame
  const fovY = (36 * Math.PI) / 180;
  const f = (H / 2) / Math.tan(fovY / 2);

  // Stima iniziale della distanza + raffinamento sui vertici proiettati
  const radius = Math.max(Math.hypot(mesh.sizeX, mesh.sizeY, mesh.sizeZ) / 2, 1);
  let camDist = (radius / Math.sin(fovY / 2)) * 1.15;
  let camPos = add(center, scale(viewDir, camDist));

  const project = (p) => {
    const rel = sub(p, camPos);
    const cz = dot(rel, camFwd);
    if (cz <= 0.05) return null;
    const cx = dot(rel, camRight);
    const cy = dot(rel, camUp);
    return [W / 2 + (cx / cz) * f, H / 2 - (cy / cz) * f, cz];
  };

  // Raffina camDist in modo che il modello occupi ~78% del viewport
  for (let pass = 0; pass < 2; pass += 1) {
    let maxNormX = 0;
    let maxNormY = 0;
    for (const v of mesh.vertices) {
      const pr = project(v);
      if (!pr) continue;
      maxNormX = Math.max(maxNormX, Math.abs(pr[0] - W / 2) / (W * 0.41));
      maxNormY = Math.max(maxNormY, Math.abs(pr[1] - H / 2) / (H * 0.40));
    }
    const factor = Math.max(maxNormX, maxNormY);
    if (factor > 0.01) {
      camDist *= factor;
      camPos = add(center, scale(viewDir, camDist));
    }
  }

  // 3. Griglia prospettica discreta sul piano Z = minZ (base modello / piatto di stampa)
  const bedZ = Math.min(0, minZ);
  const gridSpan = Math.max(mesh.sizeX, mesh.sizeY, 30) * 1.1;
  const step = Math.max(5, Math.pow(10, Math.floor(Math.log10(gridSpan / 6))));
  const gx0 = Math.floor((center[0] - gridSpan) / step) * step;
  const gx1 = Math.ceil((center[0] + gridSpan) / step) * step;
  const gy0 = Math.floor((center[1] - gridSpan) / step) * step;
  const gy1 = Math.ceil((center[1] + gridSpan) / step) * step;

  for (let x = gx0; x <= gx1; x += step) {
    const p1 = project([x, gy0, bedZ]);
    const p2 = project([x, gy1, bedZ]);
    if (p1 && p2) drawLine(rgb, W, H, p1[0], p1[1], p2[0], p2[1], [34, 211, 238], 0.12);
  }
  for (let y = gy0; y <= gy1; y += step) {
    const p1 = project([gx0, y, bedZ]);
    const p2 = project([gx1, y, bedZ]);
    if (p1 && p2) drawLine(rgb, W, H, p1[0], p1[1], p2[0], p2[1], [34, 211, 238], 0.12);
  }

  // 4. Luci studio CAD (coerenti con preview3d.js)
  const keyDir = norm([0.52, -0.68, 0.78]);
  const rimDir = norm([-0.68, 0.55, 0.48]);
  const botDir = norm([-0.38, -0.45, -0.82]);
  const baseColor = [56, 189, 248]; // #38bdf8

  // 5. Rasterizzazione triangoli con Z-buffer
  const verts = mesh.vertices;
  const tris = mesh.triangles;

  for (let i = 0; i < tris.length; i += 1) {
    const [i1, i2, i3] = tris[i];
    const v1 = verts[i1];
    const v2 = verts[i2];
    const v3 = verts[i3];

    const p1 = project(v1);
    const p2 = project(v2);
    const p3 = project(v3);
    if (!p1 || !p2 || !p3) continue;

    // Normale faccia (orientata verso la camera per gestire anche mesh DoubleSide)
    let n = norm(cross(sub(v2, v1), sub(v3, v1)));
    const triCenter = [(v1[0] + v2[0] + v3[0]) / 3, (v1[1] + v2[1] + v3[1]) / 3, (v1[2] + v2[2] + v3[2]) / 3];
    const toCam = norm(sub(camPos, triCenter));
    if (dot(n, toCam) < 0) n = scale(n, -1);

    // Shading studio CAD
    const hemi = 0.28 + 0.16 * (n[2] * 0.5 + 0.5);
    const key = Math.max(0, dot(n, keyDir)) * 0.72;
    const rim = Math.max(0, dot(n, rimDir)) * 0.34;
    const bot = Math.max(0, dot(n, botDir)) * 0.26;

    // Piccolo highlight speculare Blinn-Phong
    const halfVec = norm(add(keyDir, toCam));
    const spec = Math.pow(Math.max(0, dot(n, halfVec)), 24) * 0.22;

    const rCol = Math.min(255, Math.round(baseColor[0] * (hemi + key + bot) + 34 * rim + 255 * spec));
    const gCol = Math.min(255, Math.round(baseColor[1] * (hemi + key + bot) + 211 * rim + 255 * spec));
    const bCol = Math.min(255, Math.round(baseColor[2] * (hemi + key + bot) + 238 * rim + 255 * spec));

    // Bounding box 2D del triangolo
    const bx0 = Math.max(0, Math.floor(Math.min(p1[0], p2[0], p3[0])));
    const bx1 = Math.min(W - 1, Math.ceil(Math.max(p1[0], p2[0], p3[0])));
    const by0 = Math.max(0, Math.floor(Math.min(p1[1], p2[1], p3[1])));
    const by1 = Math.min(H - 1, Math.ceil(Math.max(p1[1], p2[1], p3[1])));
    if (bx0 > bx1 || by0 > by1) continue;

    const area = (p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
    if (Math.abs(area) < 1e-4) continue;
    const invArea = 1 / area;

    for (let py = by0; py <= by1; py += 1) {
      const y = py + 0.5;
      for (let px = bx0; px <= bx1; px += 1) {
        const x = px + 0.5;
        const w1 = ((p2[0] - x) * (p3[1] - y) - (p2[1] - y) * (p3[0] - x)) * invArea;
        const w2 = ((p3[0] - x) * (p1[1] - y) - (p3[1] - y) * (p1[0] - x)) * invArea;
        const w3 = 1 - w1 - w2;
        if (w1 < 0 || w2 < 0 || w3 < 0) continue;

        const z = w1 * p1[2] + w2 * p2[2] + w3 * p3[2];
        const pix = py * W + px;
        if (z < zbuf[pix]) {
          zbuf[pix] = z;
          const cIdx = pix * 3;
          rgb[cIdx] = rCol;
          rgb[cIdx + 1] = gCol;
          rgb[cIdx + 2] = bCol;
          nbuf[cIdx] = n[0];
          nbuf[cIdx + 1] = n[1];
          nbuf[cIdx + 2] = n[2];
        }
      }
    }
  }

  // 6. Passata screen-space di evidenziazione spigoli (normal & depth crease)
  const depthTol = Math.max(0.45, radius * 0.018);
  for (let y = 1; y < H - 1; y += 1) {
    for (let x = 1; x < W - 1; x += 1) {
      const pix = y * W + x;
      const z0 = zbuf[pix];
      if (!Number.isFinite(z0)) continue;

      const idx0 = pix * 3;
      const nx0 = nbuf[idx0];
      const ny0 = nbuf[idx0 + 1];
      const nz0 = nbuf[idx0 + 2];

      let edge = 0;
      for (const nPix of [pix + 1, pix + W]) {
        const zn = zbuf[nPix];
        if (!Number.isFinite(zn) || Math.abs(zn - z0) > depthTol) {
          edge = Math.max(edge, 0.48);
        } else {
          const nIdx = nPix * 3;
          const cosA = nx0 * nbuf[nIdx] + ny0 * nbuf[nIdx + 1] + nz0 * nbuf[nIdx + 2];
          if (cosA < 0.88) {
            edge = Math.max(edge, 0.42);
          }
        }
      }

      if (edge > 0) {
        rgb[idx0] = Math.round(rgb[idx0] * (1 - edge) + 12 * edge);
        rgb[idx0 + 1] = Math.round(rgb[idx0 + 1] * (1 - edge) + 74 * edge);
        rgb[idx0 + 2] = Math.round(rgb[idx0 + 2] * (1 - edge) + 110 * edge);
      }
    }
  }

  // 7. Downsample 2x2 → OUT_W x OUT_H
  const out = new Uint8Array(OUT_W * OUT_H * 3);
  for (let y = 0; y < OUT_H; y += 1) {
    for (let x = 0; x < OUT_W; x += 1) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const idx = ((y * SS + sy) * W + (x * SS + sx)) * 3;
          r += rgb[idx];
          g += rgb[idx + 1];
          b += rgb[idx + 2];
        }
      }
      const oIdx = (y * OUT_W + x) * 3;
      out[oIdx] = r >> 2;
      out[oIdx + 1] = g >> 2;
      out[oIdx + 2] = b >> 2;
    }
  }

  return out;
}

/**
 * Codifica un buffer RGB in PNG valido (zero dipendenze esterne).
 */
function encodePng(width, height, rgb) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i += 1) {
      c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const typeBuf = Buffer.from(type, 'ascii');
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(data.length, 0);
    const body = Buffer.concat([typeBuf, data]);
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(body), 0);
    return Buffer.concat([lenBuf, body, crcBuf]);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB

  const stride = width * 3;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(raw, rowStart + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function main() {
  fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const createOpenSCAD = await loadOpenSCAD();

  let generated = 0;
  for (const model of catalog.models) {
    const previewName = `${model.id}.png`;
    const previewRel = `previews/${previewName}`;
    const previewPath = path.join(PREVIEWS_DIR, previewName);
    model.preview = previewRel;

    if (!FORCE && fs.existsSync(previewPath)) {
      console.log(`SKIP  ${model.id} (già presente: ${previewRel})`);
      continue;
    }

    const scadPath = path.join(MODELS_DIR, model.file);
    const scadCode = fs.readFileSync(scadPath, 'utf8');
    const t0 = performance.now();
    const mesh = await compileScadToMesh(createOpenSCAD, scadCode);
    const rgb = renderMeshToRgb(mesh);
    const png = encodePng(OUT_W, OUT_H, rgb);
    fs.writeFileSync(previewPath, png);
    generated += 1;

    console.log(
      `OK    ${model.id} -> ${previewRel} (${(png.length / 1024).toFixed(1)} KB, ${mesh.triangleCount} tris, ${Math.round(performance.now() - t0)} ms)`
    );
  }

  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
  console.log(`\nCompletato: ${generated} anteprime generate.`);
}

main().catch((err) => {
  console.error('Errore generazione anteprime:', err);
  process.exit(1);
});
