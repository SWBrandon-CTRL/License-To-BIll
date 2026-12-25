---
status: accepted
---

# Pure-JS Windows Executable Icon Embedding via `resedit`

Windows packaging keeps `build.win.signAndEditExecutable` set to `false` in `package.json` and embeds the multi-resolution fountain-pen nib icon (`build/icon.ico`) into the packaged Windows `.exe` via a pure-JavaScript `electron-builder` `afterPack` hook (`scripts/after-pack.cjs` delegating to `scripts/win-icon-embedder.mjs`) backed by `resedit`. We chose this so the packaged executable, desktop shortcut, Start Menu shortcut, and Windows taskbar all display the in-app logo without triggering `electron-builder`'s `winCodeSign` symlink extraction failures on Windows workstations that do not have Developer Mode enabled, and without adding any native C++ Node addons.

## Considered Options

- **Pure-JS `resedit` in an `afterPack` hook with `signAndEditExecutable: false` (chosen)**: Patches `RT_GROUP_ICON` and `RT_ICON` PE resources directly in Node.js before NSIS installer assembly, runs without Administrator privileges or Windows Developer Mode, and preserves ADR 0003's zero-native-addon invariant.
- **Re-enabling `build.win.signAndEditExecutable: true` (`winCodeSign` / `rcedit`)**: Uses `electron-builder`'s built-in resource editor, but downloads and extracts the `winCodeSign` archive containing POSIX symlinks, which fails on standard Windows machines without Developer Mode or elevated privileges.
- **Bundling a native `rcedit` executable or C++ Node addon**: Avoids `winCodeSign` symlinks, but introduces platform-specific binary dependencies or native compilation toolchains that conflict with ADR 0003's pure-JS packaging model.

## Consequences

- `resedit` parses the packaged Electron binary with `{ ignoreCert: true }` and emits an unsigned PE executable containing all multi-resolution icon frames from `build/icon.ico`; this matches our existing decision not to purchase an Authenticode signing certificate.
- `electron-builder` invokes `afterPack` for every platform target, so `runAfterPack` must continue guarding on `context.electronPlatformName === 'win32'` and skipping Linux `amd64`/`arm64` staging directories untouched.
- Because `signAndEditExecutable` stays disabled, `electron-builder` does not run `rcedit` for PE `VersionInfo` strings; if custom Windows File Properties metadata is ever needed later, it can be added directly inside `scripts/win-icon-embedder.mjs` using `resedit`'s `VersionInfo` API.
