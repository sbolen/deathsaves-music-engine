import { Readable } from 'node:stream';
import type { Scene } from './catalog.js';
import { BYTES_PER_SAMPLE, CHANNELS, FRAME_BYTES, FRAME_RATE, SAMPLE_RATE } from './pcm.js';

type Deck = {
  pcm: Buffer;
  position: number;
  gain: number;
};

type StingerDeck = {
  pcm: Buffer;
  position: number;
  gain: number;
};

/**
 * One mixer per guild. The player consumes a single continuous PCM stream, so
 * scene changes never stop the resource; decks fade in place and stingers are
 * layered over the bed.
 */
export class GuildMixer {
  private active: Deck | null = null;
  private incoming: Deck | null = null;
  private stingers: StingerDeck[] = [];
  private fadeFrame = 0;
  private fadeFrames = 0;
  private sceneName: string | null = null;
  private bedVolume = 0.9;
  private duck = 1;
  private readonly abort = new AbortController();
  readonly stream: Readable;

  constructor() {
    this.stream = Readable.from(this.frames(), { objectMode: false });
  }

  get currentScene(): string | null {
    return this.sceneName;
  }

  getVolume(): number {
    return this.bedVolume;
  }

  setVolume(volume: number): void {
    this.bedVolume = Math.max(0, Math.min(1, volume));
  }

  /**
   * Start a scene. The first scene snaps in; later scenes crossfade using the
   * site's equal-power curve. Returns the effective fade in seconds.
   */
  startScene(pcm: Buffer, scene: Scene, fadeSeconds: number): number {
    if (!this.active) {
      this.active = { pcm, position: 0, gain: 1 };
      this.incoming = null;
      this.fadeFrame = 0;
      this.fadeFrames = 0;
      this.sceneName = scene.name;
      return 0;
    }

    // A rapid second command during a fade: collapse to whichever deck is
    // dominant, then start a clean fade from there.
    if (this.incoming) {
      const incomingDominant = this.fadeFrame >= this.fadeFrames / 2;
      if (incomingDominant) this.active = this.incoming;
      this.incoming = null;
      this.fadeFrame = 0;
      this.fadeFrames = 0;
      if (this.active) this.active.gain = 1;
    }

    const frames = Math.max(0, Math.round(fadeSeconds * FRAME_RATE));
    this.sceneName = scene.name;

    if (frames === 0) {
      this.active = { pcm, position: 0, gain: 1 };
      this.incoming = null;
      this.fadeFrame = 0;
      this.fadeFrames = 0;
      return 0;
    }

    this.active.gain = 1;
    this.incoming = { pcm, position: 0, gain: 0 };
    this.fadeFrame = 0;
    this.fadeFrames = frames;
    return frames / FRAME_RATE;
  }

  /**
   * Layer a one-shot stinger over the bed. Returns its duration in seconds.
   * Multiple stingers may overlap.
   */
  playStinger(pcm: Buffer): number {
    this.stingers.push({ pcm, position: 0, gain: 0.95 });
    return pcm.length / (SAMPLE_RATE * CHANNELS * BYTES_PER_SAMPLE);
  }

  stop(): void {
    this.abort.abort();
    this.active = null;
    this.incoming = null;
    this.stingers = [];
  }

  private async *frames(): AsyncGenerator<Buffer> {
    while (!this.abort.signal.aborted) {
      yield this.nextFrame();
    }
  }

  private nextFrame(): Buffer {
    const out = Buffer.alloc(FRAME_BYTES);
    const hasBed = Boolean(this.active || this.incoming);
    if (!hasBed && this.stingers.length === 0) return out;

    const duckTarget = this.stingers.length > 0 ? 0.85 : 1;
    this.duck += (duckTarget - this.duck) * 0.2;
    const bedGain = this.bedVolume * this.duck;

    if (this.incoming && this.fadeFrames > 0) {
      const progress = Math.min(1, this.fadeFrame / this.fadeFrames);
      if (this.active) this.active.gain = Math.cos((progress * Math.PI) / 2);
      this.incoming.gain = Math.sin((progress * Math.PI) / 2);
      this.fadeFrame += 1;

      if (this.fadeFrame >= this.fadeFrames) {
        this.active = this.incoming;
        this.active.gain = 1;
        this.incoming = null;
        this.fadeFrame = 0;
        this.fadeFrames = 0;
      }
    }

    for (let offset = 0; offset < FRAME_BYTES; offset += 2) {
      let sample = 0;
      if (this.active) {
        sample +=
          this.active.pcm.readInt16LE(this.active.position + offset) *
          this.active.gain *
          bedGain;
      }
      if (this.incoming) {
        sample +=
          this.incoming.pcm.readInt16LE(this.incoming.position + offset) *
          this.incoming.gain *
          bedGain;
      }
      for (const stinger of this.stingers) {
        sample += stinger.pcm.readInt16LE(stinger.position + offset) * stinger.gain;
      }

      const clamped = sample > 32767 ? 32767 : sample < -32768 ? -32768 : Math.round(sample);
      out.writeInt16LE(clamped, offset);
    }

    this.advance(this.active);
    this.advance(this.incoming);
    if (this.stingers.length > 0) {
      for (const stinger of this.stingers) stinger.position += FRAME_BYTES;
      this.stingers = this.stingers.filter((stinger) => stinger.position < stinger.pcm.length);
    }

    return out;
  }

  private advance(deck: Deck | null): void {
    if (!deck) return;
    deck.position += FRAME_BYTES;
    if (deck.position >= deck.pcm.length) deck.position = 0;
  }
}
