/**
 * OpenForge — Modulo anteprima 3D interattiva (Three.js + OrbitControls via importmap CDN)
 * Orientamento Z-up coerente con OpenSCAD e gli slicer per stampa 3D.
 * Caricamento lazy: eventuali errori di rete o WebGL non bloccano l'esportazione .3mf/.stl.
 */

export const GRID_STEPS_MM = Object.freeze([1, 2, 5, 10, 20, 50]);
const MAX_GRID_DIVISIONS = 200;

/**
 * Calcola una griglia con passo "tondo" (1, 2, 5, 10, 20 o 50 mm) e numero pari di divisioni.
 * Supporta un passo manuale opzionale (`overrideStepMm`) con limite di sicurezza sulle divisioni.
 * Funzione pura esportata e testabile in Node CLI.
 * @param {number} [spanMm=60]
 * @param {number|null} [overrideStepMm=null]
 * @returns {{ sizeMm: number, divisions: number, stepMm: number, canDenser: boolean, canCoarser: boolean }}
 */
export function computeGridSpec(spanMm = 60, overrideStepMm = null) {
  const safeSpan = Math.max(40, Number.isFinite(spanMm) ? spanMm : 60);

  let stepMm = 5;
  if (safeSpan > 480) stepMm = 50;
  else if (safeSpan > 240) stepMm = 20;
  else if (safeSpan > 120) stepMm = 10;

  if (overrideStepMm !== null && GRID_STEPS_MM.includes(overrideStepMm)) {
    stepMm = overrideStepMm;
  }

  // Garantisce che il numero di divisioni non superi MAX_GRID_DIVISIONS per mantenere WebGL fluido
  const allowedSteps = GRID_STEPS_MM.filter((s) => {
    const pair = s * 2;
    const sz = Math.max(40, Math.ceil(safeSpan / pair) * pair);
    return Math.round(sz / s) <= MAX_GRID_DIVISIONS;
  });
  const effectiveSteps = allowedSteps.length > 0 ? allowedSteps : [GRID_STEPS_MM[GRID_STEPS_MM.length - 1]];
  if (!effectiveSteps.includes(stepMm)) {
    stepMm = effectiveSteps[0];
  }

  const pairSize = stepMm * 2;
  const sizeMm = Math.max(40, Math.ceil(safeSpan / pairSize) * pairSize);
  const divisions = Math.round(sizeMm / stepMm);
  const idx = effectiveSteps.indexOf(stepMm);

  return {
    sizeMm,
    divisions,
    stepMm,
    canDenser: idx > 0,
    canCoarser: idx < effectiveSteps.length - 1,
  };
}

export function createPreview3D(containerEl, callbacks = {}) {
  const onLog = typeof callbacks.onLog === 'function' ? callbacks.onLog : () => {};
  const onError = typeof callbacks.onError === 'function' ? callbacks.onError : () => {};
  const onGridChange = typeof callbacks.onGridChange === 'function' ? callbacks.onGridChange : () => {};

  let THREE = null;
  let OrbitControlsClass = null;

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let resizeObserver = null;
  let rafId = null;

  let modelGroup = null;
  let meshObject = null;
  let edgeLines = null;
  let helpersGroup = null;

  let currentBounds = null;
  let lastSpanMm = 60;
  let customGridStepMm = null;
  let lastGridSpec = computeGridSpec(60);
  let gridVisible = true;
  let wireframeEnabled = false;
  let initPromise = null;
  let destroyed = false;

  /**
   * Verifica il supporto WebGL nel browser.
   */
  function hasWebGLSupport() {
    try {
      const testCanvas = document.createElement('canvas');
      return Boolean(
        window.WebGLRenderingContext &&
        (testCanvas.getContext('webgl2') || testCanvas.getContext('webgl'))
      );
    } catch {
      return false;
    }
  }

  /**
   * Costruisce i riferimenti spaziali sul piano Z = 0 (griglia + assi X/Y/Z).
   */
  function rebuildHelpers(spanMm = lastSpanMm) {
    lastSpanMm = Math.max(40, Number.isFinite(spanMm) ? spanMm : 60);
    if (!scene || !THREE) return;

    if (helpersGroup) {
      scene.remove(helpersGroup);
      helpersGroup.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material.dispose();
        }
      });
    }

    const spec = computeGridSpec(lastSpanMm, customGridStepMm);
    lastGridSpec = spec;
    const { sizeMm: size, divisions } = spec;
    onGridChange(spec);

    helpersGroup = new THREE.Group();
    helpersGroup.name = 'spatial_helpers';

    // Griglia sul piano XY a Z = 0 (GridHelper nativo è su XZ → rotazione +90° su X)
    const grid = new THREE.GridHelper(size, divisions, 0x0ea5e9, 0x1e293b);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(0, 0, 0);
    const gridMats = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMats.forEach((mat) => {
      mat.transparent = true;
      mat.opacity = 0.55;
      mat.depthWrite = false;
    });
    helpersGroup.add(grid);

    // Assi X (rosso), Y (verde), Z (ciano) con origine sul piano Z = 0
    const axisLen = Math.max(20, size * 0.42);
    const axisGeo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      // Asse X (rosso)
      0, 0, 0.02, axisLen, 0, 0.02,
      // Asse Y (verde)
      0, 0, 0.02, 0, axisLen, 0.02,
      // Asse Z (ciano/blu verso l'alto)
      0, 0, 0.0, 0, 0, axisLen,
    ]);
    const colors = new Float32Array([
      0.94, 0.27, 0.27, 0.94, 0.27, 0.27,
      0.13, 0.77, 0.37, 0.13, 0.77, 0.37,
      0.13, 0.83, 0.93, 0.13, 0.83, 0.93,
    ]);
    axisGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    axisGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const axisMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
    });
    helpersGroup.add(new THREE.LineSegments(axisGeo, axisMat));

    helpersGroup.visible = gridVisible;
    scene.add(helpersGroup);
  }

  /**
   * Aggiorna le dimensioni del renderer quando il container cambia misura.
   */
  function updateSize() {
    if (!renderer || !camera || !containerEl) return;
    const width = Math.max(1, containerEl.clientWidth);
    const height = Math.max(1, containerEl.clientHeight);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  /**
   * Ciclo di rendering continuo con damping fluido.
   */
  function startRenderLoop() {
    if (rafId !== null) return;
    const tick = () => {
      if (destroyed) {
        rafId = null;
        return;
      }
      rafId = requestAnimationFrame(tick);
      if (controls) controls.update();
      if (renderer && scene && camera) {
        renderer.render(scene, camera);
      }
    };
    tick();
  }

  /**
   * Inizializzazione lazy di Three.js, renderer WebGL, luci e OrbitControls.
   */
  async function ensureInitialized() {
    if (renderer) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
      if (!hasWebGLSupport()) {
        throw new Error('WebGL non supportato o disabilitato in questo browser.');
      }

      const [threeMod, controlsMod] = await Promise.all([
        import('three'),
        import('three/addons/controls/OrbitControls.js'),
      ]);

      THREE = threeMod;
      OrbitControlsClass = controlsMod.OrbitControls;

      scene = new THREE.Scene();
      scene.background = new THREE.Color(0x060a12);

      const width = Math.max(1, containerEl.clientWidth);
      const height = Math.max(1, containerEl.clientHeight);

      camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 5000);
      // Orientamento Z-up PRIMA di creare OrbitControls (coerente con OpenSCAD)
      camera.up.set(0, 0, 1);
      camera.position.set(42, -46, 36);

      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.08;

      renderer.domElement.className = 'preview-canvas';
      renderer.domElement.setAttribute('aria-label', 'Viewport 3D interattivo del modello OpenSCAD');
      containerEl.innerHTML = '';
      containerEl.appendChild(renderer.domElement);

      // Gestione perdita contesto WebGL
      renderer.domElement.addEventListener('webglcontextlost', (event) => {
        event.preventDefault();
        const msg = 'Contesto WebGL perso dalla GPU. Ricarica la pagina o ricompila il modello.';
        onLog('error', msg);
        onError(msg);
      });

      // Illuminazione studio CAD dark sci-fi per mettere in risalto spigoli, fori e smussi (anche dal basso)
      const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x475569, 0.95);
      hemiLight.position.set(0, 0, 100);
      scene.add(hemiLight);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
      keyLight.position.set(60, -70, 95);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(0x22d3ee, 0.72);
      rimLight.position.set(-75, 65, 55);
      scene.add(rimLight);

      // Fill morbido dal basso (Z < 0) per rendere leggibili fori, tasche e facce inferiori
      const bottomLight = new THREE.DirectionalLight(0xcbd5e1, 0.72);
      bottomLight.position.set(-45, -55, -90);
      scene.add(bottomLight);

      const fillLight = new THREE.DirectionalLight(0xf59e0b, 0.24);
      fillLight.position.set(65, 70, -50);
      scene.add(fillLight);

      controls = new OrbitControlsClass(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.screenSpacePanning = true;
      controls.minDistance = 2;
      controls.maxDistance = 3500;
      controls.target.set(0, 0, 10);
      controls.update();

      modelGroup = new THREE.Group();
      modelGroup.name = 'compiled_model';
      scene.add(modelGroup);

      rebuildHelpers(60);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => updateSize());
        resizeObserver.observe(containerEl);
      } else {
        window.addEventListener('resize', updateSize);
      }

      startRenderLoop();
      onLog('info', 'Viewport 3D Three.js inizializzato (Z-up, OrbitControls attivi).');
    })();

    try {
      await initPromise;
    } catch (err) {
      initPromise = null;
      throw err;
    }
  }

  /**
   * Rimuove la mesh corrente e libera le risorse GPU.
   */
  function clearModelResources() {
    if (!modelGroup) return;

    if (meshObject) {
      modelGroup.remove(meshObject);
      meshObject.geometry.dispose();
      meshObject.material.dispose();
      meshObject = null;
    }

    if (edgeLines) {
      modelGroup.remove(edgeLines);
      edgeLines.geometry.dispose();
      edgeLines.material.dispose();
      edgeLines = null;
    }

    currentBounds = null;
  }

  /**
   * Inquadra automaticamente il modello in vista isometrica 3/4 in base alle sue dimensioni.
   */
  function frameModel() {
    if (!camera || !controls || !THREE) return;

    if (!currentBounds) {
      controls.target.set(0, 0, 10);
      camera.position.set(42, -46, 36);
      camera.near = 0.1;
      camera.far = 5000;
      camera.updateProjectionMatrix();
      controls.update();
      return;
    }

    const { center, radius } = currentBounds;
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const fitDistance = Math.max(radius / Math.sin(fovRad / 2) * 1.18, 12);

    // Direzione isometrica 3/4 (+X, -Y, +Z) tipica degli slicer
    const dir = new THREE.Vector3(0.72, -0.82, 0.62).normalize();
    controls.target.copy(center);
    camera.position.copy(center).addScaledVector(dir, fitDistance);
    camera.near = Math.max(0.05, fitDistance / 200);
    camera.far = Math.max(2000, fitDistance * 20);
    camera.updateProjectionMatrix();

    controls.minDistance = Math.max(1.5, radius * 0.25);
    controls.maxDistance = Math.max(250, radius * 18);
    controls.update();
  }

  /**
   * Costruisce la geometria Three.js direttamente dai dati già parsati da parseStl().
   */
  async function updateMesh(meshData) {
    if (!meshData || !Array.isArray(meshData.vertices) || !Array.isArray(meshData.triangles)) {
      throw new Error('Dati mesh non validi per l\'anteprima 3D.');
    }

    await ensureInitialized();
    clearModelResources();

    const { vertices, triangles, sizeX, sizeY, sizeZ } = meshData;
    const posArray = new Float32Array(triangles.length * 9);
    let offset = 0;

    for (let i = 0; i < triangles.length; i += 1) {
      const [i1, i2, i3] = triangles[i];
      const v1 = vertices[i1];
      const v2 = vertices[i2];
      const v3 = vertices[i3];

      posArray[offset] = v1[0];
      posArray[offset + 1] = v1[1];
      posArray[offset + 2] = v1[2];

      posArray[offset + 3] = v2[0];
      posArray[offset + 4] = v2[1];
      posArray[offset + 5] = v2[2];

      posArray[offset + 6] = v3[0];
      posArray[offset + 7] = v3[1];
      posArray[offset + 8] = v3[2];

      offset += 9;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();

    const material = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      metalness: 0.18,
      roughness: 0.42,
      flatShading: true,
      wireframe: wireframeEnabled,
      side: THREE.DoubleSide,
    });

    meshObject = new THREE.Mesh(geometry, material);
    modelGroup.add(meshObject);

    // Linee spigoli per mettere in evidenza fori, smussi e dettagli geometrici su tutte le facce
    const edgesGeo = new THREE.EdgesGeometry(geometry, 25);
    const edgesMat = new THREE.LineBasicMaterial({
      color: 0x0c4a6e,
      transparent: true,
      opacity: 0.65,
    });
    edgeLines = new THREE.LineSegments(edgesGeo, edgesMat);
    edgeLines.visible = !wireframeEnabled;
    modelGroup.add(edgeLines);

    const sphere = geometry.boundingSphere;
    const box = geometry.boundingBox;
    const center = new THREE.Vector3();
    box.getCenter(center);
    currentBounds = {
      center,
      radius: Math.max(sphere.radius, 1),
    };

    const maxExtent = Math.max(
      Math.abs(box.min.x), Math.abs(box.max.x),
      Math.abs(box.min.y), Math.abs(box.max.y),
      sizeX, sizeY, sizeZ
    );
    rebuildHelpers(maxExtent * 2.4);

    updateSize();
    frameModel();
  }

  function resetView() {
    frameModel();
  }

  function setGridVisible(visible) {
    gridVisible = Boolean(visible);
    if (helpersGroup) {
      helpersGroup.visible = gridVisible;
    }
  }

  /**
   * Infittisce (direction < 0, passo più piccolo) o de-infittisce (direction > 0, passo più grande) la griglia.
   * @param {number} direction -1 = più fitta, +1 = meno fitta
   */
  function stepGridDensity(direction) {
    const currentStep = lastGridSpec ? lastGridSpec.stepMm : computeGridSpec(lastSpanMm).stepMm;
    const currentIdx = GRID_STEPS_MM.indexOf(currentStep);
    if (currentIdx === -1) return;
    const nextIdx = Math.max(0, Math.min(GRID_STEPS_MM.length - 1, currentIdx + (direction < 0 ? -1 : 1)));
    const nextStep = GRID_STEPS_MM[nextIdx];
    const candidate = computeGridSpec(lastSpanMm, nextStep);
    if (candidate.stepMm === currentStep) return;
    customGridStepMm = candidate.stepMm;
    rebuildHelpers(lastSpanMm);
  }

  function setWireframe(enabled) {
    wireframeEnabled = Boolean(enabled);
    if (meshObject && meshObject.material) {
      meshObject.material.wireframe = wireframeEnabled;
      meshObject.material.needsUpdate = true;
    }
    if (edgeLines) {
      edgeLines.visible = !wireframeEnabled;
    }
  }

  function clear() {
    clearModelResources();
    if (helpersGroup) {
      rebuildHelpers(60);
    }
    frameModel();
  }

  function dispose() {
    destroyed = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    } else {
      window.removeEventListener('resize', updateSize);
    }
    clearModelResources();
    if (controls) controls.dispose();
    if (renderer) renderer.dispose();
  }

  function captureSnapshotBase64(targetW = 480, targetH = 300) {
    if (!renderer || !scene || !camera || !meshObject) return null;
    try {
      renderer.render(scene, camera);
      const src = renderer.domElement;
      const off = document.createElement('canvas');
      off.width = targetW;
      off.height = targetH;
      const ctx = off.getContext('2d');
      if (!ctx) return null;

      // Ritaglio proporzionale "cover"
      const srcRatio = src.width / Math.max(1, src.height);
      const dstRatio = targetW / targetH;
      let sx = 0, sy = 0, sw = src.width, sh = src.height;
      if (srcRatio > dstRatio) {
        sw = src.height * dstRatio;
        sx = (src.width - sw) / 2;
      } else {
        sh = src.width / dstRatio;
        sy = (src.height - sh) / 2;
      }
      ctx.drawImage(src, sx, sy, sw, sh, 0, 0, targetW, targetH);
      const dataUrl = off.toDataURL('image/png');
      return dataUrl.replace(/^data:image\/png;base64,/, '');
    } catch {
      return null;
    }
  }

  return {
    updateMesh,
    resetView,
    setGridVisible,
    stepGridDensity,
    setWireframe,
    clear,
    captureSnapshotBase64,
    dispose,
  };
}
