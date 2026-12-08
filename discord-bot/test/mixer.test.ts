import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Scene } from '../src/catalog.js';
import { GuildMixer } from '../src/mixer.js';
import { FRAME_BYTES, FRAME_RATE } from '../src/pcm.js';

function scene(name: string): Scene {
  return { name, mix: `${name}/mix.mp3` };
}

function pcm(seconds: number, value = 1000): Buffer {
  const buffer = Buffer.alloc(Math.round(seconds * FRAME_RATE) * FRAME_BYTES);
  for (let offset = 0; offset < buffer.length; offset += 2) {
    buffer.writeInt16LE(value, offset);
  }
  return buffer;
}

async function take(stream: NodeJS.ReadableStream, count: number): Promise<Buffer[]> {
  const frames: Buffer[] = [];
  for await (const chunk of stream) {
    frames.push(chunk as Buffer);
    if (frames.length >= count) break;
  }
  return frames;
}

test('the first scene snaps in and produces audio frames', async () => {
  const mixer = new GuildMixer();
  assert.equal(mixer.startScene(pcm(1), scene('dungeon'), 0), 0);
  const frames = await take(mixer.stream, 3);
  assert.equal(frames.length, 3);
  assert.ok(frames[0].some((byte) => byte !== 0));
  mixer.stop();
});

test('a second scene returns the crossfade length', () => {
  const mixer = new GuildMixer();
  mixer.startScene(pcm(1), scene('dungeon'), 0);
  assert.equal(mixer.startScene(pcm(1), scene('tavern'), 1.5), 1.5);
  mixer.stop();
});

test('a zero-second fade snaps instead of starting a fade', () => {
  const mixer = new GuildMixer();
  mixer.startScene(pcm(1), scene('dungeon'), 0);
  assert.equal(mixer.startScene(pcm(1), scene('tavern'), 0), 0);
  mixer.stop();
});

test('a stinger returns its duration and can overlap', () => {
  const mixer = new GuildMixer();
  mixer.startScene(pcm(1), scene('dungeon'), 0);
  const one = mixer.playStinger(pcm(1));
  const two = mixer.playStinger(pcm(0.5));
  assert.ok(Math.abs(one - 1) < 0.05);
  assert.ok(Math.abs(two - 0.5) < 0.05);
  mixer.stop();
});

test('the mixer loops a one-second scene past its end', async () => {
  const mixer = new GuildMixer();
  mixer.startScene(pcm(1), scene('dungeon'), 0);
  const frames = await take(mixer.stream, FRAME_RATE + 10);
  assert.equal(frames.length, FRAME_RATE + 10);
  assert.ok(frames[frames.length - 1].some((byte) => byte !== 0));
  mixer.stop();
});

test('stop ends the stream without another frame', async () => {
  const mixer = new GuildMixer();
  mixer.startScene(pcm(1), scene('dungeon'), 0);
  mixer.stop();
  let frames = 0;
  for await (const _chunk of mixer.stream) frames += 1;
  assert.ok(frames <= 1);
});
