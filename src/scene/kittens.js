import * as THREE from 'three';
import { getKittenBaseMeshes } from '../data/kitten-meshes.js';

// ============================================================================
//  Melody Bunny v2 — ZBrush-Smooth 3D Sculpted Twin Kittens (Mochi & Luna)
//  Pre-Baked SDF Meshes (scripts/bake-kitten-meshes.mjs) + Newton Projection
//  + Analytic SDF Normals + Baked SDF AO + Velvet Fur / Ear-SSS Shader
//  + Dual-Layer Pixar Jewel Eyes + Articulated GPU Paws + Heart-Arc Tails
// ============================================================================

const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3C = new THREE.Vector3();
const _v3D = new THREE.Vector3();
const _v3E = new THREE.Vector3();
const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();
const _eulA = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4A = new THREE.Matrix4();
const _colA = new THREE.Color();
const _colB = new THREE.Color();

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

function damp(current, target, lambda, dt) {
  return lerp(current, target, 1.0 - Math.exp(-lambda * dt));
}

// ---------------------------------------------------------------------------
//  Analytic 3D SDF Primitives (kept for inner-ear & front-paw vertex painting)
// ---------------------------------------------------------------------------

function sdCapsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / baDot, 0.0, 1.0);
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

function sdRoundCone(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1.0 / l2;

  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const y = pax * bax + pay * bay + paz * baz;
  const z = y - l2;
  const dx = pax * l2 - bax * y;
  const dy = pay * l2 - bay * y;
  const dz = paz * l2 - baz * y;
  const x2 = dx * dx + dy * dy + dz * dz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;

  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

// ---------------------------------------------------------------------------
//  Kitten Visual Presets (Mochi & Luna)
//  Note: THREE.Color converts sRGB hex -> linear automatically in Three r188!
// ---------------------------------------------------------------------------

const KITTEN_PRESETS = {
  mochi: {
    id: 'mochi',
    side: 'left',
    coatBase: new THREE.Color(0xffe6cc),       // Warm toasted milk-tea cream
    coatWarmTip: new THREE.Color(0xde8248),    // Rich apricot-peach ear tips, tail tip & tabby wisps
    coatBib: new THREE.Color(0xfff7ec),        // Creamy ivory muzzle, belly & chest bib
    innerEar: new THREE.Color(0xf49894),       // Warm rosy-peach inner ear hollow
    creviceTint: new THREE.Color(0xc47e60),    // Plush warm caramel-rose AO bounce
    sssColor: new THREE.Color(0xff7963),       // Translucent peach-rose ear SSS
    eyelidColor: new THREE.Color(0xf5dac0),    // Matches Mochi's face fur around sockets
    irisTop: new THREE.Color(0x4a1d08),        // Deep roasted chestnut top
    irisMid: new THREE.Color(0xd97d1c),        // Luminous warm honey-amber
    irisCrescent: new THREE.Color(0xffe88c),   // Sunlit Shinkai golden bottom crescent
    limbalColor: new THREE.Color(0x21110b),    // Crisp dark espresso limbal ring
    noseColor: 0xe6828d,
    toeBeanColor: 0xef949e,
    blushCss: 'rgba(255, 128, 114, 1)',
    collarColor: 0xb6463b,                     // Persimmon-terracotta silk velvet
    collarTrim: 0xe3ba66,                      // Antique brass gold piping
    earTipX: 0.385,
    earTipY: 0.615,
    earR1: 0.185,
    earR2: 0.064,
    headScale: 0.78,
    bodyScale: 0.78,
    tailSide: -1,
  },
  luna: {
    id: 'luna',
    side: 'right',
    coatBase: new THREE.Color(0xeaf0ff),       // Moonlight snow-ivory
    coatWarmTip: new THREE.Color(0x8c7ec8),    // Soft twilight lavender-plum ear tips & tail dip
    coatBib: new THREE.Color(0xf8faff),        // Luminous snow-pearl chest & muzzle
    innerEar: new THREE.Color(0xeda4be),       // Soft rose-blossom inner ear hollow
    creviceTint: new THREE.Color(0x8486bc),    // Soft twilight-periwinkle AO bounce
    sssColor: new THREE.Color(0xf088b8),       // Translucent rose-lavender ear SSS
    eyelidColor: new THREE.Color(0xdde4f7),    // Matches Luna's face fur around sockets
    irisTop: new THREE.Color(0x181754),        // Deep midnight indigo top
    irisMid: new THREE.Color(0x566be8),        // Starlight sapphire-violet
    irisCrescent: new THREE.Color(0x98eeff),   // Shinkai lunar-aqua bottom crescent
    limbalColor: new THREE.Color(0x12132e),    // Crisp obsidian-indigo limbal ring
    noseColor: 0xd987a6,
    toeBeanColor: 0xec98b6,
    blushCss: 'rgba(238, 134, 192, 1)',
    collarColor: 0x433b7a,                     // Twilight indigo-plum silk velvet
    collarTrim: 0x78d4fa,                      // Pale ice-blue / lunar-aqua glint
    earTipX: 0.375,
    earTipY: 0.645,
    earR1: 0.178,
    earR2: 0.056,
    headScale: 0.76,
    bodyScale: 0.76,
    tailSide: 1,
  },
};

// ---------------------------------------------------------------------------
//  Inner-Ear SDF Helper (for seamless inner-ear vertex painting & SSS mask)
//  Full head & body meshes are pre-baked offline in scripts/bake-kitten-meshes.mjs
// ---------------------------------------------------------------------------

function makeInnerEarSDF(preset) {
  const ex = preset.earTipX;
  const ey = preset.earTipY;

  return function innerEarSDF(ax, y, z) {
    return sdRoundCone(
      ax, y, z,
      0.24, 0.31, 0.132,
      ex - 0.025, ey - 0.068, 0.112,
      0.096, 0.026,
    );
  };
}

// ---------------------------------------------------------------------------
//  Per-Kitten Local-Space Coat Painting + Ear-SSS + Paw/Ear Skin Weights
// ---------------------------------------------------------------------------

function paintPolishedSDFMesh(baseMesh, paintVertex) {
  const { vCount, positions, normals, indices, aAO } = baseMesh;
  const colors = new Float32Array(vCount * 3);
  const aEarSSS = new Float32Array(vCount);
  const aPawWeights = new Float32Array(vCount * 2);
  const aEarWeights = new Float32Array(vCount * 2);
  const paintOut = { r: 1, g: 1, b: 1, earSSS: 0, pawL: 0, pawR: 0, earL: 0, earR: 0 };

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    paintVertex(
      positions[i3],
      positions[i3 + 1],
      positions[i3 + 2],
      normals[i3],
      normals[i3 + 1],
      normals[i3 + 2],
      aAO[i],
      paintOut,
    );
    colors[i3] = clamp(paintOut.r, 0.02, 0.85);
    colors[i3 + 1] = clamp(paintOut.g, 0.02, 0.85);
    colors[i3 + 2] = clamp(paintOut.b, 0.02, 0.85);
    aEarSSS[i] = clamp(paintOut.earSSS, 0.0, 1.0);
    aPawWeights[i * 2] = clamp(paintOut.pawL, 0.0, 1.0);
    aPawWeights[i * 2 + 1] = clamp(paintOut.pawR, 0.0, 1.0);
    aEarWeights[i * 2] = clamp(paintOut.earL, 0.0, 1.0);
    aEarWeights[i * 2 + 1] = clamp(paintOut.earR, 0.0, 1.0);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(new indices.constructor(indices), 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aAO', new THREE.BufferAttribute(new Float32Array(aAO), 1));
  geometry.setAttribute('aEarSSS', new THREE.BufferAttribute(aEarSSS, 1));
  geometry.setAttribute('aPawWeights', new THREE.BufferAttribute(aPawWeights, 2));
  geometry.setAttribute('aEarWeights', new THREE.BufferAttribute(aEarWeights, 2));
  geometry.computeBoundingSphere();

  return geometry;
}

function makeHeadPainter(preset, innerEarSDF) {
  const base = preset.coatBase;
  const tip = preset.coatWarmTip;
  const bib = preset.coatBib;
  const earPink = preset.innerEar;
  const crevice = preset.creviceTint;
  const isMochi = preset.id === 'mochi';

  return function paintHead(px, py, pz, nx, ny, nz, ao, out) {
    const ax = Math.abs(px);
    let r = base.r;
    let g = base.g;
    let b = base.b;

    // 1. Ear tip ombre tint (warm apricot for Mochi, twilight lavender-plum for Luna)
    const earRegion = smoothstep(0.24, 0.54, py) * smoothstep(0.14, 0.29, ax);
    const earTipMask = smoothstep(0.35, 0.61, py) * smoothstep(0.16, 0.30, ax);
    if (earTipMask > 0.001) {
      const t = earTipMask * 0.88;
      r = lerp(r, tip.r, t);
      g = lerp(g, tip.g, t);
      b = lerp(b, tip.b, t);
    }

    // 2. Concave pink inner-ear hollow painting + strong SSS mask
    const dInner = innerEarSDF(ax, py, pz);
    const innerMask =
      smoothstep(0.056, 0.004, dInner) *
      smoothstep(0.25, 0.33, py) *
      smoothstep(0.01, 0.08, pz);
    if (innerMask > 0.001) {
      const t = innerMask * 0.94;
      r = lerp(r, earPink.r, t);
      g = lerp(g, earPink.g, t);
      b = lerp(b, earPink.b, t);
    }

    // Subtle rosy-peach / lavender-rose ear-back blush near thin ear cartilage for 180° rear charm
    const earBackMask = earRegion * smoothstep(0.05, -0.08, pz) * smoothstep(0.28, 0.52, py);
    if (earBackMask > 0.001) {
      r = lerp(r, earPink.r, earBackMask * 0.16);
      g = lerp(g, earPink.g, earBackMask * 0.16);
      b = lerp(b, earPink.b, earBackMask * 0.16);
    }

    // 3. Soft signature coat pigmentation (zero UV seams across all 360°!)
    if (isMochi) {
      // Mochi: soft toasted-apricot crown cap + 3 delicate forehead tabby wisps + soft rear-crown warmth
      const crownWash = smoothstep(0.14, 0.36, py) * smoothstep(0.45, 0.14, ax);
      r = lerp(r, tip.r, crownWash * 0.22);
      g = lerp(g, tip.g, crownWash * 0.22);
      b = lerp(b, tip.b, crownWash * 0.22);

      const rearCrown = smoothstep(-0.04, -0.36, pz) * smoothstep(-0.18, 0.26, py) * smoothstep(0.48, 0.12, ax);
      r = lerp(r, tip.r, rearCrown * 0.16);
      g = lerp(g, tip.g, rearCrown * 0.16);
      b = lerp(b, tip.b, rearCrown * 0.16);

      const tabbyArea = smoothstep(0.11, 0.23, py) * smoothstep(0.42, 0.28, py) * smoothstep(0.18, 0.38, pz);
      const centerWisp = Math.exp(-((px / 0.042) ** 2)) * 0.82;
      const sideWisps = Math.exp(-(((ax - 0.112) / 0.036) ** 2)) * 0.68 * smoothstep(0.12, 0.22, py);
      const tabby = clamp((centerWisp + sideWisps) * tabbyArea, 0.0, 0.85);
      if (tabby > 0.001) {
        r = lerp(r, tip.r, tabby * 0.72);
        g = lerp(g, tip.g, tabby * 0.72);
        b = lerp(b, tip.b, tabby * 0.72);
      }

      // Warm rosy cheek undertone
      const cheekWarm = Math.exp(-(((ax - 0.33) / 0.16) ** 2 + ((py + 0.10) / 0.12) ** 2 + ((pz - 0.24) / 0.18) ** 2));
      r = lerp(r, earPink.r, cheekWarm * 0.22);
      g = lerp(g, earPink.g, cheekWarm * 0.22);
      b = lerp(b, earPink.b, cheekWarm * 0.22);
    } else {
      // Luna: delicate moonlight-lavender crown veil sweeping softly over rear occiput
      const crownMist = smoothstep(0.12, 0.42, py) * smoothstep(0.16, -0.35, pz);
      r = lerp(r, tip.r, crownMist * 0.24);
      g = lerp(g, tip.g, crownMist * 0.24);
      b = lerp(b, tip.b, crownMist * 0.24);
    }

    // 4. Soft ivory/pearl muzzle & chin brighten so :3 smile pops crisply
    const muzzleMask = smoothstep(0.30, 0.46, pz) * smoothstep(-0.04, -0.16, py) * smoothstep(0.25, 0.09, ax);
    r = lerp(r, bib.r, muzzleMask * 0.52);
    g = lerp(g, bib.g, muzzleMask * 0.52);
    b = lerp(b, bib.b, muzzleMask * 0.52);

    // 5. Warm plush AO crevice shading (keeps crevices saturated & Pixar-plush, never muddy gray)
    const aoTint = smoothstep(0.24, 0.92, ao);
    r = lerp(r * crevice.r * 1.12, r, aoTint);
    g = lerp(g * crevice.g * 1.12, g, aoTint);
    b = lerp(b * crevice.b * 1.12, b, aoTint);

    // Linear headroom safety <= 0.85
    out.r = r * 0.85;
    out.g = g * 0.85;
    out.b = b * 0.85;

    // Translucent ear SSS mask (strong on inner ear dish, thin ear tips, AND ear backs for 360° backlit glow!)
    const cheekSSS = smoothstep(0.26, 0.45, ax) * smoothstep(0.05, -0.16, py) * 0.20;
    const earBackThinSSS = earBackMask * 0.42;
    out.earSSS = clamp(innerMask * 0.95 + earRegion * 0.68 + earBackThinSSS + cheekSSS, 0.0, 1.0);
    out.pawL = 0.0;
    out.pawR = 0.0;

    // Independent sculpted ear-tip flex weights (smooth zero at skull seam -> zero distortion!)
    const earFlex = smoothstep(0.275, 0.565, py) * smoothstep(0.155, 0.295, ax);
    out.earL = px < 0.0 ? earFlex : 0.0;
    out.earR = px > 0.0 ? earFlex : 0.0;
  };
}

function makeBodyPainter(preset) {
  const base = preset.coatBase;
  const tip = preset.coatWarmTip;
  const bib = preset.coatBib;
  const crevice = preset.creviceTint;

  return function paintBody(px, py, pz, nx, ny, nz, ao, out) {
    const ax = Math.abs(px);
    let r = base.r;
    let g = base.g;
    let b = base.b;

    // 1. Plush ivory / pearl chest bib & belly front
    const bibMask =
      smoothstep(0.08, 0.28, pz) *
      smoothstep(0.27, 0.11, ax) *
      smoothstep(-0.34, 0.16, py);
    r = lerp(r, bib.r, bibMask * 0.78);
    g = lerp(g, bib.g, bibMask * 0.78);
    b = lerp(b, bib.b, bibMask * 0.78);

    // 2. Warm plush back/saddle & sculpted haunch shading (rich 360° figurine charm from directly behind!)
    const backSaddle =
      smoothstep(0.04, -0.26, pz) *
      smoothstep(-0.30, 0.24, py) *
      smoothstep(0.46, 0.08, ax);
    r = lerp(r, tip.r, backSaddle * 0.36);
    g = lerp(g, tip.g, backSaddle * 0.36);
    b = lerp(b, tip.b, backSaddle * 0.36);

    // Subtle soft haunch contour cream highlight for sculpted pear-shaped rear silhouette
    const haunchSoft =
      smoothstep(0.16, 0.38, ax) *
      smoothstep(-0.08, -0.32, py) *
      smoothstep(0.08, -0.18, pz);
    r = lerp(r, bib.r, haunchSoft * 0.14);
    g = lerp(g, bib.g, haunchSoft * 0.14);
    b = lerp(b, bib.b, haunchSoft * 0.14);

    // 3. Cute dipped white mittens on front paw tips
    const pawTipMask =
      smoothstep(0.26, 0.41, pz) *
      smoothstep(-0.29, -0.43, py) *
      smoothstep(0.04, 0.14, ax);
    r = lerp(r, bib.r, pawTipMask * 0.65);
    g = lerp(g, bib.g, pawTipMask * 0.65);
    b = lerp(b, bib.b, pawTipMask * 0.65);

    // 4. Warm plush AO crevice shading
    const aoTint = smoothstep(0.24, 0.92, ao);
    r = lerp(r * crevice.r * 1.12, r, aoTint);
    g = lerp(g * crevice.g * 1.12, g, aoTint);
    b = lerp(b * crevice.b * 1.12, b, aoTint);

    out.r = r * 0.85;
    out.g = g * 0.85;
    out.b = b * 0.85;
    out.earSSS = pawTipMask * 0.16;

    // 5. Smooth GPU front-paw articulation weights using crisp sculpted leg+paw capsule (entire paw lifts cleanly!)
    const dLeg = sdCapsule(ax, py, pz, 0.15, 0.03, 0.215, 0.148, -0.405, 0.345, 0.118);
    const legMask =
      smoothstep(0.068, -0.014, dLeg) *
      smoothstep(0.11, -0.05, py) *
      smoothstep(0.12, 0.21, pz);
    const leftSide = smoothstep(0.01, 0.068, -px);
    const rightSide = smoothstep(0.01, 0.068, px);
    out.pawL = legMask * leftSide;
    out.pawR = legMask * rightSide;
    out.earL = 0.0;
    out.earR = 0.0;
  };
}

// ---------------------------------------------------------------------------
//  Velvet Fur + Subsurface Ear-Glow + GPU Paw Articulation Material
// ---------------------------------------------------------------------------

function createVelvetFurMaterial(preset, envMap, ghostMode = false) {
  const uniforms = {
    uAmbientColor: { value: new THREE.Color(0x52649a) },
    uRimColor: { value: new THREE.Color(0xffd7a8) },
    uRimStrength: { value: 0.56 },
    uBackLightDir: { value: new THREE.Vector3(-0.35, 0.72, -0.60).normalize() },
    uSSSColor: { value: preset.sssColor.clone() },
    uPetGlow: { value: 0.0 },
    uPawAnimL: { value: new THREE.Vector3(0, 0, 0) },
    uPawAnimR: { value: new THREE.Vector3(0, 0, 0) },
    uEarFlexL: { value: new THREE.Vector2(0, 0) },
    uEarFlexR: { value: new THREE.Vector2(0, 0) },
    uGhostFade: { value: ghostMode ? 0.68 : 0.0 },
    uFarewellAlpha: { value: 1.0 },
  };

  // In ghostMode (depart Luna): paired with a depth-only prepass (renderOrder=1) using depthFunc=LessEqualDepth
  // so ONLY Luna's clean front silhouette renders translucently with ZERO ugly internal x-ray overlap!
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    vertexColors: true,
    envMap: envMap || null,
    envMapIntensity: ghostMode ? 0.45 : 0.34,
    transparent: ghostMode,
    opacity: ghostMode ? 0.54 : 1.0,
    depthWrite: !ghostMode,
    depthFunc: ghostMode ? THREE.LessEqualDepth : THREE.LessEqualDepth,
  });

  // Shared depth-only prepass material for ghostMode (shares exact same GPU paw & ear vertex transforms!)
  const depthPrepassMat = ghostMode
    ? new THREE.MeshBasicMaterial({
        colorWrite: false,
        depthWrite: true,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
    : null;
  if (depthPrepassMat) {
    depthPrepassMat.customProgramCacheKey = () => 'velvet-fur-depth-prepass-v2';
    depthPrepassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uPawAnimL = uniforms.uPawAnimL;
      shader.uniforms.uPawAnimR = uniforms.uPawAnimR;
      shader.uniforms.uEarFlexL = uniforms.uEarFlexL;
      shader.uniforms.uEarFlexR = uniforms.uEarFlexR;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec2 aPawWeights;
attribute vec2 aEarWeights;
uniform vec3 uPawAnimL;
uniform vec3 uPawAnimR;
uniform vec2 uEarFlexL;
uniform vec2 uEarFlexR;
vec3 rotatePawOffsetPre(vec3 p, vec3 pivot, vec3 anim) {
  vec3 rel = p - pivot;
  float cp = cos(-anim.x);
  float sp = sin(-anim.x);
  vec3 r1 = vec3(rel.x, rel.y * cp - rel.z * sp, rel.y * sp + rel.z * cp);
  float cy = cos(anim.y);
  float sy = sin(anim.y);
  vec3 r2 = vec3(r1.x * cy + r1.z * sy, r1.y, -r1.x * sy + r1.z * cy);
  r2.y += anim.z;
  return pivot + r2;
}
vec3 rotateEarOffsetPre(vec3 p, vec3 pivot, vec2 flex) {
  vec3 rel = p - pivot;
  float cz = cos(flex.x);
  float sz = sin(flex.x);
  vec3 r1 = vec3(rel.x * cz - rel.y * sz, rel.x * sz + rel.y * cz, rel.z);
  float cx = cos(flex.y);
  float sx = sin(flex.y);
  vec3 r2 = vec3(r1.x, r1.y * cx - r1.z * sx, r1.y * sx + r1.z * cx);
  return pivot + r2;
}
`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
if (aPawWeights.x > 0.001 && (abs(uPawAnimL.x) + abs(uPawAnimL.y) + abs(uPawAnimL.z)) > 0.0005) {
  transformed = mix(transformed, rotatePawOffsetPre(transformed, vec3(-0.15, 0.05, 0.21), uPawAnimL), aPawWeights.x);
}
if (aPawWeights.y > 0.001 && (abs(uPawAnimR.x) + abs(uPawAnimR.y) + abs(uPawAnimR.z)) > 0.0005) {
  transformed = mix(transformed, rotatePawOffsetPre(transformed, vec3(0.15, 0.05, 0.21), uPawAnimR), aPawWeights.y);
}
if (aEarWeights.x > 0.001 && (abs(uEarFlexL.x) + abs(uEarFlexL.y)) > 0.0005) {
  transformed = mix(transformed, rotateEarOffsetPre(transformed, vec3(-0.225, 0.275, -0.005), uEarFlexL), aEarWeights.x);
}
if (aEarWeights.y > 0.001 && (abs(uEarFlexR.x) + abs(uEarFlexR.y)) > 0.0005) {
  transformed = mix(transformed, rotateEarOffsetPre(transformed, vec3(0.225, 0.275, -0.005), uEarFlexR), aEarWeights.y);
}
`,
        );
    };
  }

  material.customProgramCacheKey = () => (ghostMode ? 'velvet-fur-ghost-v3' : 'velvet-fur-v3');

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float aAO;
attribute float aEarSSS;
attribute vec2 aPawWeights;
attribute vec2 aEarWeights;
uniform vec3 uPawAnimL;
uniform vec3 uPawAnimR;
uniform vec2 uEarFlexL;
uniform vec2 uEarFlexR;
varying float vAO;
varying float vEarSSS;
varying vec3 vFurLocalPos;

vec3 rotatePawOffset(vec3 p, vec3 pivot, vec3 anim) {
  vec3 rel = p - pivot;
  float cp = cos(-anim.x);
  float sp = sin(-anim.x);
  vec3 r1 = vec3(rel.x, rel.y * cp - rel.z * sp, rel.y * sp + rel.z * cp);
  float cy = cos(anim.y);
  float sy = sin(anim.y);
  vec3 r2 = vec3(r1.x * cy + r1.z * sy, r1.y, -r1.x * sy + r1.z * cy);
  r2.y += anim.z;
  return pivot + r2;
}

vec3 rotateEarOffset(vec3 p, vec3 pivot, vec2 flex) {
  vec3 rel = p - pivot;
  float cz = cos(flex.x);
  float sz = sin(flex.x);
  vec3 r1 = vec3(rel.x * cz - rel.y * sz, rel.x * sz + rel.y * cz, rel.z);
  float cx = cos(flex.y);
  float sx = sin(flex.y);
  vec3 r2 = vec3(r1.x, r1.y * cx - r1.z * sx, r1.y * sx + r1.z * cx);
  return pivot + r2;
}
`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
if (aPawWeights.x > 0.001 && (abs(uPawAnimL.x) + abs(uPawAnimL.y)) > 0.0005) {
  vec3 nRotL = rotatePawOffset(objectNormal, vec3(0.0), vec3(uPawAnimL.x * aPawWeights.x, uPawAnimL.y * aPawWeights.x, 0.0));
  objectNormal = normalize(mix(objectNormal, nRotL, aPawWeights.x));
}
if (aPawWeights.y > 0.001 && (abs(uPawAnimR.x) + abs(uPawAnimR.y)) > 0.0005) {
  vec3 nRotR = rotatePawOffset(objectNormal, vec3(0.0), vec3(uPawAnimR.x * aPawWeights.y, uPawAnimR.y * aPawWeights.y, 0.0));
  objectNormal = normalize(mix(objectNormal, nRotR, aPawWeights.y));
}
if (aEarWeights.x > 0.001 && (abs(uEarFlexL.x) + abs(uEarFlexL.y)) > 0.0005) {
  vec3 nEarL = rotateEarOffset(objectNormal, vec3(0.0), uEarFlexL * aEarWeights.x);
  objectNormal = normalize(mix(objectNormal, nEarL, aEarWeights.x));
}
if (aEarWeights.y > 0.001 && (abs(uEarFlexR.x) + abs(uEarFlexR.y)) > 0.0005) {
  vec3 nEarR = rotateEarOffset(objectNormal, vec3(0.0), uEarFlexR * aEarWeights.y);
  objectNormal = normalize(mix(objectNormal, nEarR, aEarWeights.y));
}
`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vAO = aAO;
vEarSSS = aEarSSS;
vFurLocalPos = position;

if (aPawWeights.x > 0.001 && (abs(uPawAnimL.x) + abs(uPawAnimL.y) + abs(uPawAnimL.z)) > 0.0005) {
  vec3 movedL = rotatePawOffset(transformed, vec3(-0.15, 0.05, 0.21), uPawAnimL);
  transformed = mix(transformed, movedL, aPawWeights.x);
}
if (aPawWeights.y > 0.001 && (abs(uPawAnimR.x) + abs(uPawAnimR.y) + abs(uPawAnimR.z)) > 0.0005) {
  vec3 movedR = rotatePawOffset(transformed, vec3(0.15, 0.05, 0.21), uPawAnimR);
  transformed = mix(transformed, movedR, aPawWeights.y);
}
if (aEarWeights.x > 0.001 && (abs(uEarFlexL.x) + abs(uEarFlexL.y)) > 0.0005) {
  vec3 earMovedL = rotateEarOffset(transformed, vec3(-0.225, 0.275, -0.005), uEarFlexL);
  transformed = mix(transformed, earMovedL, aEarWeights.x);
}
if (aEarWeights.y > 0.001 && (abs(uEarFlexR.x) + abs(uEarFlexR.y)) > 0.0005) {
  vec3 earMovedR = rotateEarOffset(transformed, vec3(0.225, 0.275, -0.005), uEarFlexR);
  transformed = mix(transformed, earMovedR, aEarWeights.y);
}
`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform vec3 uAmbientColor;
uniform vec3 uRimColor;
uniform float uRimStrength;
uniform vec3 uBackLightDir;
uniform vec3 uSSSColor;
uniform float uPetGlow;
uniform float uGhostFade;
uniform float uFarewellAlpha;
varying float vAO;
varying float vEarSSS;
varying vec3 vFurLocalPos;
`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
// Subtle 3D peach-fuzz velvet normal micro-grain (soft plush texture, zero plastic sheen)
vec3 fuzzP = vFurLocalPos * 46.0;
vec3 fuzzN = vec3(
  sin(fuzzP.x + cos(fuzzP.y * 1.3 + fuzzP.z * 0.7)),
  sin(fuzzP.y * 1.15 + cos(fuzzP.z * 1.2 - fuzzP.x * 0.8)),
  sin(fuzzP.z * 0.95 + cos(fuzzP.x * 1.4 + fuzzP.y * 0.6))
);
normal = normalize(normal + fuzzN * 0.024);
`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= mix(0.36, 1.0, vAO);
reflectedLight.directDiffuse *= mix(0.66, 1.0, vAO);
`,
      )
      .replace(
        '#include <opaque_fragment>',
        `
vec3 Nv = normalize(normal);
vec3 Vv = normalize(vViewPosition);
float ndotv = clamp(dot(Nv, Vv), 0.0, 1.0);
float velvetFresnel = pow(1.0 - ndotv, 2.6);

// Warm backlit velvet fur rim-sheen
vec3 velvetRim = uRimColor * velvetFresnel * uRimStrength * mix(0.45, 1.0, vAO);

// Translucent peach/rose/lavender subsurface ear glow (luminous from front, side, AND 180° rear angles!)
vec3 viewBackDir = normalize((viewMatrix * vec4(uBackLightDir, 0.0)).xyz);
float backScatter = pow(clamp(dot(Vv, -viewBackDir), 0.0, 1.0), 2.0) * 0.56 + 0.44;
vec3 earSSS = uSSSColor * vEarSSS * (0.34 + 0.66 * velvetFresnel) * backScatter * (0.34 + 0.24 * uRimStrength);

// Soft storybook sky bounce so shaded fur remains luminous from all 360° camera angles
vec3 skyBounce = uAmbientColor * (0.055 + 0.065 * (1.0 - ndotv)) * mix(0.5, 1.0, vAO);

// Reactive warm golden amber velvet rim bloom when petted
vec3 petWarmth = vec3(1.0, 0.74, 0.36) * uPetGlow * (0.16 + 0.52 * pow(1.0 - ndotv, 1.75));

outgoingLight += velvetRim + earSSS + skyBounce + petWarmth;

// Starlit translucent memory sheen for Luna in 'depart' mode (+ peaceful dawn stardust fade at finale)
if (uGhostFade > 0.01) {
  vec3 spiritTint = vec3(0.66, 0.80, 1.0);
  vec3 dawnDissolveTint = vec3(1.0, 0.88, 0.72);
  float fadeGlow = (1.0 - uFarewellAlpha) * smoothstep(0.0, 0.25, uFarewellAlpha);
  outgoingLight = mix(outgoingLight, spiritTint * (0.45 + 0.68 * velvetFresnel), uGhostFade * 0.56);
  outgoingLight += dawnDissolveTint * fadeGlow * (0.45 + 0.92 * velvetFresnel);
  diffuseColor.a = mix(diffuseColor.a, clamp(0.36 + 0.46 * velvetFresnel, 0.30, 0.82), uGhostFade) * uFarewellAlpha;
}

// Strict linear radiance safety cap so UnrealBloomPass(threshold=1.05) never blows out non-petted fur!
float maxFurRadiance = mix(0.88, 1.01, uPetGlow);
float furPeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
if (furPeak > maxFurRadiance) {
  outgoingLight *= (maxFurRadiance / furPeak);
}
#include <opaque_fragment>
`,
      );
  };

  return { material, uniforms, depthPrepassMat };
}

// ---------------------------------------------------------------------------
//  Dual-Layer Glossy Pixar Jewel Eyes (Inner Iris Shader + Clear Wet Cornea)
// ---------------------------------------------------------------------------

function createPixarEyeRig(preset, envMap, isRightEye, ghostMode) {
  const eyeRadius = 0.122;
  const eyeGroup = new THREE.Group();
  // Gently oblate depth so eyes nestle snugly inside sculpted sockets (never bug-eyed!)
  eyeGroup.scale.set(1.02, 1.04, 0.80);

  const irisUniforms = {
    uIrisTop: { value: preset.irisTop.clone() },
    uIrisMid: { value: preset.irisMid.clone() },
    uIrisCrescent: { value: preset.irisCrescent.clone() },
    uLimbalColor: { value: preset.limbalColor.clone() },
    uEyelidColor: { value: preset.eyelidColor.clone() },
    uAmbientColor: { value: new THREE.Color(0x52649a) },
    uRimColor: { value: new THREE.Color(0xffd7a8) },
    uRimStrength: { value: 0.56 },
    uGaze: { value: new THREE.Vector2(0, 0) },
    uPupilScale: { value: 1.0 },
    uBlink: { value: 0.0 },
    uHappyArc: { value: 0.0 },
    uPetGlow: { value: 0.0 },
    uGhostFade: { value: ghostMode ? 0.68 : 0.0 },
    uFarewellAlpha: { value: 1.0 },
    uEyeSign: { value: isRightEye ? 1.0 : -1.0 },
  };

  const irisMat = new THREE.ShaderMaterial({
    uniforms: irisUniforms,
    transparent: ghostMode,
    depthWrite: true,
    vertexShader: /* glsl */ `
      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        vLocalDir = normalize(position);
        vViewNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uIrisTop;
      uniform vec3 uIrisMid;
      uniform vec3 uIrisCrescent;
      uniform vec3 uLimbalColor;
      uniform vec3 uEyelidColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uRimColor;
      uniform float uRimStrength;
      uniform vec2 uGaze;
      uniform float uPupilScale;
      uniform float uBlink;
      uniform float uHappyArc;
      uniform float uPetGlow;
      uniform float uGhostFade;
      uniform float uFarewellAlpha;
      uniform float uEyeSign;

      varying vec3 vLocalDir;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;

      void main() {
        vec3 p = normalize(vLocalDir);
        vec3 N = normalize(vViewNormal);
        vec3 V = normalize(vViewPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);

        vec3 keyDir = normalize(vec3(0.32, 0.56, 0.76));
        float keyDiff = clamp(dot(N, keyDir), 0.0, 1.0);
        float shade = 0.64 + 0.36 * keyDiff;

        // Gaze-shifted coordinates on the front eye hemisphere
        vec2 uv = p.xy - uGaze * 0.23;
        float r = length(uv);
        float angle = atan(uv.y, uv.x);
        float frontMask = smoothstep(0.02, 0.32, p.z);

        // Warm creamy sclera with soft socket rim shadow
        vec3 sclera = vec3(0.86, 0.83, 0.81) * mix(0.68, 1.0, smoothstep(0.96, 0.68, length(p.xy)));

        // Giant expressive Pixar jewel iris (~82% of visible eye opening -> soulful baby-kitten gaze!)
        float irisRadius = 0.82;
        float irisMask = smoothstep(irisRadius + 0.024, irisRadius - 0.024, r) * smoothstep(-0.08, 0.18, p.z);

        // Lush radial jewel iris fibers + deep top-to-bottom luminosity gradient
        float fibers = 0.5 + 0.5 * sin(angle * 24.0 + sin(angle * 9.0) * 1.4);
        float fineFibers = 0.5 + 0.5 * sin(angle * 48.0 - r * 14.0);
        float vertGrad = smoothstep(-0.48, 0.48, uv.y);

        vec3 irisCol = mix(uIrisMid, uIrisTop, vertGrad * 0.86);
        irisCol *= 0.82 + 0.32 * fibers * smoothstep(0.24, 0.72, r);
        irisCol += uIrisMid * fineFibers * 0.16 * smoothstep(0.28, 0.68, r);

        // Makoto Shinkai sunlit bottom-crescent iris jewel bounce glow
        float bottomArc = smoothstep(0.08, -0.36, uv.y) *
                          smoothstep(0.28, 0.46, r) *
                          smoothstep(0.76, 0.56, r);
        irisCol = mix(irisCol, uIrisCrescent, bottomArc * (0.88 + 0.12 * uPetGlow));

        // Crisp dark limbal ring framing the outer iris
        float limbal = smoothstep(0.65, 0.76, r) * smoothstep(0.85, 0.79, r);
        irisCol = mix(irisCol, uLimbalColor, limbal * 0.94);

        // Upper-eyelid shadow across top of iris for deep Pixar crystal depth
        float topLidShadow = smoothstep(0.08, 0.56, uv.y);
        irisCol *= mix(1.0, 0.34, topLidShadow);

        // Responsive dilating boba-pearl kitten pupil
        float dilate = clamp(uPupilScale, 0.75, 1.38);
        float rx = mix(0.38, 0.52, clamp((dilate - 0.85) / 0.5, 0.0, 1.0));
        float ry = mix(0.46, 0.54, clamp((dilate - 0.85) / 0.5, 0.0, 1.0));
        float pDist = length(vec2(uv.x / rx, (uv.y - 0.01) / ry));
        float pupilMask = smoothstep(1.03, 0.87, pDist);
        vec3 pupilCol = vec3(0.012, 0.009, 0.018);
        irisCol = mix(irisCol, pupilCol, pupilMask);

        vec3 col = mix(sclera, irisCol, irisMask);
        col *= shade;

        // Delicate dark upper eyelash rim right along top edge of socket for Pixar definition
        float topRimLash = smoothstep(0.62, 0.82, p.y) * smoothstep(0.84, 0.56, abs(p.x)) * frontMask;
        col = mix(col, uLimbalColor, topRimLash * 0.72);

        // Crisp dual painted studio catchlights (pure sharp Pixar eye-life!)
        // 1. Primary tilted oval upper-right catchlight
        vec2 c1 = p.xy - vec2(0.24, 0.25);
        vec2 c1Rot = vec2(c1.x * 0.86 + c1.y * 0.50, -c1.x * 0.50 + c1.y * 0.86);
        float glint1 = smoothstep(1.0, 0.36, length(vec2(c1Rot.x / 0.165, c1Rot.y / 0.115)));

        // 2. Crisp secondary tiny lower-left jewel sparkle
        float glint2 = smoothstep(0.092, 0.036, length(p.xy - vec2(-0.24, -0.22)));

        // 3. Subtle warm starlight twinkle dot when petted
        float glint3 = smoothstep(0.062, 0.018, length(p.xy - vec2(0.09, 0.41))) * uPetGlow;

        float totalGlint = clamp(glint1 + glint2 * 0.90 + glint3 * 0.75, 0.0, 1.0) * frontMask;
        col = mix(col, vec3(0.95, 0.94, 0.92), totalGlint);

        // Eyelid surface matched cleanly to the bright sunlit velvet face fur!
        // Note: ShaderMaterial bypasses Three's ACES/sRGB output pass ONLY if rendered straight to screen,
        // whereas inside EffectComposer + OutputPass it runs in linear space and gets ACES + sRGB automatically.
        // Boosting linear lid brightness (~0.84-0.91) matches the brightly lit face fur seamlessly!
        float lidFresnel = pow(1.0 - ndotv, 2.4);
        vec3 lidFur =
          uEyelidColor * (0.94 + 0.14 * keyDiff) +
          uAmbientColor * 0.06 +
          uRimColor * lidFresnel * uRimStrength * 0.30 +
          vec3(1.0, 0.72, 0.34) * uPetGlow * 0.14;
        vec3 lashCol = uLimbalColor * 0.85;

        // Sweet, joyful Pixar blink: gently rising smile-curve eyelid (lower cheek rises slightly faster into a happy ^ ^ arch!)
        if (uBlink > 0.004) {
          float bCurve = smoothstep(0.0, 1.0, uBlink);
          float archX = p.x * 1.04;
          // Sweet convex happy smile arc (never a heavy flat sleepy lid!)
          float smileArch = -0.44 * archX * archX;
          float meetY = 0.06 + smileArch;
          float upperLine = mix(0.94 + 0.08 * archX * archX, meetY, bCurve);
          float lowerLine = mix(-0.92 + smileArch * 0.45, meetY, pow(bCurve, 0.82));

          float upperCover = smoothstep(upperLine - 0.04, upperLine + 0.032, p.y);
          float lowerCover = smoothstep(lowerLine + 0.04, lowerLine - 0.032, p.y);
          float lidCover = clamp(max(upperCover, lowerCover), 0.0, 1.0) * smoothstep(0.01, 0.09, uBlink);

          // Delicate tapered cocoa lash sweeps cleanly into a crisp smiling ^ arc!
          float lashWeight = clamp(1.0 - 0.46 * archX * archX, 0.24, 1.0);
          float upperLash = smoothstep(0.052 * lashWeight, 0.014, abs(p.y - upperLine)) *
                            smoothstep(0.76, 0.44, abs(p.x)) *
                            smoothstep(0.10, 0.32, uBlink);
          float closedArcLash = smoothstep(0.066 * lashWeight, 0.016, abs(p.y - meetY)) *
                                smoothstep(0.64, 0.42, abs(p.x)) *
                                smoothstep(0.68, 0.96, uBlink);
          float blinkLash = max(upperLash, closedArcLash) * frontMask;

          col = mix(col, lidFur, lidCover);
          col = mix(col, lashCol, blinkLash * 0.94);
        }

        // Blissful curved ^ ^ happy smiling eyes during petting & nuzzle climax
        if (uHappyArc > 0.005) {
          float arcX = p.x * 1.04;
          float arcCenterY = 0.14 - 0.58 * (arcX * arcX);
          float halfWidth = 0.58;
          float thickness = 0.072 * clamp(1.0 - 0.50 * (arcX / halfWidth) * (arcX / halfWidth), 0.25, 1.0);
          float arcMask =
            smoothstep(thickness + 0.026, thickness - 0.018, abs(p.y - arcCenterY)) *
            smoothstep(halfWidth + 0.05, halfWidth - 0.06, abs(arcX)) *
            frontMask;
          vec3 happyBase = mix(lidFur, lidFur + vec3(0.07, 0.025, 0.025), smoothstep(0.08, -0.36, p.y) * 0.50);
          vec3 happyEye = mix(happyBase, lashCol, arcMask * 0.96);
          col = mix(col, happyEye, uHappyArc);
        }

        // Strict bloom-safe radiance cap so eyes sparkle cleanly without ever haloing
        float peak = max(col.r, max(col.g, col.b));
        if (peak > 0.95) col *= (0.95 / peak);

        float alpha = 1.0;
        if (uGhostFade > 0.01) {
          float fres = pow(1.0 - ndotv, 2.0);
          col = mix(col, vec3(0.72, 0.86, 1.0) * 0.65, uGhostFade * 0.44);
          alpha = clamp(0.46 + 0.42 * fres, 0.42, 0.86) * uFarewellAlpha;
        }

        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const irisGeo = new THREE.SphereGeometry(eyeRadius, 32, 24);
  const irisMesh = new THREE.Mesh(irisGeo, irisMat);
  eyeGroup.add(irisMesh);

  // Outer Wet Cornea Dome (r * 1.045) — STRICTLY ZERO transmission!
  // Black glass base color (0x040508) + crisp clearcoat ensures ZERO milky white washout over the jewel iris!
  const corneaGeo = new THREE.SphereGeometry(eyeRadius * 1.045, 24, 18);
  const corneaMat = new THREE.MeshPhysicalMaterial({
    color: 0x040508,
    roughness: 0.03,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    specularIntensity: 0.72,
    transparent: true,
    opacity: ghostMode ? 0.08 : 0.16,
    depthWrite: false,
    envMap: envMap || null,
    envMapIntensity: 0.48,
  });
  const corneaMesh = new THREE.Mesh(corneaGeo, corneaMat);
  eyeGroup.add(corneaMesh);

  return {
    group: eyeGroup,
    irisUniforms,
    corneaMat,
    baseCorneaOpacity: ghostMode ? 0.08 : 0.16,
    dispose() {
      irisGeo.dispose();
      irisMat.dispose();
      corneaGeo.dispose();
      corneaMat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
//  Sculpted Facial Details: Pink Nose, :3 Mouth, Tapered Whiskers,
//  Rosy Cheek Blush Quads, and Crisp Anti-Aliased Luna Crescent Brow Mark
// ---------------------------------------------------------------------------

function createCheekBlushTexture(rgbaColor) {
  if (typeof document === 'undefined') return null;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.48);
  grad.addColorStop(0.0, rgbaColor.replace(', 1)', ', 0.88)'));
  grad.addColorStop(0.45, rgbaColor.replace(', 1)', ', 0.44)'));
  grad.addColorStop(1.0, rgbaColor.replace(', 1)', ', 0.0)'));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrescentBrowTexture() {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Draw crisp, soft-edged twilight-lavender crescent moon emblem
  ctx.clearRect(0, 0, size, size);
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) return null;

  octx.fillStyle = '#7e70c4';
  octx.beginPath();
  octx.arc(size * 0.5, size * 0.52, size * 0.30, 0, Math.PI * 2);
  octx.fill();

  octx.globalCompositeOperation = 'destination-out';
  octx.beginPath();
  octx.arc(size * 0.58, size * 0.44, size * 0.25, 0, Math.PI * 2);
  octx.fill();

  ctx.filter = 'blur(1.4px)';
  ctx.drawImage(off, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFacialCharm(preset, ghostMode) {
  const group = new THREE.Group();
  const disposables = [];

  // 1. Sculpted Pink Kitty Nose (gently pinched rounded heart-triangle bean)
  const noseGeo = new THREE.SphereGeometry(0.044, 18, 14);
  const nPos = noseGeo.attributes.position;
  for (let i = 0; i < nPos.count; i++) {
    let x = nPos.getX(i);
    let y = nPos.getY(i);
    let z = nPos.getZ(i);
    const widen = 1.0 + clamp(y / 0.044, -1.0, 1.0) * 0.34;
    x *= 1.18 * widen;
    y *= 0.78;
    z *= 0.66;
    nPos.setXYZ(i, x, y, z);
  }
  noseGeo.computeVertexNormals();
  const noseMat = new THREE.MeshStandardMaterial({
    color: preset.noseColor,
    roughness: 0.36,
    metalness: 0.0,
    transparent: ghostMode,
    opacity: ghostMode ? 0.54 : 1.0,
  });
  const noseMesh = new THREE.Mesh(noseGeo, noseMat);
  noseMesh.position.set(0.0, -0.092, 0.495);
  noseMesh.rotation.x = 0.14;
  group.add(noseMesh);
  disposables.push(noseGeo, noseMat);

  // 2. Crisp Dark-Cocoa Curved :3 Mouth (TubeGeometry)
  const mouthMat = new THREE.MeshStandardMaterial({
    color: 0x3a211a,
    roughness: 0.55,
    metalness: 0.0,
    transparent: ghostMode,
    opacity: ghostMode ? 0.50 : 1.0,
  });
  disposables.push(mouthMat);

  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, -0.106, 0.507),
    new THREE.Vector3(0.0, -0.148, 0.515),
  ]);
  const stemGeo = new THREE.TubeGeometry(stemCurve, 6, 0.0085, 8, false);
  group.add(new THREE.Mesh(stemGeo, mouthMat));
  disposables.push(stemGeo);

  for (const s of [-1, 1]) {
    const arcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, -0.148, 0.515),
      new THREE.Vector3(s * 0.042, -0.186, 0.509),
      new THREE.Vector3(s * 0.098, -0.188, 0.493),
      new THREE.Vector3(s * 0.142, -0.156, 0.469),
    ]);
    const arcGeo = new THREE.TubeGeometry(arcCurve, 14, 0.0085, 8, false);
    group.add(new THREE.Mesh(arcGeo, mouthMat));
    disposables.push(arcGeo);
  }

  // 3. 3 Delicate Tapered Whiskers Per Cheek
  const whiskerMat = new THREE.MeshStandardMaterial({
    color: 0xf4ece2,
    roughness: 0.48,
    metalness: 0.0,
    transparent: ghostMode,
    opacity: ghostMode ? 0.36 : 0.92,
  });
  disposables.push(whiskerMat);

  const whiskerRootL = new THREE.Group();
  const whiskerRootR = new THREE.Group();
  group.add(whiskerRootL, whiskerRootR);

  const whiskerSpecs = [
    { y0: -0.098, z0: 0.415, y1: -0.068, z1: 0.335, len: 0.34 },
    { y0: -0.132, z0: 0.422, y1: -0.135, z1: 0.345, len: 0.38 },
    { y0: -0.165, z0: 0.410, y1: -0.198, z1: 0.338, len: 0.32 },
  ];

  for (const s of [-1, 1]) {
    const targetRoot = s < 0 ? whiskerRootL : whiskerRootR;
    for (const w of whiskerSpecs) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.175, w.y0, w.z0),
        new THREE.Vector3(s * (0.175 + w.len * 0.52), lerp(w.y0, w.y1, 0.45) + 0.012, lerp(w.z0, w.z1, 0.45)),
        new THREE.Vector3(s * (0.175 + w.len), w.y1, w.z1),
      ]);
      const tubeGeo = new THREE.TubeGeometry(curve, 10, 0.0066, 5, false);
      const posAttr = tubeGeo.attributes.position;
      const radialVerts = 6;
      const rings = 11;
      for (let ri = 0; ri < rings; ri++) {
        const t = ri / (rings - 1);
        const center = curve.getPointAt(t);
        const taper = lerp(1.0, 0.22, t);
        for (let k = 0; k < radialVerts; k++) {
          const idx = ri * radialVerts + k;
          if (idx >= posAttr.count) continue;
          const vx = center.x + (posAttr.getX(idx) - center.x) * taper;
          const vy = center.y + (posAttr.getY(idx) - center.y) * taper;
          const vz = center.z + (posAttr.getZ(idx) - center.z) * taper;
          posAttr.setXYZ(idx, vx, vy, vz);
        }
      }
      tubeGeo.computeVertexNormals();
      targetRoot.add(new THREE.Mesh(tubeGeo, whiskerMat));
      disposables.push(tubeGeo);
    }
  }

  // 4. Soft Rosy Cheek Blush Quads (nestled smoothly along cheek curve, warming on pet/nuzzle!)
  const blushTex = createCheekBlushTexture(preset.blushCss);
  const blushMat = new THREE.MeshBasicMaterial({
    map: blushTex,
    color: 0xffffff,
    transparent: true,
    opacity: ghostMode ? 0.14 : 0.34,
    depthWrite: false,
  });
  const blushGeo = new THREE.PlaneGeometry(0.195, 0.13);
  disposables.push(blushGeo, blushMat);
  if (blushTex) disposables.push(blushTex);

  for (const s of [-1, 1]) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.position.set(s * 0.335, -0.132, 0.378);
    blush.rotation.y = s * 0.56;
    blush.rotation.x = 0.08;
    group.add(blush);
  }

  // 5. Luna's Crisp Anti-Aliased Twilight Crescent Brow Mark (zero voxel aliasing!)
  if (preset.id === 'luna') {
    const crescentTex = createCrescentBrowTexture();
    if (crescentTex) {
      const crescentGeo = new THREE.PlaneGeometry(0.135, 0.135, 6, 6);
      // Gently bend the tiny decal to follow the rounded forehead curvature
      const cp = crescentGeo.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i);
        const y = cp.getY(i);
        cp.setZ(i, -(x * x + y * y) * 1.15);
      }
      const crescentMat = new THREE.MeshBasicMaterial({
        map: crescentTex,
        transparent: true,
        opacity: ghostMode ? 0.42 : 0.85,
        depthWrite: false,
      });
      const crescentMesh = new THREE.Mesh(crescentGeo, crescentMat);
      crescentMesh.position.set(0.0, 0.215, 0.415);
      crescentMesh.rotation.x = -0.44;
      group.add(crescentMesh);
      disposables.push(crescentTex, crescentGeo, crescentMat);
    }
  }

  return {
    group,
    blushMat,
    baseBlushOpacity: ghostMode ? 0.14 : 0.34,
    whiskerRootL,
    whiskerRootR,
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
//  Velvet Ribbon Collar + Sculpted Plush Back Bow + Satin Antique-Brass Bell
// ---------------------------------------------------------------------------

function createCollarAndBell(preset, envMap, ghostMode) {
  const collarGroup = new THREE.Group();
  const disposables = [];

  // Snug velvet ribbon collar hugging neck seam gracefully
  const ribbonGeo = new THREE.TorusGeometry(0.204, 0.039, 16, 40);
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: preset.collarColor,
    roughness: 0.74,
    metalness: 0.04,
    envMap: envMap || null,
    envMapIntensity: 0.38,
    transparent: ghostMode,
    opacity: ghostMode ? 0.46 : 1.0,
    depthWrite: true,
  });
  const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
  ribbonMesh.rotation.x = Math.PI * 0.5 + 0.15;
  ribbonMesh.scale.set(1.06, 1.02, 0.86);
  collarGroup.add(ribbonMesh);
  disposables.push(ribbonGeo, ribbonMat);

  // Delicate champagne-gold / lunar-aqua piping trim
  const trimGeo = new THREE.TorusGeometry(0.232, 0.0075, 10, 40);
  const trimMat = new THREE.MeshStandardMaterial({
    color: preset.collarTrim,
    roughness: 0.32,
    metalness: 0.72,
    envMap: envMap || null,
    envMapIntensity: 0.78,
    transparent: ghostMode,
    opacity: ghostMode ? 0.52 : 1.0,
  });
  const trimMesh = new THREE.Mesh(trimGeo, trimMat);
  trimMesh.rotation.x = Math.PI * 0.5 + 0.15;
  trimMesh.position.y = -0.011;
  trimMesh.scale.set(1.04, 1.0, 0.88);
  collarGroup.add(trimMesh);
  disposables.push(trimGeo, trimMat);

  // Sculpted plush velvet ribbon bow mounted proudly on outer back of tilted collar (180° rear showcase!)
  const bowPivot = new THREE.Group();
  bowPivot.position.set(0.0, 0.028, -0.244);
  bowPivot.rotation.x = 0.14;
  collarGroup.add(bowPivot);

  const bowKnotGeo = new THREE.SphereGeometry(0.032, 14, 12);
  const bowKnot = new THREE.Mesh(bowKnotGeo, ribbonMat);
  bowKnot.scale.set(0.95, 0.88, 0.72);
  bowPivot.add(bowKnot);

  // Delicate gold / lunar-aqua center ribbon clasp band around knot
  const knotBandGeo = new THREE.TorusGeometry(0.024, 0.0052, 8, 18);
  const knotBand = new THREE.Mesh(knotBandGeo, trimMat);
  knotBand.rotation.y = Math.PI * 0.5;
  knotBand.scale.set(0.86, 1.05, 0.88);
  bowPivot.add(knotBand);

  // Plump, softly pleated 3D velvet bow wing (cinched inner pinch -> puffed scalloped outer loop)
  const bowWingGeo = new THREE.SphereGeometry(0.062, 16, 14);
  const bwPos = bowWingGeo.attributes.position;
  for (let i = 0; i < bwPos.count; i++) {
    const x = bwPos.getX(i);
    const y = bwPos.getY(i);
    const z = bwPos.getZ(i);
    const u = clamp((x + 0.062) / 0.124, 0.0, 1.0);
    const flare = 0.42 + 0.78 * Math.pow(u, 0.72);
    // Gentle silky horizontal pleat dimple along the center of each loop
    const pleat = 1.0 - 0.18 * Math.exp(-((y / 0.018) ** 2)) * Math.sin(u * Math.PI);
    const curveBack = -0.016 * u * u;
    bwPos.setXYZ(i, (x + 0.052) * 1.24, y * 0.76 * flare, z * 0.44 * flare * pleat + curveBack);
  }
  bowWingGeo.computeVertexNormals();

  // Tapered beveled ribbon streamer geometry (pivoted cleanly from top under the knot)
  const tailRibbonGeo = new THREE.PlaneGeometry(0.036, 0.115, 2, 6);
  const trPos = tailRibbonGeo.attributes.position;
  for (let i = 0; i < trPos.count; i++) {
    const x = trPos.getX(i);
    const y = trPos.getY(i); // +0.0575 top -> -0.0575 bottom
    const v = clamp((0.0575 - y) / 0.115, 0.0, 1.0);
    const widthTaper = lerp(0.58, 1.18, v);
    // Soft S-curve drape & subtle ribbon dovetail notch at bottom tip
    const drapeZ = -0.012 * Math.sin(v * Math.PI) - 0.008 * v * v;
    const dovetail = v > 0.85 ? (1.0 - Math.abs(x) / 0.022) * 0.014 * ((v - 0.85) / 0.15) : 0.0;
    trPos.setXYZ(i, x * widthTaper, y - 0.0575 + dovetail, drapeZ);
  }
  tailRibbonGeo.computeVertexNormals();
  const streamerMat = ribbonMat.clone();
  streamerMat.side = THREE.DoubleSide;

  const streamerL = new THREE.Group();
  const streamerR = new THREE.Group();
  bowPivot.add(streamerL, streamerR);

  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(bowWingGeo, ribbonMat);
    wing.position.set(s * 0.012, 0.006, -0.004);
    wing.rotation.set(0.10, -s * 0.24, s * 0.14);
    if (s < 0) wing.scale.x = -1;
    bowPivot.add(wing);

    const sPivot = s < 0 ? streamerL : streamerR;
    sPivot.position.set(s * 0.014, -0.014, -0.006);
    sPivot.rotation.set(0.18, -s * 0.12, s * 0.26);
    const streamer = new THREE.Mesh(tailRibbonGeo, streamerMat);
    sPivot.add(streamer);
  }
  disposables.push(bowKnotGeo, knotBandGeo, bowWingGeo, tailRibbonGeo, streamerMat);

  // Swinging Satin Antique-Brass Star-Bell Pivot at front of collar
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.0, -0.022, 0.228);
  collarGroup.add(bellPivot);

  // Tuned roughness (0.30) & envMapIntensity (0.78) -> warm rich satin antique brass with ZERO white bloom blowout!
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xdcb25a,
    roughness: 0.30,
    metalness: 0.84,
    envMap: envMap || null,
    envMapIntensity: 0.78,
    transparent: ghostMode,
    opacity: ghostMode ? 0.56 : 1.0,
  });
  const slitMat = new THREE.MeshStandardMaterial({
    color: 0x3b2412,
    roughness: 0.82,
    metalness: 0.15,
    transparent: ghostMode,
    opacity: ghostMode ? 0.50 : 1.0,
  });
  disposables.push(brassMat, slitMat);

  const ringGeo = new THREE.TorusGeometry(0.017, 0.0048, 8, 16);
  const ringMesh = new THREE.Mesh(ringGeo, brassMat);
  ringMesh.position.set(0, -0.004, 0);
  ringMesh.rotation.y = Math.PI * 0.5;
  bellPivot.add(ringMesh);
  disposables.push(ringGeo);

  const bellGeo = new THREE.SphereGeometry(0.053, 20, 16);
  const bellMesh = new THREE.Mesh(bellGeo, brassMat);
  bellMesh.position.set(0, -0.058, 0.008);
  bellPivot.add(bellMesh);
  disposables.push(bellGeo);

  const ridgeGeo = new THREE.TorusGeometry(0.052, 0.0068, 8, 22);
  const ridgeMesh = new THREE.Mesh(ridgeGeo, brassMat);
  ridgeMesh.position.copy(bellMesh.position);
  ridgeMesh.rotation.x = Math.PI * 0.5;
  bellPivot.add(ridgeMesh);
  disposables.push(ridgeGeo);

  const slitGeo = new THREE.BoxGeometry(0.044, 0.011, 0.020);
  const slitMesh = new THREE.Mesh(slitGeo, slitMat);
  slitMesh.position.set(0, -0.098, 0.034);
  bellPivot.add(slitMesh);
  disposables.push(slitGeo);

  const starGeo = new THREE.OctahedronGeometry(0.021, 0);
  const starMesh = new THREE.Mesh(starGeo, trimMat);
  starMesh.position.set(0, -0.053, 0.059);
  starMesh.scale.set(1.0, 1.25, 0.35);
  bellPivot.add(starMesh);
  disposables.push(starGeo);

  return {
    group: collarGroup,
    bellPivot,
    bowPivot,
    streamerL,
    streamerR,
    dispose() {
      for (const item of disposables) item.dispose();
    },
  };
}

function createToeBeanGroups(preset, ghostMode) {
  const mat = new THREE.MeshStandardMaterial({
    color: preset.toeBeanColor,
    roughness: 0.42,
    metalness: 0.0,
    transparent: ghostMode,
    opacity: ghostMode ? 0.46 : 1.0,
  });
  const mainGeo = new THREE.SphereGeometry(0.034, 12, 10);
  const toeGeo = new THREE.SphereGeometry(0.0175, 10, 8);

  function buildOnePaw(sideSign) {
    // Pivot matches the exact GPU shoulder pivot & Ry*Rx ('YXZ') rotation order in body SDF coordinates!
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set(sideSign * 0.15, 0.05, 0.21);

    const padRoot = new THREE.Group();
    padRoot.position.set(0.0, -0.466, 0.150);
    pivot.add(padRoot);

    const mainPad = new THREE.Mesh(mainGeo, mat);
    mainPad.scale.set(1.14, 0.52, 0.92);
    mainPad.position.set(0, -0.008, 0.012);
    padRoot.add(mainPad);

    const offsets = [
      [-0.040, 0.003, 0.060],
      [0.0, 0.008, 0.072],
      [0.040, 0.003, 0.060],
    ];
    for (const [ox, oy, oz] of offsets) {
      const bean = new THREE.Mesh(toeGeo, mat);
      bean.scale.set(0.95, 0.65, 1.05);
      bean.position.set(ox, oy, oz);
      padRoot.add(bean);
    }
    return pivot;
  }

  const leftPivot = buildOnePaw(-1);
  const rightPivot = buildOnePaw(1);

  return {
    leftPivot,
    rightPivot,
    dispose() {
      mainGeo.dispose();
      toeGeo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
//  Articulated 16-Segment + Hemispherical Cap Zero-GC Curling 3D Spline Tail
//  Supports normal organic multi-harmonic sway, joyful fast wag, AND
//  clean symmetrical Heart-Arc tail curl behind both kittens during Nuzzle!
// ---------------------------------------------------------------------------

function createArticulatedTail(preset, furMaterial, depthPrepassMat = null) {
  const SPINE_SEGS = 24;
  const CAP_RINGS = 3;
  const TOTAL_RINGS = SPINE_SEGS + 1 + CAP_RINGS;
  const RADIAL = 12;

  const vertCount = TOTAL_RINGS * RADIAL + 1;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const colors = new Float32Array(vertCount * 3);
  const aAO = new Float32Array(vertCount);
  const aEarSSS = new Float32Array(vertCount);
  const aPawWeights = new Float32Array(vertCount * 2);
  const aEarWeights = new Float32Array(vertCount * 2);

  const indices = [];
  for (let r = 0; r < TOTAL_RINGS - 1; r++) {
    const r0 = r * RADIAL;
    const r1 = (r + 1) * RADIAL;
    for (let j = 0; j < RADIAL; j++) {
      const jNext = (j + 1) % RADIAL;
      // Outward-facing CCW winding so velvet fur lighting, AO & tip ombre shade the outer tail surface cleanly!
      indices.push(r0 + j, r1 + jNext, r1 + j);
      indices.push(r0 + j, r0 + jNext, r1 + jNext);
    }
  }
  const apexIdx = TOTAL_RINGS * RADIAL;
  const lastRing = (TOTAL_RINGS - 1) * RADIAL;
  for (let j = 0; j < RADIAL; j++) {
    const jNext = (j + 1) % RADIAL;
    indices.push(lastRing + j, lastRing + jNext, apexIdx);
  }

  const base = preset.coatBase;
  const tip = preset.coatWarmTip;
  const crevice = preset.creviceTint;

  for (let r = 0; r <= TOTAL_RINGS; r++) {
    const isApex = r === TOTAL_RINGS;
    const t = isApex ? 1.0 : clamp(r / (TOTAL_RINGS - 1), 0.0, 1.0);
    const tipDip = smoothstep(0.66, 0.88, t);
    const ao = lerp(0.46, 0.98, smoothstep(0.0, 0.28, t));

    let cr = lerp(base.r, tip.r, tipDip * 0.92);
    let cg = lerp(base.g, tip.g, tipDip * 0.92);
    let cb = lerp(base.b, tip.b, tipDip * 0.92);
    const aoMix = smoothstep(0.24, 0.92, ao);
    cr = lerp(cr * crevice.r * 1.12, cr, aoMix) * 0.85;
    cg = lerp(cg * crevice.g * 1.12, cg, aoMix) * 0.85;
    cb = lerp(cb * crevice.b * 1.12, cb, aoMix) * 0.85;

    const ringCount = isApex ? 1 : RADIAL;
    const startIdx = isApex ? apexIdx : r * RADIAL;
    for (let j = 0; j < ringCount; j++) {
      const idx = startIdx + j;
      colors[idx * 3] = clamp(cr, 0.02, 0.85);
      colors[idx * 3 + 1] = clamp(cg, 0.02, 0.85);
      colors[idx * 3 + 2] = clamp(cb, 0.02, 0.85);
      aAO[idx] = ao;
      aEarSSS[idx] = tipDip * 0.36;
      aPawWeights[idx * 2] = 0.0;
      aPawWeights[idx * 2 + 1] = 0.0;
      aEarWeights[idx * 2] = 0.0;
      aEarWeights[idx * 2 + 1] = 0.0;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const normAttr = new THREE.BufferAttribute(normals, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  normAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('normal', normAttr);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aAO', new THREE.BufferAttribute(aAO, 1));
  geo.setAttribute('aEarSSS', new THREE.BufferAttribute(aEarSSS, 1));
  geo.setAttribute('aPawWeights', new THREE.BufferAttribute(aPawWeights, 2));
  geo.setAttribute('aEarWeights', new THREE.BufferAttribute(aEarWeights, 2));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, -0.3), 2.2);

  const mesh = new THREE.Mesh(geo, furMaterial);
  mesh.frustumCulled = false;

  const group = new THREE.Group();
  if (depthPrepassMat) {
    const preMesh = new THREE.Mesh(geo, depthPrepassMat);
    preMesh.frustumCulled = false;
    preMesh.renderOrder = 1;
    mesh.renderOrder = 2;
    group.add(preMesh);
  }
  group.add(mesh);

  const spinePts = Array.from({ length: SPINE_SEGS + 1 }, () => new THREE.Vector3());
  const radii = new Float32Array(SPINE_SEGS + 1);
  for (let i = 0; i <= SPINE_SEGS; i++) {
    const t = i / SPINE_SEGS;
    // Seamlessly rooted base -> fluffy plush mid-tail -> rounded soft tip
    const rootFlare = 0.014 * Math.pow(1.0 - t, 4.0);
    radii[i] = 0.062 + rootFlare + 0.020 * Math.sin(t * Math.PI * 0.88) - 0.012 * t * t;
  }

  const cosTable = new Float32Array(RADIAL);
  const sinTable = new Float32Array(RADIAL);
  for (let j = 0; j < RADIAL; j++) {
    const a = (j / RADIAL) * Math.PI * 2.0;
    cosTable[j] = Math.cos(a);
    sinTable[j] = Math.sin(a);
  }

  const s = preset.tailSide; // -1 for Mochi (curls left), +1 for Luna (curls right)
  const rootScale = preset.bodyScale / 0.78;
  const tangent = new THREE.Vector3();
  const prevTangent = new THREE.Vector3();
  const frameN = new THREE.Vector3();
  const frameB = new THREE.Vector3();
  const rotAxis = new THREE.Vector3();
  const heartPt = new THREE.Vector3();
  const tailPt = new THREE.Vector3();

  function evalCubicBezier(u, p0x, p0y, p0z, p1x, p1y, p1z, p2x, p2y, p2z, p3x, p3y, p3z, out) {
    const inv = 1.0 - u;
    const inv2 = inv * inv;
    const inv3 = inv2 * inv;
    const u2 = u * u;
    const u3 = u2 * u;
    const b1 = 3.0 * inv2 * u;
    const b2 = 3.0 * inv * u2;
    out.set(
      inv3 * p0x + b1 * p1x + b2 * p2x + u3 * p3x,
      inv3 * p0y + b1 * p1y + b2 * p2y + u3 * p3y,
      inv3 * p0z + b1 * p1z + b2 * p2z + u3 * p3z,
    );
  }

  function updateSpine({
    elapsed,
    wagSpeed,
    wagAmp,
    jealousCurl,
    jealousFlick = 0,
    k2kCurl = 0,
    windForceX = 0,
    petLift = 0,
    nuzzleBlend,
    snuggleTailBlend = 0,
    hugTailBlend = 0,
    tailTouchBlend = 0,
    tailTouchProg = 0,
    departTailBlend = 0,
    scaleXZ = 1.0,
    scaleY = 1.0,
    bodyY = 0.0,
    kittenPosX,
    kittenPosZ,
    kittenRotY,
    tailPhase,
  }) {
    const cosY = Math.cos(-kittenRotY);
    const sinY = Math.sin(-kittenRotY);
    const fwdCosY = Math.cos(kittenRotY);
    const fwdSinY = Math.sin(kittenRotY);
    const invScaleXZ = 1.0 / Math.max(scaleXZ, 0.5);
    const invScaleY = 1.0 / Math.max(scaleY, 0.5);
    const windLocalX = windForceX * cosY;

    // Exact world-space rump root so choreographed Bezier tails NEVER detach from body!
    const rLocalX = s * 0.025 * scaleXZ;
    const rLocalY = 0.155 * rootScale * scaleY + bodyY;
    const rLocalZ = -0.21 * rootScale * scaleXZ;
    const rootWX = kittenPosX + rLocalX * fwdCosY + rLocalZ * fwdSinY;
    const rootWY = rLocalY;
    const rootWZ = kittenPosZ - rLocalX * fwdSinY + rLocalZ * fwdCosY;

    // Precompute 3-beat Tail-Touch Bezier parameters once per frame (zero GC!)
    let ttP1x = 0, ttP1y = 0, ttP1z = 0;
    let ttP2x = 0, ttP2y = 0, ttP2z = 0;
    let ttP3x = 0, ttP3y = 0, ttP3z = 0;
    if (tailTouchBlend > 0.001) {
      const p = clamp(tailTouchProg, 0.0, 1.0);
      const tap1 = Math.exp(-(((p - 0.30) / 0.056) ** 2));
      const tap2 = Math.exp(-(((p - 0.50) / 0.056) ** 2));
      const hold = smoothstep(0.58, 0.68, p) * smoothstep(0.95, 0.84, p);
      const touchFactor = clamp(Math.max(tap1, tap2, hold), 0.0, 1.0);
      const tapBounce = Math.sin(p * Math.PI * 10.0) * 0.03 * (1.0 - hold) * smoothstep(0.14, 0.25, p);

      ttP1x = s * lerp(0.68, 0.88, hold);
      ttP1y = 0.60 + hold * 0.18;
      ttP1z = -0.34;

      ttP2x = s * lerp(0.40, 0.60, hold);
      ttP2y = 1.54 + hold * 0.18 + (tap1 + tap2) * 0.06;
      ttP2z = -0.26;

      ttP3x = s * lerp(0.24, 0.036, touchFactor) + s * tapBounce;
      ttP3y = 1.30 + (tap1 + tap2) * 0.06 - hold * 0.03 + Math.sin(elapsed * 4.2 + tailPhase) * 0.012 * (1.0 - hold);
      ttP3z = -0.15 + s * 0.024 * hold;
    }

    for (let i = 0; i <= SPINE_SEGS; i++) {
      const u = i / SPINE_SEGS;
      const sway1 = Math.sin(elapsed * wagSpeed - u * 2.8 + tailPhase) * wagAmp * (u * u);
      const sway2 = Math.sin(elapsed * (wagSpeed * 1.78) - u * 4.5 + tailPhase * 1.7) * (wagAmp * 0.34) * (u * u * u);
      // Impatient snappy cat-tail lash during sibling jealousy!
      const whipWave =
        jealousFlick > 0.001
          ? Math.sin(elapsed * 8.6 - u * 5.2 + tailPhase) * 0.165 * jealousFlick * Math.pow(u, 1.55)
          : 0.0;
      // Traveling sakura wind-gust ripple along the fluffy upper tail
      const windWave =
        Math.abs(windLocalX) > 0.001
          ? windLocalX * (0.14 + 0.065 * Math.sin(elapsed * 6.8 - u * 5.0 + tailPhase)) * Math.pow(u, 1.75)
          : 0.0;
      const totalSway = sway1 + sway2 + whipWave + windWave;

      // Graceful resting kitten tail: emerges seamlessly from sculpted rump, curves softly out & curls up!
      let lx = s * (0.025 + 0.43 * Math.sin(u * Math.PI * 0.78) + 0.14 * Math.pow(u, 1.4)) + totalSway;
      // Jealous pull-in + affectionate Kitten-to-Kitten inward tail curl toward sibling!
      lx -= s * jealousCurl * 0.24 * (u * u);
      lx -= s * k2kCurl * 0.34 * Math.pow(u, 1.35);
      let ly =
        0.155 * rootScale +
        0.08 * u +
        (0.54 + petLift * 0.11 + k2kCurl * 0.06) * Math.pow(u, 1.65) +
        0.045 * Math.sin(elapsed * 1.4 + u * 2.0 + tailPhase) * u;
      let lz =
        -0.21 * rootScale -
        0.36 * Math.sin(u * Math.PI * 0.65) +
        0.08 * Math.pow(u, 2.2) -
        k2kCurl * 0.06 * Math.sin(u * Math.PI) +
        Math.abs(totalSway) * 0.12;

      // Soft '?' affectionate hook at tip
      if (u > 0.68) {
        const tipU = (u - 0.68) / 0.32;
        lx -= s * (0.095 + k2kCurl * 0.05) * tipU * tipU;
        ly -= 0.035 * tipU * tipU;
      }

      // Duo Action 1: Snuggle — soft affectionate inward twin-curl behind cozy nestled heads
      if (snuggleTailBlend > 0.001) {
        const swaySoft = Math.sin(elapsed * 2.4 + tailPhase) * 0.03;
        evalCubicBezier(
          u,
          rootWX, rootWY, rootWZ,
          s * 0.54, 0.28, -0.34,
          s * 0.30, 0.78, -0.36,
          s * 0.09 + swaySoft * 0.5, 0.96 + swaySoft, -0.24 + s * 0.045,
          tailPt,
        );
        const dx = tailPt.x - kittenPosX;
        const dz = tailPt.z - kittenPosZ;
        const tx = (dx * cosY + dz * sinY) * invScaleXZ;
        const ty = (tailPt.y - bodyY) * invScaleY;
        const tz = (-dx * sinY + dz * cosY) * invScaleXZ;
        lx = lerp(lx, tx, snuggleTailBlend);
        ly = lerp(ly, ty, snuggleTailBlend);
        lz = lerp(lz, tz, snuggleTailBlend);
      }

      // Duo Action 2: Hug — tails curl warmly across behind each other's backs (staggered in Y & Z -> 0 overlap!)
      if (hugTailBlend > 0.001) {
        const hugPulse = Math.sin(elapsed * 2.8 + tailPhase) * 0.022;
        if (s < 0) {
          // Mochi's apricot tail sweeps gently behind Luna's lower back & curls up warmly beside Luna's right side
          evalCubicBezier(
            u,
            rootWX, rootWY, rootWZ,
            -0.24, 0.20, -0.34,
            0.34, 0.30, -0.36,
            0.64 + hugPulse * 0.6, 0.66 + hugPulse, -0.16,
            tailPt,
          );
        } else {
          // Luna's lavender tail sweeps behind Mochi's back (staggered Y+0.14, Z-0.14 -> 0 overlap) & curls up beside Mochi!
          evalCubicBezier(
            u,
            rootWX, rootWY, rootWZ,
            0.24, 0.30, -0.48,
            -0.34, 0.44, -0.50,
            -0.64 - hugPulse * 0.6, 0.70 + hugPulse, -0.16,
            tailPt,
          );
        }
        const dx = tailPt.x - kittenPosX;
        const dz = tailPt.z - kittenPosZ;
        const tx = (dx * cosY + dz * sinY) * invScaleXZ;
        const ty = (tailPt.y - bodyY) * invScaleY;
        const tz = (-dx * sinY + dz * cosY) * invScaleXZ;
        lx = lerp(lx, tx, hugTailBlend);
        ly = lerp(ly, ty, hugTailBlend);
        lz = lerp(lz, tz, hugTailBlend);
      }

      // Duo Action 3: TailTouch — playful sweep up, 2 cute tip-to-tip taps, then intertwined heart-touch pose!
      if (tailTouchBlend > 0.001) {
        evalCubicBezier(
          u,
          rootWX, rootWY, rootWZ,
          ttP1x, ttP1y, ttP1z,
          ttP2x, ttP2y, ttP2z,
          ttP3x, ttP3y, ttP3z,
          tailPt,
        );
        const dx = tailPt.x - kittenPosX;
        const dz = tailPt.z - kittenPosZ;
        const tx = (dx * cosY + dz * sinY) * invScaleXZ;
        const ty = (tailPt.y - bodyY) * invScaleY;
        const tz = (-dx * sinY + dz * cosY) * invScaleXZ;
        lx = lerp(lx, tx, tailTouchBlend);
        ly = lerp(ly, ty, tailTouchBlend);
        lz = lerp(lz, tz, tailTouchBlend);
      }

      // Depart Wistful Phantom Tail-Brush (framed cleanly in open sky between Mochi & starlit Luna!)
      if (departTailBlend > 0.001) {
        const wistSway = Math.sin(elapsed * 1.55 + tailPhase) * 0.018;
        if (s < 0) {
          evalCubicBezier(
            u,
            rootWX, rootWY, rootWZ,
            -0.38, 0.48, -0.28,
            -0.06, 1.38, -0.22,
            0.22, 1.22 + wistSway, -0.15,
            tailPt,
          );
        } else {
          evalCubicBezier(
            u,
            rootWX, rootWY, rootWZ,
            0.94, 0.52, -0.44,
            0.66, 1.42, -0.30,
            0.30, 1.24 + wistSway, -0.19,
            tailPt,
          );
        }
        const dx = tailPt.x - kittenPosX;
        const dz = tailPt.z - kittenPosZ;
        const tx = (dx * cosY + dz * sinY) * invScaleXZ;
        const ty = (tailPt.y - bodyY) * invScaleY;
        const tz = (-dx * sinY + dz * cosY) * invScaleXZ;
        lx = lerp(lx, tx, departTailBlend);
        ly = lerp(ly, ty, departTailBlend);
        lz = lerp(lz, tz, departTailBlend);
      }

      // Two-Cat Nuzzle Climax: Clean iconic symmetrical Heart Arc meeting tip-to-tip at top cusp (ZERO X-overlap!)
      if (nuzzleBlend > 0.001) {
        // Parametric heart upper-lobe curve in shared group space centered at X = 0:
        // u=0: tail root at (s*0.42, 0.16, -0.21)
        // u=0.42: wide graceful heart flank (s*0.86, 0.92, -0.32)
        // u=0.76: tall rounded upper heart lobe (s*0.48, 1.56, -0.32)
        // u=1.00: kisses sibling's tail tip cleanly at top center dip (s*0.052, 1.33, -0.30)
        const sinArch = Math.sin(u * Math.PI);
        const hbX = s * (
          0.42 * (1.0 - u) +
          0.56 * Math.sin(u * Math.PI * 0.88) +
          0.052 * Math.pow(u, 2.0) -
          0.20 * Math.pow(u, 3.0)
        );
        const hbY =
          0.16 +
          1.46 * Math.sin(u * Math.PI * 0.64) -
          0.19 * Math.pow(Math.max(0.0, u - 0.64) / 0.36, 1.9) +
          Math.sin(elapsed * 2.1 + u * 3.0) * 0.012 * u;
        const hbZ = -0.22 - 0.13 * sinArch - 0.04 * u;

        const dx = hbX - kittenPosX;
        const dz = hbZ - kittenPosZ;
        heartPt.set(
          dx * cosY + dz * sinY,
          hbY,
          -dx * sinY + dz * cosY,
        );

        lx = lerp(lx, heartPt.x, nuzzleBlend);
        ly = lerp(ly, heartPt.y, nuzzleBlend);
        lz = lerp(lz, heartPt.z, nuzzleBlend);
      }

      spinePts[i].set(lx, ly, lz);
    }

    // Parallel-transport (Bishop) frame along the spine -> zero twist/pinch artifacts
    tangent.subVectors(spinePts[1], spinePts[0]).normalize();
    if (Math.abs(tangent.y) < 0.92) {
      frameN.set(0, 1, 0).cross(tangent).normalize();
    } else {
      frameN.set(1, 0, 0).cross(tangent).normalize();
    }
    frameB.crossVectors(tangent, frameN).normalize();
    prevTangent.copy(tangent);

    for (let i = 0; i <= SPINE_SEGS; i++) {
      if (i > 0) {
        if (i < SPINE_SEGS) {
          tangent.subVectors(spinePts[i + 1], spinePts[i - 1]).normalize();
        } else {
          tangent.subVectors(spinePts[i], spinePts[i - 1]).normalize();
        }
        rotAxis.crossVectors(prevTangent, tangent);
        const sinA = rotAxis.length();
        if (sinA > 1e-5) {
          rotAxis.divideScalar(sinA);
          const angle = Math.acos(clamp(prevTangent.dot(tangent), -1.0, 1.0));
          _qA.setFromAxisAngle(rotAxis, angle);
          frameN.applyQuaternion(_qA).normalize();
          frameB.crossVectors(tangent, frameN).normalize();
        }
        prevTangent.copy(tangent);
      }

      const center = spinePts[i];
      const rad = radii[i];
      const ringOffset = i * RADIAL;

      for (let j = 0; j < RADIAL; j++) {
        const c = cosTable[j];
        const sn = sinTable[j];
        const nx = frameN.x * c + frameB.x * sn;
        const ny = frameN.y * c + frameB.y * sn;
        const nz = frameN.z * c + frameB.z * sn;
        const v3 = (ringOffset + j) * 3;
        positions[v3] = center.x + nx * rad;
        positions[v3 + 1] = center.y + ny * rad;
        positions[v3 + 2] = center.z + nz * rad;
        normals[v3] = nx;
        normals[v3 + 1] = ny;
        normals[v3 + 2] = nz;
      }
    }

    // Rounded hemispherical plush tail tip cap
    const tipCenter = spinePts[SPINE_SEGS];
    const tipRad = radii[SPINE_SEGS];
    for (let cStep = 1; cStep <= CAP_RINGS; cStep++) {
      const phi = (cStep / (CAP_RINGS + 1)) * (Math.PI * 0.5);
      const ringRad = tipRad * Math.cos(phi);
      const forward = tipRad * Math.sin(phi);
      const ringOffset = (SPINE_SEGS + cStep) * RADIAL;
      const cosPhi = Math.cos(phi);
      const sinPhi = Math.sin(phi);

      for (let j = 0; j < RADIAL; j++) {
        const c = cosTable[j];
        const sn = sinTable[j];
        const rx = frameN.x * c + frameB.x * sn;
        const ry = frameN.y * c + frameB.y * sn;
        const rz = frameN.z * c + frameB.z * sn;

        const nx = rx * cosPhi + tangent.x * sinPhi;
        const ny = ry * cosPhi + tangent.y * sinPhi;
        const nz = rz * cosPhi + tangent.z * sinPhi;

        const v3 = (ringOffset + j) * 3;
        positions[v3] = tipCenter.x + rx * ringRad + tangent.x * forward;
        positions[v3 + 1] = tipCenter.y + ry * ringRad + tangent.y * forward;
        positions[v3 + 2] = tipCenter.z + rz * ringRad + tangent.z * forward;
        normals[v3] = nx;
        normals[v3 + 1] = ny;
        normals[v3 + 2] = nz;
      }
    }

    const a3 = apexIdx * 3;
    positions[a3] = tipCenter.x + tangent.x * tipRad;
    positions[a3 + 1] = tipCenter.y + tangent.y * tipRad;
    positions[a3 + 2] = tipCenter.z + tangent.z * tipRad;
    normals[a3] = tangent.x;
    normals[a3 + 1] = tangent.y;
    normals[a3 + 2] = tangent.z;

    posAttr.needsUpdate = true;
    normAttr.needsUpdate = true;
  }

  return {
    mesh: group,
    updateSpine,
    dispose() {
      geo.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
//  Lightweight Pre-Allocated 24-Particle 3D Golden Heart & Star-Ember Emitter
//  Rises softly above petted kitten's head (and during nuzzle climax); 0 GC!
// ---------------------------------------------------------------------------

function createPetEmberSystem(isDepart) {
  const COUNT = 24;
  const positions = new Float32Array(COUNT * 3);
  const colors = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const alphas = new Float32Array(COUNT);
  const kinds = new Float32Array(COUNT);
  const rotations = new Float32Array(COUNT);

  const particles = Array.from({ length: COUNT }, () => ({
    active: false,
    age: 0,
    life: 1.8,
    x: 0,
    y: -10,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    baseSize: 0.24,
    phase: 0,
    kind: 0,
    rotSpeed: 0,
    r: 1.0,
    g: 0.82,
    b: 0.36,
  }));

  for (let i = 0; i < COUNT; i++) {
    positions[i * 3 + 1] = -10.0;
    alphas[i] = 0.0;
  }

  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const kindAttr = new THREE.BufferAttribute(kinds, 1);
  const rotAttr = new THREE.BufferAttribute(rotations, 1);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  kindAttr.setUsage(THREE.DynamicDrawUsage);
  rotAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('aColor', colAttr);
  geo.setAttribute('aSize', sizeAttr);
  geo.setAttribute('aAlpha', alphaAttr);
  geo.setAttribute('aKind', kindAttr);
  geo.setAttribute('aRot', rotAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.35, 0), 3.0);

  const pixelRatio =
    typeof window !== 'undefined' && typeof window.devicePixelRatio === 'number'
      ? Math.min(window.devicePixelRatio, 2.0)
      : 1.0;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aKind;
      attribute float aRot;

      uniform float uPixelRatio;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vRot;

      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vKind = aKind;
        vRot = aRot;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        if (aAlpha <= 0.004 || mvPos.z >= -0.05) {
          gl_PointSize = 0.0;
          gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          return;
        }
        float perspective = 340.0 / max(-mvPos.z, 0.85);
        gl_PointSize = clamp(aSize * perspective * uPixelRatio, 4.0, 56.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;

      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;
      varying float vRot;

      float sdHeart(vec2 p) {
        p.x = abs(p.x);
        if (p.y + p.x > 1.0) {
          vec2 d = p - vec2(0.25, 0.75);
          return sqrt(dot(d, d)) - 0.35355339;
        }
        vec2 d1 = p - vec2(0.0, 1.0);
        vec2 d2 = p - 0.5 * max(p.x + p.y, 0.0);
        return sqrt(min(dot(d1, d1), dot(d2, d2))) * sign(p.x - p.y);
      }

      void main() {
        if (vAlpha <= 0.004) discard;
        // Orient +y UP so heart lobes sit on top and cute tip points cleanly down
        vec2 raw = vec2(gl_PointCoord.x - 0.5, 0.5 - gl_PointCoord.y);
        float radialMask = smoothstep(0.50, 0.32, length(raw));
        if (radialMask <= 0.002) discard;

        float cr = cos(vRot);
        float sr = sin(vRot);
        vec2 p = vec2(raw.x * cr - raw.y * sr, raw.x * sr + raw.y * cr);

        vec3 col;
        float alpha;

        if (vKind < 0.5) {
          // Plump glowing warm golden 3D Heart-Ember (rich amber-gold, crisp unclipped heart silhouette)
          vec2 q = p * 2.08 + vec2(0.0, 0.55);
          float d = sdHeart(q);
          float core = smoothstep(0.055, -0.075, d);
          float halo = exp(-max(d, 0.0) * 5.6) * 0.44;
          float gloss = exp(-length(p - vec2(-0.10, 0.11)) * 10.0) * core * 0.28;
          col = vColor * (core * 1.04 + halo * 0.62) + vec3(1.0, 0.92, 0.68) * gloss;
          alpha = clamp((core * 0.95 + halo * 0.54) * vAlpha * radialMask, 0.0, 1.0);
        } else {
          // Twinkling 4-point warm golden Star-Ember
          vec2 sp = p * 2.25;
          float crossA = exp(-abs(sp.x) * 8.5) * exp(-abs(sp.y) * 2.15);
          float crossB = exp(-abs(sp.y) * 8.5) * exp(-abs(sp.x) * 2.15);
          float orb = exp(-dot(sp, sp) * 6.8);
          float shape = clamp((crossA + crossB) * 0.88 + orb * 0.82, 0.0, 1.22);
          col = vColor * (shape * 1.06);
          alpha = clamp(shape * vAlpha * radialMask, 0.0, 1.0);
        }

        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'kitten-pet-embers';
  points.frustumCulled = false;
  points.renderOrder = 6;
  points.visible = false;

  let cursor = 0;

  function spawn(originX, originY, originZ, presetId, windForceX, style = 'default') {
    // Pick first inactive slot, or recycle oldest cursor slot cleanly (always <= 24!)
    let slot = null;
    for (let i = 0; i < COUNT; i++) {
      const idx = (cursor + i) % COUNT;
      if (!particles[idx].active) {
        slot = particles[idx];
        cursor = (idx + 1) % COUNT;
        break;
      }
    }
    if (!slot) {
      slot = particles[cursor];
      cursor = (cursor + 1) % COUNT;
    }

    const starThreshold =
      style === 'kiss' ? 0.86 :
      style === 'snuggle' ? 0.78 :
      style === 'tailTouch' ? 0.44 :
      style === 'depart' ? 0.25 :
      0.64;
    const isStar = Math.random() > starThreshold;
    const angle = Math.random() * Math.PI * 2.0;
    const spread =
      style === 'kiss' ? 0.04 + Math.random() * 0.14 :
      style === 'tailTouch' ? 0.05 + Math.random() * 0.16 :
      0.08 + Math.random() * 0.24;

    slot.active = true;
    slot.age = 0.0;
    slot.life = style === 'depart' ? 1.85 + Math.random() * 0.75 : 1.45 + Math.random() * 0.85;
    slot.x = originX + Math.cos(angle) * spread;
    slot.y = originY + (Math.random() - 0.35) * (style === 'kiss' ? 0.10 : 0.16);
    slot.z = originZ + Math.sin(angle) * spread * 0.85;
    slot.vx = Math.cos(angle) * (style === 'kiss' ? 0.08 + Math.random() * 0.09 : 0.04 + Math.random() * 0.07) + windForceX * 0.12;
    slot.vy = style === 'depart' ? 0.22 + Math.random() * 0.14 : 0.36 + Math.random() * 0.22;
    slot.vz = Math.sin(angle) * (0.03 + Math.random() * 0.06);
    slot.baseSize =
      style === 'depart'
        ? 0.18 + Math.random() * 0.08
        : isStar
          ? 0.21 + Math.random() * 0.11
          : (style === 'kiss' ? 0.28 : 0.26) + Math.random() * 0.12;
    slot.phase = Math.random() * Math.PI * 2.0;
    slot.kind = isStar ? 1.0 : 0.0;
    slot.rotSpeed = isStar ? (Math.random() > 0.5 ? 1 : -1) * 1.15 : 0.0;

    if (isDepart || style === 'depart') {
      // Soft warm silver-gold shimmer embers for depart mode
      const silverGlint = Math.random() < 0.45;
      slot.r = silverGlint ? 0.82 : 1.0;
      slot.g = silverGlint ? 0.89 : 0.86;
      slot.b = silverGlint ? 1.0 : 0.58;
    } else if (style === 'kiss') {
      // Warm golden & blush-pink 3D hearts bursting from their kiss!
      const blushPink = Math.random() < 0.58;
      slot.r = 1.0;
      slot.g = blushPink ? 0.54 + Math.random() * 0.14 : 0.84;
      slot.b = blushPink ? 0.66 + Math.random() * 0.14 : 0.36;
    } else if (style === 'hug') {
      // Warm rose-gold heart & star embers rising from their cozy hug
      const roseGold = Math.random() < 0.55;
      slot.r = 1.0;
      slot.g = roseGold ? 0.68 : 0.84;
      slot.b = roseGold ? 0.60 : 0.42;
    } else if (style === 'tailTouch') {
      // Sparkling golden heart/star embers kissed with soft apricot/lavender tip glint
      const pick = Math.random();
      if (pick < 0.62) {
        slot.r = 1.0; slot.g = 0.84; slot.b = 0.36;
      } else if (pick < 0.82) {
        slot.r = 1.0; slot.g = 0.68; slot.b = 0.44;
      } else {
        slot.r = 0.86; slot.g = 0.78; slot.b = 1.0;
      }
    } else if (presetId === 'luna') {
      // Champagne-gold kissed with rose-starlight for Luna
      const roseKiss = Math.random() < 0.38;
      slot.r = 1.0;
      slot.g = roseKiss ? 0.70 : 0.84;
      slot.b = roseKiss ? 0.76 : 0.40;
    } else {
      // Warm honey-amber & sunlit peach-gold for Mochi
      const peachKiss = Math.random() < 0.35;
      slot.r = 1.0;
      slot.g = peachKiss ? 0.68 : 0.82;
      slot.b = peachKiss ? 0.38 : 0.28;
    }
  }

  function update(dt, elapsed, windForceX) {
    let activeCount = 0;
    for (let i = 0; i < COUNT; i++) {
      const p = particles[i];
      const i3 = i * 3;
      if (!p.active) {
        alphas[i] = 0.0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        alphas[i] = 0.0;
        positions[i3 + 1] = -10.0;
        continue;
      }

      activeCount += 1;
      const u = p.age / p.life;
      const wobble = Math.sin(elapsed * 3.1 + p.phase) * 0.14;
      p.x += (p.vx + wobble * 0.55 + windForceX * 0.22) * dt;
      p.y += p.vy * (1.0 - 0.32 * u) * dt;
      p.z += (p.vz + Math.cos(elapsed * 2.5 + p.phase) * 0.06) * dt;

      const fadeIn = smoothstep(0.0, 0.16, u);
      const fadeOut = smoothstep(1.0, 0.58, u);
      const twinkle = 0.84 + 0.16 * Math.sin(elapsed * 7.2 + p.phase);
      const popScale = lerp(0.55, 1.08, smoothstep(0.0, 0.24, u)) * lerp(1.0, 0.68, smoothstep(0.55, 1.0, u));

      positions[i3] = p.x;
      positions[i3 + 1] = p.y;
      positions[i3 + 2] = p.z;
      colors[i3] = p.r;
      colors[i3 + 1] = p.g;
      colors[i3 + 2] = p.b;
      sizes[i] = p.baseSize * popScale;
      alphas[i] = fadeIn * fadeOut * twinkle * 0.92;
      kinds[i] = p.kind;
      rotations[i] =
        p.kind < 0.5
          ? Math.sin(elapsed * 2.6 + p.phase) * 0.22
          : p.age * p.rotSpeed + p.phase;
    }

    points.visible = activeCount > 0;
    if (activeCount > 0 || posAttr.needsUpdate) {
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      kindAttr.needsUpdate = true;
      rotAttr.needsUpdate = true;
    }
  }

  function dispose() {
    geo.dispose();
    mat.dispose();
  }

  return {
    points,
    spawn,
    update,
    dispose,
  };
}

// ---------------------------------------------------------------------------
//  Assemble One Complete Articulated Sculpted Kitten
// ---------------------------------------------------------------------------

function buildKittenRig(preset, { envMap, ghostMode = false, sharedHeadBase, sharedBodyBase }) {
  const root = new THREE.Group();
  root.name = `kitten-${preset.id}`;

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const { material: furMaterial, uniforms: furUniforms, depthPrepassMat } = createVelvetFurMaterial(
    preset,
    envMap,
    ghostMode,
  );

  // 1. Sculpted Head (shared ZBrush-smooth SDF base + fast per-kitten ear silhouette morph!)
  const innerEarSDF = makeInnerEarSDF(preset);
  const headGeo = paintPolishedSDFMesh(sharedHeadBase, makeHeadPainter(preset, innerEarSDF));
  if (preset.id === 'luna') {
    // Sub-millisecond smooth ear-tip lift so Luna keeps her delicate taller twilight ears without re-baking SDF
    const pos = headGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const earLift = smoothstep(0.28, 0.58, y) * smoothstep(0.15, 0.28, Math.abs(x));
      if (earLift > 0.001) {
        pos.setXY(i, x - Math.sign(x) * 0.010 * earLift, y + 0.028 * earLift);
      }
    }
    pos.needsUpdate = true;
  }

  // 2. Sculpted Sitting Body (shared polished SDF base -> ultra-fast startup!)
  const bodyGeo = paintPolishedSDFMesh(sharedBodyBase, makeBodyPainter(preset));

  const bodyScale = preset.bodyScale;
  const bodyMount = new THREE.Group();
  bodyMount.position.y = 0.48 * bodyScale;
  bodyMount.scale.setScalar(bodyScale);
  bodyGroup.add(bodyMount);

  const bodyMesh = new THREE.Mesh(bodyGeo, furMaterial);
  bodyMesh.name = `${preset.id}-body`;
  bodyMesh.castShadow = !ghostMode;
  bodyMesh.receiveShadow = !ghostMode;
  if (depthPrepassMat) {
    const bodyPre = new THREE.Mesh(bodyGeo, depthPrepassMat);
    bodyPre.renderOrder = 1;
    bodyMesh.renderOrder = 2;
    bodyMount.add(bodyPre);
  }
  bodyMount.add(bodyMesh);

  const toeBeans = createToeBeanGroups(preset, ghostMode);
  if (ghostMode) {
    toeBeans.leftPivot.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
    toeBeans.rightPivot.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
  }
  bodyMount.add(toeBeans.leftPivot, toeBeans.rightPivot);

  // 3. Snug Velvet Ribbon Collar + Sculpted Back Bow + Satin Antique-Brass Star-Bell
  const collar = createCollarAndBell(preset, envMap, ghostMode);
  collar.group.position.set(0.0, 0.575 * (bodyScale / 0.78), 0.025);
  collar.group.scale.setScalar(bodyScale / 0.78);
  if (ghostMode) {
    collar.group.traverse((o) => {
      if (o.isMesh) {
        o.renderOrder = 2;
        if (o.material) o.material.depthWrite = false;
      }
    });
  }
  bodyGroup.add(collar.group);

  // 4. Articulated Head Pivot + Sculpted Head + Dual-Layer Pixar Jewel Eyes + Facial Charm
  const headPivot = new THREE.Group();
  headPivot.position.set(0.0, 0.605 * (bodyScale / 0.78), 0.025);
  bodyGroup.add(headPivot);

  const headContent = new THREE.Group();
  headContent.position.set(0.0, 0.265 * (preset.headScale / 0.78), 0.02);
  headContent.scale.setScalar(preset.headScale);
  headPivot.add(headContent);

  const headMesh = new THREE.Mesh(headGeo, furMaterial);
  headMesh.name = `${preset.id}-head`;
  headMesh.castShadow = !ghostMode;
  headMesh.receiveShadow = !ghostMode;
  if (depthPrepassMat) {
    const headPre = new THREE.Mesh(headGeo, depthPrepassMat);
    headPre.renderOrder = 1;
    headMesh.renderOrder = 2;
    headContent.add(headPre);
  }
  headContent.add(headMesh);

  // Dual-Layer Pixar Jewel Eyes nestled snugly inside sculpted SDF eye sockets
  const eyeLeft = createPixarEyeRig(preset, envMap, false, ghostMode);
  eyeLeft.group.position.set(-0.215, -0.028, 0.352);
  eyeLeft.group.rotation.y = -0.22;
  eyeLeft.group.rotation.x = 0.04;
  if (ghostMode) eyeLeft.group.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
  headContent.add(eyeLeft.group);

  const eyeRight = createPixarEyeRig(preset, envMap, true, ghostMode);
  eyeRight.group.position.set(0.215, -0.028, 0.352);
  eyeRight.group.rotation.y = 0.22;
  eyeRight.group.rotation.x = 0.04;
  if (ghostMode) eyeRight.group.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
  headContent.add(eyeRight.group);

  const faceCharm = createFacialCharm(preset, ghostMode);
  if (ghostMode) faceCharm.group.traverse((o) => { if (o.isMesh) o.renderOrder = 3; });
  headContent.add(faceCharm.group);

  // 5. Articulated Multi-Segment Curling 3D Spline Tail
  const tail = createArticulatedTail(preset, furMaterial, depthPrepassMat);
  bodyGroup.add(tail.mesh);

  const hitMeshes = [headMesh, bodyMesh];

  const state = {
    baseX: 0,
    baseZ: 0,
    baseRotY: 0,
    curX: 0,
    curZ: 0,
    curRotY: 0,
    headQuat: new THREE.Quaternion(),
    gazeX: 0,
    gazeY: 0,
    petTarget: 0,
    petSmooth: 0,
    happyArc: 0,
    pupilScale: 1.0,
    blinkTimer: preset.id === 'mochi' ? 3.8 : 5.4,
    blinkPhase: -1,
    blinkDuration: 0.16,
    doubleBlinkPending: false,
    earTwitchTimer: preset.id === 'mochi' ? 4.4 : 2.9,
    earTwitchAmt: 0,
    earTwitchSide: preset.id === 'mochi' ? -1 : 1, // -1 left ear, +1 right ear, 0 both
    curiousTimer: preset.id === 'mochi' ? 3.6 : 9.4,
    curiousElapsed: -1,
    curiousDuration: 2.1,
    curiousDir: preset.id === 'mochi' ? 1 : -1,
    curiousBlend: 0,
    pokeBounce: 0,
    pokeVel: 0,
    notePulse: 0,
    notePitch: 0.5,
    bellAngle: 0,
    bellVel: 0,
    jealousSmooth: 0,
    jealousHopPhase: -1,
    jealousHopCooldown: 0,
    crouchSmooth: 0,
    batSide: preset.side === 'left' ? 'right' : 'left',
    batProgress: 0,
    batActive: false,
    waveTimer: 0,
    waveDuration: 4.4,
    emberAccum: 0,
    tailPhase: preset.id === 'mochi' ? 0.0 : 1.85,
  };

  function triggerSlowBlink(duration = 0.28) {
    state.blinkPhase = 0;
    state.blinkDuration = duration;
    state.blinkTimer = 4.6 + Math.random() * 2.8;
  }

  function triggerEarTwitch(side = 0) {
    state.earTwitchAmt = 1.0;
    state.earTwitchSide = side === -1 || side === 1 ? side : Math.random() < 0.5 ? -1 : 1;
  }

  function applyPawVisual(sideKey, pitchRad, yawRad, liftY) {
    const u = sideKey === 'L' ? furUniforms.uPawAnimL.value : furUniforms.uPawAnimR.value;
    u.set(pitchRad, yawRad, liftY);
    const piv = sideKey === 'L' ? toeBeans.leftPivot : toeBeans.rightPivot;
    piv.rotation.set(-pitchRad, yawRad, 0);
    piv.position.y = 0.05 + liftY;
  }

  function dispose() {
    headGeo.dispose();
    bodyGeo.dispose();
    furMaterial.dispose();
    if (depthPrepassMat) depthPrepassMat.dispose();
    eyeLeft.dispose();
    eyeRight.dispose();
    faceCharm.dispose();
    collar.dispose();
    toeBeans.dispose();
    tail.dispose();
  }

  return {
    preset,
    root,
    bodyGroup,
    headPivot,
    headContent,
    headMesh,
    bodyMesh,
    furMaterial,
    furUniforms,
    eyeLeft,
    eyeRight,
    faceCharm,
    collar,
    toeBeans,
    tail,
    hitMeshes,
    state,
    ghostMode,
    triggerSlowBlink,
    triggerEarTwitch,
    applyPawVisual,
    dispose,
  };
}

// ---------------------------------------------------------------------------
//  Public Factory: createTwinKittens({ mode, envMap })
// ---------------------------------------------------------------------------

export function createTwinKittens({ mode = 'melody', envMap = null } = {}) {
  const isDepart = mode === 'depart';
  const group = new THREE.Group();
  group.name = isDepart ? 'twin-kittens-depart' : 'twin-kittens-melody';

  // Unpack pre-baked ZBrush-smooth SDF base meshes (zero runtime MarchingCubes, < 3ms cold!)
  const { head: sharedHeadBase, body: sharedBodyBase } = getKittenBaseMeshes();

  const leftKitten = buildKittenRig(KITTEN_PRESETS.mochi, {
    envMap,
    ghostMode: false,
    sharedHeadBase,
    sharedBodyBase,
  });
  const rightKitten = buildKittenRig(KITTEN_PRESETS.luna, {
    envMap,
    ghostMode: isDepart,
    sharedHeadBase,
    sharedBodyBase,
  });

  if (isDepart) {
    // Depart (Blue-Hour Farewell): Mochi sits serenely near pier edge looking out over receding dawn sea;
    // Luna's translucent starlit silhouette lingers gently in memory slightly behind and to the right.
    leftKitten.state.baseX = -0.22;
    leftKitten.state.baseZ = 0.16;
    leftKitten.state.baseRotY = -0.16;

    rightKitten.state.baseX = 0.72;
    rightKitten.state.baseZ = -0.34;
    rightKitten.state.baseRotY = -0.24;
  } else {
    // Melody (Moonlit Sanctuary): Mochi (-0.62) & Luna (+0.62) sit affectionately facing slightly inward!
    leftKitten.state.baseX = -0.62;
    leftKitten.state.baseZ = 0.04;
    leftKitten.state.baseRotY = 0.20;

    rightKitten.state.baseX = 0.62;
    rightKitten.state.baseZ = 0.04;
    rightKitten.state.baseRotY = -0.20;
  }

  for (const k of [leftKitten, rightKitten]) {
    k.state.curX = k.state.baseX;
    k.state.curZ = k.state.baseZ;
    k.state.curRotY = k.state.baseRotY;
    k.root.position.set(k.state.curX, 0, k.state.curZ);
    k.root.rotation.y = k.state.curRotY;
    group.add(k.root);
  }

  // Lightweight pre-allocated 24-particle 3D Golden Heart & Star-Ember Emitter
  const petEmbers = createPetEmberSystem(isDepart);
  group.add(petEmbers.points);

  let lookTarget = null;
  const prevLookTarget = new THREE.Vector3();
  let hasPrevLookTarget = false;
  let lookActiveTimer = 0;

  let toyTarget = null;
  let toyOnBat = null;
  let toyBatCooldown = 0;

  let petSide = 'none';
  let petIntensity = 0;
  let soloPetTimer = 0;
  let soloPetOwner = null;
  let jealousFiredForEpisode = false;
  let jealousSide = null;
  const jealousCallbacks = [];

  let nuzzleTimer = 0;
  let nuzzleDuration = 6.5;
  let nuzzleBlend = 0;
  let nuzzleEmberAccum = 0;

  // Spontaneous Kitten-to-Kitten Moments (~8-12s cycle alternating glance & duo mini-episodes in Melody mode)
  let k2kTimer = 8.2;
  let k2kActive = false;
  let k2kElapsed = 0;
  const k2kDuration = 3.2;
  let k2kBlend = 0;
  let k2kBlinkArc = 0;
  let nextSpontaneousIsDuo = false;

  // 4 Pixar Duo-Kitten Affection Interactions ('snuggle' | 'hug' | 'tailTouch' | 'kiss')
  const INTERACTION_TYPES = ['snuggle', 'hug', 'tailTouch', 'kiss'];
  const INTERACTION_DURATIONS = {
    snuggle: 3.8,
    hug: 4.2,
    tailTouch: 3.8,
    kiss: 3.6,
  };
  const SPONTANEOUS_ORDER = ['snuggle', 'tailTouch', 'kiss', 'hug'];
  const DEPART_INTERACTION_DURATION = 4.2;

  let interactionActive = false;
  let interactionType = null;
  let interactionElapsed = 0;
  let interactionDuration = 3.8;
  let interactionSource = 'user'; // 'user' | 'auto-idle'
  let lastInteractionType = null;
  let autoCycleIdx = 0;
  let spontaneousCycleIdx = 0;

  // Smoothly damped per-interaction weights (zero pops on switch or interruption!)
  let snuggleW = 0.0;
  let hugW = 0.0;
  let tailTouchW = 0.0;
  let kissW = 0.0;
  let departDuoW = 0.0;
  let hugSqueezeW = 0.0;
  let kissBeat1W = 0.0;
  let kissBeat2W = 0.0;
  let activeProgCache = 0.0;
  let tailTouchProgCache = 0.0;
  let beat1Fired = false;
  let beat2Fired = false;
  let interactionEmberAccum = 0.0;

  // Tender Depart Memory Glance (Mochi occasionally glances softly toward Luna's starlit silhouette)
  let departGlanceTimer = 6.4;
  let departGlanceActive = false;
  let departGlanceElapsed = 0;
  const departGlanceDuration = 3.5;
  let departGlanceBlend = 0;
  let departGlanceBlink = 0;

  // External Wind Gusts & Piano Audio Melodic Sway (safe no-op defaults if uncalled)
  let windStrengthTarget = 0.0;
  let windDirTarget = 1.0;
  let windStrengthSmooth = 0.0;
  let windDirSmooth = 1.0;
  let prevWindStrength = 0.0;

  let audioLevelTarget = 0.0;
  let audioLevelSmooth = 0.0;
  let audioSwayPhase = 0.0;

  const hitMeshes = {
    left: leftKitten.hitMeshes,
    right: rightKitten.hitMeshes,
  };

  function poseInitialTails() {
    for (const k of [leftKitten, rightKitten]) {
      k.tail.updateSpine({
        elapsed: 0,
        wagSpeed: 1.55,
        wagAmp: 0.075,
        jealousCurl: 0,
        jealousFlick: 0,
        k2kCurl: 0,
        windForceX: 0,
        petLift: 0,
        nuzzleBlend: 0,
        kittenPosX: k.state.curX,
        kittenPosZ: k.state.curZ,
        kittenRotY: k.state.curRotY,
        tailPhase: k.state.tailPhase,
      });
    }
  }
  poseInitialTails();

  // -------------------------------------------------------------------------
  //  Controller Methods
  // -------------------------------------------------------------------------

  function setLookTarget(vec3OrNull) {
    if (!vec3OrNull) {
      lookTarget = null;
      hasPrevLookTarget = false;
      return;
    }
    const nx = vec3OrNull.x || 0;
    const ny = vec3OrNull.y || 0;
    const nz = vec3OrNull.z || 0;
    if (!lookTarget) lookTarget = new THREE.Vector3();
    lookTarget.set(nx, ny, nz);

    // Distinguish active user pointer/target motion from static resting lookTarget passed every frame
    if (hasPrevLookTarget) {
      const moved = prevLookTarget.distanceTo(lookTarget);
      if (moved > 0.065) {
        lookActiveTimer = Math.max(lookActiveTimer, 1.8);
        if (moved > 0.24) {
          k2kActive = false;
          departGlanceActive = false;
          if (interactionActive && interactionSource === 'auto-idle') {
            interactionActive = false;
          }
        }
      }
    }
    prevLookTarget.copy(lookTarget);
    hasPrevLookTarget = true;
  }

  function setWind(strength = 0, dirX = 1) {
    const s = typeof strength === 'number' && Number.isFinite(strength) ? clamp(strength, 0.0, 1.5) : 0.0;
    const d = typeof dirX === 'number' && Number.isFinite(dirX) ? clamp(dirX, -1.0, 1.0) : 1.0;
    windStrengthTarget = s;
    if (Math.abs(d) > 0.01) {
      windDirTarget = d;
    }
  }

  function setAudioLevel(amp = 0) {
    const raw = amp && typeof amp === 'object' ? amp.rms : amp;
    audioLevelTarget = typeof raw === 'number' && Number.isFinite(raw) ? clamp(raw, 0.0, 1.0) : 0.0;
  }

  function setSkyColors(ambientColor, rimColor, rimStrength) {
    const hasAmb = ambientColor !== undefined && ambientColor !== null;
    const hasRim = rimColor !== undefined && rimColor !== null;
    const hasStr = typeof rimStrength === 'number' && Number.isFinite(rimStrength);

    if (hasAmb) _colA.set(ambientColor);
    if (hasRim) _colB.set(rimColor);
    const clampedRim = hasStr ? clamp(rimStrength, 0.0, 1.35) : null;

    for (const k of [leftKitten, rightKitten]) {
      if (hasAmb) {
        k.furUniforms.uAmbientColor.value.copy(_colA);
        k.eyeLeft.irisUniforms.uAmbientColor.value.copy(_colA);
        k.eyeRight.irisUniforms.uAmbientColor.value.copy(_colA);
      }
      if (hasRim) {
        k.furUniforms.uRimColor.value.copy(_colB);
        k.eyeLeft.irisUniforms.uRimColor.value.copy(_colB);
        k.eyeRight.irisUniforms.uRimColor.value.copy(_colB);
      }
      if (clampedRim !== null) {
        k.furUniforms.uRimStrength.value = clampedRim;
        k.eyeLeft.irisUniforms.uRimStrength.value = clampedRim;
        k.eyeRight.irisUniforms.uRimStrength.value = clampedRim;
      }
    }
  }

  function setPetting(side, intensity) {
    const normalizedSide =
      side === 'left' || side === 'right' || side === 'both' ? side : 'none';
    const rawInt =
      typeof intensity === 'number' && Number.isFinite(intensity)
        ? clamp(intensity, 0.0, 1.0)
        : normalizedSide === 'none'
          ? 0.0
          : 1.0;

    const prevSide = petSide;
    petSide = rawInt <= 0.01 ? 'none' : normalizedSide;
    petIntensity = petSide === 'none' ? 0.0 : rawInt;

    leftKitten.state.petTarget =
      petSide === 'left' || petSide === 'both' ? petIntensity : 0.0;
    rightKitten.state.petTarget =
      petSide === 'right' || petSide === 'both' ? petIntensity : 0.0;

    if (petSide !== 'none') {
      k2kActive = false;
      departGlanceActive = false;
      interactionActive = false;
    }

    if (petSide !== prevSide && (petSide === 'both' || (petSide !== 'none' && petSide !== soloPetOwner))) {
      soloPetTimer = 0;
      soloPetOwner = petSide === 'both' ? null : petSide;
      jealousFiredForEpisode = false;
      jealousSide = null;
    }

    if (isDepart && prevSide === 'none' && (petSide === 'left' || petSide === 'both')) {
      leftKitten.triggerSlowBlink(0.50);
    }
  }

  function triggerPoke(side = 'left') {
    k2kActive = false;
    departGlanceActive = false;
    interactionActive = false;
    const targets =
      side === 'both'
        ? [leftKitten, rightKitten]
        : side === 'right'
          ? [rightKitten]
          : [leftKitten];

    for (const k of targets) {
      k.state.pokeVel = 7.4;
      k.state.pokeBounce = Math.max(k.state.pokeBounce, 0.12);
      k.state.bellVel += (Math.random() > 0.5 ? 1 : -1) * 5.2;
      k.triggerEarTwitch(0);
      k.triggerSlowBlink(0.18);
    }
  }

  function triggerNoteReaction(pitchNorm = 0.5, side) {
    const p = clamp(typeof pitchNorm === 'number' ? pitchNorm : 0.5, 0.0, 1.0);
    let targets;
    if (side === 'left') {
      targets = [leftKitten];
    } else if (side === 'right') {
      targets = [rightKitten];
    } else if (isDepart) {
      targets = [leftKitten];
    } else {
      targets = p < 0.5 ? [leftKitten, rightKitten] : [rightKitten, leftKitten];
    }

    targets.forEach((k, idx) => {
      const weight = idx === 0 ? 1.0 : 0.45;
      k.state.notePulse = Math.max(k.state.notePulse, weight);
      k.state.notePitch = p;
      k.state.bellVel += (p - 0.5) * 3.0 * weight;
    });
  }

  function triggerNuzzle(durationSec = 6.5) {
    if (isDepart) {
      leftKitten.triggerSlowBlink(0.55);
      return;
    }
    nuzzleDuration = Math.max(2.0, typeof durationSec === 'number' ? durationSec : 6.5);
    nuzzleTimer = nuzzleDuration;
    k2kActive = false;
    interactionActive = false;
    soloPetTimer = 0;
    jealousSide = null;
    jealousFiredForEpisode = false;
  }

  let lunaFarewellActive = false;
  let lunaFarewellProgress = 0.0;
  let lunaFarewellEmberAccum = 0.0;
  let lunaMaterialEntries = null;

  function ensureLunaMaterialEntries() {
    if (lunaMaterialEntries) return lunaMaterialEntries;
    lunaMaterialEntries = [];
    rightKitten.root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m === rightKitten.furMaterial) continue;
        if (m.uniforms && m.uniforms.uFarewellAlpha) continue;
        if (m.colorWrite === false) {
          lunaMaterialEntries.push({ mesh: obj, mat: m, isPrepass: true, baseOpacity: 1 });
        } else {
          const baseOpacity = typeof m.opacity === 'number' ? m.opacity : 1.0;
          lunaMaterialEntries.push({ mesh: obj, mat: m, isPrepass: false, baseOpacity });
        }
      }
    });
    return lunaMaterialEntries;
  }

  function applyLunaFarewellAlpha(alpha) {
    const a = clamp(alpha, 0.0, 1.0);
    rightKitten.furUniforms.uFarewellAlpha.value = a;
    if (rightKitten.eyeLeft?.irisUniforms?.uFarewellAlpha) {
      rightKitten.eyeLeft.irisUniforms.uFarewellAlpha.value = a;
    }
    if (rightKitten.eyeRight?.irisUniforms?.uFarewellAlpha) {
      rightKitten.eyeRight.irisUniforms.uFarewellAlpha.value = a;
    }
    const entries = ensureLunaMaterialEntries();
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.isPrepass) {
        entry.mesh.visible = a > 0.06;
      } else {
        entry.mat.opacity = entry.baseOpacity * a;
      }
    }
    rightKitten.root.visible = a > 0.008;
  }

  function triggerLunaFarewellFade() {
    if (!isDepart) return false;
    lunaFarewellActive = true;
    departGlanceActive = false;
    interactionActive = false;
    ensureLunaMaterialEntries();
    const windNowX = windDirSmooth * windStrengthSmooth;
    for (let b = 0; b < 6; b++) {
      petEmbers.spawn(
        rightKitten.state.curX + (Math.random() - 0.5) * 0.42,
        0.55 + Math.random() * 0.68,
        rightKitten.state.curZ + (Math.random() - 0.5) * 0.32,
        'luna',
        windNowX,
        'depart',
      );
    }
    return true;
  }

  function triggerWaveFarewell() {
    departGlanceActive = false;
    interactionActive = false;
    leftKitten.state.waveTimer = leftKitten.state.waveDuration;
    leftKitten.triggerSlowBlink(0.58);
    leftKitten.state.bellVel += 1.8;
  }

  function startDuoInteraction(chosenType, source = 'user') {
    interactionActive = true;
    interactionType = chosenType;
    interactionElapsed = 0.0;
    interactionDuration = isDepart
      ? DEPART_INTERACTION_DURATION
      : INTERACTION_DURATIONS[chosenType] || 3.8;
    interactionSource = source;
    lastInteractionType = chosenType;
    beat1Fired = false;
    beat2Fired = false;
    interactionEmberAccum = 0.0;
    activeProgCache = 0.0;
    if (chosenType === 'tailTouch') {
      tailTouchProgCache = 0.0;
    }

    // Smoothly yield competing idle states & soften any double-tap poke bounce
    k2kActive = false;
    departGlanceActive = false;
    k2kTimer = 8.5 + Math.random() * 3.5;
    leftKitten.state.pokeBounce *= 0.25;
    leftKitten.state.pokeVel *= 0.25;
    rightKitten.state.pokeBounce *= 0.25;
    rightKitten.state.pokeVel *= 0.25;

    if (isDepart) {
      leftKitten.triggerSlowBlink(0.52);
    } else if (chosenType === 'tailTouch') {
      leftKitten.triggerEarTwitch(1);
      rightKitten.triggerEarTwitch(-1);
    } else if (chosenType === 'snuggle' || chosenType === 'hug') {
      leftKitten.state.bellVel += 1.6;
      rightKitten.state.bellVel -= 1.6;
    }
    return chosenType;
  }

  function triggerInteraction(type = 'auto') {
    if (isDepart) {
      // Depart Tender Restraint: dignified wistful phantom tail-touch or gentle lean
      const departChosen = type === 'snuggle' ? 'snuggle' : 'tailTouch';
      return startDuoInteraction(departChosen, 'user');
    }

    let chosen = null;
    if (typeof type === 'string' && INTERACTION_TYPES.includes(type)) {
      chosen = type;
      const idx = INTERACTION_TYPES.indexOf(type);
      autoCycleIdx = (idx + 1) % INTERACTION_TYPES.length;
    } else {
      // Cycle cleanly through all 4 without ever repeating back-to-back
      chosen = INTERACTION_TYPES[autoCycleIdx % INTERACTION_TYPES.length];
      if (chosen === lastInteractionType) {
        autoCycleIdx = (autoCycleIdx + 1) % INTERACTION_TYPES.length;
        chosen = INTERACTION_TYPES[autoCycleIdx];
      }
      autoCycleIdx = (autoCycleIdx + 1) % INTERACTION_TYPES.length;
    }

    // If user explicitly requests an interaction, smoothly clear jealousy & active climax
    nuzzleTimer = 0;
    soloPetTimer = 0;
    jealousSide = null;
    jealousFiredForEpisode = false;

    return startDuoInteraction(chosen, 'user');
  }

  function getInteractionState() {
    const prog = interactionActive
      ? clamp(interactionElapsed / Math.max(interactionDuration, 0.001), 0.0, 1.0)
      : 0.0;
    return {
      active: interactionActive,
      type: interactionActive ? interactionType : null,
      progress: prog,
    };
  }

  function watchToy(vec3OrNull, onBat) {
    if (!vec3OrNull) {
      toyTarget = null;
      toyOnBat = null;
      return;
    }
    k2kActive = false;
    interactionActive = false;
    if (!toyTarget) toyTarget = new THREE.Vector3();
    toyTarget.set(vec3OrNull.x || 0, vec3OrNull.y || 0, vec3OrNull.z || 0);
    if (typeof onBat === 'function') {
      toyOnBat = onBat;
    }
  }

  function onJealous(cb) {
    if (typeof cb === 'function') {
      jealousCallbacks.push(cb);
    }
  }

  // -------------------------------------------------------------------------
  //  Per-Frame Cinema Acting Update (Zero GC)
  // -------------------------------------------------------------------------

  function updateKitten(k, dt, elapsed) {
    const st = k.state;
    const isLeft = k.preset.side === 'left';
    const sideSign = isLeft ? -1 : 1;
    const isJealous = !isDepart && jealousSide === k.preset.side && nuzzleBlend < 0.1;
    const windForceX = windDirSmooth * windStrengthSmooth;

    st.petSmooth = damp(st.petSmooth, st.petTarget, 6.8, dt);
    st.jealousSmooth = damp(st.jealousSmooth, isJealous ? 1.0 : 0.0, 7.6, dt);

    // Lead/follow asymmetric timing during spontaneous Kitten-to-Kitten moments (Mochi turns slightly first!)
    const localK2k = !isDepart
      ? isLeft
        ? smoothstep(0.0, 0.24, k2kElapsed / k2kDuration) * smoothstep(1.0, 0.74, k2kElapsed / k2kDuration) * (k2kActive ? 1.0 : 0.0)
        : smoothstep(0.06, 0.30, k2kElapsed / k2kDuration) * smoothstep(1.0, 0.78, k2kElapsed / k2kDuration) * (k2kActive ? 1.0 : 0.0)
      : 0.0;
    const k2kEff = Math.max(k2kBlend * (isLeft ? 1.0 : 0.96), localK2k);

    // 1. Nuzzle positioning, 4 duo affection actions, jealousy inward scoot, subtle k2k lean, & depart tender turn
    const duoTotalW = clamp(snuggleW + hugW + tailTouchW + kissW + departDuoW, 0.0, 1.0);
    let targetX = st.baseX;
    let targetZ = st.baseZ;
    let targetRotY = st.baseRotY;

    if (nuzzleBlend > 0.001) {
      const leanLead = isLeft ? smoothstep(0.05, 0.92, nuzzleBlend) : smoothstep(0.0, 0.85, nuzzleBlend);
      targetX = lerp(st.baseX, sideSign * 0.455, leanLead);
      targetZ = lerp(st.baseZ, 0.06, leanLead);
      targetRotY = lerp(st.baseRotY, -sideSign * 0.16, leanLead);
    } else if (duoTotalW > 0.001) {
      // Smooth additive offsets per active duo action (allows seamless cross-fading between actions!)
      let dx = 0.0;
      let dz = 0.0;
      let dRotY = 0.0;

      if (snuggleW > 0.001) {
        // Snuggle (贴贴): glide ±0.125 inward + synchronized horizontal cheek-rub sway (snug cheek kiss, ZERO crease/clipping!)
        const nuzzleSwayX = Math.sin(activeProgCache * Math.PI * 5.0) * 0.022 * snuggleW;
        dx += (-sideSign * 0.125 + nuzzleSwayX) * snuggleW;
        dz += 0.025 * snuggleW;
        dRotY += (-sideSign * 0.24 - st.baseRotY) * snuggleW;
      }
      if (hugW > 0.001) {
        // Hug (抱抱): glide warmly close (±0.098 inward -> zero head/chest clipping!) and turn ±28° toward each other
        dx += -sideSign * 0.098 * hugW;
        dz += 0.025 * hugW;
        dRotY += (-sideSign * 0.49 - st.baseRotY) * hugW;
      }
      if (tailTouchW > 0.001) {
        // TailTouch (碰尾巴): airy space between kittens while turning playfully ±20° toward each other
        dx += -sideSign * 0.06 * tailTouchW;
        dz += 0.015 * tailTouchW;
        dRotY += (-sideSign * 0.35 - st.baseRotY) * tailTouchW;
      }
      if (kissW > 0.001) {
        // Kiss (亲亲): 2-beat Pixar nose-to-cheek peck duet (zero head clipping!)
        const isKisser = isLeft ? kissBeat1W : kissBeat2W;
        const isRecipient = isLeft ? kissBeat2W : kissBeat1W;
        const baseScoot = -sideSign * 0.13; // ±0.62 -> ±0.49
        const eagerLeanX = -sideSign * 0.095 * isKisser; // kisser scoots cleanly to ±0.395
        const shyShiftX = sideSign * 0.015 * isRecipient; // recipient yields a whisper back
        dx += (baseScoot + eagerLeanX + shyShiftX) * kissW;
        dz += (0.02 + 0.025 * isKisser) * kissW;
        const targetKissYaw = -sideSign * (0.30 + 0.17 * isKisser - 0.05 * isRecipient);
        dRotY += (targetKissYaw - st.baseRotY) * kissW;
      }
      if (departDuoW > 0.001 && isDepart) {
        // Depart Tender Restraint: Mochi leans softly toward starlit Luna with clear poetic separation!
        if (isLeft) {
          dx += 0.045 * departDuoW;
          dz += -0.02 * departDuoW;
          dRotY += (0.28 - st.baseRotY) * departDuoW;
        } else {
          dRotY += (-0.36 - st.baseRotY) * departDuoW;
        }
      }

      targetX = st.baseX + dx;
      targetZ = st.baseZ + dz;
      targetRotY = st.baseRotY + dRotY;
    } else if (st.jealousSmooth > 0.001) {
      targetX = st.baseX - sideSign * 0.175 * st.jealousSmooth;
      targetZ = st.baseZ + 0.045 * st.jealousSmooth;
      targetRotY = st.baseRotY - sideSign * 0.32 * st.jealousSmooth;
    } else if (k2kEff > 0.005) {
      targetX = st.baseX - sideSign * 0.028 * k2kEff;
      targetRotY = st.baseRotY - sideSign * 0.14 * k2kEff;
    } else if (isDepart && isLeft) {
      const turnTowardViewer = clamp(st.petSmooth * 0.9 + (lookTarget && lookActiveTimer > 0.1 ? 0.42 : 0.0), 0.0, 1.0);
      const waveOutBias = st.waveTimer > 0 ? smoothstep(0.0, 0.8, st.waveTimer) : 0.0;
      const glanceRot = departGlanceBlend * 0.20;
      targetRotY = lerp(st.baseRotY + glanceRot, 0.06, turnTowardViewer * (1.0 - waveOutBias * 0.78));
    }

    const posLambda = lerp(4.8, 7.2, kissW);
    const rotLambda = lerp(5.2, 7.8, kissW);
    st.curX = damp(st.curX, targetX, posLambda, dt);
    st.curZ = damp(st.curZ, targetZ, posLambda, dt);
    st.curRotY = damp(st.curRotY, targetRotY, rotLambda, dt);

    // 2. Poke spring bounce, adorable jealous hop, musical note pulse, & toy crouch
    st.pokeVel += -62.0 * st.pokeBounce * dt;
    st.pokeVel *= Math.exp(-8.5 * dt);
    st.pokeBounce += st.pokeVel * dt;
    if (Math.abs(st.pokeBounce) < 0.0005 && Math.abs(st.pokeVel) < 0.001) {
      st.pokeBounce = 0;
      st.pokeVel = 0;
    }

    // Jealous impatient hop arc (anticipation squash -> airborne arc -> plush landing!)
    let hopY = 0.0;
    let hopSquashY = 0.0;
    let hopSquashXZ = 0.0;
    if (isJealous) {
      st.jealousHopCooldown = Math.max(0, st.jealousHopCooldown - dt);
      if (st.jealousHopPhase < 0 && st.jealousHopCooldown <= 0) {
        st.jealousHopPhase = 0.0;
        st.jealousHopCooldown = 2.65 + Math.random() * 0.75;
        st.bellVel += -sideSign * 3.8;
        k.triggerEarTwitch(sideSign);
      }
    }
    if (st.jealousHopPhase >= 0) {
      st.jealousHopPhase += dt / 0.44;
      if (st.jealousHopPhase >= 1.0) {
        st.jealousHopPhase = -1;
      } else {
        const hp = st.jealousHopPhase;
        if (hp < 0.18) {
          const t = Math.sin((hp / 0.18) * Math.PI);
          hopSquashY = -0.075 * t;
          hopSquashXZ = 0.055 * t;
        } else if (hp < 0.76) {
          const u = (hp - 0.18) / 0.58;
          const arc = Math.sin(u * Math.PI);
          hopY = arc * 0.165;
          hopSquashY = arc * 0.085;
          hopSquashXZ = -arc * 0.052;
        } else {
          const t = Math.sin(((hp - 0.76) / 0.24) * Math.PI);
          hopSquashY = -0.070 * t;
          hopSquashXZ = 0.050 * t;
        }
      }
    }

    st.notePulse = Math.max(0, st.notePulse - dt * 2.4);

    const watchingToy = !isDepart && toyTarget !== null && nuzzleBlend < 0.2;
    st.crouchSmooth = damp(st.crouchSmooth, watchingToy ? 1.0 : 0.0, 6.0, dt);

    // 3. Asymmetric Organic Breathing + Gentle Weight-Shift + Piano Melodic Sway + Juicy Pet Squash-and-Stretch
    const breathRate = isLeft ? 1.58 : 1.37;
    const breathOffset = isLeft ? 0.0 : 1.95;
    const breathPhase = elapsed * breathRate + breathOffset;
    // Slightly fuller inhale than exhale -> authentic Pixar sleeping/breathing chest rise
    const breath = Math.sin(breathPhase) + 0.20 * Math.sin(breathPhase * 2.0 - 0.65);

    const idleWeightQuiet = 1.0 - clamp(st.petSmooth + st.crouchSmooth + nuzzleBlend + duoTotalW, 0.0, 0.92);
    const swayFreqA = isLeft ? 0.48 : 0.41;
    const swayFreqB = isLeft ? 0.31 : 0.27;
    const organicWeightRoll =
      (Math.sin(elapsed * swayFreqA + st.tailPhase) * 0.017 +
        Math.sin(elapsed * swayFreqB + st.tailPhase * 1.9) * 0.010) *
      idleWeightQuiet;
    const organicShiftX =
      Math.sin(elapsed * swayFreqA + st.tailPhase - 0.45) * 0.0085 * idleWeightQuiet;
    const organicPitchSettle =
      Math.sin(elapsed * (swayFreqB * 1.15) + st.tailPhase) * 0.013 * idleWeightQuiet;

    // Piano-synced melodic sway (gentle asymmetric harmony between Mochi & Luna!)
    const musicPhaseOffset = isLeft ? 0.0 : 0.55;
    const musicSway = Math.sin(audioSwayPhase + musicPhaseOffset) * audioLevelSmooth;
    const musicBob = (0.5 + 0.5 * Math.cos(audioSwayPhase * 2.0 + musicPhaseOffset)) * audioLevelSmooth;

    const petSquash = st.petSmooth;
    // Deeper, juicier palm-lean squash-and-stretch: scaleY -> 0.88, scaleXZ -> 1.09 at full petting!
    const petPurrRipple = Math.sin(elapsed * 22.0 + st.tailPhase) * 0.0025 * petSquash;
    const waveBreathLift =
      isDepart && isLeft && st.waveTimer > 0
        ? Math.sin(clamp(st.waveTimer / st.waveDuration, 0, 1) * Math.PI) * 0.022
        : 0.0;

    // Duo affection squash-and-stretch & cute hop beats
    const kissKisser = isLeft ? kissBeat1W : kissBeat2W;
    const kissRecipient = isLeft ? kissBeat2W : kissBeat1W;
    const kissHopY =
      kissW > 0.001
        ? (isLeft
            ? Math.sin(clamp((activeProgCache - 0.15) / 0.22, 0.0, 1.0) * Math.PI) * 0.068 * kissW
            : Math.sin(clamp((activeProgCache - 0.52) / 0.22, 0.0, 1.0) * Math.PI) * 0.056 * kissW)
        : 0.0;
    const ttTapBounce =
      tailTouchW > 0.001
        ? (Math.exp(-(((tailTouchProgCache - 0.30) / 0.048) ** 2)) +
            Math.exp(-(((tailTouchProgCache - 0.50) / 0.048) ** 2))) *
          tailTouchW
        : 0.0;
    const snuggleRubBob =
      snuggleW > 0.001
        ? (0.5 + 0.5 * Math.sin(activeProgCache * Math.PI * 6.0 + (isLeft ? 0.0 : Math.PI))) * 0.012 * snuggleW
        : 0.0;
    const hugHeartPulse = Math.sin(activeProgCache * Math.PI * 6.0) * 0.011 * hugSqueezeW;

    const duoScaleY =
      -snuggleW * 0.032 +
      (-0.072 * hugSqueezeW + hugHeartPulse) +
      ttTapBounce * 0.038 +
      (kissKisser * 0.045 - kissRecipient * (isLeft ? 0.072 : 0.055)) * kissW;
    const duoScaleXZ =
      snuggleW * 0.025 +
      (0.052 * hugSqueezeW - hugHeartPulse * 0.7) -
      ttTapBounce * 0.024 +
      (-kissKisser * 0.028 + kissRecipient * (isLeft ? 0.052 : 0.040)) * kissW;

    const scaleY =
      1.0 +
      breath * 0.016 -
      petSquash * 0.12 +
      petPurrRipple -
      st.crouchSmooth * 0.065 +
      st.pokeBounce * 0.35 +
      hopSquashY +
      st.notePulse * 0.032 +
      musicBob * 0.014 +
      waveBreathLift +
      duoScaleY;
    const scaleXZ =
      1.0 -
      breath * 0.009 +
      petSquash * 0.09 -
      petPurrRipple * 0.7 +
      st.crouchSmooth * 0.045 -
      st.pokeBounce * 0.24 +
      hopSquashXZ -
      st.notePulse * 0.018 -
      musicBob * 0.007 +
      duoScaleXZ;

    const bodyPosY = Math.max(0, st.pokeBounce * 0.16) + hopY + kissHopY + snuggleRubBob + ttTapBounce * 0.024;
    const duoBodyPitch =
      hugW * 0.042 +
      kissKisser * 0.048 * kissW -
      kissRecipient * 0.025 * kissW;
    const duoBodyRoll =
      snuggleW * (sideSign * 0.032) +
      hugW * (sideSign * 0.028) +
      tailTouchW * (isLeft ? 0.028 : -0.022) +
      kissW * (sideSign * 0.072 * kissKisser - sideSign * 0.026 * kissRecipient) +
      (isDepart && isLeft ? departDuoW * -0.035 : 0.0);

    k.root.position.set(st.curX + organicShiftX, 0, st.curZ);
    k.root.rotation.y = st.curRotY;

    k.bodyGroup.scale.set(scaleXZ, scaleY, scaleXZ);
    k.bodyGroup.position.y = bodyPosY;
    k.bodyGroup.rotation.x =
      st.crouchSmooth * 0.095 -
      petSquash * 0.065 +
      organicPitchSettle -
      musicBob * 0.012 +
      duoBodyPitch;
    k.bodyGroup.rotation.z =
      organicWeightRoll +
      musicSway * 0.034 +
      nuzzleBlend * (sideSign * 0.055) +
      st.jealousSmooth * (sideSign * 0.085) +
      k2kEff * (sideSign * 0.032) +
      petSquash * Math.sin(elapsed * 3.4 + st.tailPhase) * 0.028 +
      duoBodyRoll;

    // 4. Playful Curious Head-Tilt Micro-Acting (±13° roll = ±0.227 rad)
    const canBeCurious =
      !k.ghostMode &&
      nuzzleBlend < 0.05 &&
      duoTotalW < 0.05 &&
      st.petSmooth < 0.12 &&
      st.jealousSmooth < 0.1 &&
      !watchingToy &&
      k2kEff < 0.1 &&
      departGlanceBlend < 0.1 &&
      st.waveTimer <= 0;
    if (st.curiousElapsed >= 0) {
      st.curiousElapsed += dt;
      if (st.curiousElapsed >= st.curiousDuration || !canBeCurious) {
        st.curiousElapsed = -1;
      }
    } else if (canBeCurious) {
      st.curiousTimer -= dt;
      if (st.curiousTimer <= 0) {
        st.curiousElapsed = 0;
        st.curiousDuration = 1.9 + Math.random() * 0.7;
        st.curiousDir = Math.random() < 0.5 ? -1 : 1;
        st.curiousTimer = 8.5 + Math.random() * 5.5;
        k.triggerEarTwitch(st.curiousDir);
      }
    }
    const curiousEnv =
      st.curiousElapsed >= 0
        ? smoothstep(0.0, 0.24, st.curiousElapsed / st.curiousDuration) *
          smoothstep(1.0, 0.72, st.curiousElapsed / st.curiousDuration)
        : 0.0;
    st.curiousBlend = damp(st.curiousBlend, curiousEnv, 6.2, dt);

    // 5. Smooth Damped Quaternion Head Tracking ("Eyes Lead the Head")
    let desiredYaw = 0;
    let desiredPitch = 0;
    // Subtle organic roll + gentle counter-balance to torso weight shift + musical sway
    let desiredRoll =
      Math.sin(elapsed * 0.72 + st.tailPhase) * 0.030 -
      organicWeightRoll * 0.45 +
      musicSway * 0.048;

    if (nuzzleBlend > 0.05) {
      // Gentle cheek-to-cheek nuzzle lean (both adorable faces & noses stay crisp & unclipped!)
      desiredYaw = -sideSign * 0.10 * nuzzleBlend;
      desiredPitch = -0.04 * nuzzleBlend;
      desiredRoll = sideSign * 0.135 * nuzzleBlend;
    } else if (st.jealousSmooth > 0.15) {
      // Adorable jealous pout: glances inward at petted sibling with crisp 24° (0.419 rad) head tilt!
      desiredYaw = -sideSign * 0.46 * st.jealousSmooth;
      desiredPitch = -0.07 * st.jealousSmooth;
      desiredRoll = -sideSign * 0.419 * st.jealousSmooth; // exact 24 deg quizzical jealous tilt!
    } else if (watchingToy && toyTarget) {
      k.headPivot.getWorldPosition(_v3A);
      _v3B.subVectors(toyTarget, _v3A);
      k.root.getWorldQuaternion(_qB).invert();
      _v3B.applyQuaternion(_qB);
      const horiz = Math.hypot(_v3B.x, _v3B.z) || 1e-4;
      desiredYaw = clamp(Math.atan2(_v3B.x, _v3B.z), -0.62, 0.62);
      desiredPitch = clamp(-Math.atan2(_v3B.y, horiz), -0.45, 0.32);
      desiredRoll += desiredYaw * 0.14;
    } else if (st.waveTimer > 0 && isDepart && isLeft) {
      // Heartfelt lingering farewell wave + soft hopeful head lift toward the rising dawn!
      const waveProg = 1.0 - st.waveTimer / st.waveDuration;
      const liftEnv = smoothstep(0.0, 0.24, waveProg) * smoothstep(1.0, 0.72, waveProg);
      const dawnGaze = smoothstep(0.14, 0.42, waveProg) * smoothstep(1.0, 0.78, waveProg);
      desiredYaw = -0.16 * liftEnv;
      desiredPitch = -0.22 * dawnGaze - 0.06 * liftEnv; // soft hopeful upward head lift toward dawn sky!
      desiredRoll = 0.11 * liftEnv + Math.sin(waveProg * Math.PI * 3.0) * 0.025 * liftEnv;
    } else if (lookTarget) {
      k.headPivot.getWorldPosition(_v3A);
      _v3B.subVectors(lookTarget, _v3A);
      k.root.getWorldQuaternion(_qB).invert();
      _v3B.applyQuaternion(_qB);
      const horiz = Math.hypot(_v3B.x, _v3B.z) || 1e-4;
      desiredYaw = clamp(Math.atan2(_v3B.x, _v3B.z), -0.52, 0.52);
      desiredPitch = clamp(-Math.atan2(_v3B.y, horiz), -0.34, 0.26);
      desiredRoll += desiredYaw * 0.12;
    } else if (isDepart && isLeft) {
      desiredYaw = -0.10 + Math.sin(elapsed * 0.38) * 0.06;
      desiredPitch = -0.05 + Math.sin(elapsed * 0.27) * 0.03;
    } else {
      desiredYaw = Math.sin(elapsed * 0.42 + st.tailPhase) * 0.11;
      desiredPitch = -0.03 + Math.sin(elapsed * 0.55 + st.tailPhase * 1.4) * 0.04;
    }

    // Blend Spontaneous Kitten-to-Kitten Affectionate Glance smoothly over resting gaze!
    if (k2kEff > 0.005 && !isDepart && nuzzleBlend < 0.05 && st.petSmooth < 0.15 && st.jealousSmooth < 0.1) {
      const k2kYaw = -sideSign * 0.54; // Mochi (+0.54) looks right at Luna; Luna (-0.54) looks left at Mochi!
      const k2kPitch = -0.04;
      const k2kRoll = sideSign * 0.115;
      desiredYaw = lerp(desiredYaw, k2kYaw, k2kEff);
      desiredPitch = lerp(desiredPitch, k2kPitch, k2kEff);
      desiredRoll = lerp(desiredRoll, k2kRoll, k2kEff);
    }

    // Blend Depart Tender Memory Glance (Mochi looks softly toward Luna's starlit silhouette; Luna subtly acknowledges!)
    if (isDepart && departGlanceBlend > 0.005 && st.petSmooth < 0.15 && st.waveTimer <= 0) {
      if (isLeft) {
        desiredYaw = lerp(desiredYaw, 0.62, departGlanceBlend);
        desiredPitch = lerp(desiredPitch, -0.05, departGlanceBlend);
        desiredRoll = lerp(desiredRoll, 0.105, departGlanceBlend);
      } else {
        desiredYaw = lerp(desiredYaw, -0.34, departGlanceBlend * 0.72);
        desiredPitch = lerp(desiredPitch, -0.02, departGlanceBlend * 0.72);
        desiredRoll = lerp(desiredRoll, -0.08, departGlanceBlend * 0.72);
      }
    }

    // Blend 4 Pixar Duo-Kitten Affection Head Poses smoothly over resting gaze!
    if (duoTotalW > 0.002 && nuzzleBlend < 0.05) {
      let duoYaw = 0.0;
      let duoPitch = 0.0;
      let duoRoll = 0.0;
      let wSum = 0.0;

      if (snuggleW > 0.001) {
        // Snuggle (贴贴): ±12.5° head roll (+2° body = ~14.5°), subtle inward yaw & rhythmic cheek-rub sway (0 seam crease!)
        const rubOsc = Math.sin(activeProgCache * Math.PI * 6.0);
        duoYaw += -sideSign * 0.13 * snuggleW;
        duoPitch += (-0.05 + Math.sin(activeProgCache * Math.PI * 6.0 + (isLeft ? 0.0 : Math.PI)) * 0.030) * snuggleW;
        duoRoll += sideSign * (0.21 + 0.030 * rubOsc) * snuggleW;
        wSum += snuggleW;
      }
      if (hugW > 0.001) {
        // Hug (抱抱): foreheads warmly close with crisp unclipped silhouette & happy 3/4 smiles!
        duoYaw += -sideSign * 0.05 * hugW;
        duoPitch += 0.055 * hugW;
        duoRoll += sideSign * 0.082 * hugW;
        wSum += hugW;
      }
      if (tailTouchW > 0.001) {
        // TailTouch (碰尾巴): curious bright gaze + cute asymmetric playful head tilts!
        const playfulYaw = isLeft ? 0.17 : -0.19;
        const playfulPitch = isLeft ? -0.10 : -0.065;
        const playfulRoll = isLeft ? 0.235 : -0.175;
        duoYaw += playfulYaw * tailTouchW;
        duoPitch += (playfulPitch - ttTapBounce * 0.045) * tailTouchW;
        duoRoll += (playfulRoll + (isLeft ? 1 : -1) * ttTapBounce * 0.04) * tailTouchW;
        wSum += tailTouchW;
      }
      if (kissW > 0.001) {
        // Kiss (亲亲): eager kisser leans nose right onto shy blushing sibling's cheek (zero clipping!)
        const kYaw = -sideSign * (0.14 + 0.28 * kissKisser - 0.06 * kissRecipient);
        const kPitch = 0.055 * kissKisser - 0.075 * kissRecipient;
        const kRoll = sideSign * (0.105 * kissKisser - 0.085 * kissRecipient);
        duoYaw += kYaw * kissW;
        duoPitch += kPitch * kissW;
        duoRoll += kRoll * kissW;
        wSum += kissW;
      }
      if (departDuoW > 0.001 && isDepart) {
        // Depart Wistful Phantom Lean: Mochi gazes softly toward starlit Luna; Luna softly answers
        if (isLeft) {
          duoYaw += 0.34 * departDuoW;
          duoPitch += -0.04 * departDuoW;
          duoRoll += -0.11 * departDuoW;
        } else {
          duoYaw += -0.34 * departDuoW;
          duoPitch += -0.03 * departDuoW;
          duoRoll += 0.09 * departDuoW;
        }
        wSum += departDuoW;
      }

      if (wSum > 0.001) {
        const invW = 1.0 / wSum;
        const blendAmt = clamp(wSum, 0.0, 1.0);
        desiredYaw = lerp(desiredYaw, duoYaw * invW, blendAmt);
        desiredPitch = lerp(desiredPitch, duoPitch * invW, blendAmt);
        desiredRoll = lerp(desiredRoll, duoRoll * invW, blendAmt);
      }
    }

    // Add Curious ±13° (0.227 rad) Head Tilt micro-acting!
    if (st.curiousBlend > 0.003) {
      desiredRoll += st.curiousDir * 0.227 * st.curiousBlend;
      desiredPitch -= 0.055 * st.curiousBlend;
    }

    // Juicy petting palm-lean + cozy cheek-rub sway + musical note accent + subtle breath chin-lift
    desiredPitch -= petSquash * 0.19 + breath * 0.014;
    desiredRoll +=
      petSquash * (sideSign * 0.12 + Math.sin(elapsed * 3.6 + st.tailPhase) * 0.052);
    desiredPitch -= st.notePulse * (st.notePitch - 0.35) * 0.22;
    desiredRoll += st.notePulse * Math.sin(elapsed * 8.0) * 0.05;

    // Independent subtle ear-twitch reactions (drives BOTH actual GPU sculpted ear-tip flex AND whisper-tiny head sympathy!)
    st.earTwitchTimer -= dt;
    if (st.earTwitchTimer <= 0) {
      k.triggerEarTwitch(0);
      st.earTwitchTimer = isJealous ? 1.6 + Math.random() * 1.2 : 3.6 + Math.random() * 4.4;
    }
    let twitchWave = 0.0;
    if (st.earTwitchAmt > 0.001) {
      st.earTwitchAmt = Math.max(0, st.earTwitchAmt - dt * 5.8);
      twitchWave = Math.sin(st.earTwitchAmt * Math.PI * 3.0) * st.earTwitchAmt;
      desiredRoll += twitchWave * 0.024 * (st.earTwitchSide || sideSign);
      desiredPitch += twitchWave * 0.012;
    }

    // Apply GPU sculpted ear-tip flex: independent flick + sakura wind ripple + pet relax + jealous pout + music bounce
    const windEarRoll =
      windForceX * (0.095 + 0.045 * Math.sin(elapsed * 11.5 + st.tailPhase));
    const windEarPitch =
      windStrengthSmooth * (0.045 + 0.035 * Math.cos(elapsed * 9.2 + st.tailPhase));
    const earTwitchL = st.earTwitchSide <= 0 ? twitchWave * 0.22 : 0.0;
    const earTwitchR = st.earTwitchSide >= 0 ? -twitchWave * 0.22 : 0.0;
    const petEarRelax = petSquash * 0.105;
    const jealousPoutL = isLeft ? st.jealousSmooth * 0.155 : st.jealousSmooth * 0.04;
    const jealousPoutR = !isLeft ? -st.jealousSmooth * 0.155 : -st.jealousSmooth * 0.04;
    const musicEarBounce = musicBob * 0.035 + st.notePulse * 0.055;

    // Duo affection ear articulation:
    // - Snuggle & Hug: inner ear softly tucks back/away from sibling (ZERO ear collision + cozy airplane-ear charm!)
    // - Kiss recipient & TailTouch: ears perk up alertly with joy!
    const innerTuck = snuggleW * 0.21 + hugW * 0.14;
    const innerTuckBack = -(snuggleW * 0.14 + hugW * 0.09);
    const duoEarPerk = kissRecipient * kissW * 0.14 + ttTapBounce * 0.11;
    const duoEarL_x = (!isLeft ? -innerTuck : 0.0) - duoEarPerk;
    const duoEarR_x = (isLeft ? innerTuck : 0.0) + duoEarPerk;
    const duoEarL_y = (!isLeft ? innerTuckBack : 0.0) + duoEarPerk * 0.35;
    const duoEarR_y = (isLeft ? innerTuckBack : 0.0) + duoEarPerk * 0.35;

    k.furUniforms.uEarFlexL.value.set(
      earTwitchL + petEarRelax + jealousPoutL - windEarRoll * 0.85 - musicEarBounce + duoEarL_x,
      Math.abs(earTwitchL) * 0.35 + windEarPitch + st.curiousBlend * 0.04 + duoEarL_y,
    );
    k.furUniforms.uEarFlexR.value.set(
      earTwitchR - petEarRelax + jealousPoutR - windEarRoll * 0.85 + musicEarBounce + duoEarR_x,
      Math.abs(earTwitchR) * 0.35 + windEarPitch + st.curiousBlend * 0.04 + duoEarR_y,
    );

    _eulA.set(desiredPitch, desiredYaw, desiredRoll, 'YXZ');
    _qA.setFromEuler(_eulA);
    const headLambda = lerp(5.8, 8.6, kissW);
    st.headQuat.slerp(_qA, 1.0 - Math.exp(-headLambda * dt));
    k.headPivot.quaternion.copy(st.headQuat);

    // 6. Pixar Jewel Eyes: Gaze lead + Pupil Dilation + Async Slow Blinks + Synchronized k2k Slow-Blink + Happy ^ ^ Arcs
    const targetGazeX = clamp(desiredYaw * 1.35, -0.58, 0.58);
    const targetGazeY = clamp(-desiredPitch * 1.25, -0.45, 0.48);
    st.gazeX = damp(st.gazeX, targetGazeX, 11.0, dt);
    st.gazeY = damp(st.gazeY, targetGazeY, 11.0, dt);

    // Crisp, lively Pixar blink: snappy close/open ramps + brief sweet full-closed beat (~96% wide sparkling eyes!)
    let blinkVal = 0.0;
    if (st.blinkPhase >= 0) {
      st.blinkPhase += dt / Math.max(st.blinkDuration, 0.08);
      if (st.blinkPhase >= 1.0) {
        st.blinkPhase = -1;
        if (st.doubleBlinkPending) {
          st.doubleBlinkPending = false;
          st.blinkPhase = 0;
          st.blinkDuration = 0.15;
        }
      } else {
        const p = st.blinkPhase;
        if (p < 0.28) {
          const t = p / 0.28;
          blinkVal = t * t * (3.0 - 2.0 * t);
        } else if (p < 0.60) {
          blinkVal = 1.0;
        } else {
          const t = 1.0 - (p - 0.60) / 0.40;
          blinkVal = t * t * (3.0 - 2.0 * t);
        }
      }
    } else {
      st.blinkTimer -= dt;
      if (st.blinkTimer <= 0) {
        st.blinkPhase = 0;
        const slowLoveBlink = Math.random() < (isDepart ? 0.45 : 0.24);
        st.blinkDuration = slowLoveBlink ? 0.26 : 0.16;
        st.doubleBlinkPending = !slowLoveBlink && Math.random() < 0.18;
        st.blinkTimer = 4.4 + Math.random() * 3.8;
      }
    }

    // Depart tender glance & wistful phantom tail-touch gentle slow-blink (crisp blink peak, zero halfway-lid haze!)
    if (isDepart && isLeft && departGlanceBlink > 0.01) {
      blinkVal = Math.max(blinkVal, departGlanceBlink * 0.92);
    }
    if (isDepart && departDuoW > 0.01) {
      const departBlinkPeak = smoothstep(0.28, 0.42, activeProgCache) * smoothstep(0.76, 0.62, activeProgCache) * departDuoW;
      blinkVal = Math.max(blinkVal, departBlinkPeak * (isLeft ? 0.95 : 0.0));
    }

    // Blissful curved ^ ^ happy eyes during petting, nuzzle climax, Snuggle, Hug, Kiss recipient beat, & k2k slow-blink!
    // NOTE: Never hold happyArc at ~0.4 (avoids semi-transparent lid haze over iris):
    // - TailTouch: BOTH kittens keep bright curious sparkling jewel eyes (0.0)
    // - Kiss: eager kisser keeps bright adoring jewel eyes (0.0) while shy recipient squeezes into crisp ^ ^ (1.0)!
    // - Depart phantom touch: soulful luminous eyes (happyArc stays 0.0; Mochi gives a tender slow blink!)
    const kissHappy = kissW * (kissRecipient * 1.18);
    const duoHappy = Math.max(snuggleW * 1.15, hugW * 1.15, kissHappy);
    const targetHappy = isDepart
      ? clamp(st.petSmooth * 0.85, 0.0, 0.85)
      : clamp(Math.max(st.petSmooth * 1.12, nuzzleBlend * 1.15, k2kBlinkArc * 0.96, duoHappy), 0.0, 1.0);
    st.happyArc = damp(st.happyArc, targetHappy, 9.2, dt);

    const targetPupil =
      1.0 +
      st.petSmooth * 0.26 +
      st.crouchSmooth * 0.22 +
      st.jealousSmooth * 0.16 +
      st.curiousBlend * 0.12 +
      tailTouchW * 0.22 +
      kissKisser * kissW * 0.18 +
      Math.max(0, st.pokeBounce) * 0.25;
    st.pupilScale = damp(st.pupilScale, targetPupil, 7.5, dt);

    // Keep resting fur strictly <= 0.88 (petting, nuzzle, & Melody duo affection stay <= 1.01 bloom-safe ceiling!)
    const duoAffectionGlow = isDepart
      ? 0.0
      : Math.max(snuggleW * 0.52, hugW * 0.58, tailTouchW * 0.34, kissW * 0.54);
    const effectivePetGlow = clamp(Math.max(st.petSmooth, nuzzleBlend * 0.65, duoAffectionGlow), 0.0, 1.0);
    k.furUniforms.uPetGlow.value = effectivePetGlow;

    if (k.ghostMode) {
      const waveGhostBoost = leftKitten.state.waveTimer > 0 ? 0.11 : 0.0;
      const glanceGhostBoost = departGlanceBlend * 0.08;
      const departDuoBoost = departDuoW * 0.12;
      k.furUniforms.uGhostFade.value =
        0.68 + Math.sin(elapsed * 0.9) * 0.05 + waveGhostBoost + glanceGhostBoost + departDuoBoost;
    }

    const eyeDimForClosed = 1.0 - 0.92 * Math.max(blinkVal, st.happyArc);
    for (const eye of [k.eyeLeft, k.eyeRight]) {
      const u = eye.irisUniforms;
      u.uGaze.value.set(st.gazeX, st.gazeY);
      u.uPupilScale.value = st.pupilScale;
      u.uBlink.value = blinkVal;
      u.uHappyArc.value = st.happyArc;
      u.uPetGlow.value = effectivePetGlow;
      eye.corneaMat.opacity = eye.baseCorneaOpacity * eyeDimForClosed;
    }

    const duoBlush =
      snuggleW * 0.38 +
      hugW * 0.42 +
      tailTouchW * 0.20 +
      kissW * (0.24 + kissRecipient * 0.36 + kissKisser * 0.18) +
      (isDepart ? departDuoW * (k.ghostMode ? 0.12 : 0.18) : 0.0);
    const blushBoost = effectivePetGlow * (k.ghostMode ? 0.16 : 0.36) + k2kEff * 0.16 + duoBlush;
    k.faceCharm.blushMat.opacity = clamp(k.faceCharm.baseBlushOpacity + blushBoost, 0.0, k.ghostMode ? 0.42 : 0.88);

    // Whisker micro-flutter (living idle + ear twitch + directional sakura wind gust ripple!)
    const wIdle = Math.sin(elapsed * 2.4 + st.tailPhase) * 0.024 + st.earTwitchAmt * 0.085;
    const wWindFlutter =
      Math.sin(elapsed * 14.2 + st.tailPhase) * windStrengthSmooth * 0.075 +
      windForceX * 0.065;
    k.faceCharm.whiskerRootL.rotation.z = wIdle + wWindFlutter;
    k.faceCharm.whiskerRootR.rotation.z = -wIdle + wWindFlutter;
    k.faceCharm.whiskerRootL.rotation.y = windForceX * 0.055;
    k.faceCharm.whiskerRootR.rotation.y = windForceX * 0.055;

    // 7. Collar Bell Pendulum Physics + Wind-Fluttering Velvet Back-Bow Streamers (180° rear charm!)
    const bellAccel =
      -38.0 * st.bellAngle -
      5.2 * st.bellVel +
      (desiredRoll - k.bodyGroup.rotation.z) * 14.0 +
      windForceX * 5.5;
    st.bellVel += bellAccel * dt;
    st.bellAngle = clamp(st.bellAngle + st.bellVel * dt, -0.55, 0.55);
    k.collar.bellPivot.rotation.z = st.bellAngle;
    k.collar.bellPivot.rotation.x = Math.abs(st.bellAngle) * 0.25 + st.crouchSmooth * 0.18;

    const streamerBreeze =
      Math.sin(elapsed * 3.6 + st.tailPhase) * (0.035 + windStrengthSmooth * 0.14) +
      windForceX * 0.18;
    const streamerLift = 0.18 + windStrengthSmooth * 0.14 + hopY * 0.85;
    k.collar.streamerL.rotation.set(
      streamerLift,
      0.12 + streamerBreeze * 0.4,
      -0.26 + streamerBreeze - st.bellAngle * 0.22,
    );
    k.collar.streamerR.rotation.set(
      streamerLift,
      -0.12 + streamerBreeze * 0.4,
      0.26 + streamerBreeze * 1.12 - st.bellAngle * 0.22,
    );

    // 8. Petting 3D Rising Golden Heart / Star-Ember Spawner
    if (st.petSmooth > 0.08 && !k.ghostMode) {
      const rate = lerp(3.6, 10.5, st.petSmooth);
      st.emberAccum += dt * rate;
      while (st.emberAccum >= 1.0) {
        st.emberAccum -= 1.0;
        petEmbers.spawn(st.curX, 1.16 * (k.preset.headScale / 0.78), st.curZ + 0.04, k.preset.id, windForceX);
      }
    } else {
      st.emberAccum = Math.min(st.emberAccum, 0.45);
    }

    // 9. Articulated GPU Front-Paw Batting, Farewell Wave, AND Tender Hug Embrace / Playful Duo Paws
    let pawLPitch = 0, pawLYaw = 0, pawLLift = 0;
    let pawRPitch = 0, pawRYaw = 0, pawRLift = 0;

    if (st.batActive) {
      st.batProgress += dt * 3.1;
      if (st.batProgress >= 1.0) {
        st.batActive = false;
        st.batProgress = 0;
      } else {
        const t = st.batProgress;
        const arc = Math.sin(t * Math.PI);
        const swipe = Math.sin((t - 0.18) * Math.PI * 1.45) * arc;
        const pPitch = arc * 1.15;
        const pLift = arc * 0.085;
        if (st.batSide === 'left') {
          pawLPitch = pPitch;
          pawLYaw = swipe * 0.48;
          pawLLift = pLift;
        } else {
          pawRPitch = pPitch;
          pawRYaw = -swipe * 0.48;
          pawRLift = pLift;
        }
      }
    } else if (st.waveTimer > 0) {
      st.waveTimer = Math.max(0, st.waveTimer - dt);
      const progress = 1.0 - st.waveTimer / st.waveDuration;
      // Graceful rise, unhurried heartfelt 3-beat wave clearing collar bell cleanly, lingering descent
      const raiseEnv = smoothstep(0.0, 0.20, progress) * smoothstep(1.0, 0.72, progress);
      const easedWavePhase = progress * Math.PI * 5.2 - 0.35 * Math.pow(progress, 2.0) * Math.PI;
      const waveOsc = Math.sin(easedWavePhase);
      pawRPitch = raiseEnv * 1.10;
      pawRYaw = raiseEnv * (0.18 + waveOsc * 0.28);
      pawRLift = raiseEnv * 0.068;
    } else if (hugW > 0.005) {
      // Hug (抱抱): inner front paw (pawR on Mochi, pawL on Luna) lifts warmly forward & inward to chest height
      // in a plush embrace without twisting/stretching the SDF shoulder blend; outer paws stay grounded!
      const patOsc = Math.sin(activeProgCache * Math.PI * 4.0) * 0.042 * hugSqueezeW;
      if (isLeft) {
        // Mochi: inner paw = pawR (reaches +X toward Luna's warm chest!)
        pawRPitch = hugW * 1.18;
        pawRYaw = hugW * (0.24 + patOsc);
        pawRLift = hugW * 0.044;
      } else {
        // Luna: inner paw = pawL (reaches -X toward Mochi, gently staggered in height -> zero mesh overlap!)
        pawLPitch = hugW * 1.04;
        pawLYaw = hugW * (-0.24 - patOsc);
        pawLLift = hugW * 0.026;
      }
    } else if (st.crouchSmooth > 0.05) {
      pawLPitch = st.crouchSmooth * 0.12 * (0.5 + 0.5 * Math.sin(elapsed * 5.0 + st.tailPhase));
      pawRPitch = st.crouchSmooth * 0.12 * (0.5 + 0.5 * Math.cos(elapsed * 5.0 + st.tailPhase));
    }

    k.applyPawVisual('L', pawLPitch, pawLYaw, pawLLift);
    k.applyPawVisual('R', pawRPitch, pawRYaw, pawRLift);

    // 10. Articulated 24-Segment 3D Curling Tail (happy fast wag, impatient jealous flick, k2k curl, wind ripple, & 4 duo poses!)
    const happyBoost = Math.max(st.petSmooth, st.crouchSmooth * 0.85, nuzzleBlend * 0.4, kissW * 0.92);
    const wagSpeed = isDepart
      ? 1.15 + st.petSmooth * 1.55 + audioLevelSmooth * 0.35
      : 1.55 + happyBoost * 3.35 + audioLevelSmooth * 0.48;
    const wagAmp = isDepart
      ? 0.055 + st.petSmooth * 0.075 + audioLevelSmooth * 0.02
      : 0.075 + happyBoost * 0.125 + audioLevelSmooth * 0.026;

    k.tail.updateSpine({
      elapsed,
      wagSpeed,
      wagAmp,
      jealousCurl: st.jealousSmooth,
      jealousFlick: st.jealousSmooth,
      k2kCurl: isDepart ? (isLeft ? departGlanceBlend * 0.38 : 0.0) : Math.max(k2kEff, kissW * 0.55),
      windForceX,
      petLift: Math.max(st.petSmooth, kissW * 0.65),
      nuzzleBlend,
      snuggleTailBlend: snuggleW,
      hugTailBlend: hugW,
      tailTouchBlend: tailTouchW,
      tailTouchProg: tailTouchProgCache,
      departTailBlend: departDuoW,
      scaleXZ,
      scaleY,
      bodyY: bodyPosY,
      kittenPosX: st.curX,
      kittenPosZ: st.curZ,
      kittenRotY: st.curRotY,
      tailPhase: st.tailPhase,
    });
  }

  function update(dtRaw, elapsedRaw = 0) {
    const dt = clamp(typeof dtRaw === 'number' && Number.isFinite(dtRaw) ? dtRaw : 0.016, 0.0, 0.05);
    const elapsed = typeof elapsedRaw === 'number' && Number.isFinite(elapsedRaw) ? elapsedRaw : 0.0;

    if (lookActiveTimer > 0) {
      lookActiveTimer = Math.max(0, lookActiveTimer - dt);
    }

    // Smooth Wind Gusts & Reactive Ear-Twitch on Gust Onset
    windStrengthSmooth = damp(windStrengthSmooth, windStrengthTarget, 4.2, dt);
    windDirSmooth = damp(windDirSmooth, windDirTarget, 3.8, dt);
    if (windStrengthSmooth > 0.32 && prevWindStrength <= 0.32) {
      const windSide = windDirSmooth >= 0 ? -1 : 1;
      leftKitten.triggerEarTwitch(windSide);
      if (!isDepart) rightKitten.triggerEarTwitch(windSide);
    }
    prevWindStrength = windStrengthSmooth;

    // Smooth Piano-Synced Melodic Audio Level (responsive rise, lyrical decay)
    const audioLambda = audioLevelTarget > audioLevelSmooth ? 7.5 : 3.2;
    audioLevelSmooth = damp(audioLevelSmooth, audioLevelTarget, audioLambda, dt);
    audioSwayPhase += dt * (1.85 + audioLevelSmooth * 1.35);

    // Nuzzle Climax Blend + Gentle Heart-Ember Drift
    if (nuzzleTimer > 0) {
      nuzzleTimer = Math.max(0, nuzzleTimer - dt);
      const fadeOut = clamp(nuzzleTimer / 1.2, 0.0, 1.0);
      nuzzleBlend = damp(nuzzleBlend, fadeOut, 3.8, dt);
    } else if (nuzzleBlend > 0.001) {
      nuzzleBlend = damp(nuzzleBlend, 0.0, 3.8, dt);
    } else {
      nuzzleBlend = 0;
    }

    if (!isDepart && nuzzleBlend > 0.38) {
      nuzzleEmberAccum += dt * 4.5 * nuzzleBlend;
      while (nuzzleEmberAccum >= 1.0) {
        nuzzleEmberAccum -= 1.0;
        petEmbers.spawn(
          (Math.random() - 0.5) * 0.28,
          1.22,
          0.08,
          Math.random() < 0.5 ? 'mochi' : 'luna',
          windDirSmooth * windStrengthSmooth,
        );
      }
    }

    // Duo-Kitten Affection Interaction State Machine (Zero GC, Smooth Cross-Blending!)
    const windNowX = windDirSmooth * windStrengthSmooth;
    let targetSnuggle = 0.0;
    let targetHug = 0.0;
    let targetTailTouch = 0.0;
    let targetKiss = 0.0;
    let targetDepartDuo = 0.0;
    let targetHugSqueeze = 0.0;
    let targetKissBeat1 = 0.0;
    let targetKissBeat2 = 0.0;

    if (interactionActive) {
      // Yield gracefully if Festival Climax, petting, toy, or wave starts
      if (nuzzleBlend > 0.12 || petSide !== 'none' || toyTarget !== null || (isDepart && leftKitten.state.waveTimer > 0)) {
        interactionActive = false;
      } else {
        interactionElapsed += dt;
        const p = clamp(interactionElapsed / Math.max(interactionDuration, 0.001), 0.0, 1.0);
        activeProgCache = p;

        if (interactionElapsed >= interactionDuration) {
          interactionActive = false;
          k2kTimer = 8.5 + Math.random() * 3.5;
        } else if (isDepart) {
          targetDepartDuo = smoothstep(0.0, 0.24, p) * smoothstep(1.0, 0.74, p);
          if (targetDepartDuo > 0.36) {
            interactionEmberAccum += dt * 2.4 * targetDepartDuo;
            while (interactionEmberAccum >= 1.0) {
              interactionEmberAccum -= 1.0;
              petEmbers.spawn(0.26, 1.24, -0.17, 'luna', windNowX, 'depart');
            }
          }
        } else if (interactionType === 'snuggle') {
          targetSnuggle = smoothstep(0.0, 0.20, p) * smoothstep(1.0, 0.78, p);
          if (targetSnuggle > 0.35) {
            interactionEmberAccum += dt * 4.4 * targetSnuggle;
            while (interactionEmberAccum >= 1.0) {
              interactionEmberAccum -= 1.0;
              petEmbers.spawn(
                (Math.random() - 0.5) * 0.16,
                1.14,
                0.14,
                Math.random() < 0.5 ? 'mochi' : 'luna',
                windNowX,
                'snuggle',
              );
            }
          }
        } else if (interactionType === 'hug') {
          targetHug = smoothstep(0.0, 0.18, p) * smoothstep(1.0, 0.80, p);
          targetHugSqueeze = smoothstep(0.18, 0.38, p) * smoothstep(0.84, 0.66, p);
          if (targetHug > 0.35) {
            interactionEmberAccum += dt * 5.0 * targetHug;
            while (interactionEmberAccum >= 1.0) {
              interactionEmberAccum -= 1.0;
              petEmbers.spawn(
                (Math.random() - 0.5) * 0.22,
                1.12,
                0.22,
                Math.random() < 0.5 ? 'mochi' : 'luna',
                windNowX,
                'hug',
              );
            }
          }
        } else if (interactionType === 'tailTouch') {
          targetTailTouch = smoothstep(0.0, 0.16, p) * smoothstep(1.0, 0.84, p);
          tailTouchProgCache = p;
          // Tap 1 sparkle burst & ear twitch
          if (!beat1Fired && p >= 0.28) {
            beat1Fired = true;
            leftKitten.triggerEarTwitch(1);
            rightKitten.triggerEarTwitch(-1);
            leftKitten.state.bellVel += 2.2;
            rightKitten.state.bellVel -= 2.2;
            for (let b = 0; b < 5; b++) {
              petEmbers.spawn(0.0, 1.28, -0.14, b % 2 === 0 ? 'mochi' : 'luna', windNowX, 'tailTouch');
            }
          }
          // Tap 2 sparkle burst & ear twitch
          if (!beat2Fired && p >= 0.48) {
            beat2Fired = true;
            leftKitten.triggerEarTwitch(-1);
            rightKitten.triggerEarTwitch(1);
            leftKitten.state.bellVel -= 2.4;
            rightKitten.state.bellVel += 2.4;
            for (let b = 0; b < 5; b++) {
              petEmbers.spawn(0.0, 1.30, -0.14, b % 2 === 0 ? 'luna' : 'mochi', windNowX, 'tailTouch');
            }
          }
          // Soft intertwined heart-touch hold sparkles right around the kissing apricot & lavender tips!
          if (p >= 0.62 && p <= 0.86) {
            interactionEmberAccum += dt * 4.8;
            while (interactionEmberAccum >= 1.0) {
              interactionEmberAccum -= 1.0;
              petEmbers.spawn((Math.random() - 0.5) * 0.12, 1.24, -0.14, 'mochi', windNowX, 'tailTouch');
            }
          }
        } else if (interactionType === 'kiss') {
          targetKiss = smoothstep(0.0, 0.14, p) * smoothstep(1.0, 0.86, p);
          targetKissBeat1 = smoothstep(0.15, 0.28, p) * smoothstep(0.48, 0.35, p);
          targetKissBeat2 = smoothstep(0.52, 0.65, p) * smoothstep(0.85, 0.72, p);
          // Beat 1 contact: Mochi pecks Luna -> Luna blushes, perks ears, & warm hearts pop right between their noses!
          if (!beat1Fired && p >= 0.27) {
            beat1Fired = true;
            rightKitten.triggerEarTwitch(0);
            rightKitten.state.bellVel += 4.2;
            for (let b = 0; b < 6; b++) {
              petEmbers.spawn(0.02, 1.04 + b * 0.03, 0.34, 'luna', windNowX, 'kiss');
            }
          }
          // Beat 2 contact: Luna pecks Mochi right back -> Mochi squishes happily & jingles its collar bell!
          if (!beat2Fired && p >= 0.64) {
            beat2Fired = true;
            leftKitten.triggerEarTwitch(0);
            leftKitten.state.bellVel -= 6.4;
            for (let b = 0; b < 7; b++) {
              petEmbers.spawn(-0.02, 1.06 + b * 0.03, 0.34, 'mochi', windNowX, 'kiss');
            }
          }
        }
      }
    }

    snuggleW = damp(snuggleW, targetSnuggle, 7.2, dt);
    hugW = damp(hugW, targetHug, 7.2, dt);
    tailTouchW = damp(tailTouchW, targetTailTouch, 7.4, dt);
    kissW = damp(kissW, targetKiss, 8.2, dt);
    departDuoW = damp(departDuoW, targetDepartDuo, 5.2, dt);
    hugSqueezeW = damp(hugSqueezeW, targetHugSqueeze, 7.0, dt);
    kissBeat1W = damp(kissBeat1W, targetKissBeat1, 10.5, dt);
    kissBeat2W = damp(kissBeat2W, targetKissBeat2, 10.5, dt);

    if (snuggleW < 0.0005) snuggleW = 0.0;
    if (hugW < 0.0005) hugW = 0.0;
    if (tailTouchW < 0.0005) tailTouchW = 0.0;
    if (kissW < 0.0005) kissW = 0.0;
    if (departDuoW < 0.0005) departDuoW = 0.0;

    // Spontaneous Kitten-to-Kitten Moments (~8-12s cycle alternating sweet synchronized glance & duo mini-episodes!)
    const undisturbedMelody =
      !isDepart &&
      petSide === 'none' &&
      toyTarget === null &&
      nuzzleBlend < 0.05 &&
      !interactionActive &&
      snuggleW < 0.04 &&
      hugW < 0.04 &&
      tailTouchW < 0.04 &&
      kissW < 0.04 &&
      jealousSide === null &&
      lookActiveTimer <= 0.01;

    if (k2kActive) {
      if (!undisturbedMelody) {
        k2kActive = false;
      } else {
        k2kElapsed += dt;
        if (k2kElapsed >= k2kDuration) {
          k2kActive = false;
          k2kTimer = 8.2 + Math.random() * 3.8;
        }
      }
    } else if (undisturbedMelody) {
      k2kTimer -= dt;
      if (k2kTimer <= 0) {
        if (nextSpontaneousIsDuo) {
          const autoType = SPONTANEOUS_ORDER[spontaneousCycleIdx % SPONTANEOUS_ORDER.length];
          spontaneousCycleIdx = (spontaneousCycleIdx + 1) % SPONTANEOUS_ORDER.length;
          startDuoInteraction(autoType, 'auto-idle');
        } else {
          k2kActive = true;
          k2kElapsed = 0;
        }
        nextSpontaneousIsDuo = !nextSpontaneousIsDuo;
      }
    }
    const k2kProgress = k2kActive ? clamp(k2kElapsed / k2kDuration, 0.0, 1.0) : 0.0;
    const targetK2kBlend = k2kActive
      ? smoothstep(0.0, 0.26, k2kProgress) * smoothstep(1.0, 0.76, k2kProgress)
      : 0.0;
    k2kBlend = damp(k2kBlend, targetK2kBlend, 5.2, dt);
    const targetK2kBlink = k2kActive
      ? smoothstep(0.30, 0.44, k2kProgress) * smoothstep(0.76, 0.60, k2kProgress)
      : 0.0;
    k2kBlinkArc = damp(k2kBlinkArc, targetK2kBlink, 8.5, dt);

    // Depart Tender Memory Glance (~7.5-11.5s cycle when Mochi is undisturbed)
    const undisturbedDepart =
      isDepart &&
      petSide === 'none' &&
      !interactionActive &&
      departDuoW < 0.04 &&
      leftKitten.state.waveTimer <= 0 &&
      lookActiveTimer <= 0.01;

    if (departGlanceActive) {
      if (!undisturbedDepart) {
        departGlanceActive = false;
      } else {
        departGlanceElapsed += dt;
        if (departGlanceElapsed >= departGlanceDuration) {
          departGlanceActive = false;
          departGlanceTimer = 7.5 + Math.random() * 4.0;
        }
      }
    } else if (undisturbedDepart) {
      departGlanceTimer -= dt;
      if (departGlanceTimer <= 0) {
        departGlanceActive = true;
        departGlanceElapsed = 0;
      }
    }
    const dgProgress = departGlanceActive ? clamp(departGlanceElapsed / departGlanceDuration, 0.0, 1.0) : 0.0;
    const targetDgBlend = departGlanceActive
      ? smoothstep(0.0, 0.26, dgProgress) * smoothstep(1.0, 0.74, dgProgress)
      : 0.0;
    departGlanceBlend = damp(departGlanceBlend, targetDgBlend, 4.2, dt);
    const targetDgBlink = departGlanceActive
      ? smoothstep(0.34, 0.48, dgProgress) * smoothstep(0.72, 0.58, dgProgress)
      : 0.0;
    departGlanceBlink = damp(departGlanceBlink, targetDgBlink, 7.5, dt);

    // Sibling Jealousy detection (> 1.3s continuous single-kitten petting in melody mode)
    if (!isDepart && nuzzleBlend < 0.1) {
      if ((petSide === 'left' || petSide === 'right') && petIntensity > 0.25) {
        if (soloPetOwner !== petSide) {
          soloPetOwner = petSide;
          soloPetTimer = 0;
          jealousFiredForEpisode = false;
          jealousSide = null;
        }
        soloPetTimer += dt;
        if (soloPetTimer > 1.3) {
          const sibling = petSide === 'left' ? 'right' : 'left';
          jealousSide = sibling;
          if (!jealousFiredForEpisode) {
            jealousFiredForEpisode = true;
            const jealousKitten = sibling === 'left' ? leftKitten : rightKitten;
            jealousKitten.triggerEarTwitch(sibling === 'left' ? -1 : 1);
            jealousKitten.state.bellVel += 3.8;
            // Trigger adorable immediate jealous hop!
            jealousKitten.state.jealousHopPhase = 0.0;
            jealousKitten.state.jealousHopCooldown = 2.75;
            for (const cb of jealousCallbacks) {
              try {
                cb(sibling);
              } catch (_) {
                // Keep render loop resilient
              }
            }
          }
        }
      } else {
        soloPetTimer = Math.max(0, soloPetTimer - dt * 2.4);
        if (soloPetTimer <= 0.01) {
          soloPetOwner = null;
          jealousSide = null;
          jealousFiredForEpisode = false;
        }
      }
    }

    // Star-Bell Batting Trigger
    if (toyBatCooldown > 0) toyBatCooldown = Math.max(0, toyBatCooldown - dt);
    if (!isDepart && toyTarget && nuzzleBlend < 0.2 && toyBatCooldown <= 0) {
      leftKitten.root.getWorldPosition(_v3C);
      rightKitten.root.getWorldPosition(_v3D);
      _v3C.y += 0.42;
      _v3D.y += 0.42;
      const distL = _v3C.distanceTo(toyTarget);
      const distR = _v3D.distanceTo(toyTarget);
      const bestDist = Math.min(distL, distR);

      if (bestDist < 1.05) {
        const hitter = distL <= distR ? leftKitten : rightKitten;
        if (!hitter.state.batActive) {
          hitter.state.batActive = true;
          hitter.state.batProgress = 0;
          hitter.root.getWorldPosition(_v3E);
          hitter.state.batSide = toyTarget.x >= _v3E.x ? 'right' : 'left';
          hitter.state.bellVel += (hitter.state.batSide === 'right' ? 1 : -1) * 4.5;
          toyBatCooldown = 0.58;

          if (toyOnBat) {
            _mat4A.copy(hitter.root.matrixWorld);
            _v3E.set(hitter.state.batSide === 'right' ? 0.16 : -0.16, 0.36, 0.46).applyMatrix4(_mat4A);
            try {
              toyOnBat(hitter.preset.side, _v3E.clone());
            } catch (_) {
              // Keep render loop resilient
            }
          }
        }
      }
    }

    updateKitten(leftKitten, dt, elapsed);
    updateKitten(rightKitten, dt, elapsed);

    if (isDepart && lunaFarewellActive) {
      lunaFarewellProgress = Math.min(1.0, lunaFarewellProgress + dt / 4.2);
      const lunaAlpha = 1.0 - smoothstep(0.0, 1.0, lunaFarewellProgress);
      applyLunaFarewellAlpha(lunaAlpha);
      if (lunaFarewellProgress < 0.94) {
        rightKitten.root.position.y += lunaFarewellProgress * 0.16;
        lunaFarewellEmberAccum += dt * (7.5 * (0.25 + 0.75 * lunaAlpha));
        const windNowX = windDirSmooth * windStrengthSmooth;
        while (lunaFarewellEmberAccum >= 1.0) {
          lunaFarewellEmberAccum -= 1.0;
          petEmbers.spawn(
            rightKitten.state.curX + (Math.random() - 0.5) * 0.44,
            0.42 + Math.random() * 0.76,
            rightKitten.state.curZ + (Math.random() - 0.5) * 0.34,
            'luna',
            windNowX,
            'depart',
          );
        }
      }
    }

    petEmbers.update(dt, elapsed, windDirSmooth * windStrengthSmooth);
  }

  function dispose() {
    leftKitten.dispose();
    rightKitten.dispose();
    petEmbers.dispose();
    group.clear();
    jealousCallbacks.length = 0;
  }

  return {
    group,
    hitMeshes,
    update,
    setLookTarget,
    setSkyColors,
    setPetting,
    triggerPoke,
    triggerNoteReaction,
    triggerNuzzle,
    triggerWaveFarewell,
    triggerLunaFarewellFade,
    isLunaFaded: () => isDepart && lunaFarewellActive && lunaFarewellProgress >= 0.98,
    triggerInteraction,
    getInteractionState,
    watchToy,
    onJealous,
    setWind,
    setAudioLevel,
    dispose,
  };
}
