---
name: zimanyar-release
description: Cut a Zimanyar release with git flow (release/X.Y.Z from develop into main), version bump across every manifest, changelog with git-cliff, screenshots, tag and artefact checklist, with the attribution check. Use when preparing, tagging or verifying a release or hotfix.
---

# Releasing Zimanyar

## Preconditions

- On `develop`, clean tree, `make lint` and `make test` green, CI green on `develop`.
- `make attribution` passes; no AI or bot attribution anywhere in the release range.

## Procedure

1. `git switch -c release/X.Y.Z develop`.
2. Bump the shared version everywhere: every `package.json`, the WXT manifest, `tauri.conf.json`,
   `debian/changelog`, `pyproject.toml`, the AppStream release list
   (`make release V=X.Y.Z` does this with `scripts/release/bump-version.ts`; see `RELEASING.md`). The data version is separate.
3. `scripts/release/changelog.sh X.Y.Z` adds the new section and leaves the older ones as edited;
   read it and fix wording by hand if needed. Never regenerate the whole file.
4. `make screenshots marketing`; look at every changed image.
   Then go through "Docs and links" in `RELEASING.md`: `make check-links`, and every changelog entry
   against the README, `docs/dev/`, the website's guides, pages and strings, and the store text.
5. Full test suite; commit `chore(release): X.Y.Z` with the maintainer's identity only.
6. Push the branch, open a pull request into `main`, merge only when every check is green.
7. Tag `vX.Y.Z` on `main` (annotated, signed by the maintainer), push the tag. The release
   workflow builds the artefacts into a draft release.
8. `make release-sign V=X.Y.Z`: checks the assets, signs `SHA256SUMS` and publishes the draft.
9. Merge `main` back into `develop` through a pull request from `main` (`develop` is protected),
   using a **merge commit** (`gh pr merge --merge`), never a rebase or a squash: those copy the
   release commits under new hashes, and the next version bump then conflicts with `main`.
10. Do the "After publishing" part of "Docs and links" and report what could not be checked.

## Artefact checklist

- Extensions: Chrome zip, Firefox xpi and source zip, Safari Xcode zip.
- Desktop: `.deb`, `.rpm`, AppImage.
- CLI: `.deb`, linux-x64 tarball, npm tarball.
- Data tarball, `sbom.cdx.json`, `SHA256SUMS`, `SHA256SUMS.sig`, provenance attestations.
- Release notes are the version's CHANGELOG section.

## Never

- Never commit to `main` directly, force-push `main` or `develop`, or merge on a red check.
- Never add `Co-Authored-By:` trailers or "Generated with" lines.
- Never document store accounts, signing keys or secrets in the repository; they live in `private/`.
