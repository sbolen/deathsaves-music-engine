export const SAMPLE_RATE = 48_000;
export const CHANNELS = 2;
export const BYTES_PER_SAMPLE = 2;
export const FRAME_SECONDS = 0.02;
export const FRAME_BYTES = SAMPLE_RATE * FRAME_SECONDS * CHANNELS * BYTES_PER_SAMPLE; // 3840
export const FRAME_RATE = 1 / FRAME_SECONDS; // 50 frames per second
