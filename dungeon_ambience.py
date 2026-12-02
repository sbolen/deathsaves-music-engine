#!/usr/bin/env python3
"""Dungeon ambience generator — the original entry point, now a thin CLI shim.

The engine grew into the ``deathsaves`` package (scenes, streaming renderer,
stem export, stinger library).  This file stays because ``python3
dungeon_ambience.py`` is the documented command.  It renders the dungeon scene
at 58 s with the original seed unless you pass arguments.

Examples:
    python3 dungeon_ambience.py
    python3 dungeon_ambience.py --scene all --length 10m --out renders
    python3 dungeon_ambience.py --scene combat --length 2h --mp3
    python3 dungeon_ambience.py --all --length 60
    python3 dungeon_ambience.py --list
"""
from deathsaves.cli import main

if __name__ == "__main__":
    raise SystemExit(main())
