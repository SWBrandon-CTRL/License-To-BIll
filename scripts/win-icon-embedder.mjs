import fs from 'node:fs';
import path from 'node:path';
import * as ResEdit from 'resedit';

const DEFAULT_ICON_GROUP_ID = 1;
const DEFAULT_ICON_LANG = 1033; // en-US

/**
 * Replaces or inserts multi-resolution icon resources in a Windows PE executable buffer.
 *
 * @param {Buffer | Uint8Array} exeBytes
 * @param {Buffer | Uint8Array} icoBytes
 * @returns {{ buffer: Buffer; iconCount: number; iconGroupIds: Array<string | number> }}
 */
export function embedIconInPeBuffer(exeBytes, icoBytes) {
  const iconFile = ResEdit.Data.IconFile.from(icoBytes);
  if (iconFile.icons.length === 0) {
    throw new Error('Icon file does not contain any valid icon frames.');
  }

  const exe = ResEdit.NtExecutable.from(exeBytes, { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);
  const existingGroups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);

  const iconItems = iconFile.icons.map((item) => item.data);
  const targets =
    existingGroups.length > 0
      ? existingGroups.map((group) => ({ id: group.id, lang: group.lang }))
      : [{ id: DEFAULT_ICON_GROUP_ID, lang: DEFAULT_ICON_LANG }];

  for (const target of targets) {
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(
      res.entries,
      target.id,
      target.lang,
      iconItems,
    );
  }

  res.outputResource(exe);
  const patchedBytes = Buffer.from(exe.generate());

  return {
    buffer: patchedBytes,
    iconCount: iconItems.length,
    iconGroupIds: targets.map((t) => t.id),
  };
}

/**
 * Patches a Windows `.exe` file on disk in place with all icon frames from an `.ico` file.
 * Writes via a sibling temp file and replaces the destination cleanly.
 *
 * @param {{ exePath: string; icoPath: string }} options
 * @returns {{ exePath: string; iconCount: number; iconGroupIds: Array<string | number> }}
 */
export function embedWindowsExecutableIcon(options) {
  const { exePath, icoPath } = options;

  if (!fs.existsSync(exePath)) {
    throw new Error(`Windows executable not found: ${exePath}`);
  }
  if (!fs.existsSync(icoPath)) {
    throw new Error(`Windows icon file not found: ${icoPath}`);
  }

  const exeBytes = fs.readFileSync(exePath);
  const icoBytes = fs.readFileSync(icoPath);
  const { buffer, iconCount, iconGroupIds } = embedIconInPeBuffer(exeBytes, icoBytes);

  const tmpPath = `${exePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, exePath);
  } catch (err) {
    if (fs.existsSync(tmpPath)) {
      fs.rmSync(tmpPath, { force: true });
    }
    throw err;
  }

  return {
    exePath: path.resolve(exePath),
    iconCount,
    iconGroupIds,
  };
}

/**
 * electron-builder `afterPack` hook implementation.
 * Embeds the multi-resolution Windows `.ico` into the packaged `.exe` only for `win32` builds,
 * skipping Linux/macOS targets cleanly.
 *
 * @param {{
 *   electronPlatformName: string;
 *   appOutDir: string;
 *   packager?: {
 *     projectDir?: string;
 *     appInfo?: { productFilename?: string };
 *     getIconPath?: () => Promise<string | null | undefined>;
 *   };
 * }} context
 * @returns {Promise<{ patched: boolean; exePath?: string; iconCount?: number; iconGroupIds?: Array<string | number> }>}
 */
export async function runAfterPack(context) {
  if (!context || context.electronPlatformName !== 'win32') {
    return { patched: false };
  }

  const productFilename = context.packager?.appInfo?.productFilename || 'License to Bill';
  const exePath = path.join(context.appOutDir, `${productFilename}.exe`);

  let icoPath = null;
  if (typeof context.packager?.getIconPath === 'function') {
    icoPath = (await context.packager.getIconPath()) || null;
  }
  if (!icoPath) {
    const projectDir = context.packager?.projectDir || process.cwd();
    icoPath = path.resolve(projectDir, 'build', 'icon.ico');
  }

  const result = embedWindowsExecutableIcon({ exePath, icoPath });
  console.log(
    `[afterPack] Embedded ${result.iconCount} icon frames from ${path.basename(icoPath)} into ${path.basename(result.exePath)} (groups: ${result.iconGroupIds.join(', ')})`,
  );

  return {
    patched: true,
    exePath: result.exePath,
    iconCount: result.iconCount,
    iconGroupIds: result.iconGroupIds,
  };
}
