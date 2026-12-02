#!/usr/bin/env python3
"""A small additive/subtractive synth sketch, rendered to stereo WAV.

No models, no GPU: everything here is oscillators, envelopes and convolution
reverb. It exists to prove the box can make audio, not to compete with a
generative music model.
"""
import numpy as np
from scipy.io import wavfile
from scipy.signal import fftconvolve

SR = 44100
BPM = 84.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
TOTAL = 8 * BAR + 2.8          # 8 bars of progression plus a reverb tail
rng = np.random.default_rng(7)


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def env(n, a, d, s, r):
    """Attack / decay / sustain / release, all in seconds."""
    na, nd, nr = int(a * SR), int(d * SR), int(r * SR)
    nsus = max(0, n - na - nd - nr)
    e = np.concatenate([
        np.linspace(0, 1, na, endpoint=False) ** 1.5,
        np.linspace(1, s, nd, endpoint=False),
        np.full(nsus, s),
        np.linspace(s, 0, nr),
    ])
    if len(e) < n:
        e = np.pad(e, (0, n - len(e)))
    return e[:n]


def pluck(freq, dur, bright=0.45, detune=0.0):
    t = np.arange(int(dur * SR)) / SR
    sig = np.zeros_like(t)
    for k, amp in ((1, 1.0), (2, bright * 0.55), (3, bright * 0.28), (4, bright * 0.12)):
        sig += amp * np.sin(2 * np.pi * freq * k * (1 + detune) * t)
    return sig * env(len(t), 0.004, dur * 0.5, 0.18, dur * 0.45)


def pad(freq, dur, detune_cents=6.0):
    t = np.arange(int(dur * SR)) / SR
    sig = np.zeros_like(t)
    for dc in (-detune_cents, 0.0, detune_cents):
        f = freq * 2 ** (dc / 1200)
        sig += np.sin(2 * np.pi * f * t) + 0.32 * np.sin(4 * np.pi * f * t)
        sig += 0.12 * np.sin(6 * np.pi * f * t + 0.7)
    sig /= 3.2
    return sig * env(len(t), 0.55, 0.3, 0.72, 0.9)


def bass(freq, dur):
    t = np.arange(int(dur * SR)) / SR
    sig = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(4 * np.pi * freq * t)
    sig = np.tanh(1.4 * sig)
    return sig * env(len(t), 0.01, dur * 0.35, 0.55, dur * 0.35)


def kick(dur=0.34):
    t = np.arange(int(dur * SR)) / SR
    f = 96 * np.exp(-t * 16) + 44
    sig = np.sin(2 * np.pi * np.cumsum(f) / SR)
    return sig * np.exp(-t * 11) * 0.85


def hat(dur=0.09, level=0.16):
    t = np.arange(int(dur * SR)) / SR
    n = rng.normal(0, 1, len(t))
    n = np.diff(np.concatenate([[0], n]))          # crude high-pass
    return n * np.exp(-t * 55) * level


def reverb(x, decay=1.9, wet=0.28):
    n = int(decay * SR)
    ir = rng.normal(0, 1, n) * np.exp(-np.arange(n) / (SR * decay * 0.32))
    ir[:int(0.012 * SR)] = 0                       # pre-delay
    ir /= np.sqrt(np.sum(ir ** 2))
    return (1 - wet) * x + wet * fftconvolve(x, ir, mode="full")[:len(x)]


# Fmaj7 -> Dm7 -> Bbmaj7 -> C, two bars each
prog = [
    ([53, 57, 60, 64], 41),     # Fmaj7  / F2
    ([50, 53, 57, 60], 38),     # Dm7    / D2
    ([46, 50, 53, 57], 34),     # Bbmaj7 / Bb1
    ([48, 52, 55, 58], 36),     # C      / C2
]

n = int(TOTAL * SR)
L = np.zeros(n)
R = np.zeros(n)


def place(buf, sig, at, pan):
    i = int(at * SR)
    seg = sig[:max(0, n - i)]
    gl, gr = np.sqrt(0.5 * (1 - pan)), np.sqrt(0.5 * (1 + pan))
    buf[0][i:i + len(seg)] += seg * gl
    buf[1][i:i + len(seg)] += seg * gr


buf = (L, R)

for bar_i, (chord, root) in enumerate(prog * 2):     # 8 bars, each chord twice
    t0 = bar_i * BAR
    place(buf, pad(hz(root + 12), BAR * 0.98), t0, -0.15)
    for m in chord[1:]:
        place(buf, pad(hz(m), BAR * 0.98), t0, 0.2)
    place(buf, bass(hz(root), BAR * 0.9), t0, 0.0)

    # arpeggio, eighth notes with a little human wobble
    for s in range(8):
        note = chord[s % len(chord)] + (12 if s % 3 == 2 else 0)
        at = t0 + s * BEAT / 2 + rng.uniform(-0.004, 0.004)
        amp = 0.32 * (0.8 + 0.2 * rng.random())
        place(buf, pluck(hz(note), BEAT * 0.9) * amp, at, 0.45 if s % 2 else -0.45)

    place(buf, kick(), t0, 0.0)
    place(buf, kick(), t0 + 2 * BEAT, 0.0)
    place(buf, hat(), t0 + BEAT, -0.3)
    place(buf, hat(), t0 + 3 * BEAT, 0.3)
    place(buf, hat(0.07, 0.10), t0 + 2.5 * BEAT, 0.2)

# sparse bell motif over the last four bars
motif = [(81, 4.0), (84, 5.0), (79, 6.5), (77, 7.5)]
for midi, bar_pos in motif:
    at = bar_pos * BAR
    place(buf, pluck(hz(midi), 1.9, bright=0.7) * 0.16, at, 0.1)

mixL = reverb(L)
mixR = reverb(R)
mixL *= np.linspace(0, 1, n) ** 0.4 * np.linspace(1, 0, n) ** 0.12
mixR *= np.linspace(0, 1, n) ** 0.4 * np.linspace(1, 0, n) ** 0.12

stereo = np.stack([mixL, mixR], axis=1)
stereo = np.tanh(stereo * 1.15)
stereo /= max(1e-9, np.abs(stereo).max()) / 0.89
wavfile.write("/root/music/sketch.wav", SR, (stereo * 32767).astype(np.int16))
rms = 20 * np.log10(np.sqrt(np.mean(stereo ** 2)))
print(f"{TOTAL:.1f}s stereo | peak {np.abs(stereo).max():.2f} | rms {rms:.1f} dBFS")
