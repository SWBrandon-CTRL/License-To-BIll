'use strict';

/**
 * electron-builder `afterPack` hook (CommonJS entry point).
 * 1. Embeds the multi-resolution Windows `.ico` via pure-JS `resedit` on Windows builds.
 * 2. Flips hardened `@electron/fuses` on the packaged Electron binary for all targets.
 */
async function afterPack(context) {
  const { runAfterPack } = await import('./win-icon-embedder.mjs');
  const { applyElectronFuses } = await import('./electron-fuses.mjs');

  const iconResult = await runAfterPack(context);
  const fuseResult = await applyElectronFuses(context);

  return {
    ...iconResult,
    fusesApplied: true,
    fuseBinaryPath: fuseResult.binaryPath,
  };
}

module.exports = afterPack;
