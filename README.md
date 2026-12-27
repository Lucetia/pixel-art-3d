# 3D &rarr; Retro Pixel-Art Converter (`DS 3px` &amp; `GBA 5px`)

Deterministic, zero-AI converter that keeps your **smooth sculpted 3D geometry** (no Roblox/Minecraft voxelization) and renders any `.glb`, `.gltf`, `.obj`, or `overlay3d` `{ figure, pillar }` statue `.json` into:

- **DS / HD-2D Pixelated (`3px`)**
- **GBA Sprite-Scale Pixelated (`5px`)**

Both styles use cel-shading + welded-normal `BackSide` ink outlines + a crisp `NearestFilter` low-resolution `WebGLRenderTarget` pass.

## Option 1: Drag-and-Drop Web App

From `g:\ClaudeEducationFiles\firered\tools\pixel-art-3d`:

```powershell
npm install
npm run dev
```

Open the local Vite URL, then drag in any `.glb`, `.gltf`, `.obj`, or statue `.json`:
- **Split (`3|5`)** shows `DS / HD-2D (3px)` and `GBA Sprite-Scale (5px)` side-by-side in sync.
- Tune **Shading Style** (`Cel 3-Band` / `Cel 2-Band` / `Original`), **Outline width & color**, and **Background** (`Studio` / `Transparent` / `Light`).
- Export transparent hero PNGs, 4-direction sprite sheets, or a labeled comparison PNG in one click.

## Option 2: CLI Batch Converter

Automatically falls back to `overlay3d/node_modules` if you haven't run `npm install` here yet:

```powershell
# Single model -> 5 PNG outputs (3px, 5px, 3px sheet, 5px sheet, compare)
node g:\ClaudeEducationFiles\firered\tools\pixel-art-3d\cli\convert.mjs g:\ClaudeEducationFiles\firered\overlay3d\public\models\charizard.glb --out g:\ClaudeEducationFiles\firered\tools\gltf\out\pixel-art-test

# Overlay3D statue JSON
node g:\ClaudeEducationFiles\firered\tools\pixel-art-3d\cli\convert.mjs g:\ClaudeEducationFiles\firered\overlay3d\src\models\gym_statue_rhydon.json --out g:\ClaudeEducationFiles\firered\tools\gltf\out\pixel-art-test

# Whole folder of models, 8-angle turntable + standalone Three.js viewer packages
node g:\ClaudeEducationFiles\firered\tools\pixel-art-3d\cli\convert.mjs path\to\models --out path\to\out --angles 8 --package
```

### Flags
- `--out <dir>` — output directory (default `tools/gltf/out/pixel-art-out`)
- `--angles <1|4|8>` — `1` (Hero 3/4), `4` (Hero 3/4, Front, Side, Back — default), or `8` (45° turntable)
- `--style <cel3|cel2|original>` — cel-shading mode (default `cel3`)
- `--outline <number>` — ink outline width (default `0.012`, `0` disables)
- `--outline-color <hex>` — ink outline color (default `#3a384e`)
- `--size <WxH>` — output frame size (default `640x480`)
- `--package` — also emits standalone `<stem>-ds-hd2d` and `<stem>-gba-sprite` Three.js viewer folders

## Host on GitHub Pages

This folder is ready to push as its own standalone GitHub repo:
- `vite.config.js` sets `base: './'` so assets resolve cleanly under `https://<username>.github.io/<repo>/`.
- `src/engine.js` loads Draco decoders from `./draco/`.
- `.github/workflows/pages.yml` automatically builds `dist/` and deploys it to GitHub Pages on every push to `main`.

In your GitHub repo settings, set **Settings → Pages → Source** to **GitHub Actions**.
