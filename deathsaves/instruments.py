"""Instrument voices used by the scene stems and the stinger library.

Every voice takes a vector of local times ``t`` in seconds and returns a
waveform.  That makes an event a pure function of (event start, absolute
sample index), so events can be rendered across block boundaries without any
hidden state.
"""
from __future__ import annotations

import numpy as np
from scipy.signal import sosfilt

from .dsp import SR, hash_noise
from .filters import bandpass_sos

# ratio, amplitude, relative decay rate.  Decay is scaled by the note duration
# so a 1.8 s pluck and a 9 s gong both reach silence by the end of their buffer.
VOICES: dict[str, tuple[tuple[float, float, float], ...]] = {
    "bell": ((1.0, 1.0, 1.0), (2.76, 0.50, 1.6), (5.40, 0.28, 2.4), (8.90, 0.14, 3.2)),
    "pluck": ((1.0, 1.0, 1.0), (2.0, 0.45, 1.7), (3.0, 0.22, 2.4), (4.0, 0.12, 3.2)),
    "chime": ((1.0, 1.0, 1.0), (2.0, 0.30, 1.8), (3.0, 0.12, 2.6)),
    "gong": ((1.0, 1.0, 0.7), (1.52, 0.60, 0.9), (2.10, 0.40, 1.2), (2.76, 0.25, 1.5), (4.10, 0.12, 1.9)),
    "clang": ((1.0, 1.0, 1.4), (2.40, 0.60, 2.0), (3.90, 0.30, 2.7), (5.10, 0.18, 3.4), (7.20, 0.10, 4.2)),
    # Feywild glass: inharmonic partials that ring long after the strike.
    "crystal": ((1.0, 1.0, 0.8), (2.00, 0.36, 1.15), (3.01, 0.22, 1.55), (4.24, 0.13, 2.1), (6.63, 0.07, 2.7)),
    # Elemental voices.  Stone is dull and dense, ember is a short hot crack,
    # and a water drop is a round plink with one fast upper partial.
    "stone": ((1.0, 1.0, 1.9), (1.41, 0.55, 2.5), (2.31, 0.28, 3.2), (3.72, 0.13, 4.0)),
    "ember": ((1.0, 1.0, 1.5), (2.37, 0.42, 2.1), (4.11, 0.20, 2.8), (6.70, 0.09, 3.5)),
    "drop": ((1.0, 1.0, 1.2), (1.52, 0.30, 1.9), (2.65, 0.14, 2.5)),
    # Outer Plane metal and bone: iron rings with a sour upper partial, bone is
    # a dry hollow knock with almost no sustain.
    "iron": ((1.0, 1.0, 1.25), (1.73, 0.55, 1.7), (2.94, 0.30, 2.2), (4.60, 0.14, 3.0)),
    "bone": ((1.0, 1.0, 2.4), (1.90, 0.40, 2.9), (3.20, 0.18, 3.5)),
    # Shadowfell: a hollow, slightly detuned bell heard through fog.
    "shadow": ((1.0, 1.0, 0.9), (2.03, 0.35, 1.3), (3.41, 0.18, 1.7), (5.13, 0.08, 2.2)),
}


def _attack(t: np.ndarray, seconds: float = 0.002) -> np.ndarray:
    if seconds <= 0:
        return np.ones_like(t)
    return np.minimum(t / seconds, 1.0)


def bell(t: np.ndarray, freq: float, timbre: str = "bell", duration: float = 6.0,
         detune_cents: float = 0.0, _beat: bool = True) -> np.ndarray:
    """Inharmonic struck tone (bell / pluck / chime / gong / clang)."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    partials = VOICES.get(timbre, VOICES["bell"])
    det = 2.0 ** (float(detune_cents) / 1200.0)
    sig = np.zeros_like(t)
    for i, (ratio, amp, decay_mult) in enumerate(partials):
        rate = 6.0 * decay_mult / duration
        sig += amp * np.sin(2.0 * np.pi * freq * ratio * det * t + 0.37 * i) * np.exp(-t * rate)
    # A gong beats against itself; the slight detune is what makes it feel huge.
    if timbre == "gong" and _beat:
        sig += 0.45 * bell(
            t, freq * 2.0 ** (-4.0 / 1200.0), "gong", duration * 1.15, _beat=False
        )
    return sig * _attack(t)


def thump(t: np.ndarray, f_hi: float = 90.0, f_lo: float = 38.0,
          decay: float = 7.0, sweep: float = 9.0) -> np.ndarray:
    """Pitch-swept low sine: heartbeat, kick, hoof, timpani body."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    phase = 2.0 * np.pi * (f_lo * t + (f_hi - f_lo) * (1.0 - np.exp(-sweep * t)) / sweep)
    return np.sin(phase) * np.exp(-decay * t)


def noise_hit(t: np.ndarray, decay: float = 25.0, seed: int = 0,
              offset: int = 0, bright: bool = True) -> np.ndarray:
    """Short noise transient.  Uses stateless hash noise for reproducibility."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    n = hash_noise(len(t), seed=seed, offset=offset)
    if bright:
        n = np.diff(np.concatenate(([0.0], n)))
    return n * np.exp(-decay * t) * _attack(t, 0.001)


def wood(t: np.ndarray, seed: int = 0, offset: int = 0) -> np.ndarray:
    """Tiny wooden click for tavern offbeats and camp crackle."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    body = (
        np.sin(2.0 * np.pi * 920.0 * t) * np.exp(-55.0 * t)
        + 0.55 * np.sin(2.0 * np.pi * 1480.0 * t + 0.4) * np.exp(-75.0 * t)
    )
    return body + 0.22 * noise_hit(t, decay=90.0, seed=seed, offset=offset)


def brass(t: np.ndarray, freq: float, duration: float, bright: float = 0.45,
          attack: float = 0.03, release: float = 0.45,
          bend_cents: float = 0.0) -> np.ndarray:
    """Saw-ish additive brass used only by stingers."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    if bend_cents:
        cents = np.linspace(0.0, float(bend_cents), len(t))
    else:
        cents = np.zeros_like(t)
    inst = freq * 2.0 ** (cents / 1200.0)
    phase = 2.0 * np.pi * np.cumsum(inst) / SR
    sig = np.zeros_like(t)
    for k in range(1, 13):
        sig += (bright ** (k - 1)) / k * np.sin(k * phase + 0.31 * k)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    return sig * env


# Additive drawbars for the Astral Sea organ.  The detuned pair gives it the
# ensemble chorus; the tremolo is applied in the envelope.
ORGAN_HARMONICS = ((1.0, 1.00), (2.0, 0.50), (3.0, 0.32), (4.0, 0.22),
                   (6.0, 0.14), (8.0, 0.09), (10.0, 0.05))


def organ(t: np.ndarray, freq: float, duration: float, detune_cents: float = 4.0,
          tremolo_hz: float = 5.2, tremolo_depth: float = 0.08) -> np.ndarray:
    """Additive pipe-organ voice for interlocking arpeggios."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    det = 2.0 ** (float(detune_cents) / 1200.0)
    sig = np.zeros_like(t)
    for ratio, amp in ORGAN_HARMONICS:
        sig += amp * 0.5 * (
            np.sin(2.0 * np.pi * freq * ratio * det * t)
            + np.sin(2.0 * np.pi * freq * ratio / det * t + 0.37 * ratio)
        )
    sig /= sum(amp for _, amp in ORGAN_HARMONICS)
    attack = 0.012
    release = min(0.14, max(0.02, duration * 0.3))
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    tremolo = 1.0 - tremolo_depth + tremolo_depth * (
        0.5 + 0.5 * np.sin(2.0 * np.pi * tremolo_hz * t + 0.4)
    )
    return sig * env * tremolo


STRINGS_HARMONICS = ((1.0, 1.00), (2.0, 0.42), (3.0, 0.24), (4.0, 0.15),
                     (5.0, 0.09), (6.0, 0.06), (8.0, 0.035))


def strings(t: np.ndarray, freq: float, duration: float,
            detune_cents: float = 6.0, vibrato_hz: float = 0.13,
            vibrato_cents: float = 3.0) -> np.ndarray:
    """Slow, detuned string-ensemble swell.  No transient attack."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = duration * 0.28
    release = duration * 0.38
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        beta = f * (2.0 ** (vibrato_cents / 1200.0) - 1.0) / max(vibrato_hz, 1e-6)
        phase = 2.0 * np.pi * f * t + beta * np.sin(
            2.0 * np.pi * vibrato_hz * t + cents * 0.013
        )
        for harmonic, amp in STRINGS_HARMONICS:
            sig += amp * np.sin(harmonic * phase + 0.21 * harmonic)
    sig /= 3.0 * sum(amp for _, amp in STRINGS_HARMONICS)
    return sig * env


SYNTH_HARMONICS = ((1.0, 1.00), (2.0, 0.58), (3.0, 0.38), (4.0, 0.25),
                   (5.0, 0.17), (6.0, 0.11), (8.0, 0.06), (10.0, 0.035))


def synth(t: np.ndarray, freq: float, duration: float, detune_cents: float = 8.0,
          brightness: float = 0.62) -> np.ndarray:
    """Detuned saw-ish additive synth for the Eberron arpeggios.

    Two edge-detuned voices plus a center voice give the wide, slightly broken
    chorus that reads as synthwave rather than pipe organ.  Brightness rolls the
    upper harmonics off like a static lowpass, so the scene still clears the
    speech band.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        phase = 2.0 * np.pi * f * t
        for k, (harmonic, amp) in enumerate(SYNTH_HARMONICS, start=1):
            sig += amp * (brightness ** (k - 1)) * np.sin(
                harmonic * phase + 0.17 * harmonic + cents * 0.011
            )
    sig /= 3.0 * sum(amp for _, amp in SYNTH_HARMONICS)
    attack = 0.006
    release = min(0.16, max(0.03, duration * 0.35))
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    return sig * env


def choir(t: np.ndarray, freq: float, duration: float,
          detune_cents: float = 7.0, vibrato_hz: float = 0.17,
          vibrato_cents: float = 4.0) -> np.ndarray:
    """Slow detuned vocal ensemble for the upper planes.

    Two broad formant bumps around 700 Hz and 1.2 kHz turn a stack of sine
    partials into an "ah" vowel; the three-voice detune supplies the choir.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = duration * 0.26
    release = duration * 0.36
    env = np.minimum(t / attack, 1.0) * np.clip((duration - t) / release, 0.0, 1.0)
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        beta = f * (2.0 ** (vibrato_cents / 1200.0) - 1.0) / max(vibrato_hz, 1e-6)
        phase = 2.0 * np.pi * f * t + beta * np.sin(
            2.0 * np.pi * vibrato_hz * t + cents * 0.017
        )
        for k in range(1, 13):
            partial = k * f
            formant = 0.60 * np.exp(-0.5 * ((partial - 700.0) / 320.0) ** 2)
            formant += 0.38 * np.exp(-0.5 * ((partial - 1200.0) / 480.0) ** 2)
            sig += (0.55 + 1.5 * formant) / k * np.sin(
                k * phase + 0.19 * k + cents * 0.009
            )
    sig /= 3.0 * 1.4
    return sig * env


def raven(t: np.ndarray, freq: float, duration: float = 0.7, seed: int = 0,
          offset: int = 0) -> np.ndarray:
    """Two rough descending croaks for the Shadowfell's distant ravens."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.25, float(duration))
    out = np.zeros_like(t)
    for call, start in enumerate((0.0, 0.30)):
        local = t - start
        active = local >= 0.0
        if not np.any(active):
            continue
        local = np.clip(local, 0.0, None)
        env = np.where(active, np.exp(-7.0 * local), 0.0)
        phase = 2.0 * np.pi * freq * (
            local - 0.18 * local ** 2 / max(duration, 1e-4)
        )
        tone = np.sin(phase) + 0.40 * np.sin(2.01 * phase + 0.3) + 0.18 * np.sin(3.03 * phase)
        noise = hash_noise(len(t), seed=seed, offset=offset + 10007 * (call + 1))
        out += env * (0.65 * tone + 0.35 * noise)
    return out * _attack(t, 0.004)


def noise_swell(t: np.ndarray, duration: float, seed: int = 0, offset: int = 0,
                lo: float = 80.0, hi: float = 1600.0, attack: float = 0.35,
                release: float = 0.55) -> np.ndarray:
    """Band-shaped noise swell for wind gusts, waves, steam, and fire roar."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    noise = hash_noise(len(t), seed=seed, offset=offset)
    filtered = sosfilt(bandpass_sos(lo, hi, order=2), noise)
    x = np.clip(t / duration, 0.0, 1.0)
    env = np.clip(x / max(attack, 1e-4), 0.0, 1.0)
    env *= np.clip((1.0 - x) / max(release, 1e-4), 0.0, 1.0)
    env **= 1.4
    out = filtered * env
    peak = float(np.max(np.abs(out)))
    if peak > 0:
        out /= peak
    return out


def pad(t: np.ndarray, freq: float, duration: float, attack: float = 0.45,
        release: float = 0.9, detune_cents: float = 5.0) -> np.ndarray:
    """Slow detuned additive pad used by stingers."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    sig = np.zeros_like(t)
    for cents in (-detune_cents, 0.0, detune_cents):
        f = freq * 2.0 ** (cents / 1200.0)
        sig += np.sin(2.0 * np.pi * f * t) + 0.32 * np.sin(4.0 * np.pi * f * t + 1.1)
    sig /= 3.0
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    return sig * env


# ---------------------------------------------------------------------------
# Sustained "player" voices
# ---------------------------------------------------------------------------
# The struck voices above are partial tables with a fast attack.  The voices
# below are players: they have an onset envelope, a breath or bow noise layer,
# and slow pitch movement.  They are still pure functions of local time, so the
# streaming/block-boundary guarantees are unchanged.

BOWED_METAL_PARTIALS = (
    (1.00, 1.00, 0.40),
    (2.43, 0.58, 0.55),
    (3.77, 0.36, 0.70),
    (5.21, 0.24, 0.85),
    (6.93, 0.14, 1.05),
    (9.04, 0.08, 1.25),
)


def bowed_metal(
    t: np.ndarray,
    freq: float,
    duration: float,
    detune_cents: float = 0.0,
    attack: float = 0.24,
    release: float = 0.45,
    seed: int = 0,
    offset: int = 0,
    brightness: float = 0.5,
) -> np.ndarray:
    """Bowed metal / waterphone: inharmonic partials, bow noise, slow waver.

    Every partial drifts in amplitude at its own rate.  That independent, slow
    movement is what separates a waterphone from a detuned bell; the narrow
    bow-noise band adds the sense of a rosined rod dragging on metal.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    det = 2.0 ** (float(detune_cents) / 1200.0)
    sig = np.zeros_like(t)
    for i, (ratio, amp, decay_mult) in enumerate(BOWED_METAL_PARTIALS):
        rate = 0.35 * decay_mult / duration
        drift = 1.0 + 0.14 * np.sin(
            2.0 * np.pi * (0.061 + 0.027 * i) * t + 0.7 * i
        )
        sig += amp * drift * np.sin(
            2.0 * np.pi * freq * ratio * det * t + 0.41 * i
        ) * np.exp(-t * rate)
    bow = sosfilt(
        bandpass_sos(240.0, 2400.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    sig += (0.08 + 0.24 * float(brightness)) * bow
    return sig * env


def flute(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    breath: float = 0.35,
    vibrato_hz: float = 4.6,
    vibrato_cents: float = 6.0,
) -> np.ndarray:
    """Breathy, soft-attack flute with a chiff and a slow vibrato.

    The fundamental and two weak harmonics carry the pitch; a band-limited
    noise layer supplies the air.  It is deliberately dark enough to sit under
    a DM's voice at bed level.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = min(0.18, duration * 0.22)
    release = min(0.30, duration * 0.30)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    vib = 2.0 ** (
        float(vibrato_cents) / 1200.0 * np.sin(2.0 * np.pi * vibrato_hz * t + 0.3)
    )
    phase = 2.0 * np.pi * freq * vib * t
    tone = (
        np.sin(phase)
        + 0.16 * np.sin(2.0 * phase + 0.5)
        + 0.055 * np.sin(3.0 * phase + 1.1)
    )
    air = sosfilt(
        bandpass_sos(500.0, 2200.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    chiff = air * np.exp(-t * 32.0)
    return (0.85 * tone + float(breath) * air) * env + 0.20 * chiff


def reed(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    breath: float = 0.22,
    brightness: float = 0.62,
    vibrato_hz: float = 1.1,
    vibrato_cents: float = 3.5,
) -> np.ndarray:
    """Dark single-reed (bass-clarinet-ish) with a formant and breath noise.

    The formant bumps around 520 Hz and 1.15 kHz keep the odd-harmonic stack
    from reading as a plain saw; the slow vibrato and low register make it a
    texture rather than a lead line.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = min(0.22, duration * 0.20)
    release = min(0.28, duration * 0.28)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    vib = 2.0 ** (
        float(vibrato_cents) / 1200.0 * np.sin(2.0 * np.pi * vibrato_hz * t + 0.9)
    )
    phase = 2.0 * np.pi * freq * vib * t
    sig = np.zeros_like(t)
    for k in range(1, 11):
        partial = float(k) * freq
        formant = 0.55 * np.exp(-0.5 * ((partial - 520.0) / 260.0) ** 2)
        formant += 0.30 * np.exp(-0.5 * ((partial - 1150.0) / 420.0) ** 2)
        sig += (0.35 + 1.3 * formant) / k * brightness ** (k - 1) * np.sin(
            k * phase + 0.23 * k
        )
    air = sosfilt(
        bandpass_sos(300.0, 1800.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    return (sig / 1.6 + float(breath) * air) * env


def low_brass(
    t: np.ndarray,
    freq: float,
    duration: float,
    brightness: float = 0.60,
    attack_frac: float = 0.18,
    release_frac: float = 0.34,
    bend_cents: float = -8.0,
) -> np.ndarray:
    """Soft low brass swell (trombone/tuba section), built to stay dark.

    A short downward pitch sag at the onset reads as a player finding the note.
    The harmonic rolloff keeps the energy under the speech band at bed level,
    so this is a low ensemble swell, not a fanfare.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = max(duration * float(attack_frac), 1e-4)
    release = max(duration * float(release_frac), 1e-4)
    env = np.minimum(t / attack, 1.0)
    env *= np.clip((duration - t) / release, 0.0, 1.0)
    cents = float(bend_cents) * (1.0 - np.minimum(t / max(duration * 0.35, 1e-4), 1.0))
    inst = freq * 2.0 ** (cents / 1200.0)
    phase = 2.0 * np.pi * np.cumsum(inst) / SR
    sig = np.zeros_like(t)
    for k in range(1, 17):
        sig += brightness ** (k - 1) / k * np.sin(k * phase + 0.19 * k)
    return (sig / 1.8) * env


def harp(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    brightness: float = 0.66,
) -> np.ndarray:
    """Plucked concert-harp string: stretched partials and a short finger noise.

    The partials are stretched slightly sharp like a stiff string, and the upper
    partials decay faster than the fundamental so the pluck settles into a warm
    ring instead of a sustained chord.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    sig = np.zeros_like(t)
    for k in range(1, 14):
        ratio = k * (1.0 + 0.00025 * k * k) ** 0.5
        amp = (float(brightness) ** (k - 1)) / (k ** 1.15)
        rate = (5.2 + 0.55 * k) / duration
        sig += amp * np.sin(2.0 * np.pi * freq * ratio * t + 0.21 * k) * np.exp(-t * rate)
    pluck = sosfilt(
        bandpass_sos(1200.0, 5200.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    sig = sig / 2.0 + 0.09 * pluck * np.exp(-t * 70.0)
    return sig * _attack(t, 0.002)


def cello(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    vibrato_hz: float = 4.6,
    vibrato_cents: float = 5.0,
    brightness: float = 0.58,
    bow: float = 0.14,
) -> np.ndarray:
    """Solo bowed cello with a wood-body formant and rosined bow noise.

    Unlike the wide three-voice ``strings`` ensemble, this is one focused low
    string: the vibrato blooms after the attack, and the body resonances around
    260 Hz, 560 Hz, and 1.1 kHz give it a woody, close-miked character.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = min(max(duration * 0.16, 0.06), 0.9)
    release = min(duration * 0.28, 1.0)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    bloom = np.minimum(t / max(duration * 0.35, 1e-4), 1.0)
    vib = 2.0 ** (
        float(vibrato_cents) / 1200.0 * bloom
        * np.sin(2.0 * np.pi * vibrato_hz * t + 0.4)
    )
    phase = 2.0 * np.pi * freq * vib * t
    sig = np.zeros_like(t)
    for k in range(1, 17):
        partial = float(k) * freq
        body = 0.55 * np.exp(-0.5 * ((partial - 260.0) / 140.0) ** 2)
        body += 0.40 * np.exp(-0.5 * ((partial - 560.0) / 260.0) ** 2)
        body += 0.22 * np.exp(-0.5 * ((partial - 1100.0) / 450.0) ** 2)
        sig += (0.45 + 1.25 * body) / k * brightness ** (k - 1) * np.sin(
            k * phase + 0.23 * k
        )
    air = sosfilt(
        bandpass_sos(240.0, 2600.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    return (sig / 2.5 + float(bow) * air) * env


def horn(
    t: np.ndarray,
    freq: float,
    duration: float,
    brightness: float = 0.46,
    attack_frac: float = 0.20,
    release_frac: float = 0.30,
    bend_cents: float = -5.0,
) -> np.ndarray:
    """Mellow French-horn section: warm harmonics under a soft bloom.

    The low harmonic rolloff and gentle mid-note bloom keep it rounder than
    ``low_brass``; it sits in the middle distance behind harps and reeds.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = max(duration * float(attack_frac), 1e-4)
    release = max(duration * float(release_frac), 1e-4)
    env = np.minimum(t / attack, 1.0)
    env *= np.clip((duration - t) / release, 0.0, 1.0)
    env *= 0.86 + 0.14 * np.sin(np.pi * np.clip(t / duration, 0.0, 1.0))
    cents = float(bend_cents) * (1.0 - np.minimum(t / max(duration * 0.25, 1e-4), 1.0))
    inst = freq * 2.0 ** (cents / 1200.0)
    phase = 2.0 * np.pi * np.cumsum(inst) / SR
    sig = np.zeros_like(t)
    for k in range(1, 13):
        sig += brightness ** (k - 1) / (k ** 1.15) * np.sin(k * phase + 0.27 * k)
    return (sig / 1.8) * env


def oboe(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    vibrato_hz: float = 5.3,
    vibrato_cents: float = 4.0,
    breath: float = 0.08,
) -> np.ndarray:
    """Nasal double-reed oboe with bright formants and a focused vibrato."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = min(0.09, duration * 0.15)
    release = min(0.22, duration * 0.22)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    vib = 2.0 ** (
        float(vibrato_cents) / 1200.0 * np.sin(2.0 * np.pi * vibrato_hz * t + 0.2)
    )
    phase = 2.0 * np.pi * freq * vib * t
    sig = np.zeros_like(t)
    for k in range(1, 15):
        partial = float(k) * freq
        formant = 0.50 * np.exp(-0.5 * ((partial - 980.0) / 300.0) ** 2)
        formant += 0.34 * np.exp(-0.5 * ((partial - 2400.0) / 650.0) ** 2)
        sig += (0.22 + 1.15 * formant) / k * 0.72 ** (k - 1) * np.sin(
            k * phase + 0.31 * k
        )
    air = sosfilt(
        bandpass_sos(600.0, 3200.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    return (sig / 0.62 + float(breath) * air) * env


def clarinet(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    vibrato_hz: float = 4.7,
    vibrato_cents: float = 3.0,
    breath: float = 0.09,
    brightness: float = 0.72,
) -> np.ndarray:
    """Hollow clarinet: odd harmonics dominate over a weak even series."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.1, float(duration))
    attack = min(0.12, duration * 0.15)
    release = min(0.22, duration * 0.22)
    env = np.minimum(t / max(attack, 1e-4), 1.0)
    env *= np.clip((duration - t) / max(release, 1e-4), 0.0, 1.0)
    vib = 2.0 ** (
        float(vibrato_cents) / 1200.0 * np.sin(2.0 * np.pi * vibrato_hz * t + 0.7)
    )
    phase = 2.0 * np.pi * freq * vib * t
    sig = np.zeros_like(t)
    for k in range(1, 15):
        weight = (1.0 if k % 2 == 1 else 0.10) / k
        sig += weight * brightness ** (k - 1) * np.sin(k * phase + 0.18 * k)
    air = sosfilt(
        bandpass_sos(250.0, 1600.0, order=2),
        hash_noise(len(t), seed=seed, offset=offset),
    )
    return (sig / 1.7 + float(breath) * air) * env


VIBRAPHONE_PARTIALS = (
    (1.0, 1.0, 1.0),
    (4.0, 0.24, 2.0),
    (10.0, 0.07, 3.2),
)

MARIMBA_PARTIALS = (
    (1.0, 1.0, 1.0),
    (3.94, 0.28, 2.1),
    (9.2, 0.10, 3.4),
)


def vibraphone(
    t: np.ndarray,
    freq: float,
    duration: float,
    tremolo_hz: float = 5.2,
    tremolo_depth: float = 0.32,
    motor_ramp: float = 0.6,
) -> np.ndarray:
    """Struck metal bar with a motor tremolo that fades in after the strike."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    sig = np.zeros_like(t)
    for i, (ratio, amp, decay_mult) in enumerate(VIBRAPHONE_PARTIALS):
        rate = 6.0 * decay_mult / duration
        sig += amp * np.sin(2.0 * np.pi * freq * ratio * t + 0.33 * i) * np.exp(
            -t * rate
        )
    ramp = np.clip(t / max(duration * motor_ramp, 1e-4), 0.0, 1.0)
    tremolo = 1.0 - tremolo_depth * ramp * (
        0.5 + 0.5 * np.sin(2.0 * np.pi * tremolo_hz * t)
    )
    return sig / 1.55 * tremolo * _attack(t, 0.004)


def marimba(
    t: np.ndarray,
    freq: float,
    duration: float,
    seed: int = 0,
    offset: int = 0,
    mallet: float = 0.10,
) -> np.ndarray:
    """Warm wooden-bar mallet: quick fundamental and short upper bar modes."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    sig = np.zeros_like(t)
    for i, (ratio, amp, decay_mult) in enumerate(MARIMBA_PARTIALS):
        rate = 7.0 * decay_mult / duration
        sig += amp * np.sin(2.0 * np.pi * freq * ratio * t + 0.4 * i) * np.exp(
            -t * rate
        )
    knock = noise_hit(t, decay=70.0, seed=seed, offset=offset, bright=False)
    return (sig / 1.7 + mallet * knock) * _attack(t, 0.002)


def riser(t: np.ndarray, duration: float, seed: int = 0, offset: int = 0) -> np.ndarray:
    """Bright noise swell for nat-20 / boss-reveal moments."""
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    n = hash_noise(len(t), seed=seed, offset=offset)
    n = np.diff(np.concatenate(([0.0], n)))
    env = np.clip(t / max(duration, 1e-4), 0.0, 1.0) ** 2
    env *= np.clip((duration - t) / 0.08, 0.0, 1.0)
    return n * env


def whoosh(
    t: np.ndarray,
    duration: float = 1.2,
    seed: int = 0,
    offset: int = 0,
    reverse: bool = False,
    bright: float = 0.5,
) -> np.ndarray:
    """Band-swept noise pass-by for casting and counterspell stingers.

    Three static noise bands get overlapping Gaussian emphases in time, which
    reads as a low-to-high sweep without needing a per-sample filter loop.  Set
    ``reverse=True`` to turn the swell into a counterspell "suck-in" that peaks
    at the end of its buffer.
    """
    t = np.asarray(t, dtype=np.float64)
    if len(t) == 0:
        return t
    duration = max(0.05, float(duration))
    x = np.clip(t / duration, 0.0, 1.0)

    bands = ((160.0, 700.0), (700.0, 2600.0), (2600.0, 10000.0))
    centers = (0.20, 0.50, 0.80)
    widths = (0.24, 0.28, 0.24)
    gains = (0.75, 0.95, 0.55 + 0.9 * float(bright))
    out = np.zeros(len(t), dtype=np.float64)
    for i, ((lo, hi), center, width, gain) in enumerate(
        zip(bands, centers, widths, gains)
    ):
        noise = hash_noise(len(t), seed=seed, offset=offset + 211 * (i + 1))
        filtered = sosfilt(bandpass_sos(lo, hi, order=2), noise)
        out += gain * np.exp(-0.5 * ((x - center) / width) ** 2) * filtered

    if reverse:
        # Reverse the spectral sweep and use a slow suck-in that peaks just
        # before the negation, with an 8 ms release so the cut cannot click.
        out = out[::-1].copy()
        env = x ** 2.2
        env *= np.clip((duration * (1.0 - x)) / 0.008, 0.0, 1.0)
    else:
        # Fast pass-by attack, longer decay.
        env = (x ** 0.6) * ((1.0 - x) ** 1.6)

    env_peak = float(np.max(env))
    if env_peak > 0:
        env /= env_peak
    out *= env
    peak = float(np.max(np.abs(out)))
    if peak > 0:
        out /= peak
    return out
