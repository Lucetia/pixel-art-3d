import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  applyRetroStyle,
  createPixelatedPass,
  loadModelFromBuffer,
  normalizeModel,
} from './engine.js';

const viewport = document.getElementById('viewport');
const statusEl = document.getElementById('status');
const emptyHint = document.getElementById('empty-hint');
const splitDivider = document.getElementById('split-divider');
const splitLabels = document.getElementById('split-labels');
const dropOverlay = document.getElementById('drop-overlay');

const renderer = new THREE.WebGLRenderer({
  antialias: false,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = false;
viewport.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// Balanced lighting matching STATUE_LIGHT direction for cel-shaded GLB/OBJ models
const hemi = new THREE.HemisphereLight(0xf4f6ff, 0x626682, 0.72);
const key = new THREE.DirectionalLight(0xfff6ea, 1.35);
key.position.set(-2.5, 5.5, 4.0);
scene.add(hemi, key);

// Studio ground disc + contact shadow ring (hidden when background === 'transparent')
const floorGeo = new THREE.CircleGeometry(2.8, 36);
floorGeo.rotateX(-Math.PI / 2);
const floorMat = new THREE.MeshBasicMaterial({ color: 0x353b4a });
const floorMesh = new THREE.Mesh(floorGeo, floorMat);
floorMesh.position.y = -0.002;

const ringGeo = new THREE.RingGeometry(0.42, 0.62, 28);
ringGeo.rotateX(-Math.PI / 2);
const ringMat = new THREE.MeshBasicMaterial({ color: 0x262b38 });
const ringMesh = new THREE.Mesh(ringGeo, ringMat);
ringMesh.position.y = 0.001;

const studioProps = new THREE.Group();
studioProps.add(floorMesh, ringMesh);
scene.add(studioProps);

const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.minDistance = 1.2;
controls.maxDistance = 10.0;
controls.maxPolarAngle = Math.PI * 0.495;

const passA = createPixelatedPass(renderer, { pixelSize: 3 });
const passB = createPixelatedPass(renderer, { pixelSize: 5 });

const state = {
  viewMode: 'split', // 'split' | '3' | '5' | '1'
  style: 'cel3',     // 'cel3' | 'cel2' | 'original'
  outlineWidth: 0.012,
  outlineColor: '#3a384e',
  bg: 'studio',      // 'studio' | 'transparent' | 'light'
  modelName: 'model',
  modelRoot: null,
  modelCenter: new THREE.Vector3(0, 0.72, 0),
  modelRadius: 1.0,
};

function bgConfig() {
  if (state.bg === 'transparent') return { transparent: true, clearColor: 0x000000, showFloor: false };
  if (state.bg === 'light') {
    floorMat.color.setHex(0xd4d9e2);
    ringMat.color.setHex(0xb8c0cc);
    return { transparent: false, clearColor: 0xe8ecf2, showFloor: true };
  }
  floorMat.color.setHex(0x353b4a);
  ringMat.color.setHex(0x262b38);
  return { transparent: false, clearColor: 0x1e2330, showFloor: true };
}

function syncViewChrome() {
  const isSplit = state.viewMode === 'split';
  splitDivider.style.display = isSplit ? 'block' : 'none';
  splitLabels.style.display = isSplit ? 'flex' : 'none';
  document.querySelectorAll('#mode-btns button').forEach((b) => b.classList.toggle('active', b.dataset.mode === state.viewMode));
  document.querySelectorAll('#style-btns button').forEach((b) => b.classList.toggle('active', b.dataset.style === state.style));
  document.querySelectorAll('#bg-btns button').forEach((b) => b.classList.toggle('active', b.dataset.bg === state.bg));
  const ow = document.getElementById('outline-width');
  const ov = document.getElementById('outline-val');
  const oc = document.getElementById('outline-color');
  if (ow) ow.value = String(state.outlineWidth);
  if (ov) ov.textContent = state.outlineWidth.toFixed(3);
  if (oc) oc.value = state.outlineColor;
}

function resetCamera() {
  const vw = Math.max(1, viewport.clientWidth || window.innerWidth);
  const vh = Math.max(1, viewport.clientHeight || window.innerHeight);
  const paneAspect = (state.viewMode === 'split' ? vw / 2 : vw) / vh;
  const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
  const halfSpan = Math.max(state.modelRadius * 1.15, 0.8);
  const distH = halfSpan / Math.max(tanHalf * paneAspect, 0.15);
  const d = Math.max(2.6, state.modelRadius * 3.1, distH * 1.08);
  camera.position.set(d * 0.34, state.modelCenter.y + d * 0.25, d * 0.92);
  controls.target.set(0, state.modelCenter.y * 0.96, 0);
  controls.update();
}

function refreshStyle() {
  if (!state.modelRoot) return;
  applyRetroStyle(state.modelRoot, {
    style: state.style,
    outlineWidth: state.outlineWidth,
    outlineColor: state.outlineColor,
  });
}

function disposeObject(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.geometry?.dispose?.();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) m?.dispose?.();
    }
  });
}

async function loadFromBuffer(arrayBuffer, filename) {
  statusEl.textContent = `Loading ${filename}...`;
  const { root } = await loadModelFromBuffer(arrayBuffer, filename);
  if (state.modelRoot) {
    scene.remove(state.modelRoot);
    disposeObject(state.modelRoot);
  }
  const { size, center } = normalizeModel(root, 1.55);
  state.modelRoot = root;
  state.modelName = filename.replace(/\.[^.]+$/, '');
  state.modelCenter.copy(center);
  state.modelRadius = Math.max(size.x, size.y, size.z) * 0.5;
  ringMesh.scale.setScalar(Math.max(0.75, Math.min(2.0, Math.max(size.x, size.z) * 1.1)));
  scene.add(root);
  refreshStyle();
  resetCamera();
  emptyHint.style.display = 'none';
  statusEl.textContent = `${filename} (${size.x.toFixed(2)} x ${size.y.toFixed(2)} x ${size.z.toFixed(2)})`;
}

async function loadModelFromUrl(url, filename) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`);
  const buf = await res.arrayBuffer();
  await loadFromBuffer(buf, filename || url.split('/').pop().split('?')[0] || 'model.glb');
}

function resize() {
  const w = Math.max(1, viewport.clientWidth || window.innerWidth);
  const h = Math.max(1, viewport.clientHeight || window.innerHeight);
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
}

function renderFrame() {
  const w = renderer.domElement.width;
  const h = renderer.domElement.height;
  const bg = bgConfig();
  studioProps.visible = bg.showFloor && Boolean(state.modelRoot);

  if (state.viewMode === 'split') {
    const hw = Math.floor(w / 2);
    passA.setPixelSize(3);
    passA.renderToViewport(scene, camera, 0, 0, hw, h, {
      transparent: bg.transparent,
      clearColor: bg.clearColor,
      clearScreen: true,
    });
    passB.setPixelSize(5);
    passB.renderToViewport(scene, camera, hw, 0, w - hw, h, {
      transparent: bg.transparent,
      clearColor: bg.clearColor,
      clearScreen: false,
    });
  } else {
    const px = Number(state.viewMode) || 3;
    passA.setPixelSize(px);
    passA.renderToViewport(scene, camera, 0, 0, w, h, {
      transparent: bg.transparent,
      clearColor: bg.clearColor,
      clearScreen: true,
    });
  }
}

function setCameraSpherical({ yaw = 24, elev = 14, dist, target } = {}) {
  const tgt = target ? new THREE.Vector3(...target) : new THREE.Vector3(0, state.modelCenter.y * 0.96, 0);
  const d = dist ?? Math.max(2.6, state.modelRadius * 3.1);
  const yr = THREE.MathUtils.degToRad(yaw);
  const er = THREE.MathUtils.degToRad(elev);
  camera.position.set(
    tgt.x + Math.sin(yr) * Math.cos(er) * d,
    tgt.y + Math.sin(er) * d,
    tgt.z + Math.cos(yr) * Math.cos(er) * d,
  );
  controls.target.copy(tgt);
  controls.update();
}

/**
 * Renders a clean single-view PNG data URL at exact pixelSize and dimensions
 * without mutating the interactive viewport size.
 */
function renderModeToDataURL({ pixelSize = 3, transparent = true, clearColor = 0x1e2330, width = 640, height = 480 } = {}) {
  const prevW = renderer.domElement.width;
  const prevH = renderer.domElement.height;
  const prevFloor = studioProps.visible;

  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  studioProps.visible = !transparent && Boolean(state.modelRoot);

  passA.setPixelSize(pixelSize);
  passA.renderToViewport(scene, camera, 0, 0, width, height, {
    transparent,
    clearColor,
    clearScreen: true,
  });

  const url = renderer.domElement.toDataURL('image/png');

  studioProps.visible = prevFloor;
  renderer.setSize(prevW, prevH, false);
  renderFrame();
  return url;
}

function downloadDataUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
}

async function loadImg(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function exportSpriteSheet(pixelSize, angles) {
  const w = 640;
  const h = 480;
  const sheet = document.createElement('canvas');
  sheet.width = w * angles.length;
  sheet.height = h;
  const g = sheet.getContext('2d');
  g.imageSmoothingEnabled = false;
  const prevPos = camera.position.clone();
  const prevTgt = controls.target.clone();

  for (let i = 0; i < angles.length; i++) {
    setCameraSpherical(angles[i]);
    const url = renderModeToDataURL({ pixelSize, transparent: true, width: w, height: h });
    const im = await loadImg(url);
    g.drawImage(im, i * w, 0, w, h);
  }

  camera.position.copy(prevPos);
  controls.target.copy(prevTgt);
  controls.update();
  renderFrame();
  return sheet.toDataURL('image/png');
}

async function exportComparePng() {
  const w = 640;
  const h = 480;
  const pad = 8;
  const headerH = 44;
  const out = document.createElement('canvas');
  out.width = w * 2 + pad * 3;
  out.height = h + headerH + pad * 2;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#14161c';
  g.fillRect(0, 0, out.width, out.height);

  g.font = 'bold 20px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f0c954';
  g.fillText('DS / HD-2D Pixelated (3px)', pad + w / 2, headerH / 2 + 2);
  g.fillText('GBA Sprite-Scale Pixelated (5px)', pad * 2 + w + w / 2, headerH / 2 + 2);

  const im3 = await loadImg(renderModeToDataURL({ pixelSize: 3, transparent: false, clearColor: 0x1e2330, width: w, height: h }));
  const im5 = await loadImg(renderModeToDataURL({ pixelSize: 5, transparent: false, clearColor: 0x1e2330, width: w, height: h }));
  g.drawImage(im3, pad, headerH + pad, w, h);
  g.drawImage(im5, pad * 2 + w, headerH + pad, w, h);
  downloadDataUrl(out.toDataURL('image/png'), `${state.modelName}_compare.png`);
}

// --- Wire UI ---
document.getElementById('file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    await loadFromBuffer(await file.arrayBuffer(), file.name);
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
    console.error(err);
  }
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropOverlay.classList.add('show');
});
window.addEventListener('dragleave', (e) => {
  if (e.target === document.body || e.target === dropOverlay) {
    dropOverlay.classList.remove('show');
  }
});
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('show');
  const file = e.dataTransfer?.files?.[0];
  if (!file) return;
  try {
    await loadFromBuffer(await file.arrayBuffer(), file.name);
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
    console.error(err);
  }
});

document.querySelectorAll('#mode-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.viewMode = btn.dataset.mode;
    syncViewChrome();
    renderFrame();
  });
});

document.querySelectorAll('#style-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.style = btn.dataset.style;
    syncViewChrome();
    refreshStyle();
    renderFrame();
  });
});

document.querySelectorAll('#bg-btns button').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.bg = btn.dataset.bg;
    syncViewChrome();
    renderFrame();
  });
});

document.getElementById('outline-width').addEventListener('input', (e) => {
  state.outlineWidth = Number(e.target.value);
  document.getElementById('outline-val').textContent = state.outlineWidth.toFixed(3);
  refreshStyle();
  renderFrame();
});

document.getElementById('outline-color').addEventListener('input', (e) => {
  state.outlineColor = e.target.value;
  refreshStyle();
  renderFrame();
});

const autoBtn = document.getElementById('btn-auto');
autoBtn.addEventListener('click', () => {
  controls.autoRotate = !controls.autoRotate;
  controls.autoRotateSpeed = 1.6;
  autoBtn.classList.toggle('active', controls.autoRotate);
});

document.getElementById('btn-reset').addEventListener('click', () => {
  resetCamera();
  renderFrame();
});

document.getElementById('exp-3').addEventListener('click', () => {
  if (!state.modelRoot) return;
  downloadDataUrl(
    renderModeToDataURL({ pixelSize: 3, transparent: state.bg === 'transparent', clearColor: bgConfig().clearColor }),
    `${state.modelName}_ds_3px.png`,
  );
});

document.getElementById('exp-5').addEventListener('click', () => {
  if (!state.modelRoot) return;
  downloadDataUrl(
    renderModeToDataURL({ pixelSize: 5, transparent: state.bg === 'transparent', clearColor: bgConfig().clearColor }),
    `${state.modelName}_gba_5px.png`,
  );
});

document.getElementById('exp-sheets').addEventListener('click', async () => {
  if (!state.modelRoot) return;
  const angles = [
    { yaw: 28, elev: 14 },
    { yaw: 0, elev: 14 },
    { yaw: 75, elev: 14 },
    { yaw: 160, elev: 16 },
  ];
  downloadDataUrl(await exportSpriteSheet(3, angles), `${state.modelName}_ds_3px_sheet.png`);
  downloadDataUrl(await exportSpriteSheet(5, angles), `${state.modelName}_gba_5px_sheet.png`);
});

document.getElementById('exp-compare').addEventListener('click', () => {
  if (!state.modelRoot) return;
  exportComparePng();
});

window.addEventListener('resize', () => {
  resize();
  renderFrame();
});

// Public automation hook used by cli/convert.mjs so CLI and Web App share the exact same renderer
window.__pixelTool = {
  ready: false,
  loadModelFromUrl,
  setOptions(opts = {}) {
    if (opts.viewMode !== undefined) state.viewMode = String(opts.viewMode);
    if (opts.style !== undefined) state.style = opts.style;
    if (opts.outlineWidth !== undefined) state.outlineWidth = Number(opts.outlineWidth);
    if (opts.outlineColor !== undefined) state.outlineColor = opts.outlineColor;
    if (opts.bg !== undefined) state.bg = opts.bg;
    syncViewChrome();
    refreshStyle();
    renderFrame();
  },
  setCamera: setCameraSpherical,
  renderModeToDataURL,
  getModelInfo() {
    return {
      name: state.modelName,
      center: state.modelCenter.toArray(),
      radius: state.modelRadius,
    };
  },
};

syncViewChrome();
resize();
renderFrame();

// Support optional ?model=... auto-load
const params = new URLSearchParams(window.location.search);
const initModel = params.get('model');
const initName = params.get('name');
if (initModel) {
  loadModelFromUrl(initModel, initName || undefined)
    .then(() => {
      renderFrame();
      window.__pixelTool.ready = true;
    })
    .catch((err) => {
      statusEl.textContent = `Error: ${err.message}`;
      console.error(err);
    });
} else {
  window.__pixelTool.ready = true;
}

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderFrame();
}
animate();
