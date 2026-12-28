---
name: ship-update
description: >-
  Ship License to Bill changes to GitHub: run the verification gate and push
  commits or open a PR, or bump the version and push a vX.Y.Z tag to trigger
  automated Windows and Linux installer builds on GitHub Releases. Use when the
  user asks to ship, publish, push updates, or cut a new release.
---

# Ship Update to GitHub

Choose the branch that matches the user's request: **Push Update** for regular code changes, or **Cut Release** when publishing a new versioned installer build.

## Pre-Flight Check (Both Branches)

1. Run `git status` and inspect `git diff --stat`.
2. Confirm every modified or untracked file belongs in version control (exclude backups, local databases, `.scratch/`, `release/`, and untracked notes).
3. **Done when:** the exact set of files to ship is verified and the target branch (`main` or feature branch) is known.

## Branch 1: Push Update (Commit & Push / PR)

1. Run the full verification gate:
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   Fix every failure before continuing.
2. Stage the intended files explicitly by path and commit with a concise, descriptive message.
3. Push to `origin`:
   - On `main`: `git push origin main` (triggers `.github/workflows/ci.yml`).
   - On a feature branch (or when a PR was requested): `git push -u origin <branch>` and open a pull request with `gh pr create` if `gh` is available, or provide the GitHub compare URL.
4. **Done when:** `git status` is clean, the remote branch is up to date, and you report the commit hash and CI URL (`https://github.com/SWBrandon-CTRL/License-To-BIll/actions`).

## Branch 2: Cut Release (Version Bump + GitHub Release Pipeline)

1. Confirm the target semver (`X.Y.Z`)—ask the user if not specified (`patch`, `minor`, or `major` from `package.json`).
2. Bump the version in `package.json` and `package-lock.json`:
   `npm version <X.Y.Z> --no-git-tag-version`
3. Update the versioned installer filenames in `README.md` (`License-to-Bill-Setup-<X.Y.Z>.exe`, `license-to-bill_<X.Y.Z>_amd64.deb`, `license-to-bill_<X.Y.Z>_arm64.deb`) so docs stay in sync with the release assets.
4. Run the full verification gate:
   - `npm run typecheck`
   - `npm test`
   - `npm run build`
   All three must exit `0` after the version bump.
5. Stage the release changes explicitly and commit:
   `git commit -m "release: License to Bill v<X.Y.Z>"`
6. Create an annotated tag matching `package.json` exactly (`release.yml` enforces this match):
   `git tag -a v<X.Y.Z> -m "License to Bill v<X.Y.Z>"`
7. Push the commit and tag to GitHub:
   - `git push origin main`
   - `git push origin v<X.Y.Z>`
8. **Done when:** both `main` and `v<X.Y.Z>` are pushed to `origin`, triggering `.github/workflows/release.yml` to build Windows (`.exe`), Linux/Chromebook (`.deb`), and `SHA256SUMS.txt` on GitHub Releases. Report the commit hash, tag, Actions URL (`https://github.com/SWBrandon-CTRL/License-To-BIll/actions`), and Releases URL (`https://github.com/SWBrandon-CTRL/License-To-BIll/releases/tag/v<X.Y.Z>`).
