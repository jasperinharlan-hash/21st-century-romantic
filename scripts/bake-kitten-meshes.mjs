#!/usr/bin/env node
/**
 * Pre-bakes the sculpted kitten SDF head (res=38) & body (res=36) base meshes
 * once at authoring/build time using Three.js MarchingCubes + 2-step Newton
 * projection onto sdf=0 + analytic central-difference SDF normals + baked SDF AO.
 *
 * Output: src/data/kitten-meshes.js (self-hosted ES module, zero network requests,
 * zero runtime MarchingCubes dependency).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { performance } from 'node:perf_hooks';
import * as THREE from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT_DIR, 'src', 'data', 'kitten-meshes.js');

const POS_QUANT_SCALE = 30000; // Covers [-1.092, 1.092] inside Int16 with <= 0.000017 error
const HEAD_RES = 38;
const BODY_RES = 36;
const MAX_POLY_COUNT = 40000;

// Mochi ear parameters (shared base head SDF; Luna applies smooth ear-tip lift at runtime)
const MOCHI_EAR_PRESET = {
  earTipX: 0.385,
  earTipY: 0.615,
  earR1: 0.185,
  earR2: 0.064,
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// ---------------------------------------------------------------------------
//  Exact Analytic 3D SDF Primitives (verbatim from src/scene/kittens.js)
// ---------------------------------------------------------------------------

function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * h * k * (1.0 / 6.0);
}

function smax(a, b, k) {
  return -smin(-a, -b, k);
}

function sdSphere(px, py, pz, cx, cy, cz, r) {
  return Math.hypot(px - cx, py - cy, pz - cz) - r;
}

function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1 = Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  return (k0 * (k0 - 1.0)) / k1;
}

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
//  Exact Sculpted Head & Body SDFs (verbatim from src/scene/kittens.js)
// ---------------------------------------------------------------------------

function makeHeadSDF(preset) {
  const ex = preset.earTipX;
  const ey = preset.earTipY;
  const er1 = preset.earR1;
  const er2 = preset.earR2;

  function innerEarSDF(ax, y, z) {
    return sdRoundCone(
      ax, y, z,
      0.24, 0.31, 0.132,
      ex - 0.025, ey - 0.068, 0.112,
      0.096, 0.026,
    );
  }

  return function headSDF(x, y, z) {
    const ax = Math.abs(x);

    // 1. Plump rounded chubby cranium (W:H ~ 1.24:1, marshmallow Pixar kitten skull)
    let d = sdEllipsoid(x, y, z, 0.0, 0.02, -0.02, 0.545, 0.445, 0.475);

    // 2. Soft plush rounded cheeks (avoid sharp triangular corners!)
    const cheek = sdEllipsoid(ax, y, z, 0.315, -0.088, 0.135, 0.245, 0.215, 0.235);
    d = smin(d, cheek, 0.185);
    const cheekWisp = sdEllipsoid(ax, y, z, 0.435, -0.105, 0.035, 0.11, 0.082, 0.09);
    d = smin(d, cheekWisp, 0.13);

    // 3. Plush :3 whisker-pad muzzle puffs + gentle nose bridge + sweet chin tuck
    const muzzle = sdSphere(ax, y, z, 0.092, -0.135, 0.422, 0.106);
    d = smin(d, muzzle, 0.068);
    const bridge = sdSphere(x, y, z, 0.0, -0.065, 0.425, 0.072);
    d = smin(d, bridge, 0.075);
    const chin = sdEllipsoid(x, y, z, 0.0, -0.222, 0.33, 0.125, 0.086, 0.102);
    d = smin(d, chin, 0.08);

    // 4. Soft rounded triangular baby-kitten ears blended seamlessly into skull
    const ear = sdRoundCone(
      ax, y, z,
      0.225, 0.275, -0.01,
      ex, ey, 0.032,
      er1, er2,
    );
    d = smin(d, ear, 0.095);

    // 5. Gently carved concave pink inner-ear hollows
    const innerEar = innerEarSDF(ax, y, z);
    d = smax(d, -innerEar, 0.042);

    // 6. Cozy indented eye sockets below vertical equator so 3D jewel eyes nestle snugly
    const socket = sdSphere(ax, y, z, 0.215, -0.028, 0.422, 0.132);
    d = smax(d, -socket, 0.045);

    return d;
  };
}

function makeBodySDF() {
  return function bodySDF(x, y, z) {
    const ax = Math.abs(x);

    // 1. Plush teardrop sitting torso (lower belly + upper shoulders + smooth nape + fluffy chest bib)
    const lower = sdEllipsoid(x, y, z, 0.0, -0.14, -0.03, 0.375, 0.345, 0.36);
    const upper = sdEllipsoid(x, y, z, 0.0, 0.165, 0.015, 0.285, 0.275, 0.275);
    let d = smin(lower, upper, 0.22);

    // Smooth sculpted nape/neck transition & plush shoulder contour for seamless 360° rear/side profiles
    const nape = sdEllipsoid(x, y, z, 0.0, 0.295, -0.012, 0.215, 0.165, 0.215);
    d = smin(d, nape, 0.115);
    const upperBack = sdEllipsoid(x, y, z, 0.0, 0.055, -0.095, 0.275, 0.235, 0.245);
    d = smin(d, upperBack, 0.155);

    const chestRuff = sdEllipsoid(x, y, z, 0.0, 0.12, 0.205, 0.205, 0.165, 0.14);
    d = smin(d, chestRuff, 0.14);

    // 2. Rounded sitting haunches (plush thighs) + smooth rump cushion for tail root + peeking back paws
    const haunch = sdEllipsoid(ax, y, z, 0.275, -0.225, -0.055, 0.215, 0.225, 0.245);
    d = smin(d, haunch, 0.14);
    const rumpCushion = sdEllipsoid(x, y, z, 0.0, -0.235, -0.195, 0.245, 0.205, 0.210);
    d = smin(d, rumpCushion, 0.145);
    const backPaw = sdEllipsoid(ax, y, z, 0.285, -0.405, 0.115, 0.105, 0.075, 0.125);
    d = smin(d, backPaw, 0.065);

    // 3. Tucked front legs & plush front paws (seamlessly blended + GPU-rigged for batting/waving!)
    const frontLeg = sdCapsule(ax, y, z, 0.15, 0.065, 0.215, 0.145, -0.355, 0.295, 0.102);
    d = smin(d, frontLeg, 0.085);
    const frontPaw = sdEllipsoid(ax, y, z, 0.148, -0.405, 0.345, 0.108, 0.078, 0.125);
    d = smin(d, frontPaw, 0.052);

    // 4. Gently flattened bottom cushion so kitten rests flush on the pier at y = -0.48
    d = smax(d, -(y + 0.48), 0.055);

    return d;
  };
}

// ---------------------------------------------------------------------------
//  Greedy Edge-Strip Triangle Ordering (Preserves Exact CCW Winding Order!)
//  Boosts both GPU vertex-cache reuse and strip-delta index compression (~98%!)
// ---------------------------------------------------------------------------

function orderTrianglesForStrips(vCount, idx) {
  const nTris = idx.length / 3;
  const edgeToTri = new Map();
  const vTris = Array.from({ length: vCount }, () => []);

  for (let t = 0; t < nTris; t++) {
    const a = idx[t * 3];
    const b = idx[t * 3 + 1];
    const c = idx[t * 3 + 2];
    edgeToTri.set(a * 65536 + b, t);
    edgeToTri.set(b * 65536 + c, t);
    edgeToTri.set(c * 65536 + a, t);
    vTris[a].push(t);
    vTris[b].push(t);
    vTris[c].push(t);
  }

  const emitted = new Uint8Array(nTris);
  const out = new Uint16Array(idx.length);
  let outOff = 0;
  let pa = -1;
  let pb = -1;
  let pc = -1;
  const stack = [];
  let cursor = 0;
  let edgeHits = 0;

  while (outOff < idx.length) {
    let nextT = -1;

    if (pa !== -1) {
      const candidates = [
        edgeToTri.get(pb * 65536 + pa),
        edgeToTri.get(pc * 65536 + pb),
        edgeToTri.get(pa * 65536 + pc),
      ];
      let bestDeg = 1e9;
      for (const ct of candidates) {
        if (ct !== undefined && !emitted[ct]) {
          let deg = 0;
          for (let k = 0; k < 3; k++) {
            for (const tt of vTris[idx[ct * 3 + k]]) {
              if (!emitted[tt]) deg++;
            }
          }
          if (deg < bestDeg) {
            bestDeg = deg;
            nextT = ct;
          }
        }
      }
      if (nextT !== -1) edgeHits++;
    }

    if (nextT === -1) {
      while (stack.length > 0 && nextT === -1) {
        const v = stack.pop();
        for (const ct of vTris[v]) {
          if (!emitted[ct]) {
            nextT = ct;
            break;
          }
        }
      }
    }

    if (nextT === -1) {
      while (cursor < nTris && emitted[cursor]) cursor++;
      if (cursor >= nTris) break;
      nextT = cursor;
    }

    emitted[nextT] = 1;
    let a = idx[nextT * 3];
    let b = idx[nextT * 3 + 1];
    let c = idx[nextT * 3 + 2];

    // Even cyclic rotation keeps exact CCW winding while placing shared edge at (a, b)
    if (pa !== -1) {
      const pairs = [
        [pb, pa],
        [pc, pb],
        [pa, pc],
      ];
      for (const [ea, eb] of pairs) {
        if (b === ea && c === eb) {
          const tmp = a;
          a = b;
          b = c;
          c = tmp;
          break;
        }
        if (c === ea && a === eb) {
          const tmp = c;
          c = b;
          b = a;
          a = tmp;
          break;
        }
      }
    }

    out[outOff++] = a;
    out[outOff++] = b;
    out[outOff++] = c;
    pa = a;
    pb = b;
    pc = c;
    stack.push(a, b, c);
  }

  return { indices: out, edgeHitRate: edgeHits / nTris };
}

// ---------------------------------------------------------------------------
//  Extract, Weld (1e-4), Strip-Order, Newton-Project, Normals & Baked AO
// ---------------------------------------------------------------------------

const _dummyMat = new THREE.MeshBasicMaterial();

function bakeSDFMesh({ name, res, sdfFn }) {
  const mc = new MarchingCubes(res, _dummyMat, false, false, MAX_POLY_COUNT);
  mc.isolation = 0.0;

  const size = mc.size;
  const size2 = mc.size2;
  const delta = mc.delta;
  const field = mc.field;

  // r188 MarchingCubes sign rule: positive = inside (sdf < 0), negative = outside (sdf > 0)
  for (let z = 0; z < size; z++) {
    const fz = z * delta - 1.0;
    const zOff = z * size2;
    for (let y = 0; y < size; y++) {
      const fy = y * delta - 1.0;
      const yzOff = zOff + y * size;
      for (let x = 0; x < size; x++) {
        const fx = x * delta - 1.0;
        field[yzOff + x] = -sdfFn(fx, fy, fz);
      }
    }
  }

  mc.update();
  if (mc._overflow) {
    throw new Error(`[${name}] MarchingCubes buffer overflow at res=${res}`);
  }

  const rawV = mc._vertexCount;
  const rawI = mc._indexCount;
  const rawPos = mc.positionArray.subarray(0, rawV * 3);
  const rawIdx = mc.indexArray.subarray(0, rawI);

  // Weld any duplicate/collapsed vertices within 1e-4
  const remap = new Uint32Array(rawV);
  const weldedPos = [];
  const hash = new Map();
  for (let i = 0; i < rawV; i++) {
    const x = rawPos[i * 3];
    const y = rawPos[i * 3 + 1];
    const z = rawPos[i * 3 + 2];
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
    let id = hash.get(key);
    if (id === undefined) {
      id = weldedPos.length / 3;
      hash.set(key, id);
      weldedPos.push(x, y, z);
    }
    remap[i] = id;
  }

  // Filter any triangles collapsed by welding
  const cleanIdx = [];
  for (let t = 0; t < rawI; t += 3) {
    const a = remap[rawIdx[t]];
    const b = remap[rawIdx[t + 1]];
    const c = remap[rawIdx[t + 2]];
    if (a !== b && b !== c && a !== c) {
      cleanIdx.push(a, b, c);
    }
  }

  mc.geometry.dispose();

  const weldedVCount = weldedPos.length / 3;
  if (weldedVCount > 65535) {
    throw new Error(`[${name}] Vertex count ${weldedVCount} exceeds Uint16 limit`);
  }

  // Reorder triangles into edge-contiguous strips, then reorder vertices by first appearance
  const { indices: stripIdx, edgeHitRate } = orderTrianglesForStrips(
    weldedVCount,
    new Uint16Array(cleanIdx),
  );

  const orderMap = new Int32Array(weldedVCount).fill(-1);
  const orderedPos = [];
  const indices = new Uint16Array(stripIdx.length);
  let vCount = 0;

  for (let i = 0; i < stripIdx.length; i++) {
    const oldId = stripIdx[i];
    let nid = orderMap[oldId];
    if (nid === -1) {
      nid = vCount++;
      orderMap[oldId] = nid;
      orderedPos.push(
        weldedPos[oldId * 3],
        weldedPos[oldId * 3 + 1],
        weldedPos[oldId * 3 + 2],
      );
    }
    indices[i] = nid;
  }

  const positions = new Float32Array(orderedPos);
  const normals = new Float32Array(vCount * 3);
  const aAO = new Float32Array(vCount);

  const eps = 0.0025;
  const inv2Eps = 0.5 / eps;
  let maxAbsCoord = 0;
  let maxResidualD = 0;

  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    let px = positions[i3];
    let py = positions[i3 + 1];
    let pz = positions[i3 + 2];

    // Exact 2-step Newton projection onto sdf = 0
    for (let iter = 0; iter < 2; iter++) {
      const d = sdfFn(px, py, pz);
      if (Math.abs(d) < 1e-5) break;
      const gx = (sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz)) * inv2Eps;
      const gy = (sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz)) * inv2Eps;
      const gz = (sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps)) * inv2Eps;
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 > 1e-8) {
        const gLen = Math.sqrt(g2);
        const step = clamp(d / gLen, -0.04, 0.04);
        px -= (gx / gLen) * step;
        py -= (gy / gLen) * step;
        pz -= (gz / gLen) * step;
      }
    }

    maxResidualD = Math.max(maxResidualD, Math.abs(sdfFn(px, py, pz)));
    maxAbsCoord = Math.max(maxAbsCoord, Math.abs(px), Math.abs(py), Math.abs(pz));

    positions[i3] = px;
    positions[i3 + 1] = py;
    positions[i3 + 2] = pz;

    // Analytic central-difference SDF unit normal
    let nx = (sdfFn(px + eps, py, pz) - sdfFn(px - eps, py, pz)) * inv2Eps;
    let ny = (sdfFn(px, py + eps, pz) - sdfFn(px, py - eps, pz)) * inv2Eps;
    let nz = (sdfFn(px, py, pz + eps) - sdfFn(px, py, pz - eps)) * inv2Eps;
    const nLen = Math.hypot(nx, ny, nz) || 1.0;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;

    normals[i3] = nx;
    normals[i3 + 1] = ny;
    normals[i3 + 2] = nz;

    // Baked SDF Ambient Occlusion (exact match to runtime kittens.js formula, ao in [0.24, 1.0])
    let occ = 0.0;
    let sca = 1.0;
    const aoSteps = [0.018, 0.058, 0.118];
    for (let tap = 0; tap < 3; tap++) {
      const h = aoSteps[tap];
      const dTap = sdfFn(px + nx * h, py + ny * h, pz + nz * h);
      occ += Math.max(0.0, h - dTap) * sca;
      sca *= 0.62;
    }
    aAO[i] = clamp(1.0 - 2.95 * occ, 0.24, 1.0);
  }

  if (maxAbsCoord > 1.05 || Math.round(maxAbsCoord * POS_QUANT_SCALE) > 32767) {
    throw new Error(`[${name}] Coordinate ${maxAbsCoord} exceeds Int16 quantization bound`);
  }

  // Topology & winding verification
  const triCount = indices.length / 3;
  const dirEdges = new Map();
  let dupDir = 0;
  let flippedTris = 0;

  for (let t = 0; t < triCount; t++) {
    const ia = indices[t * 3];
    const ib = indices[t * 3 + 1];
    const ic = indices[t * 3 + 2];

    for (const [u, v] of [[ia, ib], [ib, ic], [ic, ia]]) {
      const ek = u * 65536 + v;
      if (dirEdges.has(ek)) dupDir++;
      dirEdges.set(ek, (dirEdges.get(ek) || 0) + 1);
    }

    const a3 = ia * 3;
    const b3 = ib * 3;
    const c3 = ic * 3;
    const e1x = positions[b3] - positions[a3];
    const e1y = positions[b3 + 1] - positions[a3 + 1];
    const e1z = positions[b3 + 2] - positions[a3 + 2];
    const e2x = positions[c3] - positions[a3];
    const e2y = positions[c3 + 1] - positions[a3 + 1];
    const e2z = positions[c3 + 2] - positions[a3 + 2];
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const nx = normals[a3] + normals[b3] + normals[c3];
    const ny = normals[a3 + 1] + normals[b3 + 1] + normals[c3 + 1];
    const nz = normals[a3 + 2] + normals[b3 + 2] + normals[c3 + 2];
    if (cx * nx + cy * ny + cz * nz < 0) flippedTris++;
  }

  let boundaryEdges = 0;
  for (const [ek] of dirEdges) {
    const u = Math.floor(ek / 65536);
    const v = ek % 65536;
    if (!dirEdges.has(v * 65536 + u)) boundaryEdges++;
  }

  const edgeCount = dirEdges.size / 2;
  const euler = vCount - edgeCount + triCount;
  if (dupDir !== 0 || boundaryEdges !== 0 || euler !== 2 || flippedTris !== 0) {
    throw new Error(
      `[${name}] Mesh topology/winding check failed: euler=${euler}, dupDir=${dupDir}, boundary=${boundaryEdges}, flipped=${flippedTris}`,
    );
  }

  return {
    name,
    res,
    rawV,
    rawTris: rawI / 3,
    vCount,
    triCount,
    edgeHitRate,
    maxAbsCoord,
    maxResidualD,
    positions,
    normals,
    aAO,
    indices,
  };
}

// ---------------------------------------------------------------------------
//  Compact Quantized Binary Packer (Int16 Pos, Int8 Norm, Uint8 AO, Strip+HWM)
// ---------------------------------------------------------------------------

function writeVarint(out, value) {
  let v = value >>> 0;
  while (v >= 0x80) {
    out.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  out.push(v);
}

function zigzagEncode(n) {
  return ((n << 1) ^ (n >> 31)) >>> 0;
}

function packMeshToBase64(mesh) {
  const V = mesh.vCount;
  const T = mesh.triCount;
  const out = [];

  writeVarint(out, V);
  writeVarint(out, T);

  // 1. Planar Int16 quantized positions (round(v * 30000)) -> delta + zigzag varint
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = 0; i < V; i++) {
      const q = Math.round(mesh.positions[i * 3 + c] * POS_QUANT_SCALE);
      writeVarint(out, zigzagEncode(q - prev));
      prev = q;
    }
  }

  // 2. Planar Int8 quantized normals (round(n * 127)) -> mod-256 delta (exact 1 byte each)
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = 0; i < V; i++) {
      const q = clamp(Math.round(mesh.normals[i * 3 + c] * 127), -127, 127);
      out.push((q - prev) & 0xff);
      prev = q;
    }
  }

  // 3. Uint8 quantized baked SDF AO (round(ao * 255)) -> mod-256 delta (exact 1 byte each)
  let prevAO = 0;
  for (let i = 0; i < V; i++) {
    const q = clamp(Math.round(mesh.aAO[i] * 255), 0, 255);
    out.push((q - prevAO) & 0xff);
    prevAO = q;
  }

  // 4. Lossless strip-edge + high-water-mark triangle index stream
  //    op 0..2: reversed prev-tri edge 0/1/2 + c = hwm++
  //    op 3..5: reversed prev-tri edge 0/1/2 + varint(hwm - c)
  //    op 6:    general triangle (a, b, c) as 3 varint(hwm - v)
  let pa = -1;
  let pb = -1;
  let pc = -1;
  let hwm = 0;

  for (let t = 0; t < T; t++) {
    const a = mesh.indices[t * 3];
    const b = mesh.indices[t * 3 + 1];
    const c = mesh.indices[t * 3 + 2];

    let edge = -1;
    if (a === pb && b === pa) edge = 0;
    else if (a === pc && b === pb) edge = 1;
    else if (a === pa && b === pc) edge = 2;

    if (edge !== -1) {
      if (c === hwm) {
        out.push(edge);
        hwm++;
      } else {
        const dc = hwm - c;
        if (dc < 0) throw new Error(`[${mesh.name}] HWM invariant violated at tri ${t}`);
        out.push(edge + 3);
        writeVarint(out, dc);
      }
    } else {
      out.push(6);
      const da = hwm - a;
      if (da < 0) throw new Error(`[${mesh.name}] HWM invariant violated (a) at tri ${t}`);
      writeVarint(out, da);
      if (a === hwm) hwm++;

      const db = hwm - b;
      if (db < 0) throw new Error(`[${mesh.name}] HWM invariant violated (b) at tri ${t}`);
      writeVarint(out, db);
      if (b === hwm) hwm++;

      const dc = hwm - c;
      if (dc < 0) throw new Error(`[${mesh.name}] HWM invariant violated (c) at tri ${t}`);
      writeVarint(out, dc);
      if (c === hwm) hwm++;
    }

    pa = a;
    pb = b;
    pc = c;
  }

  const bytes = Buffer.from(out);
  return { bytes, b64: bytes.toString('base64') };
}

// ---------------------------------------------------------------------------
//  Generate Self-Hosted ES Module src/data/kitten-meshes.js
// ---------------------------------------------------------------------------

function buildModuleSource({ head, body, headPacked, bodyPacked }) {
  return `// AUTO-GENERATED by scripts/bake-kitten-meshes.mjs — DO NOT EDIT BY HAND.
// Pre-baked sculpted kitten SDF base meshes (head res=${head.res}: ${head.vCount} verts / ${head.triCount} tris;
// body res=${body.res}: ${body.vCount} verts / ${body.triCount} tris).
// Quantization: positions Int16 (1/30000), normals Int8 (re-normalized), aAO Uint8, strip+HWM Uint16 indices.

const INV_POS_SCALE = 1 / ${POS_QUANT_SCALE};
const INV_AO_SCALE = 1 / 255;

export const KITTEN_MESH_META = Object.freeze({
  head: Object.freeze({ res: ${head.res}, vCount: ${head.vCount}, triCount: ${head.triCount} }),
  body: Object.freeze({ res: ${body.res}, vCount: ${body.vCount}, triCount: ${body.triCount} }),
});

const HEAD_MESH_B64 = '${headPacked.b64}';

const BODY_MESH_B64 = '${bodyPacked.b64}';

function decodeBase64(str) {
  const bin = atob(str);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export function unpackKittenMesh(b64) {
  const bytes = decodeBase64(b64);
  let off = 0;

  function readVarint() {
    let val = 0;
    let shift = 0;
    let b;
    do {
      b = bytes[off++];
      val |= (b & 0x7f) << shift;
      shift += 7;
    } while (b & 0x80);
    return val >>> 0;
  }

  const vCount = readVarint();
  const triCount = readVarint();

  const positions = new Float32Array(vCount * 3);
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = 0; i < vCount; i++) {
      const z = readVarint();
      prev += (z >>> 1) ^ -(z & 1);
      positions[i * 3 + c] = prev * INV_POS_SCALE;
    }
  }

  const normals = new Float32Array(vCount * 3);
  for (let c = 0; c < 3; c++) {
    let prev = 0;
    for (let i = 0; i < vCount; i++) {
      prev = (prev + bytes[off++]) & 0xff;
      normals[i * 3 + c] = prev > 127 ? prev - 256 : prev;
    }
  }
  for (let i = 0; i < vCount; i++) {
    const i3 = i * 3;
    const nx = normals[i3];
    const ny = normals[i3 + 1];
    const nz = normals[i3 + 2];
    const invLen = 1 / (Math.hypot(nx, ny, nz) || 1);
    normals[i3] = nx * invLen;
    normals[i3 + 1] = ny * invLen;
    normals[i3 + 2] = nz * invLen;
  }

  const aAO = new Float32Array(vCount);
  let prevAO = 0;
  for (let i = 0; i < vCount; i++) {
    prevAO = (prevAO + bytes[off++]) & 0xff;
    aAO[i] = prevAO * INV_AO_SCALE;
  }

  const indices = new Uint16Array(triCount * 3);
  let pa = 0;
  let pb = 0;
  let pc = 0;
  let hwm = 0;

  for (let t = 0; t < triCount; t++) {
    const op = bytes[off++];
    let a;
    let b;
    let c;
    if (op < 6) {
      const edge = op < 3 ? op : op - 3;
      if (edge === 0) {
        a = pb;
        b = pa;
      } else if (edge === 1) {
        a = pc;
        b = pb;
      } else {
        a = pa;
        b = pc;
      }
      c = op < 3 ? hwm++ : hwm - readVarint();
    } else {
      const da = readVarint();
      a = hwm - da;
      if (da === 0) hwm++;
      const db = readVarint();
      b = hwm - db;
      if (db === 0) hwm++;
      const dc = readVarint();
      c = hwm - dc;
      if (dc === 0) hwm++;
    }
    const t3 = t * 3;
    indices[t3] = a;
    indices[t3 + 1] = b;
    indices[t3 + 2] = c;
    pa = a;
    pb = b;
    pc = c;
  }

  return { vCount, positions, normals, indices, aAO };
}

let _cachedMeshes = null;

export function getKittenBaseMeshes() {
  if (!_cachedMeshes) {
    _cachedMeshes = {
      head: unpackKittenMesh(HEAD_MESH_B64),
      body: unpackKittenMesh(BODY_MESH_B64),
    };
  }
  return _cachedMeshes;
}
`;
}

// ---------------------------------------------------------------------------
//  Main Bake + Verification + Benchmark Runner
// ---------------------------------------------------------------------------

async function main() {
  const bakeStart = performance.now();

  const head = bakeSDFMesh({
    name: 'head',
    res: HEAD_RES,
    sdfFn: makeHeadSDF(MOCHI_EAR_PRESET),
  });
  const body = bakeSDFMesh({
    name: 'body',
    res: BODY_RES,
    sdfFn: makeBodySDF(),
  });

  const headPacked = packMeshToBase64(head);
  const bodyPacked = packMeshToBase64(body);
  const source = buildModuleSource({ head, body, headPacked, bodyPacked });

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  fs.writeFileSync(OUTPUT_PATH, source, 'utf8');

  const bakeMs = performance.now() - bakeStart;

  // Dynamically import the freshly written module and verify exact roundtrip + unpack speed
  const modUrl = `${pathToFileURL(OUTPUT_PATH).href}?t=${Date.now()}`;
  const mod = await import(modUrl);

  const tCold0 = performance.now();
  const unpacked = mod.getKittenBaseMeshes();
  const coldUnpackMs = performance.now() - tCold0;

  // Warm unpack benchmark (50 iterations of fresh decode without cache)
  const rawMatch = source.match(/HEAD_MESH_B64 = '([^']+)'[\s\S]*BODY_MESH_B64 = '([^']+)'/);
  const N = 50;
  const tWarm0 = performance.now();
  for (let k = 0; k < N; k++) {
    mod.unpackKittenMesh(rawMatch[1]);
    mod.unpackKittenMesh(rawMatch[2]);
  }
  const warmUnpackMs = (performance.now() - tWarm0) / N;

  function verifyRoundtrip(orig, dec) {
    if (orig.vCount !== dec.vCount || orig.indices.length !== dec.indices.length) {
      throw new Error(`[${orig.name}] Count mismatch after unpack`);
    }
    let maxPosErr = 0;
    let maxNormDeg = 0;
    let maxAOErr = 0;
    let idxDiff = 0;

    for (let i = 0; i < orig.positions.length; i++) {
      maxPosErr = Math.max(maxPosErr, Math.abs(orig.positions[i] - dec.positions[i]));
    }
    for (let i = 0; i < orig.vCount; i++) {
      const i3 = i * 3;
      const dot = clamp(
        orig.normals[i3] * dec.normals[i3] +
          orig.normals[i3 + 1] * dec.normals[i3 + 1] +
          orig.normals[i3 + 2] * dec.normals[i3 + 2],
        -1,
        1,
      );
      maxNormDeg = Math.max(maxNormDeg, (Math.acos(dot) * 180) / Math.PI);
      maxAOErr = Math.max(maxAOErr, Math.abs(orig.aAO[i] - dec.aAO[i]));
    }
    for (let i = 0; i < orig.indices.length; i++) {
      if (orig.indices[i] !== dec.indices[i]) idxDiff++;
    }
    if (maxPosErr > 0.00003 || maxNormDeg > 0.45 || maxAOErr > 0.004 || idxDiff !== 0) {
      throw new Error(
        `[${orig.name}] Roundtrip tolerance exceeded: pos=${maxPosErr}, normDeg=${maxNormDeg}, ao=${maxAOErr}, idxDiff=${idxDiff}`,
      );
    }
    return { maxPosErr, maxNormDeg, maxAOErr, idxDiff };
  }

  const headCheck = verifyRoundtrip(head, unpacked.head);
  const bodyCheck = verifyRoundtrip(body, unpacked.body);

  const rawBytes = Buffer.byteLength(source, 'utf8');
  const gzipBytes = zlib.gzipSync(source, { level: 9 }).length;
  const brotliBytes = zlib.brotliCompressSync(source).length;
  const binBytes = headPacked.bytes.length + bodyPacked.bytes.length;

  console.log('=== Baked Kitten SDF Meshes ===');
  console.log(`Output: ${path.relative(ROOT_DIR, OUTPUT_PATH)} (bake time: ${bakeMs.toFixed(1)} ms)`);
  console.log(
    `Head (res=${head.res}): ${head.vCount} verts (welded from ${head.rawV}), ${head.triCount} tris, ` +
      `strip-edge ${(head.edgeHitRate * 100).toFixed(1)}%, max|d|=${head.maxResidualD.toFixed(6)}, ` +
      `err(pos=${headCheck.maxPosErr.toFixed(6)}, norm=${headCheck.maxNormDeg.toFixed(3)} deg, ao=${headCheck.maxAOErr.toFixed(5)})`,
  );
  console.log(
    `Body (res=${body.res}): ${body.vCount} verts (welded from ${body.rawV}), ${body.triCount} tris, ` +
      `strip-edge ${(body.edgeHitRate * 100).toFixed(1)}%, max|d|=${body.maxResidualD.toFixed(6)}, ` +
      `err(pos=${bodyCheck.maxPosErr.toFixed(6)}, norm=${bodyCheck.maxNormDeg.toFixed(3)} deg, ao=${bodyCheck.maxAOErr.toFixed(5)})`,
  );
  console.log(
    `Payload: ${binBytes} B binary | ${rawBytes} B (${(rawBytes / 1024).toFixed(2)} KB) raw JS | ` +
      `${gzipBytes} B (${(gzipBytes / 1024).toFixed(2)} KB) gzip-9 | ` +
      `${brotliBytes} B (${(brotliBytes / 1024).toFixed(2)} KB) brotli`,
  );
  console.log(
    `Unpack: cold ${coldUnpackMs.toFixed(2)} ms | warm avg ${warmUnpackMs.toFixed(2)} ms (head + body combined)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
