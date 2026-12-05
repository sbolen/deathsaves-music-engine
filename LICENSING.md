# Licensing

DeathSaves.rip uses a split license: the source is MIT, the rendered audio is
CC0. This keeps the code easy to reuse and the music free of attribution
friction for DMs and streamers.

| Material | License | File |
|---|---|---|
| Python package, CLI, tests, build scripts | MIT | `LICENSE` |
| Site HTML, CSS, JavaScript, and artwork (`site/images/`) | MIT | `LICENSE` |
| Documentation and README | MIT | `LICENSE` |
| Demo MP3s, mixes, stems, stingers, generated audio | CC0 1.0 Universal | `LICENSE-AUDIO` |
| Sorts Mill Goudy typeface (`site/fonts/`) | SIL Open Font License 1.1 | `site/fonts/OFL.txt` |
| Uncut Sans typeface (`site/fonts/`) | SIL Open Font License 1.1 | `site/fonts/OFL-UncutSans.txt` |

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

## Typefaces — SIL Open Font License 1.1

The site ships two OFL typefaces:

- **Sorts Mill Goudy** by Barry Schwartz, from
  [theleagueof/sorts-mill-goudy](https://github.com/theleagueof/sorts-mill-goudy),
  is the serif face. The WOFF2 files in `site/fonts/` are unmodified
  conversions of the upstream TTFs; the full license is at
  `site/fonts/OFL.txt`.
- **Uncut Sans** by Kasper Nordkvist, from
  [kaspernordkvist/uncut_sans](https://github.com/kaspernordkvist/uncut_sans),
  is the body/UI face. The site uses the upstream variable WOFF2 and regular
  italic WOFF2; the full license is at `site/fonts/OFL-UncutSans.txt`.

Both fonts are licensed separately from the rest of the project: you may
bundle and embed them with this site, but you may not sell them on their own,
and any derivative font must not use their reserved names.

## Dependencies and trademarks

The project does not vendor its runtime dependencies. `numpy` and `scipy` are
BSD-3-Clause; Python is PSF-licensed; `ffmpeg` is an external tool (LGPL/GPL
depending on the build) invoked only for MP3 transcoding. The MIT license here
covers this project's code, not those dependencies. The vendored assets are the
Sorts Mill Goudy and Uncut Sans typefaces, under the OFL above.

The **DeathSaves.rip** name and wordmark are not licensed as trademarks. The
MIT license covers the code and documentation; it does not grant permission to
use the name in a way that implies endorsement.

The audio is synthesized from oscillators and noise. There are no sample
libraries, ML models, or third-party recordings in the signal path.

The alignment themes use color values from [OpenColor](https://yeun.github.io/open-color/)
by Daniel Eden, which is MIT licensed. Only palette values are used; no
OpenColor code is bundled.

The YouTube icon in the footer is from [Simple Icons](https://simpleicons.org/),
released under CC0 1.0. YouTube is a trademark of Google LLC; the mark is used
only to link to the project's channel.

## Why the split

MIT is the least surprising license for the Python and web code. CC0 is the
least surprising license for tabletop music: a DM can drop a track into a
stream, a VTT, or a monetized video without keeping an attribution file or
worrying about a Content ID claim. The engine's synthesis path is original, so
the project can make that dedication cleanly.
