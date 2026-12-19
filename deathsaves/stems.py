"""Stem generation, block by block.

Four stable stems per scene: ``drone``, ``air``, ``bells``, ``pulse``.  Each
generator yields a sequence of blocks and never needs the whole render in
memory.  Event stems are scheduled once and then evaluated as pure functions
of absolute time, so a bell that crosses a block boundary is sample-identical
to one that does not.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from . import SAMPLE_RATE, STEM_SEEDS
from .dsp import block_ranges, hz, lfo, osc_sin
from .filters import PinkNoise, StreamingSOS, bandpass_sos, lowpass_sos
from .instruments import (
    bell,
    bowed_metal,
    cello,
    choir,
    clarinet,
    flute,
    harp,
    horn,
    low_brass,
    marimba,
    noise_hit,
    noise_swell,
    oboe,
    organ,
    pad,
    raven,
    reed,
    strings,
    synth,
    thump,
    vibraphone,
    wood,
)
from .scenes import Scene, note_midi

SR = SAMPLE_RATE


@dataclass(frozen=True)
class Event:
    start: int          # absolute frame
    dur: int            # frames
    kind: str
    amp: float
    freq: float = 0.0
    timbre: str = ""
    seed: int = 0


# ---------------------------------------------------------------------------
# Scheduling
# ---------------------------------------------------------------------------


def schedule_bells(
    scene: Scene,
    total_frames: int,
    loop_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Schedule bell/chime hits for either a Poisson cloud or fixed moments."""
    if total_frames <= 0:
        return []
    duration = max(1, int(round(scene.bell_duration_s * SR)))

    if scene.bell_schedule == "fixed":
        events: list[Event] = []
        for i, fraction in enumerate(scene.bell_times):
            frame = int(round(float(fraction) * loop_frames))
            if frame >= total_frames:
                continue
            if scene.bell_fixed_notes:
                degree, octave = scene.bell_fixed_notes[i % len(scene.bell_fixed_notes)]
            else:
                degree = int(rng.choice(scene.bell_degrees))
                octave = int(rng.choice(scene.bell_octaves))
            events.append(
                Event(
                    start=frame,
                    dur=duration,
                    kind="bell",
                    amp=float(rng.uniform(0.05, 0.16)),
                    freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                    timbre=scene.bell_timbre,
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
        return events

    density = scene.bell_density_per_min / 60.0
    if density <= 0:
        return []
    events = []
    t = float(rng.exponential(1.0 / density))
    while True:
        frame = int(round(t * SR))
        if frame >= total_frames:
            break
        degree = int(rng.choice(scene.bell_degrees))
        octave = int(rng.choice(scene.bell_octaves))
        freq = hz(note_midi(scene.root, scene.scale, degree, octave))
        events.append(
            Event(
                start=frame,
                dur=duration,
                kind="bell",
                amp=float(rng.uniform(0.05, 0.16)),
                freq=freq,
                timbre=scene.bell_timbre,
                seed=int(rng.integers(0, 2**31 - 1)),
            )
        )
        t += float(rng.exponential(1.0 / density))
    return events


def schedule_organ_figures(
    scene: Scene,
    total_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Interlocking organ arpeggios over a slow chord progression."""
    if (
        total_frames <= 0
        or not scene.organ_pattern
        or not scene.organ_chords
        or not scene.organ_voices
    ):
        return []
    period = scene.organ_note_period_s
    total_s = total_frames / SR
    duration = max(1, int(round(scene.organ_note_duration_s * SR)))
    events: list[Event] = []
    step = 0
    while step * period < total_s:
        start_s = step * period
        chord_index = int(start_s // scene.organ_chord_duration_s) % len(scene.organ_chords)
        chord = scene.organ_chords[chord_index]
        for phase_offset, octave_offset, gain in scene.organ_voices:
            pattern_index = scene.organ_pattern[(step + phase_offset) % len(scene.organ_pattern)]
            degree = chord[pattern_index % len(chord)]
            octave = scene.organ_octave + octave_offset + pattern_index // len(chord)
            events.append(
                Event(
                    start=int(round(start_s * SR)),
                    dur=duration,
                    kind="organ",
                    amp=float(gain),
                    freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                    timbre="organ",
                    seed=0,
                )
            )
        step += 1
    return events


def schedule_synth_figures(
    scene: Scene,
    total_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Detuned synthwave arpeggios over a slow chord progression."""
    if (
        total_frames <= 0
        or not scene.synth_pattern
        or not scene.synth_chords
        or not scene.synth_voices
    ):
        return []
    period = scene.synth_note_period_s
    total_s = total_frames / SR
    duration = max(1, int(round(scene.synth_note_duration_s * SR)))
    events: list[Event] = []
    step = 0
    while step * period < total_s:
        start_s = step * period
        chord_index = int(start_s // scene.synth_chord_duration_s) % len(scene.synth_chords)
        chord = scene.synth_chords[chord_index]
        for phase_offset, octave_offset, gain in scene.synth_voices:
            pattern_index = scene.synth_pattern[(step + phase_offset) % len(scene.synth_pattern)]
            degree = chord[pattern_index % len(chord)]
            octave = scene.synth_octave + octave_offset + pattern_index // len(chord)
            events.append(
                Event(
                    start=int(round(start_s * SR)),
                    dur=duration,
                    kind="synth",
                    amp=float(gain),
                    freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                    timbre="synth",
                    seed=0,
                )
            )
        step += 1
    return events


def schedule_string_swells(
    scene: Scene,
    total_frames: int,
    kind: str = "string",
) -> list[Event]:
    """Overlapping slow chord swells, one every swell period."""
    if total_frames <= 0 or not scene.string_chords:
        return []
    # figure_kind is "strings"; the event kind for the string voice is singular.
    kind = "string" if kind == "strings" else kind
    total_s = total_frames / SR
    period = scene.string_swell_period_s
    duration = max(1, int(round(scene.string_swell_duration_s * SR)))
    events: list[Event] = []
    t = 0.0
    index = 0
    while t < total_s:
        chord = scene.string_chords[index % len(scene.string_chords)]
        for degree, octave in chord:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=duration,
                    kind=kind,
                    amp=0.35,
                    freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                    timbre=kind,
                    seed=0,
                )
            )
        t += period
        index += 1
    return events


def _schedule_ensemble_layers(
    scene: Scene,
    total_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Swell and line layers shared by ensemble scenes and scene beds."""
    if total_frames <= 0 or (
        not scene.ensemble_swells and not scene.ensemble_lines
    ):
        return []
    total_s = total_frames / SR
    events: list[Event] = []

    for voice, chords, period, duration, gain in scene.ensemble_swells:
        period = max(float(period), 0.1)
        dur = max(1, int(round(float(duration) * SR)))
        t = 0.0
        index = 0
        while t < total_s:
            chord = chords[index % len(chords)]
            for degree, octave in chord:
                events.append(
                    Event(
                        start=int(round(t * SR)),
                        dur=dur,
                        kind=voice,
                        amp=float(gain),
                        freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1

    for voice, notes, period in scene.ensemble_lines:
        period = max(float(period), 0.1)
        t = 0.0
        while t < total_s:
            for offset, degree, octave, duration, gain in notes:
                start = t + float(offset)
                if start >= total_s:
                    continue
                events.append(
                    Event(
                        start=int(round(start * SR)),
                        dur=max(1, int(round(float(duration) * SR))),
                        kind=voice,
                        amp=float(gain),
                        freq=hz(note_midi(scene.root, scene.scale, int(degree), int(octave))),
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period

    return events


def schedule_ensemble_figures(
    scene: Scene,
    total_frames: int,
    loop_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Layered sustained-voice figures for ``figure_kind="ensemble"``.

    Swell layers are slow overlapping chords (bowed metal, low brass, horn);
    line layers are sparse phrases (flute, reed, oboe, harp).  The sparse bell
    cloud is kept so the ensemble still has the dungeon's struck punctuation.
    """
    if total_frames <= 0 or (
        not scene.ensemble_swells and not scene.ensemble_lines
    ):
        return []
    events: list[Event] = schedule_bells(scene, total_frames, loop_frames, rng)
    events.extend(_schedule_ensemble_layers(scene, total_frames, rng))
    return sorted(events, key=lambda e: e.start)


def schedule_scene_figures(
    scene: Scene,
    total_frames: int,
    loop_frames: int,
    rng: np.random.Generator,
) -> list[Event]:
    """Schedule a scene's primary figure plus its instrument-bed layers.

    Any scene can carry ``ensemble_swells`` and ``ensemble_lines`` in addition
    to its ``figure_kind``.  That lets bells, organ arpeggios, string swells,
    choral swells, and synthwave arpeggios keep their identity while a small
    chamber of extra instruments joins underneath.  For ``figure_kind="ensemble"``
    the layers are the primary figure and the bell cloud is its sparse accent.
    """
    kind = scene.figure_kind
    if kind == "ensemble":
        return schedule_ensemble_figures(scene, total_frames, loop_frames, rng)
    if kind == "organ":
        events = schedule_organ_figures(scene, total_frames, rng)
    elif kind in ("strings", "choir"):
        events = schedule_string_swells(scene, total_frames, kind=kind)
    elif kind == "synthwave":
        events = schedule_synth_figures(scene, total_frames, rng)
    else:
        events = schedule_bells(scene, total_frames, loop_frames, rng)
    events.extend(_schedule_ensemble_layers(scene, total_frames, rng))
    return sorted(events, key=lambda e: e.start)


def _event(kind: str, start_s: float, dur_s: float, amp: float,
           rng: np.random.Generator) -> Event:
    return Event(
        start=max(0, int(round(start_s * SR))),
        dur=max(1, int(round(dur_s * SR))),
        kind=kind,
        amp=float(amp),
        seed=int(rng.integers(0, 2**31 - 1)),
    )


def schedule_pulses(scene: Scene, total_frames: int, rng: np.random.Generator) -> list[Event]:
    """Rhythm/transient events.  Jitter keeps them from sounding quantised."""
    total_s = total_frames / SR
    kind = scene.pulse_kind
    events: list[Event] = []

    if kind == "none":
        return []

    if kind == "crackle":
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.10, float(rng.uniform(0.15, 0.9)), rng))
            t += float(rng.exponential(1.0 / density))
        # Periodically a larger piece of wood settles in the fire.
        t = float(rng.uniform(2.0, 6.0))
        while t < total_s:
            events.append(_event("pop", t, 0.55, float(rng.uniform(0.35, 0.7)), rng))
            t += float(rng.uniform(5.0, 11.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "war":
        period = scene.pulse_period_s
        t = float(rng.uniform(0.0, period))
        beat = 0
        while t < total_s:
            jitter = float(rng.normal(0.0, 0.004))
            start = t + jitter
            if beat % 4 in (0, 2):
                events.append(_event("war_kick", start, 0.42, 1.0 if beat % 8 == 0 else 0.82, rng))
                # A low tom answers the kick on the "and".
                events.append(_event("war_tom", start + period * 0.5, 0.30, 0.42, rng))
            else:
                events.append(_event("war_snare", start, 0.24, 0.82, rng))
                # One sparse metallic tick per bar instead of a hat wash.
                if beat % 4 == 3:
                    events.append(_event("war_hat", start + period * 0.5, 0.06, 0.16, rng))
            if beat % 8 == 7:
                # A tom/snare answer across the last beat of the phrase.
                events.append(_event("war_tom", start + period * 0.5, 0.22, 0.55, rng))
                events.append(_event("war_snare", start + period * 0.75, 0.16, 0.55, rng))
            t += period
            beat += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "clockwork":
        period = max(scene.pulse_period_s, 0.5)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            jitter = float(rng.normal(0.0, 0.01))
            start = max(0.0, t + jitter)
            events.append(_event("engine", start, 0.9, 0.7, rng))
            if index % 2 == 1:
                events.append(_event("valve", start + period * 0.55, 0.12, 0.35, rng))
            if index % 4 == 3:
                events.append(_event("valve", start + period * 0.8, 0.10, 0.20, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "breath":
        period = max(scene.pulse_period_s, 4.0)
        duration = max(1, int(round(period * 0.9 * SR)))
        freq = hz(note_midi(scene.root, scene.scale, 0, 0))
        events = []
        t = 0.0
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=duration,
                    kind="breath",
                    amp=0.6,
                    freq=freq,
                    seed=0,
                )
            )
            t += period
        return events

    if kind == "forge":
        period = max(scene.pulse_period_s, 0.3)
        t = float(rng.uniform(0.0, period))
        beat = 0
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.005)))
            if beat % 4 in (0, 2):
                events.append(_event("forge_kick", start, 0.38, 1.0 if beat % 8 == 0 else 0.82, rng))
            else:
                events.append(_event("forge_snare", start, 0.22, 0.55, rng))
            if beat % 2 == 0:
                degree = 0 if beat % 8 < 4 else 4
                events.append(
                    Event(
                        start=int(round(start * SR)),
                        dur=int(round(1.2 * SR)),
                        kind="anvil",
                        amp=0.48 if beat % 4 == 0 else 0.34,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 1)),
                        timbre="clang",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if beat % 8 == 6:
                events.append(_event("steam", start + period * 0.5, 1.8, 0.5, rng))
            t += period
            beat += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "gust":
        period = max(scene.pulse_period_s, 6.0)
        duration = max(1, int(round(min(period * 0.7, 9.0) * SR)))
        whistle_freq = hz(note_midi(scene.root, scene.scale, 4, 2))
        events = []
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=duration,
                    kind="gust",
                    amp=0.85,
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            events.append(
                Event(
                    start=int(round((t + period * 0.55) * SR)),
                    dur=int(round(2.4 * SR)),
                    kind="whistle",
                    amp=0.28,
                    freq=whistle_freq,
                    timbre="chime",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
        return sorted(events, key=lambda e: e.start)

    if kind == "quake":
        period = max(scene.pulse_period_s, 4.0)
        events = []
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(
                _event("quake", t, min(period * 0.7, 5.5), 1.0, rng)
            )
            events.append(
                Event(
                    start=int(round((t + period * 0.45) * SR)),
                    dur=int(round(1.4 * SR)),
                    kind="rock",
                    amp=0.32,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                    timbre="stone",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
        return sorted(events, key=lambda e: e.start)

    if kind == "flame":
        events = []
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.10, float(rng.uniform(0.15, 0.9)), rng))
            t += float(rng.exponential(1.0 / density))
        period = max(scene.pulse_period_s, 3.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(_event("roar", t, min(period * 0.85, 5.0), 0.7, rng))
            t += period
        return sorted(events, key=lambda e: e.start)

    if kind == "tide":
        period = max(scene.pulse_period_s, 5.0)
        events = []
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("wave", t, min(period * 0.85, 9.0), 0.9, rng))
            if index % 2 == 0:
                events.append(
                    Event(
                        start=int(round((t + period * 0.3) * SR)),
                        dur=int(round(1.8 * SR)),
                        kind="drip",
                        amp=0.34,
                        freq=hz(note_midi(scene.root, scene.scale, 4, 3)),
                        timbre="drop",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "march":
        period = max(scene.pulse_period_s, 0.30)
        t = float(rng.uniform(0.0, period))
        beat = 0
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.003)))
            if beat % 4 in (0, 2):
                events.append(
                    _event("war_kick", start, 0.42, 1.0 if beat % 8 == 0 else 0.82, rng)
                )
            else:
                events.append(_event("war_snare", start, 0.24, 0.72, rng))
            if beat % 8 == 4:
                events.append(
                    Event(
                        start=int(round(start * SR)),
                        dur=int(round(1.0 * SR)),
                        kind="anvil",
                        amp=0.30,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                        timbre="iron",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            beat += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "wild":
        events = []
        period = max(scene.pulse_period_s, 1.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.012)))
            events.append(_event("hoof", start, 0.42, 0.62, rng))
            if index % 2 == 1:
                events.append(_event("hoof", start + 0.12, 0.36, 0.40, rng))
            t += period
            index += 1
        density = max(scene.pulse_density_per_min, 1.0) / 180.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(3, 5))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(0.55 * SR)),
                    kind="chirp",
                    amp=float(rng.uniform(0.14, 0.26)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="pluck",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / density))
        t = float(rng.uniform(8.0, 18.0))
        while t < total_s:
            events.append(_event("growl", t, 1.8, 0.30, rng))
            t += float(rng.uniform(18.0, 32.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "chaos":
        events = []
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        index = 0
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.02)))
            if index % 3 == 1:
                degree = int(rng.integers(0, len(scene.scale)))
                octave = int(rng.integers(1, 4))
                events.append(
                    Event(
                        start=int(round(start * SR)),
                        dur=int(round(1.6 * SR)),
                        kind="shriek",
                        amp=float(rng.uniform(0.18, 0.35)),
                        freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                        timbre="clang",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            elif index % 3 == 2:
                events.append(_event("warp", start, 1.4, float(rng.uniform(0.25, 0.45)), rng))
            else:
                events.append(_event("chaos_hit", start, 0.7, float(rng.uniform(0.5, 0.9)), rng))
            t += float(rng.exponential(1.0 / density))
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "souls":
        period = max(scene.pulse_period_s, 4.0)
        wail_freq = hz(note_midi(scene.root, scene.scale, 0, 1))
        chain_freq = hz(note_midi(scene.root, scene.scale, 4, 1))
        events = []
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(min(period * 0.8, 6.0) * SR)),
                    kind="wail",
                    amp=0.60,
                    freq=wail_freq,
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            events.append(
                Event(
                    start=int(round((t + period * 0.45) * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="chain",
                    amp=0.30,
                    freq=chain_freq,
                    timbre="iron",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
        return sorted(events, key=lambda e: e.start)

    if kind == "storm":
        period = max(scene.pulse_period_s, 0.40)
        t = float(rng.uniform(0.0, period))
        beat = 0
        events = []
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.006)))
            if beat % 4 in (0, 2):
                events.append(
                    _event("war_kick", start, 0.42, 1.0 if beat % 8 == 0 else 0.80, rng)
                )
            else:
                events.append(_event("war_snare", start, 0.24, 0.68, rng))
            if beat % 8 == 4:
                events.append(_event("thunder", start, 3.5, 0.55, rng))
            t += period
            beat += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "whisper":
        period = max(scene.pulse_period_s, 6.0)
        events = []
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("whisper", t, min(period * 0.8, 8.0), 0.55, rng))
            if index % 2 == 1:
                events.append(
                    Event(
                        start=int(round((t + period * 0.5) * SR)),
                        dur=int(round(0.8 * SR)),
                        kind="raven",
                        amp=0.30,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 2)),
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "bustle":
        events = []
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            start = max(0.0, t + float(rng.normal(0.0, 0.012)))
            roll = float(rng.random())
            if roll < 0.55:
                events.append(_event("stomp", start, 0.55, float(rng.uniform(0.35, 0.70)), rng))
            elif roll < 0.90:
                events.append(_event("wood", start, 0.16, float(rng.uniform(0.20, 0.45)), rng))
            else:
                events.append(_event("cart", start, 1.2, float(rng.uniform(0.25, 0.45)), rng))
            t += float(rng.exponential(1.0 / density))
        return sorted(events, key=lambda e: e.start)

    if kind == "ritual":
        period = max(scene.pulse_period_s, 6.0)
        events = []
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            degree = 0 if index % 2 == 0 else 4
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(4.5 * SR)),
                    kind="bell",
                    amp=0.45,
                    freq=hz(note_midi(scene.root, scene.scale, degree, 1)),
                    timbre="bell",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
            index += 1
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.10, float(rng.uniform(0.08, 0.18)), rng))
            t += float(rng.exponential(1.0 / density))
        return sorted(events, key=lambda e: e.start)

    if kind == "woodland":
        events = []
        bird_density = max(scene.pulse_density_per_min, 1.0) / 180.0
        t = float(rng.exponential(1.0 / bird_density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(3, 6))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(0.55 * SR)),
                    kind="chirp",
                    amp=float(rng.uniform(0.14, 0.30)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="pluck",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / bird_density))
        insect_density = max(scene.pulse_density_per_min, 1.0) / 150.0
        t = float(rng.exponential(1.0 / insect_density))
        while t < total_s:
            events.append(_event("crackle", t, 0.08, float(rng.uniform(0.05, 0.14)), rng))
            t += float(rng.exponential(1.0 / insect_density))
        t = float(rng.uniform(6.0, 14.0))
        while t < total_s:
            events.append(_event("wood", t, 0.20, 0.25, rng))
            t += float(rng.uniform(10.0, 20.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "sea":
        events = []
        period = max(scene.pulse_period_s, 5.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("wave", t, min(period * 0.9, 10.0), 0.80, rng))
            if index % 2 == 0:
                events.append(_event("hull", t + period * 0.45, 2.0, 0.30, rng))
            t += period
            index += 1
        gull_density = max(scene.pulse_density_per_min, 1.0) / 120.0
        t = float(rng.exponential(1.0 / gull_density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(4, 6))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(0.60 * SR)),
                    kind="chirp",
                    amp=float(rng.uniform(0.12, 0.25)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="pluck",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / gull_density))
        return sorted(events, key=lambda e: e.start)

    if kind == "mountain":
        events = []
        period = max(scene.pulse_period_s, 6.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("gust", t, min(period * 0.9, 8.0), 0.80, rng))
            if index % 2 == 1:
                events.append(
                    Event(
                        start=int(round((t + period * 0.45) * SR)),
                        dur=int(round(1.6 * SR)),
                        kind="rock",
                        amp=0.34,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                        timbre="stone",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "ice":
        # Wide wind over a frozen plain, punctuated by cracking ice.
        events = []
        period = max(scene.pulse_period_s, 8.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(_event("gust", t, min(period * 0.8, 10.0), 0.55, rng))
            t += period
        crack_density = max(scene.pulse_density_per_min, 0.5) / 60.0
        t = float(rng.exponential(1.0 / crack_density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(3, 5))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="ice",
                    amp=float(rng.uniform(0.22, 0.55)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="crystal",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / crack_density))
        return sorted(events, key=lambda e: e.start)


    if kind == "rain":
        # Jungle: overlapping rain sheets, insects, birds, and one distant animal.
        events = []
        period = max(scene.pulse_period_s, 2.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(rng.uniform(2.5, 4.5) * SR)),
                    kind="steam",
                    amp=float(rng.uniform(0.10, 0.22)),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(period * 0.55, period * 1.15))
        density = max(scene.pulse_density_per_min, 1.0) / 90.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.08, float(rng.uniform(0.04, 0.12)), rng))
            t += float(rng.exponential(1.0 / density))
        density = max(scene.pulse_density_per_min, 1.0) / 180.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(3, 6))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(0.50 * SR)),
                    kind="chirp",
                    amp=float(rng.uniform(0.10, 0.22)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="pluck",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / density))
        t = float(rng.uniform(10.0, 22.0))
        while t < total_s:
            events.append(_event("growl", t, 2.0, 0.22, rng))
            t += float(rng.uniform(24.0, 40.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "underdark":
        # Drips, alien crystal chimes, and something breathing further in.
        events = []
        period = max(scene.pulse_period_s, 6.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.2 * SR)),
                    kind="drip",
                    amp=float(rng.uniform(0.12, 0.22)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, 3)),
                    timbre="drop",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 2 == 1:
                degree = 0 if rng.random() < 0.7 else 3
                events.append(
                    Event(
                        start=int(round((t + period * 0.3) * SR)),
                        dur=int(round(3.5 * SR)),
                        kind="bell",
                        amp=0.16,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                        timbre="crystal",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 3 == 2:
                events.append(_event("growl", t + period * 0.55, 2.4, 0.22, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "harbor":
        # Surf, hull, gulls, dock work, and a bell across the water.
        events = []
        period = max(scene.pulse_period_s, 4.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("wave", t, min(period * 0.8, 7.0), 0.55, rng))
            events.append(_event("hull", t + period * 0.45, 1.8, 0.22, rng))
            if index % 2 == 0:
                degree = int(rng.integers(0, len(scene.scale)))
                octave = int(rng.integers(4, 6))
                events.append(
                    Event(
                        start=int(round((t + period * 0.6) * SR)),
                        dur=int(round(0.55 * SR)),
                        kind="chirp",
                        amp=float(rng.uniform(0.10, 0.18)),
                        freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                        timbre="pluck",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 3 == 2:
                events.append(_event("cart", t + period * 0.25, 1.2, 0.20, rng))
            if index % 4 == 3:
                events.append(_event("wood", t + period * 0.7, 0.16, 0.16, rng))
            if index % 2 == 1:
                events.append(
                    Event(
                        start=int(round((t + period * 0.2) * SR)),
                        dur=int(round(4.0 * SR)),
                        kind="bell",
                        amp=0.10,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 2)),
                        timbre="bell",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "coast":
        # Surf, wind, gulls, and the occasional stone shifting on the cliff.
        events = []
        period = max(scene.pulse_period_s, 8.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("wave", t, min(period * 0.85, 9.0), 0.65, rng))
            events.append(_event("gust", t + period * 0.4, min(period * 0.5, 6.0), 0.45, rng))
            if index % 2 == 0:
                degree = int(rng.integers(0, len(scene.scale)))
                octave = int(rng.integers(4, 6))
                events.append(
                    Event(
                        start=int(round((t + period * 0.7) * SR)),
                        dur=int(round(0.55 * SR)),
                        kind="chirp",
                        amp=float(rng.uniform(0.10, 0.18)),
                        freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                        timbre="pluck",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 3 == 2:
                events.append(
                    Event(
                        start=int(round((t + period * 0.55) * SR)),
                        dur=int(round(1.4 * SR)),
                        kind="rock",
                        amp=0.18,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                        timbre="stone",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "river":
        # A moving current, bubbles, birds in the reeds, and a settling branch.
        events = []
        period = max(scene.pulse_period_s, 3.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(rng.uniform(2.5, 4.0) * SR)),
                    kind="steam",
                    amp=float(rng.uniform(0.08, 0.16)),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 2 == 0:
                degree = int(rng.integers(0, len(scene.scale)))
                events.append(
                    Event(
                        start=int(round((t + period * 0.5) * SR)),
                        dur=int(round(1.0 * SR)),
                        kind="drip",
                        amp=0.10,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 3)),
                        timbre="drop",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += float(rng.uniform(period * 0.7, period * 1.2))
            index += 1
        density = max(scene.pulse_density_per_min, 1.0) / 180.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            octave = int(rng.integers(3, 6))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(0.50 * SR)),
                    kind="chirp",
                    amp=float(rng.uniform(0.10, 0.20)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, octave)),
                    timbre="pluck",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.exponential(1.0 / density))
        t = float(rng.uniform(20.0, 35.0))
        while t < total_s:
            events.append(_event("wood", t, 0.16, 0.12, rng))
            t += float(rng.uniform(20.0, 35.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "plains":
        # Wide wind, insects, and thunder that stays on the horizon.
        events = []
        period = max(scene.pulse_period_s, 8.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(_event("gust", t, min(period * 0.9, 11.0), 0.60, rng))
            t += period
        density = max(scene.pulse_density_per_min, 1.0) / 150.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.08, float(rng.uniform(0.04, 0.10)), rng))
            t += float(rng.exponential(1.0 / density))
        t = float(rng.uniform(24.0, 40.0))
        while t < total_s:
            events.append(_event("thunder", t, 4.5, 0.45, rng))
            t += float(rng.uniform(28.0, 50.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "crossroads":
        # Wind, a cart, hooves, and a village bell you cannot see.
        events = []
        period = max(scene.pulse_period_s, 10.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("gust", t, min(period * 0.8, 9.0), 0.45, rng))
            if index % 2 == 0:
                events.append(_event("cart", t + period * 0.3, 1.4, 0.22, rng))
            if index % 3 == 1:
                events.append(_event("wood", t + period * 0.6, 0.16, 0.16, rng))
            if index % 3 == 2:
                events.append(_event("hoof", t + period * 0.75, 0.42, 0.16, rng))
            if index % 4 == 3:
                events.append(
                    Event(
                        start=int(round((t + period * 0.15) * SR)),
                        dur=int(round(5.0 * SR)),
                        kind="bell",
                        amp=0.13,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 2)),
                        timbre="bell",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "prison":
        # Cell drips, a chain, a distant door, and low voices.
        events = []
        period = max(scene.pulse_period_s, 6.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.2 * SR)),
                    kind="drip",
                    amp=float(rng.uniform(0.10, 0.18)),
                    freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                    timbre="drop",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 2 == 0:
                events.append(
                    Event(
                        start=int(round((t + period * 0.4) * SR)),
                        dur=int(round(1.5 * SR)),
                        kind="chain",
                        amp=0.16,
                        freq=hz(note_midi(scene.root, scene.scale, 4, 1)),
                        timbre="iron",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 3 == 1:
                events.append(_event("stomp", t + period * 0.6, 0.7, 0.22, rng))
            if index % 4 == 3:
                events.append(_event("whisper", t + period * 0.2, 4.0, 0.18, rng))
            if index % 5 == 4:
                events.append(_event("wood", t + period * 0.8, 0.16, 0.14, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "asylum":
        # A clock that never quite agrees with itself, then doors and voices.
        events = []
        period = max(scene.pulse_period_s, 0.8)
        t = 0.0
        index = 0
        while t < total_s:
            events.append(
                _event("valve", t, 0.10, 0.13 if index % 2 == 0 else 0.08, rng)
            )
            t += period
            index += 1
        t = float(rng.uniform(6.0, 10.0))
        while t < total_s:
            events.append(_event("whisper", t, 4.0, 0.22, rng))
            t += float(rng.uniform(9.0, 16.0))
        t = float(rng.uniform(12.0, 20.0))
        while t < total_s:
            events.append(_event("stomp", t, 0.7, 0.26, rng))
            t += float(rng.uniform(18.0, 30.0))
        t = float(rng.uniform(10.0, 18.0))
        while t < total_s:
            degree = int(rng.integers(0, len(scene.scale)))
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(3.0 * SR)),
                    kind="bell",
                    amp=0.12,
                    freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                    timbre="shadow",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(18.0, 30.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "canyon":
        # Long wind, a whistle that comes back changed, and loose rock.
        events = []
        period = max(scene.pulse_period_s, 12.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("gust", t, min(period * 0.95, 13.0), 0.65, rng))
            events.append(
                Event(
                    start=int(round((t + period * 0.35) * SR)),
                    dur=int(round(3.0 * SR)),
                    kind="whistle",
                    amp=0.30,
                    freq=hz(note_midi(scene.root, scene.scale, 4, 2)),
                    timbre="chime",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 2 == 1:
                events.append(
                    Event(
                        start=int(round((t + period * 0.7) * SR)),
                        dur=int(round(1.4 * SR)),
                        kind="rock",
                        amp=0.18,
                        freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                        timbre="stone",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "volcano":
        # Rumble, ash wind, a distant eruption, and embers on the slope.
        events = []
        period = max(scene.pulse_period_s, 8.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("quake", t, min(period * 0.7, 7.0), 0.75, rng))
            events.append(_event("gust", t + period * 0.25, min(period * 0.5, 6.0), 0.30, rng))
            if index % 2 == 0:
                events.append(_event("roar", t + period * 0.55, 5.0, 0.30, rng))
            t += period
            index += 1
        density = max(scene.pulse_density_per_min, 1.0) / 60.0
        t = float(rng.exponential(1.0 / density))
        while t < total_s:
            events.append(_event("crackle", t, 0.10, float(rng.uniform(0.05, 0.14)), rng))
            t += float(rng.exponential(1.0 / density))
        return sorted(events, key=lambda e: e.start)


    if kind == "ambush":
        # A held breath, irregular impacts, and one piece of steel.
        events = []
        period = max(scene.pulse_period_s, 1.2)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("heartbeat", t, 1.0, 0.55, rng))
            if index % 2 == 1:
                events.append(
                    _event("stomp", t + period * 0.35, 0.5, float(rng.uniform(0.20, 0.40)), rng)
                )
            if index % 3 == 2:
                events.append(_event("wood", t + period * 0.6, 0.12, 0.25, rng))
            if index % 4 == 3:
                degree = int(rng.integers(0, len(scene.scale)))
                events.append(
                    Event(
                        start=int(round((t + period * 0.75) * SR)),
                        dur=int(round(0.8 * SR)),
                        kind="shriek",
                        amp=0.22,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                        timbre="clang",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "chase":
        # A hard gallop with wind tearing past and the odd loose board.
        events = []
        period = max(scene.pulse_period_s, 0.32)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("hoof", t, 0.30, 0.55 if index % 4 == 0 else 0.40, rng))
            events.append(_event("hoof", t + period * 0.33, 0.26, 0.30, rng))
            if index % 4 == 2:
                events.append(_event("hoof", t + period * 0.66, 0.24, 0.26, rng))
            if index % 8 == 7:
                events.append(_event("gust", t + period * 0.5, 2.0, 0.35, rng))
            if index % 16 == 11:
                events.append(_event("wood", t, 0.14, 0.20, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "duel":
        # Heartbeat, a step, steel, and the space between exchanges.
        events = []
        period = max(scene.pulse_period_s, 1.4)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("heartbeat", t, 1.0, 0.60, rng))
            if index % 2 == 1:
                events.append(_event("stomp", t + period * 0.45, 0.4, 0.22, rng))
            if index % 3 == 0:
                degree = int(rng.integers(0, len(scene.scale)))
                events.append(
                    Event(
                        start=int(round((t + period * 0.1) * SR)),
                        dur=int(round(0.9 * SR)),
                        kind="shriek",
                        amp=0.18,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                        timbre="clang",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 5 == 3:
                events.append(_event("whisper", t + period * 0.2, 2.5, 0.12, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "boss_phase":
        # The lair drum doubles and the war kit answers it.
        events = []
        period = max(scene.pulse_period_s, 1.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("gong_drum", t, 3.2, 0.85, rng))
            if index % 2 == 1:
                events.append(_event("war_kick", t + period * 0.5, 0.42, 0.70, rng))
                events.append(_event("war_tom", t + period * 0.75, 0.28, 0.45, rng))
            if index % 4 == 3:
                degree = 0 if rng.random() < 0.7 else 4
                events.append(
                    Event(
                        start=int(round((t + period * 0.3) * SR)),
                        dur=int(round(1.4 * SR)),
                        kind="shriek",
                        amp=0.20,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                        timbre="clang",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "siege":
        # Distant drums, a ram on the wall, and horns that never quite stop.
        events = []
        period = max(scene.pulse_period_s, 1.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            if index % 4 in (0, 2):
                events.append(_event("war_kick", t, 0.42, 0.45, rng))
            else:
                events.append(_event("war_tom", t, 0.30, 0.35, rng))
            if index % 8 == 7:
                events.append(_event("quake", t + period * 0.5, 3.0, 0.50, rng))
            t += period
            index += 1
        t = float(rng.uniform(12.0, 20.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(6.0 * SR)),
                    kind="wail",
                    amp=0.26,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 1)),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(18.0, 30.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "skirmish":
        # A dense but light kit; the heartbeat keeps the low end filled.
        events = []
        period = max(scene.pulse_period_s, 0.45)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            if index % 4 == 0:
                events.append(_event("war_kick", t, 0.42, 0.50, rng))
            elif index % 2 == 0:
                events.append(_event("war_tom", t, 0.30, 0.40, rng))
            else:
                events.append(_event("war_snare", t, 0.24, 0.40, rng))
            events.append(_event("war_hat", t + period * 0.5, 0.06, 0.18, rng))
            events.append(_event("heartbeat", t, 1.0, 0.35, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)


    if kind == "tension":
        # A held pulse, a clock, a creak, and something held back.
        events = []
        period = max(scene.pulse_period_s, 1.5)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("heartbeat", t, 1.0, 0.45, rng))
            events.append(_event("valve", t + period * 0.5, 0.08, 0.12, rng))
            if index % 3 == 2:
                events.append(_event("wood", t + period * 0.75, 0.16, 0.18, rng))
            if index % 5 == 4:
                events.append(_event("whisper", t + period * 0.2, 3.0, 0.12, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "dread":
        # A slow heart, a chain, a growl, and a gong behind the wall.
        events = []
        period = max(scene.pulse_period_s, 2.5)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("heartbeat", t, 1.2, 0.55, rng))
            if index % 2 == 1:
                events.append(
                    Event(
                        start=int(round((t + period * 0.4) * SR)),
                        dur=int(round(1.5 * SR)),
                        kind="chain",
                        amp=0.14,
                        freq=hz(note_midi(scene.root, scene.scale, 4, 1)),
                        timbre="iron",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 3 == 2:
                events.append(_event("growl", t + period * 0.6, 2.8, 0.22, rng))
            if index % 5 == 4:
                events.append(_event("gong", t + period * 0.2, 5.0, 0.20, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "mystery":
        # Wooden knocks, a chime, a drip, and a whisper with no source.
        events = []
        period = max(scene.pulse_period_s, 4.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            if index % 2 == 0:
                events.append(_event("wood", t, 0.16, 0.18, rng))
            if index % 3 == 1:
                degree = int(rng.integers(0, len(scene.scale)))
                events.append(
                    Event(
                        start=int(round((t + period * 0.4) * SR)),
                        dur=int(round(2.4 * SR)),
                        kind="whistle",
                        amp=0.16,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 3)),
                        timbre="chime",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 4 == 2:
                degree = int(rng.integers(0, len(scene.scale)))
                events.append(
                    Event(
                        start=int(round((t + period * 0.7) * SR)),
                        dur=int(round(1.0 * SR)),
                        kind="drip",
                        amp=0.10,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 3)),
                        timbre="drop",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            if index % 5 == 3:
                events.append(_event("whisper", t + period * 0.2, 3.0, 0.10, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "wonder":
        # Slow breath, a high chime, and a wind that opens outward.
        events = []
        period = max(scene.pulse_period_s, 6.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(min(period * 0.95, 8.0) * SR)),
                    kind="breath",
                    amp=0.45,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 0)),
                    seed=0,
                )
            )
            degree = (0, 2, 4)[index % 3]
            events.append(
                Event(
                    start=int(round((t + period * 0.45) * SR)),
                    dur=int(round(2.6 * SR)),
                    kind="whistle",
                    amp=0.22,
                    freq=hz(note_midi(scene.root, scene.scale, degree, 3)),
                    timbre="chime",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 3 == 2:
                events.append(_event("gust", t + period * 0.6, 4.0, 0.18, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "hope":
        # A warm breath and a bell that sounds like morning.
        events = []
        period = max(scene.pulse_period_s, 5.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(min(period * 0.9, 6.0) * SR)),
                    kind="breath",
                    amp=0.40,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 0)),
                    seed=0,
                )
            )
            degree = (0, 2, 4)[index % 3]
            events.append(
                Event(
                    start=int(round((t + period * 0.5) * SR)),
                    dur=int(round(3.0 * SR)),
                    kind="bell",
                    amp=0.14,
                    freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                    timbre="chime",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            if index % 3 == 2:
                events.append(_event("wood", t + period * 0.2, 0.16, 0.10, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "grief":
        # Slow breath, a distant bell, and a drip in an empty room.
        events = []
        period = max(scene.pulse_period_s, 7.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(min(period * 0.95, 9.0) * SR)),
                    kind="breath",
                    amp=0.35,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 0)),
                    seed=0,
                )
            )
            degree = 0 if index % 2 == 0 else 4
            events.append(
                Event(
                    start=int(round((t + period * 0.4) * SR)),
                    dur=int(round(6.0 * SR)),
                    kind="bell",
                    amp=0.16,
                    freq=hz(note_midi(scene.root, scene.scale, degree, 1)),
                    timbre="bell",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            events.append(
                Event(
                    start=int(round((t + period * 0.7) * SR)),
                    dur=int(round(0.9 * SR)),
                    kind="drip",
                    amp=0.08,
                    freq=hz(note_midi(scene.root, scene.scale, 2, 3)),
                    timbre="drop",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "urgency":
        # A clock at double speed with an engine under it.
        events = []
        period = max(scene.pulse_period_s, 0.35)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("valve", t, 0.08, 0.12 if index % 2 == 0 else 0.08, rng))
            if index % 4 == 0:
                events.append(_event("engine", t, 0.9, 0.22, rng))
            if index % 8 == 6:
                events.append(_event("wood", t + period * 0.5, 0.12, 0.12, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "triumph":
        # A gong on the downbeat, drums, and a bright bell.
        events = []
        period = max(scene.pulse_period_s, 1.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            if index % 4 == 0:
                events.append(_event("gong_drum", t, 3.2, 0.70, rng))
            if index % 2 == 0:
                events.append(_event("war_kick", t, 0.42, 0.50, rng))
            else:
                events.append(_event("war_tom", t, 0.30, 0.40, rng))
            if index % 4 == 3:
                degree = 0 if index % 8 == 3 else 4
                events.append(
                    Event(
                        start=int(round((t + period * 0.5) * SR)),
                        dur=int(round(4.0 * SR)),
                        kind="bell",
                        amp=0.16,
                        freq=hz(note_midi(scene.root, scene.scale, degree, 2)),
                        timbre="chime",
                        seed=int(rng.integers(0, 2**31 - 1)),
                    )
                )
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    if kind == "catacomb":
        # The new dungeon bed: a slow heartbeat, water, a chain, settling
        # stone, and one enormous gong somewhere out of sight.
        events = []
        period = max(scene.pulse_period_s, 5.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(_event("heartbeat", t, 1.1, 0.85, rng))
            if rng.random() < 0.35:
                events.append(_event("heartbeat", t + 0.34, 0.9, 0.45, rng))
            t += period * float(rng.uniform(0.92, 1.08))

        t = float(rng.uniform(1.5, 6.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="drip",
                    amp=float(rng.uniform(0.05, 0.12)),
                    freq=hz(note_midi(
                        scene.root, scene.scale,
                        int(rng.choice((0, 2, 4, 6))), int(rng.choice((2, 3))),
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(3.5, 11.0))

        t = float(rng.uniform(8.0, 16.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.4 * SR)),
                    kind="chain",
                    amp=float(rng.uniform(0.10, 0.18)),
                    freq=hz(note_midi(
                        scene.root, scene.scale, int(rng.choice((0, 4))), 1
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(18.0, 34.0))

        t = float(rng.uniform(10.0, 20.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="rock",
                    amp=float(rng.uniform(0.08, 0.16)),
                    freq=hz(note_midi(
                        scene.root, scene.scale,
                        int(rng.choice((0, 3, 4, 6))), int(rng.choice((0, 1))),
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(22.0, 40.0))

        t = float(rng.uniform(30.0, 45.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(6.0 * SR)),
                    kind="gong",
                    amp=0.10,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 0)),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(45.0, 70.0))

        return sorted(events, key=lambda e: e.start)

    if kind == "crawl":
        # Sparse water, settling stone, and one chain far enough away to be a
        # rumor.  No heartbeat and no gong: the room is the rhythm.
        events = []
        t = float(rng.uniform(2.0, 6.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="drip",
                    amp=float(rng.uniform(0.04, 0.10)),
                    freq=hz(note_midi(
                        scene.root, scene.scale,
                        int(rng.choice((0, 2, 4, 6))), int(rng.choice((2, 3))),
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(6.0, 14.0))

        t = float(rng.uniform(20.0, 35.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.6 * SR)),
                    kind="rock",
                    amp=float(rng.uniform(0.05, 0.10)),
                    freq=hz(note_midi(
                        scene.root, scene.scale,
                        int(rng.choice((0, 3, 4))), int(rng.choice((0, 1))),
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(40.0, 60.0))

        t = float(rng.uniform(35.0, 50.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.4 * SR)),
                    kind="chain",
                    amp=float(rng.uniform(0.06, 0.10)),
                    freq=hz(note_midi(
                        scene.root, scene.scale, int(rng.choice((0, 4))), 1
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(50.0, 70.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "crawl_heart":
        # A slow, quiet heartbeat with water between the beats.  Used when the
        # crawl needs a pulse but not a drum.
        events = []
        period = max(scene.pulse_period_s, 12.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(_event("heartbeat", t, 1.1, 0.55, rng))
            t += period * float(rng.uniform(0.90, 1.10))

        t = float(rng.uniform(3.0, 8.0))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(1.5 * SR)),
                    kind="drip",
                    amp=float(rng.uniform(0.03, 0.08)),
                    freq=hz(note_midi(
                        scene.root, scene.scale,
                        int(rng.choice((0, 2, 4))), int(rng.choice((2, 3))),
                    )),
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += float(rng.uniform(8.0, 16.0))
        return sorted(events, key=lambda e: e.start)

    if kind == "calm":
        # Almost no pulse: one breath, one drip, one chime.
        events = []
        period = max(scene.pulse_period_s, 8.0)
        t = float(rng.uniform(0.0, period))
        while t < total_s:
            events.append(
                Event(
                    start=int(round(t * SR)),
                    dur=int(round(min(period * 0.95, 12.0) * SR)),
                    kind="breath",
                    amp=0.40,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 0)),
                    seed=0,
                )
            )
            events.append(_event("drip", t + period * 0.6, 0.9, 0.07, rng))
            events.append(
                Event(
                    start=int(round((t + period * 0.3) * SR)),
                    dur=int(round(4.0 * SR)),
                    kind="bell",
                    amp=0.10,
                    freq=hz(note_midi(scene.root, scene.scale, 0, 2)),
                    timbre="chime",
                    seed=int(rng.integers(0, 2**31 - 1)),
                )
            )
            t += period
        return sorted(events, key=lambda e: e.start)

    if kind == "unease":
        # A whisper, a tick, a door, and a creak that is probably the house.
        events = []
        period = max(scene.pulse_period_s, 4.0)
        t = float(rng.uniform(0.0, period))
        index = 0
        while t < total_s:
            events.append(_event("whisper", t, 4.0, 0.20, rng))
            events.append(_event("valve", t + period * 0.35, 0.08, 0.10, rng))
            if index % 2 == 1:
                events.append(_event("stomp", t + period * 0.6, 0.6, 0.16, rng))
            if index % 3 == 2:
                events.append(_event("wood", t + period * 0.2, 0.16, 0.14, rng))
            t += period
            index += 1
        return sorted(events, key=lambda e: e.start)

    period = max(scene.pulse_period_s, 0.05)
    t = float(rng.uniform(0.0, period))
    index = 0
    while t < total_s:
        jitter = float(rng.normal(0.0, 0.007))
        start = max(0.0, t + jitter)
        if kind == "heartbeat":
            events.append(_event("heartbeat", start, 1.1, 1.0, rng))
        elif kind == "stomp":
            events.append(_event("stomp", start, 0.55, 1.0, rng))
            if index % 2 == 1:
                events.append(_event("wood", start + period * 0.52, 0.16, 0.30, rng))
        elif kind == "hoof":
            events.append(_event("hoof", start, 0.42, 1.0, rng))
            events.append(_event("hoof", start + 0.11, 0.36, 0.62, rng))
        elif kind == "gong_drum":
            events.append(_event("gong_drum", start, 3.2, 1.0, rng))
            events.append(_event("gong", start + 0.04, 5.0, 0.55, rng))
        else:
            raise ValueError(f"{scene.name}: unknown pulse kind {kind!r}")
        t += period
        index += 1
    return sorted(events, key=lambda e: e.start)


# ---------------------------------------------------------------------------
# Event synthesis
# ---------------------------------------------------------------------------


def _pulse_signal(event: Event, t: np.ndarray, abs_offset: int) -> np.ndarray:
    kind = event.kind
    if kind == "heartbeat":
        return thump(t, 68.0, 34.0, decay=6.5, sweep=9.0)
    if kind == "stomp":
        return thump(t, 108.0, 44.0, decay=9.0, sweep=12.0) + 0.15 * wood(
            t, seed=event.seed, offset=abs_offset
        )
    if kind == "wood":
        return wood(t, seed=event.seed, offset=abs_offset)
    if kind == "hoof":
        return 0.8 * thump(t, 155.0, 72.0, decay=16.0, sweep=18.0) + 0.22 * noise_hit(
            t, decay=40.0, seed=event.seed, offset=abs_offset, bright=False
        )
    if kind == "crackle":
        return 0.65 * noise_hit(t, decay=55.0, seed=event.seed, offset=abs_offset) + 0.25 * (
            np.sin(2.0 * np.pi * 2350.0 * t) * np.exp(-90.0 * t)
        )
    if kind == "pop":
        return 0.7 * thump(t, 190.0, 70.0, decay=12.0, sweep=14.0) + 0.4 * noise_hit(
            t, decay=35.0, seed=event.seed, offset=abs_offset
        )
    if kind == "gong_drum":
        return thump(t, 72.0, 30.0, decay=1.8, sweep=3.0) + 0.45 * bell(
            t, 55.0, "gong", 3.2
        )
    if kind == "gong":
        return 0.8 * bell(t, 73.4, "gong", 5.0)
    if kind == "breath":
        duration = event.dur / SR
        return 0.8 * pad(
            t, event.freq, duration,
            attack=duration * 0.35, release=duration * 0.45, detune_cents=4.0,
        )
    if kind == "engine":
        return 0.75 * thump(t, 90.0, 32.0, decay=2.2, sweep=3.5) + 0.12 * noise_hit(
            t, decay=25.0, seed=event.seed, offset=abs_offset, bright=False
        )
    if kind == "valve":
        return 0.35 * noise_hit(t, decay=55.0, seed=event.seed, offset=abs_offset) + 0.15 * wood(
            t, seed=event.seed, offset=abs_offset
        )
    if kind == "war_kick":
        return thump(t, 110.0, 36.0, decay=7.0, sweep=11.0) + 0.35 * thump(
            t, 55.0, 30.0, decay=4.0, sweep=6.0
        )
    if kind == "war_tom":
        return 0.82 * thump(t, 150.0, 68.0, decay=13.0, sweep=15.0) + 0.18 * noise_hit(
            t, decay=50.0, seed=event.seed, offset=abs_offset, bright=False
        )
    if kind == "war_snare":
        return 0.72 * noise_hit(t, decay=28.0, seed=event.seed, offset=abs_offset) + 0.25 * thump(
            t, 230.0, 150.0, decay=24.0, sweep=18.0
        )
    if kind == "war_hat":
        return 0.55 * noise_hit(t, decay=70.0, seed=event.seed, offset=abs_offset)
    if kind == "forge_kick":
        return thump(t, 108.0, 37.0, decay=7.5, sweep=11.0) + 0.22 * noise_hit(
            t, decay=42.0, seed=event.seed, offset=abs_offset
        )
    if kind == "forge_snare":
        return 0.62 * noise_hit(t, decay=30.0, seed=event.seed, offset=abs_offset) + 0.20 * thump(
            t, 220.0, 140.0, decay=26.0, sweep=18.0
        )
    if kind == "anvil":
        return bell(t, event.freq, "clang", min(1.2, event.dur / SR))
    if kind == "steam":
        return 0.75 * noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=500.0, hi=7000.0, attack=0.18, release=0.55,
        )
    if kind == "gust":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=90.0, hi=2600.0, attack=0.35, release=0.55,
        )
    if kind == "whistle":
        return 0.65 * bell(t, event.freq, "chime", event.dur / SR)
    if kind == "quake":
        return thump(t, 44.0, 21.0, decay=1.0, sweep=1.6) + 0.45 * noise_hit(
            t, decay=1.2, seed=event.seed, offset=abs_offset, bright=False
        )
    if kind == "rock":
        return 0.6 * bell(t, event.freq, "stone", min(1.4, event.dur / SR)) + 0.2 * noise_hit(
            t, decay=22.0, seed=event.seed, offset=abs_offset, bright=False
        )
    if kind == "ice":
        return 0.55 * noise_hit(
            t, decay=30.0, seed=event.seed, offset=abs_offset
        ) + 0.40 * bell(t, event.freq, "crystal", min(1.6, event.dur / SR))
    if kind == "roar":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=50.0, hi=1000.0, attack=0.25, release=0.6,
        ) + 0.25 * thump(t, 58.0, 28.0, decay=1.5, sweep=2.2)
    if kind == "wave":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=80.0, hi=1600.0, attack=0.32, release=0.60,
        )
    if kind == "drip":
        return bell(t, event.freq, "drop", min(1.8, event.dur / SR)) + 0.10 * noise_hit(
            t, decay=55.0, seed=event.seed, offset=abs_offset
        )
    if kind == "chirp":
        return 0.60 * bell(t, event.freq, "pluck", min(0.55, event.dur / SR)) + 0.12 * noise_hit(
            t, decay=45.0, seed=event.seed, offset=abs_offset
        )
    if kind == "growl":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=70.0, hi=420.0, attack=0.12, release=0.55,
        ) + 0.28 * thump(t, 72.0, 38.0, decay=4.5, sweep=6.0)
    if kind == "chaos_hit":
        return thump(t, 78.0, 30.0, decay=5.0, sweep=7.0) + 0.35 * noise_hit(
            t, decay=14.0, seed=event.seed, offset=abs_offset
        )
    if kind == "shriek":
        return 0.50 * bell(t, event.freq, "clang", min(1.6, event.dur / SR)) + 0.18 * noise_hit(
            t, decay=22.0, seed=event.seed, offset=abs_offset
        )
    if kind == "warp":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=120.0, hi=4200.0, attack=0.08, release=0.45,
        ) + 0.22 * thump(t, 860.0, 190.0, decay=2.0, sweep=2.0)
    if kind == "wail":
        return 0.75 * choir(
            t, event.freq, event.dur / SR,
            detune_cents=9.0, vibrato_hz=0.11, vibrato_cents=14.0,
        )
    if kind == "chain":
        return 0.45 * bell(t, event.freq, "iron", min(1.4, event.dur / SR)) + 0.45 * noise_hit(
            t, decay=18.0, seed=event.seed, offset=abs_offset
        )
    if kind == "thunder":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=35.0, hi=550.0, attack=0.06, release=0.70,
        ) + 0.50 * thump(t, 55.0, 24.0, decay=1.1, sweep=1.6)
    if kind == "whisper":
        return noise_swell(
            t, event.dur / SR, seed=event.seed, offset=abs_offset,
            lo=260.0, hi=2400.0, attack=0.24, release=0.62,
        )
    if kind == "raven":
        return raven(
            t, event.freq, event.dur / SR, seed=event.seed, offset=abs_offset
        )
    if kind == "cart":
        return 0.60 * thump(t, 120.0, 55.0, decay=4.0, sweep=5.0) + 0.25 * noise_hit(
            t, decay=8.0, seed=event.seed, offset=abs_offset, bright=False
        ) + 0.20 * wood(t, seed=event.seed, offset=abs_offset)
    if kind == "hull":
        return 0.55 * thump(t, 80.0, 42.0, decay=2.5, sweep=3.0) + 0.35 * noise_hit(
            t, decay=10.0, seed=event.seed, offset=abs_offset, bright=False
        )
    raise ValueError(f"unknown pulse event {kind!r}")


def _synth_event(event: Event, t: np.ndarray, abs_offset: int) -> np.ndarray:
    if event.kind == "bell":
        return event.amp * bell(t, event.freq, event.timbre, event.dur / SR)
    if event.kind == "organ":
        return event.amp * organ(t, event.freq, event.dur / SR)
    if event.kind == "string":
        return event.amp * strings(t, event.freq, event.dur / SR)
    if event.kind == "choir":
        return event.amp * choir(t, event.freq, event.dur / SR)
    if event.kind == "synth":
        return event.amp * synth(t, event.freq, event.dur / SR)
    if event.kind == "bowed_metal":
        return event.amp * bowed_metal(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "flute":
        return event.amp * flute(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "reed":
        return event.amp * reed(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "low_brass":
        return event.amp * low_brass(t, event.freq, event.dur / SR)
    if event.kind == "harp":
        return event.amp * harp(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "cello":
        return event.amp * cello(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "horn":
        return event.amp * horn(t, event.freq, event.dur / SR)
    if event.kind == "oboe":
        return event.amp * oboe(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "clarinet":
        return event.amp * clarinet(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    if event.kind == "vibraphone":
        return event.amp * vibraphone(t, event.freq, event.dur / SR)
    if event.kind == "marimba":
        return event.amp * marimba(
            t, event.freq, event.dur / SR,
            seed=event.seed, offset=abs_offset,
        )
    return event.amp * _pulse_signal(event, t, abs_offset)


def _render_events(
    block_start: int,
    n: int,
    events: list[Event],
    cursor: int,
) -> tuple[np.ndarray, int]:
    out = np.zeros(n, dtype=np.float64)
    end = block_start + n
    while cursor < len(events) and events[cursor].start + events[cursor].dur <= block_start:
        cursor += 1
    j = cursor
    while j < len(events) and events[j].start < end:
        event = events[j]
        lo = max(0, block_start - event.start)
        hi = min(event.dur, end - event.start)
        if hi > lo:
            t = (lo + np.arange(hi - lo, dtype=np.float64)) / SR
            at = event.start + lo - block_start
            out[at:at + (hi - lo)] += _synth_event(event, t, event.start + lo)
        j += 1
    return out, cursor


# ---------------------------------------------------------------------------
# Stem generators
# ---------------------------------------------------------------------------


def _drone_blocks(scene: Scene, total_frames: int, seed: int, lfos: dict[str, float]):
    rng = np.random.default_rng(np.random.SeedSequence([int(seed), STEM_SEEDS["drone"]]))
    voices = [(p, d) for p in scene.drone_partials for d in scene.drone_detune_cents]
    phases = rng.uniform(0.0, 1.0, size=(len(voices), 2))
    low = StreamingSOS(lowpass_sos(scene.drone_lowpass_hz, order=2))

    for start, n in block_ranges(total_frames):
        sig = np.zeros(n, dtype=np.float64)
        for i, ((interval, gain), cents) in enumerate(voices):
            freq = hz(scene.root + interval) * 2.0 ** (cents / 1200.0)
            voice = osc_sin(freq, start, n, phases[i, 0])
            for harmonic, hgain in scene.drone_harmonics:
                hphase = phases[i, 1] + 0.07 * max(0.0, harmonic - 2.0)
                voice = voice + hgain * osc_sin(harmonic * freq, start, n, hphase)
            sig += gain * voice
        sig /= 3.0
        breath = 0.55 + 0.45 * lfo(lfos["breathe_hz"], start, n, scene.breathe_phase)
        sig *= breath
        yield low.process(sig).astype(np.float32)


def _air_blocks(scene: Scene, total_frames: int, seed: int, lfos: dict[str, float]):
    rng = np.random.default_rng(np.random.SeedSequence([int(seed), STEM_SEEDS["air"]]))
    pink = PinkNoise()
    band = StreamingSOS(bandpass_sos(*scene.air_band_hz, order=2))

    for start, n in block_ranges(total_frames):
        white = rng.normal(0.0, 1.0, n)
        shaped = band.process(pink.process(white))
        move = 0.35 + 0.65 * lfo(lfos["air_hz"], start, n, scene.air_phase)
        yield (shaped * move * 0.5).astype(np.float32)


def _event_blocks(
    scene: Scene,
    total_frames: int,
    seed: int,
    stem: str,
    loop_frames: int,
):
    stream = STEM_SEEDS[stem]
    rng = np.random.default_rng(np.random.SeedSequence([int(seed), stream]))
    if stem == "bells":
        events = schedule_scene_figures(
            scene, total_frames, loop_frames, rng
        )
    elif stem == "pulse":
        events = schedule_pulses(scene, total_frames, rng)
    else:
        raise ValueError(stem)
    cursor = 0
    for start, n in block_ranges(total_frames):
        block, cursor = _render_events(start, n, events, cursor)
        yield block.astype(np.float32)


def generate_stem_blocks(
    scene: Scene,
    stem: str,
    total_frames: int,
    seed: int,
    loop_seconds: float,
):
    """Yield the raw (pre-normalization) stem, one block at a time."""
    lfos = scene.resolve_lfos(loop_seconds)
    loop_frames = int(round(loop_seconds * SR))
    if stem == "drone":
        yield from _drone_blocks(scene, total_frames, seed, lfos)
    elif stem == "air":
        yield from _air_blocks(scene, total_frames, seed, lfos)
    elif stem in ("bells", "pulse"):
        yield from _event_blocks(scene, total_frames, seed, stem, loop_frames)
    else:
        raise ValueError(f"unknown stem {stem!r}")
