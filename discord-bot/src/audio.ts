import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { sceneUrl, stingerUrl, type Scene, type Stinger } from './catalog.js';
import { config } from './config.js';
import { log } from './logger.js';
import { inc } from './metrics.js';
import { BYTES_PER_SAMPLE, CHANNELS, FRAME_BYTES, SAMPLE_RATE } from './pcm.js';

const SCENE_CACHE_MAX = 8;
const STINGER_CACHE_MAX = 32;

const sceneCache = new Map<string, Buffer>();
const stingerCache = new Map<string, Buffer>();

async function cachedPcm(
  key: string,
  url: string,
  cache: Map<string, Buffer>,
  max: number,
  kind: 'scene' | 'stinger',
  name: string,
): Promise<Buffer> {
  const cached = cache.get(key);
  if (cached) {
    inc('decodeHits');
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }

  inc('decodeMisses');
  const started = Date.now();
  const decoded = await decodeMp3(url);
  const pcm = decoded.subarray(0, decoded.length - (decoded.length % FRAME_BYTES));
  cache.set(key, pcm);
  if (cache.size > max) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }

  log('info', `${kind} decoded`, {
    name,
    seconds: Number((pcm.length / (SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE)).toFixed(2)),
    ms: Date.now() - started,
  });
  return pcm;
}

export async function getScenePcm(scene: Scene): Promise<Buffer> {
  return cachedPcm(scene.name, sceneUrl(scene), sceneCache, SCENE_CACHE_MAX, 'scene', scene.name);
}

export async function getStingerPcm(stinger: Stinger): Promise<Buffer> {
  return cachedPcm(
    stinger.name,
    stingerUrl(stinger),
    stingerCache,
    STINGER_CACHE_MAX,
    'stinger',
    stinger.name,
  );
}

export function sceneCacheSize(): number {
  return sceneCache.size;
}

export function stingerCacheSize(): number {
  return stingerCache.size;
}

function decodeMp3(url: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const run = async (): Promise<void> => {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!response.ok || !response.body) {
        throw new Error(`audio ${response.status} from ${url}`);
      }

      const ffmpeg = spawn(
        config.ffmpegPath,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-i',
          'pipe:0',
          '-f',
          's16le',
          '-acodec',
          'pcm_s16le',
          '-ar',
          String(SAMPLE_RATE),
          '-ac',
          String(CHANNELS),
          'pipe:1',
        ],
        { stdio: ['pipe', 'pipe', 'pipe'] },
      );

      const out: Buffer[] = [];
      const err: Buffer[] = [];

      ffmpeg.stdout?.on('data', (chunk: Buffer) => out.push(chunk));
      ffmpeg.stderr?.on('data', (chunk: Buffer) => {
        if (err.length < 20) err.push(chunk);
      });
      ffmpeg.on('error', reject);
      ffmpeg.on('close', (code) => {
        if (code === 0) resolve(Buffer.concat(out));
        else {
          reject(
            new Error(
              `ffmpeg exited ${code}: ${Buffer.concat(err).toString('utf8').slice(0, 500)}`,
            ),
          );
        }
      });

      if (!ffmpeg.stdin) throw new Error('ffmpeg stdin is unavailable');
      ffmpeg.stdin.on('error', () => {
        /* ffmpeg can close stdin early; the close handler reports the real error. */
      });
      Readable.fromWeb(response.body as never).pipe(ffmpeg.stdin);
    };

    run().catch(reject);
  });
}
