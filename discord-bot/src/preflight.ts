import { accessSync, constants } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { getScenePcm } from './audio.js';
import { allScenes, getScene } from './catalog.js';
import { config } from './config.js';
import { log } from './logger.js';
import { BYTES_PER_SAMPLE, CHANNELS, SAMPLE_RATE } from './pcm.js';

export type PreflightResult = {
  ffmpeg: string;
  scene: string;
  seconds: number;
};

/**
 * Fail at boot instead of mid-session. Confirms ffmpeg runs, the data volume
 * is writable, and one real scene decodes from the deployed audio base URL.
 */
export async function runPreflight(): Promise<PreflightResult> {
  const version = spawnSync(config.ffmpegPath, ['-version'], {
    encoding: 'utf8',
    timeout: 10_000,
  });

  if (version.error) {
    throw new Error(
      `ffmpeg is not runnable at "${config.ffmpegPath}": ${version.error.message}`,
    );
  }
  if (version.status !== 0) {
    throw new Error(
      `ffmpeg exited ${version.status}: ${(version.stderr ?? '').trim().slice(0, 300)}`,
    );
  }
  const ffmpeg = (version.stdout ?? '').split('\n')[0]?.trim() || 'ffmpeg';

  try {
    accessSync(config.dataDir, constants.W_OK);
  } catch (error) {
    throw new Error(`data directory "${config.dataDir}" is not writable: ${String(error)}`);
  }

  const scene =
    (config.preflightScene ? getScene(config.preflightScene) : undefined) ?? allScenes()[0];
  if (!scene) {
    throw new Error('catalog is empty; cannot run the startup decode check');
  }

  const pcm = await getScenePcm(scene);
  const bytesPerSecond = SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE;
  const seconds = pcm.length / bytesPerSecond;
  if (!(seconds >= 1)) {
    throw new Error(
      `startup decode of "${scene.name}" produced ${seconds.toFixed(2)}s of audio`,
    );
  }

  log('info', 'preflight ok', {
    ffmpeg,
    scene: scene.name,
    seconds: Number(seconds.toFixed(1)),
  });

  return { ffmpeg, scene: scene.name, seconds: Number(seconds.toFixed(1)) };
}
