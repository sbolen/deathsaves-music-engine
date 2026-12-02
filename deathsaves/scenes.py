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
        if self.bell_schedule not in ("poisson", "fixed"):
            raise ValueError(f"{self.name}: unknown bell schedule {self.bell_schedule!r}")
        if self.bell_schedule == "fixed" and not self.bell_times:
            raise ValueError(f"{self.name}: fixed bell schedule needs at least one time")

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
            "drone_partials": [list(p) for p in self.drone_partials],
            "drone_detune_cents": list(self.drone_detune_cents),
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
        stem_targets={"drone": -20.0, "air": -31.0, "bells": -29.0, "pulse": -28.0},
    ),
    "tavern": Scene(
        name="tavern",
        description="Warm room tone, a low fire, footsteps and the odd plucked string.",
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
        stem_targets={"drone": -21.0, "air": -33.0, "bells": -27.0, "pulse": -26.0},
    ),
    "night_travel": Scene(
        name="night_travel",
        description="Open road after dark: wide wind, hooves, a chime far off the path.",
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
        stem_targets={"drone": -22.0, "air": -28.0, "bells": -32.0, "pulse": -30.0},
    ),
    "camp": Scene(
        name="camp",
        description="A safe fire, low conversation-shaped murmur, wood settling.",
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
        stem_targets={"drone": -23.0, "air": -30.0, "bells": -31.0, "pulse": -28.0},
    ),
    "boss_lair": Scene(
        name="boss_lair",
        description="Something enormous is breathing in the dark. Minor second, deep gong.",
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
        stem_targets={"drone": -19.0, "air": -32.0, "bells": -27.0, "pulse": -25.0},
    ),
    "combat": Scene(
        name="combat",
        description="Driving war drums, a low dissonant drone, and two distant chimes. Dark, percussive, relentless.",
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
        stem_targets={"drone": -21.0, "air": -34.0, "bells": -34.0, "pulse": -19.0},
    ),
}


def get_scene(name: str) -> Scene:
    try:
        return SCENES[name]
    except KeyError as exc:
        raise KeyError(f"unknown scene {name!r}; choose from {', '.join(SCENES)}") from exc
