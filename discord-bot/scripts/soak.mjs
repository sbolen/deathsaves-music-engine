#!/usr/bin/env node
/**
 * Synthetic soak for the audio path. It loads the deployed manifest, decodes
 * a few real scenes and a stinger, then consumes the guild mixer at the real
 * 50 frames/second pace while encoding Opus, changing scenes, and firing
 * stingers. No Discord token or voice channel is used.
 *
 *   SOAK_SECONDS=21600 npm run soak        # the 6-hour soak
 *   SOAK_SECONDS=120 npm run soak          # a quick check
 *   SOAK_FAST=1 SOAK_SECONDS=600 npm run soak  # frame-count test, no pacing
 *
 * Exit code is non-zero on a frame error or when RSS crosses SOAK_MAX_RSS_MB.
 */
import { Writable } from 'node:stream';
import OpusScript from 'opusscript';

process.env.DISCORD_TOKEN ||= 'soak';
process.env.DISCORD_APP_ID ||= 'soak';
process.env.LOG_LEVEL ||= 'warn';

const { loadCatalog, allScenes, allStingers, getScene, resolveStinger } = await import(
  '../dist/catalog.js'
);
const { getScenePcm, getStingerPcm } = await import('../dist/audio.js');
const { GuildMixer } = await import('../dist/mixer.js');
const { FRAME_RATE, SAMPLE_RATE, CHANNELS } = await import('../dist/pcm.js');

const seconds = Number(process.env.SOAK_SECONDS ?? 6 * 60 * 60);
const fast = process.env.SOAK_FAST === '1';
const maxRssMb = Number(process.env.SOAK_MAX_RSS_MB ?? 1536);
const sampleMs = Number(process.env.SOAK_SAMPLE_SECONDS ?? 60) * 1000;
const sceneMs = Number(process.env.SOAK_SCENE_SECONDS ?? 90) * 1000;
const stingerMs = Number(process.env.SOAK_STINGER_SECONDS ?? 300) * 1000;
const requestedScenes = (process.env.SOAK_SCENES ?? '')
  .split(',')
  .map((name) => name.trim())
  .filter(Boolean);

if (!Number.isFinite(seconds) || seconds <= 0) {
  throw new Error(`SOAK_SECONDS must be a positive number, got ${process.env.SOAK_SECONDS}`);
}

await loadCatalog();
const catalog = allScenes();
if (catalog.length === 0) throw new Error('catalog is empty');

const scenes = (requestedScenes.length > 0
  ? requestedScenes.map((name) => getScene(name)).filter(Boolean)
  : catalog.slice(0, 3));
if (scenes.length === 0) {
  throw new Error(`none of the requested scenes exist: ${requestedScenes.join(', ')}`);
}

const scenePcm = new Map();
for (const scene of scenes) {
  scenePcm.set(scene.name, await getScenePcm(scene));
}

const stinger = resolveStinger(process.env.SOAK_STINGER ?? 'nat20') ?? allStingers()[0];
const stingerPcm = stinger ? await getStingerPcm(stinger) : null;

const mixer = new GuildMixer();
let sceneIndex = 0;
mixer.startScene(scenePcm.get(scenes[0].name), scenes[0], 0);

const encoder = new OpusScript(SAMPLE_RATE, CHANNELS, OpusScript.Application.AUDIO);
const frameSamples = Math.round(SAMPLE_RATE / FRAME_RATE);
const frameMs = 1000 / FRAME_RATE;
const targetFrames = Math.round(seconds * FRAME_RATE);
const startedAt = Date.now();
const pacingStart = performance.now();
let pacedFrames = 0;
let frames = 0;
let encodedBytes = 0;
let errors = 0;
const initialMemory = process.memoryUsage();
let firstRss = initialMemory.rss;
let lastRss = initialMemory.rss;
let maxRss = initialMemory.rss;
let finished = false;

const sink = new Writable({
  write(chunk, _encoding, callback) {
    try {
      encodedBytes += encoder.encode(chunk, frameSamples).length;
    } catch (error) {
      errors += 1;
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'error',
          msg: 'opus encode failed',
          error: String(error),
        }),
      );
    }
    frames += 1;
    if (fast) {
      if (frames >= targetFrames) {
        finish(0);
        callback();
        return;
      }
      callback();
      return;
    }
    // Pace against an absolute grid so encode time does not add 20 ms on top
    // of every frame; otherwise the soak drifts below real time.
    pacedFrames += 1;
    const target = pacingStart + pacedFrames * frameMs;
    setTimeout(callback, Math.max(0, target - performance.now()));
  },
});

const sceneTimer = setInterval(() => {
  sceneIndex = (sceneIndex + 1) % scenes.length;
  const next = scenes[sceneIndex];
  const fade = mixer.startScene(scenePcm.get(next.name), next, 3.5);
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'info',
      msg: 'soak scene change',
      scene: next.name,
      fade,
    }),
  );
}, sceneMs);

const stingerTimer = stingerPcm
  ? setInterval(() => {
      mixer.playStinger(stingerPcm);
      console.error(
        JSON.stringify({
          ts: new Date().toISOString(),
          level: 'info',
          msg: 'soak stinger',
          stinger: stinger?.name ?? null,
        }),
      );
    }, stingerMs)
  : null;

const sampleTimer = setInterval(() => {
  const memory = process.memoryUsage();
  if (!firstRss) firstRss = memory.rss;
  lastRss = memory.rss;
  maxRss = Math.max(maxRss, memory.rss);
  console.error(
    JSON.stringify({
      ts: new Date().toISOString(),
      level: 'info',
      msg: 'soak sample',
      elapsedSeconds: Math.round((Date.now() - startedAt) / 1000),
      frames,
      encodedMb: Number((encodedBytes / 1024 / 1024).toFixed(1)),
      rssMb: Number((memory.rss / 1024 / 1024).toFixed(1)),
      heapMb: Number((memory.heapUsed / 1024 / 1024).toFixed(1)),
    }),
  );
  if (memory.rss > maxRssMb * 1024 * 1024) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'error',
        msg: 'soak exceeded the RSS ceiling',
        rssMb: Number((memory.rss / 1024 / 1024).toFixed(1)),
        maxRssMb,
      }),
    );
    finish(1);
  }
}, sampleMs);

const deadline = fast ? null : setTimeout(() => finish(0), seconds * 1000);

process.on('SIGINT', () => finish(130));
process.on('SIGTERM', () => finish(143));

mixer.stream.pipe(sink);

function finish(code) {
  if (finished) return;
  finished = true;

  clearInterval(sceneTimer);
  if (stingerTimer) clearInterval(stingerTimer);
  clearInterval(sampleTimer);
  if (deadline) clearTimeout(deadline);

  mixer.stop();
  sink.end();

  const elapsed = (Date.now() - startedAt) / 1000;
  lastRss = process.memoryUsage().rss;
  maxRss = Math.max(maxRss, lastRss);
  const expected = fast ? targetFrames : Math.round(elapsed * FRAME_RATE);
  const summary = {
    ok: code === 0 && errors === 0 && frames > 0,
    mode: fast ? 'fast' : 'realtime',
    seconds: Number(elapsed.toFixed(1)),
    frames,
    expectedFrames: expected,
    frameRatio: Number((frames / Math.max(1, expected)).toFixed(3)),
    encodedMb: Number((encodedBytes / 1024 / 1024).toFixed(1)),
    firstRssMb: Number((firstRss / 1024 / 1024).toFixed(1)),
    lastRssMb: Number((lastRss / 1024 / 1024).toFixed(1)),
    maxRssMb: Number((maxRss / 1024 / 1024).toFixed(1)),
    errors,
    scenes: scenes.map((scene) => scene.name),
    stinger: stinger?.name ?? null,
  };
  console.error(
    JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: 'soak summary', ...summary }),
  );
  console.log(JSON.stringify(summary));

  setTimeout(() => process.exit(summary.ok ? 0 : code || 1), 50);
}
