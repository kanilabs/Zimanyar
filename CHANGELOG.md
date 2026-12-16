# Changelog

All notable changes to Zimanyar are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [1.4.1] - 2026-12-16

### Fixed

- **deps:** Update semver to 7.8.6 for GHSA-rfgr-cjwv-66j6
- **checks:** Match the old project address without naming a host

### Documentation

- Bring the README, website and guides up to date and keep them so

## [1.4.0] - 2026-12-14

### Added

- **core:** Port the zimankit 0.7.1 engine changes: Sorani existential person forms (نیم, نیت, نین, هەیت, هەین, هەن) are analysed as verbs when they stand alone, Kurmanji IPA reads the dotted letters ṛ ḷ ṭ ṣ ẓ, and language detection returns "undetermined" for scholarly transcription and knows more Zazaki words
- **data:** Update the lexicon to zimankit 0.7.1 (data 2026.12.2), with the new Sorani verbs سەرکەوتن and هەڵکەوتن
- **web:** Add Kurdish varieties and Sorani verb pages with the maps and figures of The Oxford Handbook of Kurdish Linguistics
- **content:** Add lesson supplements for the zimankit 0.7.1 changes, and give verbs new in a zimankit release their meaning in the title

### Documentation

- **content:** Import the zimankit 0.7.1 tutorials
- Add contribution rules for figures and lesson supplements

## [1.3.0] - 2026-12-13

### Added

- **core:** Port the zimankit 0.7.0 engine changes
- **rules:** Flag the agent clitic on a present perfect after its object

### Documentation

- **content:** Import the zimankit 0.7.0 tutorials

## [1.2.1] - 2026-12-13

### Fixed

- **deps:** Update minimatch, css-what and Rust crates with open advisories

## [1.2.0] - 2026-11-21

### Added

- **core:** Follow zimankit 0.5.0

### Fixed

- **release:** Wrap the 1.2.0 Debian changelog line for lintian
- **release:** Wrap the 1.2.0 desktop changelog line for lintian

## [1.1.1] - 2026-11-16

### Fixed

- **release:** Name the repository when publishing from the download folder
- **deps:** Update astro to 7.4.7 for two advisories

### Documentation

- Point links to the kanilabs organization

## [1.1.0] - 2026-11-10

### Added

- **web:** Bring back the API reference for core and checker
- **editor:** Add the Sorani mark helper and show the pronunciation of suggestions
- **core:** Follow zimankit 0.4.0

### Fixed

- **release:** Sign with older gh, and merge main back through a pull request

### Changed

- **core:** Test cheap conditions first in the Sorani verb fallback

## [1.0.0] - 2026-11-07

### Added

- **brand:** Add logo, icons, marketing templates and the story
- **brand:** Add design tokens, contrast checks and render checks
- **data:** Compile the zimankit lexicon and export parity fixtures
- **core:** Port zimankit's shared text, language and phonology modules
- **core:** Port Sorani orthography, phonology, verbs and morphology
- **core:** Port Kurmanji orthography, phonology, verbs, morphology and ergativity
- **core:** Add spelling suggestions, completion and the compiled lexicon adapter
- **checker:** Add the document model, rule runner, incremental cache and worker
- **rules:** Add the Sorani rules and a draft gold corpus
- **rules:** Add the Kurmanji rules, including split ergativity
- **ui:** Add interface strings, the finding card and browser tests
- **checker:** Fetch spelling suggestions on demand, and add a worker client
- **editor:** Add underlines, the finding card and autocomplete on any text field
- **editor:** Let a findings panel reveal and ignore a finding
- **content:** Import the courses, with tables rendered from the engine
- **web:** Add the website, with the checker, courses, rules and docs
- **settings:** Add one settings schema, and share the checker panel
- **core:** Follow zimankit 0.3.1, with Sorani corrected against the written standard
- **extension:** Add the browser extension for Chrome and Firefox
- **desktop:** Add the Linux desktop app, with packages
- **cli:** Add the zimanyar command line
- **cli:** Add the zimanyar-lsp language server
- **practice:** Add drills, spaced repetition and the mistake history
- **editor:** Tell the caller about findings fixed and dismissed
- **app:** Add the Practice tab with reviews and lessons for frequent mistakes
- **brand:** Frame real app screenshots in the store screenshots
- **release:** Add the version bump, release notes, cut and sign scripts

### Fixed

- **brand:** Tighten the render tolerance to what CI measures
- **core:** Make the normalisers idempotent, as the plan requires
- **editor:** Tighten the stylesheet pattern and give the repository scan more time
- **rules:** Check Kurmanji typed on a Turkish keyboard, and accept glides without a lexicon
- **web:** Answer the security checks, and leave the API reference for now
- **extension:** Prepare before testing on a clean checkout, and drop eslint from wxt
- **desktop:** Record advisories with no fix, and find React by what a file holds
- **practice:** Strip final punctuation in linear time
- **release:** Collect the CLI packages outside .output and pack only built data
- **release:** Pack the npm tarball next to the other CLI packages
- **ci:** Keep the npm tarball with the CLI packages

### Changed

- **app:** Share the full app between the extension and the desktop

### Documentation

- Add assistant rules and repository hygiene
- Add contributing and security policies, developer docs and templates
- **desktop:** Record the distributions the packages ran on
- Show real screenshots, the current status and a working CLI example in the README

