import fs from 'node:fs';
import path from 'node:path';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';

/**
 * Build the hardened Electron V1 fuse configuration for the target platform.
 *
 * - Disables ELECTRON_RUN_AS_NODE, NODE_OPTIONS, and --inspect CLI debugging.
 * - Forces Electron to load application code strictly from app.asar.
 * - Enables cookie encryption and keeps WasmTrapHandlers + file:// module support intact.
 * - Enables embedded ASAR integrity validation only on macOS (where electron-builder writes
 *   ElectronAsarIntegrity into Info.plist; enabling it without an embedded Windows PE
 *   integrity resource would prevent launch on Windows).
 *
 * @param {string} platform
 */
export function buildElectronFuseConfig(platform) {
  return {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: platform === 'darwin',
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: platform === 'darwin',
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: true,
    [FuseV1Options.WasmTrapHandlers]: true,
  };
}

/**
 * Resolve the packaged Electron executable path from an electron-builder `afterPack` context.
 *
 * @param {{
 *   electronPlatformName: string;
 *   appOutDir: string;
 *   packager?: {
 *     executableName?: string;
 *     platformSpecificBuildOptions?: { executableName?: string };
 *     appInfo?: { productFilename?: string; productName?: string };
 *   };
 * }} context
 * @returns {string}
 */
export function resolvePackagedElectronPath(context) {
  const platform = context?.electronPlatformName;
  const appOutDir = context?.appOutDir;
  if (!platform || !appOutDir) {
    throw new Error('Invalid afterPack context: missing electronPlatformName or appOutDir.');
  }

  const productFilename =
    context.packager?.appInfo?.productFilename ||
    context.packager?.appInfo?.productName ||
    'License to Bill';

  if (platform === 'win32') {
    return path.join(appOutDir, `${productFilename}.exe`);
  }

  if (platform === 'darwin') {
    return path.join(appOutDir, `${productFilename}.app`);
  }

  const executableName =
    context.packager?.executableName ||
    context.packager?.platformSpecificBuildOptions?.executableName ||
    'license-to-bill';
  return path.join(appOutDir, executableName);
}

/**
 * Flip hardened Electron Fuses on the packaged application binary.
 *
 * @param {{
 *   electronPlatformName: string;
 *   appOutDir: string;
 *   packager?: {
 *     executableName?: string;
 *     platformSpecificBuildOptions?: { executableName?: string };
 *     appInfo?: { productFilename?: string; productName?: string };
 *   };
 * }} context
 * @returns {Promise<{ binaryPath: string; platform: string; config: ReturnType<typeof buildElectronFuseConfig> }>}
 */
export async function applyElectronFuses(context) {
  const binaryPath = resolvePackagedElectronPath(context);
  if (!fs.existsSync(binaryPath)) {
    throw new Error(`Packaged Electron binary not found for fuse flipping: ${binaryPath}`);
  }

  const config = buildElectronFuseConfig(context.electronPlatformName);
  await flipFuses(binaryPath, config);

  console.log(
    `[afterPack] Applied hardened Electron fuses to ${path.basename(binaryPath)} (${context.electronPlatformName})`,
  );

  return {
    binaryPath: path.resolve(binaryPath),
    platform: context.electronPlatformName,
    config,
  };
}
