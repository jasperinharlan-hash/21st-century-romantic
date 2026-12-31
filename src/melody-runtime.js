import { MelodyAudio, SCALE_HIGH } from './lib/audio.js';
import { getMoonPhase } from './lib/moon.js';
import { CinemaWorld3D } from './scene/world3d.js';
import { createTwinKittens } from './scene/kittens.js';

// ============================================================================
//  Shared Melody / Blurry 360° Minimalist Cinema Director
//  Always-On Piano BGM · Perpetual Surging Cards · Perpetual Lanterns
//  Duo Kitten Affection (贴贴 / 抱抱 / 碰尾巴 / 亲亲) · Falling Winter Snow
// ============================================================================

const THEME_COLORS = {
  dusk: '#05162e',
  midnight: '#020e1f',
  aurora: '#04152a',
};
const TAP_MOVE_THRESHOLD_PX = 8;
const DOUBLE_TAP_MS = 340;
const AMBIENT_SUBTITLE_INTERVAL_MS = 11000;
const DUO_INTERACTION_CYCLE = ['snuggle', 'hug', 'tailTouch', 'kiss'];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function isEditableElement(el) {
  if (!el || el.nodeType !== 1) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}


function formatCardSubtitle(item) {
  if (!item) return { zh: '', en: '' };
  const datePart = item.date ? `${item.date} · ` : '';
  const speakerPart = item.speaker ? `${item.speaker}：` : '';
  const body = item.text || item.zh || '';
  const zh = `${datePart}${speakerPart}${body}`.trim();
  const en = item.reply
    ? item.replySpeaker
      ? `${item.replySpeaker}：${item.reply}`
      : item.reply
    : '';
  return { zh, en };
}

export async function initMelodyExperience({ copy, commonCopy, records = null, cardStamp = '21世纪浪漫主义者' }) {
  const COPY = copy;
  const COMMON_COPY = commonCopy;
  const canvas = document.getElementById('webgl-canvas');
  if (!canvas) throw new Error('Cinema canvas unavailable');

  const audio = new MelodyAudio();
  audio.preloadBgm();

  // Give the luminous inline opening curtain one paint before 3D init starts.
  await new Promise((resolve) => requestAnimationFrame(resolve));

  // DOM References (100% matched to minimalist src/index.html)
  const introEl = document.getElementById('cinema-intro');
  const introKickerEl = introEl?.querySelector('.intro-kicker') || null;
  const introTitleEl = introEl?.querySelector('.intro-title') || null;
  const brandTitleEl = document.querySelector('.hud-tl .brand-title');
  const ephemerisEl = document.getElementById('ephemeris-line');
  const skyToggleBtn = document.getElementById('sky-toggle');
  const skyReadoutEl = document.getElementById('sky-readout');
  const themeMetaEl = document.getElementById('theme-color-meta');
  const audioToggleBtn = document.getElementById('audio-toggle');
  const eqBars = Array.from(document.querySelectorAll('.eq-bar'));
  const subtitleSectionEl = document.querySelector('.hud-bl');
  const subtitleZhEl = document.getElementById('subtitle-zh');
  const subtitleEnEl = document.getElementById('subtitle-en');
  const hintWhisperEl = document.getElementById('hint-whisper');
  const controlsNavEl = document.querySelector('.hud-br');
  const topLeftHudEl = document.querySelector('.hud-tl');
  const topRightHudEl = document.querySelector('.hud-tr');
  const playAstrolabeBtn = document.getElementById('play-astrolabe');
  const astroStars = Array.from(document.querySelectorAll('#play-astrolabe .astro-star'));
  const kittenDockEl = document.getElementById('kitten-dock');
  const kittenDockBtns = Array.from(document.querySelectorAll('#kitten-dock .kitten-dock-btn'));
  const cardBarEl = document.getElementById('memoir-bar');
  const cardPrevBtn = document.getElementById('memoir-prev-btn');
  const cardNextBtn = document.getElementById('memoir-next-btn');
  const cardCounterEl = document.getElementById('memoir-counter');
  const cardExitBtn = document.getElementById('memoir-exit-btn');
  const reticleEl = document.getElementById('reticle-cursor');
  const reticleCoreEl = reticleEl?.querySelector('.reticle-core') || null;
  const reticleTagEl = document.getElementById('reticle-tag');

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canUseReticle =
    Boolean(reticleEl) &&
    !prefersReducedMotion &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  // 1. Sync Static HTML Labels from Centralized SITE_COPY + Live Ephemeris
  const moon = getMoonPhase(new Date());

  function syncStaticCopyToDOM() {
    if (COPY.meta?.pageTitle) document.title = COPY.meta.pageTitle;
    const descMeta = document.querySelector('meta[name="description"]');
    if (descMeta && COPY.meta?.description) descMeta.setAttribute('content', COPY.meta.description);

    if (introKickerEl) introKickerEl.textContent = COPY.brand.introKicker;
    if (introTitleEl) introTitleEl.textContent = COPY.brand.introTitle;
    if (brandTitleEl) brandTitleEl.textContent = COPY.brand.title;
    if (ephemerisEl) {
      ephemerisEl.textContent = COPY.brand.ephemerisPrefix;
    }

    if (skyToggleBtn) skyToggleBtn.setAttribute('aria-label', COPY.hud.skyToggleAria);
    if (skyReadoutEl) skyReadoutEl.textContent = COPY.hud.initialSkyReadout;
    if (audioToggleBtn) audioToggleBtn.setAttribute('aria-label', COPY.hud.audioToggleAria);
    if (subtitleSectionEl) subtitleSectionEl.setAttribute('aria-label', COPY.hud.subtitlesSectionAria);
    if (hintWhisperEl) hintWhisperEl.textContent = COPY.hud.hintWhisper;
    if (controlsNavEl) controlsNavEl.setAttribute('aria-label', COPY.hud.controlsNavAria);

    if (playAstrolabeBtn) {
      playAstrolabeBtn.setAttribute('aria-label', COPY.buttons.playBgmAria || '播放背景音乐');
    }

    if (kittenDockEl && COPY.kittenDock?.regionAria) {
      kittenDockEl.setAttribute('aria-label', COPY.kittenDock.regionAria);
    }
    for (const btn of kittenDockBtns) {
      const type = btn.dataset.duo;
      const cfg = type ? COPY.kittenDock?.[type] : null;
      if (!cfg) continue;
      if (cfg.aria) btn.setAttribute('aria-label', cfg.aria);
      if (cfg.label) {
        const glyphEl = btn.querySelector('.kitten-dock-glyph');
        const labelEl = btn.querySelector('.kitten-dock-label');
        if (glyphEl && labelEl && cfg.label.startsWith('♡')) {
          glyphEl.textContent = '♡';
          labelEl.textContent = cfg.label.slice(1).trim();
        } else if (labelEl) {
          if (glyphEl) glyphEl.remove();
          labelEl.textContent = cfg.label;
        } else {
          btn.textContent = cfg.label;
        }
      }
    }

    if (cardBarEl) cardBarEl.setAttribute('aria-label', COPY.cardBar.regionAria);
    if (cardPrevBtn) cardPrevBtn.setAttribute('aria-label', COPY.cardBar.prevAria);
    if (cardNextBtn) cardNextBtn.setAttribute('aria-label', COPY.cardBar.nextAria);
    if (cardExitBtn) cardExitBtn.setAttribute('aria-label', COPY.cardBar.exitAria);
  }

  syncStaticCopyToDOM();

  const world = new CinemaWorld3D(canvas, {
    mode: 'melody',
    moonPhase: moon.phase,
    records,
    cardStamp,
  });
  const kittens = createTwinKittens({
    mode: 'melody',
    envMap: world.envMap,
  });
  world.attachKittens(kittens);

  // Lightweight QA / Debug Inspection Hooks
  window.__MELODY_WORLD__ = world;
  window.__MELODY_AUDIO__ = audio;
  window.__MELODY_KITTENS__ = kittens;
  window.__MELODY_COPY__ = COPY;

  // 3. Cinema State
  const ambientPool =
    Array.isArray(COPY.ambientSubtitles) && COPY.ambientSubtitles.length > 0
      ? COPY.ambientSubtitles
      : [COPY.subtitles.opening];

  let hasFirstGesture = false;
  let manualBgmPause = false;
  let lastPianoState = '';
  let ambientLyricIndex = 0;
  let nextAmbientSubtitleMs = performance.now() + AMBIENT_SUBTITLE_INTERVAL_MS;

  let joyCount = 0;
  let lastJoyMs = 0;
  let petSubtitleToggle = 0;
  let waterNotesPlayed = 0;
  let duoCycleIndex = 0;
  let lastActiveDuoType = null;
  let lastCatTapMs = 0;
  let dragCrossedKittenTriggered = false;

  // Kitten-Side Dock Safe-Bounds Cache (zero layout thrash inside 60fps RAF)
  let dockSafeTop = 88;
  let dockSafeBottom = 680;
  let dockHalfW = 132;
  let dockHalfH = 20;
  let lastDockX = NaN;
  let lastDockY = NaN;
  let lastDockOffscreen = false;

  // Subtitle & Quiet Cinema Mode state
  let lastSubtitleZh = '';
  let subtitleLockUntil = 0;
  let quietTimerId = 0;

  // Multi-pointer Orbit / Pinch / Tap Disambiguation State
  const activePointers = new Map();
  let isPinching = false;
  let wasPinchGesture = false;
  let lastPinchDist = 0;

  let isPointerDown = false;
  let activePointerId = null;
  let downHit = null;
  let activeHitType = 'sky';
  let downX = 0;
  let downY = 0;
  let lastMoveX = 0;
  let lastMoveY = 0;
  let movedDist = 0;
  let isOrbitDragging = false;
  let petEscalateTimerId = 0;
  let isPettingActive = false;
  let activePetSide = 'none';
  let lastDragRaycastMs = 0;
  let lastShimmerMs = 0;

  let reticleVisible = false;
  let reticleTargetX = window.innerWidth * 0.5;
  let reticleTargetY = window.innerHeight * 0.5;
  let reticleCoreX = reticleTargetX;
  let reticleCoreY = reticleTargetY;
  let reticleRingX = reticleTargetX;
  let reticleRingY = reticleTargetY;
  let lastHoverRaycastMs = 0;
  let currentReticleMode = 'default';
  let currentReticleTag = '';

  let cachedSkyReadout = '';
  let cachedSkyKey = '';

  // -------------------------------------------------------------------------
  //  Helpers: Subtitles, Quiet Mode, Astrolabe Stars, Sky Telemetry
  // -------------------------------------------------------------------------

  function showSubtitle(zh, en = '', { priority = false, holdMs = 0 } = {}) {
    if (!subtitleZhEl || !zh) return;
    const now = performance.now();
    if (!priority && now < subtitleLockUntil) return;
    if (zh === lastSubtitleZh && !priority) return;

    lastSubtitleZh = zh;
    if (holdMs > 0) {
      subtitleLockUntil = now + holdMs;
    }

    const frag = document.createDocumentFragment();
    const chars = Array.from(zh);
    for (let i = 0; i < chars.length; i += 1) {
      const span = document.createElement('span');
      span.className = 'sub-char';
      span.style.setProperty('--i', String(i));
      span.textContent = chars[i];
      frag.appendChild(span);
    }
    subtitleZhEl.replaceChildren(frag);
    if (subtitleEnEl) {
      subtitleEnEl.textContent = en || '';
    }
    refreshKittenDockBounds();
  }

  function refreshKittenDockBounds() {
    if (!kittenDockEl) return;
    const vw = Math.max(window.innerWidth, 1);
    const vh = Math.max(window.innerHeight, 1);

    const measuredW = kittenDockEl.offsetWidth;
    const measuredH = kittenDockEl.offsetHeight;
    if (measuredW > 0) dockHalfW = measuredW * 0.5;
    if (measuredH > 0) dockHalfH = measuredH * 0.5;

    let topObstacleBottom = 68;
    if (topLeftHudEl) {
      topObstacleBottom = Math.max(topObstacleBottom, topLeftHudEl.getBoundingClientRect().bottom);
    }
    if (topRightHudEl) {
      topObstacleBottom = Math.max(topObstacleBottom, topRightHudEl.getBoundingClientRect().bottom);
    }

    let bottomObstacleTop = vh - 110;
    if (subtitleSectionEl) {
      const subRect = subtitleSectionEl.getBoundingClientRect();
      if (subRect.height > 0) {
        bottomObstacleTop = Math.min(bottomObstacleTop, subRect.top);
      }
    }
    if (playAstrolabeBtn) {
      const astroRect = playAstrolabeBtn.getBoundingClientRect();
      if (astroRect.height > 0) {
        bottomObstacleTop = Math.min(bottomObstacleTop, astroRect.top);
      }
    }

    dockSafeTop = topObstacleBottom + 14 + dockHalfH;
    dockSafeBottom = bottomObstacleTop - 14 - dockHalfH;
    if (dockSafeBottom < dockSafeTop) {
      dockSafeBottom = dockSafeTop;
    }
    // Keep horizontal cache responsive to narrow viewports
    if (dockHalfW * 2 > vw - 32) {
      dockHalfW = Math.max(40, (vw - 32) * 0.5);
    }
  }

  function syncKittenDockPosition() {
    if (!kittenDockEl) return;
    const pos = world.getKittenDockScreenPos();
    const isOffscreen = !pos || !pos.visible;
    if (isOffscreen !== lastDockOffscreen) {
      lastDockOffscreen = isOffscreen;
      kittenDockEl.classList.toggle('is-offscreen', isOffscreen);
    }
    if (isOffscreen) return;

    const vw = Math.max(window.innerWidth, 1);
    const edgePad = 16;
    const minX = edgePad + dockHalfW;
    const maxX = vw - edgePad - dockHalfW;
    const cx = minX <= maxX ? clamp(pos.x, minX, maxX) : vw * 0.5;
    const cy = clamp(pos.y, dockSafeTop, dockSafeBottom);

    if (
      !Number.isFinite(lastDockX) ||
      Math.abs(cx - lastDockX) >= 0.25 ||
      Math.abs(cy - lastDockY) >= 0.25
    ) {
      lastDockX = cx;
      lastDockY = cy;
      kittenDockEl.style.setProperty('--dock-x', `${cx.toFixed(1)}px`);
      kittenDockEl.style.setProperty('--dock-y', `${cy.toFixed(1)}px`);
    }
  }

  function syncKittenDockState() {
    if (kittenDockBtns.length === 0) return;
    const state = world.getKittenInteractionState?.();
    const activeType = state && state.active ? state.type : null;
    if (activeType === lastActiveDuoType) return;
    lastActiveDuoType = activeType;
    for (const btn of kittenDockBtns) {
      const isMatch = Boolean(activeType) && btn.dataset.duo === activeType;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    }
  }

  function resetQuietTimer() {
    document.body.classList.remove('is-quiet');
    if (quietTimerId) {
      clearTimeout(quietTimerId);
      quietTimerId = 0;
    }
    if (isPointerDown || world.isMemoirActive()) return;
    quietTimerId = window.setTimeout(() => {
      if (!isPointerDown && !world.isMemoirActive()) {
        document.body.classList.add('is-quiet');
      }
    }, 5500);
  }

  function syncAstrolabeStars() {
    for (let i = 0; i < astroStars.length; i += 1) {
      const lit = i < joyCount;
      astroStars[i].classList.toggle('is-lit', lit);
      astroStars[i].dataset.lit = lit ? 'true' : 'false';
    }
  }

  function registerJoyInteraction() {
    const now = performance.now();
    if (now - lastJoyMs < 450) return;
    lastJoyMs = now;
    if (joyCount >= 5) return;
    joyCount += 1;
    syncAstrolabeStars();
  }

  function syncSkyTelemetry() {
    const sky = world.getSkyState();
    const phases = COPY.skyPhases || ['暮色初垂', '星月渐升', '月满中天', '极光漫野', '银河倾落'];
    const phaseIdx = clamp(Math.floor(clamp(sky.altitude, 0, 0.999) * phases.length), 0, phases.length - 1);
    const readout = phases[phaseIdx];
    if (readout !== cachedSkyReadout && skyReadoutEl) {
      cachedSkyReadout = readout;
      skyReadoutEl.textContent = readout;
    }
    if (sky.key !== cachedSkyKey) {
      cachedSkyKey = sky.key;
      document.documentElement.dataset.sky = sky.key;
      if (themeMetaEl && THEME_COLORS[sky.key]) {
        themeMetaEl.setAttribute('content', THEME_COLORS[sky.key]);
      }
    }
  }

  // -------------------------------------------------------------------------
  //  Perpetual Surging Real Chat Cards Focus Bar Sync
  // -------------------------------------------------------------------------

  function syncCardFocusUI({ playNote = false } = {}) {
    const state = world.getMemoirState();
    const active = Boolean(state.active);

    if (cardBarEl) cardBarEl.hidden = !active;
    document.body.classList.toggle('is-memoir-active', active);

    if (active) {
      document.body.classList.remove('is-quiet');
      if (quietTimerId) {
        clearTimeout(quietTimerId);
        quietTimerId = 0;
      }
      if (cardCounterEl) {
        const total = Math.max(1, state.count || 72);
        const digits = Math.max(2, String(total).length);
        const cur = String((state.focusedIndex || 0) + 1).padStart(digits, '0');
        const tot = String(total).padStart(digits, '0');
        cardCounterEl.textContent = `${cur} / ${tot}`;
      }
      if (state.item) {
        const formatted = formatCardSubtitle(state.item);
        showSubtitle(formatted.zh, formatted.en, {
          priority: true,
          holdMs: 5200,
        });
      }
      if (playNote) {
        const pitchIdx = (state.focusedIndex || 0) % SCALE_HIGH.length;
        audio.playNote(pitchIdx, {
          voice: pitchIdx % 2 === 0 ? 'harp' : 'piano',
          velocity: 0.52,
        });
        const pitchNorm = pitchIdx / (SCALE_HIGH.length - 1);
        kittens.triggerNoteReaction(pitchNorm);
        world.pulseMusic(pitchNorm);
      }
    } else {
      subtitleLockUntil = 0;
      const calm = ambientPool[ambientLyricIndex % ambientPool.length] || COPY.subtitles.opening;
      showSubtitle(calm.zh, calm.en || '', { priority: true, holdMs: 1800 });
      nextAmbientSubtitleMs = performance.now() + AMBIENT_SUBTITLE_INTERVAL_MS;
      resetQuietTimer();
    }
  }

  function focusCardAt(index) {
    unlockOnGesture();
    const prev = world.getMemoirState();
    if (prev.active && prev.focusedIndex === index) {
      stepNextCardFocus();
      return;
    }
    world.focusMemoir(index);
    syncCardFocusUI({ playNote: true });
  }

  function stepNextCardFocus() {
    unlockOnGesture();
    if (typeof world.randomNextMemoir === 'function') {
      world.randomNextMemoir();
    } else {
      world.nextMemoir();
    }
    syncCardFocusUI({ playNote: true });
  }

  function closeCardFocus() {
    if (typeof world.clearMemoirFocus === 'function') {
      world.clearMemoirFocus();
    } else {
      world.toggleMemoir(false);
    }
    syncCardFocusUI({ playNote: false });
  }

  // -------------------------------------------------------------------------
  //  Duo Kitten Affection Choreography (贴贴 / 抱抱 / 碰尾巴 / 亲亲)
  // -------------------------------------------------------------------------

  function triggerDuoKittenAction(requestedType = 'cycle') {
    unlockOnGesture();
    resetQuietTimer();
    stopPetting();

    let actionType = requestedType;
    if (requestedType === 'cycle') {
      actionType = DUO_INTERACTION_CYCLE[duoCycleIndex % DUO_INTERACTION_CYCLE.length];
      duoCycleIndex = (duoCycleIndex + 1) % DUO_INTERACTION_CYCLE.length;
    }

    const chosen =
      (typeof world.triggerKittenInteraction === 'function'
        ? world.triggerKittenInteraction(actionType)
        : kittens.triggerInteraction?.(actionType)) ||
      (actionType === 'auto' ? DUO_INTERACTION_CYCLE[0] : actionType);

    const chosenIdx = DUO_INTERACTION_CYCLE.indexOf(chosen);
    if (chosenIdx >= 0 && requestedType === 'auto') {
      duoCycleIndex = (chosenIdx + 1) % DUO_INTERACTION_CYCLE.length;
    }

    if (chosen === 'snuggle') {
      audio.playCatMrrp('center');
      audio.playNote(3, { voice: 'harp', velocity: 0.44 });
      world.pulseMusic(0.45);
    } else if (chosen === 'hug') {
      audio.playDuetBoopChord();
      audio.playCatMrrp('center');
      world.pulseMusic(0.62);
    } else if (chosen === 'tailTouch') {
      audio.playNote(4, { voice: 'harp', velocity: 0.46 });
      audio.playNote(6, { voice: 'harp', velocity: 0.44, delay: 0.14 });
      world.pulseMusic(0.74);
    } else {
      audio.playDuetBoopChord();
      window.setTimeout(() => audio.playCatMrrp('right'), 160);
      world.pulseMusic(0.84);
    }

    const line = COPY.duoInteractions?.[chosen] || COPY.duoInteractions?.snuggle;
    if (line?.zh) {
      showSubtitle(line.zh, line.en || '', {
        priority: true,
        holdMs: 3900,
      });
    }

    syncKittenDockState();
    registerJoyInteraction();
    return chosen;
  }

  // -------------------------------------------------------------------------
  //  Always-On Real Piano BGM & Pause-Default Astrolabe UI State
  // -------------------------------------------------------------------------

  function syncPlayAstrolabeUI() {
    // Always-on BGM mode: bottom-right pause control removed per user preference
  }

  function markFirstGesture() {
    if (!hasFirstGesture) {
      hasFirstGesture = true;
      hintWhisperEl?.classList.add('is-hidden');
      syncAudioToggleUI();
      refreshKittenDockBounds();
    }
  }

  function syncAudioToggleUI() {
    if (!audioToggleBtn) return;
    const muted = audio.isMuted();
    audioToggleBtn.classList.toggle('is-muted', muted);
    audioToggleBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
    audioToggleBtn.setAttribute(
      'aria-label',
      muted ? COPY.hud.audioUnmuteAria : COPY.hud.audioMuteAria,
    );
  }

  function unlockOnGesture() {
    audio.ensureAlwaysOnBgm();
    audio.unlock();
    markFirstGesture();
  }

  function ensureBgmOnAnyGesture(e) {
    const target = e?.target instanceof Element ? e.target : null;
    if (target?.closest('#boot-retry')) return;
    if (e?.type === 'keydown' && isEditableElement(e.target)) return;
    audio.ensureAlwaysOnBgm();
  }

  // Always-on BGM: any gesture guarantees immediate playback/recovery without pause lockouts
  canvas.addEventListener('pointerup', ensureBgmOnAnyGesture);
  window.addEventListener('touchend', ensureBgmOnAnyGesture, { passive: true });
  window.addEventListener('click', ensureBgmOnAnyGesture, { passive: true });
  window.addEventListener('keydown', ensureBgmOnAnyGesture);
  window.addEventListener('wheel', ensureBgmOnAnyGesture, { passive: true });

  // -------------------------------------------------------------------------
  //  Kitten Sibling Jealousy Callback
  // -------------------------------------------------------------------------

  kittens.onJealous((otherSide) => {
    audio.playCatMrrp(otherSide);
    showSubtitle(COPY.subtitles.jealousy.zh, COPY.subtitles.jealousy.en, {
      priority: true,
      holdMs: 3600,
    });
  });

  // -------------------------------------------------------------------------
  //  3D Canvas 360° Free Orbit + Pinch/Wheel Zoom + Disambiguated Interactions
  // -------------------------------------------------------------------------

  function clearInteractionTimers() {
    if (petEscalateTimerId) {
      clearTimeout(petEscalateTimerId);
      petEscalateTimerId = 0;
    }
  }

  function startPetting(side, intensity = 0.92) {
    isPettingActive = true;
    activePetSide = side;
    kittens.setPetting(side, intensity);
    audio.setPurr(true, side);

    const comfortLines = COPY.subtitles.petComfort || [];
    const line = comfortLines[petSubtitleToggle % Math.max(1, comfortLines.length)];
    petSubtitleToggle += 1;
    if (line) {
      showSubtitle(line.zh, line.en, { priority: true, holdMs: 3200 });
    }
    registerJoyInteraction();
  }

  function stopPetting() {
    if (!isPettingActive && activePetSide === 'none') return;
    isPettingActive = false;
    activePetSide = 'none';
    kittens.setPetting('none', 0);
    audio.setPurr(false);
  }

  function playWaterOrSkyNote(clientX, clientY, voice = 'harp') {
    const nx01 = clamp(clientX / Math.max(window.innerWidth, 1), 0, 1);
    const ny01 = clamp(1 - clientY / Math.max(window.innerHeight, 1), 0, 1);
    const pitchIdx = clamp(Math.floor(nx01 * SCALE_HIGH.length), 0, SCALE_HIGH.length - 1);
    const pan = (nx01 - 0.5) * 0.68;
    const velocity = clamp(0.42 + ny01 * 0.28, 0.36, 0.74);

    audio.playNote(pitchIdx, { voice, velocity, pan });
    const pitchNorm = pitchIdx / (SCALE_HIGH.length - 1);
    kittens.triggerNoteReaction(pitchNorm);
    world.pulseMusic(pitchNorm);

    waterNotesPlayed += 1;
    if (waterNotesPlayed === 4) {
      showSubtitle(COPY.subtitles.noteDuet.zh, COPY.subtitles.noteDuet.en, {
        priority: true,
        holdMs: 3000,
      });
    }
  }

  function getPinchDistance() {
    if (activePointers.size < 2) return 0;
    const iter = activePointers.values();
    const p1 = iter.next().value;
    const p2 = iter.next().value;
    return Math.hypot(p1.x - p2.x, p1.y - p2.y);
  }

  function endCanvasInteraction(e, wasCancelled = false) {
    if (e && typeof e.pointerId === 'number') {
      activePointers.delete(e.pointerId);
      try {
        canvas.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    } else {
      activePointers.clear();
    }

    if (activePointers.size < 2) {
      isPinching = false;
      lastPinchDist = 0;
    }

    if (wasPinchGesture) {
      if (activePointers.size === 0) {
        wasPinchGesture = false;
        isPointerDown = false;
        activePointerId = null;
        downHit = null;
        isOrbitDragging = false;
        reticleEl?.classList.remove('is-down');
        resetQuietTimer();
      }
      return;
    }

    if (!isPointerDown) return;
    if (e && activePointerId !== null && e.pointerId !== activePointerId) return;

    const hitType = activeHitType;
    const initialHit = downHit;
    const isTap = !wasCancelled && movedDist < TAP_MOVE_THRESHOLD_PX;
    const endX = e?.clientX ?? lastMoveX;
    const endY = e?.clientY ?? lastMoveY;

    clearInteractionTimers();
    isPointerDown = false;
    activePointerId = null;
    downHit = null;
    isOrbitDragging = false;

    if (hitType === 'moon') {
      world.endMoonDrag();
      if (isTap && world.isMemoirActive()) {
        stepNextCardFocus();
      }
    } else if (isTap && world.isMemoirActive()) {
      stopPetting();
      // While a card is expanded, tapping anywhere jumps straight to a random next memory (only × exits)
      stepNextCardFocus();
    } else if (hitType === 'cat-left' || hitType === 'cat-right') {
      const side = hitType === 'cat-left' ? 'left' : 'right';
      if (isTap && !isPettingActive && !dragCrossedKittenTriggered) {
        const now = performance.now();
        if (now - lastCatTapMs < DOUBLE_TAP_MS) {
          lastCatTapMs = 0;
          triggerDuoKittenAction('auto');
        } else {
          lastCatTapMs = now;
          kittens.triggerPoke(side);
          audio.playCatMrrp(side);
          showSubtitle(COPY.subtitles.earPoke.zh, COPY.subtitles.earPoke.en, {
            priority: true,
            holdMs: 3200,
          });
          registerJoyInteraction();
        }
      }
      stopPetting();
    } else if (isTap) {
      if (hitType === 'memoir' && initialHit) {
        focusCardAt(initialHit.index);
      } else if (hitType === 'water' && initialHit?.point) {
        world.spawnWaterRipple(initialHit.point, 1.0);
        playWaterOrSkyNote(endX, endY, 'harp');
        registerJoyInteraction();
      } else {
        const rippleX = clamp((initialHit?.point?.x || 0) * 0.38, -6, 6);
        world.spawnWaterRipple({ x: rippleX, y: 0, z: -2.0 }, 0.65);
        playWaterOrSkyNote(endX, endY, 'piano');
        registerJoyInteraction();
      }
    }

    dragCrossedKittenTriggered = false;
    world.endRibbon();
    reticleEl?.classList.remove('is-down');
    resetQuietTimer();
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    unlockOnGesture();
    resetQuietTimer();

    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    try {
      canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic events
    }

    if (activePointers.size >= 2) {
      isPinching = true;
      wasPinchGesture = true;
      lastPinchDist = getPinchDistance();
      clearInteractionTimers();
      stopPetting();
      world.endMoonDrag();
      world.endRibbon();
      isOrbitDragging = false;
      return;
    }

    isPointerDown = true;
    activePointerId = e.pointerId;
    downX = e.clientX;
    downY = e.clientY;
    lastMoveX = e.clientX;
    lastMoveY = e.clientY;
    movedDist = 0;
    isOrbitDragging = false;
    dragCrossedKittenTriggered = false;

    reticleEl?.classList.add('is-down');

    const hit = world.raycast(e.clientX, e.clientY);
    downHit = hit;
    activeHitType = hit.type;

    if (hit.type === 'moon') {
      world.setMoonDrag(e.clientX, e.clientY);
      const sky = world.getSkyState();
      audio.playHorizonShimmer(sky.altitude);
      lastShimmerMs = performance.now();
      showSubtitle(COPY.subtitles.moonDrag.zh, COPY.subtitles.moonDrag.en, {
        priority: true,
        holdMs: 3200,
      });
      registerJoyInteraction();
    } else if (hit.type === 'cat-left' || hit.type === 'cat-right') {
      const side = hit.type === 'cat-left' ? 'left' : 'right';
      clearInteractionTimers();
      petEscalateTimerId = window.setTimeout(() => {
        petEscalateTimerId = 0;
        if (
          isPointerDown &&
          !isPinching &&
          (activeHitType === 'cat-left' || activeHitType === 'cat-right')
        ) {
          startPetting(side, 0.92);
        }
      }, 220);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointers.size >= 2) {
      const dist = getPinchDistance();
      if (lastPinchDist > 0 && dist > 0) {
        const pinchStep = clamp((lastPinchDist - dist) * 0.018, -1.4, 1.4);
        if (Math.abs(pinchStep) > 0.002) {
          world.zoomBy(pinchStep);
        }
      }
      lastPinchDist = dist;
      resetQuietTimer();
      return;
    }

    if (wasPinchGesture || !isPointerDown || e.pointerId !== activePointerId) return;
    resetQuietTimer();

    const dx = e.clientX - lastMoveX;
    const dy = e.clientY - lastMoveY;
    lastMoveX = e.clientX;
    lastMoveY = e.clientY;
    movedDist = Math.max(movedDist + Math.hypot(dx, dy), Math.hypot(e.clientX - downX, e.clientY - downY));

    const now = performance.now();

    if (activeHitType === 'moon') {
      world.setMoonDrag(e.clientX, e.clientY);
      if (now - lastShimmerMs > 240) {
        lastShimmerMs = now;
        audio.playHorizonShimmer(world.getSkyState().altitude);
      }
      return;
    }

    if (activeHitType === 'cat-left' || activeHitType === 'cat-right') {
      if (dragCrossedKittenTriggered) return;
      const initialSide = activeHitType === 'cat-left' ? 'left' : 'right';
      if (!isPettingActive && movedDist >= TAP_MOVE_THRESHOLD_PX) {
        if (petEscalateTimerId) {
          clearTimeout(petEscalateTimerId);
          petEscalateTimerId = 0;
        }
        startPetting(initialSide, 0.95);
      }
      if (isPettingActive && now - lastDragRaycastMs > 60) {
        lastDragRaycastMs = now;
        const moveHit = world.raycast(e.clientX, e.clientY);
        const speedBoost = clamp(Math.hypot(dx, dy) / 28, 0, 0.18);
        if (moveHit.type === 'cat-left' || moveHit.type === 'cat-right') {
          const newSide = moveHit.type === 'cat-left' ? 'left' : 'right';
          if (newSide !== initialSide) {
            dragCrossedKittenTriggered = true;
            triggerDuoKittenAction('auto');
            return;
          }
          kittens.setPetting(activePetSide, clamp(0.82 + speedBoost, 0.78, 1.0));
        } else {
          kittens.setPetting(activePetSide, 0.72);
        }
      }
      return;
    }

    // Smooth unbounded 360° orbit drag anywhere on open sky, horizon, pier, water, or cards
    if (movedDist >= TAP_MOVE_THRESHOLD_PX) {
      isOrbitDragging = true;
      const dxNorm = dx / Math.max(window.innerWidth, 1);
      const dyNorm = dy / Math.max(window.innerHeight, 1);
      world.orbitBy(dxNorm, dyNorm);
    }
  });

  canvas.addEventListener('pointerup', (e) => endCanvasInteraction(e, false));
  canvas.addEventListener('pointercancel', (e) => endCanvasInteraction(e, true));
  canvas.addEventListener('lostpointercapture', (e) => endCanvasInteraction(e, true));

  // Mouse Wheel Smooth Spherical Zoom
  window.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 320 : 1;
      const pixelDelta = e.deltaY * modeScale;
      const zoomStep = clamp(pixelDelta * 0.0055, -1.2, 1.2);
      world.zoomBy(zoomStep);
      resetQuietTimer();
    },
    { passive: false },
  );

  // -------------------------------------------------------------------------
  //  Global Pointer Tracking, Reticle Morphing & First-Gesture Unlock
  // -------------------------------------------------------------------------

  function setReticleMode(mode, tag) {
    if (!reticleEl) return;
    if (mode !== currentReticleMode) {
      currentReticleMode = mode;
      reticleEl.dataset.mode = mode;
    }
    if (tag !== currentReticleTag && reticleTagEl) {
      currentReticleTag = tag;
      reticleTagEl.textContent = tag;
    }
  }


  window.addEventListener(
    'pointermove',
    (e) => {
      resetQuietTimer();
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
      const ny = -(e.clientY / Math.max(window.innerHeight, 1)) * 2 + 1;
      world.setPointerNDC(nx, ny);

      if (!canUseReticle || e.pointerType !== 'mouse') return;

      if (!reticleVisible) {
        reticleVisible = true;
        reticleCoreX = e.clientX;
        reticleCoreY = e.clientY;
        reticleRingX = e.clientX;
        reticleRingY = e.clientY;
        reticleEl.classList.add('is-visible');
      }

      const targetEl = e.target instanceof Element ? e.target : null;
      const interactiveBtn = targetEl?.closest(
        'button, a, [role="button"], .play-astrolabe, .kitten-dock-btn, .cinema-trigger, .hud-telemetry-btn, .audio-eq-btn, .memoir-nav-btn, .memoir-action-btn, .memoir-exit-btn',
      );

      if (interactiveBtn) {
        const rect = interactiveBtn.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        reticleTargetX = e.clientX + (cx - e.clientX) * 0.24;
        reticleTargetY = e.clientY + (cy - e.clientY) * 0.24;
        setReticleMode('ui', '');
        return;
      }

      reticleTargetX = e.clientX;
      reticleTargetY = e.clientY;

      if (isOrbitDragging) {
        setReticleMode('default', '');
        return;
      }

      const now = performance.now();
      if (now - lastHoverRaycastMs < 48) return;
      lastHoverRaycastMs = now;

      const hit = world.raycast(e.clientX, e.clientY);
      if (hit.type === 'memoir') {
        setReticleMode('memoir', COMMON_COPY.reticle.card);
      } else if (hit.type === 'cat-left' || hit.type === 'cat-right') {
        setReticleMode('cat', COMMON_COPY.reticle.cat);
      } else if (hit.type === 'moon') {
        setReticleMode('moon', COMMON_COPY.reticle.moon);
      } else if (hit.type === 'water') {
        setReticleMode('water', COMMON_COPY.reticle.water);
      } else {
        setReticleMode('default', '');
      }
    },
    { passive: true },
  );

  document.documentElement.addEventListener('pointerleave', () => {
    if (reticleVisible && reticleEl) {
      reticleVisible = false;
      reticleEl.classList.remove('is-visible', 'is-down');
    }
  });

  window.addEventListener('blur', () => {
    activePointers.clear();
    isPinching = false;
    wasPinchGesture = false;
    isPointerDown = false;
    stopPetting();
    world.endMoonDrag();
    world.endRibbon();
    if (reticleVisible && reticleEl) {
      reticleVisible = false;
      reticleEl.classList.remove('is-visible', 'is-down');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopPetting();
      world.endMoonDrag();
      world.endRibbon();
    }
  });

  // -------------------------------------------------------------------------
  //  UI Button Wiring (Ultra-Pure Gallery Controls)
  // -------------------------------------------------------------------------

  skyToggleBtn?.addEventListener('click', () => {
    unlockOnGesture();
    resetQuietTimer();
    const sky = world.cycleSkyPreset();
    audio.playHorizonShimmer(sky.altitude);
    syncSkyTelemetry();
    showSubtitle(COPY.subtitles.moonDrag.zh, COPY.subtitles.moonDrag.en, {
      priority: true,
      holdMs: 2800,
    });
    registerJoyInteraction();
  });

  audioToggleBtn?.addEventListener('click', () => {
    unlockOnGesture();
    resetQuietTimer();
    audio.setMuted(!audio.isMuted());
    syncAudioToggleUI();
  });

  for (const btn of kittenDockBtns) {
    btn.addEventListener('click', () => {
      const type = btn.dataset.duo || 'snuggle';
      triggerDuoKittenAction(type);
    });
  }

  window.addEventListener('resize', refreshKittenDockBounds, { passive: true });

  cardPrevBtn?.addEventListener('click', () => {
    unlockOnGesture();
    world.prevMemoir();
    syncCardFocusUI({ playNote: true });
  });

  cardNextBtn?.addEventListener('click', () => {
    stepNextCardFocus();
  });

  cardExitBtn?.addEventListener('click', () => {
    unlockOnGesture();
    closeCardFocus();
  });

  // -------------------------------------------------------------------------
  //  Keyboard Shortcuts (Guarded Outside Inputs; Only × Exits Card Focus)
  // -------------------------------------------------------------------------

  window.addEventListener('keydown', (e) => {
    resetQuietTimer();
    if (isEditableElement(e.target) || e.metaKey || e.ctrlKey || e.altKey) {
      return;
    }

    if (e.target.closest?.('button')) return;

    unlockOnGesture();

    if (world.isMemoirActive() && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Enter')) {
      e.preventDefault();
      if (e.key === 'ArrowLeft') {
        world.prevMemoir();
        syncCardFocusUI({ playNote: true });
      } else {
        stepNextCardFocus();
      }
      return;
    }

    if (e.key >= '1' && e.key <= '8') {
      const pitchIdx = Number(e.key) - 1;
      audio.playNote(pitchIdx, { voice: 'harp', velocity: 0.65 });
      const pitchNorm = pitchIdx / 7;
      kittens.triggerNoteReaction(pitchNorm);
      world.pulseMusic(pitchNorm);
      registerJoyInteraction();
      return;
    }

    const lower = e.key.toLowerCase();
    if (lower === 'k') {
      triggerDuoKittenAction('cycle');
    } else if (lower === 't') {
      const sky = world.cycleSkyPreset();
      audio.playHorizonShimmer(sky.altitude);
      syncSkyTelemetry();
      registerJoyInteraction();
    }
  });

  // -------------------------------------------------------------------------
  //  Unified HUD RAF Loop (Real-Time Audio Bands -> World + EQ + Ambient Lines)
  // -------------------------------------------------------------------------

  let lastHudMs = performance.now();
  function hudLoop(now) {
    window.requestAnimationFrame(hudLoop);
    if (document.hidden) {
      lastHudMs = now;
      return;
    }
    const dt = clamp((now - lastHudMs) / 1000, 0.001, 0.05);
    lastHudMs = now;

    // 1. Real-Time Piano BGM Status + Frequency Bands -> 3D World + 3-Bar EQ
    const bgmActive = audio.isBgmPlaying();
    const bgmWanted = audio.isBgmWanted();
    syncPlayAstrolabeUI();

    const bands = audio.getAudioBands();
    world.setAudioBands(bands);

    if (eqBars.length === 3 && !audio.isMuted()) {
      const awaitingGesture = bgmWanted && !bgmActive;
      const hasRealSignal = bgmActive || bands.rms > 0.01;
      const base = hasRealSignal ? 0.24 : awaitingGesture ? 0.20 : 0.16;
      const breath1 = hasRealSignal
        ? Math.sin(now * 0.0036) * 0.035
        : awaitingGesture
          ? 0.08 + Math.sin(now * 0.0024) * 0.06
          : 0;
      const breath2 = hasRealSignal
        ? -Math.sin(now * 0.0036) * 0.035
        : awaitingGesture
          ? 0.11 + Math.sin(now * 0.0031 + 1.1) * 0.07
          : 0;
      const breath3 = hasRealSignal
        ? Math.sin(now * 0.0036) * 0.028
        : awaitingGesture
          ? 0.07 + Math.sin(now * 0.0027 + 2.2) * 0.055
          : 0;
      const b1 = clamp(base + bands.bass * 0.78 + breath1, 0.16, 1.0);
      const b2 = clamp(base + 0.04 + bands.mid * 0.84 + breath2, 0.18, 1.0);
      const b3 = clamp(base + bands.high * 0.86 + breath3, 0.16, 1.0);
      eqBars[0].style.transform = `scaleY(${b1.toFixed(3)})`;
      eqBars[1].style.transform = `scaleY(${b2.toFixed(3)})`;
      eqBars[2].style.transform = `scaleY(${b3.toFixed(3)})`;
    }

    // 2. Gentle Ambient Poetic Subtitle Rotation
    if (
      !document.hidden &&
      !world.isMemoirActive() &&
      now >= subtitleLockUntil &&
      now >= nextAmbientSubtitleMs
    ) {
      ambientLyricIndex = (ambientLyricIndex + 1) % ambientPool.length;
      const line = ambientPool[ambientLyricIndex];
      if (line?.zh) {
        showSubtitle(line.zh, line.en || '');
      }
      nextAmbientSubtitleMs = now + AMBIENT_SUBTITLE_INTERVAL_MS;
    }

    // 3. Smooth dt-Normalized Reticle Cursor Tracking
    if (canUseReticle && reticleVisible && reticleEl) {
      const ringAlpha = 1 - Math.exp(-14 * dt);
      const coreAlpha = 1 - Math.exp(-38 * dt);
      reticleRingX += (reticleTargetX - reticleRingX) * ringAlpha;
      reticleRingY += (reticleTargetY - reticleRingY) * ringAlpha;
      reticleCoreX += (reticleTargetX - reticleCoreX) * coreAlpha;
      reticleCoreY += (reticleTargetY - reticleCoreY) * coreAlpha;

      reticleEl.style.transform = `translate3d(${reticleRingX.toFixed(2)}px, ${reticleRingY.toFixed(2)}px, 0)`;
      if (reticleCoreEl) {
        const dx = clamp(reticleCoreX - reticleRingX, -18, 18);
        const dy = clamp(reticleCoreY - reticleRingY, -18, 18);
        reticleCoreEl.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
      }
    }

    // 4. Live Sky Elevation & Preset Readout Sync
    syncSkyTelemetry();

    // 5. 3D-Projected Kitten-Side Affection Dock Position & Active Shimmer Sync
    syncKittenDockPosition();
    syncKittenDockState();
  }

  // -------------------------------------------------------------------------
  //  Initial Boot Sequence (Frame 0 Clean -> 0.7s Letterbox Open -> Subtitles)
  // -------------------------------------------------------------------------

  syncAstrolabeStars();
  syncAudioToggleUI();
  syncPlayAstrolabeUI();
  syncSkyTelemetry();
  refreshKittenDockBounds();
  syncKittenDockPosition();
  syncKittenDockState();

  let firstFrameRendered = false;
  let experienceRevealed = false;
  let introEntering = false;
  const introTapPromptEl = document.getElementById('intro-tap-prompt');

  function revealExperience() {
    if (experienceRevealed) return;
    experienceRevealed = true;
    introEl?.removeEventListener('click', enterFromIntroGesture);
    introEl?.removeEventListener('touchend', enterFromIntroGesture);
    window.removeEventListener('keydown', enterFromIntroGesture);
    world.setIntroHold(false);
    window.cinemaBoot.rendered();
    if (!lastSubtitleZh) showSubtitle(COPY.subtitles.opening.zh, COPY.subtitles.opening.en);
    window.setTimeout(() => audio.warmBgmRamCache(), 1000);
  }

  function enterFromIntroGesture(e) {
    if (experienceRevealed || introEntering) return;
    const target = e?.target instanceof Element ? e.target : null;
    if (target?.closest('#boot-retry')) return;
    if (e?.type === 'keydown' && isEditableElement(e.target)) return;
    introEntering = true;
    // Start BGM synchronously inside click/touchend/keydown so iOS/Chrome/Safari unlock audio immediately!
    const playPromise = audio.ensureAlwaysOnBgm();
    audio.unlock();
    markFirstGesture();
    if (!firstFrameRendered) return;
    if (audio.isBgmPlaying() || audio.isBgmBuffered()) {
      revealExperience();
      return;
    }
    // Still fetching first audio frames on slow network: wait briefly (<= 1.4s) so BGM + opening orbit start together!
    if (introTapPromptEl) introTapPromptEl.textContent = '正在唤醒琴声…';
    const fallbackTimer = window.setTimeout(revealExperience, 1400);
    Promise.resolve(playPromise).finally(() => {
      window.clearTimeout(fallbackTimer);
      revealExperience();
    });
  }

  introEl?.addEventListener('click', enterFromIntroGesture);
  introEl?.addEventListener('touchend', enterFromIntroGesture);
  window.addEventListener('keydown', enterFromIntroGesture);

  // Hold the 6.2s opening orbit until BGM is audible so visuals NEVER finish in silence!
  world.setIntroHold(true);
  world.start({
    onLost: window.cinemaBoot.lost,
    onError: window.cinemaBoot.fail,
    onFrame() {
      if (!firstFrameRendered) {
        firstFrameRendered = true;
        if (experienceRevealed || introEntering || audio.isBgmPlaying()) {
          revealExperience();
          return;
        }
        // Show tap prompt quickly (<= 350ms) if autoplay hasn't already succeeded so slow networks NEVER stall cover!
        const gesturePromptTimer = window.setTimeout(() => {
          if (!experienceRevealed && !introEntering && !audio.isBgmPlaying()) {
            window.cinemaBoot.awaitGesture?.();
          }
        }, 350);
        // Try instant autoplay first; if browser blocks unmuted autoplay (NotAllowedError),
        // show the delicate tap whisper on the moonlit cover so tap launches BGM + 360° orbit together!
        audio.ensureAlwaysOnBgm().then((started) => {
          window.clearTimeout(gesturePromptTimer);
          if (experienceRevealed || introEntering) return;
          if (started) {
            revealExperience();
          } else {
            window.cinemaBoot.awaitGesture?.();
            window.setTimeout(() => audio.warmBgmRamCache(), 600);
          }
        });
      }
    },
  });

  resetQuietTimer();
  window.requestAnimationFrame(hudLoop);
}
