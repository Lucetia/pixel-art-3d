#!/usr/bin/env node
// Deterministic zero-AI CLI batch converter: .glb / .gltf / .obj / statue .json ->
//   <stem>_ds_3px.png, <stem>_gba_5px.png, <stem>_ds_3px_sheet.png, <stem>_gba_5px_sheet.png, <stem>_compare.png
// Optional --package emits standalone Three.js viewer folders for both 3px and 5px.
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TOOL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OVERLAY_NODE_MODULES = 'g:\\ClaudeEducationFiles\\firered\\overlay3d\\node_modules';
const SUPPORTED_EXTS = new Set(['.glb', '.gltf', '.obj', '.json']);

function resolveDepPath(pkg) {
  const local = join(TOOL_ROOT, 'node_modules', pkg);
  if (existsSync(local)) return local;
  const fallback = join(OVERLAY_NODE_MODULES, pkg);
  if (existsSync(fallback)) return fallback;
  throw new Error(`Could not locate "${pkg}" in tools/pixel-art-3d/node_modules or overlay3d/node_modules.`);
}

function parseArgs(argv) {
  const out = {
    input: null,
    outDir: 'g:\\ClaudeEducationFiles\\firered\\tools\\gltf\\out\\pixel-art-out',
    angles: 4,
    style: 'cel3',
    outline: 0.012,
    outlineColor: '#3a384e',
    width: 640,
    height: 480,
    makePackage: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out') out.outDir = resolve(argv[++i]);
    else if (a === '--angles') out.angles = Number(argv[++i]);
    else if (a === '--style') out.style = argv[++i];
    else if (a === '--outline') out.outline = Number(argv[++i]);
    else if (a === '--outline-color') out.outlineColor = argv[++i];
    else if (a === '--size') {
      const [w, h] = argv[++i].toLowerCase().split('x').map(Number);
      if (w > 0 && h > 0) { out.width = w; out.height = h; }
    } else if (a === '--package') out.makePackage = true;
    else if (!a.startsWith('--') && !out.input) out.input = resolve(a);
    else throw new Error(`Unknown argument: ${a}`);
  }
  if (!out.input) {
    console.error('Usage: node cli/convert.mjs <file-or-dir> [--out <dir>] [--angles 1|4|8] [--style cel3|cel2|original] [--outline 0.012] [--outline-color #3a384e] [--size 640x480] [--package]');
    process.exit(1);
  }
  return out;
}

function collectInputs(target) {
  const st = statSync(target);
  if (st.isFile()) return [target];
  return readdirSync(target)
    .filter((name) => SUPPORTED_EXTS.has(extname(name).toLowerCase()))
    .map((name) => join(target, name))
    .sort();
}

function angleList(count) {
  if (count === 1) return [{ label: 'Hero 3/4', yaw: 28, elev: 14 }];
  if (count === 8) {
    return Array.from({ length: 8 }, (_, i) => ({
      label: `${i * 45}°`,
      yaw: i * 45,
      elev: 14,
    }));
  }
  return [
    { label: 'Hero 3/4', yaw: 28, elev: 14 },
    { label: 'Front', yaw: 0, elev: 14 },
    { label: 'Side', yaw: 75, elev: 14 },
    { label: 'Back', yaw: 160, elev: 16 },
  ];
}

function writeViewerPackage(file, stem, outDir, pixelSize, opts) {
  const label = pixelSize === 3 ? 'DS / HD-2D Pixelated (3px)' : 'GBA Sprite-Scale Pixelated (5px)';
  const dirName = `${stem}-${pixelSize === 3 ? 'ds-hd2d' : 'gba-sprite'}`;
  const pkgDir = join(outDir, dirName);
  const modelName = basename(file);
  mkdirSync(join(pkgDir, 'src', 'models'), { recursive: true });
  copyFileSync(file, join(pkgDir, 'src', 'models', modelName));
  copyFileSync(join(TOOL_ROOT, 'src', 'engine.js'), join(pkgDir, 'src', 'engine.js'));
  const dracoSrc = join(TOOL_ROOT, 'public', 'draco');
  if (existsSync(dracoSrc)) {
    mkdirSync(join(pkgDir, 'public', 'draco'), { recursive: true });
    for (const f of readdirSync(dracoSrc)) copyFileSync(join(dracoSrc, f), join(pkgDir, 'public', 'draco', f));
  }

  writeFileSync(
    join(pkgDir, 'package.json'),
    JSON.stringify({
      name: dirName,
      version: '1.0.0',
      private: true,
      type: 'module',
      scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
      dependencies: { three: '^0.170.0' },
      devDependencies: { vite: '^6.0.7' },
    }, null, 2) + '\n',
  );
  writeFileSync(
    join(pkgDir, 'index.html'),
    `<!doctype html><html lang="en"><head><meta charset="UTF-8"/><title>${stem} — ${label}</title><style>*{margin:0;padding:0;box-sizing:border-box}html,body,#app{width:100%;height:100%;overflow:hidden;background:#1e2330}canvas{width:100%;height:100%;display:block;image-rendering:pixelated}</style></head><body><div id="app"></div><script type="module" src="/src/main.js"></script></body></html>\n`,
  );
  writeFileSync(
    join(pkgDir, 'src', 'main.js'),
    `import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { applyRetroStyle, createPixelatedPass, loadModelFromBuffer, normalizeModel } from './engine.js';

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x626682, 0.72));
const key = new THREE.DirectionalLight(0xfff6ea, 1.35);
key.position.set(-2.5, 5.5, 4.0);
scene.add(key);

const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 60);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
const pass = createPixelatedPass(renderer, { pixelSize: ${pixelSize} });

const url = new URL('./models/${modelName}', import.meta.url).href;
const buf = await (await fetch(url)).arrayBuffer();
const { root } = await loadModelFromBuffer(buf, '${modelName}');
const { size, center } = normalizeModel(root, 1.55);
applyRetroStyle(root, { style: '${opts.style}', outlineWidth: ${opts.outline}, outlineColor: '${opts.outlineColor}' });
scene.add(root);

const d = Math.max(2.6, Math.max(size.x, size.y, size.z) * 1.55);
camera.position.set(d * 0.34, center.y + d * 0.25, d * 0.92);
controls.target.set(0, center.y * 0.96, 0);
controls.update();

function resize() {
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
window.addEventListener('resize', resize);
resize();

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  pass.renderToViewport(scene, camera, 0, 0, window.innerWidth, window.innerHeight, { clearColor: 0x1e2330, clearScreen: true });
}
animate();
`,
  );
  return pkgDir;
}

const args = parseArgs(process.argv.slice(2));
const files = collectInputs(args.input);
if (!files.length) {
  console.error(`No supported models found in ${args.input}`);
  process.exit(1);
}
mkdirSync(args.outDir, { recursive: true });

const threeDir = resolveDepPath('three').replace(/\\/g, '/');
const viteIndex = join(resolveDepPath('vite'), 'dist', 'node', 'index.js');
const pwDir = resolveDepPath('playwright');
const { createServer } = await import(pathToFileURL(viteIndex).href);
const { chromium } = createRequire(import.meta.url)(pwDir);

const allowDirs = [...new Set([TOOL_ROOT, dirname(threeDir), ...files.map((f) => dirname(f))])];
const server = await createServer({
  root: TOOL_ROOT,
  configFile: false,
  logLevel: 'error',
  resolve: {
    alias: [
      { find: /^three\/examples\/jsm\/(.*)$/, replacement: `${threeDir}/examples/jsm/$1` },
      { find: /^three$/, replacement: `${threeDir}/build/three.module.js` },
    ],
  },
  server: {
    host: '127.0.0.1',
    port: 0,
    fs: { allow: allowDirs },
  },
});
await server.listen();
const addr = server.httpServer.address();
const baseUrl = `http://127.0.0.1:${addr.port}`;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--ignore-gpu-blocklist'] });
const angles = angleList(args.angles);

try {
  const ctx = await browser.newContext({ viewport: { width: args.width, height: args.height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(`${baseUrl}/`, { waitUntil: 'load', timeout: 60000 });
  await page.waitForFunction(() => window.__pixelTool?.ready === true, null, { timeout: 60000 });

  for (const file of files) {
    const name = basename(file);
    const stem = basename(file, extname(file));
    const fsUrl = `${baseUrl}/@fs/${file.replace(/\\/g, '/')}`;
    console.log(`\nConverting: ${name}`);

    await page.evaluate(async ({ url, name, opts }) => {
      await window.__pixelTool.loadModelFromUrl(url, name);
      window.__pixelTool.setOptions(opts);
    }, {
      url: fsUrl,
      name,
      opts: { style: args.style, outlineWidth: args.outline, outlineColor: args.outlineColor, bg: 'studio' },
    });

    const dsTransparent = [];
    const gbaTransparent = [];
    const dsStudio = [];
    const gbaStudio = [];

    for (const ang of angles) {
      await page.evaluate((a) => window.__pixelTool.setCamera(a), ang);
      dsTransparent.push(await page.evaluate(({ w, h }) => window.__pixelTool.renderModeToDataURL({ pixelSize: 3, transparent: true, width: w, height: h }), { w: args.width, h: args.height }));
      gbaTransparent.push(await page.evaluate(({ w, h }) => window.__pixelTool.renderModeToDataURL({ pixelSize: 5, transparent: true, width: w, height: h }), { w: args.width, h: args.height }));
      dsStudio.push(await page.evaluate(({ w, h }) => window.__pixelTool.renderModeToDataURL({ pixelSize: 3, transparent: false, clearColor: 0x1e2330, width: w, height: h }), { w: args.width, h: args.height }));
      gbaStudio.push(await page.evaluate(({ w, h }) => window.__pixelTool.renderModeToDataURL({ pixelSize: 5, transparent: false, clearColor: 0x1e2330, width: w, height: h }), { w: args.width, h: args.height }));
    }

    const stitched = await page.evaluate(async ({ w, h, angles, dsT, gbaT, dsS, gbaS }) => {
      const load = (src) => new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = src;
      });
      const makeSheet = async (list) => {
        const c = document.createElement('canvas');
        c.width = w * list.length;
        c.height = h;
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = false;
        for (let i = 0; i < list.length; i++) g.drawImage(await load(list[i]), i * w, 0, w, h);
        return c.toDataURL('image/png').split(',')[1];
      };
      const labelW = 120, headerH = 48, pad = 8;
      const cmp = document.createElement('canvas');
      cmp.width = labelW + w * 2 + pad * 3;
      cmp.height = headerH + h * angles.length + pad * (angles.length + 1);
      const gc = cmp.getContext('2d');
      gc.imageSmoothingEnabled = false;
      gc.fillStyle = '#14161c';
      gc.fillRect(0, 0, cmp.width, cmp.height);
      gc.font = 'bold 22px sans-serif';
      gc.textAlign = 'center';
      gc.textBaseline = 'middle';
      gc.fillStyle = '#f0c954';
      gc.fillText('DS / HD-2D Pixelated (3px)', labelW + pad + w / 2, headerH / 2 + 2);
      gc.fillText('GBA Sprite-Scale Pixelated (5px)', labelW + pad * 2 + w + w / 2, headerH / 2 + 2);
      for (let r = 0; r < angles.length; r++) {
        const y = headerH + pad + r * (h + pad);
        gc.fillStyle = '#e5e9f0';
        gc.font = 'bold 18px sans-serif';
        gc.textAlign = 'right';
        gc.fillText(angles[r].label, labelW - 12, y + h / 2);
        gc.drawImage(await load(dsS[r]), labelW + pad, y, w, h);
        gc.drawImage(await load(gbaS[r]), labelW + pad * 2 + w, y, w, h);
        gc.strokeStyle = '#5e5028';
        gc.lineWidth = 2;
        gc.strokeRect(labelW + pad, y, w, h);
        gc.strokeRect(labelW + pad * 2 + w, y, w, h);
      }
      return {
        dsSheet: await makeSheet(dsT),
        gbaSheet: await makeSheet(gbaT),
        compare: cmp.toDataURL('image/png').split(',')[1],
      };
    }, { w: args.width, h: args.height, angles, dsT: dsTransparent, gbaT: gbaTransparent, dsS: dsStudio, gbaS: gbaStudio });

    const outFiles = [
      [join(args.outDir, `${stem}_ds_3px.png`), dsTransparent[0].split(',')[1]],
      [join(args.outDir, `${stem}_gba_5px.png`), gbaTransparent[0].split(',')[1]],
      [join(args.outDir, `${stem}_ds_3px_sheet.png`), stitched.dsSheet],
      [join(args.outDir, `${stem}_gba_5px_sheet.png`), stitched.gbaSheet],
      [join(args.outDir, `${stem}_compare.png`), stitched.compare],
    ];
    for (const [p, b64] of outFiles) {
      writeFileSync(p, Buffer.from(b64, 'base64'));
      console.log(`  wrote ${p}`);
    }

    if (args.makePackage) {
      const p3 = writeViewerPackage(file, stem, args.outDir, 3, args);
      const p5 = writeViewerPackage(file, stem, args.outDir, 5, args);
      console.log(`  wrote package ${p3}`);
      console.log(`  wrote package ${p5}`);
    }
  }

  if (errors.length) {
    console.warn(`Console errors (${errors.length}):`, errors.slice(0, 10));
  }
  await ctx.close();
} finally {
  await browser.close();
  await server.close();
}
