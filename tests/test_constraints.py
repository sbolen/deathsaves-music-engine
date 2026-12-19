"""Constraint tests for the DeathSaves.rip engine.

These are regression tests for the five non-obvious constraints in README.md.
Each one exists because the naive implementation was a real bug.
"""
from __future__ import annotations

import hashlib
import json
import shutil
import tempfile
import unittest
from pathlib import Path

import numpy as np

from deathsaves import SAMPLE_RATE, XFADE_SECONDS
from deathsaves.dsp import equal_power_crossfade, resolve_lfo_rate, to_rms_gain
from deathsaves.render import render_scene
from deathsaves.reverb import StreamingConvolver, make_ir
from deathsaves.scenes import SCENES, DUNGEON_ROOT, DUNGEON_SCALE, note_midi
from deathsaves.instruments import (
    cello,
    clarinet,
    harp,
    horn,
    marimba,
    oboe,
    vibraphone,
)
from deathsaves.stems import (
    schedule_bells,
    schedule_ensemble_figures,
    schedule_pulses,
    schedule_scene_figures,
    schedule_synth_figures,
)
from deathsaves.stingers import FADE_OUT_SECONDS, STINGERS, build_stinger, stinger_frames
from deathsaves.wavio import read_wav_stereo

SR = SAMPLE_RATE


def _sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _band_dbfs(x: np.ndarray, lo: float, hi: float) -> float:
    """Absolute RMS level of a frequency band, in dBFS."""
    x = np.asarray(x, dtype=np.float64)
    window = np.hanning(len(x))
    spec = np.fft.rfft(x * window)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    band = np.sum(np.abs(spec[(freqs >= lo) & (freqs <= hi)]) ** 2)
    total = np.sum(np.abs(spec) ** 2)
    if total <= 0:
        return -120.0
    return float(20.0 * np.log10(np.sqrt(np.mean(x * x)) * np.sqrt(band / total) + 1e-15))


class RenderedScene(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="deathsaves-test-"))
        cls.length = 20.0
        cls.result = render_scene(
            "dungeon", cls.length, seed=11, out_dir=cls.tmp / "dungeon", verbose=False
        )
        cls.mix = read_wav_stereo(cls.result.mix_path)
        cls.stems = {
            name: read_wav_stereo(path)
            for name, path in cls.result.stem_paths.items()
        }

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    # -- constraint 1 -------------------------------------------------------
    def test_length_and_files(self):
        self.assertEqual(len(self.mix), int(self.length * SR))
        self.assertTrue(self.result.manifest_path.exists())
        self.assertEqual(set(self.stems), {"drone", "air", "bells", "pulse"})
        manifest = json.loads(self.result.manifest_path.read_text())
        for key in ("constraints", "scene", "lfo_cycles", "mix_target_dbfs"):
            self.assertIn(key, manifest)

    def test_loop_seam_is_continuous(self):
        """The fold must join the tail to the head, not fade out and in."""
        for ch in range(2):
            diff = np.abs(np.diff(self.mix[:, ch]))
            seam = abs(float(self.mix[0, ch] - self.mix[-1, ch]))
            interior = float(np.sqrt(np.mean(diff * diff)))
            # A fade-out/fade-in would leave a large step at the seam; a real
            # fold leaves a step no bigger than normal sample-to-sample motion.
            self.assertLess(
                seam, max(1e-3, 3.0 * interior),
                f"channel {ch}: seam step {seam:.5f} vs interior rms {interior:.5f}",
            )

    def test_no_dip_at_the_seam(self):
        """The crossfade must not collapse toward silence at the loop point."""
        window = int(0.05 * SR)
        seam = np.concatenate((self.mix[-window:, 0], self.mix[:window, 0]))
        seam_rms = float(np.sqrt(np.mean(seam * seam)))
        overall = float(np.sqrt(np.mean(self.mix[:, 0] ** 2)))
        self.assertGreater(seam_rms, 0.25 * overall)

    # -- constraint 2 -------------------------------------------------------
    def test_to_rms_gain_hits_target(self):
        rng = np.random.default_rng(3)
        x = rng.normal(0.0, 0.01, 20000)
        gain = to_rms_gain(x, -24.0)
        measured = 20.0 * np.log10(np.sqrt(np.mean((x * gain) ** 2)))
        self.assertAlmostEqual(measured, -24.0, places=6)

    def test_stems_sum_to_the_mix(self):
        """Stem export is not a remix: sum(stems) must reconstruct mix.wav."""
        summed = sum(self.stems.values())
        error = float(np.max(np.abs(summed - self.mix)))
        self.assertLess(error, 3e-4, f"stem sum deviates from mix by {error:.6f}")

    def test_mix_loudness_matches_scene_target(self):
        rms_db = 20.0 * np.log10(np.sqrt(np.mean(self.mix ** 2)))
        self.assertAlmostEqual(rms_db, SCENES["dungeon"].mix_target_dbfs, delta=0.5)
        self.assertLessEqual(float(np.max(np.abs(self.mix))), 0.9001)

    # -- constraint 3 -------------------------------------------------------
    def test_combat_is_the_bright_exception(self):
        combat = render_scene(
            "combat", 20.0, seed=11, out_dir=self.tmp / "combat", write_stems=False, verbose=False
        )
        combat_mix = read_wav_stereo(combat.mix_path)[:, 0]
        dark_band = _band_dbfs(self.mix[:, 0], 2000.0, 8000.0)
        bright_band = _band_dbfs(combat_mix, 2000.0, 8000.0)
        self.assertGreater(bright_band, dark_band + 15.0)
        bright = {name for name, scene in SCENES.items() if scene.tilt_hz > 2500.0}
        self.assertEqual(bright, {"combat", "war_choir"})
        for name in bright:
            self.assertGreater(SCENES[name].tilt_hz, 6000.0, name)

    def test_combat_has_two_fixed_chimes(self):
        """Combat should punctuate with two chimes, not a bell cloud."""
        combat = SCENES["combat"]
        self.assertEqual(combat.bell_schedule, "fixed")
        self.assertEqual(len(combat.bell_times), 2)
        loop = 60 * SR
        events = schedule_bells(
            combat, loop + int(6 * SR), loop, np.random.default_rng(3)
        )
        self.assertEqual(len(events), 2)
        self.assertEqual([event.timbre for event in events], ["chime", "chime"])

    def test_war_choir_keeps_the_kit_in_front(self):
        """War Choir adds voices over the war kit without burying the drums."""
        scene = SCENES["war_choir"]
        self.assertEqual(scene.category, "encounter")
        self.assertEqual(scene.figure_kind, "ensemble")
        self.assertEqual(scene.pulse_kind, "war")
        self.assertGreater(scene.tilt_hz, 6000.0)
        loop = 60 * SR
        figures = schedule_ensemble_figures(
            scene, loop + int(6 * SR), loop, np.random.default_rng(11)
        )
        self.assertTrue({"choir", "low_brass"} <= {event.kind for event in figures})
        pulses = schedule_pulses(scene, loop, np.random.default_rng(11))
        self.assertTrue(
            {"war_kick", "war_snare", "war_tom"} <= {event.kind for event in pulses}
        )
        self.assertLess(scene.stem_targets["bells"], scene.stem_targets["pulse"])

    def test_wildspace_is_ambient_and_has_no_bells(self):
        """Wildspace should be slow string swells and breath, not percussive events."""
        scene = SCENES["wildspace"]
        self.assertEqual(scene.figure_kind, "strings")
        self.assertEqual(scene.bell_density_per_min, 0.0)
        self.assertEqual(scene.pulse_kind, "breath")
        self.assertGreater(scene.string_swell_duration_s, scene.string_swell_period_s)
        self.assertLessEqual(scene.tilt_hz, 2500.0)

    def test_feywild_is_ethereal_and_wild(self):
        """Feywild should shimmer: crystal chimes, whole-tone tuning, breath pulse."""
        scene = SCENES["feywild"]
        self.assertEqual(scene.scale_name, "whole_tone")
        self.assertEqual(scene.figure_kind, "bells")
        self.assertEqual(scene.bell_timbre, "crystal")
        self.assertGreater(scene.bell_density_per_min, 0.0)
        self.assertEqual(scene.pulse_kind, "breath")
        self.assertLessEqual(scene.tilt_hz, 2500.0)
        self.assertTrue(scene.transition_filter)

    def test_dungeon_is_sparse_and_breathing(self):
        """The Dungeon is a quiet bed: one reed line, a slow heart, and water."""
        scene = SCENES["dungeon"]
        self.assertEqual(scene.category, "material")
        self.assertEqual(scene.figure_kind, "ensemble")
        self.assertEqual(scene.pulse_kind, "crawl_heart")
        self.assertLessEqual(scene.tilt_hz, 2500.0)
        loop = 120 * SR
        figures = schedule_ensemble_figures(
            scene, loop, loop, np.random.default_rng(11)
        )
        self.assertEqual({event.kind for event in figures}, {"reed"})
        pulses = schedule_pulses(scene, loop, np.random.default_rng(11))
        kinds = {event.kind for event in pulses}
        self.assertTrue({"heartbeat", "drip"} <= kinds)
        self.assertFalse({"chain", "gong", "war_kick"} & kinds)
        self.assertLessEqual(len(pulses), 20)

    def test_crypt_air_is_room_tone_with_one_bell(self):
        """Crypt Air is drone, air, and one fixed stone bell; no pulse at all."""
        scene = SCENES["crypt_air"]
        self.assertEqual(scene.category, "material")
        self.assertEqual(scene.figure_kind, "bells")
        self.assertEqual(scene.pulse_kind, "none")
        self.assertLessEqual(scene.tilt_hz, 2500.0)
        loop = 60 * SR
        bells = schedule_bells(
            scene, loop + int(6 * SR), loop, np.random.default_rng(11)
        )
        self.assertEqual(len(bells), 1)
        pulses = schedule_pulses(scene, 120 * SR, np.random.default_rng(11))
        self.assertEqual(pulses, [])

    def test_revisited_scenes_use_the_ensemble(self):
        """Underdark, Shadowfell, Temple, and Forge Hall reuse the new soundbed."""
        expected = {
            "underdark": ({"bowed_metal", "low_brass", "reed"}, "underdark"),
            "shadowfell": ({"bowed_metal", "choir", "reed"}, "whisper"),
            "temple": ({"choir", "low_brass", "bowed_metal"}, "ritual"),
            "forge_hall": ({"choir", "low_brass", "reed"}, "forge"),
        }
        for name, (voices, pulse_kind) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.figure_kind, "ensemble", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            loop = 120 * SR
            figures = schedule_ensemble_figures(
                scene, loop, loop, np.random.default_rng(11)
            )
            self.assertTrue(voices <= {event.kind for event in figures}, name)

    def test_bed_voices_are_pure_and_deterministic(self):
        """New chamber voices are finite, bounded, and pure functions of time."""
        voices = (
            ("harp", harp, 2.8, {"seed": 5, "offset": 7}),
            ("cello", cello, 6.0, {"seed": 5, "offset": 7}),
            ("horn", horn, 6.0, {}),
            ("oboe", oboe, 4.5, {"seed": 5, "offset": 7}),
            ("clarinet", clarinet, 6.0, {"seed": 5, "offset": 7}),
            ("vibraphone", vibraphone, 5.0, {}),
            ("marimba", marimba, 1.4, {"seed": 5, "offset": 7}),
        )
        for name, voice, duration, kwargs in voices:
            t = np.arange(int(duration * SR), dtype=np.float64) / SR
            first = voice(t, 220.0, duration, **kwargs)
            second = voice(t, 220.0, duration, **kwargs)
            self.assertEqual(len(first), len(t), name)
            self.assertTrue(np.isfinite(first).all(), name)
            self.assertGreater(float(np.max(np.abs(first))), 0.05, name)
            self.assertLess(float(np.max(np.abs(first))), 1.5, name)
            self.assertTrue(np.array_equal(first, second), name)
            self.assertLess(float(abs(first[-1])), 0.01, name)
            self.assertEqual(len(voice(t[:0], 220.0, duration, **kwargs)), 0, name)

    def test_instrument_bed_covers_the_catalog(self):
        """Every scene except crypt air carries an instrument bed."""
        covered = {
            name
            for name, scene in SCENES.items()
            if scene.ensemble_swells or scene.ensemble_lines
        }
        self.assertEqual(set(SCENES) - covered, {"crypt_air"})
        # The dungeon stays the sparse one-reed room tone it was designed as.
        self.assertEqual(SCENES["dungeon"].ensemble_swells, ())
        self.assertEqual([line[0] for line in SCENES["dungeon"].ensemble_lines], ["reed"])
        layer_kinds = {
            layer[0]
            for scene in SCENES.values()
            for layer in (*scene.ensemble_swells, *scene.ensemble_lines)
        }
        self.assertTrue(
            {
                "harp", "cello", "horn", "oboe", "clarinet",
                "vibraphone", "marimba",
            }
            <= layer_kinds
        )

    def test_scene_figures_layer_beds_over_primary_figures(self):
        """Beds add to bells, organ, strings, choir, and synthwave figures."""
        loop = 120 * SR
        expected = {
            "forest": ("bell", {"bell", "cello", "flute", "harp"}),
            "astral_sea": ("organ", {"organ", "vibraphone", "cello"}),
            "manor": ("string", {"string", "cello", "harp", "clarinet"}),
            "arborea": ("choir", {"choir", "horn", "harp", "oboe"}),
            "eberron": ("synth", {"synth", "horn", "vibraphone"}),
            "combat": ("bell", {"bell", "horn"}),
        }
        for name, (primary, wanted) in expected.items():
            events = schedule_scene_figures(
                SCENES[name], loop, loop, np.random.default_rng(11)
            )
            kinds = {event.kind for event in events}
            self.assertIn(primary, kinds, name)
            self.assertTrue(wanted <= kinds, (name, sorted(kinds)))
        self.assertTrue(
            {"bowed_metal", "choir", "reed", "cello", "clarinet"}
            <= {
                event.kind
                for event in schedule_ensemble_figures(
                    SCENES["shadowfell"], loop, loop, np.random.default_rng(11)
                )
            }
        )
        self.assertEqual(
            {
                event.kind
                for event in schedule_scene_figures(
                    SCENES["crypt_air"], loop, loop, np.random.default_rng(11)
                )
            },
            {"bell"},
        )

    def test_scene_catalog_includes_the_new_settings(self):
        for name in (
            "crypt_air",
            "eberron",
            "elemental_air",
            "elemental_earth",
            "elemental_fire",
            "elemental_water",
            "shadowfell",
            "desert",
            "swamp",
            "arctic",
            "jungle",
            "underdark",
            "harbor",
            "coast",
            "riverlands",
            "plains",
            "crossroads",
            "prison",
            "asylum",
            "canyon",
            "volcano",
            "ambush",
            "chase",
            "duel",
            "boss_phase",
            "siege",
            "skirmish",
            "war_choir",
            "tension",
            "dread",
            "mystery",
            "wonder",
            "hope",
            "grief",
            "urgency",
            "triumph",
            "calm",
            "unease",
        ):
            self.assertIn(name, SCENES)
        self.assertEqual(len(SCENES), 78)

    def test_shadowfell_is_gray_and_haunted(self):
        """Shadowfell should be hollow bells, whispers, and distant ravens."""
        scene = SCENES["shadowfell"]
        self.assertEqual(scene.scale_name, "aeolian")
        self.assertEqual(scene.bell_timbre, "shadow")
        self.assertEqual(scene.pulse_kind, "whisper")
        self.assertLessEqual(scene.tilt_hz, 2500.0)
        events = schedule_pulses(scene, 60 * SR, np.random.default_rng(11))
        self.assertTrue(events)
        self.assertTrue({"whisper", "raven"} <= {event.kind for event in events})

    def test_outer_planes_carry_their_alignment(self):
        expected = {
            "abyss": "Chaotic Evil",
            "acheron": "Lawful Evil, Lawful Neutral",
            "arborea": "Chaotic Good",
            "arcadia": "Lawful Good, Lawful Neutral",
            "beastlands": "Chaotic Good, Neutral Good",
            "bytopia": "Lawful Good, Neutral Good",
            "carceri": "Chaotic Evil, Neutral Evil",
            "elysium": "Neutral Good",
            "gehenna": "Lawful Evil, Neutral Evil",
            "hades": "Neutral Evil",
            "limbo": "Chaotic Neutral",
            "mechanus": "Lawful Neutral",
            "mount_celestia": "Lawful Good",
            "nine_hells": "Lawful Evil",
            "outlands": "Neutral",
            "pandemonium": "Chaotic Evil, Chaotic Neutral",
            "ysgard": "Chaotic Good, Chaotic Neutral",
        }
        for name, alignment in expected.items():
            self.assertIn(name, SCENES)
            self.assertEqual(SCENES[name].alignment, alignment, name)
            self.assertLessEqual(SCENES[name].tilt_hz, 2500.0, name)

    def test_scene_categories_group_the_browser(self):
        """Every scene belongs to one of the site's five browser sections."""
        expected = {
            "material": {
                "dungeon", "crypt_air", "tavern", "night_travel", "camp",
                "eberron", "marketplace", "temple", "forest", "open_sea",
                "ruins", "mountain_pass", "desert", "swamp", "arctic", "jungle",
                "underdark", "coast", "riverlands", "plains", "crossroads",
                "canyon", "volcano",
            },
            "settlement": {
                "village", "forge_hall", "elven_grove", "manor", "monastery",
                "mine", "sewers", "battlefield", "harbor", "prison", "asylum",
            },
            "inner": {
                "elemental_air",
                "elemental_earth",
                "elemental_fire",
                "elemental_water",
            },
            "astral": {"astral_sea", "wildspace", "feywild", "shadowfell"},
            "outer": {
                "abyss", "acheron", "arborea", "arcadia", "beastlands", "bytopia",
                "carceri", "elysium", "gehenna", "hades", "limbo", "mechanus",
                "mount_celestia", "nine_hells", "outlands", "pandemonium", "ysgard",
            },
            "encounter": {
                "boss_lair", "combat", "war_choir", "ambush", "chase", "duel",
                "boss_phase", "siege", "skirmish",
            },
            "mood": {
                "tension", "dread", "mystery", "wonder", "hope", "grief",
                "urgency", "triumph", "calm", "unease",
            },
        }
        actual: dict[str, set[str]] = {}
        for name, scene in SCENES.items():
            self.assertIn(scene.category, expected, name)
            actual.setdefault(scene.category, set()).add(name)
        self.assertEqual(actual, expected)
        for name in expected["outer"]:
            self.assertTrue(SCENES[name].alignment, name)

    def test_material_expansion_scenes(self):
        """The first Material Plane batch gets its own location pulses."""
        expected = {
            "marketplace": "bustle",
            "temple": "ritual",
            "forest": "woodland",
            "open_sea": "sea",
            "ruins": "gust",
            "mountain_pass": "mountain",
        }
        for name, pulse_kind in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.category, "material", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            events = schedule_pulses(scene, 60 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)
        for name in ("temple", "forest", "open_sea", "mountain_pass"):
            self.assertLess(SCENES[name].reverb_decay_s, XFADE_SECONDS, name)

    def test_mood_batch_covers_the_emotional_range(self):
        """Moods are beds for a beat, not another location or fight."""
        expected = {
            "tension": ("tension", {"heartbeat", "valve", "wood"}),
            "dread": ("dread", {"heartbeat", "chain", "growl", "gong"}),
            "mystery": ("mystery", {"wood", "whistle", "drip", "whisper"}),
            "wonder": ("wonder", {"breath", "whistle", "gust"}),
            "hope": ("hope", {"breath", "bell"}),
            "grief": ("grief", {"breath", "bell", "drip"}),
            "urgency": ("urgency", {"valve", "engine"}),
            "triumph": ("triumph", {"gong_drum", "war_kick", "war_tom", "bell"}),
            "calm": ("calm", {"breath", "drip", "bell"}),
            "unease": ("unease", {"whisper", "valve", "stomp", "wood"}),
        }
        for name, (pulse_kind, wanted) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.category, "mood", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            self.assertLess(scene.reverb_decay_s, XFADE_SECONDS, name)
            events = schedule_pulses(scene, 120 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)
            self.assertTrue(wanted <= {event.kind for event in events}, name)

        # Wonder and triumph trade bells for choir swells.
        self.assertEqual(SCENES["wonder"].figure_kind, "choir")
        self.assertEqual(SCENES["triumph"].figure_kind, "choir")

    def test_encounter_batch_is_tight_fast_and_heavy(self):
        """Each encounter state gets its own pressure, not another war loop."""
        expected = {
            "ambush": ("ambush", {"heartbeat", "shriek", "stomp"}),
            "chase": ("chase", {"hoof", "gust"}),
            "duel": ("duel", {"heartbeat", "shriek", "whisper"}),
            "boss_phase": ("boss_phase", {"gong_drum", "war_kick", "war_tom"}),
            "siege": ("siege", {"war_kick", "war_tom", "quake", "wail"}),
            "skirmish": ("skirmish", {"war_kick", "war_snare", "war_tom"}),
        }
        for name, (pulse_kind, wanted) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.category, "encounter", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            self.assertLess(scene.reverb_decay_s, XFADE_SECONDS, name)
            events = schedule_pulses(scene, 120 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)
            self.assertTrue(wanted <= {event.kind for event in events}, name)

        self.assertEqual(SCENES["boss_phase"].game_state, "boss")
        self.assertEqual(SCENES["boss_phase"].intensity, 1.0)
        for name in ("ambush", "chase", "duel", "siege", "skirmish"):
            self.assertEqual(SCENES[name].game_state, "combat", name)

    def test_wilderness_batch_is_dry_damp_and_cold(self):
        """Desert, swamp, and arctic extend Material with one new pulse."""
        expected = {
            "desert": ("gust", "chime"),
            "swamp": ("tide", "drop"),
            "arctic": ("ice", "crystal"),
        }
        for name, (pulse_kind, timbre) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.category, "material", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertEqual(scene.bell_timbre, timbre, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            self.assertLess(scene.reverb_decay_s, XFADE_SECONDS, name)
            events = schedule_pulses(scene, 60 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)

        def scheduled_kinds(name):
            events = schedule_pulses(SCENES[name], 60 * SR, np.random.default_rng(11))
            return {event.kind for event in events}

        self.assertIn("gust", scheduled_kinds("desert"))
        self.assertIn("wave", scheduled_kinds("swamp"))
        self.assertTrue({"gust", "ice"} <= scheduled_kinds("arctic"))

    def test_remaining_locations_each_have_a_pulse(self):
        """The full location set gets its own rhythm, not a reskinned scene."""
        expected = {
            "jungle": ("rain", {"steam", "crackle", "chirp", "growl"}),
            "underdark": ("underdark", {"drip", "bell", "growl"}),
            "harbor": ("harbor", {"wave", "hull", "chirp", "cart", "bell"}),
            "coast": ("coast", {"wave", "gust", "chirp", "rock"}),
            "riverlands": ("river", {"steam", "drip", "chirp", "wood"}),
            "plains": ("plains", {"gust", "crackle", "thunder"}),
            "crossroads": ("crossroads", {"gust", "cart", "wood", "hoof", "bell"}),
            "prison": ("prison", {"drip", "chain", "stomp", "whisper"}),
            "asylum": ("asylum", {"valve", "whisper", "stomp", "bell"}),
            "canyon": ("canyon", {"gust", "whistle", "rock"}),
            "volcano": ("volcano", {"quake", "gust", "roar", "crackle"}),
        }
        for name, (pulse_kind, wanted) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            self.assertLess(scene.reverb_decay_s, XFADE_SECONDS, name)
            events = schedule_pulses(scene, 120 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)
            self.assertTrue(wanted <= {event.kind for event in events}, name)

        for name in ("harbor", "prison", "asylum"):
            self.assertEqual(SCENES[name].category, "settlement", name)
        for name in ("jungle", "underdark", "coast", "riverlands",
                     "plains", "crossroads", "canyon", "volcano"):
            self.assertEqual(SCENES[name].category, "material", name)

    def test_settlement_scenes_are_civic_and_distinct(self):
        """The Settlements batch reuses location pulses without duplicating a scene."""
        expected = {
            "village": "bustle",
            "forge_hall": "forge",
            "elven_grove": "woodland",
            "manor": "clockwork",
            "monastery": "breath",
            "mine": "forge",
            "sewers": "tide",
            "battlefield": "whisper",
        }
        for name, pulse_kind in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.category, "settlement", name)
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            events = schedule_pulses(scene, 60 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)
        self.assertEqual(SCENES["forge_hall"].figure_kind, "ensemble")
        self.assertEqual(SCENES["elven_grove"].figure_kind, "bells")
        self.assertEqual(SCENES["monastery"].figure_kind, "choir")

    def test_outer_plane_figures_and_pulses(self):
        for name in ("arborea", "elysium", "mount_celestia"):
            self.assertEqual(SCENES[name].figure_kind, "choir", name)
        expected_pulses = {
            "abyss": "chaos",
            "acheron": "march",
            "beastlands": "wild",
            "carceri": "souls",
            "limbo": "chaos",
            "pandemonium": "gust",
            "ysgard": "storm",
        }
        for name, pulse_kind in expected_pulses.items():
            self.assertEqual(SCENES[name].pulse_kind, pulse_kind, name)
            events = schedule_pulses(SCENES[name], 60 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)

    def test_eberron_is_synthwave_and_forge(self):
        """Eberron should be detuned synth arpeggios over an anvil-and-steam pulse."""
        scene = SCENES["eberron"]
        self.assertEqual(scene.figure_kind, "synthwave")
        self.assertEqual(scene.pulse_kind, "forge")
        self.assertTrue(scene.synth_pattern)
        self.assertTrue(scene.synth_chords)
        self.assertTrue(scene.synth_voices)
        self.assertLessEqual(scene.tilt_hz, 2500.0)
        loop = 60 * SR
        rng = np.random.default_rng(11)
        figures = schedule_synth_figures(scene, loop, rng)
        self.assertTrue(figures)
        self.assertEqual({event.kind for event in figures}, {"synth"})
        pulses = schedule_pulses(scene, loop, rng)
        self.assertTrue(pulses)
        self.assertTrue({"forge_kick", "forge_snare", "anvil", "steam"} <= {
            event.kind for event in pulses
        })

    def test_elemental_planes_are_distinct(self):
        """Each plane gets its own element: gust, quake, flame, tide."""
        expected = {
            "elemental_air": ("gust", "chime"),
            "elemental_earth": ("quake", "stone"),
            "elemental_fire": ("flame", "ember"),
            "elemental_water": ("tide", "drop"),
        }
        for name, (pulse_kind, timbre) in expected.items():
            scene = SCENES[name]
            self.assertEqual(scene.pulse_kind, pulse_kind, name)
            self.assertEqual(scene.bell_timbre, timbre, name)
            self.assertEqual(scene.figure_kind, "bells", name)
            self.assertLessEqual(scene.tilt_hz, 2500.0, name)
            events = schedule_pulses(scene, 60 * SR, np.random.default_rng(11))
            self.assertTrue(events, name)

    def test_new_scenes_render_loop_safe(self):
        """The new schedulers and voices must survive the real render path."""
        for name in (
            "crypt_air",
            "eberron",
            "elemental_air",
            "elemental_earth",
            "elemental_fire",
            "elemental_water",
            "abyss",
            "acheron",
            "arborea",
            "arcadia",
            "beastlands",
            "bytopia",
            "carceri",
            "elysium",
            "gehenna",
            "hades",
            "limbo",
            "mechanus",
            "mount_celestia",
            "nine_hells",
            "outlands",
            "pandemonium",
            "ysgard",
            "shadowfell",
            "marketplace",
            "temple",
            "forest",
            "open_sea",
            "ruins",
            "mountain_pass",
            "village",
            "forge_hall",
            "elven_grove",
            "manor",
            "monastery",
            "mine",
            "sewers",
            "battlefield",
            "wildspace",
            "desert",
            "swamp",
            "arctic",
            "jungle",
            "underdark",
            "harbor",
            "coast",
            "riverlands",
            "plains",
            "crossroads",
            "prison",
            "asylum",
            "canyon",
            "volcano",
            "ambush",
            "chase",
            "duel",
            "boss_phase",
            "siege",
            "skirmish",
            "war_choir",
            "tension",
            "dread",
            "mystery",
            "wonder",
            "hope",
            "grief",
            "urgency",
            "triumph",
            "calm",
            "unease",
        ):
            result = render_scene(
                name,
                12.0,
                seed=11,
                out_dir=self.tmp / name,
                write_stems=False,
                verbose=False,
            )
            mix = read_wav_stereo(result.mix_path)
            self.assertEqual(len(mix), 12 * SR, name)
            self.assertFalse(np.isnan(mix).any(), name)
            self.assertLessEqual(float(np.max(np.abs(mix))), 0.9001, name)
            self.assertAlmostEqual(
                result.rms_dbfs, SCENES[name].mix_target_dbfs, delta=0.6, msg=name
            )

    def test_scene_transition_hints(self):
        """The player needs game-state/intensity hints and per-scene overrides."""
        for name, scene in SCENES.items():
            self.assertTrue(scene.game_state, name)
            self.assertGreaterEqual(scene.intensity, 0.0, name)
            self.assertLessEqual(scene.intensity, 1.0, name)
        self.assertEqual(SCENES["combat"].transition_fade_s, 3.0)
        self.assertTrue(SCENES["combat"].transition_filter)
        self.assertEqual(SCENES["wildspace"].transition_fade_s, 6.0)
        self.assertFalse(SCENES["wildspace"].transition_filter)

    # -- constraint 4 -------------------------------------------------------
    def test_lfo_rates_never_divide_the_loop(self):
        lengths = (20.0, 58.0, 60.0, 90.0, 600.0, 3600.0, 7200.0)
        for name, scene in SCENES.items():
            for seconds in lengths:
                rates = scene.resolve_lfos(seconds)
                for label, rate in rates.items():
                    cycles = rate * seconds
                    frac = abs(cycles - round(cycles))
                    self.assertGreaterEqual(
                        frac, 0.06,
                        f"{name}/{label} at {seconds}s lands {frac:.4f} from an integer cycle",
                    )
                self.assertNotAlmostEqual(rates["breathe_hz"], rates["air_hz"], places=6)

    def test_resolve_lfo_rate_nudges_exact_divisions(self):
        # 21 s LFO over a 42 s loop is exactly 2 cycles: must be nudged.
        rate = resolve_lfo_rate(21.0, 42.0)
        self.assertGreater(abs(rate * 42.0 - 2.0), 0.3)

    # -- constraint 5 -------------------------------------------------------
    def test_reverb_tail_survives_the_fold(self):
        """An impulse at the end of the loop body must bloom into the head."""
        xf = int(0.5 * SR)
        loop = int(1.0 * SR)
        total = loop + xf
        ir = make_ir(5, 0.2)
        dry = np.zeros(total, dtype=np.float64)
        dry[loop - 1] = 1.0  # last sample of the loop body
        wet = StreamingConvolver(ir).process(dry)
        fade_in, fade_out = equal_power_crossfade(xf)
        folded = wet[:xf] * fade_in + wet[loop:loop + xf] * fade_out
        # IR pre-delay is 20 ms, so the tail must appear just after that.
        start = int(0.02 * SR)
        self.assertGreater(float(np.max(np.abs(folded[start:start + 4000]))), 1e-3)
        # And the fold must not simply be a fade to silence.
        self.assertGreater(float(np.sqrt(np.mean(folded[start:] ** 2))), 1e-4)

    # -- reproducibility ----------------------------------------------------
    def test_same_seed_is_byte_identical(self):
        a = render_scene("dungeon", 14.0, seed=7, out_dir=self.tmp / "a", verbose=False)
        b = render_scene("dungeon", 14.0, seed=7, out_dir=self.tmp / "b", verbose=False)
        self.assertEqual(_sha(a.mix_path), _sha(b.mix_path))
        for stem in a.stem_paths:
            self.assertEqual(_sha(a.stem_paths[stem]), _sha(b.stem_paths[stem]))

        c = render_scene("dungeon", 14.0, seed=8, out_dir=self.tmp / "c", verbose=False)
        self.assertNotEqual(_sha(a.mix_path), _sha(c.mix_path))

    # -- stinger library ----------------------------------------------------
    def test_attack_and_save_stingers_exist(self):
        """The three common table outcomes need their own one-shots."""
        for name in ("hit", "miss", "saving_throw"):
            self.assertIn(name, STINGERS)
            self.assertGreaterEqual(STINGERS[name].duration_s, 1.0)
            self.assertLessEqual(STINGERS[name].duration_s, 4.0)

    def test_spell_and_inspiration_stingers_exist(self):
        """Spellcasting, AoE, and inspiration moments get their own one-shots."""
        for name in (
            "casting_spell",
            "counterspell",
            "area_of_effect",
            "heroic_inspiration",
            "divine_inspiration",
        ):
            self.assertIn(name, STINGERS)
            self.assertGreaterEqual(STINGERS[name].duration_s, 1.0)
            self.assertLessEqual(STINGERS[name].duration_s, 4.0)

    def test_stinger_catalog_has_categories_and_new_moments(self):
        """The stinger library is grouped like the scenes, with no orphan entries."""
        expected_categories = {
            "checks": {"nat20", "crit_fail", "saving_throw", "perception_check",
                       "roll_for_initiative", "insight", "skill_challenge"},
            "combat": {"hit", "miss", "finishing_blow", "area_of_effect",
                       "ambush", "trap_triggered", "afflicted"},
            "exploration": {"stealth", "treasure", "secret_door", "lock_picked",
                            "puzzle_solved", "clue_found"},
            "social": {"persuasion", "intimidation", "deception", "lie_detected"},
            "magic": {"casting_spell", "counterspell", "dispel_magic", "summon",
                      "teleport", "banish", "ritual_complete",
                      "concentration_broken", "wild_magic"},
            "villain": {"boss_reveal", "lair_action", "recharge_legendary_action",
                        "legendary_resistance", "villain_phase", "escape",
                        "capture", "minion_summon", "boss_defeated"},
            "recovery": {"failed_death_save", "succeeded_death_save", "tpk",
                         "healing", "stabilized", "revived", "last_words",
                         "downed", "character_death"},
            "table": {"level_up", "heroic_inspiration", "divine_inspiration",
                      "session_start", "session_recap", "long_rest",
                      "short_rest", "session_end", "divine_intervention"},
        }
        actual: dict[str, set[str]] = {}
        for name, spec in STINGERS.items():
            self.assertIn(spec.category, expected_categories, name)
            actual.setdefault(spec.category, set()).add(name)
        self.assertEqual(actual, expected_categories)
        self.assertEqual(len(STINGERS), 60)
        for name in (
            "stealth", "trap_triggered", "treasure", "healing", "stabilized",
            "afflicted", "insight", "legendary_resistance", "secret_door",
            "lock_picked", "puzzle_solved", "ambush", "persuasion",
            "intimidation", "deception", "dispel_magic", "summon", "teleport",
            "banish", "ritual_complete", "villain_phase", "escape", "capture",
            "minion_summon", "revived", "last_words", "session_start",
            "session_recap", "long_rest", "downed", "concentration_broken",
            "character_death", "short_rest", "session_end", "wild_magic",
            "divine_intervention", "skill_challenge", "clue_found",
            "lie_detected", "boss_defeated",
        ):
            self.assertIn(name, STINGERS)
            self.assertGreaterEqual(STINGERS[name].duration_s, 1.0)
            self.assertLessEqual(STINGERS[name].duration_s, 4.0)

    def test_stingers_are_short_loud_and_deterministic(self):
        for name, spec in STINGERS.items():
            first = build_stinger(name, seed=11)
            second = build_stinger(name, seed=11)
            np.testing.assert_array_equal(first, second, err_msg=name)
            self.assertEqual(first.shape[0], stinger_frames(spec))
            self.assertGreater(first.shape[0], int(round(spec.duration_s * SR)), name)
            self.assertGreaterEqual(spec.duration_s, 1.0)
            self.assertLessEqual(spec.duration_s, 4.0)
            self.assertLessEqual(float(np.max(np.abs(first))), 0.9001)

    def test_every_stinger_fades_out(self):
        """Every registered stinger must fade to silence, never stop abruptly.

        This is registry-wide on purpose: a stinger added later is covered
        automatically, with no per-sample fade code to remember.
        """
        window = int(0.05 * SR)
        for name, spec in STINGERS.items():
            audio = build_stinger(name, seed=11)
            body = int(round(spec.duration_s * SR))
            tail = stinger_frames(spec) - body
            self.assertGreaterEqual(tail, int(FADE_OUT_SECONDS * SR) - 1, name)

            # The raised-cosine fade lands on exact silence in both channels.
            self.assertLess(float(np.max(np.abs(audio[-1]))), 1e-9, name)
            start_rms = float(np.sqrt(np.mean(audio[body:body + window] ** 2)))
            end_rms = float(np.sqrt(np.mean(audio[-window:] ** 2)))
            self.assertLess(end_rms, 0.1 * start_rms, name)

    def test_stinger_pitches_are_in_scale(self):
        scale_pitch_classes = {int(i) % 12 for i in DUNGEON_SCALE}
        for name, spec in STINGERS.items():
            for degree in spec.degrees:
                midi = note_midi(DUNGEON_ROOT, DUNGEON_SCALE, int(degree), 2)
                self.assertIn((midi - DUNGEON_ROOT) % 12, scale_pitch_classes, name)

    def test_scene_reverb_fits_inside_the_fold(self):
        for name, scene in SCENES.items():
            self.assertLess(scene.reverb_decay_s, XFADE_SECONDS, name)
            self.assertEqual(set(scene.stem_targets), {"drone", "air", "bells", "pulse"}, name)


if __name__ == "__main__":
    unittest.main()
