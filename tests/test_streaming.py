"""A 10-minute render must fit in memory, not grow with the render length."""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class StreamingMemory(unittest.TestCase):
    def test_ten_minute_render_stays_bounded(self):
        tmp = Path(tempfile.mkdtemp(prefix="deathsaves-mem-"))
        try:
            out = tmp / "render"
            code = f"""
import json, resource, sys
from deathsaves.render import render_scene
render_scene('dungeon', 600.0, seed=11, out_dir={str(out)!r}, verbose=False)
rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
if sys.platform == 'darwin':
    rss_mb = rss / (1024 * 1024)
else:
    rss_mb = rss / 1024
print(json.dumps({{'rss_mb': rss_mb}}))
"""
            proc = subprocess.run(
                [sys.executable, "-c", code],
                cwd=str(ROOT),
                check=True,
                capture_output=True,
                text=True,
            )
            payload = json.loads(proc.stdout.strip().splitlines()[-1])
            # A full-length float64 stereo buffer alone would be ~423 MB for
            # 10 minutes.  The streaming path sits around 150-200 MB including
            # the numpy/scipy interpreter.
            self.assertLess(payload["rss_mb"], 400.0, payload)
            # And the output is really ten minutes long.
            import wave

            with wave.open(str(out / "mix.wav"), "rb") as fh:
                self.assertEqual(fh.getnframes(), 600 * 44100)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
