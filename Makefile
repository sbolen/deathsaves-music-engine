PY ?= .venv/bin/python
export PY

.PHONY: venv test audio site deploy demo clean

venv:
	python3 -m venv .venv
	.venv/bin/python -m pip install -r requirements.txt

test:
	$(PY) -m unittest discover -v

# 60 s mixes + stingers, MP3 for the web player
audio:
	$(PY) dungeon_ambience.py --all --length 60 --stingers --mp3 --out site/audio --quiet

# web audio + 30 s dungeon stems for the crossfader
site:
	./scripts/build_site_audio.sh

# manual fallback: run `npx wrangler login` once, then `make deploy`
deploy: site
	npx wrangler pages deploy site --branch=main

# refresh the historical demo file with the current dungeon scene
demo:
	$(PY) dungeon_ambience.py --scene dungeon --length 58 --mp3 --out renders --quiet
	cp renders/dungeon/mix.mp3 deathsaves_dungeon_loop.mp3

clean:
	rm -rf renders site/audio
