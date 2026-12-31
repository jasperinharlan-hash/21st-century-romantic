import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MelodyAudio } from '../src/lib/audio.js';

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const el = Object.assign(new EventTarget(), {
    currentTime: 0, duration: 180, readyState: 0, paused: true, volume: 1,
    loads: 0, plays: [], setAttribute() {},
    play() {
      this.paused = false;
      const attempt = {};
      attempt.promise = new Promise((resolve, reject) => Object.assign(attempt, { resolve, reject }));
      this.plays.push(attempt);
      return attempt.promise;
    },
    load() {
      this.loads++;
      this.error = null;
      this.currentTime = this.readyState = 0;
    },
    pause() { this.paused = true; },
    start() {
      this.readyState = 4;
      this.dispatchEvent(new Event('playing'));
      this.plays.at(-1).resolve();
    },
  });
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { hidden: false, createElement: () => el });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  const audio = new MelodyAudio();
  audio.preloadBgm();
  return { audio, el, tick: ms => t.mock.timers.tick(ms) };
}

test('default paused, activation denial and retry, no restart after manual pause', async t => {
  const { audio, el, tick } = fixture(t);
  assert.equal(audio.isBgmWanted(), false);
  assert.equal(el.plays.length, 0);
  const blocked = audio.playBgm();
  assert.equal(el.plays.length, 1);
  el.plays[0].reject(new DOMException('blocked', 'NotAllowedError'));
  assert.equal(await blocked, false);
  assert.equal(audio.isBgmWanted(), false);
  audio.retryBlockedBgm();
  el.start();
  assert.equal(audio.isBgmPlaying(), true);
  audio.pauseBgm();
  window.dispatchEvent(new Event('online'));
  document.dispatchEvent(new Event('WeixinJSBridgeReady'));
  audio.retryBlockedBgm();
  tick(30000);
  assert.equal(el.plays.length, 2);
  assert.equal(el.paused, true);
});

test('stale AbortError cannot cancel a newer fade or reset its playback state', async t => {
  const { audio, el } = fixture(t);
  const first = audio.playBgm();
  assert.equal(audio.playBgm(), first);
  audio.pauseBgm();
  const latest = audio.playBgm();
  el.start();
  assert.equal(await latest, true);
  const fade = audio._bgmDirectFadeTimer;
  assert.ok(fade);
  el.plays[0].reject(new DOMException('prior load', 'AbortError'));
  assert.equal(await first, false);
  assert.equal(audio.isBgmPlaying(), true);
  assert.equal(audio._bgmDirectFadeTimer, fade);
});

test('pending play with no media events is watched, interrupted loads resume once', async t => {
  const { audio, el, tick } = fixture(t);
  const pending = audio.playBgm();
  el.currentTime = 18;
  el.dispatchEvent(new Event('timeupdate'));
  tick(12000);
  tick(12000);
  tick(800);
  assert.equal(el.loads, 1);
  el.plays[0].reject(new DOMException('reload', 'AbortError'));
  assert.equal(await pending, false);
  el.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(el.currentTime, 18);
  el.currentTime = 20;
  el.dispatchEvent(new Event('loadedmetadata'));
  assert.equal(el.currentTime, 20);
  el.start();
  assert.ok(audio.isBgmPlaying());
});

test('a stream recovering during backoff is not reloaded', async t => {
  const { audio, el, tick } = fixture(t);
  const play = audio.playBgm();
  el.start();
  await play;
  el.readyState = 1;
  el.dispatchEvent(new Event('waiting'));
  tick(12000);
  assert.equal(audio.isBgmPlaying(), false);
  el.start();
  tick(6000);
  assert.equal(el.loads, 0);
  assert.equal(el.plays.length, 1);
});

test('return from background recovers interrupted audio with read-only volume', async t => {
  const { audio, el } = fixture(t);
  Object.defineProperty(el, 'volume', { get: () => 1, set() { throw new Error('hardware'); } });
  const play = audio.playBgm();
  el.start();
  await play;
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  el.pause();
  el.dispatchEvent(new Event('pause'));
  window.dispatchEvent(new Event('online'));
  assert.equal(el.plays.length, 1);
  document.hidden = false;
  document.dispatchEvent(new Event('visibilitychange'));
  el.start();
  audio.setMuted(true);
  assert.equal(el.muted, true);
  assert.equal(el.plays.length, 2);
  audio.pauseBgm();
  assert.equal(el.paused, true);
});

test('network errors have a bounded retry budget and a new gesture can retry', async t => {
  const { audio, el, tick } = fixture(t);
  audio.playBgm();
  for (let i = 0; i < 6; i++) {
    el.error = { code: 2 };
    el.dispatchEvent(new Event('error'));
    tick(6500);
  }
  assert.equal(el.loads, 5);
  assert.equal(audio.isBgmWanted(), false);
  const retry = audio.playBgm();
  el.start();
  assert.equal(await retry, true);
});

test('sample downloads share at most two slots and deduplicate pending requests', async t => {
  const { audio } = fixture(t);
  let outstanding = 0;
  let max = 0;
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    max = Math.max(max, ++outstanding);
    await new Promise(resolve => setImmediate(resolve));
    outstanding--;
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(512) };
  });
  const requests = Array.from({ length: 12 }, (_, i) => audio._fetchSampleBytes('sample-' + (i % 8)));
  const samples = await Promise.all(requests);
  assert.ok(samples.every(bytes => bytes.byteLength === 512));
  assert.equal(fetch.mock.callCount(), 8);
  assert.equal(max, 2);
});
