# Licensing

DeathSaves.rip uses a split license: the source is MIT, the rendered audio is
CC0. This keeps the code easy to reuse and the music free of attribution
friction for DMs and streamers.

| Material | License | File |
|---|---|---|
| Python package, CLI, tests, build scripts | MIT | `LICENSE` |
| Site HTML, CSS, JavaScript | MIT | `LICENSE` |
| Documentation and README | MIT | `LICENSE` |
| Demo MP3s, mixes, stems, stingers, generated audio | CC0 1.0 Universal | `LICENSE-AUDIO` |

## Source code — MIT

You can use, copy, modify, merge, publish, distribute, sublicense, and sell
copies of the code, provided the MIT copyright and permission notice is
included in copies or substantial portions. There is no warranty.

## Rendered audio — CC0 1.0 Universal

All audio produced by the project's own render path is dedicated to the public
domain under CC0 1.0 Universal. This includes:

- `deathsaves_dungeon_loop.mp3` and `sketch.mp3`;
- every mix, stem, and stinger written by `dungeon_ambience.py`, the
  `deathsaves` package, or `scripts/build_site_audio.sh`;
- audio you generate with the engine, to the extent the project maintainers
  hold rights in that output.

You can copy, modify, distribute, perform, and monetize it without permission
or attribution. CC0 does not waive trademark or patent rights, and it does not
grant rights in third-party material.

## Dependencies and trademarks

The project does not vendor its dependencies. `numpy` and `scipy` are
BSD-3-Clause; Python is PSF-licensed; `ffmpeg` is an external tool (LGPL/GPL
depending on the build) invoked only for MP3 transcoding. The MIT license here
covers this project's code, not those dependencies.

The **DeathSaves.rip** name and wordmark are not licensed as trademarks. The
MIT license covers the code and documentation; it does not grant permission to
use the name in a way that implies endorsement.

The audio is synthesized from oscillators and noise. There are no sample
libraries, ML models, or third-party recordings in the signal path.

## Why the split

MIT is the least surprising license for the Python and web code. CC0 is the
least surprising license for tabletop music: a DM can drop a track into a
stream, a VTT, or a monetized video without keeping an attribution file or
worrying about a Content ID claim. The engine's synthesis path is original, so
the project can make that dedication cleanly.
