import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createMemoirGallery } from './memoir.js';

// ---------------------------------------------------------------------------
// Utility math & deterministic PRNG (zero runtime allocations in hot loop)
// ---------------------------------------------------------------------------

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
const easeOutQuint = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 5);
const easeInOutCubic = (t) => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Reusable scratch objects to prevent per-frame GC churn
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _vRight = new THREE.Vector3();
const _vUp = new THREE.Vector3();
const _vFwd = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _scale = new THREE.Vector3();
const _colA = new THREE.Color();
const _colB = new THREE.Color();
const _colC = new THREE.Color();
const _colD = new THREE.Color();
const _colE = new THREE.Color();
const _colF = new THREE.Color();
const _skySphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 58);

// Shared ocean swell height (matches water vertex shader so origami boats bob in lockstep)
function sampleOceanHeight(x, z, time) {
  const distCenter = Math.hypot(x, z + 1.1);
  const calmNearIslet = smoothstep(1.8, 6.2, distCenter);
  const w1 = Math.sin(x * 0.24 + time * 0.72 + z * 0.14) * 0.032;
  const w2 = Math.cos(z * 0.31 - time * 0.58 + x * 0.11) * 0.024;
  const w3 = Math.sin((x - z) * 0.48 + time * 1.05) * 0.011;
  return (w1 + w2 + w3) * (0.28 + 0.72 * calmNearIslet);
}

// Sky palette stops (luminous, dreamy pastel sapphire-blue -> sea-glass emerald-aqua ROMANTIC night gradient;
// gentle medium saturation prevents harsh neon glare while warm moonlight + lifted twilight ambient keeps kittens & pier bright, warm, and fairytale-romantic!)
const MELODY_PALETTE = {
  dusk: {
    zenith: new THREE.Color('#0B1E46'),
    mid: new THREE.Color('#163D6E'),
    horizon: new THREE.Color('#42989A'),
    deepWater: new THREE.Color('#071E38'),
    moon: new THREE.Color('#FFF2DE'),
    ambient: new THREE.Color('#384B72'),
    rim: new THREE.Color('#FFE2BE'),
    fog: new THREE.Color('#1B485E'),
  },
  midnight: {
    zenith: new THREE.Color('#08193B'),
    mid: new THREE.Color('#123564'),
    horizon: new THREE.Color('#368892'),
    deepWater: new THREE.Color('#061830'),
    moon: new THREE.Color('#FFF5E4'),
    ambient: new THREE.Color('#34466E'),
    rim: new THREE.Color('#FFECD4'),
    fog: new THREE.Color('#153C54'),
  },
  aurora: {
    zenith: new THREE.Color('#0A2148'),
    mid: new THREE.Color('#174870'),
    horizon: new THREE.Color('#4BA8A2'),
    deepWater: new THREE.Color('#08243E'),
    moon: new THREE.Color('#FFF4E6'),
    ambient: new THREE.Color('#3A5076'),
    rim: new THREE.Color('#E6F3EE'),
    fog: new THREE.Color('#1E5264'),
  },
};

const DEPART_PALETTE = {
  bluehour: {
    zenith: new THREE.Color('#060D1E'),
    mid: new THREE.Color('#182C4C'),
    horizon: new THREE.Color('#667794'),
    deepWater: new THREE.Color('#060F1F'),
    moon: new THREE.Color('#E2ECF8'),
    ambient: new THREE.Color('#1F334F'),
    rim: new THREE.Color('#97BCE0'),
    fog: new THREE.Color('#13243D'),
  },
  tide: {
    zenith: new THREE.Color('#081328'),
    mid: new THREE.Color('#223A5D'),
    horizon: new THREE.Color('#9E888C'),
    deepWater: new THREE.Color('#081426'),
    moon: new THREE.Color('#F0E8E2'),
    ambient: new THREE.Color('#293E5C'),
    rim: new THREE.Color('#C4B8CC'),
    fog: new THREE.Color('#1F334F'),
  },
  dawn: {
    zenith: new THREE.Color('#10203C'),
    mid: new THREE.Color('#304B72'),
    horizon: new THREE.Color('#C49B8E'),
    deepWater: new THREE.Color('#0C1A30'),
    moon: new THREE.Color('#F7EAE0'),
    ambient: new THREE.Color('#3A4E6C'),
    rim: new THREE.Color('#E2C0B2'),
    fog: new THREE.Color('#354A66'),
  },
};

const LANTERN_TINTS = {
  amber: new THREE.Color(1.0, 0.54, 0.14),
  rose: new THREE.Color(1.0, 0.34, 0.24),
  ivory: new THREE.Color(1.0, 0.78, 0.46),
};

const BOAT_TINTS = {
  silver: {
    paper: new THREE.Color('#DCE6F5'),
    ember: new THREE.Color(1.65, 1.06, 0.48),
    reflect: new THREE.Color(0.92, 0.72, 0.44),
  },
  mist: {
    paper: new THREE.Color('#CBE0F2'),
    ember: new THREE.Color(1.25, 1.38, 1.65),
    reflect: new THREE.Color(0.62, 0.78, 0.96),
  },
  dawn: {
    paper: new THREE.Color('#F0D4CA'),
    ember: new THREE.Color(1.75, 0.95, 0.42),
    reflect: new THREE.Color(0.98, 0.64, 0.42),
  },
};

const MELODY_PRESETS = [
  { key: 'dusk', label: 'DUSK', altitude: 0.08 },
  { key: 'midnight', label: 'MIDNIGHT', altitude: 0.45 },
  { key: 'aurora', label: 'AURORA', altitude: 0.92 },
];

const DEPART_PRESETS = [
  { key: 'bluehour', label: 'BLUE HOUR', altitude: 0.20 },
  { key: 'tide', label: 'RECEDING TIDE', altitude: 0.52 },
  { key: 'dawn', label: 'DAWN', altitude: 0.86 },
];

// ---------------------------------------------------------------------------
// GLSL Shader Sources
// ---------------------------------------------------------------------------

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vWorldDir;

  uniform float uTime;
  uniform float uMode;
  uniform float uSkyAltitude;
  uniform vec3 uMoonDir;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uMoonColor;
  uniform float uAuroraStrength;
  uniform float uMilkyWayStrength;
  uniform float uClimaxGlow;
  uniform float uDawnBloom;
  uniform float uAudioLevel;
  uniform float uAudioBass;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);

    float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
    float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    float nxy0 = mix(nx00, nx10, f.y);
    float nxy1 = mix(nx01, nx11, f.y);
    return mix(nxy0, nxy1, f.z);
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.52;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.06 + vec3(11.3, 7.1, 5.7);
      a *= 0.5;
    }
    return v;
  }

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.05 + vec2(4.2, 1.9);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);

    // Rich 3-stop atmospheric gradient (stays cleanly < 0.78 linear to preserve selective bloom)
    vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.24, h));
    col = mix(col, uZenithColor, smoothstep(0.14, 0.68, h));

    // Restrained Rayleigh horizon glow band encircling all 360 degrees
    float horizonBand = exp(-abs(dir.y) * 14.0);
    col += uHorizonColor * horizonBand * (0.16 + 0.10 * uDawnBloom);

    // Dusk twilight sea-glass blue-to-emerald horizon whisper (subtle & glare-free)
    if (uMode < 0.5) {
      float duskMask = 1.0 - smoothstep(0.0, 0.36, uSkyAltitude);
      vec3 horizDir = normalize(vec3(dir.x, 0.0, dir.z) + vec3(0.0001));
      float sunAz = max(dot(horizDir, normalize(vec3(-0.12, 0.0, -0.99))), 0.0);
      float beltOfVenus = max(dot(horizDir, normalize(vec3(0.12, 0.0, 0.99))), 0.0);
      col += vec3(0.03, 0.22, 0.25) * pow(sunAz, 3.0) * exp(-max(dir.y, 0.0) * 10.5) * duskMask * 0.16;
      col += vec3(0.04, 0.16, 0.36) * pow(beltOfVenus, 2.2) * exp(-max(dir.y, 0.0) * 9.5) * duskMask * 0.14;
    }

    // Mie Atmospheric Moon Scattering Halo (bass breathes subtle lunar glow)
    float cosTheta = max(dot(dir, normalize(uMoonDir)), 0.0);
    float mieWide = pow(cosTheta, 18.0) * 0.065;
    float mieMid = pow(cosTheta, 64.0) * 0.16;
    float mieTight = pow(cosTheta, 200.0) * 0.34;
    col += uMoonColor * (mieWide + mieMid + mieTight) * (0.86 + 0.14 * uAudioLevel + 0.10 * uAudioBass);

    // 360° Full-Arc Volumetric Milky Way Band (great-circle dust rifts rich from every azimuth!)
    if (uMilkyWayStrength > 0.01 && dir.y > -0.02) {
      vec3 galNormal = normalize(vec3(0.78, 0.52, -0.34));
      float galDist = dot(dir, galNormal);
      float band = exp(-galDist * galDist * 15.0);
      float wideGlow = exp(-galDist * galDist * 4.0);

      float cloudA = fbm3(dir * 4.2 + vec3(0.0, uTime * 0.003, 0.0));
      float cloudB = fbm3(dir * 8.6 + vec3(3.1, -1.7, 2.4));
      float dustRift = smoothstep(0.38, 0.68, fbm3(dir * 6.0 + vec3(8.0, 1.2, 4.5)));

      float horizonFade = smoothstep(0.0, 0.15, dir.y);
      vec3 mwTint = mix(vec3(0.16, 0.30, 0.64), vec3(0.72, 0.80, 0.98), cloudA);
      mwTint += vec3(0.54, 0.26, 0.60) * smoothstep(0.45, 0.82, cloudB) * 0.58;
      float mwMask = (band * (0.58 + 0.82 * cloudA) * (1.0 - dustRift * 0.64) + wideGlow * 0.18 * cloudB);
      col += mwTint * mwMask * horizonFade * uMilkyWayStrength * (0.60 + 0.08 * uAudioBass);

      // Crisp micro star-cloud shimmer along galactic spine
      float micro = pow(max(noise3(dir * 74.0), 0.0), 9.0) * band * horizonFade * uMilkyWayStrength;
      col += vec3(0.88, 0.93, 1.0) * micro * 0.96;
    }

    // 360° Full-Panorama Flowing GLSL Blue-Green Silk Aurora Curtains (real vertical polar ribbons!)
    if (uAuroraStrength > 0.01 && dir.y > 0.02) {
      float az = atan(dir.x, -dir.z);
      float t = uTime * 0.18;
      // Seamless periodic 360° coordinates on cylinder around zenith so ZERO seam at +-PI!
      vec2 ringCoord = vec2(cos(az), sin(az));
      float n1 = fbm2(ringCoord * 1.55 + vec2(t * 0.28, -t * 0.18));
      float n2 = fbm2(ringCoord * 2.25 + vec2(-t * 0.24, t * 0.16));

      float bassBreath = 1.0 + 0.24 * uAudioBass;
      // Undulating lower hem of two sweeping northern-lights curtains arching across the upper sky
      float base1 = 0.19 + 0.055 * sin(az * 2.0 + t * 0.85 + n1 * 3.4) + 0.025 * cos(az * 3.0 - t * 0.55);
      float base2 = 0.29 + 0.065 * cos(az * 2.0 - t * 0.72 + n2 * 3.0) + 0.028 * sin(az * 4.0 + t * 0.48);

      // Asymmetric real aurora curtain profile: crisp luminous lower edge rising into tall silky vertical veils!
      float dy1 = dir.y - base1;
      float dy2 = dir.y - base2;
      float curtain1 = smoothstep(-0.025, 0.020, dy1) * exp(-max(dy1, 0.0) * 6.8);
      float curtain2 = smoothstep(-0.025, 0.022, dy2) * exp(-max(dy2, 0.0) * 6.2);

      // Fine vertical shimmering silk rays dancing along each curtain
      float rays1 = 0.34 + 0.66 * pow(noise2(vec2(ringCoord.x * 7.5 + ringCoord.y * 6.8 + t * 0.65, dir.y * 2.2 - t * 0.12)), 1.35);
      float rays2 = 0.34 + 0.66 * pow(noise2(vec2(ringCoord.y * 8.6 - ringCoord.x * 7.2 - t * 0.58, dir.y * 2.5 + t * 0.10)), 1.35);

      float vFade = smoothstep(0.06, 0.15, dir.y) * (1.0 - smoothstep(0.56, 0.84, dir.y));
      // True sapphire-blue -> sea-glass aqua -> luminous emerald-green vertical gradient along the curtain height!
      vec3 emeraldHem = vec3(0.06, 0.82, 0.54);
      vec3 aquaMid = vec3(0.05, 0.58, 0.74);
      vec3 sapphireTop = vec3(0.08, 0.32, 0.86);
      float h1 = clamp(dy1 * 4.5, 0.0, 1.0);
      float h2 = clamp(dy2 * 4.5, 0.0, 1.0);
      vec3 auroraCol1 = h1 < 0.45
        ? mix(emeraldHem, aquaMid, h1 / 0.45)
        : mix(aquaMid, sapphireTop, (h1 - 0.45) / 0.55);
      vec3 auroraCol2 = h2 < 0.45
        ? mix(aquaMid, emeraldHem, h2 / 0.45)
        : mix(emeraldHem, sapphireTop, (h2 - 0.45) / 0.55);

      vec3 aurora = (auroraCol1 * curtain1 * rays1 * 0.72 + auroraCol2 * curtain2 * rays2 * 0.52)
        * vFade * uAuroraStrength * bassBreath;
      col += aurora;
    }

    // Depart Mode: 360° Delicate Layered Drifting Dawn Cirrus Mist Bands
    if (uMode > 0.5 && dir.y > -0.01) {
      float az = atan(dir.x, -dir.z);
      vec2 cRing = vec2(cos(az), sin(az)) * (1.4 / (max(dir.y, 0.06) + 0.35));
      float drift = uTime * 0.026;
      float cirrus1 = fbm2(cRing * 0.85 + vec2(drift, -drift * 0.3));
      float cirrus2 = fbm2(cRing * 1.75 + vec2(-drift * 0.55, drift * 0.18));
      float cloudShape = smoothstep(0.46, 0.82, cirrus1 * 0.68 + cirrus2 * 0.32);
      float mistMask = smoothstep(0.0, 0.07, dir.y) * (1.0 - smoothstep(0.18, 0.45, dir.y));
      vec3 cloudGlow = mix(uHorizonColor * 0.92, vec3(0.68, 0.46, 0.44), 0.35 + 0.45 * uDawnBloom);
      col = mix(col, cloudGlow, cloudShape * mistMask * (0.38 + 0.22 * uDawnBloom));
    }

    // Subtle sea-glass teal atmospheric scatter encircling the 360° horizon
    if (uClimaxGlow > 0.01) {
      float festBand = exp(-max(dir.y, 0.0) * 10.0);
      col += vec3(0.03, 0.20, 0.22) * festBand * uClimaxGlow * 0.08;
    }

    // Keep background sky smoothly under bloom threshold so ONLY lanterns/stars/moon/meteors bloom!
    col = min(col, vec3(0.96, 0.96, 0.98));

    if (dir.y < 0.0) {
      col = mix(col, uHorizonColor * 0.20, smoothstep(0.0, -0.25, dir.y));
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const STARFIELD_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  attribute float aHero;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uStarVisibility;
  uniform float uMusicPulse;
  uniform float uAudioHigh;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vHero;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vec3 dir = normalize(position);
    float horizonFade = smoothstep(0.015, 0.16, dir.y);

    float twinkle = 0.62 + 0.38 * sin(uTime * (1.4 + fract(aPhase * 7.13) * 2.5) + aPhase * 6.2831);
    float sparkle = 1.0 + uMusicPulse * (0.24 + 0.42 * aHero) + uAudioHigh * (0.14 + 0.30 * aHero);

    float hdrBoost = mix(0.88, 1.62, aHero);
    vColor = aColor * hdrBoost * twinkle * sparkle;
    vAlpha = horizonFade * uStarVisibility * (0.45 + 0.55 * twinkle);
    vHero = aHero;

    float pt = aSize * uPixelRatio * (0.76 + 0.34 * twinkle) * (1.0 + (uMusicPulse * 0.18 + uAudioHigh * 0.14) * aHero);
    gl_PointSize = clamp(pt, 1.0, 38.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const STARFIELD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vHero;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 28.0);
    float halo = smoothstep(0.5, 0.0, d) * 0.24;

    float crossX = exp(-abs(uv.y) * 32.0) * exp(-abs(uv.x) * 6.5);
    float crossY = exp(-abs(uv.x) * 32.0) * exp(-abs(uv.y) * 6.5);
    float crossGlow = (crossX + crossY) * vHero * 0.52;

    float mask = clamp(core + halo + crossGlow, 0.0, 1.5);
    float alpha = clamp(mask * vAlpha, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor * mask, alpha);
  }
`;

const MOON_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vLocalPos = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MOON_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vLocalPos;
  varying vec3 vWorldPos;

  uniform sampler2D uAlbedoMap;
  uniform sampler2D uBumpMap;
  uniform float uMoonPhase;
  uniform vec3 uMoonTint;
  uniform float uDragGlow;
  uniform float uAudioLevel;
  uniform float uMode;

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
      f.z
    );
  }

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);

    vec3 texCol = texture2D(uAlbedoMap, vUv).rgb;
    float bumpC = texture2D(uBumpMap, vUv).r;
    float bumpX = texture2D(uBumpMap, vUv + vec2(0.003, 0.0)).r;
    float bumpY = texture2D(uBumpMap, vUv + vec2(0.0, 0.003)).r;
    float micro = noise3(vLocalPos * 14.0) * 0.5 + noise3(vLocalPos * 31.0) * 0.25;

    vec3 upRef = abs(N.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 T = normalize(cross(upRef, N));
    vec3 B = cross(N, T);
    vec3 Np = normalize(N + T * (bumpC - bumpX) * 1.65 + B * (bumpC - bumpY) * 1.65);

    float phaseAngle = (uMoonPhase - 0.5) * 6.2831853;
    vec3 sunDir = normalize(vec3(sin(phaseAngle) * 0.82, 0.24, cos(phaseAngle) * 0.82 + 0.58));
    float ndl = dot(Np, sunDir);
    float lit = smoothstep(-0.20, 0.36, ndl);
    float poeticLit = mix(0.38, 1.0, lit);

    vec3 lunarBase = texCol * (0.84 + 0.24 * micro) * uMoonTint;
    vec3 earthshine = mix(vec3(0.12, 0.15, 0.28), vec3(0.20, 0.26, 0.40), uMode) * texCol;

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float peak = 1.02 + 0.18 * uDragGlow + 0.08 * uAudioLevel;
    vec3 col = mix(earthshine, lunarBase * peak, poeticLit);
    col += uMoonTint * fresnel * (0.48 + 0.32 * uDragGlow + 0.12 * uAudioLevel);

    gl_FragColor = vec4(col, 1.0);
  }
`;

const MOON_CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const MOON_CORONA_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  uniform vec3 uMoonColor;
  uniform float uDragGlow;
  uniform float uAudioLevel;

  void main() {
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float halo = pow(ndv, 3.4) * smoothstep(0.0, 0.55, ndv);
    float intensity = halo * (0.38 + 0.28 * uDragGlow + 0.14 * uAudioLevel);
    gl_FragColor = vec4(uMoonColor * intensity, intensity);
  }
`;

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec4 uRipples[8];

  varying vec3 vWorldPos;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    float distCenter = length(wp.xz - vec2(0.0, -1.1));
    float calmNearIslet = smoothstep(1.8, 6.2, distCenter);

    float w1 = sin(wp.x * 0.24 + uTime * 0.72 + wp.z * 0.14) * 0.032;
    float w2 = cos(wp.z * 0.31 - uTime * 0.58 + wp.x * 0.11) * 0.024;
    float w3 = sin((wp.x - wp.z) * 0.48 + uTime * 1.05) * 0.011;
    float waveY = (w1 + w2 + w3) * (0.28 + 0.72 * calmNearIslet);

    float rippleY = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age > 0.0 && age < 6.0 && r.w > 0.005) {
        float d = length(wp.xz - r.xy);
        float radius = age * 2.45;
        float env = exp(-pow((d - radius) * 1.55, 2.0)) * exp(-age * 0.85);
        rippleY += sin((d - radius) * 10.0) * env * r.w * 0.020;
      }
    }

    wp.y += waveY + rippleY;
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;

  uniform float uTime;
  uniform float uMode;
  uniform float uSkyAltitude;
  uniform vec3 uMoonDir;
  uniform vec3 uMoonColor;
  uniform vec3 uZenithColor;
  uniform vec3 uMidColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uDeepWaterColor;
  uniform vec3 uFogColor;
  uniform float uAuroraStrength;
  uniform float uMilkyWayStrength;
  uniform float uClimaxGlow;
  uniform float uDawnBloom;
  uniform float uAudioLevel;
  uniform float uAudioBass;
  uniform float uAudioHigh;

  uniform vec3 uPierLanternPos;
  uniform vec3 uPierLanternColor;
  uniform float uPierLanternIntensity;

  uniform vec4 uRipples[8];
  uniform vec4 uFloatLights[16];
  uniform vec3 uFloatColors[16];

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmWater(vec2 p) {
    float v = 0.0;
    float a = 0.50;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.04 + vec2(3.7, 1.9);
      a *= 0.48;
    }
    return v;
  }

  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += fbmWater(p * 0.44 + vec2(t * 0.16, t * 0.11)) * 0.55;
    h += fbmWater(p * 1.24 + vec2(-t * 0.24, t * 0.19)) * 0.28;
    h += noise2(p * 3.3 + vec2(t * 0.42, -t * 0.34)) * 0.11;
    return h;
  }

  vec3 sampleReflectedSky(vec3 R) {
    float h = clamp(R.y, 0.0, 1.0);
    vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.26, h));
    sky = mix(sky, uZenithColor, smoothstep(0.16, 0.72, h));

    // 360° Reflected Milky Way starlight sheen
    if (uMilkyWayStrength > 0.01) {
      vec3 galN = normalize(vec3(0.78, 0.52, -0.34));
      float gd = dot(R, galN);
      float band = exp(-gd * gd * 14.0);
      sky += vec3(0.22, 0.34, 0.62) * band * smoothstep(0.02, 0.22, h) * uMilkyWayStrength * 0.36;
    }

    // 360° Reflected Flowing Aurora Silk Ribbons (matching sky dome at every azimuth!)
    if (uAuroraStrength > 0.01 && R.y > 0.01) {
      float az = atan(R.x, -R.z);
      float t = uTime * 0.16;
      vec2 ringCoord = vec2(cos(az), sin(az));
      float n1 = noise2(ringCoord * 1.6 + vec2(t * 0.26, -t * 0.18));
      float base1 = 0.19 + 0.055 * sin(az * 2.0 + t * 0.85 + n1 * 3.4);
      float dy1 = R.y - base1;
      float curtain1 = smoothstep(-0.025, 0.022, dy1) * exp(-max(dy1, 0.0) * 6.5);
      vec3 aCol = mix(vec3(0.06, 0.78, 0.54), vec3(0.08, 0.34, 0.84), clamp(dy1 * 4.2, 0.0, 1.0));
      sky += aCol * curtain1 * smoothstep(0.05, 0.15, R.y) * uAuroraStrength * (0.58 + 0.16 * uAudioBass);
    }

    // 360° Crisp Star-Mirror Pinpricks reflected on calm water (sparkle with piano high band!)
    vec2 starGrid = floor((R.xz / (R.y + 0.34)) * 28.0);
    float sRnd = hash21(starGrid);
    if (sRnd > 0.972 && R.y > 0.04) {
      float tw = 0.45 + 0.55 * sin(uTime * 3.2 + sRnd * 62.8);
      sky += vec3(0.80, 0.92, 1.0) * tw * (1.0 - uMode * 0.52) * (0.62 + 0.38 * uAudioHigh);
    }

    // Reflected Moon glow
    float mCos = max(dot(R, normalize(uMoonDir)), 0.0);
    sky += uMoonColor * (pow(mCos, 22.0) * 0.24 + pow(mCos, 120.0) * 0.48);

    // Keep reflected sky cleanly below bloom threshold so only specular sparkles bloom!
    return min(sky, vec3(0.82, 0.84, 0.88));
  }

  void main() {
    vec3 p = vWorldPos;
    vec3 V = normalize(cameraPosition - p);
    float camDist = length(cameraPosition - p);

    // Distance-damped FBM capillary + swell normal perturbation
    float detailFade = 1.0 - smoothstep(14.0, 82.0, camDist);
    float eps = mix(0.28, 0.085, detailFade);
    float hC = waveHeight(p.xz, uTime);
    float hX = waveHeight(p.xz + vec2(eps, 0.0), uTime);
    float hZ = waveHeight(p.xz + vec2(0.0, eps), uTime);
    float normalAmp = mix(0.11, 0.24, detailFade);
    vec2 grad = vec2(hC - hX, hC - hZ) / eps * normalAmp;

    // 8-Slot Interactive GPU Ripple Ring Uniform Array
    float rippleCrest = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 r = uRipples[i];
      float age = uTime - r.z;
      if (age > 0.0 && age < 6.0 && r.w > 0.005) {
        vec2 delta = p.xz - r.xy;
        float dist = length(delta) + 0.0001;
        float radius = age * 2.45;
        float diff = dist - radius;
        float env = exp(-diff * diff * 2.35) * exp(-age * 0.82) * r.w;
        float wave = sin(diff * 12.0);
        float dWave = cos(diff * 12.0) * 12.0 * env;
        grad += (delta / dist) * dWave * 0.048;
        rippleCrest += pow(max(wave, 0.0), 3.0) * env;
      }
    }

    vec3 N = normalize(vec3(grad.x, 1.0, grad.y));
    float ndv = max(dot(N, V), 0.0);

    // Rich glossy Schlick Fresnel (deep abyssal foreground -> reflective distant mirror)
    float fresnel = 0.06 + 0.84 * pow(1.0 - ndv, 4.2);
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.004);
    vec3 skyReflect = sampleReflectedSky(R);

    vec3 deepCol = uDeepWaterColor;
    vec3 deepTint = uMode < 0.5 ? vec3(0.010, 0.058, 0.072) : vec3(0.012, 0.042, 0.085);
    deepCol += deepTint * (1.0 - uMode * 0.4) * smoothstep(22.0, 2.0, camDist);
    vec3 col = mix(deepCol, skyReflect, fresnel);

    // Shimmering Volumetric Moon-Path Specular Glint Column (dances with high-frequency piano!)
    vec3 Lmoon = normalize(uMoonDir);
    vec3 H = normalize(Lmoon + V);
    float ndh = max(dot(N, H), 0.0);

    float microN1 = noise2(p.xz * 5.2 + vec2(uTime * 0.65, -uTime * 0.42)) - 0.5;
    float microN2 = noise2(p.xz * 7.1 + vec2(-uTime * 0.52, uTime * 0.61)) - 0.5;
    vec3 Nmicro = normalize(N + vec3(microN1, 0.0, microN2) * 0.28 * detailFade);
    float ndhMicro = max(dot(Nmicro, H), 0.0);

    float broadPath = pow(ndh, 46.0) * 0.22;
    float tightGlint = pow(ndh, 380.0) * 1.15;
    float shinkaiSparkle = pow(ndhMicro, 190.0) * (1.42 + 0.45 * uAudioHigh);
    vec3 moonSpecColor = mix(uMoonColor, vec3(0.84, 0.94, 1.0), 0.24);
    vec3 moonSpec = moonSpecColor * (broadPath + tightGlint + shinkaiSparkle) * (0.86 + 0.14 * uAudioLevel);
    col += moonSpec / (1.0 + moonSpec * 0.32);

    // Ambient 360° star-mirror pinpoint water sparkles (so rear/side ocean sparkles with piano highs!)
    float omniSpark = pow(max(noise2(p.xz * 6.4 + vec2(uTime * 0.38, -uTime * 0.29)), 0.0), 16.0);
    col += mix(uMoonColor, vec3(0.76, 0.90, 1.0), 0.55) * omniSpark * detailFade * (0.38 + 0.68 * uAudioHigh) * (1.0 - uMode * 0.35);

    // Warm Molten Pier Lantern Reflection Column
    {
      vec3 lp = uPierLanternPos;
      vec3 toL = lp - p;
      float horizDist = length(toL.xz);
      vec3 lDir = normalize(vec3(toL.x, abs(lp.y) + 0.35, toL.z));
      vec3 Hl = normalize(lDir + V);
      float specP = pow(max(dot(N, Hl), 0.0), 54.0) * 0.55 + pow(max(dot(Nmicro, Hl), 0.0), 160.0) * 0.95;
      float atten = 1.0 / (1.0 + horizDist * horizDist * 0.22);
      col += uPierLanternColor * specP * atten * uPierLanternIntensity * 0.42;
    }

    // 16-Slot Dynamic Floating Sky-Lantern / Origami-Boat Reflections
    vec3 floatAccum = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      vec4 fl = uFloatLights[i];
      if (fl.w > 0.01) {
        vec3 toF = fl.xyz - p;
        float dist2 = dot(toF.xz, toF.xz);
        vec3 fDir = normalize(vec3(toF.x, max(fl.y, 0.20) + 0.30, toF.z));
        vec3 Hf = normalize(fDir + V);
        float ndhf = max(dot(N, Hf), 0.0);
        float ndhfM = max(dot(Nmicro, Hf), 0.0);
        float specTight = pow(ndhfM, 130.0) * 0.95;
        float specSoft = pow(ndhf, 32.0) * 0.22;
        float atten = 1.0 / (1.0 + dist2 * 0.14 + fl.y * 0.12);
        floatAccum += uFloatColors[i] * (specTight + specSoft) * atten * fl.w;
      }
    }
    floatAccum = floatAccum / (1.0 + floatAccum * 0.85);
    col += floatAccum * (0.95 + uClimaxGlow * 0.38);

    // Subtle sea-glass blue-green lake shimmer (warm floating lanterns stay jewel-gold on top!)
    if (uClimaxGlow > 0.01) {
      vec3 lakeDir = normalize(vec3(-V.x, 0.32, -V.z) + vec3(0.0001));
      float lakeTeal = pow(max(dot(Nmicro, normalize(lakeDir + V)), 0.0), 42.0);
      float lakeSpark = pow(max(dot(Nmicro, normalize(lakeDir + V)), 0.0), 170.0);
      col += vec3(0.04, 0.28, 0.28) * (lakeTeal * 0.08 + lakeSpark * 0.24) * uClimaxGlow;
    }

    // Crisp Luminous Interactive Ripple Ring Crests (Melody: sapphire-aqua -> mint-emerald; Depart: cool ice-blue)
    if (rippleCrest > 0.002) {
      float rc = rippleCrest / (1.0 + rippleCrest * 1.1);
      vec3 ripCol = uMode < 0.5
        ? mix(vec3(0.22, 0.76, 1.0), vec3(0.28, 0.96, 0.74), 0.55)
        : mix(vec3(0.62, 0.80, 1.0), vec3(0.98, 0.76, 0.62), 0.42);
      col += ripCol * rc * 0.92;
    }

    // Delicate Wet Shoreline Rim Shimmer around Islet
    float isletDist = length((p.xz - vec2(0.0, -1.85)) * vec2(0.84, 1.08));
    float shoreRing = exp(-pow((isletDist - 2.95) * 4.2, 2.0));
    float lap = 0.45 + 0.55 * sin(uTime * 2.2 - isletDist * 9.5 + hC * 4.0);
    col += mix(uHorizonColor, uMoonColor, 0.4) * shoreRing * lap * 0.12;

    // Seamless 360° Exponential Horizon Fog Blend
    float fogFactor = 1.0 - exp(-pow(camDist * 0.0148, 2.0));
    vec3 horizonBlend = mix(uFogColor, uHorizonColor, 0.48);
    col = mix(col, min(horizonBlend, vec3(0.76)), clamp(fogFactor, 0.0, 0.985));

    gl_FragColor = vec4(col, 1.0);
  }
`;

// Soft Atmospheric 360° Distant Misty Coastal Silhouette Ring Shader
const COAST_RING_VERTEX_SHADER = /* glsl */ `
  varying float vHeight;
  varying vec3 vWorldPos;
  void main() {
    vHeight = position.y;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const COAST_RING_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying float vHeight;
  varying vec3 vWorldPos;

  uniform vec3 uSilhouetteColor;
  uniform vec3 uMistColor;
  uniform vec3 uRimColor;
  uniform vec3 uMoonDir;
  uniform float uDepthMix;

  void main() {
    vec3 dir = normalize(vWorldPos);
    float crest = smoothstep(0.4, 3.8, vHeight);
    float baseMist = 1.0 - smoothstep(0.0, 1.65, vHeight);
    float moonBack = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z)), normalize(vec3(uMoonDir.x, 0.0, uMoonDir.z))), 0.0), 4.0);

    vec3 col = mix(uSilhouetteColor, uMistColor, uDepthMix * 0.62 + baseMist * 0.48);
    col += uRimColor * crest * moonBack * 0.14;
    col = min(col, vec3(0.72));
    gl_FragColor = vec4(col, 0.94);
  }
`;

const DISTANT_LANTERN_VERTEX_SHADER = /* glsl */ `
  attribute float aPhase;
  attribute float aSize;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uAudioMid;

  varying float vTwinkle;

  void main() {
    vTwinkle = 0.58 + 0.42 * sin(uTime * (1.2 + fract(aPhase * 5.3) * 1.4) + aPhase * 6.2831);
    vTwinkle *= (1.0 + 0.18 * uAudioMid);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uPixelRatio * (0.85 + 0.25 * vTwinkle), 1.4, 8.5);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const DISTANT_LANTERN_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying float vTwinkle;
  uniform vec3 uColor;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;
    float core = exp(-r * r * 24.0);
    float halo = smoothstep(0.5, 0.0, r) * 0.35;
    float m = core + halo;
    gl_FragColor = vec4(uColor * (0.85 + 0.38 * core) * vTwinkle, clamp(m * vTwinkle * 0.85, 0.0, 1.0));
  }
`;

const LANTERN_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec4 aSeed;    // x: phase, y: riseSpeed, z: orbitAmp, w: swayFreq
  attribute vec3 aTint;
  attribute vec4 aState;   // x: activeAlpha, y: launchTime, z: scale, w: kind (0=ambient, 1=hero, 2=climax, 3=bokeh)

  uniform float uTime;
  uniform float uClimaxProgress;
  uniform float uWindGust;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vSeed;
  varying float vAlpha;
  varying vec3 vNormalV;

  void main() {
    vUv = uv;
    vTint = aTint;
    vSeed = aSeed.x;

    float kind = aState.w;
    float scale = aState.z;
    float alpha = aState.x;
    vec3 basePos = aOrigin;

    if (kind < 0.5) {
      float cycle = 34.0;
      float tLoop = mod(uTime * aSeed.y + aSeed.x * cycle, cycle);
      float life = tLoop / cycle;
      basePos.y += tLoop * 0.48;
      basePos.x += sin(uTime * 0.28 + aSeed.x * 12.0) * aSeed.z + cos(life * 6.2831 + aSeed.x * 5.0) * 0.85 + uWindGust * 0.55;
      basePos.z += cos(uTime * 0.22 + aSeed.x * 9.0) * (aSeed.z * 0.65);
      alpha *= smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.84, 1.0, life));
    } else if (kind < 1.5) {
      float age = max(0.0, uTime - aState.y);
      float fadeIn = smoothstep(0.0, 0.45, age);
      float fadeOut = 1.0 - smoothstep(26.0, 34.0, age);
      float rise = age * (0.58 + 0.14 * smoothstep(0.0, 6.0, age));
      basePos.y += rise;
      basePos.x += sin(age * 0.68 + aSeed.x * 6.28) * (0.35 + age * 0.055);
      basePos.z -= age * 0.28 + sin(age * 0.42 + aSeed.x * 3.1) * 0.22;
      scale *= (0.48 + 0.52 * smoothstep(0.0, 0.72, age));
      alpha *= fadeIn * fadeOut;
    } else if (kind < 2.5) {
      // Perpetual 360° Golden Spiral Thermal River encircling the island forever from Frame 1!
      float cycle = 32.0;
      float tLoop = mod(uTime * (0.72 + aSeed.y * 0.46) + aSeed.x * cycle + uClimaxProgress * 5.0, cycle);
      float life = tLoop / cycle;
      float baseAng = atan(aOrigin.z, aOrigin.x);
      float baseRad = length(aOrigin.xz);
      float spiralAng = baseAng + tLoop * (0.085 + fract(aSeed.x * 3.7) * 0.045);
      float radius = baseRad * (1.0 + life * 0.18) + sin(tLoop * 0.42 + aSeed.x * 12.0) * (0.95 + uWindGust * 0.45);
      basePos.x = cos(spiralAng) * radius + uWindGust * 0.42 * life;
      basePos.z = sin(spiralAng) * radius;
      basePos.y = aOrigin.y + tLoop * (0.52 + aSeed.y * 0.24);
      alpha *= smoothstep(0.0, 0.09, life) * (1.0 - smoothstep(0.84, 1.0, life));
    } else {
      basePos.y += sin(uTime * 0.55 + aSeed.x * 6.28) * 0.14;
      basePos.x += cos(uTime * 0.35 + aSeed.x * 4.0) * 0.12;
    }

    vAlpha = alpha;

    float windSway = 1.0 + uWindGust * 0.85;
    float swayX = sin(uTime * aSeed.w + aSeed.x * 19.0) * 0.09 * windSway;
    float swayZ = cos(uTime * (aSeed.w * 0.83) + aSeed.x * 13.0) * 0.09 * windSway;
    float cx = cos(swayX), sx = sin(swayX);
    float cz = cos(swayZ), sz = sin(swayZ);

    vec3 localP = position * scale;
    localP = vec3(localP.x * cz - localP.y * sz, localP.x * sz + localP.y * cz, localP.z);
    localP = vec3(localP.x, localP.y * cx - localP.z * sx, localP.y * sx + localP.z * cx);

    vec3 localN = normal;
    localN = vec3(localN.x * cz - localN.y * sz, localN.x * sz + localN.y * cz, localN.z);
    localN = normalize(vec3(localN.x, localN.y * cx - localN.z * sx, localN.y * sx + localN.z * cx));
    vNormalV = normalize(mat3(viewMatrix) * localN);

    vec3 worldPos = basePos + localP;
    if (alpha < 0.002) {
      worldPos = vec3(0.0, -999.0, 0.0);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const LANTERN_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vTint;
  varying float vSeed;
  varying float vAlpha;
  varying vec3 vNormalV;

  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uAudioMid;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  void main() {
    if (vAlpha < 0.01) discard;

    float flicker = 0.92
      + 0.06 * sin(uTime * 7.8 + vSeed * 41.0)
      + 0.04 * sin(uTime * 13.4 + vSeed * 19.0)
      + 0.08 * uAudioLevel
      + 0.14 * uAudioMid;

    float flameCore = exp(-pow((vUv.y - 0.26) / 0.17, 2.0));
    float crownCool = smoothstep(0.56, 0.98, vUv.y);
    float fiber = 0.93 + 0.14 * hash21(floor(vUv * vec2(32.0, 48.0)));

    float vRib = smoothstep(0.90, 0.98, abs(sin(vUv.x * 3.14159265 * 6.0)));
    float hRib1 = exp(-pow((vUv.y - 0.06) * 44.0, 2.0));
    float hRib2 = exp(-pow((vUv.y - 0.87) * 36.0, 2.0));
    float ribMask = clamp(vRib * 0.52 + (hRib1 + hRib2) * 0.65, 0.0, 0.78);

    float viewCenter = abs(vNormalV.z);
    float sss = 0.68 + 0.38 * viewCenter;

    vec3 hotFlame = vec3(1.82, 0.98, 0.28);
    vec3 silkMid = vTint * 1.12;
    vec3 terracottaCrown = vTint * vec3(0.42, 0.22, 0.16);

    vec3 col = mix(silkMid, terracottaCrown, crownCool);
    col = mix(col, hotFlame, flameCore * 0.82);
    col *= fiber * sss * flicker;
    col *= (1.0 - ribMask * 0.66);

    col = mix(col, min(col, vec3(0.56, 0.28, 0.16)), crownCool * 0.78);

    gl_FragColor = vec4(col, vAlpha);
  }
`;

const ORIGAMI_PAPER_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ORIGAMI_PAPER_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;

  uniform vec3 uPaperColor;
  uniform vec3 uEmberColor;
  uniform vec3 uMoonDir;
  uniform float uTime;
  uniform float uSeed;
  uniform float uAlpha;

  void main() {
    if (uAlpha < 0.01) discard;
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);

    float flicker = 0.90 + 0.10 * sin(uTime * 6.5 + uSeed * 17.0);
    float dEmber = length(vLocalPos - vec3(0.0, 0.095, 0.0));
    float sss = exp(-dEmber * 4.8) * flicker;

    float moonLit = 0.26 + 0.52 * max(dot(N, normalize(uMoonDir)), 0.0);
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.4);

    vec3 paperLit = uPaperColor * (0.24 + 0.36 * moonLit) + vec3(0.24, 0.36, 0.54) * rim * 0.28;
    vec3 warmGlow = uEmberColor * sss * 0.52;
    vec3 col = paperLit + warmGlow;
    gl_FragColor = vec4(col, uAlpha);
  }
`;

const FIREFLY_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aAnchor;
  attribute vec4 aSeed; // x: phase, y: speed, z: size, w: hueMix

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uAudioLevel;
  uniform float uAudioHigh;
  uniform float uMusicPulse;
  uniform float uBoost;
  uniform float uMode;

  varying float vPulse;
  varying float vHue;

  void main() {
    float t = uTime * aSeed.y + aSeed.x * 31.4159;

    vec3 curl;
    curl.x = sin(t * 0.72 + aAnchor.y * 1.1) * 0.65 + cos(t * 0.41 + aAnchor.z * 0.5) * 0.42;
    curl.y = sin(t * 0.53 + aAnchor.x * 0.8) * 0.38 + cos(t * 0.89 + aSeed.x * 9.0) * 0.22;
    curl.z = cos(t * 0.64 + aAnchor.x * 0.7) * 0.65 + sin(t * 0.37 + aAnchor.y * 0.9) * 0.42;

    vec3 pos = aAnchor + curl;
    pos.y += (uBoost + uAudioHigh * 0.42) * (0.32 + 0.42 * sin(t * 0.5 + aSeed.x * 6.0));
    pos.y = max(pos.y, 0.16);

    float pulse = 0.28 + 0.72 * pow(0.5 + 0.5 * sin(uTime * (1.6 + aSeed.y * 1.4) + aSeed.x * 18.0), 2.2);
    vPulse = pulse * (1.0 + uAudioLevel * 0.24 + uAudioHigh * 0.38 + uMusicPulse * 0.42 + uBoost * 0.38);
    vHue = aSeed.w;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float distScale = 22.0 / max(-mvPos.z, 1.4);
    gl_PointSize = clamp(aSeed.z * distScale * uPixelRatio * (0.72 + 0.42 * pulse + uAudioHigh * 0.16), 1.5, 32.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FIREFLY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying float vPulse;
  varying float vHue;

  uniform float uMode;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;

    float core = exp(-r * r * 30.0);
    float aura = smoothstep(0.5, 0.0, r) * 0.30;

    vec3 melodyCol = mix(vec3(1.0, 0.68, 0.20), vec3(0.48, 0.88, 1.0), vHue * 0.32);
    vec3 departCol = mix(vec3(0.72, 0.86, 1.0), vec3(1.0, 0.74, 0.46), vHue * 0.62);
    vec3 baseCol = mix(melodyCol, departCol, uMode);

    vec3 col = baseCol * (core * 1.85 + aura * 0.55) * vPulse;
    float alpha = clamp((core + aura) * min(vPulse, 1.0), 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const BURST_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  attribute float aAlpha;

  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float pt = aSize * (24.0 / max(-mvPos.z, 1.2)) * uPixelRatio;
    gl_PointSize = aAlpha > 0.01 ? clamp(pt, 1.5, 36.0) : 0.0;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BURST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;
    float core = exp(-r * r * 26.0);
    float halo = smoothstep(0.5, 0.0, r) * 0.34;
    gl_FragColor = vec4(vColor * (core * 1.75 + halo * 0.65), clamp((core + halo) * vAlpha, 0.0, 1.0));
  }
`;

// Upgraded 240-Instance Sweeping 3D Sakura Petal Shader with Foreground Bokeh & Wind Gust Ribbons
const PETAL_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aOrigin;
  attribute vec4 aSeed; // x: phase, y: fallSpeed, z: scale, w: tumbleSpeed
  attribute float aLayer; // 0 = sanctuary 360°, 1 = sweeping wind ribbon & foreground bokeh

  uniform float uTime;
  uniform float uWindGust;
  uniform vec2 uWindDir;
  uniform float uWindPhase;

  varying vec3 vNormalW;
  varying vec2 vUv;
  varying float vAlpha;

  mat3 rotXYZ(vec3 r) {
    float cx = cos(r.x), sx = sin(r.x);
    float cy = cos(r.y), sy = sin(r.y);
    float cz = cos(r.z), sz = sin(r.z);
    mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cx, -sx, 0.0, sx, cx);
    mat3 ry = mat3(cy, 0.0, sy, 0.0, 1.0, 0.0, -sy, 0.0, cy);
    mat3 rz = mat3(cz, -sz, 0.0, sz, cz, 0.0, 0.0, 0.0, 1.0);
    return ry * rx * rz;
  }

  void main() {
    vUv = uv;
    float cycle = mix(15.0, 9.5, aLayer);
    float speedBoost = 1.0 + uWindGust * mix(0.65, 1.55, aLayer);
    float tLoop = mod((uTime * aSeed.y + uWindPhase * mix(0.32, 0.95, aLayer)) + aSeed.x * cycle, cycle);
    float life = tLoop / cycle;

    vec3 worldCenter = aOrigin;
    float gustSweep = (6.8 + uWindGust * 7.2) * life;
    float ribbonWave = sin(life * 8.5 + aSeed.x * 16.0) * (0.45 + uWindGust * 0.85);
    float swirlSpiral = cos(life * 6.2 + aSeed.x * 11.0) * (0.42 + uWindGust * 0.65);

    if (aLayer > 0.5) {
      // Sweeping foreground-bokeh & cinema wind ribbons arcing dramatically across depth!
      worldCenter.x += uWindDir.x * gustSweep + swirlSpiral;
      worldCenter.z += uWindDir.y * gustSweep + ribbonWave * 0.85;
      worldCenter.y += sin(life * 6.2831 + aSeed.x * 9.0) * (0.55 + uWindGust * 0.42) - life * (2.6 - uWindGust * 0.75);
    } else {
      worldCenter.x += uWindDir.x * life * (6.6 + uWindGust * 4.8) + sin(uTime * 0.9 + aSeed.x * 14.0) * (0.65 + uWindGust * 0.45);
      worldCenter.y -= life * (4.1 - uWindGust * 0.65) - cos(uTime * 1.15 + aSeed.x * 9.0) * 0.24;
      worldCenter.z += uWindDir.y * life * (2.4 + uWindGust * 3.2) + sin(life * 5.2 + aSeed.x * 11.0) * 1.15;
    }

    float layerVisibility = aLayer > 0.5 ? smoothstep(0.06, 0.48, uWindGust + 0.22) : 1.0;
    vAlpha = smoothstep(0.0, 0.10, life) * (1.0 - smoothstep(0.82, 1.0, life))
      * smoothstep(0.04, 0.28, worldCenter.y) * layerVisibility;

    float spinBoost = 1.0 + uWindGust * 1.45;
    vec3 angles = vec3(
      uTime * aSeed.w * 1.15 * spinBoost + aSeed.x * 17.0,
      uTime * aSeed.w * 0.85 * spinBoost + aSeed.x * 23.0,
      uTime * aSeed.w * 1.35 * spinBoost + aSeed.x * 9.0
    );
    mat3 rot = rotXYZ(angles);
    vec3 localP = rot * (position * aSeed.z * (1.0 + aLayer * 0.28));
    vNormalW = normalize(rot * normal);

    vec3 wp = worldCenter + localP;
    if (vAlpha < 0.01) wp = vec3(0.0, -999.0, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
  }
`;

const PETAL_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vNormalW;
  varying vec2 vUv;
  varying float vAlpha;

  uniform vec3 uMoonDir;
  uniform vec3 uPetalColorA;
  uniform vec3 uPetalColorB;

  void main() {
    if (vAlpha < 0.01) discard;
    vec3 N = normalize(vNormalW);
    float ndl = abs(dot(N, normalize(uMoonDir)));
    vec3 col = mix(uPetalColorA, uPetalColorB, smoothstep(0.0, 1.0, vUv.y));
    col *= (0.48 + 0.44 * ndl);
    gl_FragColor = vec4(col, vAlpha * 0.88);
  }
`;

// GPU-Animated 400-Particle 360° Fine Winter Snowfall (细雪) Shader
const SNOW_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aAnchor;
  attribute vec4 aSeed; // x: phase, y: fallSpeed (0.35..0.72), z: size, w: warmMix

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uWindStrength;
  uniform vec2 uWindDir;

  varying float vAlpha;
  varying float vWarm;

  void main() {
    float heightSpan = 10.0;
    float y = mod(aAnchor.y - uTime * aSeed.y, heightSpan);
    float fallProgress = 1.0 - (y / heightSpan);

    // Centered gentle wind slant so 360° winter snowfall stays lush over the island forever
    vec2 windShift = uWindDir * (fallProgress - 0.5) * (1.55 + uWindStrength * 3.25);
    float tFlutter = uTime * (0.95 + aSeed.y * 0.72) + aSeed.x * 28.0;
    float flutterX = sin(tFlutter) * 0.44 + cos(tFlutter * 0.58 + aAnchor.z * 0.4) * 0.22;
    float flutterZ = cos(tFlutter * 0.88 + aAnchor.x * 0.4) * 0.40 + sin(tFlutter * 0.52) * 0.20;

    vec3 pos = vec3(
      aAnchor.x + windShift.x + flutterX,
      y,
      aAnchor.z + windShift.y + flutterZ
    );

    float camDist = length(pos - cameraPosition);
    // Smoothly fade near camera (< 2.3) so soft bokeh flakes drift past without blocking kittens
    float nearCamFade = smoothstep(1.35, 2.35, camDist);
    float waterFade = smoothstep(0.12, 0.42, y) * (1.0 - smoothstep(8.9, 10.0, y));
    float farFade = 1.0 - smoothstep(15.5, 25.0, camDist);
    float glint = 0.76 + 0.24 * sin(uTime * 1.6 + aSeed.x * 31.4);

    vAlpha = nearCamFade * waterFade * (0.48 + 0.52 * farFade) * glint;
    vWarm = aSeed.w;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    float distScale = 23.0 / max(-mvPos.z, 2.0);
    gl_PointSize = clamp(aSeed.z * distScale * uPixelRatio, 1.8, 22.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying float vAlpha;
  varying float vWarm;

  uniform float uMode;
  uniform float uClimaxGlow;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - 0.5;
    float r = length(uv);
    if (r > 0.5) discard;

    // Fluffy soft winter snowflake bokeh silhouette
    float core = exp(-r * r * 11.5);
    float bokeh = smoothstep(0.5, 0.04, r) * 0.62;
    float mask = clamp(core * 0.88 + bokeh * 0.62, 0.0, 1.0);

    // Melody: pure luminous winter snow lightly kissed by warm amber lantern light
    // Depart: serene silver-white snow crystals across blue-hour sea
    vec3 melodySnow = mix(vec3(0.94, 0.97, 1.0), vec3(1.0, 0.93, 0.82), vWarm * (0.24 + 0.24 * uClimaxGlow));
    vec3 departSnow = mix(vec3(0.88, 0.94, 1.0), vec3(0.98, 0.96, 0.98), vWarm * 0.34);
    vec3 col = min(mix(melodySnow, departSnow, uMode), vec3(0.98));

    float alpha = clamp(mask * vAlpha * 0.94, 0.0, 0.95);
    if (alpha < 0.008) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// 3D Shooting Star / Meteor Tapered Glowing Streak Shader
const METEOR_STREAK_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const METEOR_STREAK_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform vec3 uHeadColor;
  uniform vec3 uTailColor;
  uniform float uOpacity;

  void main() {
    if (uOpacity < 0.005) discard;
    // vUv.x: 0 = tail tip, 1 = blazing meteor head; vUv.y: 0..1 across width
    float along = clamp(vUv.x, 0.0, 1.0);
    float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float widthTaper = mix(0.18, 1.0, pow(along, 0.72));
    float core = pow(clamp(across / max(widthTaper, 0.05), 0.0, 1.0), 1.85);
    float tailFade = pow(along, 1.65) * (1.0 - smoothstep(0.95, 1.0, along) * 0.15);
    float headFlare = exp(-pow((1.0 - along) * 9.5, 2.0)) * core;

    vec3 col = mix(uTailColor * 0.85, uHeadColor * 1.95, pow(along, 1.35)) * (core + headFlare * 0.85);
    float alpha = clamp((core * tailFade + headFlare * 0.6) * uOpacity, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const METEOR_HEAD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const METEOR_HEAD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform vec3 uColor;
  uniform float uOpacity;

  void main() {
    if (uOpacity < 0.005) discard;
    vec2 p = vUv - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float core = exp(-d * d * 32.0);
    float starX = exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 6.0);
    float starY = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 6.0);
    float glow = core * 1.35 + (starX + starY) * 0.68 + smoothstep(0.5, 0.0, d) * 0.28;
    float alpha = clamp(glow * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(uColor * glow * 1.55, alpha);
  }
`;

const RIBBON_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aPrev;
  attribute vec3 aNext;
  attribute float aSide;
  attribute float aProgress;
  attribute float aLife;

  uniform float uWidth;

  varying float vSide;
  varying float vProgress;
  varying float vLife;

  void main() {
    vSide = aSide;
    vProgress = aProgress;
    vLife = aLife;

    vec4 currView = modelViewMatrix * vec4(position, 1.0);
    vec4 prevView = modelViewMatrix * vec4(aPrev, 1.0);
    vec4 nextView = modelViewMatrix * vec4(aNext, 1.0);

    vec3 tangent = nextView.xyz - prevView.xyz;
    float tLen = length(tangent);
    vec3 dir = tLen > 0.0001 ? (tangent / tLen) : vec3(1.0, 0.0, 0.0);
    vec3 toCam = normalize(-currView.xyz + vec3(0.0, 0.0, 0.0001));
    vec3 perp = cross(dir, toCam);
    float pLen = length(perp);
    perp = pLen > 0.0001 ? (perp / pLen) : vec3(0.0, 1.0, 0.0);

    float taper = smoothstep(0.0, 0.22, aProgress) * (1.0 - smoothstep(0.75, 1.0, aProgress));
    float w = uWidth * taper * aLife;
    currView.xyz += perp * aSide * w;

    gl_Position = projectionMatrix * currView;
  }
`;

const RIBBON_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying float vSide;
  varying float vProgress;
  varying float vLife;

  uniform vec3 uColorCore;
  uniform vec3 uColorEdge;

  void main() {
    if (vLife < 0.01) discard;
    float across = 1.0 - abs(vSide);
    float core = pow(max(across, 0.0), 1.9);
    float endFade = smoothstep(0.0, 0.14, vProgress) * (1.0 - smoothstep(0.84, 1.0, vProgress));
    float alpha = core * endFade * vLife;
    if (alpha < 0.005) discard;

    vec3 col = mix(uColorEdge, uColorCore * 1.65, core) * endFade * vLife;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

const MIST_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MIST_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uColor;
  uniform float uOpacity;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.53);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 uv = vUv;
    float edgeX = smoothstep(0.0, 0.28, uv.x) * (1.0 - smoothstep(0.72, 1.0, uv.x));
    float edgeY = smoothstep(0.0, 0.35, uv.y) * (1.0 - smoothstep(0.65, 1.0, uv.y));
    float n1 = noise2(vec2(uv.x * 3.5 + uTime * 0.045 + uSeed, uv.y * 2.4));
    float n2 = noise2(vec2(uv.x * 7.2 - uTime * 0.03 + uSeed * 2.1, uv.y * 4.5));
    float alpha = edgeX * edgeY * (0.42 + 0.58 * (n1 * 0.65 + n2 * 0.35)) * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor * 0.72, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Procedural Canvas Texture Generators (Zero External Assets)
// ---------------------------------------------------------------------------

function createMoonCanvasTextures() {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctxA = albedoCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const ctxB = bumpCanvas.getContext('2d');

  ctxA.fillStyle = '#e6dfd0';
  ctxA.fillRect(0, 0, size, size);
  ctxB.fillStyle = '#808080';
  ctxB.fillRect(0, 0, size, size);

  const rand = mulberry32(42071);

  for (let i = 0; i < 120; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 18 + rand() * 56;
    const bright = rand() > 0.45;
    const g = ctxA.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, bright ? 'rgba(255,250,240,0.16)' : 'rgba(126,132,150,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctxA.fillStyle = g;
    ctxA.beginPath();
    ctxA.arc(x, y, r, 0, Math.PI * 2);
    ctxA.fill();
  }

  const maria = [
    [0.34, 0.38, 0.14, 0.46],
    [0.46, 0.32, 0.11, 0.42],
    [0.57, 0.45, 0.13, 0.40],
    [0.27, 0.56, 0.10, 0.38],
    [0.64, 0.34, 0.08, 0.35],
    [0.42, 0.58, 0.09, 0.34],
    [0.72, 0.54, 0.085, 0.34],
  ];
  for (const [mx, my, mr, op] of maria) {
    const cx = mx * size;
    const cy = my * size;
    const rad = mr * size;
    const g = ctxA.createRadialGradient(cx, cy, rad * 0.12, cx, cy, rad);
    g.addColorStop(0, `rgba(110,116,134,${op})`);
    g.addColorStop(0.68, `rgba(136,140,156,${op * 0.65})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctxA.fillStyle = g;
    ctxA.beginPath();
    ctxA.arc(cx, cy, rad, 0, Math.PI * 2);
    ctxA.fill();

    const gb = ctxB.createRadialGradient(cx, cy, 0, cx, cy, rad);
    gb.addColorStop(0, 'rgba(72,72,72,0.45)');
    gb.addColorStop(1, 'rgba(128,128,128,0)');
    ctxB.fillStyle = gb;
    ctxB.beginPath();
    ctxB.arc(cx, cy, rad, 0, Math.PI * 2);
    ctxB.fill();
  }

  for (let i = 0; i < 95; i++) {
    const x = rand() * size;
    const y = (0.1 + rand() * 0.8) * size;
    const r = 2.5 + Math.pow(rand(), 2.2) * 26;

    const ga = ctxA.createRadialGradient(x, y, r * 0.45, x, y, r * 1.15);
    ga.addColorStop(0, 'rgba(116,120,134,0.34)');
    ga.addColorStop(0.72, 'rgba(132,136,146,0.18)');
    ga.addColorStop(0.88, 'rgba(255,252,244,0.32)');
    ga.addColorStop(1, 'rgba(0,0,0,0)');
    ctxA.fillStyle = ga;
    ctxA.beginPath();
    ctxA.arc(x, y, r * 1.15, 0, Math.PI * 2);
    ctxA.fill();

    const gb = ctxB.createRadialGradient(x, y, r * 0.2, x, y, r * 1.1);
    gb.addColorStop(0, 'rgba(38,38,38,0.75)');
    gb.addColorStop(0.72, 'rgba(65,65,65,0.45)');
    gb.addColorStop(0.88, 'rgba(232,232,232,0.72)');
    gb.addColorStop(1, 'rgba(128,128,128,0)');
    ctxB.fillStyle = gb;
    ctxB.beginPath();
    ctxB.arc(x, y, r * 1.1, 0, Math.PI * 2);
    ctxB.fill();
  }

  const albedoTex = new THREE.CanvasTexture(albedoCanvas);
  albedoTex.colorSpace = THREE.SRGBColorSpace;
  albedoTex.wrapS = THREE.RepeatWrapping;
  albedoTex.wrapT = THREE.ClampToEdgeWrapping;

  const bumpTex = new THREE.CanvasTexture(bumpCanvas);
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;

  return { albedoTex, bumpTex };
}

function createWoodCanvasTextures() {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const ctx = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d');

  ctx.fillStyle = '#4e3528';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  const rand = mulberry32(9913);
  for (let y = 0; y < size; y += 2) {
    const tone = Math.sin(y * 0.16) * 10 + (rand() - 0.5) * 14;
    const r = clamp(Math.round(78 + tone), 46, 112);
    const g = clamp(Math.round(53 + tone * 0.72), 30, 82);
    const b = clamp(Math.round(40 + tone * 0.55), 22, 66);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 2);

    const bv = clamp(Math.round(128 + tone * 2.2), 70, 195);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(0, y, size, 2);
  }

  for (let i = 0; i < 18; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 8 + rand() * 24;
    const ry = 2 + rand() * 4;
    ctx.fillStyle = 'rgba(38,22,15,0.22)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { map, bumpMap };
}

// ---------------------------------------------------------------------------
// Custom Procedural 3D Geometries
// ---------------------------------------------------------------------------

function createCurvedSakuraPetalGeometry() {
  const positions = new Float32Array([
    0.0, 0.0, 0.0,
    -0.036, 0.032, 0.011,
    0.0, 0.042, 0.015,
    0.036, 0.032, 0.011,
    -0.024, 0.072, 0.004,
    0.0, 0.058, 0.007,
    0.024, 0.072, 0.004,
  ]);
  const uvs = new Float32Array([
    0.5, 0.0,
    0.0, 0.45,
    0.5, 0.52,
    1.0, 0.45,
    0.18, 1.0,
    0.5, 0.80,
    0.82, 1.0,
  ]);
  const indices = [
    0, 1, 2,
    0, 2, 3,
    1, 4, 5,
    1, 5, 2,
    2, 5, 6,
    2, 6, 3,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createOrigamiBoatGeometry() {
  const p = {
    bow: [0.0, 0.145, 0.34],
    stern: [0.0, 0.145, -0.34],
    keelF: [0.0, 0.0, 0.23],
    keelB: [0.0, 0.0, -0.23],
    gunL: [-0.17, 0.116, 0.0],
    gunR: [0.17, 0.116, 0.0],
    chineL: [-0.105, 0.015, 0.0],
    chineR: [0.105, 0.015, 0.0],
    innerL: [-0.078, 0.082, 0.0],
    innerR: [0.078, 0.082, 0.0],
    sailPeak: [0.0, 0.30, 0.0],
    sailF: [0.0, 0.085, 0.14],
    sailB: [0.0, 0.085, -0.14],
    sailL: [-0.074, 0.095, 0.0],
    sailR: [0.074, 0.095, 0.0],
  };

  const tris = [
    [p.bow, p.keelF, p.chineL],
    [p.bow, p.chineL, p.gunL],
    [p.stern, p.gunL, p.chineL],
    [p.stern, p.chineL, p.keelB],
    [p.bow, p.chineR, p.keelF],
    [p.bow, p.gunR, p.chineR],
    [p.stern, p.chineR, p.gunR],
    [p.stern, p.keelB, p.chineR],
    [p.keelF, p.chineR, p.chineL],
    [p.keelB, p.chineL, p.chineR],
    [p.keelF, p.keelB, p.chineL],
    [p.keelF, p.chineR, p.keelB],
    [p.bow, p.gunL, p.innerL],
    [p.bow, p.innerL, p.sailF],
    [p.bow, p.sailF, p.innerR],
    [p.bow, p.innerR, p.gunR],
    [p.stern, p.innerL, p.gunL],
    [p.stern, p.sailB, p.innerL],
    [p.stern, p.innerR, p.sailB],
    [p.stern, p.gunR, p.innerR],
    [p.sailPeak, p.sailF, p.sailL],
    [p.sailPeak, p.sailL, p.sailB],
    [p.sailPeak, p.sailB, p.sailR],
    [p.sailPeak, p.sailR, p.sailF],
  ];

  const pos = new Float32Array(tris.length * 9);
  let ptr = 0;
  for (const [a, b, c] of tris) {
    pos[ptr++] = a[0]; pos[ptr++] = a[1]; pos[ptr++] = a[2];
    pos[ptr++] = b[0]; pos[ptr++] = b[1]; pos[ptr++] = b[2];
    pos[ptr++] = c[0]; pos[ptr++] = c[1]; pos[ptr++] = c[2];
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function createLanternGeometry() {
  const pts = [
    new THREE.Vector2(0.128, 0.0),
    new THREE.Vector2(0.150, 0.07),
    new THREE.Vector2(0.198, 0.19),
    new THREE.Vector2(0.228, 0.34),
    new THREE.Vector2(0.224, 0.48),
    new THREE.Vector2(0.192, 0.58),
    new THREE.Vector2(0.125, 0.635),
    new THREE.Vector2(0.012, 0.652),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

// Tapered 3D Cross-Ribbon Geometry for GPU-Efficient Shooting Star Streaks (length along +X in [0..1])
function createMeteorStreakGeometry() {
  const segs = 10;
  const planes = 2; // orthogonal cross planes so visible from EVERY 360° angle!
  const vertsPerPlane = (segs + 1) * 2;
  const pos = new Float32Array(planes * vertsPerPlane * 3);
  const uvs = new Float32Array(planes * vertsPerPlane * 2);
  const indices = [];

  for (let p = 0; p < planes; p++) {
    const baseV = p * vertsPerPlane;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const halfW = lerp(0.03, 0.24, Math.pow(u, 0.7));
      const v0 = baseV + i * 2;
      const v1 = v0 + 1;

      if (p === 0) {
        pos[v0 * 3] = u; pos[v0 * 3 + 1] = -halfW; pos[v0 * 3 + 2] = 0;
        pos[v1 * 3] = u; pos[v1 * 3 + 1] = halfW; pos[v1 * 3 + 2] = 0;
      } else {
        pos[v0 * 3] = u; pos[v0 * 3 + 1] = 0; pos[v0 * 3 + 2] = -halfW;
        pos[v1 * 3] = u; pos[v1 * 3 + 1] = 0; pos[v1 * 3 + 2] = halfW;
      }

      uvs[v0 * 2] = u; uvs[v0 * 2 + 1] = 0;
      uvs[v1 * 2] = u; uvs[v1 * 2 + 1] = 1;

      if (i < segs) {
        const a = v0;
        const b = v1;
        const c = v0 + 2;
        const d = v1 + 2;
        indices.push(a, b, c, b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// Organic 360° Distant Coastal Headland Silhouette Band
function createCoastalRingGeometry({ radius = 64, segments = 144, maxHeight = 3.8, seed = 11, moonClearFactor = 1.0 }) {
  const pos = new Float32Array((segments + 1) * 2 * 3);
  const indices = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = u * Math.PI * 2;
    const x = Math.sin(ang) * radius;
    const z = -Math.cos(ang) * radius;

    // Gentle layered volcanic headland undulations
    const waveA = Math.sin(ang * 3.0 + seed * 0.7) * 0.45 + 0.5;
    const waveB = Math.sin(ang * 7.0 - seed * 1.3) * 0.30 + 0.5;
    const waveC = Math.cos(ang * 13.0 + seed * 2.1) * 0.18 + 0.5;
    const coveMask = smoothstep(0.18, 0.72, waveA * 0.62 + waveB * 0.38);

    // Keep direct central moon-path corridor (ang ~ 0) softly low so moon reflection stays majestic!
    const moonGap = 1.0 - Math.exp(-Math.pow(Math.sin(ang * 0.5), 2.0) * 18.0) * 0.72 * moonClearFactor;
    const crestY = Math.max(0.06, (0.35 + coveMask * (waveB * 0.58 + waveC * 0.42) * maxHeight) * moonGap);

    const bIdx = i * 2;
    const tIdx = bIdx + 1;

    pos[bIdx * 3] = x; pos[bIdx * 3 + 1] = -0.35; pos[bIdx * 3 + 2] = z;
    pos[tIdx * 3] = x; pos[tIdx * 3 + 1] = crestY; pos[tIdx * 3 + 2] = z;

    if (i < segments) {
      const a = bIdx;
      const b = tIdx;
      const c = bIdx + 2;
      const d = tIdx + 2;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Zero-GC 72-Node Camera-Facing Glowing 3D Light-Ribbon Helper
// ---------------------------------------------------------------------------

class GlowingLightRibbon {
  constructor({ maxNodes = 72, width = 0.075, colorCore, colorEdge }) {
    this.maxNodes = maxNodes;
    this.points = Array.from({ length: maxNodes }, () => new THREE.Vector3());
    this.ages = new Float32Array(maxNodes);
    this.count = 0;
    this.activeStroke = false;
    this.lifetime = 1.65;

    const vertCount = maxNodes * 2;
    this.posArr = new Float32Array(vertCount * 3);
    this.prevArr = new Float32Array(vertCount * 3);
    this.nextArr = new Float32Array(vertCount * 3);
    this.sideArr = new Float32Array(vertCount);
    this.progArr = new Float32Array(vertCount);
    this.lifeArr = new Float32Array(vertCount);

    const indices = [];
    for (let i = 0; i < maxNodes - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    for (let i = 0; i < maxNodes; i++) {
      this.sideArr[i * 2] = -1;
      this.sideArr[i * 2 + 1] = 1;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    this.geometry.setAttribute('aPrev', new THREE.BufferAttribute(this.prevArr, 3));
    this.geometry.setAttribute('aNext', new THREE.BufferAttribute(this.nextArr, 3));
    this.geometry.setAttribute('aSide', new THREE.BufferAttribute(this.sideArr, 1));
    this.geometry.setAttribute('aProgress', new THREE.BufferAttribute(this.progArr, 1));
    this.geometry.setAttribute('aLife', new THREE.BufferAttribute(this.lifeArr, 1));
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.material = new THREE.ShaderMaterial({
      vertexShader: RIBBON_VERTEX_SHADER,
      fragmentShader: RIBBON_FRAGMENT_SHADER,
      uniforms: {
        uWidth: { value: width },
        uColorCore: { value: colorCore.clone() },
        uColorEdge: { value: colorEdge.clone() },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 14;
  }

  addPoint(vec3) {
    if (!vec3) return;
    if (!this.activeStroke) {
      if (this.count > 0 && this.ages[this.count - 1] > this.lifetime * 0.45) {
        this.count = 0;
      }
      this.activeStroke = true;
    }

    if (this.count > 0) {
      const last = this.points[this.count - 1];
      if (last.distanceToSquared(vec3) < 0.0036) return;
    }

    if (this.count < this.maxNodes) {
      this.points[this.count].copy(vec3);
      this.ages[this.count] = 0;
      this.count++;
    } else {
      for (let i = 0; i < this.maxNodes - 1; i++) {
        this.points[i].copy(this.points[i + 1]);
        this.ages[i] = this.ages[i + 1];
      }
      this.points[this.maxNodes - 1].copy(vec3);
      this.ages[this.maxNodes - 1] = 0;
    }
    this._syncBuffers();
  }

  endStroke() {
    this.activeStroke = false;
  }

  clear() {
    this.count = 0;
    this.activeStroke = false;
    this.geometry.setDrawRange(0, 0);
  }

  update(dt) {
    if (this.count === 0) return;
    const rate = this.activeStroke ? 0.65 : 1.35;
    let alive = 0;
    for (let i = 0; i < this.count; i++) {
      this.ages[i] += dt * rate;
      if (this.ages[i] < this.lifetime) alive++;
    }
    if (alive === 0) {
      this.count = 0;
      this.geometry.setDrawRange(0, 0);
      return;
    }
    this._syncBuffers();
  }

  _syncBuffers() {
    const n = this.count;
    if (n < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    const posAttr = this.geometry.attributes.position;
    const prevAttr = this.geometry.attributes.aPrev;
    const nextAttr = this.geometry.attributes.aNext;
    const progAttr = this.geometry.attributes.aProgress;
    const lifeAttr = this.geometry.attributes.aLife;

    for (let i = 0; i < n; i++) {
      const curr = this.points[i];
      const prev = this.points[i > 0 ? i - 1 : 0];
      const next = this.points[i < n - 1 ? i + 1 : n - 1];
      const prog = i / (n - 1);
      const life = clamp(1.0 - this.ages[i] / this.lifetime, 0.0, 1.0);
      const v0 = i * 2;
      const v1 = v0 + 1;

      posAttr.setXYZ(v0, curr.x, curr.y, curr.z);
      posAttr.setXYZ(v1, curr.x, curr.y, curr.z);
      prevAttr.setXYZ(v0, prev.x, prev.y, prev.z);
      prevAttr.setXYZ(v1, prev.x, prev.y, prev.z);
      nextAttr.setXYZ(v0, next.x, next.y, next.z);
      nextAttr.setXYZ(v1, next.x, next.y, next.z);
      progAttr.setX(v0, prog);
      progAttr.setX(v1, prog);
      lifeAttr.setX(v0, life);
      lifeAttr.setX(v1, life);
    }

    posAttr.needsUpdate = true;
    prevAttr.needsUpdate = true;
    nextAttr.needsUpdate = true;
    progAttr.needsUpdate = true;
    lifeAttr.needsUpdate = true;
    this.geometry.setDrawRange(0, (n - 1) * 6);
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

// ---------------------------------------------------------------------------
// CinemaWorld3D Main Engine
// ---------------------------------------------------------------------------

export class CinemaWorld3D {
  constructor(canvasEl, { mode = 'melody', moonPhase = 0.5, kittensModule, records = null, cardStamp = '21世纪浪漫主义者' } = {}) {
    if (!canvasEl) {
      throw new Error('CinemaWorld3D requires a valid canvas element.');
    }

    this.canvas = canvasEl;
    this.mode = mode === 'depart' ? 'depart' : 'melody';
    this.isDepart = this.mode === 'depart';
    this._customRecords = records;
    this._cardStamp = cardStamp;
    this.moonPhase = clamp(Number.isFinite(moonPhase) ? moonPhase : 0.5, 0, 1);

    this.reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.isMobile =
      (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '')) ||
      (typeof window !== 'undefined' &&
        Math.min(window.innerWidth || 1280, window.innerHeight || 800) <= 640 &&
        Boolean(window.matchMedia?.('(pointer: coarse)')?.matches));

    this.elapsed = 0;
    this.running = false;
    this.disposed = false;
    this._rafId = 0;
    this._lastFrameMs = 0;

    // Sky & Moon interactive state + Brisk Poetic Celestial Time-Lapse Flow
    this.skyAltitude = this.isDepart ? 0.50 : 0.45;
    this.targetSkyAltitude = this.skyAltitude;
    this.moonAzimuth = this.isDepart ? -0.10 : 0.16;
    this.targetMoonAzimuth = this.moonAzimuth;
    this.isMoonDragging = false;
    this.moonDragGlow = 0;
    this._presetIdx = 1;
    this._celestialAltCenter = 0.51;
    this._celestialAltAmp = 0.43;
    this._celestialAzAmp = 0.24;
    this._celestialAltPhase = Math.asin(
      clamp((this.skyAltitude - this._celestialAltCenter) / this._celestialAltAmp, -1, 1),
    );
    this._celestialAzPhase = Math.asin(clamp(this.moonAzimuth / this._celestialAzAmp, -1, 1));
    this._celestialPauseTimer = 0;
    this._celestialNeedsSync = false;

    // Zero-allocation viewport & Kitten-Side Dock projection cache
    this._viewportW = 0;
    this._viewportH = 0;
    this._kittenDockAnchor = new THREE.Vector3(0, 0.24, 0.45);
    this._kittenDockProj = new THREE.Vector3();
    this._kittenDockScreenPos = { x: 0, y: 0, visible: false };

    // True 360° Unbounded Spherical Orbit Camera State (zero horizontal clamp!)
    this.introProgress = this.reducedMotion ? 1.0 : 0.0;
    this.introDuration = 6.2;
    this._introOrbitActive = !this.reducedMotion;
    this._introHolding = false;
    this._autoOrbitPauseTimer = 0;
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.smoothPointer = new THREE.Vector2(0, 0);

    this.orbitAzimuth = 0.0;
    this.orbitTargetAzimuth = 0.0;
    this.orbitVelAzimuth = 0.0;
    this.orbitPolar = 1.44;
    this.orbitTargetPolar = 1.44;
    this.orbitVelPolar = 0.0;
    this.orbitRadius = 5.55;
    this.orbitTargetRadius = 5.55;

    this.drawerFocus = 0;
    this.targetDrawerFocus = 0;
    this.memoirFocus = 0;
    this.launchGlanceTimer = 0;

    // Perpetual Lantern Festival (melody) & Dawn Origami Fleet (depart) state from Frame 1
    this.climaxActive = false;
    this.climaxElapsed = 0;
    this.climaxDuration = 14.5;
    this.climaxGlow = this.isDepart ? 0 : 0.46;
    this._climaxCameraBoost = 0;
    this._climaxOrbitAngle = 0;
    this._climaxMidMeteorFired = false;

    this.dawnBloomActive = false;
    this.dawnBloomElapsed = 0;
    this.dawnBloom = this.isDepart ? 0.28 : 0;
    this._dawnCameraBoost = 0;
    this._dawnStardustWave = 0;
    this._departStardustTimer = 1.6;
    this.curtainCallActive = false;
    this.curtainCallElapsed = 0;
    this._curtainLunaSparkTimer = 0;

    // Audio-Reactive Living Cosmos Multi-Band State (rms, bass, mid, high)
    this.audioLevel = 0;
    this.targetAudioLevel = 0;
    this._lastExplicitBandsTime = -99;
    this.targetAudioBands = { rms: 0, bass: 0, mid: 0, high: 0 };
    this.audioBands = { rms: 0, bass: 0, mid: 0, high: 0 };
    this.musicPulse = 0;

    // Sweeping 3D Sakura Wind Gust Controller (gentle perpetual breeze + organic ~7-9.5s gusts)
    this.windGustStrength = this.isDepart ? 0.12 : 0.24;
    this.windGustTarget = this.isDepart ? 0.12 : 0.24;
    this._windGustHoldTimer = 0;
    this._nextAutoGustTimer = 5.2;
    this._windPhaseAccum = 0;
    this.windDirX = 0.94;
    this.windDirZ = 0.34;

    // Kittens controller & interactive raycast tools (zero-GC scratch pools)
    this.kittens = null;
    this._raycaster = new THREE.Raycaster();
    this._waterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this._rayVisibleCards = [];

    // Ripple ring buffer (8 GPU slots)
    this.ripples = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -99, 0));
    this._nextRippleSlot = 0;

    // Dynamic floating reflection lights (16 GPU slots)
    this.floatLights = Array.from({ length: 16 }, () => new THREE.Vector4(0, -10, 0, 0));
    this.floatColors = Array.from({ length: 16 }, () => new THREE.Vector3(1, 0.68, 0.28));

    // Active hero lantern tracking (melody)
    this._heroLanterns = [];
    this._nextHeroSlot = 36;
    this._heroLightTargetPos = new THREE.Vector3(0, 1.3, 0.9);
    this._heroLightEnergy = 0;

    // Active origami boats (depart)
    this._origamiBoats = [];
    this._nextBoatIdx = 8;

    // 6-slot 3D Shooting Star / Meteor Cascade Pool (first twin pair ~2.8s after opening on melody!)
    this._meteors = [];
    this._nextMeteorSlot = 0;
    this._autoMeteorTimer = this.isDepart ? 5.8 : 2.8;

    // Star-Bell physics state
    this._bellState = {
      active: false,
      pos: new THREE.Vector3(0, 1.5, 0.6),
      vel: new THREE.Vector3(0, 0, 0),
      age: 0,
      maxAge: 7.8,
      onBounce: null,
      batCooldown: 0,
    };

    this._disposables = [];

    // Initialize full 360° cinema 3D pipeline
    this._initRenderer();
    this._initLights();
    this._initSky();
    this._initMoon();
    this._initOcean();
    this._init360PanoramaHorizon();
    this._initDiorama();
    this._initParticlesAndVFX();
    this._initMeteorSystem();

    // Surging 360° Real Chat-Memoir Torrent (30 simultaneous curved frosted-glass cards)
    this.memoir = createMemoirGallery({
      mode: this.mode,
      records: this._customRecords,
      cardStamp: this._cardStamp,
    });
    this.scene.add(this.memoir.group);
    this._track(this.memoir);

    if (this.isDepart) {
      this._initOrigamiBoats();
      this._initDepartCoastalDetails();
    } else {
      this._initSkyLanterns();
      this._initStarBellToy();
    }

    if (kittensModule) {
      let ctrl = null;
      if (typeof kittensModule === 'function') {
        ctrl = kittensModule({ mode: this.mode, envMap: this.envMap });
      } else if (typeof kittensModule.createTwinKittens === 'function') {
        ctrl = kittensModule.createTwinKittens({ mode: this.mode, envMap: this.envMap });
      } else if (kittensModule.group) {
        ctrl = kittensModule;
      }
      if (ctrl) {
        this.attachKittens(ctrl);
      }
    }

    this._onResize = () => this.resize();
    this._onVisibility = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        this._lastFrameMs = performance.now();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this._onResize, { passive: true });
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }

    // Apply initial atmosphere, camera pose & full world matrices so raycast() works on Frame 0!
    this._updateAtmosphere(0);
    this._updateCamera(0);
    if (this.memoir) {
      this.memoir.update(0.016, 0, this.camera, 0);
    }
    this.scene.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);
    this.resize();
  }

  // -------------------------------------------------------------------------
  // 1. Renderer, PMREM Environment & Selective HDR Bloom Pipeline
  // -------------------------------------------------------------------------
  // Render-target textures cannot be reconstructed from CPU copies after GPU loss.
  _bakeEnvironment() {
    // Always bake RoomEnvironment PMREM so even non-EXT_color_buffer_float GPUs get full studio IBL lighting!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const previous = this.envRT;
    try {
      this.envRT = pmrem.fromScene(room, 0.04, 0.1, 100, { size: 256 });
      this.envMap = this.envRT.texture;
      this.scene.environment = this.envMap;
      this.scene.environmentIntensity = 0.38;
      if (previous) {
        this.scene.traverse(({ material }) => {
          for (const mat of Array.isArray(material) ? material : [material]) {
            if (mat?.envMap === previous.texture) mat.envMap = this.envMap;
          }
        });
        previous.dispose();
      }
    } catch {
      // Safe fallback on constrained GPUs
    } finally {
      room.dispose();
      pmrem.dispose();
    }
  }

  _pixelRatio(w, h) {
    const ratio = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2);
    // Limit fill cost on software GL and very large high-density displays.
    const budget = this.isSoftwareRenderer ? 320000 : this.isMobile ? 1800000 : 4200000;
    return Math.min(ratio, Math.sqrt(budget / (w * h)));
  }


  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareRenderer = /SwiftShader|llvmpipe|Software/i.test(rendererStr);

    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth || 1280);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight || 720);
    this.dpr = this._pixelRatio(w, h);

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.isDepart ? 1.06 : 1.13;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(this.isDepart ? 0x1e334f : 0x09122b, 0.0108);

    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 260);
    this.camera.position.set(0.35, 0.92, 11.8);
    this.cameraTarget = new THREE.Vector3(0, 1.06, -0.15);
    this.camera.lookAt(this.cameraTarget);

    // WebGL 2 alone doesn't guarantee renderable floating-point targets.
    this._hdr = Boolean(gl.getExtension('EXT_color_buffer_float') ||
      gl.getExtension('EXT_color_buffer_half_float'));
    this._bakeEnvironment();

    // Selective HDR Bloom pipeline (RTX-5060-verified threshold 1.05; mobile 2x MSAA, half-res Bloom = -75% fill-rate!)
    const maxSamples = this.renderer.capabilities.maxSamples || 0;
    const supported = gl.getInternalformatParameter(gl.RENDERBUFFER,
      this._hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES);
    const limit = this.isSoftwareRenderer ? 0 : Math.min(this.isMobile ? 2 : 4, maxSamples);
    const samples = Math.max(0, ...Array.from(supported || []).filter(n => n <= limit));
    this.renderTarget = new THREE.WebGLRenderTarget(
      Math.max(1, Math.floor(w * this.dpr)),
      Math.max(1, Math.floor(h * this.dpr)),
      {
        type: this._hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
        samples,
      },
    );

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    // A supplied target already has physical dimensions. Set logical size
    // before adding passes so their buffers aren't sized at DPR squared.
    this.composer.setSize(w, h);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);

    const bloomW = Math.max(1, Math.floor(w * 0.5));
    const bloomH = Math.max(1, Math.floor(h * 0.5));
    if (this._hdr) {
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(bloomW, bloomH),
        0.48,
        0.55,
        1.05,
      );
      this.composer.addPass(this.bloomPass);
      this.bloomPass.setSize(bloomW, bloomH);
    }

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

  }

  // -------------------------------------------------------------------------
  // 2. Cinema Lighting Rig (Balanced for Full 360° Viewing)
  // -------------------------------------------------------------------------

  _initLights() {
    this.hemiLight = new THREE.HemisphereLight(0x2c4274, 0x090f20, 0.78);
    this.scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0xeef4ff, 1.45);
    this.moonLight.position.set(12, 14, -48);
    this.scene.add(this.moonLight);

    this.rimLight = new THREE.DirectionalLight(0x7cd2ff, 0.92);
    this.rimLight.position.set(-10, 7, -14);
    this.scene.add(this.rimLight);

    this.frontFillLight = new THREE.DirectionalLight(
      this.isDepart ? 0xd4e4ff : 0xfff2e4,
      this.isDepart ? 0.36 : 0.48,
    );
    this.frontFillLight.position.set(-2.2, 3.6, 8.0);
    this.scene.add(this.frontFillLight);

    this.pierLanternPos = new THREE.Vector3(1.36, 2.02, -0.34);
    this.pierPointLight = new THREE.PointLight(
      this.isDepart ? 0xffc68e : 0xff9d42,
      this.isDepart ? 2.15 : 3.25,
      11.0,
      1.75,
    );
    this.pierPointLight.position.copy(this.pierLanternPos);
    this.scene.add(this.pierPointLight);

    this.heroLanternLight = new THREE.PointLight(
      this.isDepart ? 0xffd5a6 : 0xffa63f,
      0,
      8.5,
      1.85,
    );
    this.heroLanternLight.position.set(0, 1.4, 0.9);
    this.scene.add(this.heroLanternLight);

    this.starBellLight = new THREE.PointLight(0xffd27a, 0, 5.5, 2.0);
    this.starBellLight.position.set(0, 1.0, 0.5);
    this.scene.add(this.starBellLight);
  }

  // -------------------------------------------------------------------------
  // 3. 360° Volumetric Milky Way + Aurora Sky Dome + 2600-Star GPU Starfield
  // -------------------------------------------------------------------------

  _initSky() {
    const skyGeo = new THREE.SphereGeometry(118, 56, 36);
    this.skyUniforms = {
      uTime: { value: 0 },
      uMode: { value: this.isDepart ? 1.0 : 0.0 },
      uSkyAltitude: { value: this.skyAltitude },
      uMoonDir: { value: new THREE.Vector3(0.16, 0.17, -0.97).normalize() },
      uZenithColor: { value: new THREE.Color('#02040D') },
      uMidColor: { value: new THREE.Color('#091330') },
      uHorizonColor: { value: new THREE.Color('#162A56') },
      uMoonColor: { value: new THREE.Color('#FFF0D4') },
      uAuroraStrength: { value: 0 },
      uMilkyWayStrength: { value: this.isDepart ? 0.0 : 1.0 },
      uClimaxGlow: { value: 0 },
      uDawnBloom: { value: 0 },
      uAudioLevel: { value: 0 },
      uAudioBass: { value: 0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });

    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.skyMesh.renderOrder = -10;
    this.scene.add(this.skyMesh);
    this._track(skyGeo, skyMat);

    // 2600 GPU Twinkling Stars across full 360° hemisphere
    const starCount = 2600;
    const positions = new Float32Array(starCount * 3);
    const sizes = new Float32Array(starCount);
    const phases = new Float32Array(starCount);
    const colors = new Float32Array(starCount * 3);
    const heroes = new Float32Array(starCount);

    const rand = mulberry32(20261229);
    const galNormal = new THREE.Vector3(0.78, 0.52, -0.34).normalize();
    const starPalette = [
      new THREE.Color('#FFF6E4'),
      new THREE.Color('#CEE5FF'),
      new THREE.Color('#FFD9A6'),
      new THREE.Color('#E2D4FF'),
      new THREE.Color('#A8E2FF'),
    ];

    for (let i = 0; i < starCount; i++) {
      let dir;
      if (!this.isDepart && i < starCount * 0.42) {
        const u = rand() * Math.PI * 2;
        const spread = (rand() + rand() - 1.0) * 0.22;
        const v1 = new THREE.Vector3(-galNormal.z, 0, galNormal.x).normalize();
        const v2 = new THREE.Vector3().crossVectors(galNormal, v1).normalize();
        dir = v1
          .multiplyScalar(Math.cos(u))
          .addScaledVector(v2, Math.sin(u))
          .addScaledVector(galNormal, spread)
          .normalize();
        if (dir.y < 0.025) dir.y = Math.abs(dir.y) + 0.03;
        dir.normalize();
      } else {
        const theta = rand() * Math.PI * 2;
        const sinPhi = Math.pow(rand(), 0.72);
        const y = 0.025 + (1 - sinPhi) * 0.975;
        const rHoriz = Math.sqrt(Math.max(0.0001, 1 - y * y));
        dir = new THREE.Vector3(Math.cos(theta) * rHoriz, y, Math.sin(theta) * rHoriz);
      }

      const radius = 104 + rand() * 7.5;
      positions[i * 3] = dir.x * radius;
      positions[i * 3 + 1] = dir.y * radius;
      positions[i * 3 + 2] = dir.z * radius;

      const isHero = rand() > 0.94 ? 1.0 : 0.0;
      heroes[i] = isHero;
      sizes[i] = isHero ? 3.8 + rand() * 3.4 : 1.25 + Math.pow(rand(), 1.8) * 2.2;
      phases[i] = rand();

      const col = starPalette[Math.floor(rand() * starPalette.length)];
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    starGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    starGeo.setAttribute('aHero', new THREE.BufferAttribute(heroes, 1));

    this.starUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.dpr },
      uStarVisibility: { value: this.isDepart ? 0.55 : 1.0 },
      uMusicPulse: { value: 0 },
      uAudioHigh: { value: 0 },
    };

    const starMat = new THREE.ShaderMaterial({
      vertexShader: STARFIELD_VERTEX_SHADER,
      fragmentShader: STARFIELD_FRAGMENT_SHADER,
      uniforms: this.starUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });

    this.starPoints = new THREE.Points(starGeo, starMat);
    this.starPoints.renderOrder = -8;
    this.scene.add(this.starPoints);
    this._track(starGeo, starMat);
  }

  // -------------------------------------------------------------------------
  // 4. Draggable 3D Moon + Procedural Crater Textures + Mie Corona Halo
  // -------------------------------------------------------------------------

  _initMoon() {
    this.moonGroup = new THREE.Group();
    this.scene.add(this.moonGroup);

    const { albedoTex, bumpTex } = createMoonCanvasTextures();
    this._track(albedoTex, bumpTex);

    const moonGeo = new THREE.SphereGeometry(3.6, 64, 64);
    this.moonUniforms = {
      uAlbedoMap: { value: albedoTex },
      uBumpMap: { value: bumpTex },
      uMoonPhase: { value: this.moonPhase },
      uMoonTint: { value: new THREE.Color('#FFF0D4') },
      uDragGlow: { value: 0 },
      uAudioLevel: { value: 0 },
      uMode: { value: this.isDepart ? 1.0 : 0.0 },
    };

    const moonMat = new THREE.ShaderMaterial({
      vertexShader: MOON_VERTEX_SHADER,
      fragmentShader: MOON_FRAGMENT_SHADER,
      uniforms: this.moonUniforms,
      fog: false,
      toneMapped: false,
    });

    this.moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.moonMesh.renderOrder = -5;
    this.moonGroup.add(this.moonMesh);
    this._track(moonGeo, moonMat);

    const coronaGeo = new THREE.SphereGeometry(5.3, 40, 28);
    this.moonCoronaUniforms = {
      uMoonColor: { value: new THREE.Color('#FFF0D4') },
      uDragGlow: { value: 0 },
      uAudioLevel: { value: 0 },
    };
    const coronaMat = new THREE.ShaderMaterial({
      vertexShader: MOON_CORONA_VERTEX_SHADER,
      fragmentShader: MOON_CORONA_FRAGMENT_SHADER,
      uniforms: this.moonCoronaUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    this.moonCorona = new THREE.Mesh(coronaGeo, coronaMat);
    this.moonCorona.renderOrder = -4;
    this.moonGroup.add(this.moonCorona);
    this._track(coronaGeo, coronaMat);

    const hitGeo = new THREE.SphereGeometry(6.6, 16, 16);
    const hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.moonHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.moonGroup.add(this.moonHitMesh);
    this._track(hitGeo, hitMat);
  }

  // -------------------------------------------------------------------------
  // 5. Real 360° GLSL Ocean Star-Mirror Shader (y = 0, centered 220x220)
  // -------------------------------------------------------------------------

  _initOcean() {
    const waterGeo = new THREE.PlaneGeometry(220, 220, 144, 144);
    waterGeo.rotateX(-Math.PI / 2);

    this.oceanUniforms = {
      uTime: { value: 0 },
      uMode: { value: this.isDepart ? 1.0 : 0.0 },
      uSkyAltitude: { value: this.skyAltitude },
      uMoonDir: { value: new THREE.Vector3(0.16, 0.17, -0.97).normalize() },
      uMoonColor: { value: new THREE.Color('#FFF0D4') },
      uZenithColor: { value: new THREE.Color('#02040D') },
      uMidColor: { value: new THREE.Color('#091330') },
      uHorizonColor: { value: new THREE.Color('#162A56') },
      uDeepWaterColor: { value: new THREE.Color('#030614') },
      uFogColor: { value: new THREE.Color('#09122B') },
      uAuroraStrength: { value: 0 },
      uMilkyWayStrength: { value: this.isDepart ? 0.0 : 1.0 },
      uClimaxGlow: { value: 0 },
      uDawnBloom: { value: 0 },
      uAudioLevel: { value: 0 },
      uAudioBass: { value: 0 },
      uAudioHigh: { value: 0 },
      uPierLanternPos: { value: this.pierLanternPos.clone() },
      uPierLanternColor: {
        value: new THREE.Color(this.isDepart ? '#ffc88e' : '#ff9d42'),
      },
      uPierLanternIntensity: { value: this.isDepart ? 1.45 : 2.25 },
      uRipples: { value: this.ripples },
      uFloatLights: { value: this.floatLights },
      uFloatColors: { value: this.floatColors },
    };

    const waterMat = new THREE.ShaderMaterial({
      vertexShader: OCEAN_VERTEX_SHADER,
      fragmentShader: OCEAN_FRAGMENT_SHADER,
      uniforms: this.oceanUniforms,
      toneMapped: false,
      fog: false,
    });

    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.set(0, 0, 0);
    this.scene.add(this.waterMesh);
    this._track(waterGeo, waterMat);
  }

  // -------------------------------------------------------------------------
  // 5B. Full 360° Panorama Horizon: Layered Misty Headlands & Distant Lantern Arcs
  // -------------------------------------------------------------------------

  _init360PanoramaHorizon() {
    this.panoramaGroup = new THREE.Group();
    this.scene.add(this.panoramaGroup);

    const rand = mulberry32(36077);
    this._coastUniforms = [];

    // Two concentric misty distant coastal headland rings encircling all 360°
    const ringConfigs = [
      { radius: 74, maxHeight: 4.5, seed: 11.4, depthMix: 0.72, moonClear: 1.0 },
      { radius: 58, maxHeight: 2.3, seed: 29.8, depthMix: 0.36, moonClear: 1.0 },
    ];

    for (const cfg of ringConfigs) {
      const geo = createCoastalRingGeometry({
        radius: cfg.radius,
        segments: 144,
        maxHeight: cfg.maxHeight,
        seed: cfg.seed,
        moonClearFactor: cfg.moonClear,
      });
      const u = {
        uSilhouetteColor: { value: new THREE.Color(this.isDepart ? '#0f1b2e' : '#080e1f') },
        uMistColor: { value: new THREE.Color(this.isDepart ? '#20344e' : '#12203f') },
        uRimColor: { value: new THREE.Color(this.isDepart ? '#a8c2dc' : '#74a8e8') },
        uMoonDir: { value: new THREE.Vector3(0.16, 0.17, -0.97).normalize() },
        uDepthMix: { value: cfg.depthMix },
      };
      this._coastUniforms.push(u);

      const mat = new THREE.ShaderMaterial({
        vertexShader: COAST_RING_VERTEX_SHADER,
        fragmentShader: COAST_RING_FRAGMENT_SHADER,
        uniforms: u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = -6;
      this.panoramaGroup.add(mesh);
      this._track(geo, mat);
    }

    // Faint Distant Coastal Lantern Arcs nestled in 7 scenic coves around all 360°
    const coveCenters = [0.68, 1.38, 2.24, 3.05, 3.92, 4.76, 5.56];
    const lanternsPerCove = 18;
    const totalLights = coveCenters.length * lanternsPerCove;
    const lPos = new Float32Array(totalLights * 3);
    const lPhase = new Float32Array(totalLights);
    const lSize = new Float32Array(totalLights);

    let ptr = 0;
    for (let c = 0; c < coveCenters.length; c++) {
      const baseAng = coveCenters[c];
      const baseRad = 55.5 + (c % 2) * 8.5;
      for (let j = 0; j < lanternsPerCove; j++) {
        const u = (j / (lanternsPerCove - 1)) - 0.5;
        const ang = baseAng + u * 0.36 + (rand() - 0.5) * 0.018;
        const rad = baseRad + Math.cos(u * Math.PI) * 1.6 + (rand() - 0.5) * 1.2;
        const elev = 0.24 + Math.abs(u) * 0.65 + rand() * 0.42;

        lPos[ptr * 3] = Math.sin(ang) * rad;
        lPos[ptr * 3 + 1] = elev;
        lPos[ptr * 3 + 2] = -Math.cos(ang) * rad;
        lPhase[ptr] = rand();
        lSize[ptr] = 2.2 + rand() * 2.4;
        ptr++;
      }
    }

    const distantGeo = new THREE.BufferGeometry();
    distantGeo.setAttribute('position', new THREE.BufferAttribute(lPos, 3));
    distantGeo.setAttribute('aPhase', new THREE.BufferAttribute(lPhase, 1));
    distantGeo.setAttribute('aSize', new THREE.BufferAttribute(lSize, 1));

    this.distantLanternUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.dpr },
      uAudioMid: { value: 0 },
      uColor: { value: new THREE.Color(this.isDepart ? '#d8c4a8' : '#ffb866') },
    };

    const distantMat = new THREE.ShaderMaterial({
      vertexShader: DISTANT_LANTERN_VERTEX_SHADER,
      fragmentShader: DISTANT_LANTERN_FRAGMENT_SHADER,
      uniforms: this.distantLanternUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      toneMapped: false,
    });
    const distantPts = new THREE.Points(distantGeo, distantMat);
    distantPts.renderOrder = -5;
    this.panoramaGroup.add(distantPts);
    this._track(distantGeo, distantMat);

    // 360° Soft Horizon Sea-Mist Ring (poetic depth from every angle)
    this._horizonMistUniforms = [];
    const mistGeo = new THREE.PlaneGeometry(34, 3.0);
    this._track(mistGeo);
    const mistCount = 8;
    for (let i = 0; i < mistCount; i++) {
      const ang = (i / mistCount) * Math.PI * 2 + 0.28;
      const rad = 46 + (i % 2) * 8;
      const u = {
        uTime: { value: 0 },
        uSeed: { value: i * 4.3 + 0.7 },
        uColor: { value: new THREE.Color(this.isDepart ? '#7f93b2' : '#2a3d66') },
        uOpacity: { value: this.isDepart ? 0.11 : 0.055 },
      };
      this._horizonMistUniforms.push(u);
      const mMat = new THREE.ShaderMaterial({
        vertexShader: MIST_VERTEX_SHADER,
        fragmentShader: MIST_FRAGMENT_SHADER,
        uniforms: u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mMesh = new THREE.Mesh(mistGeo, mMat);
      mMesh.position.set(Math.sin(ang) * rad, 0.85 + (i % 2) * 0.25, -Math.cos(ang) * rad);
      mMesh.lookAt(0, mMesh.position.y, 0);
      this.panoramaGroup.add(mMesh);
      this._track(mMat);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Moonlit Blossom-Hill Islet, Curved Wooden Pier, Sakura Branch & Lantern Post
  // -------------------------------------------------------------------------

  _initDiorama() {
    this.dioramaGroup = new THREE.Group();
    this.scene.add(this.dioramaGroup);

    const rand = mulberry32(7331);
    const { map: woodMap, bumpMap: woodBump } = createWoodCanvasTextures();
    this._track(woodMap, woodBump);

    // --- A. Organically Sculpted Multi-Tier Mossy Stone Islet ---
    const isletGeo = new THREE.SphereGeometry(3.45, 64, 34);
    const posAttr = isletGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);

    const wetStoneCol = new THREE.Color(this.isDepart ? '#162030' : '#121826');
    const midMossCol = new THREE.Color(this.isDepart ? '#1a2c38' : '#172e2d');
    const topMossCol = new THREE.Color(this.isDepart ? '#253d48' : '#25453b');
    const warmBankCol = new THREE.Color('#342a24');

    for (let i = 0; i < posAttr.count; i++) {
      let x = posAttr.getX(i);
      let y = posAttr.getY(i);
      let z = posAttr.getZ(i);

      const angle = Math.atan2(z, x);
      const radialWave =
        1.0 +
        0.13 * Math.sin(angle * 3.0 + 0.5) +
        0.08 * Math.cos(angle * 5.0 - 0.9) +
        0.05 * Math.sin(angle * 8.0 + 1.2);

      x *= 1.14 * radialWave;
      z *= 0.85 * radialWave;

      if (y >= 0) {
        const ny = y / 3.45;
        const terrace = Math.pow(ny, 0.68) * 0.52 + Math.sin(ny * Math.PI * 2.5) * 0.032;
        const undul =
          Math.sin(x * 1.15 + 0.4) * Math.cos(z * 1.25 - 0.3) * 0.065 +
          Math.sin(x * 2.4 - z * 2.1) * 0.028;
        const leftMound = Math.exp(-((x + 2.45) ** 2 + (z + 0.15) ** 2) * 0.48) * 0.38;
        const rightShoulder = Math.exp(-((x - 1.85) ** 2 + (z - 0.85) ** 2) * 0.85) * 0.14;
        y = Math.max(0.02, terrace + undul + leftMound + rightShoulder);

        const worldZ = z - 1.88;
        if (worldZ > -1.65) {
          const pierXMask = 1.0 - smoothstep(1.38, 1.92, Math.abs(x));
          const pierZMask = smoothstep(-1.65, -1.25, worldZ);
          const recess = pierXMask * pierZMask;
          y = lerp(y, Math.min(y, 0.34), recess);
        }
      } else {
        y *= 0.24;
      }

      posAttr.setXYZ(i, x, y, z);

      const c = _colA.copy(wetStoneCol);
      const mossMix = smoothstep(0.08, 0.34, y);
      c.lerp(midMossCol, mossMix);
      c.lerp(topMossCol, smoothstep(0.32, 0.68, y));
      const nVar = 0.88 + 0.22 * Math.sin(x * 2.8 + z * 2.3);
      c.multiplyScalar(nVar);
      const pierBlend = Math.exp(-(x * x * 0.38 + (z - 1.65) * (z - 1.65) * 0.92));
      c.lerp(warmBankCol, pierBlend * 0.48);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    isletGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    isletGeo.computeVertexNormals();

    const isletMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.38,
    });
    const isletMesh = new THREE.Mesh(isletGeo, isletMat);
    isletMesh.position.set(0, -0.03, -1.88);
    this.dioramaGroup.add(isletMesh);
    this._track(isletGeo, isletMat);

    // Sculpted shoreline boulder clusters around full 360° islet perimeter
    const stoneGeo = new THREE.DodecahedronGeometry(0.32, 2);
    const sPos = stoneGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const vz = sPos.getZ(i);
      const n = 1.0 + 0.16 * Math.sin(vx * 6.8 + vz * 5.2) * Math.cos(vy * 5.9);
      sPos.setXYZ(i, vx * n, vy * 0.56 * n, vz * n);
    }
    stoneGeo.computeVertexNormals();

    const stoneMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#253143' : '#1f2636',
      roughness: 0.58,
      metalness: 0.06,
      envMapIntensity: 0.65,
    });
    const stoneCount = 36;
    const stoneInst = new THREE.InstancedMesh(stoneGeo, stoneMat, stoneCount);
    for (let i = 0; i < stoneCount; i++) {
      const t = (i / stoneCount) * Math.PI * 2 + (rand() - 0.5) * 0.22;
      if (Math.sin(t) > 0.56 && Math.abs(Math.cos(t)) < 0.58) {
        _scale.set(0, 0, 0);
        _mat4.compose(_v1.set(0, -5, 0), _quat.identity(), _scale);
        stoneInst.setMatrixAt(i, _mat4);
        continue;
      }
      const rx = 3.1 + (rand() - 0.5) * 0.82;
      const rz = 2.32 + (rand() - 0.5) * 0.62;
      _v1.set(Math.cos(t) * rx, -0.02 + rand() * 0.14, -1.88 + Math.sin(t) * rz);
      _euler.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);
      _quat.setFromEuler(_euler);
      const s = 0.62 + rand() * 1.45;
      _scale.set(s * (0.9 + rand() * 0.45), s * (0.72 + rand() * 0.35), s * (0.85 + rand() * 0.4));
      _mat4.compose(_v1, _quat, _scale);
      stoneInst.setMatrixAt(i, _mat4);
    }
    stoneInst.instanceMatrix.needsUpdate = true;
    this.dioramaGroup.add(stoneInst);
    this._track(stoneGeo, stoneMat);

    // Rear Mossy Garden Stepping Stones (connects pier organically to hill from rear 180° views!)
    const stepGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.08, 12);
    const stepMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#334254' : '#2f3748',
      roughness: 0.72,
      metalness: 0.05,
    });
    const steppingCoords = [
      [-0.18, 0.47, -1.78, 1.05, 0.85],
      [0.24, 0.49, -2.26, 0.92, 0.78],
      [-0.16, 0.48, -2.74, 1.0, 0.82],
      [0.18, 0.45, -3.22, 0.88, 0.74],
      [-0.28, 0.40, -3.68, 0.82, 0.72],
    ];
    for (const [sx, sy, sz, rx, rz] of steppingCoords) {
      const st = new THREE.Mesh(stepGeo, stepMat);
      st.position.set(sx, sy, sz);
      st.scale.set(rx, 1, rz);
      st.rotation.y = rand() * Math.PI;
      this.dioramaGroup.add(st);
    }
    this._track(stepGeo, stepMat);

    // --- B. Curved Beveled Wooden Pier (Deck top strictly at y = 0.52) ---
    const pierGroup = new THREE.Group();
    this.dioramaGroup.add(pierGroup);

    const woodMat = new THREE.MeshStandardMaterial({
      map: woodMap,
      bumpMap: woodBump,
      bumpScale: 0.018,
      color: this.isDepart ? '#7c6b62' : '#967256',
      roughness: 0.74,
      metalness: 0.05,
      envMapIntensity: 0.48,
    });
    const darkTimberMat = new THREE.MeshStandardMaterial({
      map: woodMap,
      color: this.isDepart ? '#473e3a' : '#523b2c',
      roughness: 0.84,
      metalness: 0.04,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#b4a48f' : '#c69a55',
      roughness: 0.34,
      metalness: 0.85,
      envMapIntensity: 1.15,
    });
    this._track(woodMat, darkTimberMat, brassMat);

    const plankCount = 11;
    const plankGeo = new THREE.BoxGeometry(1, 0.085, 0.225);
    const studGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.014, 8);
    this._track(plankGeo, studGeo);

    for (let i = 0; i < plankCount; i++) {
      const u = i / (plankCount - 1);
      const z = lerp(-1.38, 1.24, u);
      const width = 2.95 + Math.sin(u * Math.PI) * 0.36 - u * 0.22;
      const archCurve = (u - 0.5) * 0.025;
      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.scale.set(width, 1, 1);
      const jitterY = (rand() - 0.5) * 0.004;
      plank.position.set(archCurve, 0.4775 + jitterY, z);
      plank.rotation.y = (rand() - 0.5) * 0.014;
      pierGroup.add(plank);

      const bx = width * 0.42;
      for (const side of [-1, 1]) {
        const stud = new THREE.Mesh(studGeo, brassMat);
        stud.position.set(archCurve + side * bx, 0.522 + jitterY, z);
        pierGroup.add(stud);
      }
    }

    const nosingGeo = new THREE.CylinderGeometry(0.052, 0.052, 2.74, 12);
    nosingGeo.rotateZ(Math.PI / 2);
    const nosingMesh = new THREE.Mesh(nosingGeo, darkTimberMat);
    nosingMesh.position.set(0, 0.468, 1.36);
    pierGroup.add(nosingMesh);
    this._track(nosingGeo);

    const stringerGeo = new THREE.BoxGeometry(0.14, 0.14, 2.86);
    for (const sx of [-1.18, 0.0, 1.18]) {
      const beam = new THREE.Mesh(stringerGeo, darkTimberMat);
      beam.position.set(sx, 0.37, -0.05);
      pierGroup.add(beam);
    }
    this._track(stringerGeo);

    const pilingGeo = new THREE.CylinderGeometry(0.095, 0.115, 1.18, 14);
    const collarGeo = new THREE.TorusGeometry(0.102, 0.015, 8, 18);
    collarGeo.rotateX(Math.PI / 2);
    this._track(pilingGeo, collarGeo);

    const pilingCoords = [
      [-1.36, 1.24, 0.62],
      [1.36, 1.24, 0.62],
      [-1.44, 0.02, 0.46],
      [1.44, 0.02, 0.46],
      [-1.40, -1.16, 0.46],
      [1.40, -1.16, 0.46],
    ];
    for (const [px, pz, topY] of pilingCoords) {
      const piling = new THREE.Mesh(pilingGeo, darkTimberMat);
      piling.position.set(px, topY - 0.59, pz);
      pierGroup.add(piling);

      const collar = new THREE.Mesh(collarGeo, brassMat);
      collar.position.set(px, topY - 0.06, pz);
      pierGroup.add(collar);
    }

    // --- C. Curved Antique-Brass Pier Lantern Post ---
    const lanternPostGroup = new THREE.Group();
    this.dioramaGroup.add(lanternPostGroup);

    const darkBrassMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#55504d' : '#453629',
      roughness: 0.42,
      metalness: 0.78,
      envMapIntensity: 1.0,
    });
    this._track(darkBrassMat);

    const baseGeo = new THREE.CylinderGeometry(0.11, 0.18, 0.24, 14);
    const baseMesh = new THREE.Mesh(baseGeo, darkBrassMat);
    baseMesh.position.set(1.72, 0.56, -0.58);
    lanternPostGroup.add(baseMesh);
    this._track(baseGeo);

    const postCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.72, 0.64, -0.58),
      new THREE.Vector3(1.76, 1.48, -0.56),
      new THREE.Vector3(1.74, 2.26, -0.50),
      new THREE.Vector3(1.56, 2.52, -0.41),
      new THREE.Vector3(1.36, 2.38, -0.34),
    ]);
    const postGeo = new THREE.TubeGeometry(postCurve, 28, 0.036, 10, false);
    lanternPostGroup.add(new THREE.Mesh(postGeo, darkBrassMat));
    this._track(postGeo);

    const scrollCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.74, 2.02, -0.52),
      new THREE.Vector3(1.55, 2.12, -0.44),
      new THREE.Vector3(1.58, 2.32, -0.43),
      new THREE.Vector3(1.68, 2.32, -0.48),
    ]);
    const scrollGeo = new THREE.TubeGeometry(scrollCurve, 18, 0.014, 8, false);
    lanternPostGroup.add(new THREE.Mesh(scrollGeo, brassMat));
    this._track(scrollGeo);

    this.pierLanternHead = new THREE.Group();
    this.pierLanternHead.position.set(1.36, 2.36, -0.34);
    lanternPostGroup.add(this.pierLanternHead);

    const hookGeo = new THREE.TorusGeometry(0.034, 0.008, 8, 16);
    const hookMesh = new THREE.Mesh(hookGeo, brassMat);
    hookMesh.position.y = -0.02;
    this.pierLanternHead.add(hookMesh);

    const roofGeo = new THREE.ConeGeometry(0.19, 0.14, 6);
    const roofMesh = new THREE.Mesh(roofGeo, darkBrassMat);
    roofMesh.position.y = -0.14;
    this.pierLanternHead.add(roofMesh);

    const finialGeo = new THREE.SphereGeometry(0.028, 10, 10);
    const finialMesh = new THREE.Mesh(finialGeo, brassMat);
    finialMesh.position.y = -0.055;
    this.pierLanternHead.add(finialMesh);

    const basePlateGeo = new THREE.CylinderGeometry(0.14, 0.10, 0.04, 6);
    const basePlate = new THREE.Mesh(basePlateGeo, darkBrassMat);
    basePlate.position.y = -0.44;
    this.pierLanternHead.add(basePlate);

    const ribGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.28, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(ribGeo, darkBrassMat);
      rib.position.set(Math.cos(a) * 0.132, -0.30, Math.sin(a) * 0.132);
      this.pierLanternHead.add(rib);
    }

    const glassGeo = new THREE.CylinderGeometry(0.125, 0.105, 0.25, 6);
    this.pierGlassMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#ffe0bc' : '#ffc880',
      emissive: new THREE.Color(this.isDepart ? '#ffb668' : '#ff8c28'),
      emissiveIntensity: this.isDepart ? 0.72 : 0.96,
      roughness: 0.28,
      metalness: 0.0,
      transparent: true,
      opacity: 0.76,
    });
    const glassMesh = new THREE.Mesh(glassGeo, this.pierGlassMat);
    glassMesh.position.y = -0.30;
    this.pierLanternHead.add(glassMesh);

    const flameGeo = new THREE.SphereGeometry(0.052, 14, 14);
    flameGeo.scale(0.85, 1.45, 0.85);
    this.pierFlameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(
        this.isDepart ? 1.85 : 2.15,
        this.isDepart ? 1.28 : 1.24,
        this.isDepart ? 0.64 : 0.36,
      ),
      toneMapped: false,
    });
    const flameMesh = new THREE.Mesh(flameGeo, this.pierFlameMat);
    flameMesh.position.y = -0.31;
    this.pierLanternHead.add(flameMesh);

    this._track(hookGeo, roofGeo, finialGeo, basePlateGeo, ribGeo, glassGeo, this.pierGlassMat, flameGeo, this.pierFlameMat);

    // --- D. Overhanging Sculpted 3D Sakura Blossom Branch (Balanced Front, Side & Rear!) ---
    this.sakuraGroup = new THREE.Group();
    this.dioramaGroup.add(this.sakuraGroup);

    const barkMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#25232e' : '#301f27',
      roughness: 0.90,
      metalness: 0.03,
    });
    this._track(barkMat);

    // Sculpted gnarled root flare grounding the trunk cleanly from all 360° angles
    const rootCurves = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.98, 0.56, -1.66),
        new THREE.Vector3(-3.32, 0.28, -1.96),
        new THREE.Vector3(-3.54, 0.08, -2.14),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.96, 0.54, -1.66),
        new THREE.Vector3(-2.62, 0.34, -2.06),
        new THREE.Vector3(-2.34, 0.20, -2.32),
      ]),
    ];
    for (const rCurve of rootCurves) {
      const rGeo = new THREE.TubeGeometry(rCurve, 12, 0.095, 8, false);
      this._taperTubeGeometry(rGeo, 12, 8, 1.0, 0.25);
      this.sakuraGroup.add(new THREE.Mesh(rGeo, barkMat));
      this._track(rGeo);
    }

    const mainBranchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.98, 0.30, -1.68),
      new THREE.Vector3(-2.94, 1.32, -1.24),
      new THREE.Vector3(-2.58, 2.26, -0.42),
      new THREE.Vector3(-1.88, 2.86, 0.28),
      new THREE.Vector3(-0.98, 3.06, 0.78),
    ]);

    const mainBranchGeo = new THREE.TubeGeometry(mainBranchCurve, 34, 0.135, 10, false);
    this._taperTubeGeometry(mainBranchGeo, 34, 10, 1.24, 0.22);
    this.sakuraGroup.add(new THREE.Mesh(mainBranchGeo, barkMat));
    this._track(mainBranchGeo);

    const twigCurves = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.55, 2.28, -0.45),
        new THREE.Vector3(-2.08, 2.54, -0.84),
        new THREE.Vector3(-1.54, 2.68, -1.08),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.12, 2.74, 0.10),
        new THREE.Vector3(-1.66, 2.48, 0.56),
        new THREE.Vector3(-1.26, 2.34, 0.84),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.62, 2.94, 0.48),
        new THREE.Vector3(-1.20, 3.24, 0.36),
        new THREE.Vector3(-0.68, 3.30, 0.22),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.82, 1.72, -1.02),
        new THREE.Vector3(-2.36, 1.98, -0.96),
        new THREE.Vector3(-1.92, 1.95, -0.76),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.40, 2.44, -0.18),
        new THREE.Vector3(-2.72, 2.86, 0.16),
        new THREE.Vector3(-2.44, 3.16, 0.48),
      ]),
      // Rear balancing sakura bough so 180° back-view feels equally sculpted & balanced!
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.88, 1.56, -1.20),
        new THREE.Vector3(-2.66, 2.08, -1.86),
        new THREE.Vector3(-2.05, 2.36, -2.32),
      ]),
    ];

    const blossomAnchors = [];
    for (const curve of twigCurves) {
      const tGeo = new THREE.TubeGeometry(curve, 16, 0.052, 7, false);
      this._taperTubeGeometry(tGeo, 16, 7, 1.0, 0.20);
      this.sakuraGroup.add(new THREE.Mesh(tGeo, barkMat));
      this._track(tGeo);

      for (let k = 0; k < 14; k++) {
        blossomAnchors.push(curve.getPoint(0.18 + (k / 13) * 0.82));
      }
    }
    for (let k = 0; k < 24; k++) {
      blossomAnchors.push(mainBranchCurve.getPoint(0.38 + (k / 23) * 0.62));
    }

    const singlePetalGeo = createCurvedSakuraPetalGeometry();
    const petalClusterMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#ced9ec' : '#ffd8e6',
      emissive: new THREE.Color(this.isDepart ? '#223148' : '#4a2032'),
      emissiveIntensity: 0.22,
      roughness: 0.62,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    const petalsPerAnchor = 5;
    const totalClusterPetals = blossomAnchors.length * petalsPerAnchor;
    const clusterInst = new THREE.InstancedMesh(singlePetalGeo, petalClusterMat, totalClusterPetals);

    const stamenGeo = new THREE.SphereGeometry(0.018, 6, 6);
    const stamenMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(
        this.isDepart ? 0.95 : 1.18,
        this.isDepart ? 1.02 : 0.88,
        this.isDepart ? 1.14 : 0.45,
      ),
      toneMapped: false,
    });
    const stamenInst = new THREE.InstancedMesh(stamenGeo, stamenMat, blossomAnchors.length);

    let pIdx = 0;
    for (let i = 0; i < blossomAnchors.length; i++) {
      const a = blossomAnchors[i];
      const ox = (rand() - 0.5) * 0.36;
      const oy = (rand() - 0.5) * 0.24;
      const oz = (rand() - 0.5) * 0.32;
      const cx = a.x + ox;
      const cy = a.y + oy;
      const cz = a.z + oz;

      const flowerScale = (this.isDepart ? 1.32 : 1.88) * (0.72 + rand() * 0.68);
      const tiltX = (rand() - 0.5) * 1.25;
      const tiltZ = (rand() - 0.5) * 1.25;

      _v1.set(cx, cy, cz);
      _scale.setScalar(flowerScale * 0.48);
      _mat4.compose(_v1, _quat.identity(), _scale);
      stamenInst.setMatrixAt(i, _mat4);

      for (let p = 0; p < petalsPerAnchor; p++) {
        const ang = (p / petalsPerAnchor) * Math.PI * 2 + i * 0.7;
        _euler.set(0.66 + tiltX * 0.35, ang, tiltZ * 0.35);
        _quat.setFromEuler(_euler);
        _scale.setScalar(flowerScale);
        _mat4.compose(_v1, _quat, _scale);
        clusterInst.setMatrixAt(pIdx++, _mat4);
      }
    }
    clusterInst.instanceMatrix.needsUpdate = true;
    stamenInst.instanceMatrix.needsUpdate = true;
    this.sakuraGroup.add(clusterInst);
    this.sakuraGroup.add(stamenInst);
    this._track(singlePetalGeo, petalClusterMat, stamenGeo, stamenMat);

    // --- E. Wind-Gust-Wave Shoreline Reeds & Sculpted 5-Petal Crystal Moon-Blossoms ---
    this._initIsletGrassAndWildflowers(rand);
  }

  _taperTubeGeometry(geo, tubularSegs, radialSegs, startScale, endScale) {
    const pos = geo.attributes.position;
    const ringSize = radialSegs + 1;
    const center = new THREE.Vector3();
    for (let i = 0; i <= tubularSegs; i++) {
      const t = i / tubularSegs;
      const s = lerp(startScale, endScale, t);
      center.set(0, 0, 0);
      for (let j = 0; j < ringSize; j++) {
        const idx = i * ringSize + j;
        center.x += pos.getX(idx);
        center.y += pos.getY(idx);
        center.z += pos.getZ(idx);
      }
      center.divideScalar(ringSize);
      for (let j = 0; j < ringSize; j++) {
        const idx = i * ringSize + j;
        pos.setXYZ(
          idx,
          center.x + (pos.getX(idx) - center.x) * s,
          center.y + (pos.getY(idx) - center.y) * s,
          center.z + (pos.getZ(idx) - center.z) * s,
        );
      }
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  _initIsletGrassAndWildflowers(rand) {
    const bladeGeo = new THREE.PlaneGeometry(0.055, 0.48, 1, 5);
    bladeGeo.translate(0, 0.24, 0);
    const bp = bladeGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const y = bp.getY(i);
      const t = y / 0.48;
      bp.setX(i, bp.getX(i) * (1.0 - t * 0.85));
      bp.setZ(i, t * t * 0.14);
    }
    bladeGeo.computeVertexNormals();

    this._windUniform = { value: 0 };
    this._windGustUniform = { value: 0 };
    this._windDirUniform = { value: new THREE.Vector2(0.94, 0.34) };

    const bladeMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#2b4350' : '#264d40',
      roughness: 0.80,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    bladeMat.customProgramCacheKey = () => 'melody-wind-grass-v3';
    bladeMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this._windUniform;
      shader.uniforms.uWindGust = this._windGustUniform;
      shader.uniforms.uWindDir = this._windDirUniform;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uWindTime;\nuniform float uWindGust;\nuniform vec2 uWindDir;',
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float hFactor = clamp(position.y / 0.48, 0.0, 1.0);
           float bendSq = hFactor * hFactor;
           vec2 bladeXZ = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
           float travelPhase = dot(bladeXZ, uWindDir) * 1.35;
           float ambientWave = sin(uWindTime * 1.75 + travelPhase) * 0.085;
           float gustWave = (0.58 + 0.42 * sin(uWindTime * 3.8 - travelPhase * 1.15)) * uWindGust * 0.26;
           transformed.x += (ambientWave + gustWave * uWindDir.x) * bendSq;
           transformed.z += (cos(uWindTime * 1.35 + travelPhase * 0.8) * 0.055 + gustWave * uWindDir.y) * bendSq;`,
        );
    };

    const grassCount = 220;
    const grassInst = new THREE.InstancedMesh(bladeGeo, bladeMat, grassCount);
    for (let i = 0; i < grassCount; i++) {
      const ang = (rand() * 1.68 + 0.66) * Math.PI;
      const rad = 1.40 + rand() * 1.94;
      const gx = Math.cos(ang) * rad * 1.12;
      const gz = -1.88 + Math.sin(ang) * rad * 0.85;
      const gy = 0.14 + smoothstep(3.35, 1.2, rad) * 0.28;

      _v1.set(gx, gy, gz);
      _euler.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25);
      _quat.setFromEuler(_euler);
      const hScale = 0.62 + rand() * 0.96;
      _scale.set(0.85 + rand() * 0.45, hScale, 1.0);
      _mat4.compose(_v1, _quat, _scale);
      grassInst.setMatrixAt(i, _mat4);
    }
    grassInst.instanceMatrix.needsUpdate = true;
    this.dioramaGroup.add(grassInst);
    this._track(bladeGeo, bladeMat);

    // 22 Sculpted 5-Petal Glowing Crystal Moon-Blossom Wildflowers (audio-mid reactive!)
    const stemGeo = new THREE.CylinderGeometry(0.007, 0.011, 0.28, 6);
    stemGeo.translate(0, 0.14, 0);
    const stemMat = new THREE.MeshStandardMaterial({ color: '#203c36', roughness: 0.86 });

    const wfPetalGeo = createCurvedSakuraPetalGeometry();
    const wfPetalMat = new THREE.MeshStandardMaterial({
      color: this.isDepart ? '#cadbf2' : '#e6dcff',
      emissive: new THREE.Color(this.isDepart ? '#3c587c' : '#4a64a8'),
      emissiveIntensity: 0.34,
      roughness: 0.40,
      side: THREE.DoubleSide,
    });
    const crystalGeo = new THREE.OctahedronGeometry(0.026, 0);
    this.wildflowerStamenMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(
        this.isDepart ? 1.28 : 1.38,
        this.isDepart ? 1.36 : 1.22,
        this.isDepart ? 1.48 : 0.72,
      ),
      toneMapped: false,
    });

    const flowerSpots = [
      [-1.88, 0.35, -0.58],
      [-2.18, 0.32, -0.98],
      [-1.60, 0.41, -1.28],
      [-2.44, 0.28, -1.55],
      [-1.12, 0.43, -1.88],
      [-0.55, 0.44, -2.18],
      [0.48, 0.44, -2.12],
      [1.15, 0.43, -1.80],
      [1.68, 0.38, -1.30],
      [2.00, 0.34, -0.94],
      [2.14, 0.25, -0.28],
      [-2.12, 0.27, -0.08],
      [-1.80, 0.38, -1.85],
      [1.56, 0.36, -1.96],
      [-0.12, 0.45, -2.34],
      [-2.58, 0.24, -0.70],
      [2.32, 0.24, -1.38],
      [1.82, 0.39, -0.44],
      // Rear blossom-hill wildflowers for rich 360° back view
      [-0.95, 0.40, -3.12],
      [0.78, 0.38, -3.08],
      [-1.68, 0.32, -2.76],
      [1.46, 0.32, -2.82],
    ];

    for (let i = 0; i < flowerSpots.length; i++) {
      const [fx, fy, fz] = flowerSpots[i];
      const fGroup = new THREE.Group();
      fGroup.position.set(fx, fy, fz);
      fGroup.rotation.set((rand() - 0.5) * 0.24, rand() * Math.PI * 2, (rand() - 0.5) * 0.24);
      const s = 0.85 + rand() * 0.48;
      fGroup.scale.setScalar(s);

      fGroup.add(new THREE.Mesh(stemGeo, stemMat));

      const blossomHead = new THREE.Group();
      blossomHead.position.y = 0.28;
      for (let p = 0; p < 5; p++) {
        const pm = new THREE.Mesh(wfPetalGeo, wfPetalMat);
        pm.rotation.order = 'YXZ';
        pm.rotation.y = (p / 5) * Math.PI * 2;
        pm.rotation.x = 0.92;
        pm.scale.setScalar(1.35);
        blossomHead.add(pm);
      }
      const stamen = new THREE.Mesh(crystalGeo, this.wildflowerStamenMat);
      stamen.position.y = 0.025;
      blossomHead.add(stamen);
      fGroup.add(blossomHead);

      this.dioramaGroup.add(fGroup);
    }

    this._track(stemGeo, stemMat, wfPetalGeo, wfPetalMat, crystalGeo, this.wildflowerStamenMat);
  }

  // -------------------------------------------------------------------------
  // 7. Depart Mode: Organic Distant Coastal Headland, Lighthouse & Dawn Sea Mist
  // -------------------------------------------------------------------------

  _initDepartCoastalDetails() {
    this.departExtras = new THREE.Group();
    this.scene.add(this.departExtras);

    const capeGeo = new THREE.SphereGeometry(14, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.52);
    const cp = capeGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i);
      let y = cp.getY(i);
      let z = cp.getZ(i);
      const ridge =
        0.16 * Math.sin(x * 0.28 + 0.5) +
        0.09 * Math.cos(x * 0.62 - 0.8) +
        0.05 * Math.sin(z * 0.35);
      x *= 1.35;
      z *= 0.42;
      y = Math.max(0, y * (0.16 + ridge * 0.22));
      cp.setXYZ(i, x, y, z);
    }
    capeGeo.computeVertexNormals();
    const capeMat = new THREE.MeshStandardMaterial({
      color: '#152236',
      roughness: 0.96,
      metalness: 0.0,
    });
    const cape = new THREE.Mesh(capeGeo, capeMat);
    cape.position.set(-20.5, -0.15, -58);
    this.departExtras.add(cape);

    const towerGeo = new THREE.CylinderGeometry(0.18, 0.34, 2.9, 12);
    const towerMat = new THREE.MeshStandardMaterial({ color: '#2b3c54', roughness: 0.84 });
    const tower = new THREE.Mesh(towerGeo, towerMat);
    tower.position.set(-18.2, 3.1, -56.5);
    this.departExtras.add(tower);

    const galleryGeo = new THREE.CylinderGeometry(0.30, 0.26, 0.12, 12);
    const gallery = new THREE.Mesh(galleryGeo, towerMat);
    gallery.position.set(-18.2, 4.55, -56.5);
    this.departExtras.add(gallery);

    const capGeo = new THREE.ConeGeometry(0.24, 0.32, 12);
    const cap = new THREE.Mesh(capGeo, capeMat);
    cap.position.set(-18.2, 5.10, -56.5);
    this.departExtras.add(cap);

    const beaconGeo = new THREE.SphereGeometry(0.20, 12, 12);
    this.lighthouseBeaconMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.95, 1.48, 0.88),
      toneMapped: false,
    });
    this.lighthouseBeacon = new THREE.Mesh(beaconGeo, this.lighthouseBeaconMat);
    this.lighthouseBeacon.position.set(-18.2, 4.78, -56.5);
    this.departExtras.add(this.lighthouseBeacon);
    this._track(capeGeo, capeMat, towerGeo, towerMat, galleryGeo, capGeo, beaconGeo, this.lighthouseBeaconMat);

    this._mistUniforms = [];
    const mistGeo = new THREE.PlaneGeometry(26, 3.2);
    this._track(mistGeo);

    const mistConfigs = [
      [-11, 0.72, -17, 0.12],
      [10, 0.65, -22, 0.11],
      [-4, 0.85, -30, 0.13],
      [15, 0.82, -36, 0.10],
      [-17, 0.92, -40, 0.12],
      [2, 1.02, -48, 0.13],
    ];
    for (let i = 0; i < mistConfigs.length; i++) {
      const [mx, my, mz, op] = mistConfigs[i];
      const u = {
        uTime: { value: 0 },
        uSeed: { value: i * 3.7 + 1.1 },
        uColor: { value: new THREE.Color('#7f93b2') },
        uOpacity: { value: op },
      };
      this._mistUniforms.push(u);
      const mMat = new THREE.ShaderMaterial({
        vertexShader: MIST_VERTEX_SHADER,
        fragmentShader: MIST_FRAGMENT_SHADER,
        uniforms: u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mMesh = new THREE.Mesh(mistGeo, mMat);
      mMesh.position.set(mx, my, mz);
      this.departExtras.add(mMesh);
      this._track(mMat);
    }
  }

  // -------------------------------------------------------------------------
  // 8. 144 Instanced 360° Tangled Glowing 3D Sky Lanterns (melody mode)
  // -------------------------------------------------------------------------

  _initSkyLanterns() {
    const capacity = 144;
    this.lanternCapacity = capacity;

    const baseGeo = createLanternGeometry();
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.normal = baseGeo.attributes.normal;
    instGeo.attributes.uv = baseGeo.attributes.uv;
    instGeo.instanceCount = capacity;

    const aOrigin = new Float32Array(capacity * 3);
    const aSeed = new Float32Array(capacity * 4);
    const aTint = new Float32Array(capacity * 3);
    const aState = new Float32Array(capacity * 4);

    const rand = mulberry32(88421);
    const tintArr = [
      LANTERN_TINTS.amber,
      LANTERN_TINTS.amber,
      LANTERN_TINTS.amber,
      LANTERN_TINTS.ivory,
      LANTERN_TINTS.rose,
    ];

    const setSlot = (idx, ox, oy, oz, phase, rise, orbit, sway, tint, alpha, launchT, scale, kind) => {
      aOrigin[idx * 3] = ox;
      aOrigin[idx * 3 + 1] = oy;
      aOrigin[idx * 3 + 2] = oz;
      aSeed[idx * 4] = phase;
      aSeed[idx * 4 + 1] = rise;
      aSeed[idx * 4 + 2] = orbit;
      aSeed[idx * 4 + 3] = sway;
      aTint[idx * 3] = tint.r;
      aTint[idx * 3 + 1] = tint.g;
      aTint[idx * 3 + 2] = tint.b;
      aState[idx * 4] = alpha;
      aState[idx * 4 + 1] = launchT;
      aState[idx * 4 + 2] = scale;
      aState[idx * 4 + 3] = kind;
    };

    // Slots 0..19: 20 distant wide-horizon 360° Tangled sky lanterns (outer layer r=14..34)
    // Slots 20..35: kept dormant so total continuously rising festival lanterns stays crisp at ~110!
    this._ambientLanternSeeds = [];
    for (let i = 0; i < 36; i++) {
      if (i >= 20) {
        setSlot(i, 0, -25, 0, rand(), 0.5, 0.5, 0.9, LANTERN_TINTS.amber, 0.0, 0, 1.0, 0);
        continue;
      }
      const ang = (i / 20) * Math.PI * 2 + (rand() - 0.5) * 0.28;
      const rad = 14.5 + rand() * 19.5;
      const ox = Math.cos(ang) * rad;
      const oz = Math.sin(ang) * rad;
      const oy = 0.65 + rand() * 1.9;
      const phase = rand();
      const rise = 0.52 + rand() * 0.36;
      const orbit = 0.65 + rand() * 1.35;
      const sway = 0.85 + rand() * 0.85;
      const tint = tintArr[Math.floor(rand() * tintArr.length)];
      const scale = 0.96 + rand() * 0.58;
      setSlot(i, ox, oy, oz, phase, rise, orbit, sway, tint, 0.98, 0, scale, 0);
      this._ambientLanternSeeds.push({ ox, oy, oz, phase, rise, orbit, tint });
    }

    // Slots 36..51: 16 on-demand Hero Wish Lanterns
    for (let i = 36; i < 52; i++) {
      setSlot(i, 0, -20, 0, rand(), 0.68, 0.45, 1.1, LANTERN_TINTS.amber, 0.0, -999, 1.20, 1);
    }

    // Slots 52..141: 90 Perpetual 360° Golden Spiral River Tangled Lanterns (r 8.6..28.5 — clear of camera & chat cards!)
    this._climaxLanternSeeds = [];
    for (let i = 52; i < 142; i++) {
      const idx = i - 52;
      const ang = (idx / 90) * Math.PI * 2 * 3.0 + rand() * 0.42;
      const rad = 8.6 + Math.pow(rand(), 0.82) * 19.8;
      const ox = Math.cos(ang) * rad;
      const oz = Math.sin(ang) * rad;
      const oy = 0.42 + rand() * 1.45;
      // Evenly stratified phase across [0..1] so the spiral river fills ocean-to-sky from Frame 1!
      const phase = (idx / 90 + rand() * 0.06) % 1.0;
      const rise = 0.55 + rand() * 0.45;
      const orbit = 1.6 + rand() * 3.2;
      const sway = 0.88 + rand() * 0.86;
      const tint = tintArr[Math.floor(rand() * tintArr.length)];
      const scale = 0.90 + rand() * 0.64;
      setSlot(i, ox, oy, oz, phase, rise, orbit, sway, tint, 0.98, 0, scale, 2);
      if (idx % 9 === 0 && this._climaxLanternSeeds.length < 10) {
        this._climaxLanternSeeds.push({ ox, oy, oz, phase, rise, orbit, tint });
      }
    }

    // Slots 142..143: Foreground opening-dolly bokeh lantern + rear flank accent lantern
    setSlot(142, 1.68, 1.12, 7.75, 0.37, 0.0, 0.0, 1.05, LANTERN_TINTS.amber, 0.98, 0, 1.05, 3);
    setSlot(143, -4.4, 1.75, 6.2, 0.71, 0.0, 0.0, 0.95, LANTERN_TINTS.ivory, 0.88, 0, 0.92, 3);

    this._lanternOriginAttr = new THREE.InstancedBufferAttribute(aOrigin, 3);
    this._lanternSeedAttr = new THREE.InstancedBufferAttribute(aSeed, 4);
    this._lanternTintAttr = new THREE.InstancedBufferAttribute(aTint, 3);
    this._lanternStateAttr = new THREE.InstancedBufferAttribute(aState, 4);

    instGeo.setAttribute('aOrigin', this._lanternOriginAttr);
    instGeo.setAttribute('aSeed', this._lanternSeedAttr);
    instGeo.setAttribute('aTint', this._lanternTintAttr);
    instGeo.setAttribute('aState', this._lanternStateAttr);

    this.lanternUniforms = {
      uTime: { value: 0 },
      uClimaxProgress: { value: 0 },
      uAudioLevel: { value: 0 },
      uAudioMid: { value: 0 },
      uWindGust: { value: 0 },
    };

    const lanternMat = new THREE.ShaderMaterial({
      vertexShader: LANTERN_VERTEX_SHADER,
      fragmentShader: LANTERN_FRAGMENT_SHADER,
      uniforms: this.lanternUniforms,
      transparent: true,
      depthWrite: true,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this.lanternMesh = new THREE.Mesh(instGeo, lanternMat);
    this.lanternMesh.frustumCulled = false;
    this.scene.add(this.lanternMesh);
    this._track(baseGeo, instGeo, lanternMat);
  }

  // -------------------------------------------------------------------------
  // 9. Sculpted 3D Drifting Origami Paper-Boat Water Lanterns (depart mode)
  // -------------------------------------------------------------------------

  _initOrigamiBoats() {
    this.boatsGroup = new THREE.Group();
    this.scene.add(this.boatsGroup);

    const boatGeo = createOrigamiBoatGeometry();
    const emberGeo = new THREE.SphereGeometry(0.040, 10, 10);
    emberGeo.scale(0.85, 1.35, 0.85);
    this._track(boatGeo, emberGeo);

    // 28 boats capacity (7 ambient + 21 on-demand / 6-boat V-formation finale fleets)
    const capacity = 28;
    const rand = mulberry32(50529);
    const tintKeys = ['silver', 'mist', 'dawn'];

    for (let i = 0; i < capacity; i++) {
      const tintKey = tintKeys[i % tintKeys.length];
      const preset = BOAT_TINTS[tintKey];

      const group = new THREE.Group();
      const paperUniforms = {
        uPaperColor: { value: preset.paper.clone() },
        uEmberColor: { value: preset.ember.clone() },
        uMoonDir: { value: new THREE.Vector3(-0.10, 0.16, -0.98).normalize() },
        uTime: { value: 0 },
        uSeed: { value: rand() * 10 },
        uAlpha: { value: 0 },
      };
      const paperMat = new THREE.ShaderMaterial({
        vertexShader: ORIGAMI_PAPER_VERTEX_SHADER,
        fragmentShader: ORIGAMI_PAPER_FRAGMENT_SHADER,
        uniforms: paperUniforms,
        transparent: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

      const hullMesh = new THREE.Mesh(boatGeo, paperMat);
      group.add(hullMesh);

      const emberMat = new THREE.MeshBasicMaterial({
        color: preset.ember.clone(),
        transparent: true,
        opacity: 0,
        toneMapped: false,
      });
      const emberMesh = new THREE.Mesh(emberGeo, emberMat);
      emberMesh.position.set(0, 0.145, 0.09);
      group.add(emberMesh);

      group.visible = false;
      this.boatsGroup.add(group);
      this._track(paperMat, emberMat);

      const boat = {
        group,
        paperUniforms,
        emberMat,
        reflectColor: preset.reflect.clone(),
        active: false,
        ambient: i < 8,
        fleetIndex: i,
        x: 0,
        z: 0,
        vx: 0,
        vz: -0.42,
        age: 0,
        maxAge: 36,
        scale: 1.0,
        seed: rand() * 10,
        wakeTimer: 0.6 + rand() * 2.2,
        heading: Math.PI,
      };

      // Perpetual 8-Boat Glowing Dawn Origami Fleet active from Frame 1 forever!
      if (boat.ambient) {
        boat.active = true;
        group.visible = true;
        const side = i % 2 === 0 ? -1 : 1;
        const laneRank = Math.floor(i / 2); // 0..3 staggered chevron lanes from pier bay to dawn sea
        const maxAge = 34 + laneRank * 4.5 + rand() * 4.0;
        const initAge = (i / 8) * (maxAge * 0.72) + 1.2;
        const startX = side * (1.25 + laneRank * 1.18 + rand() * 0.45);
        const startZ = 2.35 + laneRank * 0.45;
        const vx = side * (0.10 + laneRank * 0.045);
        const vz = -(0.32 + (3 - laneRank) * 0.032 + rand() * 0.04);

        boat.vx = vx;
        boat.vz = vz;
        boat.age = initAge;
        boat.maxAge = maxAge;
        // Advance initial position smoothly along its graceful outward trajectory so fleet spans the sea on Frame 1
        boat.x = startX + vx * initAge * 0.52;
        boat.z = startZ + vz * initAge;
        boat.heading = Math.atan2(vx, vz);
        boat.scale = 1.06 + (3 - laneRank) * 0.055 + rand() * 0.08;
        group.scale.setScalar(boat.scale);
      }

      this._origamiBoats.push(boat);
    }
    this._nextBoatIdx = 8;
  }

  // -------------------------------------------------------------------------
  // 10. GPU Curl-Noise Fireflies, 240 Sweeping Sakura Petals, Burst Sparks & Light-Ribbon
  // -------------------------------------------------------------------------

  _initParticlesAndVFX() {
    const rand = mulberry32(314159);

    // 260 GPU Curl-Noise 3D Fireflies encircling all 360°
    const ffCount = 260;
    const ffAnchors = new Float32Array(ffCount * 3);
    const ffSeeds = new Float32Array(ffCount * 4);
    for (let i = 0; i < ffCount; i++) {
      const ang = rand() * Math.PI * 2;
      const rad = 1.1 + Math.pow(rand(), 0.72) * 15.5;
      ffAnchors[i * 3] = Math.cos(ang) * rad;
      ffAnchors[i * 3 + 1] = 0.38 + Math.pow(rand(), 1.25) * 5.4;
      ffAnchors[i * 3 + 2] = Math.sin(ang) * rad - 0.8;

      ffSeeds[i * 4] = rand();
      ffSeeds[i * 4 + 1] = 0.35 + rand() * 0.65;
      ffSeeds[i * 4 + 2] = 2.2 + rand() * 3.0;
      ffSeeds[i * 4 + 3] = rand();
    }

    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(ffAnchors, 3));
    ffGeo.setAttribute('aAnchor', new THREE.BufferAttribute(ffAnchors, 3));
    ffGeo.setAttribute('aSeed', new THREE.BufferAttribute(ffSeeds, 4));

    this.fireflyUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.dpr },
      uAudioLevel: { value: 0 },
      uAudioHigh: { value: 0 },
      uMusicPulse: { value: 0 },
      uBoost: { value: 0 },
      uMode: { value: this.isDepart ? 1.0 : 0.0 },
    };

    const ffMat = new THREE.ShaderMaterial({
      vertexShader: FIREFLY_VERTEX_SHADER,
      fragmentShader: FIREFLY_FRAGMENT_SHADER,
      uniforms: this.fireflyUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });

    this.fireflyPoints = new THREE.Points(ffGeo, ffMat);
    this.fireflyPoints.frustumCulled = false;
    this.scene.add(this.fireflyPoints);
    this._track(ffGeo, ffMat);

    // 240 Instanced 3D Curved Sakura Petals (180 sanctuary 360° + 60 sweeping foreground-bokeh wind ribbons!)
    const petalCount = 240;
    const basePetal = createCurvedSakuraPetalGeometry();
    const petalGeo = new THREE.InstancedBufferGeometry();
    petalGeo.index = basePetal.index;
    petalGeo.attributes.position = basePetal.attributes.position;
    petalGeo.attributes.normal = basePetal.attributes.normal;
    petalGeo.attributes.uv = basePetal.attributes.uv;
    petalGeo.instanceCount = petalCount;

    const pOrigins = new Float32Array(petalCount * 3);
    const pSeeds = new Float32Array(petalCount * 4);
    const pLayers = new Float32Array(petalCount);

    for (let i = 0; i < petalCount; i++) {
      const isRibbon = i >= 180;
      pLayers[i] = isRibbon ? 1.0 : 0.0;

      if (isRibbon) {
        // Dramatic sweeping wind ribbon petals flying across foreground bokeh depth & 360° pier
        pOrigins[i * 3] = -6.8 + rand() * 3.8;
        pOrigins[i * 3 + 1] = 1.6 + rand() * 3.4;
        pOrigins[i * 3 + 2] = -3.8 + rand() * 9.8;
        pSeeds[i * 4] = rand();
        pSeeds[i * 4 + 1] = 0.85 + rand() * 0.72;
        pSeeds[i * 4 + 2] = (this.isDepart ? 0.80 : 1.15) + rand() * 0.85;
        pSeeds[i * 4 + 3] = 1.1 + rand() * 1.6;
      } else {
        const ang = rand() * Math.PI * 2;
        const rad = 1.2 + rand() * 6.5;
        pOrigins[i * 3] = Math.cos(ang) * rad - 2.6;
        pOrigins[i * 3 + 1] = 2.4 + rand() * 4.2;
        pOrigins[i * 3 + 2] = Math.sin(ang) * rad - 0.8;
        pSeeds[i * 4] = rand();
        pSeeds[i * 4 + 1] = 0.65 + rand() * 0.65;
        pSeeds[i * 4 + 2] = (this.isDepart ? 0.62 : 0.88) + rand() * 0.68;
        pSeeds[i * 4 + 3] = 0.7 + rand() * 1.4;
      }
    }

    petalGeo.setAttribute('aOrigin', new THREE.InstancedBufferAttribute(pOrigins, 3));
    petalGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(pSeeds, 4));
    petalGeo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(pLayers, 1));

    this.petalUniforms = {
      uTime: { value: 0 },
      uWindGust: { value: 0 },
      uWindDir: { value: new THREE.Vector2(0.94, 0.34) },
      uWindPhase: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(0.16, 0.17, -0.97).normalize() },
      uPetalColorA: { value: new THREE.Color(this.isDepart ? '#bdd0ea' : '#f7bfd0') },
      uPetalColorB: { value: new THREE.Color(this.isDepart ? '#e4ecf8' : '#ffeef4') },
    };

    const petalMat = new THREE.ShaderMaterial({
      vertexShader: PETAL_VERTEX_SHADER,
      fragmentShader: PETAL_FRAGMENT_SHADER,
      uniforms: this.petalUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.petalMesh = new THREE.Mesh(petalGeo, petalMat);
    this.petalMesh.frustumCulled = false;
    this.scene.add(this.petalMesh);
    this._track(basePetal, petalGeo, petalMat);

    // 1150 GPU-Animated 3D Romantic Winter Snowflakes encircling all 360° (lush multi-depth snowfall)
    const snowCount = 1150;
    const snowAnchors = new Float32Array(snowCount * 3);
    const snowSeeds = new Float32Array(snowCount * 4);
    for (let i = 0; i < snowCount; i++) {
      const ang = rand() * Math.PI * 2;
      // Concentrate 45% around pier & foreground/midground, 55% across the deeper 360° sea
      const isNear = i < Math.floor(snowCount * 0.45);
      const rad = isNear
        ? 0.9 + Math.pow(rand(), 0.72) * 7.8
        : 8.2 + Math.pow(rand(), 0.85) * 10.8;
      snowAnchors[i * 3] = Math.cos(ang) * rad;
      snowAnchors[i * 3 + 1] = rand() * 10.0; // [0 .. 10]
      snowAnchors[i * 3 + 2] = Math.sin(ang) * rad;

      snowSeeds[i * 4] = rand(); // phase
      snowSeeds[i * 4 + 1] = 0.52 + rand() * 0.53; // vy: 0.52..1.05 graceful winter fall
      snowSeeds[i * 4 + 2] = 2.0 + Math.pow(rand(), 1.35) * 4.4; // crisp fine + fluffy bokeh flakes
      snowSeeds[i * 4 + 3] = rand(); // warm lantern kiss / silver variation
    }

    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowAnchors, 3));
    snowGeo.setAttribute('aAnchor', new THREE.BufferAttribute(snowAnchors, 3));
    snowGeo.setAttribute('aSeed', new THREE.BufferAttribute(snowSeeds, 4));

    this.snowUniforms = {
      uTime: { value: 0 },
      uPixelRatio: { value: this.dpr },
      uWindStrength: { value: this.windGustStrength },
      uWindDir: { value: new THREE.Vector2(this.windDirX, this.windDirZ) },
      uMode: { value: this.isDepart ? 1.0 : 0.0 },
      uClimaxGlow: { value: this.climaxGlow },
    };

    const snowMat = new THREE.ShaderMaterial({
      vertexShader: SNOW_VERTEX_SHADER,
      fragmentShader: SNOW_FRAGMENT_SHADER,
      uniforms: this.snowUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });

    this.snowPoints = new THREE.Points(snowGeo, snowMat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.renderOrder = 4;
    this.scene.add(this.snowPoints);
    this._track(snowGeo, snowMat);

    // Pooled 160-Particle Zero-GC Burst Sparks (supports memoir surges, ripples, meteors & dissolve!)
    const burstCap = 160;
    this._burstCap = burstCap;
    this._burstPtr = 0;
    this._burstPos = new Float32Array(burstCap * 3);
    this._burstVel = new Float32Array(burstCap * 3);
    this._burstSize = new Float32Array(burstCap);
    this._burstCol = new Float32Array(burstCap * 3);
    this._burstAlpha = new Float32Array(burstCap);
    this._burstAge = new Float32Array(burstCap);
    this._burstMaxAge = new Float32Array(burstCap);
    this._burstGravity = new Float32Array(burstCap);
    this._burstAge.fill(99);
    this._burstMaxAge.fill(1);

    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(this._burstPos, 3));
    burstGeo.setAttribute('aSize', new THREE.BufferAttribute(this._burstSize, 1));
    burstGeo.setAttribute('aColor', new THREE.BufferAttribute(this._burstCol, 3));
    burstGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this._burstAlpha, 1));

    this.burstUniforms = { uPixelRatio: { value: this.dpr } };
    const burstMat = new THREE.ShaderMaterial({
      vertexShader: BURST_VERTEX_SHADER,
      fragmentShader: BURST_FRAGMENT_SHADER,
      uniforms: this.burstUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    this.burstPoints = new THREE.Points(burstGeo, burstMat);
    this.burstPoints.frustumCulled = false;
    this.scene.add(this.burstPoints);
    this._track(burstGeo, burstMat);

    // Zero-GC 72-Node Camera-Facing Glowing 3D Light-Ribbon
    this.ribbon = new GlowingLightRibbon({
      maxNodes: 72,
      width: 0.075,
      colorCore: new THREE.Color(this.isDepart ? '#DCEBFF' : '#FFE29A'),
      colorEdge: new THREE.Color(this.isDepart ? '#7DA8E0' : '#FF9638'),
    });
    this.scene.add(this.ribbon.mesh);
    this._track(this.ribbon);
  }

  // -------------------------------------------------------------------------
  // 10B. 6-Slot GPU-Efficient 3D Shooting Star / Meteor Cascade System (360°)
  // -------------------------------------------------------------------------

  _initMeteorSystem() {
    this.meteorGroup = new THREE.Group();
    this.scene.add(this.meteorGroup);

    const streakGeo = createMeteorStreakGeometry();
    const headGeo = new THREE.PlaneGeometry(1.55, 1.55);
    this._track(streakGeo, headGeo);

    const headColor = this.isDepart
      ? new THREE.Color(1.45, 1.65, 1.98)
      : new THREE.Color(1.75, 1.52, 1.12);
    const tailColor = this.isDepart
      ? new THREE.Color(0.65, 0.85, 1.25)
      : new THREE.Color(0.76, 0.88, 1.35);

    const METEOR_SLOTS = 6;
    for (let i = 0; i < METEOR_SLOTS; i++) {
      const slotGroup = new THREE.Group();
      slotGroup.visible = false;

      const streakUniforms = {
        uHeadColor: { value: headColor.clone() },
        uTailColor: { value: tailColor.clone() },
        uOpacity: { value: 0 },
      };
      const streakMat = new THREE.ShaderMaterial({
        vertexShader: METEOR_STREAK_VERTEX_SHADER,
        fragmentShader: METEOR_STREAK_FRAGMENT_SHADER,
        uniforms: streakUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const streakMesh = new THREE.Mesh(streakGeo, streakMat);
      streakMesh.frustumCulled = false;
      streakMesh.renderOrder = -3;
      slotGroup.add(streakMesh);

      const headUniforms = {
        uColor: { value: headColor.clone() },
        uOpacity: { value: 0 },
      };
      const headMat = new THREE.ShaderMaterial({
        vertexShader: METEOR_HEAD_VERTEX_SHADER,
        fragmentShader: METEOR_HEAD_FRAGMENT_SHADER,
        uniforms: headUniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        fog: false,
        toneMapped: false,
      });
      const headMesh = new THREE.Mesh(headGeo, headMat);
      headMesh.frustumCulled = false;
      headMesh.renderOrder = -2;
      slotGroup.add(headMesh);

      this.meteorGroup.add(slotGroup);
      this._track(streakMat, headMat);

      this._meteors.push({
        group: slotGroup,
        streakMesh,
        headMesh,
        streakUniforms,
        headUniforms,
        active: false,
        delay: 0,
        age: 0,
        duration: 1.15,
        tailLength: 9.5,
        start: new THREE.Vector3(),
        dir: new THREE.Vector3(1, -0.3, 0),
        speed: 36,
        sparkFired: false,
      });
    }
  }

  _triggerMeteor({ azimuth = null, delay = 0, speed = null, length = null, elevation = null } = {}) {
    if (!this._meteors.length) return;
    const m = this._meteors[this._nextMeteorSlot];
    this._nextMeteorSlot = (this._nextMeteorSlot + 1) % this._meteors.length;

    // Pick a sky azimuth aligned gently with current 360° camera view (or passed angle)
    const camLookAz = this.orbitAzimuth + this._climaxOrbitAngle;
    const az = typeof azimuth === 'number'
      ? azimuth
      : camLookAz + (Math.random() - 0.5) * 1.45;
    const dist = 72 + Math.random() * 14;
    const elev = typeof elevation === 'number' ? elevation : 0.30 + Math.random() * 0.34;
    const cosE = Math.cos(elev);

    // Center point on 360° celestial dome
    const cx = -Math.sin(az) * cosE * dist;
    const cy = Math.sin(elev) * dist;
    const cz = -Math.cos(az) * cosE * dist;

    // Tangent direction sweeping diagonally downward across the dome
    const tangX = Math.cos(az);
    const tangZ = -Math.sin(az);
    const sweepSign = Math.random() > 0.28 ? 1 : -1;
    m.dir
      .set(tangX * sweepSign, -(0.28 + Math.random() * 0.22), tangZ * sweepSign)
      .normalize();

    m.speed = speed || (34 + Math.random() * 16);
    m.duration = 0.88 + Math.random() * 0.45;
    m.tailLength = length || (8.5 + Math.random() * 5.2);
    m.start.set(cx, cy, cz).addScaledVector(m.dir, -m.speed * m.duration * 0.48);

    m.active = true;
    m.delay = Math.max(0, delay);
    m.age = 0;
    m.sparkFired = false;
    m.group.visible = delay <= 0;
  }

  _triggerMeteorCascade(count = 4) {
    const n = clamp(count, 1, this._meteors.length);
    const camLookAz = this.orbitAzimuth + this._climaxOrbitAngle;
    const baseAz = camLookAz + (Math.random() - 0.5) * 0.4;
    for (let i = 0; i < n; i++) {
      this._triggerMeteor({
        azimuth: baseAz + (i - (n - 1) * 0.5) * 0.26,
        elevation: 0.32 + (i % 3) * 0.11 + Math.random() * 0.05,
        delay: i * 0.19,
        speed: 38 + i * 3.5,
        length: 10.5 + (i % 2) * 3.2,
      });
    }
  }

  _updateMeteors(dt) {
    if (!this._meteors.length) return;

    // Perpetual shooting star cadence: graceful 2-meteor pairs every ~7-9s on Melody; serene single stars on Depart
    this._autoMeteorTimer -= dt;
    if (this._autoMeteorTimer <= 0) {
      if (this.isDepart) {
        this._autoMeteorTimer = 8.5 + Math.random() * 2.8;
        if (this.skyAltitude < 0.78) {
          this._triggerMeteor();
        }
      } else {
        this._autoMeteorTimer = 7.0 + Math.random() * 2.0;
        if (Math.random() < 0.72) {
          this._triggerMeteorCascade(2);
        } else {
          this._triggerMeteor();
        }
      }
    }

    const xAxis = _v1.set(1, 0, 0);

    for (let i = 0; i < this._meteors.length; i++) {
      const m = this._meteors[i];
      if (!m.active) continue;

      if (m.delay > 0) {
        m.delay -= dt;
        if (m.delay <= 0) m.group.visible = true;
        continue;
      }

      m.age += dt;
      const p = m.age / m.duration;
      if (p >= 1.0) {
        m.active = false;
        m.group.visible = false;
        m.streakUniforms.uOpacity.value = 0;
        m.headUniforms.uOpacity.value = 0;
        continue;
      }

      // Current head & tail positions along 3D trajectory
      const headDist = m.speed * m.age;
      const curTailLen = m.tailLength * smoothstep(0.0, 0.22, p);
      _v2.copy(m.start).addScaledVector(m.dir, headDist); // head
      _v3.copy(_v2).addScaledVector(m.dir, -curTailLen); // tail

      m.streakMesh.position.copy(_v3);
      _quat.setFromUnitVectors(xAxis, m.dir);
      m.streakMesh.quaternion.copy(_quat);
      m.streakMesh.scale.set(Math.max(0.01, curTailLen), 1.0, 1.0);

      m.headMesh.position.copy(_v2);
      m.headMesh.quaternion.copy(this.camera.quaternion);

      const env = Math.sin(p * Math.PI);
      const visScale = this.isDepart ? 0.72 : 1.0;
      m.streakUniforms.uOpacity.value = env * 0.94 * visScale;
      m.headUniforms.uOpacity.value = Math.pow(env, 0.8) * 0.98 * visScale;

      // Subtle trailing spark burst halfway across bright meteor arcs
      if (!m.sparkFired && p > 0.38) {
        m.sparkFired = true;
        _v4.copy(_v2).multiplyScalar(0.18);
        _v4.y = Math.max(3.6, _v4.y);
        this._emitBurstSparks(_v4, 6, {
          color: this.isDepart ? _colE.set('#C8E4FF') : _colE.set('#FFE6B0'),
          speed: 0.75,
          upward: -0.25,
          gravity: -0.18,
          life: 1.15,
          size: 3.0,
        });
      }
    }
  }

  _triggerWindGust(strength = 1.0, holdSec = 2.6) {
    this.windGustTarget = Math.max(this.windGustTarget, clamp(strength, 0.35, 1.38));
    this._windGustHoldTimer = Math.max(this._windGustHoldTimer, holdSec);
  }

  _emitBurstSparks(origin, count, { color, speed = 1.2, upward = 1.1, gravity = -0.35, life = 1.8, size = 3.8 } = {}) {
    const col = color || (this.isDepart ? _colD.set('#C4DCFF') : _colD.set('#FFC864'));
    for (let i = 0; i < count; i++) {
      const idx = this._burstPtr;
      this._burstPtr = (this._burstPtr + 1) % this._burstCap;

      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      this._burstPos[idx * 3] = origin.x + (Math.random() - 0.5) * 0.16;
      this._burstPos[idx * 3 + 1] = origin.y + (Math.random() - 0.5) * 0.12;
      this._burstPos[idx * 3 + 2] = origin.z + (Math.random() - 0.5) * 0.16;

      this._burstVel[idx * 3] = Math.cos(a) * spd;
      this._burstVel[idx * 3 + 1] = upward * (0.45 + Math.random() * 0.9);
      this._burstVel[idx * 3 + 2] = Math.sin(a) * spd;

      this._burstCol[idx * 3] = col.r * (0.85 + Math.random() * 0.3);
      this._burstCol[idx * 3 + 1] = col.g * (0.85 + Math.random() * 0.3);
      this._burstCol[idx * 3 + 2] = col.b * (0.85 + Math.random() * 0.3);

      this._burstSize[idx] = size * (0.65 + Math.random() * 0.7);
      this._burstAge[idx] = 0;
      this._burstMaxAge[idx] = life * (0.72 + Math.random() * 0.56);
      this._burstGravity[idx] = gravity;
      this._burstAlpha[idx] = 1.0;
    }
  }

  // -------------------------------------------------------------------------
  // 11. 3D Star-Bell Toy (melody mode)
  // -------------------------------------------------------------------------

  _initStarBellToy() {
    this.starBellGroup = new THREE.Group();
    this.starBellGroup.visible = false;
    this.scene.add(this.starBellGroup);

    const shellGeo = new THREE.IcosahedronGeometry(0.115, 2);
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#fff0d0',
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.50,
      envMapIntensity: 1.6,
    });
    this.starBellGroup.add(new THREE.Mesh(shellGeo, shellMat));

    const coreGeo = new THREE.OctahedronGeometry(0.068, 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.95, 1.38, 0.52),
      toneMapped: false,
    });
    this.starBellCore = new THREE.Mesh(coreGeo, coreMat);
    this.starBellGroup.add(this.starBellCore);

    const ringGeo = new THREE.TorusGeometry(0.118, 0.012, 8, 24);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#dfb363',
      roughness: 0.25,
      metalness: 0.9,
      envMapIntensity: 1.3,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = Math.PI * 0.42;
    this.starBellGroup.add(ringMesh);

    this._track(shellGeo, shellMat, coreGeo, coreMat, ringGeo, ringMat);

    this.bellRibbon = new GlowingLightRibbon({
      maxNodes: 36,
      width: 0.052,
      colorCore: new THREE.Color('#FFEAAC'),
      colorEdge: new THREE.Color('#FF9638'),
    });
    this.scene.add(this.bellRibbon.mesh);
    this._track(this.bellRibbon);
  }

  // -------------------------------------------------------------------------
  // Public API — Lifecycle & Kitten Attachment
  // -------------------------------------------------------------------------

  attachKittens(kittensCtrl) {
    if (!kittensCtrl || !kittensCtrl.group) return;
    if (this.kittens && this.kittens.group && this.kittens.group.parent === this.scene) {
      this.scene.remove(this.kittens.group);
    }
    this.kittens = kittensCtrl;
    this.kittens.group.position.set(0, 0.52, 0.12);
    this.scene.add(this.kittens.group);
    this.kittens.group.updateMatrixWorld(true);
    this._updateAtmosphere(0);
  }

  start({ onFrame, onLost, onError } = {}) {
    if (this.running || this.disposed) return;
    let firstFrame = true;
    const fail = (error) => {
      this.running = false;
      if (onError) onError(error);
      else throw error;
    };
    const tick = (now) => {
      if (!this.running || this.disposed || this._contextLost) return;
      if (!document.hidden) {
        try {
          const elapsed = firstFrame ? 0 : Math.max(0, (now - this._lastFrameMs) / 1000);
          // Bound physics integration separately from visible-time choreography.
          const dt = clamp(elapsed || 0.016, 0.001, 0.05);
          this._step(dt, elapsed);
          this.composer.render(dt);
          if (firstFrame && !this.renderer.getContext().isContextLost()) {
            firstFrame = false;
            onFrame?.();
            now = performance.now();
          }
        } catch (error) {
          fail(error);
          return;
        }
      }
      this._lastFrameMs = now;
      this._rafId = requestAnimationFrame(tick);
    };

    this._onContextLost = (event) => {
      event.preventDefault();
      this._contextLost = true;
      cancelAnimationFrame(this._rafId);
      onLost?.();
    };
    this._onContextRestored = () => {
      if (!this._contextLost || !this.running || this.disposed) return;
      try {
        this._bakeEnvironment();
        this._contextLost = false;
        this.resize();
        firstFrame = true;
        this._rafId = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    };
    this.canvas.addEventListener('webglcontextlost', this._onContextLost);
    this.canvas.addEventListener('webglcontextrestored', this._onContextRestored);
    this.running = true;
    this._rafId = requestAnimationFrame(tick);
    if (this.renderer.getContext().isContextLost()) {
      this._contextLost = true;
      onLost?.();
    }
  }

  resize() {
    if (this.disposed || this._contextLost) return;
    const w = Math.max(
      1,
      this.canvas.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 1280),
    );
    const h = Math.max(
      1,
      this.canvas.clientHeight || (typeof window !== 'undefined' ? window.innerHeight : 720),
    );
    this._viewportW = w;
    this._viewportH = h;
    this.dpr = this._pixelRatio(w, h);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }

    if (this.starUniforms) this.starUniforms.uPixelRatio.value = this.dpr;
    if (this.fireflyUniforms) this.fireflyUniforms.uPixelRatio.value = this.dpr;
    if (this.snowUniforms) this.snowUniforms.uPixelRatio.value = this.dpr;
    if (this.burstUniforms) this.burstUniforms.uPixelRatio.value = this.dpr;
    if (this.distantLanternUniforms) this.distantLanternUniforms.uPixelRatio.value = this.dpr;
  }

  renderNow() {
    if (this.disposed) return;
    this.composer.render();
  }

  captureFrameDataURL() {
    if (this.disposed) return '';
    this.composer.render();
    return this.renderer.domElement.toDataURL('image/png');
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.running = false;
    if (this._rafId) cancelAnimationFrame(this._rafId);
    this.canvas.removeEventListener('webglcontextlost', this._onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onContextRestored);
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this._onResize);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }

    if (this.kittens && typeof this.kittens.dispose === 'function') {
      this.kittens.dispose();
    }

    for (const item of this._disposables) {
      if (item && typeof item.dispose === 'function') {
        item.dispose();
      }
    }
    this._disposables.length = 0;

    if (this.envRT) this.envRT.dispose();
    if (this.bloomPass) this.bloomPass.dispose();
    if (this.outputPass) this.outputPass.dispose();
    if (this.composer) this.composer.dispose();
    if (this.renderer) this.renderer.dispose();
  }

  // -------------------------------------------------------------------------
  // Public API — Raycasting, 360° Orbit & Zoom, Moon Drag & Sky Control
  // -------------------------------------------------------------------------

  raycast(clientX, clientY) {
    this.camera.updateMatrixWorld();
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(rect.width, 1);
    const h = Math.max(rect.height, 1);
    _ndc.set(((clientX - rect.left) / w) * 2 - 1, -(((clientY - rect.top) / h) * 2 - 1));
    this._raycaster.setFromCamera(_ndc, this.camera);

    const buildMemoirHit = (hit) => {
      const recIdx = hit.object.userData.memoirIndex ?? 0;
      const slotIdx = hit.object.userData.memoirSlot ?? 0;
      this.memoir?.setHovered(slotIdx);
      return {
        type: 'memoir',
        index: recIdx,
        slot: slotIdx,
        point: hit.point.clone(),
        uv: hit.uv ? hit.uv.clone() : new THREE.Vector2(0.5, 0.5),
        item: hit.object.userData.memoirItem ? { ...hit.object.userData.memoirItem } : null,
      };
    };

    // 0. Focused Hero Memoir Card takes priority while Memoir Mode is open
    if (this.memoir && this.memoir.isActive()) {
      const fMesh = this.memoir.getFocusedMesh?.();
      if (fMesh && fMesh.visible) {
        fMesh.updateMatrixWorld(true);
        const heroHits = this._raycaster.intersectObject(fMesh, false);
        if (heroHits.length > 0) {
          return buildMemoirHit(heroHits[0]);
        }
      }
    }

    // 1. Kittens (left / right)
    if (this.kittens && this.kittens.hitMeshes) {
      const leftMeshes = this._normalizeMeshList(this.kittens.hitMeshes.left);
      const rightMeshes = this._normalizeMeshList(this.kittens.hitMeshes.right);
      let bestHit = null;
      let bestType = null;

      if (leftMeshes.length > 0) {
        const hitsL = this._raycaster.intersectObjects(leftMeshes, true);
        if (hitsL.length > 0) {
          bestHit = hitsL[0];
          bestType = 'cat-left';
        }
      }
      if (rightMeshes.length > 0) {
        const hitsR = this._raycaster.intersectObjects(rightMeshes, true);
        if (hitsR.length > 0 && (!bestHit || hitsR[0].distance < bestHit.distance)) {
          bestHit = hitsR[0];
          bestType = 'cat-right';
        }
      }
      if (bestHit) {
        this.memoir?.setHovered(-1);
        return {
          type: bestType,
          point: bestHit.point.clone(),
          uv: bestHit.uv ? bestHit.uv.clone() : new THREE.Vector2(0.5, 0.5),
        };
      }
    }

    // 2. Draggable 3D Moon
    if (this.moonHitMesh) {
      this.moonGroup.updateMatrixWorld(true);
      const moonHits = this._raycaster.intersectObject(this.moonHitMesh, false);
      if (moonHits.length > 0) {
        this.memoir?.setHovered(-1);
        return {
          type: 'moon',
          point: moonHits[0].point.clone(),
          uv: moonHits[0].uv ? moonHits[0].uv.clone() : new THREE.Vector2(0.5, 0.5),
        };
      }
    }

    // 3. Any of the 30 Perpetual Rising 3D Real Chat-Memoir Cards around 360° (zero-GC visible filter!)
    if (this.memoir && this.memoir.hitMeshes.length > 0) {
      this.memoir.group.updateMatrixWorld(true);
      const visibleCards = this._rayVisibleCards;
      visibleCards.length = 0;
      const allHits = this.memoir.hitMeshes;
      for (let i = 0; i < allHits.length; i++) {
        const m = allHits[i];
        if (m.visible && (m.material?.uniforms?.uOpacity?.value ?? 1) > 0.18) {
          visibleCards.push(m);
        }
      }
      if (visibleCards.length > 0) {
        const memoirHits = this._raycaster.intersectObjects(visibleCards, false);
        if (memoirHits.length > 0) {
          return buildMemoirHit(memoirHits[0]);
        }
      }
    }

    this.memoir?.setHovered(-1);

    // 4. Full 360° Ocean Water Plane (y = 0)
    const waterHit = new THREE.Vector3();
    if (this._raycaster.ray.intersectPlane(this._waterPlane, waterHit)) {
      if (Math.hypot(waterHit.x, waterHit.z) < 104) {
        return {
          type: 'water',
          point: waterHit,
          uv: new THREE.Vector2((waterHit.x + 110) / 220, (waterHit.z + 110) / 220),
        };
      }
    }

    // 5. Sky Dome fallback
    const skyHit = new THREE.Vector3();
    if (!this._raycaster.ray.intersectSphere(_skySphere, skyHit)) {
      this._raycaster.ray.at(14, skyHit);
    } else {
      this._raycaster.ray.at(9.5, skyHit);
    }
    return {
      type: 'sky',
      point: skyHit,
      uv: new THREE.Vector2((_ndc.x + 1) * 0.5, (_ndc.y + 1) * 0.5),
    };
  }

  setPointerNDC(nx, ny) {
    this.pointerNDC.set(clamp(nx, -1, 1), clamp(ny, -1, 1));
  }

  setIntroHold(hold) {
    this._introHolding = Boolean(hold);
  }

  _interruptIntroOrbitIfNeeded() {
    if (!this._introOrbitActive) return;
    const introArc = easeInOutCubic(this.introProgress);
    const remainingAz = -(1.0 - introArc) * Math.PI * 2.0;
    this.orbitAzimuth += remainingAz;
    this.orbitTargetAzimuth = this.orbitAzimuth;
    this._introOrbitActive = false;
    this.introProgress = 1.0;
  }

  // True Unbounded 360° Spherical Orbit with Silky Inertia Coasting!
  orbitBy(deltaXNorm, deltaYNorm = 0) {
    this._interruptIntroOrbitIfNeeded();
    this._autoOrbitPauseTimer = 4.5;
    const dx = Number.isFinite(deltaXNorm) ? deltaXNorm : 0;
    const dy = Number.isFinite(deltaYNorm) ? deltaYNorm : 0;
    const azStep = -dx * Math.PI * 1.72;
    const polStep = -dy * 1.38;

    this.orbitTargetAzimuth += azStep;
    this.orbitTargetPolar = clamp(this.orbitTargetPolar + polStep, 0.22, 1.44);

    // Impart silky inertia velocity so dragging coasts smoothly to rest after release
    this.orbitVelAzimuth = clamp(lerp(this.orbitVelAzimuth, azStep * 15.0, 0.48), -5.2, 5.2);
    this.orbitVelPolar = clamp(lerp(this.orbitVelPolar, polStep * 10.5, 0.42), -2.4, 2.4);
  }

  // Smooth Spherical Orbit Zoom (orbitRadius in [3.6, 11.5])
  zoomBy(delta) {
    this._interruptIntroOrbitIfNeeded();
    this._autoOrbitPauseTimer = 4.5;
    if (!Number.isFinite(delta)) return this.orbitTargetRadius;
    const step = Math.abs(delta) > 8 ? clamp(delta * 0.0065, -1.8, 1.8) : clamp(delta, -2.5, 2.5);
    this.orbitTargetRadius = clamp(this.orbitTargetRadius + step, 3.6, 11.5);
    return this.orbitTargetRadius;
  }

  getOrbitState() {
    const introAz = this._introOrbitActive
      ? -(1.0 - easeInOutCubic(this.introProgress)) * Math.PI * 2.0
      : 0.0;
    return {
      azimuth: this.orbitAzimuth + introAz,
      polar: this.orbitPolar,
      radius: this.orbitRadius,
    };
  }

  // Backward-compatible unbounded wrapper (removes old 180° clamp!)
  setOrbitDelta(dx, dy) {
    this._interruptIntroOrbitIfNeeded();
    this._autoOrbitPauseTimer = 4.5;
    const safeDx = Number.isFinite(dx) ? dx : 0;
    const safeDy = Number.isFinite(dy) ? dy : 0;
    this.orbitTargetAzimuth += safeDx * 2.2;
    this.orbitTargetPolar = clamp(this.orbitTargetPolar - safeDy * 1.45, 0.22, 1.44);
    this.orbitVelAzimuth = clamp(lerp(this.orbitVelAzimuth, safeDx * 14.0, 0.45), -4.5, 4.5);
    this.orbitVelPolar = clamp(lerp(this.orbitVelPolar, -safeDy * 9.5, 0.4), -2.0, 2.0);
  }

  _syncCelestialPhaseFromTargets(forceRising = false) {
    const normAlt = clamp(
      (this.targetSkyAltitude - this._celestialAltCenter) / this._celestialAltAmp,
      -1,
      1,
    );
    const asinAlt = Math.asin(normAlt);
    const altRising = forceRising || Math.cos(this._celestialAltPhase) >= 0;
    this._celestialAltPhase = altRising ? asinAlt : Math.PI - asinAlt;

    const normAz = clamp(this.targetMoonAzimuth / this._celestialAzAmp, -1, 1);
    const asinAz = Math.asin(normAz);
    const azIncreasing = forceRising || Math.cos(this._celestialAzPhase) >= 0;
    this._celestialAzPhase = azIncreasing ? asinAz : Math.PI - asinAz;
  }

  _pauseCelestialFlow(seconds = 4.5) {
    if (!this.running && this.elapsed === 0) {
      this.skyAltitude = this.targetSkyAltitude;
      this.moonAzimuth = this.targetMoonAzimuth;
      this._syncCelestialPhaseFromTargets(true);
      return;
    }
    this._celestialPauseTimer = Math.max(this._celestialPauseTimer, seconds);
    this._celestialNeedsSync = true;
  }

  setMoonDrag(clientX, clientY) {
    this.isMoonDragging = true;
    const rect = this.canvas.getBoundingClientRect();
    const nx = clamp(((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1, -1, 1);
    const ny = clamp(1 - (clientY - rect.top) / Math.max(rect.height, 1), 0, 1);

    this.targetSkyAltitude = clamp((ny - 0.36) / 0.52, 0.0, 1.0);
    this.targetMoonAzimuth = clamp(nx * 0.42, -0.44, 0.44);
    this._pauseCelestialFlow(4.5);
  }

  endMoonDrag() {
    if (this.isMoonDragging) {
      this._pauseCelestialFlow(4.5);
    }
    this.isMoonDragging = false;
  }

  setSkyAltitude(altitude) {
    if (typeof altitude === 'number' && Number.isFinite(altitude)) {
      this.targetSkyAltitude = clamp(altitude, 0, 1);
      this._pauseCelestialFlow(4.5);
    }
    return this.getSkyState();
  }

  cycleSkyPreset() {
    const presets = this.isDepart ? DEPART_PRESETS : MELODY_PRESETS;
    const current = this.getSkyState();
    const idx = presets.findIndex((p) => p.key === current.key);
    this._presetIdx = ((idx >= 0 ? idx : this._presetIdx) + 1) % presets.length;
    const next = presets[this._presetIdx];
    this.targetSkyAltitude = next.altitude;
    this._pauseCelestialFlow(4.5);
    return this.getSkyState();
  }

  setSkyPreset(keyOrAltitude) {
    if (typeof keyOrAltitude === 'number' && Number.isFinite(keyOrAltitude)) {
      this.targetSkyAltitude = clamp(keyOrAltitude, 0, 1);
      this._pauseCelestialFlow(4.5);
      return this.getSkyState();
    }
    const presets = this.isDepart ? DEPART_PRESETS : MELODY_PRESETS;
    const found = presets.find((p) => p.key === keyOrAltitude);
    if (found) {
      this.targetSkyAltitude = found.altitude;
      this._pauseCelestialFlow(4.5);
    } else if (keyOrAltitude === 'dawn' && !this.isDepart) {
      this.targetSkyAltitude = 0.92;
      this._pauseCelestialFlow(4.5);
    }
    return this.getSkyState();
  }

  getSkyState() {
    const alt = clamp(this.skyAltitude, 0, 1);
    const elevationDeg = Math.round(lerp(8, 78, alt));
    if (this.isDepart) {
      if (alt < 0.36) return { altitude: alt, elevationDeg, key: 'bluehour', label: 'BLUE HOUR' };
      if (alt < 0.72) return { altitude: alt, elevationDeg, key: 'tide', label: 'RECEDING TIDE' };
      return { altitude: alt, elevationDeg, key: 'dawn', label: 'DAWN' };
    }
    if (alt < 0.24) return { altitude: alt, elevationDeg, key: 'dusk', label: 'DUSK' };
    if (alt < 0.70) return { altitude: alt, elevationDeg, key: 'midnight', label: 'MIDNIGHT' };
    return { altitude: alt, elevationDeg, key: 'aurora', label: 'AURORA' };
  }

  // -------------------------------------------------------------------------
  // Public API — Water Ripples, Light-Ribbon, Lanterns, Boats, Toys & Finales
  // -------------------------------------------------------------------------

  spawnWaterRipple(worldPos, strength = 1) {
    if (!worldPos) return;
    const slot = this.ripples[this._nextRippleSlot];
    this._nextRippleSlot = (this._nextRippleSlot + 1) % this.ripples.length;
    slot.set(worldPos.x, worldPos.z, this.elapsed, clamp(strength, 0.15, 1.6));

    _v4.set(worldPos.x, 0.08, worldPos.z);
    this._emitBurstSparks(_v4, 4, {
      color: this.isDepart ? _colE.set('#B8DAFF') : _colE.set('#8AE0FF'),
      speed: 0.42,
      upward: 0.62,
      gravity: -1.1,
      life: 0.85,
      size: 2.6,
    });
  }

  addRibbonPoint(worldPos) {
    if (this.ribbon) {
      this.ribbon.addPoint(worldPos);
    }
  }

  endRibbon() {
    if (this.ribbon) {
      this.ribbon.endStroke();
    }
  }

  launchWishLantern(tint = 'amber') {
    if (this.isDepart) {
      return this.launchFarewellBoat(tint === 'rose' ? 'dawn' : tint === 'ivory' ? 'silver' : 'mist');
    }
    if (!this._lanternStateAttr) return new THREE.Vector3(0, 1.3, 0.95);

    const slot = this._nextHeroSlot;
    this._nextHeroSlot = 36 + ((this._nextHeroSlot - 36 + 1) % 16);

    const tintCol = LANTERN_TINTS[tint] || LANTERN_TINTS.amber;
    const ox = (Math.random() - 0.5) * 0.42;
    const oy = 1.24;
    const oz = 0.94 + (Math.random() - 0.5) * 0.22;
    const phase = Math.random();

    this._lanternOriginAttr.setXYZ(slot, ox, oy, oz);
    this._lanternSeedAttr.setXYZW(slot, phase, 0.68, 0.48, 1.15);
    this._lanternTintAttr.setXYZ(slot, tintCol.r, tintCol.g, tintCol.b);
    this._lanternStateAttr.setXYZW(slot, 1.0, this.elapsed, 1.22, 1);

    this._lanternOriginAttr.needsUpdate = true;
    this._lanternSeedAttr.needsUpdate = true;
    this._lanternTintAttr.needsUpdate = true;
    this._lanternStateAttr.needsUpdate = true;

    const launchPos = new THREE.Vector3(ox, oy, oz);
    this._heroLanterns.push({
      ox,
      oy,
      oz,
      phase,
      launchTime: this.elapsed,
      tint: tintCol.clone(),
    });
    if (this._heroLanterns.length > 10) {
      this._heroLanterns.shift();
    }

    this._heroLightTargetPos.copy(launchPos);
    this._heroLightEnergy = 1.0;
    this.heroLanternLight.color.copy(tintCol);
    this.launchGlanceTimer = 3.2;

    this._emitBurstSparks(launchPos, 20, {
      color: tintCol,
      speed: 0.92,
      upward: 1.50,
      gravity: 0.12,
      life: 2.2,
      size: 4.1,
    });
    this.spawnWaterRipple(_v4.set(ox, 0, oz + 0.55), 0.9);
    this.kittens?.triggerNoteReaction?.(0.75, 'both');

    return launchPos;
  }

  launchFarewellBoat(tint = 'silver') {
    if (!this.isDepart) {
      return this.launchWishLantern(tint === 'dawn' ? 'rose' : 'amber');
    }
    if (!this._origamiBoats.length) return new THREE.Vector3(0, 0.05, 1.85);

    const poolLen = Math.max(1, this._origamiBoats.length - 8);
    const idx = this._nextBoatIdx;
    this._nextBoatIdx = 8 + ((this._nextBoatIdx - 8 + 1) % poolLen);
    const boat = this._origamiBoats[idx];
    const preset = BOAT_TINTS[tint] || BOAT_TINTS.silver;

    const laneSign = idx % 2 === 0 ? 1 : -1;
    boat.active = true;
    boat.ambient = false;
    boat.x = laneSign * (0.42 + Math.random() * 0.48);
    boat.z = 1.95 + (idx % 3) * 0.18;
    boat.vx = laneSign * (0.28 + Math.random() * 0.14);
    boat.vz = -(0.32 + Math.random() * 0.12);
    boat.age = 0;
    boat.maxAge = 34;
    boat.scale = 1.24;
    boat.wakeTimer = 0.35;
    boat.reflectColor.copy(preset.reflect);

    boat.paperUniforms.uPaperColor.value.copy(preset.paper);
    boat.paperUniforms.uEmberColor.value.copy(preset.ember);
    boat.emberMat.color.copy(preset.ember);
    boat.group.visible = true;
    boat.group.scale.setScalar(boat.scale);

    const launchPos = new THREE.Vector3(boat.x, 0.08, boat.z);
    this.spawnWaterRipple(launchPos, 1.0);
    this.releaseMemorySpark(launchPos);

    this._heroLightTargetPos.set(boat.x, 0.48, boat.z);
    this._heroLightEnergy = 0.80;
    this.heroLanternLight.color.copy(preset.reflect);
    this.kittens?.triggerWaveFarewell?.();

    return launchPos;
  }

  tossStarBell(onBounce) {
    if (this.isDepart || !this.starBellGroup) return;
    const bs = this._bellState;
    bs.active = true;
    bs.age = 0;
    bs.batCooldown = 0.35;
    bs.onBounce = typeof onBounce === 'function' ? onBounce : null;

    const fromSide = Math.random() > 0.5 ? 1 : -1;
    bs.pos.set(fromSide * 1.45, 1.68, 0.72);
    bs.vel.set(-fromSide * (1.25 + Math.random() * 0.45), 1.35, -0.35 + (Math.random() - 0.5) * 0.3);

    this.starBellGroup.visible = true;
    this.starBellGroup.position.copy(bs.pos);
    this.starBellGroup.scale.setScalar(1);
    this.bellRibbon?.clear();
    this._emitBurstSparks(bs.pos, 10, {
      color: _colE.set('#FFD87A'),
      speed: 0.9,
      upward: 0.8,
      gravity: -0.6,
      life: 1.2,
      size: 3.6,
    });
  }

  releaseMemorySpark(worldPos) {
    const origin = worldPos ? _v4.copy(worldPos) : _v4.set(0, 0.35, 1.55);
    this._emitBurstSparks(origin, 16, {
      color: _colE.set(this.isDepart ? '#D4E6FF' : '#FFD88E'),
      speed: 0.70,
      upward: 1.20,
      gravity: 0.14,
      life: 2.5,
      size: 3.8,
    });
    this._emitBurstSparks(origin, 8, {
      color: _colE.set(this.isDepart ? '#F2C8B8' : '#88DCFF'),
      speed: 0.45,
      upward: 1.60,
      gravity: 0.18,
      life: 2.8,
      size: 3.2,
    });
    if (origin.y < 0.65) {
      this.spawnWaterRipple(origin, 0.65);
    }
  }

  // Public wrappers for Cinema Director / Integrator triggers
  triggerWindGust(strength = 1.0, holdSec = 2.6) {
    this._triggerWindGust(strength, holdSec);
  }

  triggerShootingStar(count = 1) {
    const n = clamp(Math.round(Number(count) || 1), 1, this._meteors.length || 6);
    if (n <= 1) {
      this._triggerMeteor();
    } else {
      this._triggerMeteorCascade(n);
    }
  }

  // Upgraded Melody Festival Climax: 360° Crane Orbit + 120+ Spiral Lanterns + Sakura Storm + 4-Meteor Cascade + Heart-Arc Nuzzle!
  triggerFestivalClimax() {
    if (this.isDepart) {
      return this.triggerDepartDawnBloom();
    }
    this.climaxActive = true;
    this.climaxElapsed = 0;
    this._climaxOrbitAngle = 0;
    this._climaxMidMeteorFired = false;

    this.launchWishLantern('amber');
    this._triggerWindGust(1.32, 8.5);
    this._triggerMeteorCascade(4);
    this.kittens?.triggerNuzzle?.(10.5);
  }

  // Upgraded Depart Dawn Finale: V-Formation Fleet of 6 Glowing Origami Boats + Shimmering Wakes + Rising Silver-Gold Stardust Tide!
  triggerDepartDawnBloom() {
    this.dawnBloomActive = true;
    this.dawnBloomElapsed = 0;
    this._dawnStardustWave = 0;
    this.targetSkyAltitude = Math.max(this.targetSkyAltitude, 0.86);
    this._pauseCelestialFlow(4.5);

    const poolLen = Math.max(1, this._origamiBoats.length - 8);
    const tints = ['silver', 'dawn', 'mist', 'dawn', 'silver', 'mist'];
    // Graceful symmetric V-formation chevron gliding out on open water past the pier toward the rose-gold dawn sea!
    const vOffsets = [
      { x: -1.45, z: 2.35, vx: -0.14, vz: -0.44, scale: 1.22 },
      { x: 1.45, z: 2.35, vx: 0.14, vz: -0.44, scale: 1.22 },
      { x: -2.45, z: 2.95, vx: -0.20, vz: -0.40, scale: 1.16 },
      { x: 2.45, z: 2.95, vx: 0.20, vz: -0.40, scale: 1.16 },
      { x: -3.45, z: 3.55, vx: -0.26, vz: -0.36, scale: 1.10 },
      { x: 3.45, z: 3.55, vx: 0.26, vz: -0.36, scale: 1.10 },
    ];

    for (let i = 0; i < vOffsets.length; i++) {
      const slotIdx = 8 + ((this._nextBoatIdx - 8 + i) % poolLen);
      const b = this._origamiBoats[slotIdx];
      if (!b) continue;
      const cfg = vOffsets[i];
      const preset = BOAT_TINTS[tints[i % tints.length]];

      b.active = true;
      b.ambient = false;
      b.x = cfg.x;
      b.z = cfg.z;
      b.vx = cfg.vx;
      b.vz = cfg.vz;
      b.age = 0;
      b.maxAge = 38;
      b.scale = cfg.scale;
      b.wakeTimer = 0.25 + (i % 3) * 0.28;
      b.reflectColor.copy(preset.reflect);
      b.paperUniforms.uPaperColor.value.copy(preset.paper);
      b.paperUniforms.uEmberColor.value.copy(preset.ember);
      b.emberMat.color.copy(preset.ember);
      b.group.visible = true;
      b.group.scale.setScalar(b.scale);

      this.spawnWaterRipple(_v4.set(b.x, 0, b.z), 0.85);
    }
    this._nextBoatIdx = 8 + ((this._nextBoatIdx - 8 + vOffsets.length) % poolLen);

    // Rising silver-gold stardust tide + gentle dawn breeze + twin horizon shooting stars
    this._emitBurstSparks(_v4.set(0, 0.42, 1.55), 26, {
      color: _colE.set('#FFE4BE'),
      speed: 1.35,
      upward: 1.55,
      gravity: 0.14,
      life: 3.1,
      size: 4.0,
    });
    this._emitBurstSparks(_v4.set(0, 0.28, 2.25), 20, {
      color: _colE.set('#C8E2FF'),
      speed: 1.65,
      upward: 1.35,
      gravity: 0.16,
      life: 3.3,
      size: 3.5,
    });
    this._triggerWindGust(0.78, 5.2);
    this._triggerMeteorCascade(2);
    this.kittens?.triggerWaveFarewell?.();
  }

  // Pure Quiet Depart Ending (triggered when remaining memories reach 0)
  // Translucent ghost Luna fades away + all floating memories & thread vanish, leaving only Mochi alone on the pier
  triggerDepartCurtainCall() {
    if (!this.isDepart) return false;
    this.curtainCallActive = true;
    this.curtainCallElapsed = 0;
    this._curtainLunaSparkTimer = 0;

    this.clearMemoirFocus();
    this.memoir?.dissolveAll?.();

    // Gently fade translucent starlit Luna completely away into subtle stardust
    this.kittens?.triggerLunaFarewellFade?.();
    this._emitBurstSparks(_v4.set(0.62, 0.68, 0.12), 18, {
      color: _colE.set('#CBE4FF'),
      speed: 0.52,
      upward: 1.12,
      gravity: 0.08,
      life: 3.2,
      size: 3.0,
    });
    return true;
  }

  setDrawerFocus(isOpen) {
    this.targetDrawerFocus = isOpen ? 1.0 : 0.0;
  }

  // Duo-kitten affection interactions ('snuggle' | 'hug' | 'tailTouch' | 'kiss' | 'auto')
  triggerKittenInteraction(type = 'auto') {
    const chosen = this.kittens?.triggerInteraction?.(type) || null;
    if (chosen) {
      _v4.set(0, 1.18, 0.25);
      this._emitBurstSparks(_v4, this.isDepart ? 8 : 12, {
        color: _colE.set(
          this.isDepart ? '#D4E6FF' : (chosen === 'kiss' || chosen === 'hug' ? '#FFB8CC' : '#FFE09A'),
        ),
        speed: 0.48,
        upward: 0.92,
        gravity: 0.08,
        life: 1.9,
        size: 3.1,
      });
      if (!this.isDepart) {
        this._emitBurstSparks(_v4, 6, {
          color: _colE.set('#FFD68A'),
          speed: 0.36,
          upward: 1.12,
          gravity: 0.10,
          life: 2.1,
          size: 2.7,
        });
      }
    }
    return chosen;
  }

  getKittenInteractionState() {
    return this.kittens?.getInteractionState?.() || { active: false, type: null, progress: 0 };
  }

  // -------------------------------------------------------------------------
  // Public API — Perpetual 360° Real Chat-Memoir Torrent & Hero Focus Inspector
  // -------------------------------------------------------------------------

  toggleMemoir(active) {
    if (!this.memoir) return false;
    const isNowActive = this.memoir.toggle(active, this.orbitAzimuth);
    if (isNowActive) {
      this._triggerWindGust(0.55, 2.0);
      this.memoir.getHeroWorldPosition(_v4);
      this._emitBurstSparks(_v4, 14, {
        color: this.isDepart ? _colE.set('#CFE4FF') : _colE.set('#FFE09A'),
        speed: 0.72,
        upward: 0.65,
        gravity: 0.06,
        life: 1.8,
        size: 3.2,
      });
    }
    return isNowActive;
  }

  // Release Hero Focus smoothly back into the endless rising 360° torrent WITHOUT stopping the stream
  clearMemoirFocus() {
    if (!this.memoir) return false;
    return this.memoir.clearFocus ? this.memoir.clearFocus() : this.memoir.toggle(false, this.orbitAzimuth);
  }

  // True ONLY when a single chat card is open in Hero Focus (controls #memoir-bar & camera framing)
  isMemoirActive() {
    return !!(this.memoir && this.memoir.isActive());
  }

  focusMemoir(index, slotHint = -1) {
    if (!this.memoir) return null;
    const item = this.memoir.focus(index, { slotHint });
    if (!item) return null;
    this.memoir.getHeroWorldPosition(_v4);
    this._emitBurstSparks(_v4, 10, {
      color: this.isDepart ? _colE.set('#CFE4FF') : _colE.set('#FFE09A'),
      speed: 0.58,
      upward: 0.48,
      gravity: 0.05,
      life: 1.5,
      size: 2.9,
    });
    return item;
  }

  nextMemoir() {
    if (!this.memoir) return null;
    const item = this.memoir.next();
    if (!item) return null;
    this.memoir.getHeroWorldPosition(_v4);
    this._emitBurstSparks(_v4, 10, {
      color: this.isDepart ? _colE.set('#CFE4FF') : _colE.set('#FFE09A'),
      speed: 0.58,
      upward: 0.48,
      gravity: 0.05,
      life: 1.5,
      size: 2.9,
    });
    return item;
  }

  randomNextMemoir() {
    if (!this.memoir) return null;
    const item =
      typeof this.memoir.randomNext === 'function'
        ? this.memoir.randomNext()
        : this.memoir.next();
    if (!item) return null;
    this.memoir.getHeroWorldPosition(_v4);
    this._emitBurstSparks(_v4, 10, {
      color: this.isDepart ? _colE.set('#CFE4FF') : _colE.set('#FFE09A'),
      speed: 0.58,
      upward: 0.48,
      gravity: 0.05,
      life: 1.5,
      size: 2.9,
    });
    return item;
  }

  prevMemoir() {
    if (!this.memoir) return null;
    const item = this.memoir.prev();
    if (!item) return null;
    this.memoir.getHeroWorldPosition(_v4);
    this._emitBurstSparks(_v4, 10, {
      color: this.isDepart ? _colE.set('#CFE4FF') : _colE.set('#FFE09A'),
      speed: 0.58,
      upward: 0.48,
      gravity: 0.05,
      life: 1.5,
      size: 2.9,
    });
    return item;
  }

  // Unleash a surging 360° wave of real chat memories erupting from the ocean!
  // focusHero = true -> brings a newly surged card into Hero Focus;
  // focusHero = false -> erupts an extra wave cleanly into the sky WITHOUT popping up Hero Focus.
  surgeMemories(count = 8, focusHero = true) {
    if (!this.memoir) return null;
    const safeCount = clamp(Math.round(Number(count) || 8), 1, 28);
    const shouldFocus = focusHero !== false;
    const featuredItem = this.memoir.surge(safeCount, shouldFocus, this.orbitAzimuth);

    if (safeCount >= 5) {
      this._triggerWindGust(0.95, 3.4);
      this._triggerMeteorCascade(4);
    } else {
      // Gentle poetic breeze + 1 shooting star on smaller bursts (e.g. tapping open sky)
      this._triggerWindGust(0.46, 1.8);
      this._triggerMeteor();
    }

    if (shouldFocus) {
      this.memoir.getHeroWorldPosition(_v4);
      this._emitBurstSparks(_v4, 18, {
        color: this.isDepart ? _colE.set('#D2E8FF') : _colE.set('#FFE296'),
        speed: 0.92,
        upward: 0.95,
        gravity: 0.08,
        life: 2.2,
        size: 3.6,
      });
    }
    return featuredItem;
  }

  dissolveMemoir(index) {
    if (!this.memoir) return null;
    const res = this.memoir.dissolve(index);
    if (!res) return null;

    this.memoir.getHeroWorldPosition(_v4);
    this._emitBurstSparks(_v4, 28, {
      color: _colE.set(this.isDepart ? '#FFE0B4' : '#FFD478'),
      speed: 0.92,
      upward: 1.40,
      gravity: 0.16,
      life: 2.8,
      size: 3.9,
    });
    this._emitBurstSparks(_v4, 16, {
      color: _colE.set(this.isDepart ? '#C6E2FF' : '#96E4FF'),
      speed: 0.68,
      upward: 1.62,
      gravity: 0.18,
      life: 3.0,
      size: 3.2,
    });
    this.spawnWaterRipple(_v4.set(0, 0, 1.9), 0.72);
    this._triggerWindGust(0.68, 2.4);
    if (this.isDepart) {
      this.kittens?.triggerWaveFarewell?.();
    }
    return res;
  }

  dissolveAllMemoirs() {
    if (!this.memoir || typeof this.memoir.dissolveAll !== 'function') return null;
    return this.memoir.dissolveAll();
  }

  getMemoirItems() {
    return this.memoir ? this.memoir.getItems() : [];
  }

  getMemoirState() {
    if (!this.memoir) {
      return {
        active: false,
        heroFocused: false,
        torrentActive: false,
        focusedIndex: 0,
        count: 0,
        dissolvedCount: 0,
        remainingCount: 0,
        item: null,
        dissolved: false,
      };
    }
    if (typeof this.memoir.getState === 'function') {
      return this.memoir.getState();
    }
    const items = this.memoir.getItems();
    const idx = this.memoir.getFocusedIndex();
    const heroFocused = this.memoir.isActive();
    return {
      active: heroFocused,
      heroFocused,
      torrentActive: this.memoir.isTorrentActive ? this.memoir.isTorrentActive() : true,
      focusedIndex: idx,
      count: items.length,
      dissolvedCount: 0,
      remainingCount: items.length,
      item: items[idx] || null,
      dissolved: this.memoir.isDissolved(idx),
    };
  }

  // Real-time Multi-Band Audio-Reactive Living Cosmos
  setAudioBands({ rms = 0, bass = 0, mid = 0, high = 0 } = {}) {
    const r = clamp(Number.isFinite(rms) ? rms : 0, 0, 1);
    const b = clamp(Number.isFinite(bass) ? bass : r * 0.85, 0, 1);
    const m = clamp(Number.isFinite(mid) ? mid : r, 0, 1);
    const h = clamp(Number.isFinite(high) ? high : r * 0.75, 0, 1);
    this.targetAudioBands.rms = r;
    this.targetAudioBands.bass = b;
    this.targetAudioBands.mid = m;
    this.targetAudioBands.high = h;
    this.targetAudioLevel = r;
    this._lastExplicitBandsTime = this.elapsed;
  }

  setAudioLevel(amp01) {
    const a = clamp(Number.isFinite(amp01) ? amp01 : 0, 0, 1);
    this.targetAudioLevel = a;
    // If setAudioBands wasn't called recently, gracefully derive poetic harmonic bands from rms
    if (this.elapsed - this._lastExplicitBandsTime > 0.25) {
      const t = this.elapsed;
      this.targetAudioBands.rms = a;
      this.targetAudioBands.bass = clamp(a * (0.86 + 0.14 * Math.sin(t * 1.1)), 0, 1);
      this.targetAudioBands.mid = clamp(a * (0.94 + 0.10 * Math.cos(t * 1.7)), 0, 1);
      this.targetAudioBands.high = clamp(a * (0.78 + 0.22 * Math.sin(t * 2.9 + 0.8)), 0, 1);
    }
  }

  pulseMusic(pitchNorm = 0.5) {
    const p = clamp(Number.isFinite(pitchNorm) ? pitchNorm : 0.5, 0, 1);
    this.musicPulse = Math.min(1.25, this.musicPulse + 0.50 + p * 0.32);
    if (p > 0.82 && this._autoMeteorTimer < 3.6) {
      this._autoMeteorTimer = 5.5 + Math.random() * 2.5;
      this._triggerMeteor();
    }
  }

  projectToScreen(worldPos) {
    if (!worldPos) return { x: 0, y: 0, visible: false };
    _v1.copy(worldPos).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + (_v1.x * 0.5 + 0.5) * rect.width,
      y: rect.top + (-_v1.y * 0.5 + 0.5) * rect.height,
      visible: _v1.z >= -1 && _v1.z <= 1,
    };
  }

  // Zero-allocation 3D screen-space projection for the wooden pier edge beneath Mochi & Luna
  getKittenDockScreenPos() {
    const out = this._kittenDockScreenPos;
    if (this.disposed || !this.camera || !this.canvas) {
      out.visible = false;
      return out;
    }
    this._kittenDockProj.copy(this._kittenDockAnchor).project(this.camera);
    const w =
      this._viewportW ||
      this.canvas.clientWidth ||
      (typeof window !== 'undefined' ? window.innerWidth : 0);
    const h =
      this._viewportH ||
      this.canvas.clientHeight ||
      (typeof window !== 'undefined' ? window.innerHeight : 0);
    out.x = (this._kittenDockProj.x * 0.5 + 0.5) * w;
    out.y = (-this._kittenDockProj.y * 0.5 + 0.5) * h;
    out.visible = this._kittenDockProj.z >= -1 && this._kittenDockProj.z <= 1;
    return out;
  }

  // -------------------------------------------------------------------------
  // Main 60fps Cinema Simulation Step
  // -------------------------------------------------------------------------

  _step(dt, visibleDt = dt) {
    this.elapsed += dt;

    // 0. Brisk Poetic Celestial Time-Lapse Moon & Sky Flow (Melody & Depart)
    if (this.isMoonDragging) {
      this._celestialPauseTimer = 4.5;
      this._celestialNeedsSync = true;
    } else if (this._celestialPauseTimer > 0) {
      this._celestialPauseTimer = Math.max(0, this._celestialPauseTimer - dt);
      this._celestialNeedsSync = true;
    } else {
      if (this._celestialNeedsSync) {
        this._syncCelestialPhaseFromTargets(false);
        this._celestialNeedsSync = false;
      }
      const flowMul = this.reducedMotion ? 0.15 : 1.0;
      this._celestialAltPhase += dt * ((Math.PI * 2) / 28.0) * flowMul;
      this._celestialAzPhase += dt * ((Math.PI * 2) / 34.0) * flowMul;
      this.targetSkyAltitude =
        this._celestialAltCenter + this._celestialAltAmp * Math.sin(this._celestialAltPhase);
      this.targetMoonAzimuth = this._celestialAzAmp * Math.sin(this._celestialAzPhase);
    }

    // 1. Smooth sky, moon, pointer, and focus transitions
    this.skyAltitude = damp(this.skyAltitude, this.targetSkyAltitude, 3.6, dt);
    this.moonAzimuth = damp(this.moonAzimuth, this.targetMoonAzimuth, 5.2, dt);
    this.moonDragGlow = damp(this.moonDragGlow, this.isMoonDragging ? 1.0 : 0.0, 6.0, dt);
    this.smoothPointer.x = damp(this.smoothPointer.x, this.pointerNDC.x, 4.4, dt);
    this.smoothPointer.y = damp(this.smoothPointer.y, this.pointerNDC.y, 4.4, dt);
    this.drawerFocus = damp(this.drawerFocus, this.targetDrawerFocus, 3.4, dt);
    this.memoirFocus = damp(this.memoirFocus, this.isMemoirActive() ? 1.0 : 0.0, 3.8, dt);

    // 2. Silky Inertia-Damped Full 360° Spherical Orbit Coasting + Gentle Natural Ambient Drift
    if (this._autoOrbitPauseTimer > 0) {
      this._autoOrbitPauseTimer = Math.max(0, this._autoOrbitPauseTimer - visibleDt);
    } else if (!this._introOrbitActive && !this.reducedMotion && !this.isMoonDragging) {
      // Gentle living camera drift (~120s per 360° circle) so clicking through memories never feels static!
      this.orbitTargetAzimuth += dt * 0.052;
    }

    this.orbitTargetAzimuth += this.orbitVelAzimuth * dt;
    this.orbitTargetPolar = clamp(this.orbitTargetPolar + this.orbitVelPolar * dt, 0.22, 1.44);
    this.orbitVelAzimuth *= Math.exp(-4.6 * dt);
    this.orbitVelPolar *= Math.exp(-5.8 * dt);
    if (Math.abs(this.orbitVelAzimuth) < 0.0005) this.orbitVelAzimuth = 0;
    if (Math.abs(this.orbitVelPolar) < 0.0005) this.orbitVelPolar = 0;

    const orbitLambda = 7.2;
    const radiusLambda = 6.8;
    this.orbitAzimuth = damp(this.orbitAzimuth, this.orbitTargetAzimuth, orbitLambda, dt);
    this.orbitPolar = damp(this.orbitPolar, this.orbitTargetPolar, orbitLambda, dt);
    this.orbitRadius = damp(this.orbitRadius, this.orbitTargetRadius, radiusLambda, dt);

    // 3. Multi-Band Poetic Audio Smoothing
    this.audioLevel = damp(this.audioLevel, this.targetAudioLevel, 7.2, dt);
    this.audioBands.rms = damp(this.audioBands.rms, this.targetAudioBands.rms, 6.5, dt);
    this.audioBands.bass = damp(this.audioBands.bass, this.targetAudioBands.bass, 4.2, dt);
    this.audioBands.mid = damp(this.audioBands.mid, this.targetAudioBands.mid, 5.8, dt);
    this.audioBands.high = damp(this.audioBands.high, this.targetAudioBands.high, 8.2, dt);
    this.musicPulse = Math.max(0, this.musicPulse - dt * 2.1);

    if (this.launchGlanceTimer > 0) {
      this.launchGlanceTimer = Math.max(0, this.launchGlanceTimer - dt);
    }

    if (this.introProgress < 1.0 && !this._introHolding) {
      this.introProgress = Math.min(1.0, this.introProgress + visibleDt / this.introDuration);
      if (this.introProgress >= 1.0) {
        this._introOrbitActive = false;
      }
    }

    // 4. Sweeping Sakura Wind Gust Cycle (gentle perpetual festival breeze + organic ~7-9.5s gusts)
    const windBase = this.isDepart
      ? 0.12 + 0.05 * Math.sin(this.elapsed * 0.36)
      : 0.24 + 0.08 * Math.sin(this.elapsed * 0.42);
    this._nextAutoGustTimer -= dt;
    if (this._nextAutoGustTimer <= 0 && !this.reducedMotion) {
      this._nextAutoGustTimer = 7.0 + Math.random() * 2.5;
      this._triggerWindGust(0.72 + Math.random() * 0.36, 2.4 + Math.random() * 1.1);
    }
    if (this._windGustHoldTimer > 0) {
      this._windGustHoldTimer = Math.max(0, this._windGustHoldTimer - dt);
    } else {
      this.windGustTarget = damp(this.windGustTarget, windBase, 1.35, dt);
    }
    const gustRiseLambda = this.windGustTarget > this.windGustStrength ? 2.4 : 1.25;
    this.windGustStrength = damp(this.windGustStrength, this.windGustTarget, gustRiseLambda, dt);
    this._windPhaseAccum += dt * (1.0 + this.windGustStrength * 1.65);

    const windAngle = 0.34 + Math.sin(this.elapsed * 0.12) * 0.24;
    this.windDirX = Math.cos(windAngle);
    this.windDirZ = Math.sin(windAngle);

    // 5. Melody Perpetual Lantern Festival Atmosphere (climaxGlow ~0.44..0.54 forever; user camera stays 100% free!)
    const audioFestivalBreath = clamp(this.audioBands.bass * 0.55 + this.audioBands.mid * 0.45, 0, 1);
    const perpetualFestivalGlow = this.isDepart
      ? 0.0
      : 0.44 + (0.5 + 0.5 * Math.sin(this.elapsed * 0.55)) * 0.035 + audioFestivalBreath * 0.065;

    if (this.climaxActive) {
      this.climaxElapsed += dt;
      const p = clamp(this.climaxElapsed / this.climaxDuration, 0, 1);
      const env = smoothstep(0.0, 0.14, p) * (1.0 - smoothstep(0.78, 1.0, p));
      this.climaxGlow = damp(this.climaxGlow, Math.max(perpetualFestivalGlow, env * 0.90), 3.5, dt);
      this._climaxCameraBoost = damp(this._climaxCameraBoost, env, 3.2, dt);
      this._climaxOrbitAngle = easeInOutCubic(p) * Math.PI * 2.0;

      if (!this._climaxMidMeteorFired && p > 0.42) {
        this._climaxMidMeteorFired = true;
        this._triggerMeteorCascade(3);
      }

      if (this.lanternUniforms) {
        this.lanternUniforms.uClimaxProgress.value = p;
      }
      if (this.climaxElapsed >= this.climaxDuration) {
        this.climaxActive = false;
        this.climaxElapsed = 0;
        this._climaxOrbitAngle = 0;
        if (this.lanternUniforms) this.lanternUniforms.uClimaxProgress.value = 0;
      }
    } else {
      this.climaxGlow = damp(this.climaxGlow, perpetualFestivalGlow, 2.6, dt);
      this._climaxCameraBoost = damp(this._climaxCameraBoost, 0, 2.6, dt);
      this._climaxOrbitAngle = damp(this._climaxOrbitAngle, 0, 3.2, dt);
    }

    // 6. Depart Perpetual Dawn Origami Boat Fleet + Rising Silver-Gold Stardust Embers
    const perpetualDawnGlow = this.isDepart
      ? 0.26 + (0.5 + 0.5 * Math.sin(this.elapsed * 0.45)) * 0.04 + audioFestivalBreath * 0.06
      : 0.0;

    if (this.isDepart && !this.reducedMotion) {
      this._departStardustTimer -= dt;
      if (this._departStardustTimer <= 0) {
        this._departStardustTimer = 2.6 + Math.random() * 0.9;
        const side = Math.random() > 0.5 ? 1 : -1;
        const sx = side * (1.4 + Math.random() * 4.4);
        const sz = -0.8 - Math.random() * 7.5;
        this._emitBurstSparks(_v4.set(sx, 0.22, sz), 9, {
          color: _colE.set(Math.random() > 0.45 ? '#FFE2B8' : '#C8E2FF'),
          speed: 0.85,
          upward: 1.25,
          gravity: 0.12,
          life: 2.8,
          size: 3.3,
        });
      }
    }

    if (this.curtainCallActive) {
      this.curtainCallElapsed += dt;
      this._dawnCameraBoost = damp(this._dawnCameraBoost, 0.0, 1.8, dt);

      if (this.curtainCallElapsed < 4.2) {
        this._curtainLunaSparkTimer -= dt;
        if (this._curtainLunaSparkTimer <= 0) {
          this._curtainLunaSparkTimer = 0.28;
          this._emitBurstSparks(
            _v4.set(0.62 + (Math.random() - 0.5) * 0.36, 0.55 + Math.random() * 0.42, 0.12),
            8,
            {
              color: _colE.set(Math.random() > 0.42 ? '#FFE5C2' : '#CAE4FF'),
              speed: 0.55,
              upward: 1.38,
              gravity: 0.08,
              life: 3.1,
              size: 3.2,
            },
          );
        }
      }
    } else if (this.dawnBloomActive) {
      this.dawnBloomElapsed += dt;
      const p = clamp(this.dawnBloomElapsed / 14.0, 0, 1);
      const env = smoothstep(0.0, 0.22, p) * (1.0 - smoothstep(0.78, 1.0, p) * 0.45);
      this.dawnBloom = damp(this.dawnBloom, Math.max(perpetualDawnGlow, env), 2.5, dt);
      this._dawnCameraBoost = damp(this._dawnCameraBoost, env, 2.5, dt);

      const waveIdx = Math.floor(this.dawnBloomElapsed / 2.8);
      if (waveIdx > this._dawnStardustWave && waveIdx <= 3) {
        this._dawnStardustWave = waveIdx;
        const angle = waveIdx * 1.1;
        this._emitBurstSparks(_v4.set(Math.sin(angle) * 2.2, 0.25, -0.6 - waveIdx * 1.4), 18, {
          color: _colE.set(waveIdx % 2 === 0 ? '#FFE2B6' : '#C6E2FF'),
          speed: 1.35,
          upward: 1.50,
          gravity: 0.14,
          life: 3.0,
          size: 3.6,
        });
      }

      if (this.dawnBloomElapsed >= 14.0) {
        this.dawnBloomActive = false;
      }
    } else {
      this.dawnBloom = damp(this.dawnBloom, perpetualDawnGlow, 1.8, dt);
      this._dawnCameraBoost = damp(this._dawnCameraBoost, 0, 1.6, dt);
    }

    this._updateAtmosphere(dt);
    this._updateDioramaMotion(dt);
    this._updateParticles(dt);
    this._updateMeteors(dt);

    if (this.isDepart) {
      this._updateOrigamiBoats(dt);
    } else {
      this._updateLanternReflectionsAndLight(dt);
      this._updateStarBell(dt);
    }

    this._updateKittensLookAndStep(dt);
    this._updateCamera(dt);

    if (this.memoir) {
      this.memoir.update(dt, this.elapsed, this.camera, this.audioBands.mid * 0.6 + this.audioBands.rms * 0.4, {
        visibleDt,
        onDissolveSpark: (sparkPos) => {
          this._emitBurstSparks(sparkPos, 3, {
            color: _colE.set(this.isDepart ? '#FFE2B8' : '#FFD47C'),
            speed: 0.48,
            upward: 1.22,
            gravity: 0.16,
            life: 2.4,
            size: 3.1,
          });
        },
        onCardLaunch: (launchPos, isSurgeWave) => {
          // Spawn real GPU ocean water ripple + rising golden/silver stardust trail at every ocean eruption!
          this.spawnWaterRipple(launchPos, isSurgeWave ? 0.78 : 0.44);
          this._emitBurstSparks(launchPos, isSurgeWave ? 7 : 3, {
            color: _colE.set(this.isDepart ? '#CFE6FF' : '#FFE092'),
            speed: isSurgeWave ? 0.68 : 0.42,
            upward: isSurgeWave ? 1.48 : 0.96,
            gravity: 0.10,
            life: isSurgeWave ? 2.1 : 1.5,
            size: isSurgeWave ? 3.5 : 2.8,
          });
        },
      });
    }
  }

  _updateAtmosphere(dt) {
    const t = this.elapsed;
    const alt = clamp(this.skyAltitude, 0, 1);
    const { rms, bass, mid, high } = this.audioBands;

    const elevRad = lerp(0.088, 0.235, alt);
    const azRad = this.moonAzimuth;
    const moonDist = 74;
    const cosE = Math.cos(elevRad);
    const mx = Math.sin(azRad) * cosE * moonDist;
    const my = Math.sin(elevRad) * moonDist;
    const mz = -Math.cos(azRad) * cosE * moonDist;

    this.moonGroup.position.set(mx, my, mz);
    this.moonMesh.rotation.y = 0.32 + azRad * 0.4 + Math.sin(t * 0.04) * 0.02;
    this.moonGroup.updateMatrixWorld(true);

    _v1.set(mx, my, mz).normalize();

    let auroraStrength = 0;
    let milkyStrength = 0;
    let starVis = 1.0;

    if (this.isDepart) {
      const p = DEPART_PALETTE;
      const dawnPush = clamp(alt + this.dawnBloom * 0.22, 0, 1);
      if (dawnPush < 0.5) {
        const k = dawnPush / 0.5;
        _colA.copy(p.bluehour.zenith).lerp(p.tide.zenith, k);
        _colB.copy(p.bluehour.mid).lerp(p.tide.mid, k);
        _colC.copy(p.bluehour.horizon).lerp(p.tide.horizon, k);
        _colD.copy(p.bluehour.deepWater).lerp(p.tide.deepWater, k);
        _colE.copy(p.bluehour.moon).lerp(p.tide.moon, k);
        _colF.copy(p.bluehour.rim).lerp(p.tide.rim, k);
        this.scene.fog.color.copy(p.bluehour.fog).lerp(p.tide.fog, k);
        this.hemiLight.color.copy(p.bluehour.ambient).lerp(p.tide.ambient, k);
      } else {
        const k = (dawnPush - 0.5) / 0.5;
        _colA.copy(p.tide.zenith).lerp(p.dawn.zenith, k);
        _colB.copy(p.tide.mid).lerp(p.dawn.mid, k);
        _colC.copy(p.tide.horizon).lerp(p.dawn.horizon, k);
        _colD.copy(p.tide.deepWater).lerp(p.dawn.deepWater, k);
        _colE.copy(p.tide.moon).lerp(p.dawn.moon, k);
        _colF.copy(p.tide.rim).lerp(p.dawn.rim, k);
        this.scene.fog.color.copy(p.tide.fog).lerp(p.dawn.fog, k);
        this.hemiLight.color.copy(p.tide.ambient).lerp(p.dawn.ambient, k);
      }
      starVis = lerp(0.75, 0.28, dawnPush);
    } else {
      const p = MELODY_PALETTE;
      if (alt < 0.45) {
        const k = alt / 0.45;
        _colA.copy(p.dusk.zenith).lerp(p.midnight.zenith, k);
        _colB.copy(p.dusk.mid).lerp(p.midnight.mid, k);
        _colC.copy(p.dusk.horizon).lerp(p.midnight.horizon, k);
        _colD.copy(p.dusk.deepWater).lerp(p.midnight.deepWater, k);
        _colE.copy(p.dusk.moon).lerp(p.midnight.moon, k);
        _colF.copy(p.dusk.rim).lerp(p.midnight.rim, k);
        this.scene.fog.color.copy(p.dusk.fog).lerp(p.midnight.fog, k);
        this.hemiLight.color.copy(p.dusk.ambient).lerp(p.midnight.ambient, k);
      } else {
        const k = (alt - 0.45) / 0.55;
        _colA.copy(p.midnight.zenith).lerp(p.aurora.zenith, k);
        _colB.copy(p.midnight.mid).lerp(p.aurora.mid, k);
        _colC.copy(p.midnight.horizon).lerp(p.aurora.horizon, k);
        _colD.copy(p.midnight.deepWater).lerp(p.aurora.deepWater, k);
        _colE.copy(p.midnight.moon).lerp(p.aurora.moon, k);
        _colF.copy(p.midnight.rim).lerp(p.aurora.rim, k);
        this.scene.fog.color.copy(p.midnight.fog).lerp(p.aurora.fog, k);
        this.hemiLight.color.copy(p.midnight.ambient).lerp(p.aurora.ambient, k);
      }
      // Replace pale whitish Milky Way streak in Melody with pure luminous Blue-Green Silk Aurora curtains!
      milkyStrength = 0.0;
      auroraStrength = lerp(0.56, 0.92, smoothstep(0.04, 0.92, alt));
      starVis = lerp(0.64, 1.0, smoothstep(0.05, 0.34, alt)) * (1.0 - smoothstep(0.80, 1.0, alt) * 0.14);
    }

    this.skyUniforms.uTime.value = t;
    this.skyUniforms.uSkyAltitude.value = alt;
    this.skyUniforms.uMoonDir.value.copy(_v1);
    this.skyUniforms.uZenithColor.value.copy(_colA);
    this.skyUniforms.uMidColor.value.copy(_colB);
    this.skyUniforms.uHorizonColor.value.copy(_colC);
    this.skyUniforms.uMoonColor.value.copy(_colE);
    this.skyUniforms.uAuroraStrength.value = auroraStrength;
    this.skyUniforms.uMilkyWayStrength.value = milkyStrength;
    this.skyUniforms.uClimaxGlow.value = this.climaxGlow;
    this.skyUniforms.uDawnBloom.value = this.dawnBloom;
    this.skyUniforms.uAudioLevel.value = rms;
    this.skyUniforms.uAudioBass.value = bass;

    this.moonUniforms.uMoonTint.value.copy(_colE);
    this.moonUniforms.uDragGlow.value = this.moonDragGlow;
    this.moonUniforms.uAudioLevel.value = rms * 0.6 + bass * 0.4;
    this.moonCoronaUniforms.uMoonColor.value.copy(_colE);
    this.moonCoronaUniforms.uDragGlow.value = this.moonDragGlow;
    this.moonCoronaUniforms.uAudioLevel.value = rms * 0.5 + bass * 0.5;

    this.starUniforms.uTime.value = t;
    this.starUniforms.uStarVisibility.value = starVis;
    this.starUniforms.uMusicPulse.value = this.musicPulse;
    this.starUniforms.uAudioHigh.value = high;

    this.petalUniforms.uTime.value = t;
    this.petalUniforms.uMoonDir.value.copy(_v1);
    this.petalUniforms.uWindGust.value = this.windGustStrength;
    this.petalUniforms.uWindDir.value.set(this.windDirX, this.windDirZ);
    this.petalUniforms.uWindPhase.value = this._windPhaseAccum;

    this.oceanUniforms.uTime.value = t;
    this.oceanUniforms.uSkyAltitude.value = alt;
    this.oceanUniforms.uMoonDir.value.copy(_v1);
    this.oceanUniforms.uMoonColor.value.copy(_colE);
    this.oceanUniforms.uZenithColor.value.copy(_colA);
    this.oceanUniforms.uMidColor.value.copy(_colB);
    this.oceanUniforms.uHorizonColor.value.copy(_colC);
    this.oceanUniforms.uDeepWaterColor.value.copy(_colD);
    this.oceanUniforms.uFogColor.value.copy(this.scene.fog.color);
    this.oceanUniforms.uAuroraStrength.value = auroraStrength;
    this.oceanUniforms.uMilkyWayStrength.value = milkyStrength;
    this.oceanUniforms.uClimaxGlow.value = this.climaxGlow;
    this.oceanUniforms.uDawnBloom.value = this.dawnBloom;
    this.oceanUniforms.uAudioLevel.value = rms;
    this.oceanUniforms.uAudioBass.value = bass;
    this.oceanUniforms.uAudioHigh.value = high;

    // Sync 360° Misty Coastal Silhouettes, Distant Lantern Arcs & Horizon Sea Mist
    if (this._coastUniforms) {
      for (let i = 0; i < this._coastUniforms.length; i++) {
        const u = this._coastUniforms[i];
        u.uSilhouetteColor.value.copy(_colD).lerp(_colB, 0.32);
        u.uMistColor.value.copy(this.scene.fog.color).lerp(_colC, 0.44);
        u.uRimColor.value.copy(_colE);
        u.uMoonDir.value.copy(_v1);
      }
    }
    if (this.distantLanternUniforms) {
      this.distantLanternUniforms.uTime.value = t;
      this.distantLanternUniforms.uAudioMid.value = mid;
    }
    if (this._horizonMistUniforms) {
      for (let i = 0; i < this._horizonMistUniforms.length; i++) {
        this._horizonMistUniforms[i].uTime.value = t;
        this._horizonMistUniforms[i].uColor.value.copy(_colC).lerp(_colB, 0.45);
      }
    }

    this.moonLight.position.copy(_v1).multiplyScalar(36);
    this.moonLight.color.copy(_colE);
    this.moonLight.intensity = this.isDepart ? lerp(1.18, 1.52, alt) : lerp(1.28, 1.56, alt);

    this.rimLight.position.set(-_v1.x * 16 - 4, 6 + alt * 4, -14);
    this.rimLight.color.copy(_colF);
    this.rimLight.intensity = this.isDepart
      ? 0.85 + bass * 0.14
      : 0.86 + auroraStrength * 0.22 + this.climaxGlow * 0.16 + bass * 0.10;

    this.hemiLight.groundColor.copy(_colD).multiplyScalar(this.isDepart ? 1.3 : 1.65);

    // Mid-band piano gently breathes pier lantern flame intensity (warm romantic glow without water blowout!)
    const flicker =
      0.92 +
      0.06 * Math.sin(t * 6.9) +
      0.04 * Math.sin(t * 13.7 + 1.2) +
      0.16 * mid +
      0.08 * rms +
      (this.isDepart ? 0 : 0.10 * this.climaxGlow);
    const basePierInt = this.isDepart ? 2.05 : 2.68;
    this.pierPointLight.intensity = basePierInt * flicker;
    this.oceanUniforms.uPierLanternIntensity.value = (this.isDepart ? 1.35 : 1.52) * flicker;

    if (this.pierGlassMat) {
      this.pierGlassMat.emissiveIntensity = (this.isDepart ? 0.72 : 0.88) * (0.94 + 0.18 * mid);
    }

    if (this.bloomPass) {
      this.bloomPass.strength = this.isDepart
        ? 0.46 + this.dawnBloom * 0.05 + rms * 0.025
        : 0.45 + this.climaxGlow * 0.06 + rms * 0.025;
    }

    if (this.isDepart && this._mistUniforms) {
      for (let i = 0; i < this._mistUniforms.length; i++) {
        this._mistUniforms[i].uTime.value = t;
        this._mistUniforms[i].uColor.value.copy(_colC).lerp(_colB, 0.38);
      }
      if (this.lighthouseBeaconMat) {
        const sweep = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.95), 4.0);
        this.lighthouseBeaconMat.color.setRGB(1.95 * sweep, 1.48 * sweep, 0.88 * sweep);
      }
    }

    if (this.kittens && typeof this.kittens.setSkyColors === 'function') {
      const rimStrength = this.isDepart
        ? 0.72 + bass * 0.10
        : 0.76 + auroraStrength * 0.16 + this.climaxGlow * 0.12 + bass * 0.08;
      this.kittens.setSkyColors(this.hemiLight.color, _colF, rimStrength);
    }

    if (this._heroLightEnergy > 0.001) {
      this._heroLightEnergy = Math.max(0, this._heroLightEnergy - dt * 0.18);
      this.heroLanternLight.position.lerp(this._heroLightTargetPos, 1 - Math.exp(-5 * dt));
      this.heroLanternLight.intensity = this._heroLightEnergy * (this.isDepart ? 2.0 : 3.2);
    } else {
      this.heroLanternLight.intensity = 0;
    }
  }

  _updateDioramaMotion() {
    const t = this.elapsed;
    const gust = this.windGustStrength;
    const mid = this.audioBands.mid;

    if (this._windUniform) {
      this._windUniform.value = t;
    }
    if (this._windGustUniform) {
      this._windGustUniform.value = gust;
    }
    if (this._windDirUniform) {
      this._windDirUniform.value.set(this.windDirX, this.windDirZ);
    }

    // Sculpted sakura branch gently bends and sways with passing wind gusts
    if (this.sakuraGroup) {
      const gustLeanZ = -gust * 0.042 * (0.72 + 0.28 * Math.sin(t * 2.6));
      const gustLeanX = gust * 0.024 * Math.cos(t * 2.1);
      this.sakuraGroup.rotation.z = Math.sin(t * 0.65) * 0.016 + Math.sin(t * 1.4) * 0.006 + gustLeanZ;
      this.sakuraGroup.rotation.x = Math.cos(t * 0.52) * 0.012 + gustLeanX;
    }

    // Hanging antique-brass pier lantern swings organically in the sea breeze
    if (this.pierLanternHead) {
      const lanternGustZ = gust * 0.095 * (0.65 + 0.35 * Math.sin(t * 3.1));
      const lanternGustX = gust * 0.048 * Math.cos(t * 2.4);
      this.pierLanternHead.rotation.z = Math.sin(t * 1.15) * 0.032 + lanternGustZ;
      this.pierLanternHead.rotation.x = Math.cos(t * 0.88) * 0.022 + lanternGustX;
    }

    // 22 Crystal Moon-Blossom Wildflowers breathe poetically with piano mid-band!
    if (this.wildflowerStamenMat) {
      const boost = 1.0 + this.musicPulse * 0.28 + mid * 0.32 + this.audioBands.rms * 0.10;
      if (this.isDepart) {
        this.wildflowerStamenMat.color.setRGB(1.28 * boost, 1.36 * boost, 1.48 * boost);
      } else {
        this.wildflowerStamenMat.color.setRGB(1.38 * boost, 1.22 * boost, 0.72 * boost);
      }
    }
  }

  _updateParticles(dt) {
    const t = this.elapsed;
    if (this.fireflyUniforms) {
      this.fireflyUniforms.uTime.value = t;
      this.fireflyUniforms.uAudioLevel.value = this.audioBands.rms;
      this.fireflyUniforms.uAudioHigh.value = this.audioBands.high;
      this.fireflyUniforms.uMusicPulse.value = this.musicPulse;
      this.fireflyUniforms.uBoost.value = Math.max(this.climaxGlow, this.dawnBloom);
    }

    if (this.snowUniforms) {
      this.snowUniforms.uTime.value = t;
      this.snowUniforms.uWindStrength.value = this.windGustStrength;
      this.snowUniforms.uWindDir.value.set(this.windDirX, this.windDirZ);
      this.snowUniforms.uClimaxGlow.value = this.climaxGlow;
    }

    let dirty = false;
    for (let i = 0; i < this._burstCap; i++) {
      if (this._burstAge[i] < this._burstMaxAge[i]) {
        dirty = true;
        this._burstAge[i] += dt;
        const life = 1.0 - this._burstAge[i] / this._burstMaxAge[i];
        if (life <= 0) {
          this._burstAlpha[i] = 0;
        } else {
          this._burstVel[i * 3] *= 1 - dt * 0.65;
          this._burstVel[i * 3 + 1] += this._burstGravity[i] * dt;
          this._burstVel[i * 3 + 2] *= 1 - dt * 0.65;

          this._burstPos[i * 3] += this._burstVel[i * 3] * dt;
          this._burstPos[i * 3 + 1] += this._burstVel[i * 3 + 1] * dt;
          this._burstPos[i * 3 + 2] += this._burstVel[i * 3 + 2] * dt;
          this._burstAlpha[i] = smoothstep(0.0, 0.25, life) * (1.0 - smoothstep(0.85, 1.0, 1.0 - life));
        }
      }
    }
    if (dirty) {
      this.burstPoints.geometry.attributes.position.needsUpdate = true;
      this.burstPoints.geometry.attributes.aAlpha.needsUpdate = true;
      this.burstPoints.geometry.attributes.aColor.needsUpdate = true;
      this.burstPoints.geometry.attributes.aSize.needsUpdate = true;
    }

    this.ribbon?.update(dt);
    this.bellRibbon?.update(dt);
  }

  _updateLanternReflectionsAndLight() {
    if (!this.lanternUniforms) return;
    const t = this.elapsed;
    this.lanternUniforms.uTime.value = t;
    this.lanternUniforms.uAudioLevel.value = this.audioBands.rms;
    this.lanternUniforms.uAudioMid.value = this.audioBands.mid;
    this.lanternUniforms.uWindGust.value = this.windGustStrength;

    let slot = 0;

    for (let i = this._heroLanterns.length - 1; i >= 0 && slot < 6; i--) {
      const h = this._heroLanterns[i];
      const age = t - h.launchTime;
      if (age < 0 || age > 34) continue;
      const alpha = smoothstep(0, 0.45, age) * (1 - smoothstep(26, 34, age));
      const x = h.ox + Math.sin(age * 0.68 + h.phase * 6.28) * (0.35 + age * 0.055);
      const y = h.oy + age * (0.58 + 0.14 * smoothstep(0, 6, age));
      const z = h.oz - age * 0.28 - Math.sin(age * 0.42 + h.phase * 3.1) * 0.22;

      if (i === this._heroLanterns.length - 1 && age < 6.0) {
        this._heroLightTargetPos.set(x, y, z);
      }

      this.floatLights[slot].set(x, y, z, alpha * 1.45);
      this.floatColors[slot].set(h.tint.r, h.tint.g, h.tint.b);
      slot++;
    }

    if (this._climaxLanternSeeds) {
      const cycle = 32.0;
      const prog = this.lanternUniforms.uClimaxProgress.value;
      const reflectBoost = 0.82 + this.climaxGlow * 0.95;
      for (let i = 0; i < this._climaxLanternSeeds.length && slot < 12; i++) {
        const c = this._climaxLanternSeeds[i];
        const tLoop = ((t * (0.72 + c.rise * 0.46) + c.phase * cycle + prog * 5.0) % cycle + cycle) % cycle;
        const life = tLoop / cycle;
        const alpha = smoothstep(0, 0.09, life) * (1 - smoothstep(0.84, 1, life));
        if (alpha <= 0.04) continue;
        const baseAng = Math.atan2(c.oz, c.ox);
        const baseRad = Math.hypot(c.ox, c.oz);
        const spiralAng = baseAng + tLoop * (0.085 + ((c.phase * 3.7) % 1) * 0.045);
        const radius = baseRad * (1 + life * 0.18) + Math.sin(tLoop * 0.42 + c.phase * 12) * 0.95;
        const x = Math.cos(spiralAng) * radius;
        const y = c.oy + tLoop * (0.52 + c.rise * 0.24);
        const z = Math.sin(spiralAng) * radius;
        this.floatLights[slot].set(x, y, z, alpha * reflectBoost);
        this.floatColors[slot].set(c.tint.r, c.tint.g, c.tint.b);
        slot++;
      }
    }

    if (this._ambientLanternSeeds) {
      const cycle = 34.0;
      for (let i = 0; i < this._ambientLanternSeeds.length && slot < 16; i++) {
        const a = this._ambientLanternSeeds[i];
        const tLoop = ((t * a.rise + a.phase * cycle) % cycle + cycle) % cycle;
        const life = tLoop / cycle;
        const alpha = smoothstep(0, 0.08, life) * (1 - smoothstep(0.84, 1, life));
        const x = a.ox + Math.sin(t * 0.28 + a.phase * 12) * a.orbit + Math.cos(life * 6.2831 + a.phase * 5) * 0.85;
        const y = a.oy + tLoop * 0.48;
        const z = a.oz + Math.cos(t * 0.22 + a.phase * 9) * (a.orbit * 0.65);
        this.floatLights[slot].set(x, y, z, alpha * 0.95);
        this.floatColors[slot].set(a.tint.r, a.tint.g, a.tint.b);
        slot++;
      }
    }

    for (; slot < 16; slot++) {
      this.floatLights[slot].set(0, -10, 0, 0);
    }
  }

  _updateOrigamiBoats(dt) {
    const t = this.elapsed;
    const moonDir = this.skyUniforms.uMoonDir.value;
    let reflectSlot = 0;

    if (this.lighthouseBeacon) {
      const sweep = 0.42 + 0.58 * Math.pow(0.5 + 0.5 * Math.sin(t * 0.95), 4.0);
      this.floatLights[reflectSlot].set(-18.2, 4.78, -56.5, sweep * 2.4);
      this.floatColors[reflectSlot].set(1.0, 0.78, 0.48);
      reflectSlot++;
    }

    for (let i = 0; i < this._origamiBoats.length; i++) {
      const b = this._origamiBoats[i];
      if (!b.active) continue;

      b.age += dt;
      if (b.age >= b.maxAge) {
        if (b.ambient) {
          // Seamlessly re-launch boat from the shimmering pier bay for an endless dawn fleet!
          b.age = 0;
          const side = b.fleetIndex % 2 === 0 ? -1 : 1;
          const laneRank = Math.floor(b.fleetIndex / 2);
          b.x = side * (1.25 + laneRank * 1.18 + Math.random() * 0.42);
          b.z = 2.35 + laneRank * 0.45;
          b.vx = side * (0.10 + laneRank * 0.045);
          b.vz = -(0.32 + (3 - laneRank) * 0.032 + Math.random() * 0.04);
          this.spawnWaterRipple(_v4.set(b.x, 0, b.z), 0.58);
          this._emitBurstSparks(_v4.set(b.x, 0.12, b.z), 5, {
            color: _colE.set(b.fleetIndex % 2 === 0 ? '#FFE2B8' : '#C8E2FF'),
            speed: 0.55,
            upward: 1.05,
            gravity: 0.10,
            life: 2.2,
            size: 2.9,
          });
        } else {
          b.active = false;
          b.group.visible = false;
          continue;
        }
      }

      if (!b.ambient && b.z > -1.5 && Math.abs(b.x) < 2.8) {
        b.vx += (b.x >= 0 ? 0.14 : -0.14) * dt;
      } else {
        b.vx *= 1 - dt * 0.18;
      }

      b.x += b.vx * dt + Math.sin(t * 0.45 + b.seed) * 0.04 * dt;
      b.z += b.vz * dt;

      const hC = sampleOceanHeight(b.x, b.z, t);
      const hX = sampleOceanHeight(b.x + 0.25, b.z, t);
      const hZ = sampleOceanHeight(b.x, b.z + 0.25, t);
      b.group.position.set(b.x, hC + 0.015, b.z);

      const targetYaw = Math.atan2(b.vx, b.vz);
      b.heading = damp(b.heading, targetYaw, 2.2, dt);
      b.group.rotation.set(
        clamp((hC - hZ) * 1.9, -0.18, 0.18),
        b.heading + Math.sin(t * 0.65 + b.seed) * 0.06,
        clamp((hX - hC) * 1.9, -0.18, 0.18),
      );

      const alpha = smoothstep(0.0, 1.2, b.age) * (1.0 - smoothstep(b.maxAge - 4.5, b.maxAge, b.age));
      b.paperUniforms.uTime.value = t;
      b.paperUniforms.uMoonDir.value.copy(moonDir);
      b.paperUniforms.uAlpha.value = alpha;
      b.emberMat.opacity = alpha;

      b.wakeTimer -= dt;
      if (b.wakeTimer <= 0 && b.z > -22 && alpha > 0.35) {
        b.wakeTimer = b.ambient ? 2.6 : 2.1;
        this.spawnWaterRipple(_v4.set(b.x, 0, b.z), b.ambient ? 0.44 : 0.52);
      }

      if (reflectSlot < 16 && alpha > 0.05) {
        this.floatLights[reflectSlot].set(b.x, 0.24, b.z, alpha * 1.25);
        this.floatColors[reflectSlot].set(b.reflectColor.r, b.reflectColor.g, b.reflectColor.b);
        reflectSlot++;
      }
    }

    for (; reflectSlot < 16; reflectSlot++) {
      this.floatLights[reflectSlot].set(0, -10, 0, 0);
    }
  }

  _updateStarBell(dt) {
    const bs = this._bellState;
    if (!bs.active || !this.starBellGroup) return;

    bs.age += dt;
    bs.batCooldown = Math.max(0, bs.batCooldown - dt);

    bs.vel.y -= 5.8 * dt;
    bs.pos.addScaledVector(bs.vel, dt);

    const floorY = 0.635;
    if (bs.pos.y <= floorY) {
      bs.pos.y = floorY;
      const impact = Math.abs(bs.vel.y);
      if (impact > 0.38) {
        bs.vel.y = impact * 0.72;
        bs.vel.x *= 0.90;
        bs.vel.z *= 0.90;
        const normVel = clamp(impact / 3.8, 0.15, 1.0);
        bs.onBounce?.(normVel, bs.pos.clone());
        this._emitBurstSparks(bs.pos, 7, {
          color: _colE.set('#FFD87A'),
          speed: 0.72,
          upward: 0.72,
          gravity: -1.4,
          life: 0.85,
          size: 3.1,
        });
      } else {
        bs.vel.y = 0;
        bs.vel.x *= 1 - dt * 1.4;
        bs.vel.z *= 1 - dt * 1.4;
      }
    }

    if (bs.pos.x < -1.08) {
      bs.pos.x = -1.08;
      bs.vel.x = Math.abs(bs.vel.x) * 0.82 + 0.35;
    } else if (bs.pos.x > 1.08) {
      bs.pos.x = 1.08;
      bs.vel.x = -Math.abs(bs.vel.x) * 0.82 - 0.35;
    }
    if (bs.pos.z < -0.25) {
      bs.pos.z = -0.25;
      bs.vel.z = Math.abs(bs.vel.z) * 0.78 + 0.2;
    } else if (bs.pos.z > 1.02) {
      bs.pos.z = 1.02;
      bs.vel.z = -Math.abs(bs.vel.z) * 0.78 - 0.2;
    }

    const applyBat = (side) => {
      if (bs.batCooldown > 0) return;
      bs.batCooldown = 0.55;
      const dirX = side === 'left' ? 1 : -1;
      bs.vel.set(dirX * (1.35 + Math.random() * 0.55), 1.65 + Math.random() * 0.45, (Math.random() - 0.5) * 0.65);
      bs.onBounce?.(0.92, bs.pos.clone());
      this._emitBurstSparks(bs.pos, 12, {
        color: _colE.set('#FFD472'),
        speed: 1.05,
        upward: 1.15,
        gravity: -0.9,
        life: 1.15,
        size: 3.6,
      });
      this.spawnWaterRipple(_v4.set(bs.pos.x * 1.4, 0, 1.55), 0.72);
    };

    if (this.kittens && typeof this.kittens.watchToy === 'function') {
      this.kittens.watchToy(bs.pos, (batSide) => {
        applyBat(batSide === 'right' ? 'right' : 'left');
      });
    }

    if (bs.batCooldown <= 0 && bs.pos.y < 0.92) {
      if (Math.hypot(bs.pos.x + 0.62, bs.pos.z - 0.36) < 0.34) {
        applyBat('left');
      } else if (Math.hypot(bs.pos.x - 0.62, bs.pos.z - 0.36) < 0.34) {
        applyBat('right');
      }
    }

    if (bs.age > bs.maxAge - 0.85) {
      const fade = clamp((bs.maxAge - bs.age) / 0.85, 0, 1);
      bs.pos.y += dt * 0.85;
      this.starBellGroup.scale.setScalar(fade);
      this.starBellLight.intensity = fade * 2.0;
      if (fade <= 0.01) {
        bs.active = false;
        this.starBellGroup.visible = false;
        this.starBellLight.intensity = 0;
        this.bellRibbon?.endStroke();
        this.kittens?.watchToy?.(null);
        return;
      }
    } else {
      this.starBellLight.intensity = 1.9;
    }

    this.starBellGroup.position.copy(bs.pos);
    this.starBellGroup.rotation.y += dt * 3.2;
    this.starBellGroup.rotation.x += dt * 2.1;
    this.starBellLight.position.copy(bs.pos);
    this.bellRibbon?.addPoint(bs.pos);
  }

  _updateKittensLookAndStep(dt) {
    if (!this.kittens) return;

    // Feed wind gusts & live piano energy cleanly into upgraded kittens.js (safe optional calls!)
    this.kittens.setWind?.(this.windGustStrength, this.windDirX);
    this.kittens.setAudioLevel?.(this.audioBands.rms * 0.65 + this.audioBands.mid * 0.35);

    if (typeof this.kittens.setLookTarget === 'function') {
      if (this._bellState.active) {
        this.kittens.setLookTarget(this._bellState.pos);
      } else if (this.isMemoirActive() && this.memoir) {
        this.memoir.getHeroWorldPosition(_v2);
        this.kittens.setLookTarget(_v2);
      } else if (this.launchGlanceTimer > 0) {
        this.kittens.setLookTarget(this._heroLightTargetPos);
      } else if (this.isMoonDragging) {
        _v2.copy(this.moonGroup.position).multiplyScalar(0.16);
        this.kittens.setLookTarget(_v2);
      } else if (this.introProgress < 0.48) {
        _v2.set(1.2, 1.45, 3.2);
        this.kittens.setLookTarget(_v2);
      } else {
        // Subtle 360°-aware gaze toward user's pointer in world space
        _v2.set(this.smoothPointer.x * 2.2, 1.18 + this.smoothPointer.y * 1.15, 3.8);
        this.kittens.setLookTarget(_v2);
      }
    }

    if (typeof this.kittens.update === 'function') {
      this.kittens.update(dt, this.elapsed);
    }
  }

  // True 360° Unbounded Spherical Orbit + 6.2s Opening 360° Crane Sweep + Gentle Ambient Drift
  _updateCamera() {
    const t = this.elapsed;
    const introArc = easeInOutCubic(this.introProgress);
    const introActive = this._introOrbitActive;

    const aspect = this.camera.aspect || 1.6;
    const portraitFactor = smoothstep(0.95, 0.45, aspect);

    // Focal pivot centered on the wooden pier & twin kittens
    const pivotY =
      lerp(1.12, lerp(1.06, 0.92, portraitFactor), introArc) +
      smoothstep(0.0, 0.8, this.launchGlanceTimer) * 0.28 +
      this.memoirFocus * lerp(0.42, 0.56, portraitFactor) +
      this._climaxCameraBoost * 0.34 +
      this._dawnCameraBoost * 0.16;
    const pivotZ = -0.15;

    // Opening 360° grand crane orbit sweeps cleanly -2π -> 0 around the island and settles right in front of Mochi & Luna,
    // flowing seamlessly in the same rotational direction into the gentle ambient orbit drift!
    const introAzOffset = introActive ? -(1.0 - introArc) * Math.PI * 2.0 : 0.0;
    const introRadiusBoost = introActive
      ? Math.sin(this.introProgress * Math.PI) * 1.45 + (1.0 - introArc) * 1.75
      : 0.0;
    const introPolarLift = introActive ? -Math.sin(this.introProgress * Math.PI) * 0.16 : 0.0;
    const ambientPolarWave =
      !introActive && !this.reducedMotion ? Math.sin(t * 0.22) * 0.032 : 0.0;

    // Combine unbounded user spherical orbit + opening 360° sweep + optional climax crane boost
    const totalAzimuth =
      this.orbitAzimuth + introAzOffset + this._climaxOrbitAngle - this._dawnCameraBoost * 0.32;
    const climaxCraneLift = -this._climaxCameraBoost * 0.24 - this._dawnCameraBoost * 0.11;
    const effectivePolar = clamp(
      this.orbitPolar + introPolarLift + ambientPolarWave + climaxCraneLift,
      0.22,
      1.44,
    );

    const portraitExtraRadius = lerp(0.0, 2.20, portraitFactor);
    const effectiveRadius =
      this.orbitRadius +
      introRadiusBoost +
      portraitExtraRadius +
      this.drawerFocus * 0.85 +
      this.memoirFocus * lerp(0.68, 0.95, portraitFactor) +
      this._climaxCameraBoost * 1.48 +
      this._dawnCameraBoost * 1.05;

    // Spherical-to-Cartesian around pivot (0, pivotY - 0.16, pivotZ)
    const sinP = Math.sin(effectivePolar);
    const cosP = Math.cos(effectivePolar);
    const sinA = Math.sin(totalAzimuth);
    const cosA = Math.cos(totalAzimuth);

    let orbX = effectiveRadius * sinP * sinA;
    let orbY = (pivotY - 0.16) + effectiveRadius * cosP;
    let orbZ = pivotZ + effectiveRadius * sinP * cosA;

    // Smooth camera-relative right vector for subtle pointer parallax & drawer shift from ANY 360° angle!
    _vRight.set(cosA, 0, -sinA);
    _vUp.set(0, 1, 0);

    const breath = this.reducedMotion ? 0 : Math.sin(t * 0.45) * 0.035;
    const parallaxAmt = smoothstep(0.65, 1.0, this.introProgress);
    orbX += _vRight.x * this.smoothPointer.x * 0.42 * parallaxAmt;
    orbZ += _vRight.z * this.smoothPointer.x * 0.42 * parallaxAmt;
    orbY += this.smoothPointer.y * 0.22 * parallaxAmt + breath;

    const drawerShift = this.isMobile ? 0 : this.drawerFocus * 0.42;
    orbX += _vRight.x * drawerShift * 0.35;
    orbZ += _vRight.z * drawerShift * 0.35;
    orbY += this.drawerFocus * 0.08 + this.memoirFocus * lerp(0.18, 0.24, portraitFactor);

    this.camera.position.set(orbX, Math.max(0.56, orbY), orbZ);
    this.cameraTarget.set(
      _vRight.x * drawerShift,
      pivotY,
      pivotZ + _vRight.z * drawerShift,
    );
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
  }

  // -------------------------------------------------------------------------
  // Internal Resource Helpers
  // -------------------------------------------------------------------------

  _normalizeMeshList(entry) {
    if (!entry) return [];
    if (Array.isArray(entry)) return entry.filter(Boolean);
    return [entry];
  }

  _track(...items) {
    for (const item of items) {
      if (item) this._disposables.push(item);
    }
  }
}

export default CinemaWorld3D;
