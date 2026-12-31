import {
  BGM_ENVELOPE_B64,
  BGM_ENVELOPE_FRAMES,
  BGM_ENVELOPE_HZ,
} from '../data/bgm-envelope.js';

/**
 * Melody & Depart — Real Piano BGM & Pure Acoustic Touch Engine
 * 100% self-hosted real acoustic recordings (zero external runtime CDNs, ZERO synthetic oscillators):
 * - Real Piano Accompaniment BGM (bgm-untitled.mp3)
 * - Native hardware-buffered `<audio>` playback (NEVER hijacked by MediaElementAudioSourceNode -> zero Web Audio stutter, zero resampling "电音", zero suspended-AudioContext silence!)
 * - Real 10 Hz spectral envelope synced to `<audio>.currentTime` + live AnalyserNode for interactive touches
 * - Automatic network stall / error watchdog recovery + deferred low-priority SFX prefetching
 */

export const SCALE_HIGH = [
  { name: 'F3', solfege: '1,', freq: 174.61 },
  { name: 'G3', solfege: '2,', freq: 196.00 },
  { name: 'A3', solfege: '3,', freq: 220.00 },
  { name: 'C4', solfege: '5,', freq: 261.63 },
  { name: 'D4', solfege: '6,', freq: 293.66 },
  { name: 'E4', solfege: '7,', freq: 329.63 },
  { name: 'G4', solfege: '2', freq: 392.00 },
  { name: 'A4', solfege: '3', freq: 440.00 },
];

export const BASS_CHORDS = [
  { name: 'Fmaj9', label: '暖月', freqs: [174.61, 261.63, 329.63, 392.00] },
  { name: 'Dm9', label: '细雨', freqs: [146.83, 220.00, 261.63, 329.63] },
  { name: 'Bbmaj7', label: '棉纸', freqs: [116.54, 174.61, 220.00, 293.66] },
  { name: 'C6/9', label: '微风', freqs: [130.81, 196.00, 220.00, 293.66] },
  { name: 'Am7', label: '星尘', freqs: [110.00, 164.81, 196.00, 261.63] },
];

// ── Depart Sister World (secondary scene) — Blue-Hour Farewell ─────────

export const DEPART_SCALE = [
  { name: 'D3', solfege: '6,,', freq: 146.83 },
  { name: 'E3', solfege: '7,,', freq: 164.81 },
  { name: 'F3', solfege: '1,', freq: 174.61 },
  { name: 'A3', solfege: '3,', freq: 220.00 },
  { name: 'C4', solfege: '5,', freq: 261.63 },
  { name: 'D4', solfege: '6,', freq: 293.66 },
  { name: 'E4', solfege: '7,', freq: 329.63 },
  { name: 'G4', solfege: '2', freq: 392.00 },
];

export const DEPART_CHORDS = [
  { name: 'Fmaj7', label: '晨岸', freqs: [174.61, 220.00, 261.63, 329.63] },
  { name: 'Dm9', label: '蓝调', freqs: [146.83, 220.00, 261.63, 329.63] },
  { name: 'Bbmaj7', label: '潮汐', freqs: [116.54, 174.61, 220.00, 293.66] },
  { name: 'Cadd9', label: '海风', freqs: [130.81, 196.00, 261.63, 293.66] },
  { name: 'Am7', label: '归途', freqs: [110.00, 164.81, 196.00, 261.63] },
];

// ── Self-Hosted Real Acoustic Asset Manifest (assets-static/audio/*.mp3) ─────

const BGM_FILE = 'bgm-untitled-v2.mp3';

let _cachedBgmEnvelopeBytes = null;
function getBgmEnvelopeBytes() {
  if (_cachedBgmEnvelopeBytes) return _cachedBgmEnvelopeBytes;
  try {
    if (typeof atob === 'function' && BGM_ENVELOPE_B64) {
      const bin = atob(BGM_ENVELOPE_B64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      _cachedBgmEnvelopeBytes = out;
      return out;
    }
  } catch (error) { console.warn('Piano envelope unavailable', error.name); }
  return null;
}


const SAMPLE_BANKS = {
  piano: [
    { file: 'piano-c4.mp3',  freq: 261.63 },
    { file: 'piano-fs4.mp3', freq: 369.99 },
    { file: 'piano-a4.mp3',  freq: 440.00 },
    { file: 'piano-c5.mp3',  freq: 523.25 },
    { file: 'piano-fs5.mp3', freq: 739.99 },
  ],
  harp: [
    { file: 'harp-f4.mp3', freq: 349.23 },
    { file: 'harp-a4.mp3', freq: 440.00 },
    { file: 'harp-c5.mp3', freq: 523.25 },
  ],
};

const FIELD_SAMPLES = {
  tide: 'tide.mp3',
  rain: 'rain.mp3',
  purr: 'purr.mp3',
};

const BGM_NOMINAL_GAIN = 0.84;
const BGM_FADE_IN_SEC = 0.35;
const BGM_FADE_OUT_SEC = 0.8;

// ── Internal Utilities & Multi-Page Asset URL Resolver ───────────────────────

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function unrefTimer(tid) {
  if (tid && typeof tid === 'object' && typeof tid.unref === 'function') {
    tid.unref();
  }
  return tid;
}

function getAudioContextCtor() {
  if (typeof window !== 'undefined') {
    return window.AudioContext || window.webkitAudioContext || null;
  }
  if (typeof globalThis !== 'undefined' && globalThis.AudioContext) {
    return globalThis.AudioContext;
  }
  if (typeof AudioContext !== 'undefined') {
    return AudioContext;
  }
  return null;
}

/**
 * Resolve the self-hosted `audio/` base URL cleanly for BOTH `/` and `/depart/`
 * across Vite dev, Vite preview, static local servers, and Cloudflare Pages.
 * Zero external origins.
 */
function resolveAudioBaseUrl() {
  try {
    if (typeof window !== 'undefined' && window.location && window.location.href) {
      const pathname = window.location.pathname || '/';
      const rel = (pathname.includes('/depart') || pathname.includes('/blurry')) ? '../audio/' : './audio/';
      return new URL(rel, window.location.href).href;
    }
  } catch {}
  return './audio/';
}

function resolveSampleUrl(filename) {
  const base = resolveAudioBaseUrl();
  try {
    if (base.startsWith('http:') || base.startsWith('https:') || base.startsWith('file:')) {
      return new URL(filename, base).href;
    }
  } catch {}
  return `${base.endsWith('/') ? base : `${base}/`}${filename}`;
}

/**
 * Keep a pitch comfortably inside the real recorded Yamaha C5 / VSCO Harp range
 * so interactive resonance touches never suffer unnatural multi-octave pitch shifting.
 */
function foldToAcousticRange(freq, minFreq = 220, maxFreq = 980) {
  let f = Math.max(40, Number(freq) || 349.23);
  while (f < minFreq) f *= 2;
  while (f > maxFreq) f *= 0.5;
  return f;
}

/**
 * Strip tiny MP3 encoder priming silence (< -54 dB) from a decoded one-shot
 * acoustic buffer so every piano strike and harp pluck speaks crisply.
 */
function trimLeadingEncoderSilence(ctx, decoded, threshold = 0.0022, prePadSec = 0.0015) {
  try {
    if (!decoded || typeof decoded.getChannelData !== 'function') return decoded;
    const sr = decoded.sampleRate || 44100;
    const len = decoded.length || 0;
    const chCount = decoded.numberOfChannels || 1;
    if (len < 256) return decoded;

    const maxScan = Math.min(len - 128, Math.floor(sr * 0.09));
    let onset = 0;
    for (let i = 0; i < maxScan; i++) {
      let peak = 0;
      for (let ch = 0; ch < chCount; ch++) {
        const v = Math.abs(decoded.getChannelData(ch)[i]);
        if (v > peak) peak = v;
      }
      if (peak >= threshold) {
        onset = i;
        break;
      }
    }

    const trimStart = Math.max(0, onset - Math.floor(sr * prePadSec));
    if (trimStart < 32) return decoded;

    const outLen = len - trimStart;
    if (outLen < 256) return decoded;

    const trimmed = ctx.createBuffer(chCount, outLen, sr);
    const fadeInLen = Math.min(outLen, Math.floor(sr * 0.0015));
    for (let ch = 0; ch < chCount; ch++) {
      const src = decoded.getChannelData(ch);
      const dst = trimmed.getChannelData(ch);
      for (let i = 0; i < outLen; i++) {
        const fi = i < fadeInLen ? i / fadeInLen : 1;
        dst[i] = src[trimStart + i] * fi;
      }
    }
    return trimmed;
  } catch {
    return decoded;
  }
}

/**
 * Strip MP3 frame padding at both ends of a decoded field loop (tide / rain / purr)
 * and apply a true equal-power PCM crossfade so looping is 100% seamless.
 */
function buildSeamlessLoopBuffer(ctx, decoded, xfadeSec = 0.45) {
  try {
    if (!decoded || typeof decoded.getChannelData !== 'function') return decoded;
    const sr = decoded.sampleRate || 44100;
    const len = decoded.length || 0;
    const chCount = decoded.numberOfChannels || 1;
    const padTrim = Math.floor(sr * 0.045);
    const usable = len - padTrim * 2;
    if (usable < sr * 1.2) return decoded;

    const xfSamples = Math.min(Math.floor(sr * xfadeSec), Math.floor(usable * 0.25));
    const loopLen = usable - xfSamples;
    if (loopLen < sr * 0.8) return decoded;

    const out = ctx.createBuffer(chCount, loopLen, sr);
    for (let ch = 0; ch < chCount; ch++) {
      const src = decoded.getChannelData(ch);
      const dst = out.getChannelData(ch);
      for (let i = 0; i < loopLen; i++) {
        dst[i] = src[padTrim + i];
      }
      for (let i = 0; i < xfSamples; i++) {
        const t = i / Math.max(1, xfSamples - 1);
        const gHead = Math.sin(t * Math.PI * 0.5);
        const gTail = Math.cos(t * Math.PI * 0.5);
        dst[i] = dst[i] * gHead + src[padTrim + loopLen + i] * gTail;
      }
    }
    return out;
  } catch {
    return decoded;
  }
}

/**
 * Dense, velvety smooth wooden room impulse response (~0.95s, zero sparse metallic comb-filter grid)
 * applied ONLY to sparse one-shot piano/harp touches (never to the mastered piano BGM).
 */
function createAcousticRoomIR(ctx, duration = 0.95) {
  const sr = ctx.sampleRate || 44100;
  const length = Math.max(1, Math.floor(sr * duration));
  const buffer = ctx.createBuffer(2, length, sr);

  const earlyTaps = [
    [0.011, 0.28, 0.14],
    [0.019, 0.14, 0.26],
    [0.031, 0.18, 0.16],
    [0.046, 0.11, 0.15],
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let seed = ch === 0 ? 0x51a7c9 : 0x9b3e1f;

    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 0x100000000) * 2 - 1;
    };

    let lp1 = 0;
    let lp2 = 0;
    const fadeInSamples = Math.floor(sr * 0.018);

    for (let i = 0; i < length; i++) {
      const progress = i / length;
      const fadeIn = i < fadeInSamples ? i / fadeInSamples : 1;
      const decay = Math.exp(-6.2 * progress);
      // Dense triangular-distributed noise (completely smooth, zero sparse 740Hz comb ringing)
      const white = (nextRand() + nextRand()) * 0.5;
      const raw = white * decay * fadeIn;
      const cutoff = 2800 * Math.pow(1 - progress, 1.7) + 520;
      const alpha = clamp((2 * Math.PI * cutoff) / (sr + 2 * Math.PI * cutoff), 0.015, 0.42);
      lp1 += alpha * (raw - lp1);
      lp2 += alpha * 0.82 * (lp1 - lp2);
      data[i] = lp2;
    }

    for (const [sec, gL, gR] of earlyTaps) {
      const idx = Math.floor(sec * sr);
      const gain = (ch === 0 ? gL : gR) * 0.12;
      if (idx > 2 && idx < length - 3) {
        data[idx - 1] += gain * 0.25;
        data[idx] += gain * 0.5;
        data[idx + 1] += gain * 0.25;
      }
    }

    let sumSq = 0;
    for (let i = 0; i < length; i++) sumSq += data[i] * data[i];
    const rms = Math.sqrt(sumSq / length) || 1;
    const norm = 0.056 / rms;
    for (let i = 0; i < length; i++) {
      data[i] = clamp(data[i] * norm, -0.95, 0.95);
    }
  }

  return buffer;
}

// ── Main Real Piano BGM & Acoustic Touch Engine ──────────────────────────────

export class MelodyAudio {
  constructor() {
    this._ctx = null;
    this._unlocked = false;
    this._muted = false;

    // Master console graph
    this._touchDryBus = null;
    this._reverbInput = null;
    this._convolver = null;
    this._reverbTone = null;
    this._touchWetBus = null;
    this._masterGain = null;
    this._muteGain = null;

    // One native audio element for the whole page. SFX use a separate AudioContext.
    this._bgmEl = null;
    this._bgmResumeAt = 0;
    this._bgmFadeIn = BGM_FADE_IN_SEC;
    this._bgmRetryCount = 0;
    this._bgmLastTime = 0;
    this._bgmStallTimer = null;
    this._bgmRetryTimer = null;
    this._bgmWanted = false;
    this._bgmPlaying = false;
    this._bgmPendingUnlock = false;
    this._bgmPlayInFlight = null;
    this._bgmFadeToken = 0;
    this._bgmDirectFadeTimer = null;
    this._bgmDirectVol = 0;
    this._bgmDirectBoost = 1;
    this._bgmDirectBoostTimer = null;
    this._bgmFadedInOnce = false;
    this._bgmBlobUrl = null;
    this._bgmBlobLoading = false;

    // Lightweight zero-GC AnalyserNode spectral metering (fftSize = 256)
    this._analyser = null;
    this._analyserFloatBuf = null;
    this._analyserByteBuf = null;
    this._analyserFreqBuf = null;
    this._bands = { rms: 0, bass: 0, mid: 0, high: 0 };
    this._lastSampleMs = -1;

    // Real Acoustic Sample Store (5 Yamaha C5 piano + 3 VSCO concert harp + 3 field loops)
    this._rawArrayBuffers = new Map();
    this._fetchPromises = new Map();
    this._decodedBanks = {
      piano: [],
      harp: [],
    };
    this._decodedFields = {
      tide: null,
      rain: null,
      purr: null,
    };
    this._decodingStarted = false;
    this._sampleQueue = [];
    this._fetchingSamples = 0;

    // Rate guards & sparse accent counters
    this._lastTickTime = -1;
    this._lastWarmthTime = -1;
    this._lastHorizonShimmerTime = -1;
    this._lastMrrpTimeBySide = { left: -1, right: -1, center: -1 };
    this._starBellStep = 0;

    // Continuous real field ambience ('none' | 'rain' | 'night' | 'tide')
    this._ambienceMode = 'none';
    this._ambienceActive = null;
    this._ambienceToken = 0;

    // Continuous real cat purr state
    this._purrRequested = false;
    this._purrSide = 'center';
    this._purrActive = null;
    this._purrToken = 0;

    this._bindBgmLifecycleEvents();
  }

  // ── Pre-Fetch & Decode Real Acoustic Samples (Deferred, Low-Concurrency) ────

  _fetchSampleBytes(filename) {
    if (this._rawArrayBuffers.has(filename)) {
      return Promise.resolve(this._rawArrayBuffers.get(filename));
    }
    if (this._fetchPromises.has(filename)) {
      return this._fetchPromises.get(filename);
    }
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return Promise.resolve(null);
    }

    const p = new Promise((resolve) => {
      this._sampleQueue.push({ filename, resolve });
    });
    this._fetchPromises.set(filename, p);
    this._drainSampleQueue();
    return p;
  }

  _drainSampleQueue() {
    // All decode paths share the same limit, including the first unlock.
    while (this._fetchingSamples < 2 && this._sampleQueue.length) {
      const { filename, resolve } = this._sampleQueue.shift();
      this._fetchingSamples++;
      const controller = new AbortController();
      const timer = unrefTimer(setTimeout(() => controller.abort(), 15000));
      fetch(resolveSampleUrl(filename), {
        credentials: 'same-origin', priority: 'low', signal: controller.signal,
      }).then((res) => res.ok ? res.arrayBuffer() : null)
        .then((bytes) => {
          if (bytes?.byteLength > 256) this._rawArrayBuffers.set(filename, bytes);
          resolve(this._rawArrayBuffers.get(filename) || null);
        })
        .catch(() => resolve(null))
        .finally(() => {
          clearTimeout(timer);
          this._fetchPromises.delete(filename);
          this._fetchingSamples--;
          this._drainSampleQueue();
        });
    }
  }

  _decodeAudioSafe(ctx, arrayBuffer) {
    if (!ctx || typeof ctx.decodeAudioData !== 'function' || !arrayBuffer) {
      return Promise.resolve(null);
    }
    try {
      const copy = arrayBuffer.slice(0);
      return new Promise((resolve) => {
        let settled = false;
        const done = (val) => {
          if (!settled) {
            settled = true;
            resolve(val || null);
          }
        };
        const maybePromise = ctx.decodeAudioData(
          copy,
          (buf) => done(buf),
          () => done(null),
        );
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then((buf) => done(buf)).catch(() => done(null));
        }
      });
    } catch {
      return Promise.resolve(null);
    }
  }

  _ensureSamplesDecoded(ctx) {
    if (!ctx || this._decodingStarted || typeof ctx.decodeAudioData !== 'function') {
      return;
    }
    if (typeof fetch !== 'function' || typeof window === 'undefined') {
      return;
    }
    this._decodingStarted = true;
    // Get one playable voice in each bank before filling in the other pitches.
    for (const bank of Object.values(SAMPLE_BANKS)) this._fetchSampleBytes(bank[0].file);
    if (this._ambienceMode === 'tide') this._fetchSampleBytes(FIELD_SAMPLES.tide);

    for (const bankName of ['piano', 'harp']) {
      const bankList = this._decodedBanks[bankName];
      for (const spec of SAMPLE_BANKS[bankName]) {
        this._fetchSampleBytes(spec.file)
          .then((ab) => {
            if (!ab || !this._ctx || this._ctx !== ctx || ctx.state === 'closed') return null;
            return this._decodeAudioSafe(ctx, ab);
          })
          .then((decoded) => {
            if (!decoded || this._ctx !== ctx) return;
            const cleanBuf = trimLeadingEncoderSilence(ctx, decoded, 0.0022, 0.0015);
            bankList.push({ freq: spec.freq, file: spec.file, buffer: cleanBuf });
          })
          .catch(() => {});
      }
    }

    for (const [key, fname] of Object.entries(FIELD_SAMPLES)) {
      // Only fetch/decode active field loops (skip unused rain.mp3 & Melody-unused tide.mp3)
      if (key === 'rain' && this._ambienceMode !== 'rain') continue;
      if (key === 'tide' && this._ambienceMode !== 'tide' && this._ambienceMode !== 'night') continue;
      this._fetchSampleBytes(fname)
        .then((ab) => {
          if (!ab || !this._ctx || this._ctx !== ctx || ctx.state === 'closed') return null;
          return this._decodeAudioSafe(ctx, ab);
        })
        .then((decoded) => {
          if (!decoded || this._ctx !== ctx) return;
          const xfade = key === 'purr' ? 0.35 : 0.55;
          this._decodedFields[key] = buildSeamlessLoopBuffer(ctx, decoded, xfade);

          if (this._ctx.state === 'running') {
            if (key === 'purr' && this._purrRequested && !this._purrActive) {
              this._startPurrNow(this._purrSide);
            }
            if (
              ((key === 'tide' && (this._ambienceMode === 'tide' || this._ambienceMode === 'night')) ||
                (key === 'rain' && this._ambienceMode === 'rain')) &&
              !this._ambienceActive
            ) {
              this._startAmbienceNow(this._ambienceMode);
            }
          }
        })
        .catch(() => {});
    }
  }

  _pickSample(bankName, targetFreq) {
    const bank = this._decodedBanks[bankName];
    if (!bank || bank.length === 0) return null;
    const safeFreq = Math.max(40, Number(targetFreq) || 349.23);
    let best = bank[0];
    let bestDist = Math.abs(Math.log2(safeFreq / best.freq));
    for (let i = 1; i < bank.length; i++) {
      const dist = Math.abs(Math.log2(safeFreq / bank[i].freq));
      if (dist < bestDist) {
        bestDist = dist;
        best = bank[i];
      }
    }
    return best;
  }

  // Optional playback category for browsers exposing the Audio Session API.

  _promotePlaybackSession() {
    try {
      if (typeof navigator !== 'undefined' && navigator.audioSession) {
        navigator.audioSession.type = 'playback';
      }
    } catch {}
  }

  _bindBgmLifecycleEvents() {
    if (typeof window === 'undefined') return;
    const resume = () => {
      if (document.hidden || !this._bgmWanted || this.isBgmPlaying()) return;
      if (this._bgmEl?.error) this._recoverBgmStream();
      else this.playBgm();
    };
    window.addEventListener('pageshow', resume);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._clearBgmTimers();
      else resume();
    });
    // Bridge availability alone never starts music or overrides a manual pause.
    document.addEventListener('WeixinJSBridgeReady', resume, { once: true });
  }

  _clearBgmTimers() {
    clearTimeout(this._bgmRetryTimer);
    clearTimeout(this._bgmStallTimer);
    this._bgmRetryTimer = this._bgmStallTimer = null;
  }

  _armBgmStallWatchdog(el) {
    if (this._bgmStallTimer || this._bgmRetryTimer || !this._bgmWanted || document.hidden) return;
    const buffered = () => el.buffered?.length ? el.buffered.end(el.buffered.length - 1) : 0;
    const end = buffered();
    const time = el.currentTime;
    this._bgmStallTimer = unrefTimer(setTimeout(() => {
      this._bgmStallTimer = null;
      if (!this._bgmWanted || document.hidden || this.isBgmPlaying()) return;
      if (buffered() > end || el.currentTime !== time) this._armBgmStallWatchdog(el);
      else this._recoverBgmStream();
    }, 12000));
  }

  _recoverBgmStream() {
    if (!this._bgmWanted || this._bgmRetryTimer || document.hidden) return;
    this._bgmPlaying = false;
    if (this._bgmRetryCount >= 5) {
      this.pauseBgm();
      console.warn('Piano stream unavailable. Tap play to retry.');
      return;
    }
    const delay = Math.min(6000, 800 * 2 ** this._bgmRetryCount++);
    this._bgmRetryTimer = unrefTimer(setTimeout(() => {
      this._bgmRetryTimer = null;
      if (!this._bgmWanted || this.isBgmPlaying() || document.hidden) return;
      const el = this._bgmEl;
      if (el && this._bgmBlobUrl && el.src !== this._bgmBlobUrl) {
        this._bgmResumeAt = el.currentTime || this._bgmLastTime;
        el.src = this._bgmBlobUrl;
      }
      this.playBgm({ reload: true });
    }, delay));
  }

  /**
   * Resilient background RAM cache for bgm-untitled.mp3 (~1.5 MB).
   * Once fetched into a local Blob URL, any network stall/error seamlessly fails over
   * to local RAM so playback NEVER stutters mid-song even if WiFi drops!
   */
  warmBgmRamCache() {
    if (
      this._bgmBlobUrl ||
      this._bgmBlobLoading ||
      typeof fetch !== 'function' ||
      typeof Blob !== 'function' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      return;
    }
    // If <audio> already buffered the entire song cleanly, skip duplicate fetch!
    const el = this._bgmEl;
    try {
      if (el && Number.isFinite(el.duration) && el.duration > 30 && el.buffered?.length) {
        const end = el.buffered.end(el.buffered.length - 1);
        if (end >= el.duration - 2) return;
      }
    } catch {}

    this._bgmBlobLoading = true;
    const url = resolveSampleUrl(BGM_FILE);
    let attempts = 0;

    const tryFetch = () => {
      attempts += 1;
      fetch(url, { credentials: 'same-origin' })
        .then((res) => (res && res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || blob.size < 100000) throw new Error('incomplete');
          this._bgmBlobUrl = URL.createObjectURL(blob);
          this._bgmBlobLoading = false;
          // If live <audio> is currently starved/errored, upgrade to RAM Blob immediately!
          const cur = this._bgmEl;
          if (cur && this._bgmWanted && (cur.error || cur.readyState < 2)) {
            this._bgmResumeAt = cur.currentTime || this._bgmLastTime;
            cur.src = this._bgmBlobUrl;
            this.playBgm({ reload: true });
          }
        })
        .catch(() => {
          if (attempts < 3) {
            unrefTimer(setTimeout(tryFetch, 2500 * attempts));
          } else {
            this._bgmBlobLoading = false;
          }
        });
    };

    tryFetch();
  }

  preloadBgm() {
    if (this._bgmEl) return this._bgmEl;
    // Adopt static HTML <audio id="bgm-audio"> if present so browser's preload scanner
    // starts streaming bgm-untitled.mp3 at t=0ms in parallel with JS (zero late-BGM wait!).
    const existing = typeof document.getElementById === 'function'
      ? document.getElementById('bgm-audio')
      : null;
    const el = existing || document.createElement('audio');
    el.loop = true;
    el.preload = 'auto';
    el.setAttribute?.('playsinline', '');
    el.setAttribute?.('webkit-playsinline', '');
    this._bgmEl = el;
    this._applyDirectBgmVolume();
    el.addEventListener('loadedmetadata', () => {
      // A single listener avoids delayed seeks from past recovery attempts.
      const target = this._bgmResumeAt;
      this._bgmResumeAt = 0;
      if (target > 0 && target < el.duration) {
        try { el.currentTime = target; }
        catch (error) { console.warn('Unable to resume piano position', error.name); }
      }
    });
    el.addEventListener('timeupdate', () => {
      if (el.currentTime > 0) this._bgmLastTime = el.currentTime;
    });
    el.addEventListener('playing', () => this._markBgmPlaying(el));
    const wait = () => {
      if (!this._bgmWanted || el.readyState >= 3) return;
      // Instant zero-stutter failover: if local RAM Blob is ready, promote immediately!
      if (this._bgmBlobUrl && el.src !== this._bgmBlobUrl) {
        this._bgmResumeAt = el.currentTime || this._bgmLastTime;
        el.src = this._bgmBlobUrl;
        this.playBgm({ reload: true });
        return;
      }
      this._bgmPlaying = false;
      this._armBgmStallWatchdog(el);
    };
    el.addEventListener('waiting', wait);
    el.addEventListener('stalled', wait);
    el.addEventListener('pause', () => {
      if (!el.paused) return;
      this._bgmPlaying = false;
      if (this._bgmWanted && !document.hidden && !el.error) this._armBgmStallWatchdog(el);
    });
    el.addEventListener('error', () => {
      if (el.error) this._recoverBgmStream();
    });
    const hasSrc = Boolean(existing && (existing.getAttribute?.('src') || existing.currentSrc));
    if (!hasSrc) {
      el.src = resolveSampleUrl(BGM_FILE);
    }
    return el;
  }

  _markBgmPlaying(el) {
    if (!this._bgmWanted || el.paused || el.error || el.readyState < 2) return false;
    this._clearBgmTimers();
    this._bgmRetryCount = 0;
    if (!this._bgmPlaying) {
      this._bgmPlaying = true;
      if (this._bgmFadedInOnce && this._bgmDirectVol >= BGM_NOMINAL_GAIN * 0.85) {
        this._bgmDirectVol = BGM_NOMINAL_GAIN;
        this._applyDirectBgmVolume();
      } else {
        this._bgmFadedInOnce = true;
        this._fadeDirectBgmVolume(BGM_NOMINAL_GAIN, this._bgmFadeIn);
      }
    }
    return true;
  }
  _applyDirectBgmVolume() {
    if (!this._bgmEl) return;
    this._bgmEl.muted = this._muted;
    // Older iOS versions expose a read-only hardware volume.
    if (this._fixedVolume) return;
    try {
      const target = clamp(this._bgmDirectVol * this._bgmDirectBoost, 0, 1);
      this._bgmEl.volume = target;
      this._fixedVolume = Math.abs(this._bgmEl.volume - target) > 0.001;
    } catch {
      this._fixedVolume = true;
    }
  }

  _fadeDirectBgmVolume(targetVol, durationSec, onComplete = null) {
    if (this._bgmDirectFadeTimer) {
      clearInterval(this._bgmDirectFadeTimer);
      this._bgmDirectFadeTimer = null;
    }
    const startVol = clamp(this._bgmDirectVol, 0, 1);
    const goal = clamp(targetVol, 0, 1);
    const durMs = Math.max(30, Math.round(durationSec * 1000));
    const startedAt = nowMs();

    if (Math.abs(goal - startVol) < 0.001) {
      this._bgmDirectVol = goal;
      this._applyDirectBgmVolume();
      if (onComplete) onComplete();
      return;
    }

    this._bgmDirectFadeTimer = unrefTimer(setInterval(() => {
      const elapsed = nowMs() - startedAt;
      const t = clamp(elapsed / durMs, 0, 1);
      // Smooth sine-eased volume fade
      const eased = 0.5 - 0.5 * Math.cos(t * Math.PI);
      this._bgmDirectVol = startVol + (goal - startVol) * eased;
      this._applyDirectBgmVolume();
      if (t >= 1) {
        clearInterval(this._bgmDirectFadeTimer);
        this._bgmDirectFadeTimer = null;
        if (onComplete) onComplete();
      }
    }, 30));
  }

  /**
   * Subtle temporary +10% BGM lift during signature emotional moments
   * (lantern launch, boat release, festival swell, duet nose boop).
   */
  _boostBgmTemporary(factor = 1.10, riseSec = 0.45, releaseSec = 2.4) {
    if (!this._bgmPlaying || this._muted) return;

    const safeFactor = clamp(Number(factor) || 1.10, 1.0, 1.15);

    if (this._bgmEl) {
      if (this._bgmDirectBoostTimer) {
        clearTimeout(this._bgmDirectBoostTimer);
        this._bgmDirectBoostTimer = null;
      }
      this._bgmDirectBoost = safeFactor;
      this._applyDirectBgmVolume();
      this._bgmDirectBoostTimer = unrefTimer(setTimeout(() => {
        this._bgmDirectBoost = 1.0;
        this._applyDirectBgmVolume();
        this._bgmDirectBoostTimer = null;
      }, Math.round((riseSec + releaseSec) * 1000)));
    }
  }

  playBgm({ fadeIn = BGM_FADE_IN_SEC, reload = false } = {}) {
    const el = this.preloadBgm();
    if (!this._bgmWanted) this._bgmRetryCount = 0;
    this._bgmWanted = true;
    this._bgmPendingUnlock = false;
    if (!reload) {
      if (this.isBgmPlaying()) return Promise.resolve(true);
      if (this._bgmPlayInFlight) {
        this._armBgmStallWatchdog(el);
        return this._bgmPlayInFlight;
      }
    }

    const token = ++this._bgmFadeToken;
    this._bgmFadeIn = clamp(fadeIn, 0.1, 4);
    this._clearBgmTimers();
    clearInterval(this._bgmDirectFadeTimer);
    this._bgmDirectFadeTimer = null;
    this._bgmPlaying = false;
    this._promotePlaybackSession();

    const failed = (error) => {
      if (token !== this._bgmFadeToken) return false;
      if (error?.name === 'NotAllowedError') {
        this.pauseBgm();
        this._bgmPendingUnlock = true;
      } else {
        this._recoverBgmStream();
      }
      return false;
    };
    try {
      if (reload || el.error) {
        this._bgmResumeAt = el.currentTime || this._bgmLastTime;
        el.load();
      }
      // Start synchronously inside the user activation, before SFX setup or any await.
      const result = el.play();
      this._armBgmStallWatchdog(el);
      this._bgmPlayInFlight = Promise.resolve(result).then(() => {
        if (token !== this._bgmFadeToken) return false;
        return this._markBgmPlaying(el);
      }, failed).finally(() => {
        if (token === this._bgmFadeToken) this._bgmPlayInFlight = null;
      });
      return this._bgmPlayInFlight;
    } catch (error) {
      this._bgmPlayInFlight = null;
      return Promise.resolve(failed(error));
    }
  }

  pauseBgm({ fadeOut = BGM_FADE_OUT_SEC } = {}) {
    const token = ++this._bgmFadeToken;
    const playing = this.isBgmPlaying();
    this._bgmWanted = this._bgmPlaying = this._bgmPendingUnlock = false;
    this._bgmPlayInFlight = null;
    this._clearBgmTimers();
    const el = this._bgmEl;
    if (!el) return;
    if (playing && !this._fixedVolume) {
      this._fadeDirectBgmVolume(0, clamp(fadeOut, 0.05, 3), () => {
        if (token === this._bgmFadeToken) el.pause();
      });
    } else {
      clearInterval(this._bgmDirectFadeTimer);
      this._bgmDirectFadeTimer = null;
      this._bgmDirectVol = 0;
      this._applyDirectBgmVolume();
      el.pause();
    }
  }

  isBgmWanted() {
    return this._bgmWanted;
  }

  isBgmPlaying() {
    const el = this._bgmEl;
    return this._bgmPlaying && !el.paused && !el.ended && !el.error && el.readyState >= 2;
  }

  isBgmBuffered() {
    const el = this._bgmEl;
    return Boolean(el && !el.error && el.readyState >= 2);
  }

  retryBlockedBgm() {
    if (this._bgmPendingUnlock) this.playBgm();
  }

  /**
   * Always-on BGM helper (used when no pause button exists):
   * On any user gesture, if BGM isn't currently audible and not already starting,
   * immediately reset retry budget and start/resume playback so it can NEVER stay dead.
   */
  ensureAlwaysOnBgm() {
    if (this.isBgmPlaying()) return Promise.resolve(true);
    if (this._bgmPlayInFlight) return this._bgmPlayInFlight;
    this._bgmRetryCount = 0;
    const el = this.preloadBgm();
    if (el && this._bgmBlobUrl && el.src !== this._bgmBlobUrl && (el.error || el.readyState < 2)) {
      this._bgmResumeAt = el.currentTime || this._bgmLastTime;
      el.src = this._bgmBlobUrl;
      return this.playBgm({ reload: true });
    }
    return this.playBgm();
  }
  // ── Unlock, Mute, and Real-Time Spectral Audio Metering ─────────────────────

  unlock() {
    try {
      if (this.isUnlocked()) return true;
      const AudioCtx = getAudioContextCtor();
      if (!AudioCtx) return false;

      const onContextRunning = () => {
        if (!this._ctx || this._ctx.state !== 'running') return;
        this._unlocked = true;
        if (this._ambienceMode !== 'none' && !this._ambienceActive) {
          this._startAmbienceNow(this._ambienceMode);
        }
        if (this._purrRequested && !this._purrActive) {
          this._startPurrNow(this._purrSide);
        }
      };

      if (!this._ctx || this._ctx.state === 'closed') {
        this._ctx = new AudioCtx();
        this._decodingStarted = false;
        this._decodedBanks = { piano: [], harp: [] };
        this._decodedFields = { tide: null, rain: null, purr: null };
        this._buildMasterGraph(this._ctx);

        this._ctx.addEventListener?.('statechange', () => {
          if (!this._ctx) return;
          const running = this._ctx.state === 'running';
          this._unlocked = running;
          if (running) {
            onContextRunning();
          }
        });
      }

      const ctx = this._ctx;
      this._ensureSamplesDecoded(ctx);

      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        const p = ctx.resume?.();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            onContextRunning();
          }).catch(() => {});
        }
      }

      // Prime Web Audio render thread with a 1-sample silent buffer
      try {
        const silent = ctx.createBuffer(1, 1, Math.min(ctx.sampleRate || 44100, 22050));
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        src.onended = () => {
          try { src.disconnect(); } catch {}
        };
      } catch {}

      if (ctx.state === 'running') {
        onContextRunning();
      }

      return true;
    } catch {
      return false;
    }
  }

  isUnlocked() {
    return Boolean(this._ctx && this._ctx.state === 'running');
  }

  setMuted(m) {
    this._muted = Boolean(m);
    if (this._muted) {
      this._bands.rms = 0;
      this._bands.bass = 0;
      this._bands.mid = 0;
      this._bands.high = 0;
    }
    this._applyDirectBgmVolume();
    if (!this._ctx || !this._muteGain) return;
    try {
      const now = this._ctx.currentTime;
      const target = this._muted ? 0 : 1;
      this._muteGain.gain.cancelScheduledValues(now);
      this._muteGain.gain.setTargetAtTime(target, now, 0.02);
    } catch {}
  }

  isMuted() {
    return this._muted;
  }

  _sampleAudioBands() {
    const tNow = nowMs();
    // Avoid double-stepping damping if both getAudioBands() & getAmplitude() run in the same frame
    if (this._lastSampleMs >= 0 && tNow - this._lastSampleMs < 6) {
      return this._bands;
    }
    this._lastSampleMs = tNow;

    if (this._muted) {
      this._bands.rms = 0;
      this._bands.bass = 0;
      this._bands.mid = 0;
      this._bands.high = 0;
      return this._bands;
    }

    // 1. Sample REAL 10 Hz spectral envelope of the piano BGM directly at <audio>.currentTime!
    let bassTarget = 0;
    let midTarget = 0;
    let highTarget = 0;
    let rmsTarget = 0;
    let hasSignal = false;

    if (this.isBgmPlaying() && this._bgmEl) {
      const vol = clamp(this._bgmDirectVol / BGM_NOMINAL_GAIN, 0, 1);
      const env = getBgmEnvelopeBytes();
      const t = Number(this._bgmEl.currentTime) || 0;
      if (env && BGM_ENVELOPE_FRAMES > 1 && vol > 0.005) {
        const fPos = t * BGM_ENVELOPE_HZ;
        const f0 = Math.floor(fPos) % BGM_ENVELOPE_FRAMES;
        const f1 = (f0 + 1) % BGM_ENVELOPE_FRAMES;
        const frac = fPos - Math.floor(fPos);
        const i0 = (f0 < 0 ? f0 + BGM_ENVELOPE_FRAMES : f0) * 4;
        const i1 = (f1 < 0 ? f1 + BGM_ENVELOPE_FRAMES : f1) * 4;
        const inv255 = 1 / 255;
        rmsTarget = ((env[i0] * (1 - frac) + env[i1] * frac) * inv255) * vol;
        bassTarget = ((env[i0 + 1] * (1 - frac) + env[i1 + 1] * frac) * inv255) * vol;
        midTarget = ((env[i0 + 2] * (1 - frac) + env[i1 + 2] * frac) * inv255) * vol;
        highTarget = ((env[i0 + 3] * (1 - frac) + env[i1 + 3] * frac) * inv255) * vol;
        hasSignal = true;
      }
    }

    // 2. Also fold in live Web Audio AnalyserNode energy from interactive harp/piano touches & tide!
    const canAnalyse = Boolean(
      this._ctx &&
      this._ctx.state === 'running' &&
      this._analyser,
    );

    if (canAnalyse) {
      try {
        const analyser = this._analyser;
        const sr = this._ctx.sampleRate || 48000;
        const fftSize = analyser.fftSize || 256;
        const binHz = sr / fftSize;

        if (typeof analyser.getByteFrequencyData === 'function' && this._analyserFreqBuf) {
          analyser.getByteFrequencyData(this._analyserFreqBuf);
          const freq = this._analyserFreqBuf;
          const len = freq.length;

          const avgRange = (startIdx, endIdx) => {
            const s = clamp(startIdx, 0, len - 1);
            const e = clamp(endIdx, s, len - 1);
            let sum = 0;
            let n = 0;
            for (let i = s; i <= e; i++) {
              sum += freq[i] / 255;
              n++;
            }
            return n > 0 ? sum / n : 0;
          };

          const bassEnd = Math.max(2, Math.round(360 / binHz));
          const midEnd = Math.max(bassEnd + 1, Math.round(1800 / binHz));
          const highEnd = Math.min(len - 1, Math.max(midEnd + 1, Math.round(6500 / binHz)));

          const bassRaw = avgRange(1, bassEnd);
          const midRaw = avgRange(bassEnd, midEnd);
          const highRaw = avgRange(midEnd, highEnd);

          const aBass = bassRaw > 0.002 ? clamp(Math.pow(bassRaw * 1.15, 0.84), 0, 1) : 0;
          const aMid = midRaw > 0.002 ? clamp(Math.pow(midRaw * 1.35, 0.84), 0, 1) : 0;
          const aHigh = highRaw > 0.002 ? clamp(Math.pow(highRaw * 1.85, 0.84), 0, 1) : 0;
          const aRms = clamp(aBass * 0.42 + aMid * 0.42 + aHigh * 0.16, 0, 1);

          if (aRms > 0.004) {
            bassTarget = clamp(Math.max(bassTarget, aBass), 0, 1);
            midTarget = clamp(Math.max(midTarget, aMid), 0, 1);
            highTarget = clamp(Math.max(highTarget, aHigh), 0, 1);
            rmsTarget = clamp(Math.max(rmsTarget, aRms), 0, 1);
            hasSignal = true;
          }
        }
      } catch {}
    }

    if (!hasSignal) {
      this._bands.rms *= 0.82;
      this._bands.bass *= 0.82;
      this._bands.mid *= 0.82;
      this._bands.high *= 0.82;
      if (this._bands.rms < 0.001) this._bands.rms = 0;
      if (this._bands.bass < 0.001) this._bands.bass = 0;
      if (this._bands.mid < 0.001) this._bands.mid = 0;
      if (this._bands.high < 0.001) this._bands.high = 0;
      return this._bands;
    }

    const damp = (cur, target) => {
      const alpha = target > cur ? 0.32 : 0.15;
      const next = cur + (target - cur) * alpha;
      return next < 0.001 ? 0 : clamp(next, 0, 1);
    };

    this._bands.bass = damp(this._bands.bass, bassTarget);
    this._bands.mid = damp(this._bands.mid, midTarget);
    this._bands.high = damp(this._bands.high, highTarget);
    this._bands.rms = damp(this._bands.rms, rmsTarget);
    return this._bands;
  }

  /**
   * Real-time smoothly damped frequency bands `{ rms, bass, mid, high }` (all 0..1)
   * extracted from `AnalyserNode.getByteFrequencyData()` so 3D aurora, lanterns,
   * water glints, and kittens visibly breathe in sync with the piano BGM.
   */
  getAudioBands() {
    const b = this._sampleAudioBands();
    return {
      rms: b.rms,
      bass: b.bass,
      mid: b.mid,
      high: b.high,
    };
  }

  /**
   * Real-time smoothly damped RMS amplitude (`0..1`) for Cinema HUD & kittens.
   */
  getAmplitude() {
    return this._sampleAudioBands().rms;
  }

  // ── Master Acoustic Bus Graph ───────────────────────────────────────────────

  _buildMasterGraph(ctx) {
    this._masterGain = ctx.createGain();
    this._masterGain.gain.value = 0.94;

    this._muteGain = ctx.createGain();
    this._muteGain.gain.value = this._muted ? 0 : 1;

    this._masterGain.connect(this._muteGain);
    this._muteGain.connect(ctx.destination);

    // Only acoustic touches and ambience feed this analyser. BGM uses the offline envelope.
    if (typeof ctx.createAnalyser === 'function') {
      this._analyser = ctx.createAnalyser();
      this._analyser.fftSize = 256;
      this._analyser.smoothingTimeConstant = 0.78;
      const size = this._analyser.fftSize || 256;
      const binCount = this._analyser.frequencyBinCount || Math.floor(size / 2);
      this._analyserFloatBuf = new Float32Array(size);
      this._analyserByteBuf = new Uint8Array(size);
      this._analyserFreqBuf = new Uint8Array(binCount);
      this._muteGain.connect(this._analyser);
    }

    // Subtle dry + cedar-room bus strictly for sparse acoustic piano/harp touches
    this._touchDryBus = ctx.createGain();
    this._touchDryBus.gain.value = 0.88;
    this._touchDryBus.connect(this._masterGain);

    this._reverbInput = ctx.createGain();
    this._reverbInput.gain.value = 1.0;

    const reverbHP = ctx.createBiquadFilter();
    reverbHP.type = 'highpass';
    reverbHP.frequency.value = 160;
    reverbHP.Q.value = 0.5;

    this._convolver = ctx.createConvolver();
    this._convolver.normalize = false;
    this._convolver.buffer = createAcousticRoomIR(ctx, 0.95);

    this._reverbTone = ctx.createBiquadFilter();
    this._reverbTone.type = 'lowpass';
    this._reverbTone.frequency.value = 3000;
    this._reverbTone.Q.value = 0.55;

    this._touchWetBus = ctx.createGain();
    this._touchWetBus.gain.value = 0.24;

    this._reverbInput.connect(reverbHP);
    reverbHP.connect(this._convolver);
    this._convolver.connect(this._reverbTone);
    this._reverbTone.connect(this._touchWetBus);
    this._touchWetBus.connect(this._masterGain);
  }

  _ensureReady() {
    if (!this._ctx || this._ctx.state === 'closed') return null;
    if (this._muted) return null;
    if (this._ctx.state === 'suspended' || this._ctx.state === 'interrupted') {
      try {
        this._ctx.resume?.().catch(() => {});
      } catch {}
    }
    this._ensureSamplesDecoded(this._ctx);
    return this._ctx;
  }

  _createPanner(ctx, panValue = 0) {
    if (typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(panValue, -0.78, 0.78);
      return p;
    }
    return ctx.createGain();
  }

  _routeTouch(ctx, node, panValue, wetSend = 0.58) {
    const panner = this._createPanner(ctx, panValue);
    node.connect(panner);
    panner.connect(this._touchDryBus || this._masterGain);
    let wet = null;
    if (wetSend > 0.001 && this._reverbInput) {
      wet = ctx.createGain();
      wet.gain.value = wetSend;
      panner.connect(wet);
      wet.connect(this._reverbInput);
    }
    return {
      panner,
      disconnect() {
        try { node.disconnect(); } catch {}
        try { panner.disconnect(); } catch {}
        try { wet?.disconnect(); } catch {}
      },
    };
  }

  // ── Core Whisper-Gentle Real Acoustic Sample Players (ZERO Oscillators) ────

  /**
   * Play a single whisper-gentle real recorded Yamaha C5 felt-piano or VSCO
   * concert harp resonance note (`gain 0.14–0.28`, warm LPF `~3200Hz`).
   * If samples have not finished decoding yet, exits quietly (ZERO synthetic fallback).
   */
  _playAcousticTouch(ctx, bankName, targetFreq, {
    now,
    gain = 0.17,
    pan = 0,
    detune = 0,
    duration = null,
    lpfHz = 1850,
    attack = 0.008,
    wetSend = 0.62,
    reverse = false,
  }) {
    // Prevent extreme half-speed pitch-stretching (e.g. 0.50x on 65kbps harp-f4.mp3 -> watery/robotic "电音"!).
    // For warm low notes (< 255 Hz), use the closer Yamaha C5 piano C4 (261.63 Hz) sample so rate stays >= 0.66!
    const rawFreq = Number(targetFreq) || 261.63;
    const requestedBank = bankName === 'harp' ? 'harp' : 'piano';
    const bank = (requestedBank === 'harp' && rawFreq < 255) ? 'piano' : requestedBank;
    const safeFreq = foldToAcousticRange(rawFreq, bank === 'harp' ? 255 : 172, 445);
    const entry = this._pickSample(bank, safeFreq) || this._pickSample(bank === 'harp' ? 'piano' : 'harp', safeFreq);
    if (!entry || !entry.buffer) return false;

    const rate = clamp((safeFreq / entry.freq) * Math.pow(2, detune / 1200), 0.66, 1.28);
    const naturalDur = entry.buffer.duration / rate;
    const playDur = duration ? clamp(duration, 0.28, naturalDur) : naturalDur;

    const src = ctx.createBufferSource();
    src.buffer = entry.buffer;
    src.playbackRate.setValueAtTime(rate, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 0.5;
    const startCut = clamp(lpfHz, 950, 1850);
    if (reverse) {
      lp.frequency.setValueAtTime(clamp(startCut * 0.42, 650, 1500), now);
      lp.frequency.exponentialRampToValueAtTime(startCut, now + playDur * 0.82);
    } else {
      lp.frequency.setValueAtTime(startCut, now);
      lp.frequency.exponentialRampToValueAtTime(
        clamp(startCut * 0.54, 900, 2000),
        now + Math.min(1.4, playDur * 0.65),
      );
    }

    const env = ctx.createGain();
    const peakGain = clamp(gain, 0.08, 0.28);

    if (reverse) {
      env.gain.setValueAtTime(0.0002, now);
      env.gain.exponentialRampToValueAtTime(peakGain, now + playDur * 0.82);
      env.gain.linearRampToValueAtTime(0.0001, now + playDur);
    } else {
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peakGain, now + clamp(attack, 0.003, 0.08));
      if (playDur < naturalDur - 0.12) {
        const relStart = Math.max(now + attack + 0.02, now + playDur - Math.min(0.45, playDur * 0.4));
        env.gain.setValueAtTime(peakGain, relStart);
        env.gain.exponentialRampToValueAtTime(0.0002, now + playDur);
      }
    }

    src.connect(lp);
    lp.connect(env);
    const route = this._routeTouch(ctx, env, pan, wetSend);

    const startOff = reverse ? Math.min(0.045, entry.buffer.duration * 0.05) : 0;
    src.start(now, startOff, playDur);
    src.onended = () => {
      try { src.disconnect(); } catch {}
      try { lp.disconnect(); } catch {}
      route.disconnect();
    };
    return true;
  }

  /**
   * Map caller velocity (0..1.25) into the whisper-gentle interactive touch window (0.14..0.28)
   * so interactive notes harmonize like quiet air over the piano BGM without ever competing.
   */
  _toWhisperGain(vel, minGain = 0.14, maxGain = 0.26) {
    const v = clamp(Number(vel ?? 0.65), 0.05, 1.2);
    const norm = clamp((v - 0.05) / 1.0, 0, 1);
    const humanJitter = 0.96 + Math.random() * 0.08;
    return clamp((minGain + norm * (maxGain - minGain)) * humanJitter, 0.12, 0.28);
  }

  // ── Public Interactive Real-Acoustic Touch API ──────────────────────────────

  /**
   * Play a single ultra-soft real Concert Harp or Yamaha C5 felt-piano resonance note.
   */
  playNote(pitch, opts = {}) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const scaleArr = Array.isArray(opts.scale)
        ? opts.scale
        : opts.scale === 'depart'
          ? DEPART_SCALE
          : SCALE_HIGH;
      const idx = clamp(Math.round(Number(pitch) || 0), 0, scaleArr.length - 1);
      const customFreq = typeof opts.freq === 'number' && opts.freq > 20;
      const freq = customFreq ? opts.freq : scaleArr[idx].freq;
      const voice = opts.voice || 'harp';
      const bank = (voice === 'piano' || voice === 'felt-piano' || voice === 'rhodes') ? 'piano' : 'harp';
      const baseVel = opts.velocity ?? opts.gain ?? opts.volume ?? 0.62;
      const gain = this._toWhisperGain(baseVel, 0.11, 0.20);
      const reverse = Boolean(opts.reverse);
      const delay = Math.max(0, Number(opts.delay) || 0);
      const detune = (Number(opts.detune) || 0) + (Math.random() - 0.5) * 1.6;
      const defaultPan = ((idx - (scaleArr.length - 1) * 0.5) / Math.max(1, scaleArr.length - 1)) * 0.28;
      const pan = typeof opts.pan === 'number' ? opts.pan : defaultPan;
      const now = ctx.currentTime + delay;

      this._playAcousticTouch(ctx, bank, freq, {
        now,
        gain,
        pan,
        detune,
        duration: opts.duration || (reverse ? 0.54 : null),
        lpfHz: bank === 'piano' ? 2850 : 3200,
        attack: bank === 'piano' ? 0.008 : 0.005,
        wetSend: 0.64,
        reverse,
      });
    } catch {}
  }

  /**
   * Sparse, ultra-soft 2-note real Yamaha C5 felt-piano or Concert Harp resonance
   * (folded gently into natural middle register, whisper gain 0.14–0.22).
   */
  playBassChord(chordIndex, opts = {}) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const chordList = Array.isArray(opts.chords)
        ? opts.chords
        : opts.scale === 'depart'
          ? DEPART_CHORDS
          : BASS_CHORDS;
      const idx = clamp(Math.round(Number(chordIndex) || 0), 0, chordList.length - 1);
      const chord = chordList[idx];
      const voice = opts.voice || 'felt-piano';
      const bank = voice === 'harp' || voice === 'celesta' || voice === 'chime' ? 'harp' : 'piano';
      const gain = this._toWhisperGain(opts.velocity ?? opts.gain ?? opts.volume ?? 0.5, 0.14, 0.21);
      const reverse = Boolean(opts.reverse);
      const baseDelay = Math.max(0, Number(opts.delay) || 0);
      const basePan = typeof opts.pan === 'number' ? opts.pan : -0.06;

      // Pick just 2 tender chord tones (root + upper color tone) so it stays spacious over BGM
      const picked = [chord.freqs[0], chord.freqs[Math.min(2, chord.freqs.length - 1)]];
      const freqs = reverse ? picked.reverse() : picked;

      freqs.forEach((f, i) => {
        this._playAcousticTouch(ctx, bank, f, {
          now: ctx.currentTime + baseDelay + i * 0.042,
          gain: gain * (i === 0 ? 1.0 : 0.86),
          pan: clamp(basePan + (i === 0 ? -0.12 : 0.12), -0.55, 0.55),
          duration: opts.duration || (reverse ? 0.58 : 2.3),
          lpfHz: bank === 'piano' ? 2600 : 3100,
          attack: 0.012,
          wetSend: 0.68,
          reverse,
        });
      });
    } catch {}
  }

  // ── Signature Cinema Moments (Warm 2–3 Note Real Swell + Subtle +10% BGM Lift) ──

  /**
   * Warm 3-note gentle real Concert Harp & Yamaha C5 bloom (F4 -> A4 -> C5)
   * + subtle temporary +10% BGM lift when launching a sky lantern.
   */
  playLanternLaunch(opts = {}) {
    const ctx = this._ensureReady();
    this._boostBgmTemporary(1.10, 0.45, 2.4);
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const panBias = clamp(Number(opts.pan) || 0, -0.4, 0.4);
      const g = this._toWhisperGain(opts.velocity ?? 0.75, 0.16, 0.24);

      const notes = [
        { bank: 'piano', freq: 349.23, delay: 0.00, pan: -0.18, mul: 0.92 }, // F4
        { bank: 'harp',  freq: 440.00, delay: 0.09, pan: 0.02,  mul: 1.00 }, // A4
        { bank: 'harp',  freq: 523.25, delay: 0.19, pan: 0.20,  mul: 0.94 }, // C5
      ];
      for (const n of notes) {
        this._playAcousticTouch(ctx, n.bank, n.freq, {
          now: now + n.delay,
          gain: g * n.mul,
          pan: clamp(n.pan + panBias * 0.35, -0.68, 0.68),
          lpfHz: 3200,
          attack: 0.008,
          wetSend: 0.74,
        });
      }
    } catch {}
  }

  /**
   * Warm 3-note lyrical real Yamaha C5 & Concert Harp swell + subtle +10% BGM lift
   * for the 100-lantern Festival Climax.
   */
  playFestivalSwell(opts = {}) {
    const ctx = this._ensureReady();
    this._boostBgmTemporary(1.10, 0.85, 4.4);
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const g = this._toWhisperGain(opts.velocity ?? 0.85, 0.18, 0.27);

      const swell = [
        { bank: 'piano', freq: 349.23, delay: 0.00, pan: -0.22, mul: 0.96 }, // F4
        { bank: 'harp',  freq: 440.00, delay: 0.28, pan: 0.04,  mul: 1.00 }, // A4
        { bank: 'harp',  freq: 523.25, delay: 0.62, pan: 0.24,  mul: 0.92 }, // C5
      ];
      for (const n of swell) {
        this._playAcousticTouch(ctx, n.bank, n.freq, {
          now: now + n.delay,
          gain: g * n.mul,
          pan: n.pan,
          lpfHz: 3150,
          attack: 0.014,
          wetSend: 0.82,
        });
      }
    } catch {}
  }

  /**
   * Warm 3-note tender real Concert Harp & felt-piano embrace + subtle +10% BGM lift
   * when Mochi & Luna touch noses.
   */
  playDuetBoopChord() {
    const ctx = this._ensureReady();
    this._boostBgmTemporary(1.10, 0.40, 2.2);
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const notes = [
        { bank: 'piano', freq: 174.61, delay: 0.00, pan: -0.20, gain: 0.16 }, // F3
        { bank: 'harp',  freq: 220.00, delay: 0.07, pan: 0.00,  gain: 0.18 }, // A3
        { bank: 'harp',  freq: 261.63, delay: 0.15, pan: 0.20,  gain: 0.17 }, // C4
      ];
      for (const n of notes) {
        this._playAcousticTouch(ctx, n.bank, n.freq, {
          now: now + n.delay,
          gain: n.gain,
          pan: n.pan,
          lpfHz: 1850,
          attack: 0.010,
          wetSend: 0.72,
        });
      }
    } catch {}
  }

  /**
   * Single ultra-soft real recorded Concert Harp shimmer note when kittens bat the 3D Star-Bell.
   */
  playStarBellBounce(velocity = 0.72, opts = {}) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const bellFreqs = [523.25, 659.25, 587.33, 440.00, 783.99, 523.25];
      const stepIdx = typeof opts.pitch === 'number'
        ? clamp(Math.round(opts.pitch), 0, SCALE_HIGH.length - 1)
        : (this._starBellStep++ % bellFreqs.length);
      const baseFreq = typeof opts.freq === 'number' && opts.freq > 40
        ? opts.freq
        : typeof opts.pitch === 'number'
          ? SCALE_HIGH[stepIdx].freq
          : bellFreqs[stepIdx];
      const pan = typeof opts.pan === 'number'
        ? clamp(opts.pan, -0.65, 0.65)
        : ((this._starBellStep % 2 === 0 ? 1 : -1) * 0.22);

      this._playAcousticTouch(ctx, 'harp', baseFreq, {
        now,
        gain: this._toWhisperGain(velocity, 0.15, 0.24),
        pan,
        lpfHz: 3200,
        attack: 0.005,
        wetSend: 0.72,
      });
    } catch {}
  }

  /**
   * Gentle real feline purr grain (`purr.mp3`) OR soft single Yamaha C5 felt-piano harmonic
   * when poking a kitten's ear or triggering sibling jealousy — ZERO synthetic chirp!
   */
  playCatMrrp(side = 'center') {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const resolvedSide = side === 'left' || side === 'right' ? side : 'center';
      if (now - this._lastMrrpTimeBySide[resolvedSide] < 0.18) return;
      this._lastMrrpTimeBySide[resolvedSide] = now;

      const pan = resolvedSide === 'left' ? -0.26 : resolvedSide === 'right' ? 0.26 : 0;
      const purrBuf = this._decodedFields.purr;

      if (purrBuf) {
        const dur = 0.30;
        const rate = resolvedSide === 'left' ? 0.98 : resolvedSide === 'right' ? 1.06 : 1.02;
        const src = ctx.createBufferSource();
        src.buffer = purrBuf;
        src.playbackRate.setValueAtTime(rate, now);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 820;
        lp.Q.value = 0.6;

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.24, now + 0.06);
        env.gain.exponentialRampToValueAtTime(0.0002, now + dur);

        src.connect(lp);
        lp.connect(env);
        const route = this._routeTouch(ctx, env, pan, 0.15);

        const startOff = Math.random() * Math.max(0.05, purrBuf.duration - dur - 0.1);
        src.start(now, startOff, dur + 0.02);
        src.onended = () => {
          try { src.disconnect(); } catch {}
          try { lp.disconnect(); } catch {}
          route.disconnect();
        };
      }

      // Ultra-soft single real felt-piano warm mid-register whisper (never shrill, never synthetic)
      const harmonicFreq = resolvedSide === 'left' ? 220.00 : resolvedSide === 'right' ? 261.63 : 220.00;
      this._playAcousticTouch(ctx, 'piano', harmonicFreq, {
        now: now + 0.015,
        gain: 0.12,
        pan,
        duration: 1.1,
        lpfHz: 1550,
        attack: 0.020,
        wetSend: 0.55,
      });
    } catch {}
  }

  // ── Depart World Signature Acoustic Moments ────────────────────────────────

  /**
   * Warm 3-note tender real Yamaha C5 felt-piano & Concert Harp cadence
   * + subtle +10% BGM lift as an origami water-lantern drifts into the dawn tide.
   */
  playBoatRelease(opts = {}) {
    const ctx = this._ensureReady();
    this._boostBgmTemporary(1.10, 0.55, 2.8);
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const panBias = clamp(Number(opts.pan) || 0, -0.35, 0.35);
      const g = this._toWhisperGain(opts.velocity ?? 0.72, 0.16, 0.24);

      const cadence = [
        { bank: 'piano', freq: 146.83, delay: 0.00, pan: -0.20, mul: 0.94 }, // D3
        { bank: 'piano', freq: 174.61, delay: 0.11, pan: 0.00,  mul: 0.92 }, // F3
        { bank: 'harp',  freq: 220.00, delay: 0.24, pan: 0.20,  mul: 0.96 }, // A3
      ];
      for (const n of cadence) {
        this._playAcousticTouch(ctx, n.bank, n.freq, {
          now: now + n.delay,
          gain: g * n.mul,
          pan: clamp(n.pan + panBias * 0.35, -0.68, 0.68),
          lpfHz: 1800,
          attack: 0.014,
          wetSend: 0.78,
        });
      }
    } catch {}
  }

  /**
   * Single ultra-soft real Concert Harp resonance pluck (LPF ~3100Hz)
   * when touching the mirror water to let a memory drift gently into dawn.
   */
  playMemoryFade(pitchIdx = 0, opts = {}) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      const len = DEPART_SCALE.length;
      const rawIdx = Math.round(Number(pitchIdx) || 0);
      const idx = ((rawIdx % len) + len) % len;
      const baseFreq = typeof opts.freq === 'number' && opts.freq > 40
        ? opts.freq
        : DEPART_SCALE[idx].freq;
      const pan = typeof opts.pan === 'number'
        ? clamp(opts.pan, -0.68, 0.68)
        : ((idx - (len - 1) * 0.5) / Math.max(1, len - 1)) * 0.32;

      this._playAcousticTouch(ctx, 'harp', baseFreq, {
        now,
        gain: this._toWhisperGain(opts.velocity ?? 0.68, 0.12, 0.19),
        pan,
        lpfHz: 1850,
        attack: 0.010,
        wetSend: 0.78,
      });
    } catch {}
  }

  // ── Whisper-Gentle Tactile Real Acoustic Touches (ZERO Noise Sweeps) ────────

  /**
   * Whisper-gentle single real felt-piano overtone when opening/folding the Washi letter.
   */
  playPaperRustle() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      this._playAcousticTouch(ctx, 'piano', 440.00, {
        now: ctx.currentTime,
        gain: 0.14,
        pan: (Math.random() - 0.5) * 0.14,
        duration: 1.2,
        lpfHz: 2300,
        attack: 0.024,
        wetSend: 0.55,
      });
    } catch {}
  }

  /**
   * Delicate 2-note real Concert Harp resonance when opening a sealed letter.
   */
  playWaxBreak() {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      this._playAcousticTouch(ctx, 'harp', 440.00, {
        now,
        gain: 0.16,
        pan: -0.14,
        duration: 1.6,
        lpfHz: 3000,
        attack: 0.006,
        wetSend: 0.68,
      });
      this._playAcousticTouch(ctx, 'harp', 523.25, {
        now: now + 0.065,
        gain: 0.18,
        pan: 0.14,
        duration: 1.8,
        lpfHz: 3100,
        attack: 0.006,
        wetSend: 0.72,
      });
    } catch {}
  }

  /**
   * Rate-limited warm real Yamaha C5 felt-piano touch scaling gently with progress (0..1).
   */
  playWarmthPulse(progress = 0.5) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      if (now - this._lastWarmthTime < 0.42) return;
      this._lastWarmthTime = now;

      const p = clamp(Number(progress) || 0, 0, 1);
      const freq = p < 0.34 ? 261.63 : p < 0.68 ? 349.23 : 440.00;
      this._playAcousticTouch(ctx, 'piano', freq, {
        now,
        gain: 0.14 + p * 0.07,
        pan: (p - 0.5) * 0.24,
        duration: 1.7,
        lpfHz: 2400,
        attack: 0.018,
        wetSend: 0.65,
      });
    } catch {}
  }

  /**
   * Rate-limited (>=240ms) single whisper-soft real Concert Harp shimmer as the moon moves.
   */
  playHorizonShimmer(altitude = 0.5) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      if (now - this._lastHorizonShimmerTime < 0.24) return;
      this._lastHorizonShimmerTime = now;

      const alt = clamp(Number(altitude) || 0, 0, 1);
      const scaleIdx = clamp(Math.round(alt * (SCALE_HIGH.length - 1)), 0, SCALE_HIGH.length - 1);
      const baseFreq = SCALE_HIGH[scaleIdx].freq;
      const pan = (alt * 2 - 1) * 0.34;

      this._playAcousticTouch(ctx, 'harp', baseFreq, {
        now,
        gain: 0.12 + Math.exp(-Math.pow((alt - 0.5) / 0.28, 2)) * 0.04,
        pan,
        duration: 1.4,
        lpfHz: 1850,
        attack: 0.010,
        wetSend: 0.78,
      });
    } catch {}
  }

  /**
   * Ultra-quiet rate-limited real felt-piano dampened touch (zero synthetic click).
   */
  playRatchetTick(direction = 1, speed = 1) {
    const ctx = this._ensureReady();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;
      if (now - this._lastTickTime < 0.09) return;
      this._lastTickTime = now;

      const dir = direction < 0 ? -1 : 1;
      const spd = clamp(Math.abs(Number(speed) || 1), 0.25, 2.0);
      this._playAcousticTouch(ctx, 'piano', dir > 0 ? 523.25 : 440.00, {
        now,
        gain: clamp(0.10 + spd * 0.02, 0.10, 0.14),
        pan: dir * 0.10,
        duration: 0.30,
        lpfHz: 2100,
        attack: 0.006,
        wetSend: 0.32,
      });
    } catch {}
  }

  // ── 100% Real Recorded Cat Purr (`purr.mp3`, Seamless Stereo Crossfade) ────

  /**
   * Smoothly start or stop 100% real recorded domestic cat purring (`purr.mp3`):
   * - setPurr(true, 'left')   -> Mochi (-0.28 pan, 0.96x cozy warmth)
   * - setPurr(true, 'right')  -> Luna  (+0.28 pan, 1.05x softer timbre)
   * - setPurr(true, 'center') -> Stereo dual-kitten purr (offset phase)
   * - setPurr(false)          -> Click-free smooth fade-out
   */
  setPurr(active, side = 'center') {
    let wantActive = false;
    let resolvedSide = 'center';

    if (typeof active === 'string') {
      if (active === 'left' || active === 'right' || active === 'center') {
        wantActive = true;
        resolvedSide = active;
      } else {
        wantActive = false;
      }
    } else {
      wantActive = Boolean(active);
      resolvedSide = side === 'left' || side === 'right' ? side : 'center';
    }

    this._purrRequested = wantActive;
    if (wantActive) {
      this._purrSide = resolvedSide;
    }

    if (!wantActive) {
      this._fadeOutActivePurr();
      return;
    }

    if (this._purrActive && this._purrActive.side === resolvedSide) {
      return;
    }

    this._fadeOutActivePurr();

    if (!this._ctx || this._ctx.state !== 'running') {
      return;
    }

    this._startPurrNow(resolvedSide);
  }

  _fadeOutActivePurr() {
    const active = this._purrActive;
    if (!active) return;
    this._purrActive = null;

    try {
      const ctx = this._ctx;
      if (ctx && ctx.state !== 'closed' && active.gain) {
        const now = ctx.currentTime;
        active.gain.gain.cancelScheduledValues(now);
        active.gain.gain.setTargetAtTime(0.00001, now, 0.14);

        unrefTimer(setTimeout(() => {
          for (const n of active.stopNodes) {
            try { n.stop?.(); } catch {}
            try { n.disconnect?.(); } catch {}
          }
          for (const n of active.disconnectNodes) {
            try { n.disconnect?.(); } catch {}
          }
          try { active.gain.disconnect(); } catch {}
        }, 560));
      } else {
        for (const n of active.stopNodes) {
          try { n.stop?.(); } catch {}
          try { n.disconnect?.(); } catch {}
        }
        for (const n of active.disconnectNodes) {
          try { n.disconnect?.(); } catch {}
        }
        try { active.gain?.disconnect(); } catch {}
      }
    } catch {}
  }

  _startPurrNow(side = 'center') {
    const ctx = this._ctx;
    const purrBuf = this._decodedFields.purr;
    if (!ctx || ctx.state !== 'running' || !this._masterGain || !purrBuf) return;

    try {
      const token = ++this._purrToken;
      const now = ctx.currentTime;

      const groupGain = ctx.createGain();
      groupGain.gain.setValueAtTime(0.0001, now);
      groupGain.gain.setTargetAtTime(1.0, now, 0.16);
      groupGain.connect(this._masterGain);

      const active = {
        side,
        token,
        gain: groupGain,
        stopNodes: [],
        disconnectNodes: [],
      };
      this._purrActive = active;

      const addSampledCatVoice = (panVal, rate, level, offsetSec) => {
        const src = ctx.createBufferSource();
        src.buffer = purrBuf;
        src.loop = true;
        src.playbackRate.setValueAtTime(rate, now);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 680;
        lp.Q.value = 0.65;

        const g = ctx.createGain();
        g.gain.value = level;

        const panner = this._createPanner(ctx, panVal);

        src.connect(lp);
        lp.connect(g);
        g.connect(panner);
        panner.connect(groupGain);

        const safeOff = offsetSec % Math.max(0.2, purrBuf.duration - 0.1);
        src.start(now, safeOff);
        active.stopNodes.push(src);
        active.disconnectNodes.push(lp, g, panner);
      };

      if (side === 'left') {
        addSampledCatVoice(-0.28, 0.96, 0.28, 0.0);
      } else if (side === 'right') {
        addSampledCatVoice(0.28, 1.05, 0.26, 0.6);
      } else {
        addSampledCatVoice(-0.28, 0.96, 0.20, 0.0);
        addSampledCatVoice(0.28, 1.05, 0.19, Math.min(2.1, purrBuf.duration * 0.45));
      }
    } catch {}
  }

  // ── 100% Real Field Ambience ('none' | 'rain' | 'night' | 'tide') ──────────

  /**
   * Smoothly crossfade 100% real recorded field ambience at tasteful background level (0.16–0.22):
   * - 'tide'  -> Real gentle ocean shore waves (`tide.mp3`, gain 0.20)
   * - 'rain'  -> Real soft natural rainfall (`rain.mp3`, gain 0.18)
   * - 'night' -> Warmly low-passed real nocturnal coastal breeze (`tide.mp3`, gain 0.16)
   * - 'none'  -> Smooth click-free fade-out
   */
  setAmbience(mode = 'none') {
    const normalized = mode === 'rain' || mode === 'night' || mode === 'tide' ? mode : 'none';
    const prevMode = this._ambienceMode;
    this._ambienceMode = normalized;

    if (prevMode === normalized && (normalized === 'none' || this._ambienceActive)) {
      return;
    }

    this._fadeOutActiveAmbience();
    if (normalized === 'none') return;

    if (this._ctx && this._ctx.state === 'running') {
      this._startAmbienceNow(normalized);
    }
  }

  _fadeOutActiveAmbience() {
    const active = this._ambienceActive;
    if (!active) return;
    this._ambienceActive = null;

    try {
      const ctx = this._ctx;
      if (ctx && ctx.state !== 'closed' && active.gain) {
        const now = ctx.currentTime;
        active.gain.gain.cancelScheduledValues(now);
        active.gain.gain.setValueAtTime(Math.max(0.0001, active.gain.gain.value), now);
        active.gain.gain.linearRampToValueAtTime(0.00001, now + 0.65);

        unrefTimer(setTimeout(() => {
          for (const n of active.stopNodes) {
            try { n.stop?.(); } catch {}
            try { n.disconnect?.(); } catch {}
          }
          for (const n of active.disconnectNodes || []) {
            try { n.disconnect?.(); } catch {}
          }
          try { active.gain.disconnect(); } catch {}
        }, 760));
      } else {
        for (const n of active.stopNodes) {
          try { n.stop?.(); } catch {}
          try { n.disconnect?.(); } catch {}
        }
        for (const n of active.disconnectNodes || []) {
          try { n.disconnect?.(); } catch {}
        }
        try { active.gain?.disconnect(); } catch {}
      }
    } catch {}
  }

  _startAmbienceNow(mode) {
    const ctx = this._ctx;
    if (!ctx || ctx.state === 'closed' || !this._masterGain) return;

    const targetFieldBuf =
      mode === 'rain'
        ? this._decodedFields.rain
        : mode === 'tide' || mode === 'night'
          ? this._decodedFields.tide
          : null;
    if (!targetFieldBuf) return;

    try {
      const token = ++this._ambienceToken;
      const now = ctx.currentTime;
      const groupGain = ctx.createGain();
      groupGain.gain.setValueAtTime(0.0001, now);
      groupGain.connect(this._masterGain);

      const stopNodes = [];
      const disconnectNodes = [];
      const active = { mode, token, gain: groupGain, stopNodes, disconnectNodes };
      this._ambienceActive = active;

      const src = ctx.createBufferSource();
      src.buffer = targetFieldBuf;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 0.55;

      if (mode === 'rain') {
        groupGain.gain.linearRampToValueAtTime(0.18, now + 1.0);
        lp.frequency.value = 3000;
      } else if (mode === 'tide') {
        groupGain.gain.linearRampToValueAtTime(0.20, now + 1.2);
        lp.frequency.value = 2400;
      } else {
        // 'night': gentle warm nocturnal sea breeze
        groupGain.gain.linearRampToValueAtTime(0.16, now + 1.2);
        lp.frequency.value = 520;
        src.playbackRate.setValueAtTime(0.85, now);
      }

      src.connect(lp);
      lp.connect(groupGain);
      src.start(now, 0);

      stopNodes.push(src);
      disconnectNodes.push(lp);
    } catch {}
  }
}

export default MelodyAudio;
