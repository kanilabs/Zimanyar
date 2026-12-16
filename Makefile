# Zimanyar make targets.
SHELL := bash
.SHELLFLAGS := -euo pipefail -c
.DEFAULT_GOAL := help

SHELL_SCRIPTS := $(shell git ls-files --cached --others --exclude-standard '*.sh')

.PHONY: help setup lint test coverage typecheck build format \
	biome check-dashes check-spelling check-i18n check-rules check-contrast check-tokens check-docs check-links shellcheck actionlint ruff knip check-imports licenses \
	attribution deps data bench lessons e2e extension-lint desktop-docker desktop-smoke cli cli-sea cli-deb cli-tarball cli-smoke ppa release release-sign screenshots check-i18n corpus rules check-rules skills tokens logo icons marketing brand check-brand

help:
	@echo "make setup         install Node and Python dependencies, the git hooks and the UI skills"
	@echo "make skills        install the shadcn and ui-ux-pro-max skills into .claude/skills/"
	@echo "make lint          every static check (Biome, types, dashes, spelling, shell, workflows, Python, knip)"
	@echo "make test          unit tests of every package"
	@echo "make coverage      unit tests with coverage thresholds"
	@echo "make build         build every package and app"
	@echo "make e2e           build the demos and the website and test them in a real browser"
	@echo "make extension-lint  check the Firefox build with Mozilla's linter"
	@echo "make desktop-docker  build and check the desktop packages in a container"
	@echo "make desktop-smoke   install the .deb in a clean container and start it"
	@echo "make cli           bundle the command line into apps/cli/dist/ (needs make data)"
	@echo "make cli-sea       the command line as one executable, with Node and the lexicons inside"
	@echo "make cli-deb       build the CLI .deb and run lintian on it, in a container"
	@echo "make cli-tarball   pack the executable, its man page and licences as a .tar.gz"
	@echo "make cli-smoke     install the CLI .deb in a clean container and run it"
	@echo "make ppa V=X.Y.Z SERIES=\"noble ...\" KEY=ID  source packages for the Launchpad PPA, from the release"
	@echo "make screenshots   regenerate assets/screenshots/; look at every changed image"
	@echo "make corpus        measure every rule on the gold corpus (needs make data)"
	@echo "make rules         compile the rules' metadata into the catalogue"
	@echo "make lessons       import the lessons from a zimankit checkout (ZIMANKIT_DIR)"
	@echo "make bench         hold the engine to its performance budgets (needs make data)"
	@echo "make data          fetch the pinned zimankit lexicon, verify it, export fixtures, compile the lexicons"
	@echo "make format        format code with Biome"
	@echo "make licenses      check that production dependencies are GPL-3.0 compatible"
	@echo "make attribution   check authors and attribution of the commits on this branch"
	@echo "make release V=X.Y.Z  cut release/X.Y.Z from develop: versions, changelog, images, tests (RELEASING.md)"
	@echo "make release-sign V=X.Y.Z  check the draft release, sign SHA256SUMS and publish it"
	@echo "make deps         dependency report: outdated, audit (never changes anything)"
	@echo "make logo          write the logo SVG variants (assets/brand/)"
	@echo "make icons         logo + every icon size (assets/icons/), needs inkscape and ImageMagick"
	@echo "make marketing     banner, store tiles, store screenshots, ads (assets/marketing/), needs Chrome"
	@echo "make brand         icons + marketing"
	@echo "make tokens        write packages/config/tokens.css from the design tokens"
	@echo "make check-brand   render icons and marketing, and compare them with the committed images"

setup:
	pnpm install --frozen-lockfile
	uv sync --frozen
	pnpm exec lefthook install
	$(MAKE) skills

# Third-party Claude Code skills used for UI work. They are git-ignored; skills-lock.json
# records their hashes, so an upstream change shows up as a diff after this target.
SKILLS := DO_NOT_TRACK=1 DISABLE_TELEMETRY=1 pnpm dlx skills@1.7.4 add -a claude-code -y --copy
skills:
	$(SKILLS) shadcn/ui -s shadcn
	$(SKILLS) nextlevelbuilder/ui-ux-pro-max-skill -s ui-ux-pro-max

lint: biome typecheck check-dashes check-spelling check-contrast check-tokens check-rules check-i18n shellcheck actionlint ruff knip check-imports check-docs

test:
	pnpm exec turbo run test

coverage:
	pnpm exec turbo run test:coverage

typecheck:
	pnpm exec turbo run typecheck

build:
	pnpm exec turbo run build

data:
	uv run --frozen scripts/data/fetch_bundle.py
	uv run --frozen scripts/data/export_lexicon.py
	uv run --frozen scripts/data/export_core_tables.py
	uv run --frozen scripts/data/export_fixtures.py
	pnpm --filter @zimanyar/data build

format:
	pnpm exec biome format --write .

biome:
	pnpm exec biome check .

e2e:
	pnpm --filter @zimanyar/ui --filter @zimanyar/editor demo:build
	pnpm --filter @zimanyar/web build
	pnpm --filter @zimanyar/extension build:e2e
	pnpm --filter @zimanyar/desktop build:web
	pnpm exec playwright test

screenshots:
	pnpm --filter @zimanyar/ui --filter @zimanyar/editor demo:build
	pnpm --filter @zimanyar/web build
	pnpm --filter @zimanyar/extension build:e2e
	pnpm --filter @zimanyar/desktop build:web
	pnpm --filter zimanyar build
	UPDATE_SCREENSHOTS=1 pnpm exec playwright test scripts/screenshots/

# Mozilla's linter on the Firefox build. Run in isolation: it brings packages with advisories that have no fix.
extension-lint:
	pnpm --filter @zimanyar/extension build
	pnpm dlx addons-linter@10.14.0 --self-hosted --output json apps/extension/.output/firefox-mv3 > apps/extension/.output/lint.json || true
	pnpm exec tsx scripts/checks/check-extension-lint.ts apps/extension/.output/lint.json apps/extension/.output/firefox-mv3

# Build the desktop packages and check them, in a container, with nothing installed on your own system.
desktop-docker:
	packaging/linux/in-docker.sh bash -c 'pnpm --filter @zimanyar/desktop exec tauri build --bundles deb,rpm --ci && mkdir -p apps/desktop/.output && cp -f /cache/target/release/bundle/deb/*.deb /cache/target/release/bundle/rpm/*.rpm apps/desktop/.output/ && packaging/linux/check-package.sh apps/desktop/.output/*.deb'

# Install the .deb in a clean container and start it on a virtual screen.
desktop-smoke:
	docker run --rm -v "$$PWD:/repo" -w /repo ubuntu:24.04 bash -c 'apt-get update -qq && apt-get install -y -qq --no-install-recommends ./apps/desktop/.output/*.deb xvfb xauth dbus-x11 xdotool xclip imagemagick > /dev/null && mkdir -p apps/desktop/.output && packaging/linux/smoke-test.sh apps/desktop/.output/smoke.png; status=$$?; chown -R $(shell id -u):$(shell id -g) apps/desktop/.output; exit $$status'

cli:
	pnpm --filter zimanyar build

cli-sea: cli
	pnpm --filter zimanyar exec tsx scripts/sea.ts

# Build the .deb in the build image, which has debhelper and lintian, with nothing installed on your own system.
cli-deb:
	packaging/linux/in-docker.sh bash -c 'make cli-sea && packaging/cli/build-deb.sh'

cli-tarball: cli-sea
	packaging/cli/tarball.sh

# Install the CLI .deb in a clean container and run user story 6 against it.
cli-smoke:
	docker run --rm -v "$$PWD:/repo:ro" -w /repo debian:13 bash -c 'apt-get update -qq && apt-get install -y -qq --no-install-recommends ./apps/cli/.output/zimanyar-cli_*.deb > /dev/null && packaging/cli/smoke-test.sh'

# Source packages for the Launchpad PPA, built from the files of the GitHub release (see RELEASING.md).
ppa:
	KEY="$(KEY)" packaging/ppa/build-source.sh "$(V)" $(SERIES)

check-i18n:
	pnpm exec tsx scripts/checks/check-i18n.ts

corpus:
	pnpm exec tsx scripts/corpus/report.ts

rules:
	pnpm exec tsx scripts/content/generate-rule-catalogue.ts

lessons:
	pnpm exec tsx scripts/content/import-zimankit-tutorials.ts

check-rules:
	pnpm exec tsx scripts/content/generate-rule-catalogue.ts --check

bench:
	pnpm --filter @zimanyar/core bench

check-dashes:
	scripts/checks/check-dashes.sh

check-spelling:
	pnpm exec tsx scripts/checks/check-kurdish-spelling.ts

# Wording, versions, links and counts in the docs and on the website that a release has left behind.
check-docs:
	pnpm exec tsx scripts/checks/check-docs.ts

# The same files' web addresses. Uses the network, so it is a release step and not part of make lint.
check-links:
	pnpm exec tsx scripts/checks/check-docs.ts --online

check-contrast:
	pnpm exec tsx scripts/checks/check-contrast.ts

check-tokens:
	pnpm exec tsx scripts/brand/make-tokens.ts --check

shellcheck:
	uv run --frozen shellcheck $(SHELL_SCRIPTS)

actionlint:
	uv run --frozen actionlint

ruff:
	uv run --frozen ruff check .
	uv run --frozen ruff format --check .

knip:
	pnpm exec knip

check-imports:
	pnpm exec tsx scripts/checks/check-imports.ts

licenses:
	pnpm exec tsx scripts/checks/check-licenses.ts

attribution:
	scripts/release/verify-contributors.sh "$$(git merge-base origin/develop HEAD)..HEAD"

release:
	scripts/release/release.sh "$(V)" "$(NOTE)"

release-sign:
	scripts/release/sign-release.sh "$(V)"

deps:
	-pnpm outdated --recursive
	-pnpm audit --audit-level=high
	-uv lock --upgrade --dry-run

logo:
	node scripts/brand/make-logo.mjs

icons:
	scripts/brand/render-icons.sh

marketing:
	scripts/marketing/render.sh

brand: icons marketing

tokens:
	pnpm exec tsx scripts/brand/make-tokens.ts

check-brand: brand
	scripts/brand/compare-renders.sh
