"""Scene presets: one parameter set each, over the same engine.

A scene controls root/scale, drone partials, LFO periods, air band, bell
density and timbre, pulse pattern, spectral tilt, reverb and per-stem RMS
targets.  Adding a scene never means adding a script.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Mapping

import numpy as np

from . import STEM_ORDER, XFADE_SECONDS
from .dsp import resolve_lfo_rate

# Scale intervals in semitones from the root.
SCALES: dict[str, tuple[int, ...]] = {
    "phrygian": (0, 1, 3, 5, 7, 8, 10),
    "phrygian_dominant": (0, 1, 4, 5, 7, 8, 10),
    "aeolian": (0, 2, 3, 5, 7, 8, 10),
    "dorian": (0, 2, 3, 5, 7, 9, 10),
    "mixolydian": (0, 2, 4, 5, 7, 9, 10),
    "ionian": (0, 2, 4, 5, 7, 9, 11),
    "lydian": (0, 2, 4, 6, 7, 9, 11),
    "whole_tone": (0, 2, 4, 6, 8, 10),
    # Outer Plane colors: locrian and harmonic minor for the lower planes,
    # octatonic for raw chaos, and a bright pentatonic for the upper planes.
    "locrian": (0, 1, 3, 5, 6, 8, 10),
    "harmonic_minor": (0, 2, 3, 5, 7, 8, 11),
    "octatonic": (0, 1, 3, 4, 6, 7, 9, 10),
    "major_pentatonic": (0, 2, 4, 7, 9),
}

#: D2.  The dungeon's home key, and the default tuning for the stinger library.
DUNGEON_ROOT = 38
DUNGEON_SCALE_NAME = "phrygian"
DUNGEON_SCALE = SCALES[DUNGEON_SCALE_NAME]


def note_midi(root: int, scale: tuple[int, ...], degree: int, octave: int = 0) -> int:
    """Map a scale degree to MIDI, wrapping octaves for degrees >= len(scale).

    ``degree=7`` in a seven-note scale is the root one octave up.  Keeping all
    pitch material on this path is what guarantees stingers share the scene's
    tuning.
    """
    n = len(scale)
    return int(root) + 12 * (int(octave) + int(degree) // n) + int(scale[int(degree) % n])


@dataclass(frozen=True)
class Scene:
    name: str
    description: str
    root: int
    scale_name: str
    scale: tuple[int, ...]

    # Drone
    drone_partials: tuple[tuple[int, float], ...]
    drone_detune_cents: tuple[float, ...]
    drone_lowpass_hz: float
    breathe_period_s: float
    breathe_phase: float

    # Air
    air_band_hz: tuple[float, float]
    air_period_s: float
    air_phase: float

    # Bells
    bell_timbre: str
    bell_duration_s: float
    bell_density_per_min: float
    bell_octaves: tuple[int, ...]
    bell_degrees: tuple[int, ...]

    # Pulse
    pulse_kind: str
    pulse_period_s: float
    pulse_density_per_min: float

    # Master / space
    tilt_hz: float
    tilt_order: int
    reverb_decay_s: float
    reverb_wet: float
    stereo_delay_s: float

    # Bell scheduling. "poisson" scatters events at bell_density_per_min.
    # "fixed" places one event per bell_times fraction of the loop; fixed_notes
    # supplies (scale degree, octave) pairs when a scene needs exact chimes.
    bell_schedule: str = "poisson"
    bell_times: tuple[float, ...] = ()
    bell_fixed_notes: tuple[tuple[int, int], ...] = ()

    # Organ / figure controls. figure_kind="organ" repurposes the bells stem as
    # the scene's arpeggio figures instead of a bell cloud.
    drone_harmonics: tuple[tuple[float, float], ...] = ((2.0, 0.25),)
    figure_kind: str = "bells"
    organ_pattern: tuple[int, ...] = ()
    organ_chords: tuple[tuple[int, ...], ...] = ()
    organ_chord_duration_s: float = 8.0
    organ_note_period_s: float = 0.30
    organ_note_duration_s: float = 0.48
    organ_octave: int = 1
    organ_voices: tuple[tuple[int, int, float], ...] = ()

    # String-swell figures: chords are tuples of (scale degree, octave) notes.
    string_chords: tuple[tuple[tuple[int, int], ...], ...] = ()
    string_swell_period_s: float = 15.0
    string_swell_duration_s: float = 20.0

    # Synthwave arpeggio figures, used when figure_kind="synthwave".  Voices are
    # (pattern phase offset, octave offset, gain), like the organ voices.
    synth_pattern: tuple[int, ...] = ()
    synth_chords: tuple[tuple[int, ...], ...] = ()
    synth_chord_duration_s: float = 8.0
    synth_note_period_s: float = 0.22
    synth_note_duration_s: float = 0.34
    synth_octave: int = 1
    synth_voices: tuple[tuple[int, int, float], ...] = ()

    # Cosmology metadata for the site.  ``category`` groups the scene browser
    # into Material / Inner / Astral & Echoes / Outer / Encounters sections.
    # Outer Plane scenes also carry the alignment from the Great Wheel table.
    category: str = "material"
    alignment: str = ""

    # Player transition hints. The site uses these plus key/intensity distance
    # to choose a crossfade policy; they are not baked into the audio.
    game_state: str = "exploration"
    intensity: float = 0.5
    transition_fade_s: float | None = None
    transition_filter: bool | None = None

    stem_targets: Mapping[str, float] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if self.reverb_decay_s >= XFADE_SECONDS:
            raise ValueError(
                f"{self.name}: reverb decay {self.reverb_decay_s}s must be shorter "
                f"than the {XFADE_SECONDS}s loop crossfade (constraint 5)"
            )
        missing = [s for s in STEM_ORDER if s not in self.stem_targets]
        if missing:
            raise ValueError(f"{self.name}: missing stem targets for {missing}")
        if self.tilt_hz > 8000:
            raise ValueError(f"{self.name}: spectral tilt above 8 kHz defeats constraint 3")
        if self.category not in ("material", "inner", "astral", "outer", "encounter"):
            raise ValueError(f"{self.name}: unknown scene category {self.category!r}")
        if self.bell_schedule not in ("poisson", "fixed"):
            raise ValueError(f"{self.name}: unknown bell schedule {self.bell_schedule!r}")
        if self.bell_schedule == "fixed" and not self.bell_times:
            raise ValueError(f"{self.name}: fixed bell schedule needs at least one time")
        if self.figure_kind not in ("bells", "organ", "strings", "synthwave", "choir"):
            raise ValueError(f"{self.name}: unknown figure kind {self.figure_kind!r}")
        if self.figure_kind == "synthwave":
            if not self.synth_pattern or not self.synth_chords or not self.synth_voices:
                raise ValueError(
                    f"{self.name}: synthwave figures need pattern, chords, and voices"
                )
            if min(self.synth_chord_duration_s, self.synth_note_period_s,
                   self.synth_note_duration_s) <= 0:
                raise ValueError(f"{self.name}: synthwave timings must be positive")
        if self.figure_kind == "organ":
            if not self.organ_pattern or not self.organ_chords or not self.organ_voices:
                raise ValueError(f"{self.name}: organ figures need pattern, chords, and voices")
            if min(self.organ_chord_duration_s, self.organ_note_period_s,
                   self.organ_note_duration_s) <= 0:
                raise ValueError(f"{self.name}: organ timings must be positive")
        if self.figure_kind in ("strings", "choir"):
            if not self.string_chords:
                raise ValueError(f"{self.name}: {self.figure_kind} figures need at least one chord")
            if min(self.string_swell_period_s, self.string_swell_duration_s) <= 0:
                raise ValueError(f"{self.name}: {self.figure_kind} swell timings must be positive")
        if not 0.0 <= self.intensity <= 1.0:
            raise ValueError(f"{self.name}: intensity must be between 0 and 1")

    @property
    def loop_scale(self) -> tuple[int, ...]:
        return self.scale

    @property
    def mix_target_dbfs(self) -> float:
        """Power sum of the stem targets.

        Using this as the master loudness target keeps a 60 s preview and a
        2-hour bed at the same level; peak-normalising instead would make the
        long render quieter every time a rare bell peak appeared.
        """
        power = sum(10.0 ** (float(db) / 10.0) for db in self.stem_targets.values())
        return float(10.0 * np.log10(max(power, 1e-24)))

    def resolve_lfos(self, loop_seconds: float) -> dict[str, float]:
        """LFO rates nudged so they never divide the loop cleanly (constraint 4)."""
        return {
            "breathe_hz": resolve_lfo_rate(self.breathe_period_s, loop_seconds),
            "air_hz": resolve_lfo_rate(self.air_period_s, loop_seconds),
        }

    def manifest(self) -> dict:
        return {
            "name": self.name,
            "description": self.description,
            "root_midi": self.root,
            "scale": self.scale_name,
            "scale_intervals": list(self.scale),
            "category": self.category,
            "alignment": self.alignment,
            "game_state": self.game_state,
            "intensity": self.intensity,
            "transition": {
                "fade_seconds": self.transition_fade_s,
                "filter_sweep": self.transition_filter,
            },
            "drone_partials": [list(p) for p in self.drone_partials],
            "drone_detune_cents": list(self.drone_detune_cents),
            "drone_harmonics": [list(h) for h in self.drone_harmonics],
            "drone_lowpass_hz": self.drone_lowpass_hz,
            "lfo_periods_s": {
                "breathe": self.breathe_period_s,
                "air": self.air_period_s,
            },
            "air_band_hz": list(self.air_band_hz),
            "bell": {
                "timbre": self.bell_timbre,
                "duration_s": self.bell_duration_s,
                "density_per_min": self.bell_density_per_min,
                "octaves": list(self.bell_octaves),
                "degrees": list(self.bell_degrees),
                "schedule": self.bell_schedule,
                "times": list(self.bell_times),
                "fixed_notes": [list(n) for n in self.bell_fixed_notes],
            },
            "figures": {
                "kind": self.figure_kind,
                "organ": {
                    "pattern": list(self.organ_pattern),
                    "chords": [list(c) for c in self.organ_chords],
                    "chord_duration_s": self.organ_chord_duration_s,
                    "note_period_s": self.organ_note_period_s,
                    "note_duration_s": self.organ_note_duration_s,
                    "octave": self.organ_octave,
                    "voices": [list(v) for v in self.organ_voices],
                },
                "strings": {
                    "chords": [[list(n) for n in chord] for chord in self.string_chords],
                    "swell_period_s": self.string_swell_period_s,
                    "swell_duration_s": self.string_swell_duration_s,
                },
                "synthwave": {
                    "pattern": list(self.synth_pattern),
                    "chords": [list(c) for c in self.synth_chords],
                    "chord_duration_s": self.synth_chord_duration_s,
                    "note_period_s": self.synth_note_period_s,
                    "note_duration_s": self.synth_note_duration_s,
                    "octave": self.synth_octave,
                    "voices": [list(v) for v in self.synth_voices],
                },
            },
            "pulse": {
                "kind": self.pulse_kind,
                "period_s": self.pulse_period_s,
                "density_per_min": self.pulse_density_per_min,
            },
            "spectral_tilt_hz": self.tilt_hz,
            "spectral_tilt_order": self.tilt_order,
            "reverb": {"decay_s": self.reverb_decay_s, "wet": self.reverb_wet},
            "stereo_delay_s": self.stereo_delay_s,
            "stem_targets_dbfs": dict(self.stem_targets),
            "mix_target_dbfs": self.mix_target_dbfs,
        }


SCENES: dict[str, Scene] = {
    "dungeon": Scene(
        name="dungeon",
        description="Cold stone, slow breath, distant bells. Built to sit under a DM's voice.",
        category="material",
        root=38,
        scale_name="phrygian",
        scale=SCALES["phrygian"],
        drone_partials=((0, 1.0), (7, 0.55), (12, 0.30), (19, 0.12)),
        drone_detune_cents=(-4.0, 0.0, 5.0),
        drone_lowpass_hz=900.0,
        breathe_period_s=21.0,
        breathe_phase=0.00,
        air_band_hz=(120.0, 1400.0),
        air_period_s=17.0,
        air_phase=0.19,
        bell_timbre="bell",
        bell_duration_s=6.0,
        bell_density_per_min=12.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 2, 3, 4, 5, 6),
        pulse_kind="heartbeat",
        pulse_period_s=7.5,
        pulse_density_per_min=8.0,
        tilt_hz=2000.0,
        tilt_order=4,
        reverb_decay_s=3.4,
        reverb_wet=0.42,
        stereo_delay_s=0.011,
        game_state="exploration",
        intensity=0.30,
        stem_targets={"drone": -20.0, "air": -31.0, "bells": -29.0, "pulse": -28.0},
    ),
    "tavern": Scene(
        name="tavern",
        description="Warm room tone, a low fire, footsteps and the odd plucked string.",
        category="material",
        root=43,
        scale_name="mixolydian",
        scale=SCALES["mixolydian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (16, 0.14), (19, 0.08)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=1200.0,
        breathe_period_s=13.0,
        breathe_phase=0.07,
        air_band_hz=(180.0, 900.0),
        air_period_s=9.0,
        air_phase=0.41,
        bell_timbre="pluck",
        bell_duration_s=1.8,
        bell_density_per_min=20.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 5, 7, 9),
        pulse_kind="stomp",
        pulse_period_s=1.6,
        pulse_density_per_min=38.0,
        tilt_hz=2200.0,
        tilt_order=4,
        reverb_decay_s=1.8,
        reverb_wet=0.28,
        stereo_delay_s=0.009,
        game_state="social",
        intensity=0.20,
        stem_targets={"drone": -21.0, "air": -33.0, "bells": -27.0, "pulse": -26.0},
    ),
    "night_travel": Scene(
        name="night_travel",
        description="Open road after dark: wide wind, hooves, a chime far off the path.",
        category="material",
        root=40,
        scale_name="dorian",
        scale=SCALES["dorian"],
        drone_partials=((0, 1.0), (7, 0.45), (12, 0.25), (19, 0.08)),
        drone_detune_cents=(-5.0, 0.0, 6.0),
        drone_lowpass_hz=800.0,
        breathe_period_s=23.0,
        breathe_phase=0.13,
        air_band_hz=(100.0, 1800.0),
        air_period_s=11.0,
        air_phase=0.67,
        bell_timbre="chime",
        bell_duration_s=5.0,
        bell_density_per_min=2.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 7),
        pulse_kind="hoof",
        pulse_period_s=1.5,
        pulse_density_per_min=40.0,
        tilt_hz=1800.0,
        tilt_order=4,
        reverb_decay_s=4.5,
        reverb_wet=0.50,
        stereo_delay_s=0.014,
        game_state="travel",
        intensity=0.25,
        stem_targets={"drone": -22.0, "air": -28.0, "bells": -32.0, "pulse": -30.0},
    ),
    "camp": Scene(
        name="camp",
        description="A safe fire, low conversation-shaped murmur, wood settling.",
        category="material",
        root=36,
        scale_name="ionian",
        scale=SCALES["ionian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (16, 0.12), (19, 0.06)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=1100.0,
        breathe_period_s=16.0,
        breathe_phase=0.23,
        air_band_hz=(250.0, 3000.0),
        air_period_s=7.0,
        air_phase=0.53,
        bell_timbre="chime",
        bell_duration_s=3.0,
        bell_density_per_min=3.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 7),
        pulse_kind="crackle",
        pulse_period_s=0.0,
        pulse_density_per_min=90.0,
        tilt_hz=2300.0,
        tilt_order=4,
        reverb_decay_s=1.6,
        reverb_wet=0.25,
        stereo_delay_s=0.008,
        game_state="rest",
        intensity=0.10,
        stem_targets={"drone": -23.0, "air": -30.0, "bells": -31.0, "pulse": -28.0},
    ),
    "astral_sea": Scene(
        name="astral_sea",
        description="Interlocking organ arpeggios over a low astral drone; steam and clockwork in the dark.",
        category="astral",
        root=45,
        scale_name="aeolian",
        scale=SCALES["aeolian"],
        drone_partials=((0, 1.0), (7, 0.55), (12, 0.30), (19, 0.12)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=1600.0,
        breathe_period_s=19.0,
        breathe_phase=0.17,
        air_band_hz=(70.0, 1600.0),
        air_period_s=13.0,
        air_phase=0.43,
        bell_timbre="organ",
        bell_duration_s=0.48,
        bell_density_per_min=0.0,
        bell_octaves=(1,),
        bell_degrees=(0,),
        figure_kind="organ",
        organ_pattern=(0, 1, 2, 3, 1, 2, 4, 2),
        organ_chords=((0, 2, 4), (5, 0, 2), (2, 4, 6), (6, 1, 3)),
        organ_chord_duration_s=8.0,
        organ_note_period_s=0.30,
        organ_note_duration_s=0.48,
        organ_octave=1,
        organ_voices=((0, 0, 0.55), (5, 1, 0.30), (3, 0, 0.18)),
        drone_harmonics=((2.0, 0.45), (3.0, 0.30), (4.0, 0.20), (6.0, 0.12), (8.0, 0.08)),
        pulse_kind="clockwork",
        pulse_period_s=2.5,
        pulse_density_per_min=24.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=4.2,
        reverb_wet=0.42,
        stereo_delay_s=0.015,
        game_state="travel",
        intensity=0.15,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -24.0, "air": -34.0, "bells": -21.0, "pulse": -31.0},
    ),
    "wildspace": Scene(
        name="wildspace",
        description="Slow string swells and open synth air, breathing quietly between the stars.",
        category="astral",
        root=38,
        scale_name="lydian",
        scale=SCALES["lydian"],
        drone_partials=((0, 1.0), (7, 0.5), (12, 0.3), (14, 0.18), (19, 0.1)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=2400.0,
        breathe_period_s=23.0,
        breathe_phase=0.11,
        air_band_hz=(180.0, 3000.0),
        air_period_s=17.0,
        air_phase=0.37,
        bell_timbre="strings",
        bell_duration_s=20.0,
        bell_density_per_min=0.0,
        bell_octaves=(1,),
        bell_degrees=(0,),
        figure_kind="strings",
        string_chords=(
            ((0, 1), (2, 1), (4, 1), (7, 1)),
            ((4, 1), (6, 1), (1, 2), (4, 2)),
            ((5, 1), (0, 2), (2, 2), (5, 2)),
            ((2, 1), (4, 1), (6, 1), (2, 2)),
        ),
        string_swell_period_s=15.0,
        string_swell_duration_s=20.0,
        drone_harmonics=((2.0, 0.40), (3.0, 0.25), (4.0, 0.18), (5.0, 0.10), (6.0, 0.08), (8.0, 0.05)),
        pulse_kind="breath",
        pulse_period_s=20.0,
        pulse_density_per_min=3.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=5.0,
        reverb_wet=0.48,
        stereo_delay_s=0.018,
        game_state="travel",
        intensity=0.10,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -24.0, "air": -33.0, "bells": -21.0, "pulse": -32.0},
    ),
    "feywild": Scene(
        name="feywild",
        description=(
            "Eternal twilight in the Feywild: glassy chimes, wild magic, and a "
            "shimmering whole-tone drone over clear, moving air."
        ),
        category="astral",
        root=42,
        scale_name="whole_tone",
        scale=SCALES["whole_tone"],
        drone_partials=((0, 1.0), (2, 0.45), (4, 0.30), (6, 0.18), (12, 0.22), (18, 0.10)),
        drone_detune_cents=(-4.0, 0.0, 5.0),
        drone_lowpass_hz=1800.0,
        breathe_period_s=26.0,
        breathe_phase=0.09,
        air_band_hz=(160.0, 2600.0),
        air_period_s=19.0,
        air_phase=0.61,
        bell_timbre="crystal",
        bell_duration_s=6.0,
        bell_density_per_min=9.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 1, 2, 3, 4, 5),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.35), (3.0, 0.20), (4.0, 0.14), (5.0, 0.09), (6.0, 0.06), (8.0, 0.04)),
        pulse_kind="breath",
        pulse_period_s=17.0,
        pulse_density_per_min=3.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=5.2,
        reverb_wet=0.50,
        stereo_delay_s=0.017,
        game_state="exploration",
        intensity=0.20,
        transition_fade_s=5.5,
        transition_filter=True,
        stem_targets={"drone": -23.0, "air": -30.0, "bells": -22.0, "pulse": -32.0},
    ),
    "shadowfell": Scene(
        name="shadowfell",
        description=(
            "The Shadowfell: a gray echo of the living world, cold fog, distant "
            "ravens, and memories that will not quite fade."
        ),
        category="astral",
        root=38,
        scale_name="aeolian",
        scale=SCALES["aeolian"],
        drone_partials=((0, 1.0), (3, 0.28), (7, 0.42), (12, 0.20), (18, 0.06)),
        drone_detune_cents=(-6.0, 0.0, 7.0),
        drone_lowpass_hz=800.0,
        breathe_period_s=28.0,
        breathe_phase=0.14,
        air_band_hz=(70.0, 1800.0),
        air_period_s=18.0,
        air_phase=0.44,
        bell_timbre="shadow",
        bell_duration_s=7.0,
        bell_density_per_min=4.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 2, 3, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.30), (3.0, 0.16), (4.0, 0.10), (6.0, 0.04)),
        pulse_kind="whisper",
        pulse_period_s=11.0,
        pulse_density_per_min=8.0,
        tilt_hz=1900.0,
        tilt_order=4,
        reverb_decay_s=5.3,
        reverb_wet=0.50,
        stereo_delay_s=0.019,
        game_state="exploration",
        intensity=0.40,
        transition_fade_s=5.5,
        transition_filter=True,
        stem_targets={"drone": -21.0, "air": -30.0, "bells": -29.0, "pulse": -31.0},
    ),
    "eberron": Scene(
        name="eberron",
        description=(
            "Steampunk synthwave: detuned arpeggios over a low mechanical drone, "
            "with hammered anvils, venting steam, and arcane machinery."
        ),
        category="material",
        root=46,
        scale_name="aeolian",
        scale=SCALES["aeolian"],
        drone_partials=((0, 1.0), (3, 0.38), (7, 0.50), (12, 0.30), (15, 0.12), (19, 0.08)),
        drone_detune_cents=(-7.0, 0.0, 8.0),
        drone_lowpass_hz=1500.0,
        breathe_period_s=17.0,
        breathe_phase=0.21,
        air_band_hz=(120.0, 2200.0),
        air_period_s=11.0,
        air_phase=0.47,
        bell_timbre="clang",
        bell_duration_s=1.4,
        bell_density_per_min=0.0,
        bell_octaves=(2,),
        bell_degrees=(0,),
        figure_kind="synthwave",
        synth_pattern=(0, 1, 2, 4, 2, 1, 0, 2),
        synth_chords=((0, 2, 4), (6, 1, 3), (5, 0, 2), (4, 6, 1)),
        synth_chord_duration_s=7.0,
        synth_note_period_s=0.22,
        synth_note_duration_s=0.34,
        synth_octave=1,
        synth_voices=((0, 0, 0.55), (2, 1, 0.22), (5, 0, 0.12)),
        drone_harmonics=((2.0, 0.42), (3.0, 0.28), (4.0, 0.18), (5.0, 0.12), (6.0, 0.08), (8.0, 0.05)),
        pulse_kind="forge",
        pulse_period_s=0.68,
        pulse_density_per_min=88.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=4.0,
        reverb_wet=0.38,
        stereo_delay_s=0.013,
        game_state="exploration",
        intensity=0.35,
        transition_fade_s=5.0,
        transition_filter=True,
        stem_targets={"drone": -22.0, "air": -34.0, "bells": -21.0, "pulse": -26.0},
    ),
    "elemental_air": Scene(
        name="elemental_air",
        description=(
            "The Elemental Plane of Air: endless open sky, long gusting wind, "
            "and high chimes carried across the void."
        ),
        category="inner",
        root=47,
        scale_name="lydian",
        scale=SCALES["lydian"],
        drone_partials=((0, 1.0), (7, 0.45), (12, 0.28), (14, 0.18), (19, 0.10)),
        drone_detune_cents=(-4.0, 0.0, 5.0),
        drone_lowpass_hz=2000.0,
        breathe_period_s=29.0,
        breathe_phase=0.15,
        air_band_hz=(90.0, 3000.0),
        air_period_s=23.0,
        air_phase=0.69,
        bell_timbre="chime",
        bell_duration_s=5.5,
        bell_density_per_min=3.0,
        bell_octaves=(3, 4),
        bell_degrees=(0, 2, 4, 7),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.35), (3.0, 0.18), (4.0, 0.12), (6.0, 0.06)),
        pulse_kind="gust",
        pulse_period_s=13.0,
        pulse_density_per_min=4.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=5.6,
        reverb_wet=0.55,
        stereo_delay_s=0.020,
        game_state="travel",
        intensity=0.15,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -25.0, "air": -25.0, "bells": -31.0, "pulse": -29.0},
    ),
    "elemental_earth": Scene(
        name="elemental_earth",
        description=(
            "The Elemental Plane of Earth: sub-bass bedrock, grinding stone, "
            "slow tremors, and dull impacts deep underground."
        ),
        category="inner",
        root=33,
        scale_name="phrygian",
        scale=SCALES["phrygian"],
        drone_partials=((-12, 0.32), (0, 1.0), (1, 0.12), (5, 0.35), (7, 0.45), (12, 0.22)),
        drone_detune_cents=(-8.0, 0.0, 9.0),
        drone_lowpass_hz=650.0,
        breathe_period_s=31.0,
        breathe_phase=0.33,
        air_band_hz=(40.0, 700.0),
        air_period_s=21.0,
        air_phase=0.73,
        bell_timbre="stone",
        bell_duration_s=8.0,
        bell_density_per_min=2.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 4),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.30), (3.0, 0.16), (4.0, 0.10), (6.0, 0.05)),
        pulse_kind="quake",
        pulse_period_s=9.0,
        pulse_density_per_min=7.0,
        tilt_hz=1600.0,
        tilt_order=4,
        reverb_decay_s=4.8,
        reverb_wet=0.45,
        stereo_delay_s=0.012,
        game_state="exploration",
        intensity=0.30,
        transition_fade_s=5.5,
        transition_filter=True,
        stem_targets={"drone": -20.0, "air": -32.0, "bells": -30.0, "pulse": -24.0},
    ),
    "elemental_fire": Scene(
        name="elemental_fire",
        description=(
            "The Elemental Plane of Fire: a roaring furnace, crackling embers, "
            "and hot, restless air over a low dissonant drone."
        ),
        category="inner",
        root=44,
        scale_name="phrygian_dominant",
        scale=SCALES["phrygian_dominant"],
        drone_partials=((0, 1.0), (1, 0.28), (7, 0.50), (12, 0.32), (13, 0.14), (19, 0.10)),
        drone_detune_cents=(-9.0, 0.0, 10.0),
        drone_lowpass_hz=1300.0,
        breathe_period_s=11.0,
        breathe_phase=0.06,
        air_band_hz=(60.0, 2500.0),
        air_period_s=6.0,
        air_phase=0.27,
        bell_timbre="ember",
        bell_duration_s=3.5,
        bell_density_per_min=7.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 1, 4, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.40), (3.0, 0.24), (4.0, 0.16), (5.0, 0.10), (7.0, 0.05)),
        pulse_kind="flame",
        pulse_period_s=5.0,
        pulse_density_per_min=110.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=3.8,
        reverb_wet=0.40,
        stereo_delay_s=0.014,
        game_state="exploration",
        intensity=0.65,
        transition_fade_s=4.5,
        transition_filter=True,
        stem_targets={"drone": -23.0, "air": -28.0, "bells": -27.0, "pulse": -24.0},
    ),
    "elemental_water": Scene(
        name="elemental_water",
        description=(
            "The Elemental Plane of Water: slow tidal swells, deep current, and "
            "bright droplets falling through the dark."
        ),
        category="inner",
        root=39,
        scale_name="dorian",
        scale=SCALES["dorian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (14, 0.16), (19, 0.10)),
        drone_detune_cents=(-5.0, 0.0, 6.0),
        drone_lowpass_hz=1100.0,
        breathe_period_s=25.0,
        breathe_phase=0.12,
        air_band_hz=(70.0, 1800.0),
        air_period_s=15.0,
        air_phase=0.59,
        bell_timbre="drop",
        bell_duration_s=4.0,
        bell_density_per_min=6.0,
        bell_octaves=(3, 4),
        bell_degrees=(0, 2, 4, 7),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.36), (3.0, 0.20), (4.0, 0.13), (6.0, 0.06)),
        pulse_kind="tide",
        pulse_period_s=11.0,
        pulse_density_per_min=10.0,
        tilt_hz=2000.0,
        tilt_order=4,
        reverb_decay_s=5.4,
        reverb_wet=0.52,
        stereo_delay_s=0.019,
        game_state="travel",
        intensity=0.20,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -24.0, "air": -26.0, "bells": -29.0, "pulse": -26.0},
    ),
    "abyss": Scene(
        name="abyss",
        description=(
            "The Abyss: bottomless layers, screaming wind, and something enormous "
            "shifting in the dark below."
        ),
        alignment="Chaotic Evil",
        category="outer",
        root=29,
        scale_name="locrian",
        scale=SCALES["locrian"],
        drone_partials=((-12, 0.30), (0, 1.0), (1, 0.25), (6, 0.35), (7, 0.45), (13, 0.12)),
        drone_detune_cents=(-10.0, 0.0, 12.0),
        drone_lowpass_hz=700.0,
        breathe_period_s=13.0,
        breathe_phase=0.04,
        air_band_hz=(50.0, 1200.0),
        air_period_s=7.0,
        air_phase=0.31,
        bell_timbre="clang",
        bell_duration_s=5.0,
        bell_density_per_min=12.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 3, 5, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.35), (3.0, 0.22), (4.0, 0.14), (5.0, 0.09), (7.0, 0.05)),
        pulse_kind="chaos",
        pulse_period_s=3.0,
        pulse_density_per_min=45.0,
        tilt_hz=1800.0,
        tilt_order=4,
        reverb_decay_s=5.4,
        reverb_wet=0.55,
        stereo_delay_s=0.020,
        game_state="boss",
        intensity=0.95,
        transition_fade_s=4.0,
        transition_filter=True,
        stem_targets={"drone": -19.0, "air": -30.0, "bells": -28.0, "pulse": -23.0},
    ),
    "acheron": Scene(
        name="acheron",
        description=(
            "Acheron: iron cubes colliding across a gray sky, legions marching "
            "across the rubble in perfect time."
        ),
        alignment="Lawful Evil, Lawful Neutral",
        category="outer",
        root=34,
        scale_name="harmonic_minor",
        scale=SCALES["harmonic_minor"],
        drone_partials=((-12, 0.25), (0, 1.0), (7, 0.50), (12, 0.35), (19, 0.10)),
        drone_detune_cents=(-6.0, 0.0, 7.0),
        drone_lowpass_hz=1000.0,
        breathe_period_s=21.0,
        breathe_phase=0.19,
        air_band_hz=(60.0, 1500.0),
        air_period_s=13.0,
        air_phase=0.43,
        bell_timbre="iron",
        bell_duration_s=4.0,
        bell_density_per_min=4.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 2, 4, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.38), (3.0, 0.20), (4.0, 0.12), (6.0, 0.06)),
        pulse_kind="march",
        pulse_period_s=0.56,
        pulse_density_per_min=100.0,
        tilt_hz=2000.0,
        tilt_order=4,
        reverb_decay_s=4.4,
        reverb_wet=0.40,
        stereo_delay_s=0.012,
        game_state="combat",
        intensity=0.70,
        transition_fade_s=4.5,
        transition_filter=True,
        stem_targets={"drone": -21.0, "air": -32.0, "bells": -27.0, "pulse": -22.0},
    ),
    "arborea": Scene(
        name="arborea",
        description=(
            "Arborea: impossible forests and bright elven halls, with a choir "
            "moving through the warm wind."
        ),
        alignment="Chaotic Good",
        category="outer",
        root=48,
        scale_name="major_pentatonic",
        scale=SCALES["major_pentatonic"],
        drone_partials=((0, 1.0), (7, 0.45), (12, 0.30), (14, 0.18), (19, 0.10), (24, 0.05)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=2200.0,
        breathe_period_s=27.0,
        breathe_phase=0.13,
        air_band_hz=(180.0, 3000.0),
        air_period_s=19.0,
        air_phase=0.57,
        bell_timbre="crystal",
        bell_duration_s=6.0,
        bell_density_per_min=0.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4),
        figure_kind="choir",
        string_chords=(
            ((0, 1), (2, 1), (4, 1)),
            ((3, 1), (0, 2), (2, 2)),
            ((4, 1), (1, 2), (3, 2)),
            ((2, 1), (4, 1), (1, 2)),
        ),
        string_swell_period_s=14.0,
        string_swell_duration_s=19.0,
        drone_harmonics=((2.0, 0.36), (3.0, 0.20), (4.0, 0.13), (6.0, 0.06)),
        pulse_kind="breath",
        pulse_period_s=18.0,
        pulse_density_per_min=3.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=5.5,
        reverb_wet=0.52,
        stereo_delay_s=0.018,
        game_state="exploration",
        intensity=0.12,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -23.0, "air": -32.0, "bells": -21.0, "pulse": -32.0},
    ),
    "arcadia": Scene(
        name="arcadia",
        description=(
            "Arcadia: orchards and clockwork seasons, every note arriving exactly "
            "when it is supposed to."
        ),
        alignment="Lawful Good, Lawful Neutral",
        category="outer",
        root=50,
        scale_name="ionian",
        scale=SCALES["ionian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (16, 0.12), (19, 0.08)),
        drone_detune_cents=(-2.0, 0.0, 3.0),
        drone_lowpass_hz=1800.0,
        breathe_period_s=20.0,
        breathe_phase=0.23,
        air_band_hz=(180.0, 2400.0),
        air_period_s=12.0,
        air_phase=0.59,
        bell_timbre="chime",
        bell_duration_s=3.0,
        bell_density_per_min=0.0,
        bell_octaves=(2,),
        bell_degrees=(0,),
        figure_kind="organ",
        organ_pattern=(0, 1, 2, 3, 4, 3, 2, 1),
        organ_chords=((0, 2, 4), (3, 5, 0), (4, 6, 1), (0, 2, 4)),
        organ_chord_duration_s=6.0,
        organ_note_period_s=0.28,
        organ_note_duration_s=0.50,
        organ_octave=1,
        organ_voices=((0, 0, 0.40), (4, 1, 0.18)),
        drone_harmonics=((2.0, 0.34), (3.0, 0.18), (4.0, 0.11), (6.0, 0.05)),
        pulse_kind="clockwork",
        pulse_period_s=2.0,
        pulse_density_per_min=20.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=4.6,
        reverb_wet=0.42,
        stereo_delay_s=0.014,
        game_state="exploration",
        intensity=0.18,
        transition_fade_s=5.0,
        transition_filter=False,
        stem_targets={"drone": -23.0, "air": -34.0, "bells": -22.0, "pulse": -31.0},
    ),
    "beastlands": Scene(
        name="beastlands",
        description=(
            "The Beastlands: endless wild forests, hoofbeats, distant calls, and a "
            "dark that is fully alive."
        ),
        alignment="Chaotic Good, Neutral Good",
        category="outer",
        root=35,
        scale_name="mixolydian",
        scale=SCALES["mixolydian"],
        drone_partials=((0, 1.0), (7, 0.45), (12, 0.28), (14, 0.15), (19, 0.08)),
        drone_detune_cents=(-5.0, 0.0, 6.0),
        drone_lowpass_hz=1600.0,
        breathe_period_s=19.0,
        breathe_phase=0.09,
        air_band_hz=(120.0, 2400.0),
        air_period_s=12.0,
        air_phase=0.37,
        bell_timbre="pluck",
        bell_duration_s=2.2,
        bell_density_per_min=10.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 5, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.32), (3.0, 0.18), (4.0, 0.12), (6.0, 0.06)),
        pulse_kind="wild",
        pulse_period_s=3.0,
        pulse_density_per_min=24.0,
        tilt_hz=2200.0,
        tilt_order=4,
        reverb_decay_s=4.8,
        reverb_wet=0.45,
        stereo_delay_s=0.016,
        game_state="travel",
        intensity=0.25,
        transition_fade_s=5.0,
        transition_filter=False,
        stem_targets={"drone": -23.0, "air": -30.0, "bells": -27.0, "pulse": -28.0},
    ),
    "bytopia": Scene(
        name="bytopia",
        description=(
            "Bytopia: two pastoral worlds face to face, shared work, bright bells, "
            "and a warm hearth at the end of the day."
        ),
        alignment="Lawful Good, Neutral Good",
        category="outer",
        root=49,
        scale_name="ionian",
        scale=SCALES["ionian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (16, 0.14), (19, 0.08)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=1800.0,
        breathe_period_s=15.0,
        breathe_phase=0.27,
        air_band_hz=(220.0, 2800.0),
        air_period_s=9.0,
        air_phase=0.61,
        bell_timbre="chime",
        bell_duration_s=3.2,
        bell_density_per_min=7.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 7),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.36), (3.0, 0.20), (4.0, 0.12), (6.0, 0.06)),
        pulse_kind="stomp",
        pulse_period_s=1.8,
        pulse_density_per_min=36.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=2.6,
        reverb_wet=0.30,
        stereo_delay_s=0.010,
        game_state="rest",
        intensity=0.15,
        transition_fade_s=4.0,
        transition_filter=False,
        stem_targets={"drone": -22.0, "air": -32.0, "bells": -26.0, "pulse": -27.0},
    ),
    "carceri": Scene(
        name="carceri",
        description=(
            "Carceri: a prison of red winds and broken chains, where hope drains "
            "away one slow layer at a time."
        ),
        alignment="Chaotic Evil, Neutral Evil",
        category="outer",
        root=28,
        scale_name="phrygian",
        scale=SCALES["phrygian"],
        drone_partials=((-12, 0.28), (0, 1.0), (1, 0.20), (6, 0.30), (7, 0.45), (12, 0.25)),
        drone_detune_cents=(-9.0, 0.0, 11.0),
        drone_lowpass_hz=750.0,
        breathe_period_s=29.0,
        breathe_phase=0.17,
        air_band_hz=(50.0, 1000.0),
        air_period_s=17.0,
        air_phase=0.47,
        bell_timbre="bone",
        bell_duration_s=8.0,
        bell_density_per_min=2.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 4),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.32), (3.0, 0.18), (4.0, 0.11), (6.0, 0.05)),
        pulse_kind="souls",
        pulse_period_s=7.0,
        pulse_density_per_min=8.0,
        tilt_hz=1700.0,
        tilt_order=4,
        reverb_decay_s=5.5,
        reverb_wet=0.55,
        stereo_delay_s=0.018,
        game_state="exploration",
        intensity=0.55,
        transition_fade_s=4.5,
        transition_filter=True,
        stem_targets={"drone": -20.0, "air": -31.0, "bells": -30.0, "pulse": -25.0},
    ),
    "elysium": Scene(
        name="elysium",
        description=(
            "Elysium: blessed fields under a warm horizon, with a choir that never "
            "hurries and nothing that needs to be done."
        ),
        alignment="Neutral Good",
        category="outer",
        root=52,
        scale_name="major_pentatonic",
        scale=SCALES["major_pentatonic"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (14, 0.16), (19, 0.08)),
        drone_detune_cents=(-3.0, 0.0, 4.0),
        drone_lowpass_hz=2300.0,
        breathe_period_s=25.0,
        breathe_phase=0.07,
        air_band_hz=(200.0, 3000.0),
        air_period_s=17.0,
        air_phase=0.53,
        bell_timbre="bell",
        bell_duration_s=6.0,
        bell_density_per_min=0.0,
        bell_octaves=(2,),
        bell_degrees=(0,),
        figure_kind="choir",
        string_chords=(
            ((0, 1), (2, 1), (4, 1)),
            ((3, 1), (0, 2), (2, 2)),
            ((4, 1), (2, 1), (0, 2)),
            ((2, 1), (4, 1), (3, 2)),
        ),
        string_swell_period_s=16.0,
        string_swell_duration_s=22.0,
        drone_harmonics=((2.0, 0.36), (3.0, 0.20), (4.0, 0.13), (6.0, 0.06)),
        pulse_kind="breath",
        pulse_period_s=20.0,
        pulse_density_per_min=3.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=5.4,
        reverb_wet=0.50,
        stereo_delay_s=0.018,
        game_state="rest",
        intensity=0.08,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -24.0, "air": -33.0, "bells": -21.0, "pulse": -34.0},
    ),
    "gehenna": Scene(
        name="gehenna",
        description=(
            "Gehenna: volcanic slopes, smoke, and the sound of something always "
            "burning far below the surface."
        ),
        alignment="Lawful Evil, Neutral Evil",
        category="outer",
        root=32,
        scale_name="harmonic_minor",
        scale=SCALES["harmonic_minor"],
        drone_partials=((-12, 0.30), (0, 1.0), (1, 0.24), (7, 0.45), (12, 0.30), (13, 0.12)),
        drone_detune_cents=(-8.0, 0.0, 9.0),
        drone_lowpass_hz=900.0,
        breathe_period_s=15.0,
        breathe_phase=0.37,
        air_band_hz=(60.0, 1400.0),
        air_period_s=9.0,
        air_phase=0.71,
        bell_timbre="ember",
        bell_duration_s=3.5,
        bell_density_per_min=6.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 4, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.38), (3.0, 0.22), (4.0, 0.14), (5.0, 0.08), (7.0, 0.05)),
        pulse_kind="flame",
        pulse_period_s=4.0,
        pulse_density_per_min=80.0,
        tilt_hz=2000.0,
        tilt_order=4,
        reverb_decay_s=4.0,
        reverb_wet=0.45,
        stereo_delay_s=0.015,
        game_state="exploration",
        intensity=0.60,
        transition_fade_s=4.5,
        transition_filter=True,
        stem_targets={"drone": -22.0, "air": -30.0, "bells": -28.0, "pulse": -24.0},
    ),
    "hades": Scene(
        name="hades",
        description=(
            "Hades: a gray, soundless waste where the only motion is a slow "
            "procession of souls under a dead sky."
        ),
        alignment="Neutral Evil",
        category="outer",
        root=27,
        scale_name="aeolian",
        scale=SCALES["aeolian"],
        drone_partials=((-12, 0.35), (0, 1.0), (7, 0.40), (12, 0.20), (18, 0.06)),
        drone_detune_cents=(-7.0, 0.0, 8.0),
        drone_lowpass_hz=600.0,
        breathe_period_s=33.0,
        breathe_phase=0.29,
        air_band_hz=(40.0, 700.0),
        air_period_s=23.0,
        air_phase=0.79,
        bell_timbre="gong",
        bell_duration_s=9.0,
        bell_density_per_min=1.5,
        bell_octaves=(1, 2),
        bell_degrees=(0, 2, 5),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.25), (3.0, 0.14), (4.0, 0.08), (6.0, 0.04)),
        pulse_kind="souls",
        pulse_period_s=9.0,
        pulse_density_per_min=6.0,
        tilt_hz=1500.0,
        tilt_order=4,
        reverb_decay_s=5.6,
        reverb_wet=0.58,
        stereo_delay_s=0.020,
        game_state="exploration",
        intensity=0.35,
        transition_fade_s=5.5,
        transition_filter=True,
        stem_targets={"drone": -20.0, "air": -33.0, "bells": -30.0, "pulse": -26.0},
    ),
    "limbo": Scene(
        name="limbo",
        description=(
            "Limbo: raw chaos, shifting elements, and music that never settles on "
            "a shape for more than a moment."
        ),
        alignment="Chaotic Neutral",
        category="outer",
        root=51,
        scale_name="octatonic",
        scale=SCALES["octatonic"],
        drone_partials=((0, 1.0), (1, 0.30), (6, 0.35), (7, 0.40), (12, 0.25), (13, 0.15)),
        drone_detune_cents=(-12.0, 0.0, 13.0),
        drone_lowpass_hz=1400.0,
        breathe_period_s=9.0,
        breathe_phase=0.03,
        air_band_hz=(100.0, 3000.0),
        air_period_s=5.0,
        air_phase=0.41,
        bell_timbre="crystal",
        bell_duration_s=3.0,
        bell_density_per_min=18.0,
        bell_octaves=(1, 2, 3),
        bell_degrees=(0, 1, 2, 3, 4, 5, 6, 7),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.40), (3.0, 0.26), (4.0, 0.16), (5.0, 0.10), (7.0, 0.06)),
        pulse_kind="chaos",
        pulse_period_s=2.5,
        pulse_density_per_min=40.0,
        tilt_hz=2400.0,
        tilt_order=4,
        reverb_decay_s=5.0,
        reverb_wet=0.50,
        stereo_delay_s=0.022,
        game_state="exploration",
        intensity=0.70,
        transition_fade_s=4.0,
        transition_filter=True,
        stem_targets={"drone": -23.0, "air": -29.0, "bells": -25.0, "pulse": -28.0},
    ),
    "mechanus": Scene(
        name="mechanus",
        description=(
            "Mechanus: gears the size of continents, a metronome that never misses, "
            "and a harmony made of exact intervals."
        ),
        alignment="Lawful Neutral",
        category="outer",
        root=41,
        scale_name="dorian",
        scale=SCALES["dorian"],
        drone_partials=((0, 1.0), (7, 0.45), (12, 0.30), (19, 0.12)),
        drone_detune_cents=(-2.0, 0.0, 3.0),
        drone_lowpass_hz=1300.0,
        breathe_period_s=20.0,
        breathe_phase=0.11,
        air_band_hz=(80.0, 1600.0),
        air_period_s=11.0,
        air_phase=0.49,
        bell_timbre="iron",
        bell_duration_s=2.0,
        bell_density_per_min=0.0,
        bell_octaves=(1,),
        bell_degrees=(0,),
        figure_kind="organ",
        organ_pattern=(0, 1, 2, 3),
        organ_chords=((0, 2, 4), (3, 5, 0), (4, 6, 1), (0, 2, 4)),
        organ_chord_duration_s=4.0,
        organ_note_period_s=0.25,
        organ_note_duration_s=0.40,
        organ_octave=1,
        organ_voices=((0, 0, 0.50), (2, 1, 0.22)),
        drone_harmonics=((2.0, 0.34), (3.0, 0.18), (4.0, 0.11), (6.0, 0.05)),
        pulse_kind="clockwork",
        pulse_period_s=1.0,
        pulse_density_per_min=60.0,
        tilt_hz=2200.0,
        tilt_order=4,
        reverb_decay_s=3.6,
        reverb_wet=0.35,
        stereo_delay_s=0.012,
        game_state="exploration",
        intensity=0.25,
        transition_fade_s=5.0,
        transition_filter=False,
        stem_targets={"drone": -23.0, "air": -34.0, "bells": -22.0, "pulse": -28.0},
    ),
    "mount_celestia": Scene(
        name="mount_celestia",
        description=(
            "Mount Celestia: a mountain of light, choirs rising through the seven "
            "heavens, and a stillness that feels earned."
        ),
        alignment="Lawful Good",
        category="outer",
        root=55,
        scale_name="lydian",
        scale=SCALES["lydian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.35), (14, 0.18), (19, 0.10), (24, 0.05)),
        drone_detune_cents=(-2.0, 0.0, 3.0),
        drone_lowpass_hz=2500.0,
        breathe_period_s=30.0,
        breathe_phase=0.05,
        air_band_hz=(250.0, 3000.0),
        air_period_s=21.0,
        air_phase=0.67,
        bell_timbre="crystal",
        bell_duration_s=7.0,
        bell_density_per_min=0.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4),
        figure_kind="choir",
        string_chords=(
            ((0, 1), (2, 1), (4, 1)),
            ((3, 1), (5, 1), (0, 2)),
            ((4, 1), (6, 1), (1, 2)),
            ((0, 1), (2, 1), (4, 1)),
        ),
        string_swell_period_s=18.0,
        string_swell_duration_s=24.0,
        drone_harmonics=((2.0, 0.36), (3.0, 0.20), (4.0, 0.13), (6.0, 0.06)),
        pulse_kind="breath",
        pulse_period_s=22.0,
        pulse_density_per_min=3.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=5.5,
        reverb_wet=0.52,
        stereo_delay_s=0.020,
        game_state="rest",
        intensity=0.05,
        transition_fade_s=6.0,
        transition_filter=False,
        stem_targets={"drone": -24.0, "air": -34.0, "bells": -20.0, "pulse": -34.0},
    ),
    "nine_hells": Scene(
        name="nine_hells",
        description=(
            "The Nine Hells: infernal industry, iron chains, and fire kept in "
            "perfect, unbearable order."
        ),
        alignment="Lawful Evil",
        category="outer",
        root=40,
        scale_name="harmonic_minor",
        scale=SCALES["harmonic_minor"],
        drone_partials=((-12, 0.30), (0, 1.0), (1, 0.22), (7, 0.50), (12, 0.30), (13, 0.12)),
        drone_detune_cents=(-8.0, 0.0, 9.0),
        drone_lowpass_hz=1000.0,
        breathe_period_s=17.0,
        breathe_phase=0.43,
        air_band_hz=(60.0, 1600.0),
        air_period_s=11.0,
        air_phase=0.73,
        bell_timbre="iron",
        bell_duration_s=2.5,
        bell_density_per_min=0.0,
        bell_octaves=(1,),
        bell_degrees=(0,),
        figure_kind="organ",
        organ_pattern=(0, 1, 2, 3, 2, 1),
        organ_chords=((0, 2, 4), (1, 3, 5), (0, 2, 4), (6, 1, 3)),
        organ_chord_duration_s=8.0,
        organ_note_period_s=0.30,
        organ_note_duration_s=0.45,
        organ_octave=1,
        organ_voices=((0, 0, 0.50), (4, 1, 0.20)),
        drone_harmonics=((2.0, 0.42), (3.0, 0.26), (4.0, 0.16), (5.0, 0.10), (7.0, 0.06)),
        pulse_kind="forge",
        pulse_period_s=0.75,
        pulse_density_per_min=80.0,
        tilt_hz=2100.0,
        tilt_order=4,
        reverb_decay_s=4.4,
        reverb_wet=0.42,
        stereo_delay_s=0.014,
        game_state="boss",
        intensity=0.85,
        transition_fade_s=4.0,
        transition_filter=True,
        stem_targets={"drone": -21.0, "air": -32.0, "bells": -22.0, "pulse": -23.0},
    ),
    "outlands": Scene(
        name="outlands",
        description=(
            "The Outlands: the still point between planes, a quiet road, and a sky "
            "that holds every direction at once."
        ),
        alignment="Neutral",
        category="outer",
        root=43,
        scale_name="dorian",
        scale=SCALES["dorian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (14, 0.12), (19, 0.07)),
        drone_detune_cents=(-4.0, 0.0, 5.0),
        drone_lowpass_hz=1600.0,
        breathe_period_s=22.0,
        breathe_phase=0.31,
        air_band_hz=(150.0, 2200.0),
        air_period_s=15.0,
        air_phase=0.47,
        bell_timbre="chime",
        bell_duration_s=4.0,
        bell_density_per_min=3.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 5),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.34), (3.0, 0.18), (4.0, 0.11), (6.0, 0.05)),
        pulse_kind="hoof",
        pulse_period_s=1.7,
        pulse_density_per_min=34.0,
        tilt_hz=2300.0,
        tilt_order=4,
        reverb_decay_s=4.6,
        reverb_wet=0.42,
        stereo_delay_s=0.015,
        game_state="travel",
        intensity=0.18,
        transition_fade_s=5.0,
        transition_filter=False,
        stem_targets={"drone": -23.0, "air": -30.0, "bells": -29.0, "pulse": -29.0},
    ),
    "pandemonium": Scene(
        name="pandemonium",
        description=(
            "Pandemonium: howling caverns, mad laughter, and a wind that never "
            "stops screaming through the stone."
        ),
        alignment="Chaotic Evil, Chaotic Neutral",
        category="outer",
        root=44,
        scale_name="locrian",
        scale=SCALES["locrian"],
        drone_partials=((0, 1.0), (1, 0.30), (6, 0.40), (7, 0.45), (12, 0.25), (13, 0.15)),
        drone_detune_cents=(-10.0, 0.0, 11.0),
        drone_lowpass_hz=1100.0,
        breathe_period_s=8.0,
        breathe_phase=0.01,
        air_band_hz=(80.0, 2600.0),
        air_period_s=4.0,
        air_phase=0.19,
        bell_timbre="clang",
        bell_duration_s=2.5,
        bell_density_per_min=16.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 1, 3, 5, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.40), (3.0, 0.26), (4.0, 0.16), (5.0, 0.10), (7.0, 0.06)),
        pulse_kind="gust",
        pulse_period_s=7.0,
        pulse_density_per_min=10.0,
        tilt_hz=2000.0,
        tilt_order=4,
        reverb_decay_s=5.2,
        reverb_wet=0.55,
        stereo_delay_s=0.022,
        game_state="exploration",
        intensity=0.70,
        transition_fade_s=4.0,
        transition_filter=True,
        stem_targets={"drone": -22.0, "air": -27.0, "bells": -27.0, "pulse": -27.0},
    ),
    "ysgard": Scene(
        name="ysgard",
        description=(
            "Ysgard: storm-lit battlefields, heroic halls, and thunder rolling "
            "down from the mountains after every blow."
        ),
        alignment="Chaotic Good, Chaotic Neutral",
        category="outer",
        root=47,
        scale_name="mixolydian",
        scale=SCALES["mixolydian"],
        drone_partials=((0, 1.0), (7, 0.50), (12, 0.30), (14, 0.18), (19, 0.10)),
        drone_detune_cents=(-5.0, 0.0, 6.0),
        drone_lowpass_hz=2000.0,
        breathe_period_s=12.0,
        breathe_phase=0.23,
        air_band_hz=(120.0, 2800.0),
        air_period_s=8.0,
        air_phase=0.53,
        bell_timbre="clang",
        bell_duration_s=3.5,
        bell_density_per_min=4.0,
        bell_octaves=(2, 3),
        bell_degrees=(0, 2, 4, 6),
        figure_kind="bells",
        drone_harmonics=((2.0, 0.38), (3.0, 0.22), (4.0, 0.14), (6.0, 0.06)),
        pulse_kind="storm",
        pulse_period_s=1.8,
        pulse_density_per_min=60.0,
        tilt_hz=2500.0,
        tilt_order=4,
        reverb_decay_s=4.8,
        reverb_wet=0.45,
        stereo_delay_s=0.017,
        game_state="combat",
        intensity=0.80,
        transition_fade_s=4.0,
        transition_filter=True,
        stem_targets={"drone": -22.0, "air": -29.0, "bells": -28.0, "pulse": -22.0},
    ),
    "boss_lair": Scene(
        name="boss_lair",
        description="Something enormous is breathing in the dark. Minor second, deep gong.",
        category="encounter",
        root=37,
        scale_name="phrygian_dominant",
        scale=SCALES["phrygian_dominant"],
        drone_partials=((0, 1.0), (1, 0.20), (7, 0.50), (12, 0.35), (18, 0.10)),
        drone_detune_cents=(-6.0, 0.0, 7.0),
        drone_lowpass_hz=700.0,
        breathe_period_s=27.0,
        breathe_phase=0.31,
        air_band_hz=(50.0, 700.0),
        air_period_s=19.0,
        air_phase=0.77,
        bell_timbre="gong",
        bell_duration_s=9.0,
        bell_density_per_min=2.0,
        bell_octaves=(1, 2),
        bell_degrees=(0, 1, 4, 7),
        pulse_kind="gong_drum",
        pulse_period_s=5.0,
        pulse_density_per_min=12.0,
        tilt_hz=1700.0,
        tilt_order=4,
        reverb_decay_s=5.0,
        reverb_wet=0.55,
        stereo_delay_s=0.016,
        game_state="boss",
        intensity=0.90,
        transition_fade_s=4.5,
        transition_filter=True,
        stem_targets={"drone": -19.0, "air": -32.0, "bells": -27.0, "pulse": -25.0},
    ),
    "combat": Scene(
        name="combat",
        description="Driving war drums, a low dissonant drone, and two distant chimes. Dark, percussive, relentless.",
        category="encounter",
        root=41,
        scale_name="phrygian",
        scale=SCALES["phrygian"],
        drone_partials=((-12, 0.28), (0, 1.0), (1, 0.20), (7, 0.55), (12, 0.35), (13, 0.14)),
        drone_detune_cents=(-8.0, 0.0, 9.0),
        drone_lowpass_hz=1000.0,
        breathe_period_s=7.0,
        breathe_phase=0.05,
        air_band_hz=(60.0, 1200.0),
        air_period_s=4.0,
        air_phase=0.29,
        bell_timbre="chime",
        bell_duration_s=4.0,
        bell_density_per_min=0.0,
        bell_octaves=(2,),
        bell_degrees=(0, 5),
        bell_schedule="fixed",
        bell_times=(0.24, 0.71),
        bell_fixed_notes=((0, 2), (5, 2)),
        pulse_kind="war",
        pulse_period_s=0.5,
        pulse_density_per_min=120.0,
        tilt_hz=7000.0,
        tilt_order=2,
        reverb_decay_s=1.4,
        reverb_wet=0.22,
        stereo_delay_s=0.012,
        game_state="combat",
        intensity=1.00,
        transition_fade_s=3.0,
        transition_filter=True,
        stem_targets={"drone": -21.0, "air": -34.0, "bells": -34.0, "pulse": -19.0},
    ),
}


def get_scene(name: str) -> Scene:
    try:
        return SCENES[name]
    except KeyError as exc:
        raise KeyError(f"unknown scene {name!r}; choose from {', '.join(SCENES)}") from exc
