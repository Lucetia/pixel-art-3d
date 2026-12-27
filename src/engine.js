import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';

export const RHYDON_STATUE_INK = {
  figure: {
    lit: [0xa4a49b, 0xdee7e7, 0x52526b, 0x52526b, 0xb5b5a5, 0xc4c4bc, 0x787886],
    dim: [0x787886, 0xb5b5a5, 0x52526b, 0x52526b, 0x8c8c96, 0xb5b5a5, 0x6a6a7c],
  },
  pillar: {
    lit: [0x7b7b7b, 0xc4a442, 0x52526b, 0x52526b, 0xe0c864, 0xb5b5a5, 0x62627a],
    dim: [0x62627a, 0x9c8030, 0x52526b, 0x52526b, 0xb89c44, 0x9a9a96, 0x52526b],
  },
};

const STATUE_LIGHT = new THREE.Vector3(-0.2, 0.75, 0.6).normalize();
const STATUE_GRAIN = [1, 0.5, 1, 0, 0, 0.7, 1];
const STATUE_LINE = 0.012;
const mirroredCache = new WeakMap();
const rampCache = new Map();

export function mirrorStatuePart(part) {
  let cached = mirroredCache.get(part);
  if (cached) return cached;
  const pos = part.pos.slice();
  const nrm = part.nrm.slice();
  for (let i = 0; i < pos.length; i += 3) {
    pos[i] = -pos[i];
    nrm[i] = -nrm[i];
  }
  const tri = part.tri.slice();
  for (let t = 0; t < tri.length; t += 3) {
    const tmp = tri[t + 1];
    tri[t + 1] = tri[t + 2];
    tri[t + 2] = tmp;
  }
  cached = { pos, tri, role: part.role, hull: part.hull, nrm };
  mirroredCache.set(part, cached);
  return cached;
}

function applyStoneGrit(mat, texel) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTexel = { value: texel };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float grain;\nvarying float vGrain;\nvarying vec3 vStone;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGrain = grain;\nvStone = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTexel;\nvarying float vGrain;\nvarying vec3 vStone;')
      .replace(
        '#include <color_fragment>',
        [
          '#include <color_fragment>',
          'vec3 cell = floor(vStone / uTexel + 0.001);',
          'float gh = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
          'vec3 blob = floor(vStone / (uTexel * 2.0) + 0.001);',
          'float bh = fract(sin(dot(blob, vec3(39.346, 11.135, 83.155))) * 24634.6345);',
          'float lh = fract(sin((cell.x + cell.y - cell.z) * 17.13 + floor((cell.x - cell.z) / 4.0) * 3.71) * 9187.31);',
          'vec3 fine = floor(vStone / (uTexel * 0.45) + 0.001);',
          'float fh = fract(sin(dot(fine, vec3(73.156, 41.891, 19.373))) * 31415.9265);',
          'float mottle = bh > 0.72 ? 1.06 : bh < 0.28 ? 0.93 : 1.0;',
          'float grainStep = gh > 0.82 ? 1.10 : gh > 0.62 ? 1.04 : gh < 0.14 ? 0.85 : gh < 0.34 ? 0.93 : 1.0;',
          'float gf = mottle * grainStep;',
          'if (fh < 0.085) gf *= 0.76;',
          'else if (fh > 0.955) gf *= 1.08;',
          'if (lh > 0.92 && gh > 0.35) gf *= 0.88;',
          'diffuseColor.rgb *= mix(1.0, gf, vGrain);',
        ].join('\n'),
      );
  };
}

function buildStatuePartMeshes(part, ink, offset, size, shade, texels, lineWidth) {
  const P = part.pos;
  const world = (i) =>
    new THREE.Vector3(
      P[i * 3] * size.x + offset.x,
      P[i * 3 + 1] * size.y + offset.y,
      P[i * 3 + 2] * size.z + offset.z,
    );

  const litColors = ink.lit.map((c) => new THREE.Color(c));
  const dimColors = ink.dim.map((c) => new THREE.Color(c));
  const pos = [];
  const col = [];
  const grain = [];
  const hullIdx = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let t = 0; t < part.tri.length / 3; t++) {
    const a = part.tri[t * 3];
    const b = part.tri[t * 3 + 1];
    const c = part.tri[t * 3 + 2];
    const pa = world(a);
    const pb = world(b);
    const pc = world(c);
    const n = e1.subVectors(pb, pa).cross(e2.subVectors(pc, pa)).normalize();
    const role = part.role[t];
    const palette = n.dot(STATUE_LIGHT) > -0.12 ? litColors : dimColors;
    const tone = palette[role];
    const g = STATUE_GRAIN[role] ?? 0;
    for (const p of [pa, pb, pc]) {
      pos.push(p.x, p.y, p.z);
      col.push(tone.r, tone.g, tone.b);
      grain.push(g);
    }
    if (part.hull[t]) hullIdx.push(a, b, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('grain', new THREE.Float32BufferAttribute(grain, 1));
  geo.computeBoundingSphere();

  const bodyMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(shade, shade, shade),
  });
  applyStoneGrit(bodyMat, size.x / texels);
  const body = new THREE.Mesh(geo, bodyMat);

  const shell = [];
  const nv = new THREE.Vector3();
  for (let i = 0; i < P.length / 3; i++) {
    const p = world(i);
    nv.set(part.nrm[i * 3] / size.x, part.nrm[i * 3 + 1] / size.y, part.nrm[i * 3 + 2] / size.z).normalize();
    shell.push(p.x + nv.x * lineWidth, p.y + nv.y * lineWidth, p.z + nv.z * lineWidth);
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(shell, 3));
  hg.setIndex(hullIdx);
  hg.computeBoundingSphere();
  const outlineColor = new THREE.Color(ink.lit[3]).multiplyScalar(shade);
  const outline = new THREE.Mesh(
    hg,
    new THREE.MeshBasicMaterial({ color: outlineColor, side: THREE.BackSide }),
  );
  outline.userData.isStatueOutline = true;

  return [body, outline];
}

export function buildStatueFromJson(modelData, options = {}) {
  const {
    facing = 'left',
    shade = 1.0,
    pillarWidth = 0.72,
    pillarHeight = 0.78,
    lineWidth = STATUE_LINE,
  } = options;

  const figHeight = pillarWidth * 1.075;
  const figPart = facing === 'right' ? mirrorStatuePart(modelData.figure) : modelData.figure;

  const group = new THREE.Group();
  group.name = `statue_${facing}`;
  group.userData.isPreStyledStatue = true;
  group.add(
    ...buildStatuePartMeshes(
      modelData.pillar,
      RHYDON_STATUE_INK.pillar,
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(pillarWidth, pillarHeight, pillarWidth),
      shade,
      24,
      lineWidth,
    ),
    ...buildStatuePartMeshes(
      figPart,
      RHYDON_STATUE_INK.figure,
      new THREE.Vector3(0, pillarHeight, 0),
      new THREE.Vector3(figHeight, figHeight, figHeight),
      shade,
      28,
      lineWidth,
    ),
  );
  return group;
}

/**
 * Loads a .glb, .gltf, .obj, or overlay3d statue .json buffer into a Three.js object.
 */
export async function loadModelFromBuffer(arrayBuffer, filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  if (ext === 'json') {
    const text = new TextDecoder().decode(arrayBuffer);
    const data = JSON.parse(text);
    if (data && data.figure && data.pillar) {
      return { root: buildStatueFromJson(data), kind: 'statue-json', rawData: data };
    }
    throw new Error('JSON model must contain { figure, pillar } statue geometry.');
  }
  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath('./draco/');
    loader.setDRACOLoader(draco);
    try {
      const gltf = await new Promise((resolve, reject) => {
        loader.parse(arrayBuffer, '', resolve, reject);
      });
      return { root: gltf.scene, kind: ext, rawData: null };
    } finally {
      draco.dispose();
    }
  }
  if (ext === 'obj') {
    const text = new TextDecoder().decode(arrayBuffer);
    const loader = new OBJLoader();
    return { root: loader.parse(text), kind: 'obj', rawData: null };
  }
  throw new Error(`Unsupported file extension ".${ext}". Use .glb, .gltf, .obj, or statue .json.`);
}

/**
 * Centers a loaded model on X/Z, rests its bottom on y=0, and scales it to targetHeight
 * (leaves pre-styled overlay3d statue JSONs at native scale 1.0).
 */
export function normalizeModel(root, targetHeight = 1.55) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) {
    return { root, size: new THREE.Vector3(1, 1, 1), center: new THREE.Vector3(0, 0.5, 0) };
  }
  const rawSize = box.getSize(new THREE.Vector3());
  if (!root.userData.isPreStyledStatue) {
    const denom = Math.max(rawSize.y, rawSize.x * 0.75, rawSize.z * 0.75, 1e-4);
    const s = targetHeight / denom;
    root.scale.multiplyScalar(s);
    root.updateMatrixWorld(true);
  }
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  root.position.x -= scaledCenter.x;
  root.position.z -= scaledCenter.z;
  root.position.y -= scaledBox.min.y;
  root.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(root);
  return {
    root,
    size: finalBox.getSize(new THREE.Vector3()),
    center: finalBox.getCenter(new THREE.Vector3()),
  };
}

/**
 * Welds vertex normals by quantized position so BackSide outline extrusion never splits
 * along hard edges or UV seams.
 */
export function computeWeldedSmoothNormals(geometry) {
  if (!geometry.attributes.normal) {
    geometry.computeVertexNormals();
  }
  const pos = geometry.attributes.position;
  const nrm = geometry.attributes.normal;
  const count = pos.count;
  const accum = new Map();

  for (let i = 0; i < count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    let v = accum.get(key);
    if (!v) {
      v = [0, 0, 0];
      accum.set(key, v);
    }
    v[0] += nrm.getX(i);
    v[1] += nrm.getY(i);
    v[2] += nrm.getZ(i);
  }

  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    const v = accum.get(key);
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    out[i * 3] = v[0] / len;
    out[i * 3 + 1] = v[1] / len;
    out[i * 3 + 2] = v[2] / len;
  }
  return out;
}

export function makeToonRamp(bands) {
  if (rampCache.has(bands)) return rampCache.get(bands);
  const vals = bands <= 2 ? [115, 255] : [95, 185, 255];
  const data = new Uint8Array(vals.length * 4);
  for (let i = 0; i < vals.length; i++) {
    const v = vals[i];
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, vals.length, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  rampCache.set(bands, tex);
  return tex;
}

function setNearestMaps(mat) {
  const keys = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'];
  for (const key of keys) {
    const tex = mat[key];
    if (tex && tex.isTexture) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.needsUpdate = true;
    }
  }
}

function makeOutlineMaterial(outlineColor, extrudeAmount) {
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(outlineColor),
    side: THREE.BackSide,
  });
  mat.customProgramCacheKey = () => 'auto-outline-smooth-nrm';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = { value: extrudeAmount };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 smoothNormal;\nuniform float uOutline;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += smoothNormal * uOutline;');
  };
  return mat;
}

function convertToToon(origMat, bands) {
  setNearestMaps(origMat);
  const toon = new THREE.MeshToonMaterial({
    color: origMat.color ? origMat.color.clone() : new THREE.Color(0xffffff),
    map: origMat.map || null,
    emissive: origMat.emissive ? origMat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: origMat.emissiveMap || null,
    emissiveIntensity: origMat.emissiveIntensity ?? 1,
    vertexColors: Boolean(origMat.vertexColors),
    transparent: Boolean(origMat.transparent),
    opacity: origMat.opacity ?? 1,
    alphaTest: origMat.alphaTest ?? 0,
    side: origMat.side ?? THREE.FrontSide,
    depthWrite: origMat.depthWrite ?? true,
    gradientMap: makeToonRamp(bands),
  });
  if (origMat.name) toon.name = origMat.name;
  return toon;
}

/**
 * Applies lossless retro cel shading + crisp welded-normal BackSide ink outlines.
 */
export function applyRetroStyle(root, options = {}) {
  const {
    style = 'cel3',
    outlineWidth = 0.012,
    outlineColor = '#3a384e',
  } = options;

  // Remove previously attached auto-outlines
  const stale = [];
  root.traverse((obj) => {
    if (obj.userData?.isAutoOutline) stale.push(obj);
  });
  for (const obj of stale) {
    obj.geometry?.dispose?.();
    if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
    else obj.material?.dispose?.();
    obj.parent?.remove(obj);
  }

  // Pre-styled overlay3d statues keep their bespoke vertex-colored grit materials
  if (root.userData.isPreStyledStatue) {
    root.traverse((obj) => {
      if (obj.userData?.isStatueOutline && obj.isMesh) {
        obj.visible = outlineWidth > 0;
        obj.material.color.set(outlineColor);
      }
    });
    return;
  }

  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((obj) => {
    if (obj.isMesh && !obj.userData?.isAutoOutline && obj.geometry?.attributes?.position) {
      meshes.push(obj);
    }
  });

  const tmpScale = new THREE.Vector3();
  const hasTransparency = (mat) => {
    const list = Array.isArray(mat) ? mat : [mat];
    return list.some((m) => m && m.transparent && (m.opacity ?? 1) < 0.99);
  };

  for (const mesh of meshes) {
    if (!mesh.userData.origMaterial) {
      mesh.userData.origMaterial = mesh.material;
    }
    const orig = mesh.userData.origMaterial;

    if (style === 'original') {
      mesh.material = orig;
      if (Array.isArray(orig)) orig.forEach((m) => m && setNearestMaps(m));
      else if (orig) setNearestMaps(orig);
    } else {
      const bands = style === 'cel2' ? 2 : 3;
      if (Array.isArray(orig)) {
        mesh.material = orig.map((m) => (m ? convertToToon(m, bands) : m));
      } else if (orig) {
        mesh.material = convertToToon(orig, bands);
      }
    }

    if (outlineWidth > 0 && !hasTransparency(orig)) {
      if (!mesh.geometry.attributes.smoothNormal) {
        const smoothNormals = computeWeldedSmoothNormals(mesh.geometry);
        mesh.geometry.setAttribute('smoothNormal', new THREE.BufferAttribute(smoothNormals, 3));
      }
      mesh.getWorldScale(tmpScale);
      const avgScale = Math.max((Math.abs(tmpScale.x) + Math.abs(tmpScale.y) + Math.abs(tmpScale.z)) / 3, 1e-4);
      const extrudeAmount = outlineWidth / avgScale;
      const outlineMat = makeOutlineMaterial(outlineColor, extrudeAmount);

      let outlineMesh;
      if (mesh.isSkinnedMesh) {
        outlineMesh = new THREE.SkinnedMesh(mesh.geometry, outlineMat);
        outlineMesh.position.copy(mesh.position);
        outlineMesh.quaternion.copy(mesh.quaternion);
        outlineMesh.scale.copy(mesh.scale);
        outlineMesh.bind(mesh.skeleton, mesh.bindMatrix);
        outlineMesh.frustumCulled = false;
        outlineMesh.userData.isAutoOutline = true;
        mesh.parent?.add(outlineMesh);
      } else {
        outlineMesh = new THREE.Mesh(mesh.geometry, outlineMat);
        outlineMesh.frustumCulled = false;
        outlineMesh.userData.isAutoOutline = true;
        mesh.add(outlineMesh);
      }
    }
  }
}

/**
 * Low-resolution nearest-neighbor render pass preserving smooth geometry silhouettes
 * while snapping edges, shading, and outlines onto a crisp pixel grid.
 */
export function createPixelatedPass(renderer, options = {}) {
  let pixelSize = Math.max(1, Math.round(options.pixelSize ?? 3));
  const rt = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.colorSpace = THREE.NoColorSpace;

  const quadScene = new THREE.Scene();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadMat = new THREE.MeshBasicMaterial({
    map: rt.texture,
    toneMapped: false,
    transparent: true,
    blending: THREE.NoBlending,
  });
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const quad = new THREE.Mesh(quadGeo, quadMat);
  quadScene.add(quad);

  function setRTSize(w, h) {
    const rw = Math.max(1, Math.floor(w / pixelSize));
    const rh = Math.max(1, Math.floor(h / pixelSize));
    if (rt.width !== rw || rt.height !== rh) {
      rt.setSize(rw, rh);
    }
  }

  return {
    get pixelSize() {
      return pixelSize;
    },
    setPixelSize(next) {
      pixelSize = Math.max(1, Math.round(next));
    },
    renderToViewport(scene, camera, vx, vy, vw, vh, opts = {}) {
      const { transparent = false, clearColor = 0x1e2330, clearScreen = false } = opts;
      setRTSize(vw, vh);

      const prevBg = scene.background;
      const prevAspect = camera.aspect;
      camera.aspect = vw / Math.max(vh, 1);
      camera.updateProjectionMatrix();

      renderer.setScissorTest(false);
      renderer.setRenderTarget(rt);
      if (transparent) {
        scene.background = null;
        renderer.setClearColor(0x000000, 0);
      } else {
        scene.background = new THREE.Color(clearColor);
        renderer.setClearColor(clearColor, 1);
      }
      renderer.clear(true, true, false);
      renderer.render(scene, camera);

      renderer.setRenderTarget(null);
      scene.background = prevBg;

      if (clearScreen) {
        renderer.setClearColor(0x000000, transparent ? 0 : 1);
        renderer.clear(true, true, false);
      }

      renderer.setViewport(vx, vy, vw, vh);
      renderer.setScissor(vx, vy, vw, vh);
      renderer.setScissorTest(true);
      renderer.render(quadScene, quadCam);
      renderer.setScissorTest(false);

      camera.aspect = prevAspect;
      camera.updateProjectionMatrix();
    },
    dispose() {
      rt.dispose();
      quadGeo.dispose();
      quadMat.dispose();
    },
  };
}
