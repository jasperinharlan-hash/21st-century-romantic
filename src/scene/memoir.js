import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Graceful Fallback Poetic Records (used only if caller passes no records)
// Locked schema: { id, date, speaker, text, replySpeaker?, reply?, mood }
// ---------------------------------------------------------------------------

const FALLBACK_MEMOIRS = {
  melody: [
    {
      id: 1,
      date: '初雪 · 深夜',
      speaker: '星海',
      text: '冬夜落了雪，两只小猫替你守着灯',
      replySpeaker: '月岸',
      reply: '那今晚我也早点靠过来取暖',
      mood: 'sweet',
    },
    {
      id: 2,
      date: '冬夜 · 微光',
      speaker: '月岸',
      text: '每天亮起的一点微光，慢慢捂热了整个冬天',
      replySpeaker: '星海',
      reply: '只要你想看，这盏灯一直都亮着',
      mood: 'warm',
    },
    {
      id: 3,
      date: '晚风 · 拾趣',
      speaker: '星海',
      text: '嘴上总说才没有，尾巴却早已向你晃动',
      replySpeaker: '月岸',
      reply: '哼，才不承认被你发现了',
      mood: 'playful',
    },
    {
      id: 4,
      date: '零点 · 陪伴',
      speaker: '星海',
      text: '累的时候别说话，小猫先跳进你怀里',
      replySpeaker: '月岸',
      reply: '听见呼噜声就一下子安心了',
      mood: 'healing',
    },
    {
      id: 5,
      date: '星河 · 偏爱',
      speaker: '月岸',
      text: '偏爱是只许你轻轻碰一碰柔软的耳尖',
      replySpeaker: '星海',
      reply: '那我轻一点，不吵醒小猫',
      mood: 'sweet',
    },
    {
      id: 6,
      date: '午夜 · 同月',
      speaker: '星海',
      text: '你的清晨与我的午夜，总在同一轮月亮下相遇',
      replySpeaker: '月岸',
      reply: '抬头看月亮的时候，像在互相挥手',
      mood: 'romantic',
    },
    {
      id: 7,
      date: '晴夜 · 碎星',
      speaker: '月岸',
      text: '今天也有好好想你，偷偷藏进晚安里',
      replySpeaker: '星海',
      reply: '收到了，明天继续一起看星星',
      mood: 'warm',
    },
    {
      id: 8,
      date: '灯海 · 心愿',
      speaker: '星海',
      text: '满天灯火浮起时，两只小猫轻轻碰了碰鼻尖',
      replySpeaker: '月岸',
      reply: '愿往后每个微凉的夜都有光抱住你',
      mood: 'romantic',
    },
  ],
  depart: [
    {
      id: 1,
      date: '蓝调 · 致谢',
      speaker: '星海',
      text: '谢谢你，曾把那段微凉的冬夜照亮',
      replySpeaker: '月岸',
      reply: '那些真切亮过的微光，从来都不是错觉',
      mood: 'grateful',
    },
    {
      id: 2,
      date: '落雪 · 珍藏',
      speaker: '月岸',
      text: '我仍记得雪落下来时，你递来的那份暖意',
      replySpeaker: '星海',
      reply: '哪怕偶尔词不达意，彼时的温柔都算数',
      mood: 'tender',
    },
    {
      id: 3,
      date: '晚潮 · 时钟',
      speaker: '星海',
      text: '两座步调不同的时钟，不必勉强停在同一刻',
      replySpeaker: '月岸',
      reply: '能并肩走过一段，就已经很珍贵了',
      mood: 'bittersweet',
    },
    {
      id: 4,
      date: '晨海 · 纸灯',
      speaker: '星海',
      text: '把没寄出的晚安折成纸灯，轻轻推入晨海',
      replySpeaker: '月岸',
      reply: '愿它顺着潮水替我祝你安稳好眠',
      mood: 'nostalgic',
    },
    {
      id: 5,
      date: '退潮 · 星光',
      speaker: '月岸',
      text: '潮水退去时，我把晚风与星光都还给大海',
      replySpeaker: '星海',
      reply: '这一次不问归期，只是安静地祝福你',
      mood: 'tender',
    },
    {
      id: 6,
      date: '破晓 · 山海',
      speaker: '星海',
      text: '山海很远，愿你行至明朗处，万事顺遂',
      replySpeaker: '月岸',
      reply: '你也要记得多穿一点、好好吃饭',
      mood: 'grateful',
    },
  ],
};

// Reusable scratch objects (zero per-frame GC allocations)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _vKittenCenter = new THREE.Vector3(0, 0.9, 0.12);
const _vSeg = new THREE.Vector3();
const _vLaunch = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _tiltQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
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

// ---------------------------------------------------------------------------
// GLSL Shaders — Curved Frosted-Glass Chat Slip + Stardust Dissolve + Musubi Thread
// ---------------------------------------------------------------------------

const CARD_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CARD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  uniform sampler2D uMap;
  uniform float uTime;
  uniform float uSeed;
  uniform float uFocus;
  uniform float uHover;
  uniform float uSurge;
  uniform float uOpacity;
  uniform float uDissolve;
  uniform vec3 uRimColor;
  uniform vec3 uEmberColor;
  uniform vec3 uGlassTint;
  uniform float uAudioLevel;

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

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = rot * p * 2.05 + vec2(3.1, 1.7);
      a *= 0.48;
    }
    return v;
  }

  // Signed distance to rounded rectangle in UV space for luxury frosted glass corners
  float roundedBoxSDF(vec2 uv, vec2 halfSize, float radius) {
    vec2 q = abs(uv - 0.5) - halfSize + radius;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
  }

  void main() {
    // Crisp optical rounded glass silhouette
    float cardDist = roundedBoxSDF(vUv, vec2(0.492, 0.488), 0.036);
    if (cardDist > 0.004) discard;
    float outerSoft = 1.0 - smoothstep(-0.004, 0.004, cardDist);

    // 2D FBM + Micro-Sparkle Stardust Dissolve (depart memory release / farewell cascade)
    float dissolveRim = 0.0;
    if (uDissolve > 0.001) {
      float nCoarse = fbm(vUv * vec2(6.4, 4.4) + vec2(uSeed * 3.7, -uTime * 0.24));
      float nFine = noise2(vUv * vec2(28.0, 18.0) + vec2(uTime * 0.48, -uTime * 0.72));
      float n = nCoarse * 0.76 + nFine * 0.24;
      float field = n * 0.62 + (1.0 - vUv.y) * 0.38;
      float cutoff = uDissolve * 1.26 - 0.13;
      if (field < cutoff) discard;
      float edgeDist = field - cutoff;
      dissolveRim = (1.0 - smoothstep(0.0, 0.125, edgeDist)) * smoothstep(0.0, 0.04, uDissolve) * 0.88;
      float speck = pow(hash21(floor(vUv * 124.0 + vec2(0.0, uTime * 3.6))), 7.6);
      dissolveRim += speck * (1.0 - smoothstep(0.0, 0.25, edgeDist)) * 1.12;
    }

    vec4 tex = texture2D(uMap, vUv);
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float ndv = abs(dot(N, V));

    // Optical glass Fresnel + razor-thin glowing architectural bevel
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.5);
    float rimLine = smoothstep(-0.017, -0.0025, cardDist) * outerSoft;

    // Subtle frosted glass micro-grain & midnight/dawn glass tint
    float frost = (noise2(vUv * vec2(44.0, 26.0)) - 0.5) * 0.025;
    vec3 glassBase = uGlassTint * (0.94 + frost) + tex.rgb;

    // Animated diagonal optical light sheen sweeping across frosted glass
    float sweepPhase = fract(uTime * 0.15 + uSeed * 0.41);
    float sweepPos = mix(-0.48, 1.68, sweepPhase);
    float diag = vUv.x * 0.74 + vUv.y * 0.46;
    float sheenBand = exp(-pow((diag - sweepPos) * 8.4, 2.0));
    float sheenStrength = (0.13 + 0.17 * uFocus + 0.14 * uHover + 0.16 * uSurge) * (0.88 + 0.18 * uAudioLevel);
    vec3 specularSweep = mix(vec3(0.95, 0.97, 1.0), uRimColor, 0.46) * sheenBand * sheenStrength;

    // Razor-thin Fresnel Glass Bevel (crisp luminous architectural glass rim in perpetual stream; HDR 1.35 on focus/surge/hover)
    float highlight = max(uFocus, max(uHover * 0.85, uSurge * 0.82));
    float rimHdr = mix(0.78, 1.35, highlight) * (0.94 + 0.12 * uAudioLevel);
    vec3 glassRim = uRimColor * (rimLine * 0.98 + fresnel * 0.36) * rimHdr;

    // Subtle ocean-birth luminescence during surging emergence
    vec3 surgeAura = uRimColor * (1.0 - smoothstep(0.0, 0.55, vUv.y)) * uSurge * 0.24;

    vec3 col = glassBase + specularSweep + glassRim + surgeAura;

    // Blazing HDR 1.92 silver-gold stardust dissolve ember edge
    if (dissolveRim > 0.001) {
      col = mix(col, uEmberColor * 1.92, clamp(dissolveRim, 0.0, 1.0));
    }

    float baseAlpha = mix(0.84, 0.98, tex.a) * uOpacity * outerSoft;
    float alpha = clamp(baseAlpha + dissolveRim * 0.65, 0.0, 1.0);
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(col, alpha);
  }
`;

const THREAD_VERTEX_SHADER = /* glsl */ `
  attribute float aT;
  varying float vT;
  varying vec3 vWorldPos;
  void main() {
    vT = aT;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const THREAD_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;
  varying float vT;
  varying vec3 vWorldPos;

  uniform float uTime;
  uniform vec3 uBaseColor;
  uniform vec3 uPulseColor;
  uniform float uOpacity;
  uniform float uPulseBoost;

  void main() {
    float p1 = fract(vT - uTime * 0.11);
    float p2 = fract(vT - uTime * 0.11 + 0.333);
    float p3 = fract(vT - uTime * 0.11 + 0.667);
    float w1 = exp(-pow(min(p1, 1.0 - p1) * 16.0, 2.0));
    float w2 = exp(-pow(min(p2, 1.0 - p2) * 18.0, 2.0)) * 0.72;
    float w3 = exp(-pow(min(p3, 1.0 - p3) * 20.0, 2.0)) * 0.56;
    float shimmer = 0.70 + 0.30 * sin(vT * 46.0 - uTime * 2.4);

    // Soften Musubi thread gently whenever it sweeps between the camera and kittens/pier
    vec3 camToKitten = vec3(0.0, 0.9, 0.12) - cameraPosition;
    float segLen2 = max(dot(camToKitten, camToKitten), 0.001);
    float segT = dot(vWorldPos - cameraPosition, camToKitten) / segLen2;
    float frontClear = 1.0;
    if (segT > 0.02 && segT < 0.98) {
      vec3 closest = cameraPosition + camToKitten * segT;
      float perpD = length(vWorldPos - closest);
      frontClear = mix(0.18, 1.0, smoothstep(0.85, 2.35, perpD));
    }
    float camClear = smoothstep(1.8, 3.8, length(vWorldPos - cameraPosition));

    float pulse = (w1 + w2 + w3) * (1.0 + uPulseBoost * 0.88);
    vec3 col = (uBaseColor * 0.62 * shimmer + uPulseColor * pulse * 1.48) * frontClear * camClear;
    float alpha = clamp((uOpacity * (0.45 + 0.55 * shimmer) + pulse * 0.48) * frontClear * camClear, 0.0, 1.0);
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------------------------------------------------------------------
// Record Normalization & Dynamic 512x300 Frosted-Glass Chat Slip Painter
// ---------------------------------------------------------------------------

function normalizeRecords(mode, customRecords = null) {
  const isDepart = mode === 'depart';
  const rawSource =
    Array.isArray(customRecords) && customRecords.length > 0
      ? customRecords
      : FALLBACK_MEMOIRS[mode] || FALLBACK_MEMOIRS.melody;

  return rawSource.map((raw, idx) => {
    const date = String(raw?.date || '').trim();
    const speaker = String(raw?.speaker || '').trim();
    const text = String(raw?.text || raw?.zh || '').trim();
    const replySpeaker = String(raw?.replySpeaker || '').trim();
    const reply = String(raw?.reply || '').trim();
    const mood = String(raw?.mood || (isDepart ? 'tender' : 'sweet')).trim();
    const tag =
      [date, speaker].filter(Boolean).join(' · ') ||
      `${isDepart ? 'DEPART' : 'MELODY'} // ${String(idx + 1).padStart(2, '0')}`;

    const replyLine = reply ? (replySpeaker ? `${replySpeaker}：${reply}` : reply) : '';
    return {
      index: idx,
      id: raw?.id ?? idx + 1,
      date,
      speaker,
      text,
      replySpeaker,
      reply,
      mood,
      // Backward-compatible fields for cinema subtitle bar & legacy callers
      tag,
      zh: text,
      en: replyLine || tag,
    };
  });
}

function wrapMixedText(ctx, text, maxWidth, maxLines = 3) {
  if (!text) return [];
  const chars = Array.from(text);
  const lines = [];
  let line = '';

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      if (line) lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const probe = line + ch;
    if (ctx.measureText(probe).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch === ' ' ? '' : ch;
      if (lines.length >= maxLines) {
        // Append clean ellipsis to last kept line if truncated
        let last = lines[maxLines - 1];
        while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
          last = last.slice(0, -1);
        }
        lines[maxLines - 1] = `${last}…`;
        return lines;
      }
    } else {
      line = probe;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  return lines;
}

function getMoodGlowPalette(mood, isDepart) {
  const m = (mood || '').toLowerCase();
  if (isDepart) {
    if (m === 'grateful' || m === 'warm' || m === 'dawn') {
      return {
        dot: '#F0CBB6',
        glow: 'rgba(232, 192, 174, 0.19)',
        accent: 'rgba(222, 206, 200, 0.88)',
        accentSoft: 'rgba(206, 218, 238, 0.36)',
      };
    }
    return {
      dot: '#BCD8FA',
      glow: 'rgba(176, 208, 245, 0.17)',
      accent: 'rgba(202, 222, 248, 0.88)',
      accentSoft: 'rgba(192, 214, 242, 0.36)',
    };
  }

  if (m === 'funny' || m === 'playful' || m === 'cute' || m === 'tease') {
    return {
      dot: '#7DF0D8',
      glow: 'rgba(94, 232, 204, 0.20)',
      accent: 'rgba(176, 246, 232, 0.92)',
      accentSoft: 'rgba(124, 224, 206, 0.38)',
    };
  }
  if (m === 'healing' || m === 'calm' || m === 'night' || m === 'comfort' || m === 'tender') {
    return {
      dot: '#78DCFC',
      glow: 'rgba(90, 206, 244, 0.19)',
      accent: 'rgba(176, 236, 252, 0.92)',
      accentSoft: 'rgba(128, 214, 242, 0.38)',
    };
  }
  return {
    dot: '#6EEBD0',
    glow: 'rgba(72, 220, 198, 0.22)',
    accent: 'rgba(174, 246, 232, 0.92)',
    accentSoft: 'rgba(116, 222, 208, 0.40)',
  };
}

function paintChatCardTexture(ctx, record, totalCount, isDepart, cardStamp = '21世纪浪漫主义者') {
  const W = 512;
  const H = 300;
  ctx.clearRect(0, 0, W, H);

  const palette = getMoodGlowPalette(record.mood, isDepart);

  // Translucent frosted glass backdrop (Melody: sapphire-blue -> emerald-teal gradient; Depart: cool blue-hour)
  const bg = ctx.createLinearGradient(0, 0, isDepart ? W * 0.28 : W * 0.72, H);
  if (isDepart) {
    bg.addColorStop(0, 'rgba(9, 18, 35, 0.90)');
    bg.addColorStop(0.54, 'rgba(16, 28, 50, 0.85)');
    bg.addColorStop(1, 'rgba(46, 40, 56, 0.88)');
  } else {
    bg.addColorStop(0, 'rgba(5, 19, 38, 0.90)');
    bg.addColorStop(0.54, 'rgba(9, 38, 54, 0.85)');
    bg.addColorStop(1, 'rgba(14, 62, 60, 0.88)');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft poetic bottom-center mood glow
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.92, 10, W * 0.5, H * 0.92, W * 0.64);
  glow.addColorStop(0, palette.glow);
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Architectural hairline inner rounded frame
  const padX = 16;
  const padY = 14;
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(padX, padY, W - padX * 2, H - padY * 2, 12);
  ctx.stroke();

  // Crisp subtle corner bracket ticks
  const tick = 10;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX + 4, padY + tick + 4); ctx.lineTo(padX + 4, padY + 4); ctx.lineTo(padX + tick + 4, padY + 4);
  ctx.moveTo(W - padX - tick - 4, padY + 4); ctx.lineTo(W - padX - 4, padY + 4); ctx.lineTo(W - padX - 4, padY + tick + 4);
  ctx.moveTo(padX + 4, H - padY - tick - 4); ctx.lineTo(padX + 4, H - padY - 4); ctx.lineTo(padX + tick + 4, H - padY - 4);
  ctx.moveTo(W - padX - tick - 4, H - padY - 4); ctx.lineTo(W - padX - 4, H - padY - 4); ctx.lineTo(W - padX - 4, H - padY - tick - 4);
  ctx.stroke();

  // Header: tiny glowing dot + `date · speaker` tag + archive number
  const headY = 40;
  ctx.fillStyle = palette.dot;
  ctx.beginPath();
  ctx.arc(34, headY, 3.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.accent;
  ctx.font = '500 13.5px ui-monospace, "SF Mono", "PingFang SC", "Microsoft YaHei", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const headerTag = [record.date, record.speaker].filter(Boolean).join(' · ') || cardStamp;
  ctx.fillText(headerTag, 46, headY);

  ctx.fillStyle = palette.accentSoft;
  ctx.font = '500 12px ui-monospace, "SF Mono", Consolas, monospace';
  ctx.textAlign = 'right';
  const numStr = `#${String(record.index + 1).padStart(2, '0')} / ${String(totalCount).padStart(2, '0')}`;
  ctx.fillText(numStr, W - 30, headY);

  // Hairline header separator
  ctx.strokeStyle = palette.accentSoft;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(30, 58);
  ctx.lineTo(W - 30, 58);
  ctx.stroke();

  const inkMain = isDepart ? '#F3F6FB' : '#FCF5EA';
  const inkReply = isDepart ? 'rgba(224, 235, 248, 0.84)' : 'rgba(248, 236, 218, 0.86)';
  const hasReply = Boolean(record.reply);

  // Main authentic chat quote in crisp Songti SC
  const textMaxW = W - 76;
  const quoteFontPx = hasReply ? (record.text.length > 22 ? 20 : 22) : (record.text.length > 24 ? 23 : 26);
  ctx.font = `400 ${quoteFontPx}px "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "SimSun", Georgia, serif`;
  const mainLines = wrapMixedText(ctx, record.text, textMaxW, hasReply ? 2 : 3);
  const lineStep = quoteFontPx + 11;

  ctx.save();
  // Crisp, 10x faster drop-shadow pass (avoids Canvas2D shadowBlur software Gaussian blur frame spikes!)
  const dropColor = isDepart ? 'rgba(4, 10, 22, 0.72)' : 'rgba(6, 14, 24, 0.72)';
  const drawSharpText = (str, x, y, fill) => {
    ctx.fillStyle = dropColor;
    ctx.fillText(str, x, y + 1.5);
    ctx.fillStyle = fill;
    ctx.fillText(str, x, y);
  };

  if (hasReply) {
    // Editorial two-turn chat exchange layout
    const quoteTopY = mainLines.length === 1 ? 104 : 90;
    const blockH = Math.max(26, mainLines.length * lineStep - 6);

    // Subtle glowing left quote accent bar
    ctx.fillStyle = palette.dot;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.roundRect(30, quoteTopY - quoteFontPx * 0.52, 2.6, blockH, 2);
    ctx.fill();
    ctx.globalAlpha = 1.0;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    mainLines.forEach((line, idx) => {
      drawSharpText(line, 44, quoteTopY + idx * lineStep, inkMain);
    });

    // Delicate inner chat turn divider
    const divY = quoteTopY + mainLines.length * lineStep + 6;
    ctx.strokeStyle = palette.accentSoft;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(44, divY);
    ctx.lineTo(W - 34, divY);
    ctx.stroke();
    ctx.globalAlpha = 1.0;

    // Indented reply block (`replySpeaker: reply`)
    const replyTopY = divY + 24;
    const replyPrefix = record.replySpeaker ? `${record.replySpeaker}：` : '↳ ';
    const replyFontPx = record.reply.length > 22 ? 17.5 : 19;
    ctx.font = `400 ${replyFontPx}px "Songti SC", "STSong", "Noto Serif SC", "Source Han Serif SC", "SimSun", Georgia, serif`;
    const replyLines = wrapMixedText(ctx, `${replyPrefix}${record.reply}`, W - 98, 2);
    const replyStep = replyFontPx + 9;

    // Faint indented reply guide bar
    ctx.fillStyle = palette.accentSoft;
    ctx.beginPath();
    ctx.roundRect(54, replyTopY - replyFontPx * 0.5, 2.2, Math.max(20, replyLines.length * replyStep - 6), 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    replyLines.forEach((line, idx) => {
      const y = replyTopY + idx * replyStep;
      if (idx === 0 && record.replySpeaker) {
        const spk = `${record.replySpeaker}：`;
        drawSharpText(spk, 66, y, palette.accent);
        const spkW = ctx.measureText(spk).width;
        drawSharpText(line.slice(spk.length), 66 + spkW, y, inkReply);
      } else {
        drawSharpText(line, 66, y, inkReply);
      }
    });
  } else {
    // Serene centered single-quote layout
    const totalH = (mainLines.length - 1) * lineStep;
    const startY = 152 - totalH * 0.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    mainLines.forEach((line, idx) => {
      drawSharpText(line, W * 0.5, startY + idx * lineStep, inkMain);
    });

    // Subtle decorative center diamond below quote
    const ornamentY = Math.min(238, startY + totalH + 34);
    ctx.strokeStyle = palette.accentSoft;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(W * 0.5 - 46, ornamentY);
    ctx.lineTo(W * 0.5 - 8, ornamentY);
    ctx.moveTo(W * 0.5 + 8, ornamentY);
    ctx.lineTo(W * 0.5 + 46, ornamentY);
    ctx.stroke();
    ctx.fillStyle = palette.dot;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, ornamentY - 3.5);
    ctx.lineTo(W * 0.5 + 3.5, ornamentY);
    ctx.lineTo(W * 0.5, ornamentY + 3.5);
    ctx.lineTo(W * 0.5 - 3.5, ornamentY);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Footer micro-archive line (clean brand stamp — zero "MEMOIR" wording)
  ctx.fillStyle = palette.accentSoft;
  ctx.font = '500 10.5px ui-monospace, "SF Mono", Consolas, monospace';
  ctx.textAlign = 'left';
  const MOOD_ZH = {
    playful: '趣事',
    funny: '拌嘴',
    warm: '暖意',
    sweet: '心动',
    romantic: '晚风',
    cozy: '晚安',
    healing: '微光',
    tender: '轻柔',
    quiet: '静夜',
    bittersweet: '微凉',
    nostalgic: '旧雪',
    grateful: '致谢',
  };
  ctx.font = '400 12px "Songti SC", "STSong", "Noto Serif SC", Georgia, serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(cardStamp, 30, H - 27);
  ctx.textAlign = 'right';
  const moodKey = String(record.mood || '').toLowerCase();
  ctx.fillText(MOOD_ZH[moodKey] || (isDepart ? '微光' : '心动'), W - 30, H - 27);
}

// ---------------------------------------------------------------------------
// Gently Curved Optical Glass Chat-Slip Geometry (512:300 aspect ratio)
// ---------------------------------------------------------------------------

function createCurvedCardGeometry(width = 1.24, height = 0.726) {
  const geo = new THREE.PlaneGeometry(width, height, 18, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const nx = x / (width * 0.5);
    pos.setZ(i, -0.032 * nx * nx);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Exported Factory: createMemoirGallery({ mode = 'melody' })
// 30-Card Simultaneous 360° Living Chat-Memoir Torrent Cycling All Real Records
// ---------------------------------------------------------------------------

export function createMemoirGallery({ mode = 'melody', records: customRecords = null, cardStamp = '21世纪浪漫主义者' } = {}) {
  const isDepart = mode === 'depart';
  const records = normalizeRecords(isDepart ? 'depart' : 'melody', customRecords);
  const totalRecords = records.length;
  const POOL_SIZE = isDepart ? Math.min(30, totalRecords) : 30;
  const rand = mulberry32(isDepart ? 90427 : 31809);

  const group = new THREE.Group();
  group.name = 'MemoirTorrentGallery';

  const cardGeo = createCurvedCardGeometry(1.24, 0.726);
  const rimColor = new THREE.Color(isDepart ? '#BFD8F8' : '#6AEAD4');
  const emberColor = new THREE.Color(isDepart ? '#FFE0B8' : '#78F5D4');
  const glassTint = new THREE.Color(isDepart ? '#0b172b' : '#061d2c');

  const slots = [];
  const hitMeshes = [];
  const dissolvedRecordIds = new Set();

  // Separate Hero Focus (default false) from Perpetual Surging Torrent (always true from Frame 1!)
  let heroFocused = false;
  const torrentActive = true;
  const torrentBlend = 1.0;
  let heroModeBlend = 0.0;
  let focusedRecordIndex = 0;
  let focusedSlotIndex = 0;
  let hoveredSlotIndex = -1;
  let nextStreamCursor = 0;
  let threadPulseBoost = 0.45;
  let autoWaveTimer = 1.25;
  let lastNaturalRippleTime = -99;
  let hasInitializedFrame = false;
  let lastCameraAzimuth = 0;
  const heroWorldPos = new THREE.Vector3(0, 1.92, 2.2);

  function getRemainingCount() {
    return Math.max(0, totalRecords - dissolvedRecordIds.size);
  }

  function countActiveVisibleSlots() {
    let n = 0;
    for (let i = 0; i < POOL_SIZE; i++) {
      if (!slots[i].dissolved && !slots[i].dissolving && slots[i].mesh.visible) n += 1;
    }
    return n;
  }

  function nextUnseenRecordIndex(avoidIdx = -1) {
    if (isDepart && dissolvedRecordIds.size >= totalRecords) {
      return -1;
    }
    const remaining = getRemainingCount();
    for (let tries = 0; tries < totalRecords; tries++) {
      const idx = nextStreamCursor % totalRecords;
      nextStreamCursor = (nextStreamCursor + 1) % totalRecords;
      if (dissolvedRecordIds.size < totalRecords && dissolvedRecordIds.has(idx)) continue;
      if (idx === avoidIdx && remaining > 1) continue;
      return idx;
    }
    if (isDepart) {
      for (let i = 0; i < totalRecords; i++) {
        if (!dissolvedRecordIds.has(i) && (i !== avoidIdx || remaining <= 1)) {
          return i;
        }
      }
      return -1;
    }
    const idx = nextStreamCursor % totalRecords;
    nextStreamCursor = (nextStreamCursor + 1) % totalRecords;
    return idx;
  }

  function assignRecordToSlot(slot, recordIndex, { deferPaint = false } = {}) {
    const safeIdx = ((recordIndex % totalRecords) + totalRecords) % totalRecords;
    if (slot.recordIndex === safeIdx && slot.painted) return slot.record;
    const rec = records[safeIdx];
    slot.recordIndex = safeIdx;
    slot.record = rec;

    slot.mesh.userData.memoirIndex = safeIdx;
    slot.mesh.userData.memoirSlot = slot.slotIndex;
    slot.mesh.userData.memoirItem = { ...rec };

    if (deferPaint) {
      slot.painted = false;
      slot.mesh.visible = false;
      return rec;
    }

    slot.painted = true;
    paintChatCardTexture(slot.ctx, rec, totalRecords, isDepart, cardStamp);
    slot.tex.needsUpdate = true;
    slot.mesh.visible = !slot.dissolved;
    return rec;
  }

  // Paint 8 cards synchronously for immediate Frame-0 magic; lazily paint remaining 22 cards (2/frame)
  // while the opening curtain reveals -> eliminates Frame-0 Canvas2D & GPU mipmap upload stall!
  const INITIAL_SYNC_PAINT = 8;

  // Pre-allocate 30 simultaneous glowing 3D curved glass cards with reusable 512x300 CanvasTextures
  for (let i = 0; i < POOL_SIZE; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Card canvas unavailable');

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;

    const uniforms = {
      uMap: { value: tex },
      uTime: { value: 0 },
      uSeed: { value: i * 1.6180339 + 0.37 },
      uFocus: { value: 0 },
      uHover: { value: 0 },
      uSurge: { value: 0.18 },
      uOpacity: { value: 0.0 },
      uDissolve: { value: 0 },
      uRimColor: { value: rimColor.clone() },
      uEmberColor: { value: emberColor.clone() },
      uGlassTint: { value: glassTint.clone() },
      uAudioLevel: { value: 0 },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: CARD_VERTEX_SHADER,
      fragmentShader: CARD_FRAGMENT_SHADER,
      uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const mesh = new THREE.Mesh(cardGeo, mat);
    mesh.renderOrder = 8;
    group.add(mesh);
    hitMeshes.push(mesh);

    // Golden-angle 360° distribution so the entire ocean-to-sky galaxy is alive from Frame 1
    const goldenAngle = (i * 2.399963229728653) % (Math.PI * 2);
    const vortexRadius = 3.05 + ((i * 0.61803398875) % 1.0) * 3.70; // [3.05 .. 6.75]
    const vortexY = 0.22 + (i / POOL_SIZE) * 5.20; // [0.22 .. 5.42]

    const slot = {
      slotIndex: i,
      recordIndex: -1,
      record: null,
      painted: false,
      canvas,
      ctx,
      tex,
      mesh,
      mat,
      uniforms,

      // Perpetual 360° surging ocean-to-sky vortex state
      vortexAngle: goldenAngle,
      vortexAngularVel: 0.068 + rand() * 0.082,
      vortexRadius,
      vortexY,
      vortexRiseSpeed: 0.27 + rand() * 0.25,
      surgeVelocity: 0.18 + rand() * 0.22,
      surgeDelay: 0,
      surgeGlow: 0.22 + (i % 5 === 0 ? 0.35 : 0.0),
      pendingLaunchEvent: false,
      pendingLaunchIsSurge: false,

      // Smooth animation blends
      bobSpeed: 0.50 + (i % 4) * 0.12,
      bobPhase: rand() * Math.PI * 2,
      focusAmount: 0,
      hoverAmount: 0,
      dissolving: false,
      dissolved: false,
      dissolveFromHero: false,
      dissolveAnchor: new THREE.Vector3(),
      dissolveProgress: 0,
      sparkAccum: 0,
      baseScale: 1.04 + rand() * 0.18, // [1.04 .. 1.22] luminous readable 3D chat slips
    };

    const initialRecIdx = nextUnseenRecordIndex();
    assignRecordToSlot(slot, initialRecIdx, { deferPaint: i >= INITIAL_SYNC_PAINT });

    // Set initial world position directly in the perpetual 360° surging torrent
    const initExpand = 1.0 + smoothstep(0.0, 5.6, slot.vortexY) * 0.08;
    mesh.position.set(
      Math.cos(slot.vortexAngle) * slot.vortexRadius * initExpand,
      slot.vortexY,
      Math.sin(slot.vortexAngle) * slot.vortexRadius * initExpand,
    );
    mesh.scale.setScalar(slot.baseScale);

    slots.push(slot);
  }

  // Luminous 360° Helical Musubi Starlight Thread weaving around the sanctuary
  const threadSamples = 180;
  const threadPositions = new Float32Array((threadSamples + 1) * 3);
  const threadT = new Float32Array(threadSamples + 1);
  for (let i = 0; i <= threadSamples; i++) {
    threadT[i] = i / threadSamples;
  }

  const threadGeo = new THREE.BufferGeometry();
  threadGeo.setAttribute('position', new THREE.BufferAttribute(threadPositions, 3));
  threadGeo.setAttribute('aT', new THREE.BufferAttribute(threadT, 1));

  const threadUniforms = {
    uTime: { value: 0 },
    uBaseColor: { value: new THREE.Color(isDepart ? '#8AB8E8' : '#56DFC8') },
    uPulseColor: { value: new THREE.Color(isDepart ? '#DCEFFF' : '#C4FFF2') },
    uOpacity: { value: 0.28 },
    uPulseBoost: { value: 0.35 },
  };

  const threadMat = new THREE.ShaderMaterial({
    vertexShader: THREAD_VERTEX_SHADER,
    fragmentShader: THREAD_FRAGMENT_SHADER,
    uniforms: threadUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });

  const threadLine = new THREE.Line(threadGeo, threadMat);
  threadLine.frustumCulled = false;
  threadLine.renderOrder = 6;
  threadLine.visible = isDepart;
  group.add(threadLine);

  // -------------------------------------------------------------------------
  // Internal Slot Helpers
  // -------------------------------------------------------------------------

  function findSlotForRecord(recordIndex) {
    for (let i = 0; i < POOL_SIZE; i++) {
      if (slots[i].recordIndex === recordIndex && !slots[i].dissolving && !slots[i].dissolved) {
        return i;
      }
    }
    return -1;
  }

  function pickRecyclableSlot(excludeSlot = -1) {
    // Prefer a slot near the top of its cycle or furthest from focus so repaint feels seamless
    let bestIdx = (excludeSlot + 1) % POOL_SIZE;
    let bestScore = -1e9;
    for (let i = 0; i < POOL_SIZE; i++) {
      if (i === excludeSlot) continue;
      const s = slots[i];
      if (s.dissolving) continue;
      const score = s.vortexY + (s.dissolved ? 20 : 0) - s.focusAmount * 14 - s.hoverAmount * 8;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function pickSafeWaveAngle(slotOrder, totalInWave, cameraAzimuth = lastCameraAzimuth, scenicBias = true) {
    // Camera sits along `camSideAng = PI/2 - cameraAzimuth` in (cos, sin) XZ space,
    // looking across the island toward `behindKittensAng = -PI/2 - cameraAzimuth`.
    const behindKittensAng = -Math.PI * 0.5 - cameraAzimuth;
    const camSideAng = Math.PI * 0.5 - cameraAzimuth;
    const scenicQuota = scenicBias ? Math.min(4, Math.max(1, Math.ceil(totalInWave * 0.6))) : 0;

    let ang;
    if (slotOrder < scenicQuota) {
      const denom = Math.max(1, scenicQuota - 1);
      const t = scenicQuota === 1 ? (rand() - 0.5) * 1.4 : (slotOrder / denom - 0.5) * 2.35;
      ang = behindKittensAng + t + (rand() - 0.5) * 0.24;
    } else {
      ang = ((slotOrder / Math.max(1, totalInWave)) * Math.PI * 2) + rand() * 0.65;
    }

    // Steer clear of the direct camera-to-kitten sightline cone so emerging cards never block faces/lens
    const deltaCam = Math.atan2(Math.sin(ang - camSideAng), Math.cos(ang - camSideAng));
    if (Math.abs(deltaCam) < 0.68) {
      ang = camSideAng + (deltaCam >= 0 ? 0.78 : -0.78);
    }
    return ang;
  }

  function launchSlotFromOcean(
    slot,
    {
      angle,
      radius,
      delay = 0,
      boost = 0.85,
      isSurgeWave = false,
      glow = null,
      emitLaunchEvent = true,
      recordIndex = -1,
      deferPaint = false,
    } = {},
  ) {
    const avoidIdx = heroFocused ? focusedRecordIndex : -1;
    const nextIdx = recordIndex >= 0 ? recordIndex : nextUnseenRecordIndex(avoidIdx);
    if (nextIdx < 0) {
      slot.dissolving = false;
      slot.dissolved = true;
      slot.mesh.visible = false;
      return null;
    }
    slot.dissolving = false;
    slot.dissolved = false;
    slot.dissolveProgress = 0;
    slot.uniforms.uDissolve.value = 0;

    const rec = assignRecordToSlot(slot, nextIdx, { deferPaint });
    if (!deferPaint) slot.mesh.visible = true;

    slot.vortexAngle = typeof angle === 'number' ? angle : pickSafeWaveAngle(0, 1, lastCameraAzimuth, false);
    slot.vortexRadius = typeof radius === 'number' ? radius : 3.05 + rand() * 3.70;
    slot.vortexY = 0.04 + rand() * 0.18;
    slot.surgeVelocity = boost;
    slot.surgeDelay = delay;
    slot.surgeGlow = typeof glow === 'number' ? glow : (isSurgeWave ? 1.0 : 0.72);
    slot.pendingLaunchEvent = Boolean(emitLaunchEvent);
    slot.pendingLaunchIsSurge = Boolean(isSurgeWave);

    // Position card cleanly at its ocean emergence spot right away so it erupts upward!
    slot.mesh.position.set(
      Math.cos(slot.vortexAngle) * slot.vortexRadius,
      slot.vortexY,
      Math.sin(slot.vortexAngle) * slot.vortexRadius,
    );
    return rec;
  }

  function triggerWaveBurst(
    burstCount = 8,
    cameraAzimuth = lastCameraAzimuth,
    { isSurgeWave = true, stagger = 0.06, boostBase = 1.05, boostSpan = 0.52, glow = 1.0 } = {},
  ) {
    if (isDepart && dissolvedRecordIds.size >= totalRecords) {
      return null;
    }
    const lockedSlot = heroFocused ? focusedSlotIndex : -1;
    const maxAllowed = heroFocused ? POOL_SIZE - 2 : POOL_SIZE - 1;
    const count = clamp(Math.round(Number(burstCount) || 8), 1, maxAllowed);
    const allowResurrectDissolved = !isDepart || countActiveVisibleSlots() < getRemainingCount();

    // Select the highest-altitude / oldest slots so mid-sky cards currently being read NEVER pop abruptly!
    const candidates = [];
    for (let i = 0; i < POOL_SIZE; i++) {
      if (i === lockedSlot) continue;
      const s = slots[i];
      if (s.dissolving) continue;
      if (isDepart && s.dissolved && !allowResurrectDissolved) continue;
      const score =
        s.vortexY -
        s.surgeGlow * 2.2 -
        s.hoverAmount * 8.0 -
        s.focusAmount * 10.0 +
        (s.dissolved ? 20 : 0) +
        rand() * 0.25;
      candidates.push({ idx: i, score });
    }
    candidates.sort((a, b) => b.score - a.score);

    const chosen = candidates.slice(0, Math.min(count, candidates.length));
    let firstLaunchedRec = null;

    for (let k = 0; k < chosen.length; k++) {
      const slot = slots[chosen[k].idx];
      const ang = pickSafeWaveAngle(k, chosen.length, cameraAzimuth, true);
      const radius = 3.15 + (k % 4) * 0.86 + rand() * 0.58; // [3.15 .. 6.31]
      const delay = k * stagger;
      const boost = boostBase + rand() * boostSpan;
      const rec = launchSlotFromOcean(slot, {
        angle: ang,
        radius,
        delay,
        boost,
        isSurgeWave,
        glow,
        emitLaunchEvent: true,
        deferPaint: k > 0,
      });
      if (!firstLaunchedRec && rec) {
        firstLaunchedRec = rec;
      }
    }

    threadPulseBoost = Math.max(threadPulseBoost, isSurgeWave ? 1.32 : 0.58);
    return firstLaunchedRec;
  }

  // -------------------------------------------------------------------------
  // Public API — Hero Focus cleanly separated from Perpetual Surging Torrent
  // -------------------------------------------------------------------------

  function getItems() {
    return records.map((r) => ({ ...r }));
  }

  function isActive() {
    return heroFocused;
  }

  function isHeroFocused() {
    return heroFocused;
  }

  function isTorrentActive() {
    return torrentActive;
  }

  function getFocusedIndex() {
    return focusedRecordIndex;
  }

  function isDissolved(index) {
    const safeIdx = ((index % totalRecords) + totalRecords) % totalRecords;
    return dissolvedRecordIds.has(safeIdx);
  }

  function clearFocus() {
    if (!heroFocused) return false;
    heroFocused = false;

    // Guide the released card gently back into the scenic rising stream clear of kittens & lens
    const slot = slots[focusedSlotIndex];
    if (slot && !slot.dissolving && !slot.dissolved) {
      const sideSign = slot.slotIndex % 2 === 0 ? 1 : -1;
      const behindKittensAng = -Math.PI * 0.5 - lastCameraAzimuth;
      slot.vortexAngle = behindKittensAng + sideSign * (0.85 + rand() * 0.45);
      slot.vortexRadius = 3.85 + rand() * 1.35;
      slot.vortexY = clamp(slot.vortexY, 1.85, 3.25);
      slot.surgeGlow = Math.max(slot.surgeGlow, 0.35);
    }

    threadPulseBoost = Math.max(threadPulseBoost, 0.45);
    return false;
  }

  function setActive(next, cameraAzimuth = lastCameraAzimuth) {
    const val = Boolean(next);
    if (!val) {
      return clearFocus();
    }
    if (!heroFocused) {
      focus(focusedRecordIndex, { silentWave: true });
      if (typeof cameraAzimuth === 'number') {
        lastCameraAzimuth = cameraAzimuth;
      }
    }
    return heroFocused;
  }

  function toggle(forceState, cameraAzimuth = lastCameraAzimuth) {
    if (typeof forceState === 'boolean') {
      return setActive(forceState, cameraAzimuth);
    }
    return setActive(!heroFocused, cameraAzimuth);
  }

  function findNextUndissolved(fromIndex, step = 1) {
    for (let offset = 1; offset <= totalRecords; offset++) {
      const candidate = ((fromIndex + step * offset) % totalRecords + totalRecords) % totalRecords;
      if (!dissolvedRecordIds.has(candidate)) {
        return candidate;
      }
    }
    return -1;
  }

  function focus(index, { slotHint = -1 } = {}) {
    let safeIdx = ((index % totalRecords) + totalRecords) % totalRecords;
    if (isDepart) {
      if (dissolvedRecordIds.size >= totalRecords) {
        heroFocused = false;
        return null;
      }
      if (dissolvedRecordIds.has(safeIdx)) {
        const fallback = findNextUndissolved(safeIdx, 1);
        if (fallback < 0) {
          heroFocused = false;
          return null;
        }
        safeIdx = fallback;
      }
    } else {
      // Melody mode: restore if re-opening a previously dissolved record
      dissolvedRecordIds.delete(safeIdx);
    }

    focusedRecordIndex = safeIdx;
    heroFocused = true;
    threadPulseBoost = Math.max(threadPulseBoost, 0.95);

    let slotIdx = -1;
    if (
      slotHint >= 0 &&
      slotHint < POOL_SIZE &&
      slots[slotHint].recordIndex === safeIdx &&
      !slots[slotHint].dissolving
    ) {
      slotIdx = slotHint;
    } else {
      slotIdx = findSlotForRecord(safeIdx);
    }

    if (slotIdx < 0) {
      slotIdx = pickRecyclableSlot(focusedSlotIndex);
      const slot = slots[slotIdx];
      assignRecordToSlot(slot, safeIdx);
      slot.vortexY = 1.45;
      const behindAng = -Math.PI * 0.5 - lastCameraAzimuth;
      slot.vortexAngle = behindAng + (rand() - 0.5) * 0.9;
      slot.vortexRadius = 3.6;
      slot.mesh.position.set(
        Math.cos(slot.vortexAngle) * slot.vortexRadius,
        slot.vortexY,
        Math.sin(slot.vortexAngle) * slot.vortexRadius,
      );
    }

    const slot = slots[slotIdx];
    if (!slot.painted) assignRecordToSlot(slot, safeIdx);
    slot.dissolving = false;
    slot.dissolved = false;
    slot.dissolveProgress = 0;
    slot.uniforms.uDissolve.value = 0;
    slot.surgeDelay = 0;
    slot.surgeGlow = 0.88;
    slot.mesh.visible = true;
    focusedSlotIndex = slotIdx;

    return { ...records[safeIdx] };
  }

  function next() {
    if (isDepart) {
      const nextIdx = findNextUndissolved(focusedRecordIndex, 1);
      return nextIdx >= 0 ? focus(nextIdx) : null;
    }
    return focus((focusedRecordIndex + 1) % totalRecords);
  }

  function prev() {
    if (isDepart) {
      const prevIdx = findNextUndissolved(focusedRecordIndex, -1);
      return prevIdx >= 0 ? focus(prevIdx) : null;
    }
    return focus((focusedRecordIndex - 1 + totalRecords) % totalRecords);
  }

  function randomNext() {
    const candidates = [];
    for (let i = 0; i < totalRecords; i++) {
      if (i === focusedRecordIndex) continue;
      if (isDepart && dissolvedRecordIds.has(i)) continue;
      candidates.push(i);
    }
    if (candidates.length === 0) {
      if (isDepart) {
        return !dissolvedRecordIds.has(focusedRecordIndex) ? focus(focusedRecordIndex) : null;
      }
      return focus(focusedRecordIndex);
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    return focus(chosen);
  }

  // surge(count = 8, focusHero = true, cameraAzimuth = lastCameraAzimuth)
  // Backward compatible if a numeric cameraAzimuth is passed as 2nd arg.
  function surge(burstCount = 8, focusHero = true, cameraAzimuth = lastCameraAzimuth) {
    let shouldFocus = true;
    let az = lastCameraAzimuth;
    if (typeof focusHero === 'boolean') {
      shouldFocus = focusHero;
      if (typeof cameraAzimuth === 'number' && Number.isFinite(cameraAzimuth)) {
        az = cameraAzimuth;
      }
    } else if (typeof focusHero === 'number' && Number.isFinite(focusHero)) {
      az = focusHero;
      shouldFocus = true;
    }

    const count = clamp(Math.round(Number(burstCount) || 8), 1, POOL_SIZE - 2);
    const isMajorSurge = count >= 5;

    if (shouldFocus) {
      const nextHeroIdx = heroFocused
        ? nextUnseenRecordIndex(focusedRecordIndex)
        : nextUnseenRecordIndex(-1);
      const heroItem = focus(nextHeroIdx);
      triggerWaveBurst(count, az, {
        isSurgeWave: isMajorSurge,
        stagger: isMajorSurge ? 0.055 : 0.09,
        boostBase: isMajorSurge ? 1.05 : 0.86,
        boostSpan: isMajorSurge ? 0.55 : 0.38,
        glow: 1.0,
      });
      return heroItem;
    }

    // Erupt an extra wave cleanly into the endless sky WITHOUT popping up a Hero Focus card!
    const launched = triggerWaveBurst(count, az, {
      isSurgeWave: isMajorSurge,
      stagger: isMajorSurge ? 0.06 : 0.095,
      boostBase: isMajorSurge ? 1.02 : 0.85,
      boostSpan: isMajorSurge ? 0.50 : 0.36,
      glow: 0.92,
    });
    return launched ? { ...launched } : null;
  }

  function setHovered(slotOrRecordIndex) {
    if (typeof slotOrRecordIndex !== 'number' || slotOrRecordIndex < 0) {
      hoveredSlotIndex = -1;
      return;
    }
    if (slotOrRecordIndex < POOL_SIZE && slots[slotOrRecordIndex]) {
      hoveredSlotIndex = slotOrRecordIndex;
      return;
    }
    hoveredSlotIndex = findSlotForRecord(slotOrRecordIndex);
  }

  function dissolve(index) {
    const targetRecordIdx =
      typeof index === 'number'
        ? ((index % totalRecords) + totalRecords) % totalRecords
        : focusedRecordIndex;

    if (isDepart && dissolvedRecordIds.has(targetRecordIdx)) {
      return null;
    }

    let heroSlot = slots[focusedSlotIndex];
    if (!heroSlot || heroSlot.recordIndex !== targetRecordIdx) {
      const found = findSlotForRecord(targetRecordIdx);
      heroSlot = found >= 0 ? slots[found] : null;
    }
    if (!heroSlot && !isDepart) return null;

    if (heroSlot) {
      if (isDepart && heroFocused && heroSlot === slots[focusedSlotIndex]) {
        heroSlot.dissolveFromHero = true;
        heroSlot.dissolveAnchor.copy(heroWorldPos);
      } else {
        heroSlot.dissolveFromHero = false;
      }
      heroSlot.dissolving = true;
      heroSlot.dissolved = false;
      heroSlot.dissolveProgress = Math.max(heroSlot.dissolveProgress, 0.02);
      heroSlot.mesh.visible = true;
    }
    dissolvedRecordIds.add(targetRecordIdx);
    threadPulseBoost = 1.4;

    if (isDepart) {
      // Dissolve ONLY this viewed record (also fade any duplicate pool slot holding the same record)
      for (let i = 0; i < POOL_SIZE; i++) {
        const s = slots[i];
        if (s === heroSlot || s.dissolving || s.dissolved || !s.mesh.visible) continue;
        if (s.recordIndex === targetRecordIdx) {
          s.dissolving = true;
          s.dissolved = false;
          s.dissolveProgress = 0.02;
          s.mesh.visible = true;
        }
      }
      // Once ALL records have been viewed & dissolved, gracefully dissolve any remaining lingering cards
      if (dissolvedRecordIds.size >= totalRecords) {
        for (let i = 0; i < POOL_SIZE; i++) {
          const s = slots[i];
          if (s === heroSlot || s.dissolving || s.dissolved || !s.mesh.visible) continue;
          s.dissolving = true;
          s.dissolved = false;
          s.dissolveProgress = 0.04;
          s.mesh.visible = true;
        }
      }
    } else if (heroSlot) {
      // Melody mode: cascade a sympathetic stardust dissolve across 3 nearby surging vortex cards
      const heroPos = heroSlot.mesh.position;
      const nearby = [];
      for (let i = 0; i < POOL_SIZE; i++) {
        const s = slots[i];
        if (s === heroSlot || s.dissolving || s.dissolved || !s.mesh.visible) continue;
        nearby.push({ slot: s, distSq: s.mesh.position.distanceToSquared(heroPos) });
      }
      nearby.sort((a, b) => a.distSq - b.distSq);
      for (let k = 0; k < Math.min(3, nearby.length); k++) {
        const ns = nearby[k].slot;
        ns.dissolving = true;
        ns.dissolved = false;
        ns.dissolveProgress = 0.005;
        ns.mesh.visible = true;
      }
    }

    const dissolvedCount = dissolvedRecordIds.size;
    const remainingCount = getRemainingCount();
    return {
      index: targetRecordIdx,
      item: { ...records[targetRecordIdx] },
      dissolvedCount,
      remainingCount,
      allDissolved: remainingCount === 0,
    };
  }

  function dissolveAll() {
    for (let i = 0; i < totalRecords; i++) {
      dissolvedRecordIds.add(i);
    }
    heroFocused = false;
    for (let i = 0; i < POOL_SIZE; i++) {
      const s = slots[i];
      if (!s.dissolved && s.mesh.visible) {
        s.dissolving = true;
        s.dissolved = false;
        s.dissolveProgress = Math.max(s.dissolveProgress, 0.06);
      }
    }
    threadPulseBoost = 1.4;
    return {
      dissolvedCount: totalRecords,
      remainingCount: 0,
      allDissolved: true,
    };
  }

  function getFocusedMesh() {
    if (!heroFocused) return null;
    const c = slots[focusedSlotIndex];
    return c ? c.mesh : null;
  }

  function getHeroWorldPosition(target = new THREE.Vector3()) {
    const c = slots[focusedSlotIndex];
    if (heroFocused && c) {
      target.copy(c.mesh.position);
      return target;
    }
    return target.copy(heroWorldPos);
  }

  function getState() {
    return {
      active: heroFocused,
      heroFocused,
      torrentActive,
      focusedIndex: focusedRecordIndex,
      count: totalRecords,
      dissolvedCount: dissolvedRecordIds.size,
      remainingCount: getRemainingCount(),
      item: records[focusedRecordIndex] ? { ...records[focusedRecordIndex] } : null,
      dissolved: isDissolved(focusedRecordIndex),
      dissolving: Boolean(heroFocused && slots[focusedSlotIndex]?.dissolving),
    };
  }

  function update(dt, elapsed, camera, audioLevel = 0, callbacks = null) {
    const onDissolveSpark = typeof callbacks === 'function' ? callbacks : callbacks?.onDissolveSpark || null;
    const onCardLaunch = typeof callbacks === 'object' && callbacks ? callbacks.onCardLaunch || null : null;

    const snapInit = !hasInitializedFrame;
    hasInitializedFrame = true;

    heroModeBlend = snapInit
      ? (heroFocused ? 1.0 : 0.0)
      : damp(heroModeBlend, heroFocused ? 1.0 : 0.0, 4.2, dt);
    threadPulseBoost = Math.max(0, threadPulseBoost - dt * 1.05);

    // Compute Hero Inspection Pose cleanly above Mochi & Luna's ears from ANY 360° camera angle!
    if (camera) {
      camera.getWorldDirection(_camForward);
      _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      _camRight.crossVectors(_camForward, _camUp).normalize();
      lastCameraAzimuth = Math.atan2(camera.position.x, camera.position.z);

      const isPortrait = camera.aspect < 0.85;
      const heroDist = isPortrait ? 3.65 : 2.72;
      const heroLift = isPortrait ? 0.66 : 0.50;
      heroWorldPos
        .copy(camera.position)
        .addScaledVector(_camForward, heroDist)
        .addScaledVector(_camUp, heroLift);
    }

    // Perpetual Endless Rising Waves ("一直涌"): every ~2.2-3.0s launch 2-3 fresh real chat cards from the ocean!
    if (!snapInit && dt > 0 && dissolvedRecordIds.size < totalRecords) {
      autoWaveTimer -= dt;
      if (autoWaveTimer <= 0) {
        autoWaveTimer = 2.2 + rand() * 0.8;
        const waveCount = rand() < 0.5 ? 2 : 3;
        triggerWaveBurst(waveCount, lastCameraAzimuth, {
          isSurgeWave: false,
          stagger: 0.14,
          boostBase: 0.78,
          boostSpan: 0.36,
          glow: 0.76,
        });
      }
    }

    const audioGlow = clamp(audioLevel, 0, 1);

    // Lazily paint 2 deferred cards per frame until all 30 are live (finishes in ~0.18s with zero frame hitch!)
    if (!snapInit) {
      let paintedThisFrame = 0;
      for (let i = 0; i < POOL_SIZE && paintedThisFrame < 2; i++) {
        const s = slots[i];
        if (!s.painted && s.record && !s.dissolved) {
          s.painted = true;
          paintChatCardTexture(s.ctx, s.record, totalRecords, isDepart, cardStamp);
          s.tex.needsUpdate = true;
          s.mesh.visible = true;
          paintedThisFrame += 1;
        }
      }
    }

    for (let i = 0; i < POOL_SIZE; i++) {
      const s = slots[i];
      if (!s.painted) {
        s.mesh.visible = false;
        continue;
      }
      const isFocused = heroFocused && i === focusedSlotIndex;
      const isHovered = i === hoveredSlotIndex;

      s.focusAmount = snapInit ? (isFocused ? 1.0 : 0.0) : damp(s.focusAmount, isFocused ? 1.0 : 0.0, 4.8, dt);
      s.hoverAmount = snapInit ? 0.0 : damp(s.hoverAmount, isHovered ? 1.0 : 0.0, 8.2, dt);
      s.surgeGlow = Math.max(0, s.surgeGlow - dt * 0.42);

      // Process delayed ocean-eruption trigger (ripples + golden/silver stardust sparks)
      if (s.surgeDelay > 0) {
        s.surgeDelay = Math.max(0, s.surgeDelay - dt);
      } else if (s.pendingLaunchEvent) {
        s.pendingLaunchEvent = false;
        if (onCardLaunch) {
          _vLaunch.set(
            Math.cos(s.vortexAngle) * s.vortexRadius,
            0.06,
            Math.sin(s.vortexAngle) * s.vortexRadius,
          );
          onCardLaunch(_vLaunch, s.pendingLaunchIsSurge);
        }
      }

      // Stardust dissolve progression (slow poetic ~3.2s Depart stardust burn!)
      const isHeroDissolving = s.dissolving && s.dissolveFromHero;
      if (s.dissolving) {
        const dissolveRate = isDepart ? 0.31 : 0.44;
        s.dissolveProgress = Math.min(1.0, s.dissolveProgress + (callbacks?.visibleDt ?? dt) * dissolveRate);
        s.uniforms.uDissolve.value = s.dissolveProgress;

        s.sparkAccum += dt;
        const sparkInterval = isHeroDissolving ? 0.034 : (isDepart ? 0.056 : 0.072);
        if (onDissolveSpark && s.sparkAccum >= sparkInterval && s.dissolveProgress < 0.96) {
          s.sparkAccum = 0;
          const burstN = isHeroDissolving ? 2 : 1;
          const burnFrontY = (0.46 - s.dissolveProgress * 0.94) * 0.72;
          for (let b = 0; b < burstN; b++) {
            _vC.copy(s.mesh.position);
            _vC.addScaledVector(_camRight, (Math.random() - 0.5) * 1.18);
            _vC.y += burnFrontY + (Math.random() - 0.5) * 0.28;
            _vC.addScaledVector(_camForward, (Math.random() - 0.5) * 0.14);
            onDissolveSpark(_vC, s.dissolveProgress);
          }
        }

        if (s.dissolveProgress >= 1.0) {
          s.dissolving = false;
          s.dissolveFromHero = false;
          s.dissolved = true;
          if (!isDepart && !isFocused && dissolvedRecordIds.size < totalRecords) {
            // Recycle sympathetic wave card seamlessly back into the ocean torrent with a fresh record!
            launchSlotFromOcean(s, {
              angle: pickSafeWaveAngle(i % 4, 4, lastCameraAzimuth, false),
              radius: 3.15 + rand() * 3.55,
              boost: 0.52,
              isSurgeWave: false,
              glow: 0.65,
              emitLaunchEvent: true,
            });
          } else {
            s.mesh.visible = false;
          }
        }
      }

      // Advance continuous 360° rising ocean-to-sky galaxy
      if (s.surgeDelay <= 0 && !s.dissolved) {
        s.vortexAngle += (s.vortexAngularVel + s.surgeVelocity * 0.08) * dt;
        s.vortexY += (s.vortexRiseSpeed + s.surgeVelocity) * dt;
        s.surgeVelocity *= Math.exp(-1.55 * dt);

        if (s.vortexY > 5.65 && !isFocused && !s.dissolving) {
          if (isDepart && (dissolvedRecordIds.size >= totalRecords || countActiveVisibleSlots() > getRemainingCount())) {
            // Gracefully let the sky thin out and empty peacefully into pure snow & origami boats
            s.dissolved = true;
            s.mesh.visible = false;
          } else {
            // Seamlessly respawn at sea surface with the next undissolved real chat record!
            const allowRipple = elapsed - lastNaturalRippleTime > 0.52;
            if (allowRipple) lastNaturalRippleTime = elapsed;
            const nextAng = pickSafeWaveAngle(i % 5, 5, lastCameraAzimuth, false);
            launchSlotFromOcean(s, {
              angle: nextAng,
              radius: 3.05 + rand() * 3.70,
              boost: 0.55 + rand() * 0.38,
              isSurgeWave: false,
              glow: 0.68,
              emitLaunchEvent: allowRipple,
            });
          }
        }
      }

      // Compute 360° Perpetual Surging Vortex position (r ~3.0..6.8, y 0.0..5.65)
      const spiralExpand = 1.0 + smoothstep(0.0, 5.6, s.vortexY) * 0.08;
      const vx = Math.cos(s.vortexAngle) * s.vortexRadius * spiralExpand;
      const vz = Math.sin(s.vortexAngle) * s.vortexRadius * spiralExpand;
      const vy = s.vortexY + Math.sin(elapsed * (s.bobSpeed * 1.1) + s.bobPhase) * 0.11;

      _vA.set(vx, vy, vz);

      // Compute Rock-Solid Sightline & Lens Protection for ALL non-focused cards across ALL 360° orbit angles!
      let sightlineDim = 1.0;
      if (!isFocused && !isHeroDissolving && camera) {
        // (a) Fade cards smoothly to 0 before they can ever clip close to the camera lens (dist 2.2..3.6)
        const distToCam = _vA.distanceTo(camera.position);
        sightlineDim *= smoothstep(2.2, 3.6, distToCam);

        // (b) Keep the entire camera -> kittens (0, 0.9, 0.12) sightline corridor crystal-clear (perpDist 0.85..1.75)!
        _vSeg.subVectors(_vKittenCenter, camera.position);
        const segLenSq = Math.max(_vSeg.lengthSq(), 0.0001);
        _vD.subVectors(_vA, camera.position);
        const segT = _vD.dot(_vSeg) / segLenSq;
        if (segT >= 0.02 && segT <= 0.98) {
          _vC.copy(camera.position).addScaledVector(_vSeg, segT);
          _vD.subVectors(_vA, _vC);
          const perpDist = _vD.length();
          if (perpDist < 2.05) {
            const sideSign = _vD.dot(_camRight) >= 0 ? 1 : -1;
            const push = (2.05 - perpDist) * 0.95;
            _vA.addScaledVector(_camRight, sideSign * push);
            // Re-evaluate post-push perpendicular clearance for buttery fade
            _vD.subVectors(_vA, _vC);
            sightlineDim *= smoothstep(0.85, 1.75, _vD.length());
          }
        }

        // (c) Keep a clean radial sanctuary margin around Mochi & Luna themselves
        const distToKittens = _vA.distanceTo(_vKittenCenter);
        if (distToKittens < 2.25) {
          _vD.subVectors(_vA, _vKittenCenter);
          if (_vD.lengthSq() < 0.0001) _vD.copy(_camRight);
          _vD.normalize();
          _vA.copy(_vKittenCenter).addScaledVector(_vD, 2.25);
        }

        // (d) Clear the immediate Hero Focus card inspection halo ONLY when Hero Focus is active
        if (heroFocused) {
          const distToHero = _vA.distanceTo(heroWorldPos);
          if (distToHero < 1.72) {
            const push = (1.72 - distToHero) * 0.80;
            _vC.subVectors(_vA, heroWorldPos);
            if (_vC.lengthSq() < 0.001) _vC.copy(_camRight);
            _vC.normalize();
            _vA.addScaledVector(_vC, push);
            sightlineDim *= lerp(0.16, 1.0, smoothstep(0.58, 1.72, distToHero));
          }
        }
      }

      // Keep a dissolving Hero card pinned gently right in front of you as it drifts upward into stardust!
      if (isHeroDissolving) {
        _vA.copy(s.dissolveAnchor);
        _vA.y += s.dissolveProgress * 0.26;
        _vA.addScaledVector(_camForward, s.dissolveProgress * 0.28);
      } else {
        // Blend smoothly into Hero Inspection Pose when focused
        if (s.focusAmount > 0.002) {
          _vB.copy(heroWorldPos);
          _vB.y += Math.sin(elapsed * 1.12 + s.bobPhase) * 0.028;
          _vA.lerp(_vB, s.focusAmount);
        }

        // Drift upward toward dawn horizon while dissolving
        if (s.dissolving) {
          _vA.y += s.dissolveProgress * 0.56;
          _vA.z -= s.dissolveProgress * 0.72;
        }
      }

      if (snapInit) {
        s.mesh.position.copy(_vA);
      } else {
        const followRate = isFocused || isHeroDissolving ? 5.6 : (s.surgeVelocity > 0.35 ? 6.4 : 4.6);
        s.mesh.position.lerp(_vA, 1 - Math.exp(-followRate * dt));
      }

      // Pass-2 Guard on ACTUAL interpolated mesh position against lens/corridor intrusion during fast surges or 360° orbit!
      if (!isFocused && !isHeroDissolving && camera) {
        const meshDistCam = s.mesh.position.distanceTo(camera.position);
        sightlineDim *= smoothstep(2.2, 3.6, meshDistCam);

        _vSeg.subVectors(_vKittenCenter, camera.position);
        const segLenSqM = Math.max(_vSeg.lengthSq(), 0.0001);
        _vD.subVectors(s.mesh.position, camera.position);
        const segTM = _vD.dot(_vSeg) / segLenSqM;
        if (segTM >= 0.02 && segTM <= 0.98) {
          _vC.copy(camera.position).addScaledVector(_vSeg, segTM);
          const perpDistM = s.mesh.position.distanceTo(_vC);
          sightlineDim *= smoothstep(0.85, 1.75, perpDistM);
        }
      }

      // Orient cleanly toward camera from EVERY 360° orbit angle
      if (camera) {
        _lookMat.lookAt(camera.position, s.mesh.position, _camUp);
        _targetQuat.setFromRotationMatrix(_lookMat);

        if (s.focusAmount < 0.99) {
          const gentleYaw = Math.sin(elapsed * 0.45 + s.bobPhase) * 0.12 * (1 - s.focusAmount);
          const gentleRoll = Math.cos(elapsed * 0.38 + s.bobPhase) * 0.042 * (1 - s.focusAmount);
          _euler.set(0, gentleYaw, gentleRoll);
          _tiltQuat.setFromEuler(_euler);
          _targetQuat.multiply(_tiltQuat);
        }
        if (snapInit) {
          s.mesh.quaternion.copy(_targetQuat);
        } else {
          s.mesh.quaternion.slerp(_targetQuat, 1 - Math.exp(-6.2 * dt));
        }
      }

      // Smooth fade at bottom ocean emergence and top sky canopy exit
      const vortexEnvelope = smoothstep(0.02, 0.50, s.vortexY) * (1.0 - smoothstep(4.85, 5.65, s.vortexY));

      // Scale: clearly readable 1.04..1.22 in perpetual mode; softens gracefully behind focused Hero Card
      const focusScale = camera && camera.aspect < 0.85 ? 0.82 : 0.84;
      const perpetualScale = s.baseScale * (1.0 + s.surgeGlow * 0.06) + s.hoverAmount * 0.10;
      const bgFocusedScale = s.baseScale * (0.84 + s.surgeGlow * 0.08) + s.hoverAmount * 0.10;
      const swirlScale = lerp(perpetualScale, bgFocusedScale, heroModeBlend);
      const targetScale = isHeroDissolving ? focusScale : lerp(swirlScale, focusScale, s.focusAmount);
      const currScale = snapInit ? targetScale : damp(s.mesh.scale.x, targetScale, 6.2, dt);
      s.mesh.scale.setScalar(currScale);

      // Opacity: luminous & readable (0.78..0.90) by default when heroFocused === false;
      // recedes softly (0.48..0.72) behind a 0.96 Hero Focus card when inspecting a single memory!
      const perpetualOp = (0.78 + s.surgeGlow * 0.12) * vortexEnvelope * sightlineDim;
      const focusedBgOp = (0.48 + s.surgeGlow * 0.24) * vortexEnvelope * sightlineDim;
      const ambientOp = lerp(perpetualOp, focusedBgOp, heroModeBlend);
      const hoverBoost = s.hoverAmount * 0.16 * sightlineDim;
      const heroDissolveOp = 0.96 * (1.0 - smoothstep(0.84, 1.0, s.dissolveProgress));
      const targetOp = isHeroDissolving
        ? heroDissolveOp
        : lerp(clamp(ambientOp + hoverBoost, 0.0, 0.93), 0.96, s.focusAmount);

      const finalTargetOp = s.surgeDelay > 0 || s.dissolved ? 0.0 : targetOp;
      if (snapInit) {
        s.uniforms.uOpacity.value = finalTargetOp;
      } else {
        // Ultra-fast fade-out if a card enters the lens/kitten guard zone so it NEVER flashes in front of the camera!
        const opLambda =
          sightlineDim < 0.05
            ? 28.0
            : (finalTargetOp < s.uniforms.uOpacity.value ? 16.0 : 6.4);
        s.uniforms.uOpacity.value = damp(s.uniforms.uOpacity.value, finalTargetOp, opLambda, dt);
      }
      s.uniforms.uFocus.value = s.focusAmount;
      s.uniforms.uHover.value = s.hoverAmount;
      s.uniforms.uSurge.value = s.surgeGlow;
      s.uniforms.uTime.value = elapsed;
      s.uniforms.uAudioLevel.value = audioGlow;

      s.mesh.renderOrder = isFocused ? 15 : (s.surgeGlow > 0.35 ? 10 : 8);
    }

    // Update 360° Helical Musubi Starlight Thread on Depart only (Melody sky stays pure for Blue-Green Aurora!)
    if (isDepart) {
      const posAttr = threadGeo.attributes.position;
      const baseRad = 4.85;
      const turns = 2.0;
      for (let i = 0; i <= threadSamples; i++) {
        const t = i / threadSamples;
        const ang = t * Math.PI * 2 * turns + elapsed * 0.14;
        const r = baseRad + Math.sin(t * Math.PI * 6.0 + elapsed * 0.5) * 0.55;
        const y = 0.48 + t * 4.55 + Math.sin(t * Math.PI * 10.0 + elapsed * 0.9) * 0.14;
        posAttr.setXYZ(i, Math.cos(ang) * r, y, Math.sin(ang) * r);
      }
      posAttr.needsUpdate = true;

      threadUniforms.uTime.value = elapsed;
      const threadTargetOp =
        dissolvedRecordIds.size >= totalRecords ? 0.0 : heroFocused ? 0.38 : 0.28;
      threadUniforms.uOpacity.value = damp(threadUniforms.uOpacity.value, threadTargetOp, 3.4, dt);
      threadUniforms.uPulseBoost.value = threadPulseBoost + audioGlow * 0.35;
    }
  }

  function dispose() {
    cardGeo.dispose();
    threadGeo.dispose();
    threadMat.dispose();
    for (const s of slots) {
      s.mat.dispose();
      s.tex.dispose();
    }
  }

  return {
    group,
    hitMeshes,
    items: getItems(),
    getItems,
    isActive,
    isHeroFocused,
    isTorrentActive,
    getFocusedIndex,
    isDissolved,
    setActive,
    toggle,
    focus,
    clearFocus,
    next,
    prev,
    randomNext,
    surge,
    setHovered,
    dissolve,
    dissolveAll,
    getState,
    getHeroWorldPosition,
    getFocusedMesh,
    update,
    dispose,
  };
}

export default createMemoirGallery;
