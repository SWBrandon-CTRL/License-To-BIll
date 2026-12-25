---
status: accepted
---

# Pure-Node `.deb` Packaging on Windows

Linux/Chromebook `.deb` installers (`amd64` and `arm64`) are assembled directly on Windows by running `electron-builder --linux dir` (which fetches official prebuilt Linux Electron binaries and packs `app.asar`) followed by a zero-dependency Node.js packager script (`scripts/build-deb.mjs`) that writes the Debian `ar` archive (`debian-binary`, `control.tar.gz`, and `data.tar.gz` with POSIX permissions, `chrome-sandbox` setuid `postinst`, desktop entry, and hicolor icons). We chose this over `electron-builder`'s built-in `deb` target because `fpm` does not run natively on Windows, and the development machine has no WSL, Docker, or cloud CI requirement.

## Considered Options

- **Pure-Node `.deb` packager wrapping `electron-builder --linux dir` (chosen)**: Single-command local builds (`npm run package:all`) for Windows `.exe` plus Linux `amd64`/`arm64` `.deb` on Windows with zero external runtimes.
- **WSL or Docker Linux build environment**: Uses upstream `electron-builder --linux deb` (`fpm`), but requires installing and maintaining a Linux subsystem or container runtime on the Windows workstation.
- **GitHub Actions CI**: Builds natively on Windows and Ubuntu runners, but requires hosting the repository on GitHub and waiting on remote CI for local releases.

## Consequences

- Relies on the app having **zero native C++ Node addons** (database uses `sql.js` WebAssembly and PDFs use pure-JS `pdf-lib`). If a native Linux `.node` addon is ever added, building `.deb` packages will require a Linux build environment (WSL, Docker, or CI) to compile it for `amd64`/`arm64`.
