PY ?= .venv/bin/python
export PY

.PHONY: venv test test-api test-loot test-budget test-notebook test-conductor test-palette test-share test-sync test-js audio site toolkit-data loot-data blog blog-install html dist deploy demo clean smoke smoke-setup smoke-safari

venv:
	python3 -m venv .venv
	.venv/bin/python -m pip install -r requirements.txt

test:
	$(PY) -m unittest discover -v

# saved-encounter routes + browser module, offline against in-memory SQLite
test-api:
	node --test tests/test_encounters_api.mjs

test-loot:
	node --test tests/test_loot.mjs

test-budget:
	node --test tests/test_xp_budget.mjs

test-notebook:
	node --test tests/test_notebook.mjs tests/test_campaign_state.mjs tests/test_notebook_generators.mjs tests/test_markdown_import.mjs

test-conductor:
	node --test tests/test_table_events.mjs tests/test_table_display.mjs tests/test_table_mood.mjs

test-palette:
	node --test tests/test_palette.mjs

test-share:
	node --test tests/test_share_api.mjs tests/test_share_payload.mjs

test-sync:
	node --test tests/test_sync_api.mjs

test-js: test-api test-loot test-budget test-notebook test-conductor test-palette test-share test-sync

# 60 s mixes + stingers, MP3 for the web player
audio:
	$(PY) dungeon_ambience.py --all --length 60 --stingers --mp3 --out site/audio --quiet

# web audio + 30 s dungeon stems for the crossfader
site:
	./scripts/build_site_audio.sh

# static SRD snapshot for the toolkit (SRD 5.2 + 5.1, CC-BY-4.0)
toolkit-data:
	python3 scripts/sync_open5e.py

# house loot table + compact magic-item index for the builder and runner
loot-data: toolkit-data
	python3 scripts/build_loot.py

# Astro blog (see BLOG-PLAN.md). `make dist` includes it; run
# `make blog-install` once, and again whenever package-lock.json changes.
blog-install:
	cd blog && npm ci

blog:
	@test -d blog/node_modules || { echo "Run 'make blog-install' first."; exit 1; }
	cd blog && npm run build

# inline the shared header/footer partials into dist/
html:
	python3 scripts/build_site.py

# full static build: audio + SRD data + blog + assembled pages
dist: site loot-data blog html
	@echo "Built dist/"

# manual fallback: run `npx wrangler login` once, then `make deploy`
deploy: dist
	npx wrangler pages deploy dist --branch=main

# refresh the historical demo file with the current dungeon scene
demo:
	$(PY) dungeon_ambience.py --scene dungeon --length 58 --mp3 --out renders --quiet
	cp renders/dungeon/mix.mp3 deathsaves_dungeon_loop.mp3

# browser smoke test: player Web Audio graph + same-document navigation.
# Needs a built dist/ (make dist). One-time: make smoke-setup.
smoke:
	@test -f dist/index.html || { echo "No dist/ yet — run make dist first."; exit 1; }
	node tests/browser/run.mjs --engines=chromium,webkit,firefox

# same suite against the real Safari app; see tests/browser/README.md
smoke-safari:
	@test -f dist/index.html || { echo "No dist/ yet — run make dist first."; exit 1; }
	node tests/browser/run.mjs --engines=safari $(if $(RESTART_SAFARI),--restart-safari)

smoke-setup:
	cd tests/browser && npm install && npx playwright install chromium webkit firefox

clean:
	rm -rf renders site/audio site/data/open5e dist
