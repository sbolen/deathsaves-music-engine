"""DeathSaves.rip procedural tabletop music engine.

Everything is synthesized from oscillators and noise.  No sample libraries, no
ML models, no third-party audio: renders cannot trigger a Content ID claim.
"""
from __future__ import annotations

__version__ = "2.0.0"

SAMPLE_RATE = 44100

#: The crossfade region used to fold a render into a seamless loop.  Must stay
#: longer than every scene's reverb tail (see ``scenes.Scene`` validation).
XFADE_SECONDS = 6.0

#: Peak of every delivered file.  -0.9 dBFS leaves a little headroom for VTT
#: players that sum stems and apply their own gain.
MASTER_PEAK = 0.9

#: Frames generated per streaming block.  Fixed on purpose: the seeded noise
#: stream and therefore the rendered bytes must not depend on render length.
BLOCK_FRAMES = 8192

STEM_ORDER = ("drone", "air", "bells", "pulse")

# Stable stream ids so adding a stem later cannot shift another stem's noise.
STEM_SEEDS = {"drone": 11, "air": 12, "bells": 13, "pulse": 14}
