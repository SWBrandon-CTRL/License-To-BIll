import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import * as ResEdit from 'resedit';
import { describe, expect, it } from 'vitest';
import {
  embedIconInPeBuffer,
  embedWindowsExecutableIcon,
  runAfterPack,
} from '../scripts/win-icon-embedder.mjs';

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const ICON_ICO_PATH = path.join(REPO_ROOT, 'build', 'icon.ico');
const REAL_PE_FIXTURE_PATH = require.resolve('electron-winstaller/vendor/rcedit.exe');
const ELECTRON_FUSE_SENTINEL = 'dL7pKGdnNz796PbbjQWNKmHXBZaB9tsX';

function createDefaultElectronFuseWire(): Buffer {
  // Mirrors Electron's default V1 fuse wire: SENTINEL + version (1) + length (9) + 9 fuse states
  return Buffer.concat([
    Buffer.from(ELECTRON_FUSE_SENTINEL, 'utf8'),
    Buffer.from([
      1,
      9,
      FuseState.ENABLE, // 0: RunAsNode
      FuseState.DISABLE, // 1: EnableCookieEncryption
      FuseState.ENABLE, // 2: EnableNodeOptionsEnvironmentVariable
      FuseState.ENABLE, // 3: EnableNodeCliInspectArguments
      FuseState.DISABLE, // 4: EnableEmbeddedAsarIntegrityValidation
      FuseState.DISABLE, // 5: OnlyLoadAppFromAsar
      FuseState.DISABLE, // 6: LoadBrowserProcessSpecificV8Snapshot
      FuseState.ENABLE, // 7: GrantFileProtocolExtraPrivileges
      FuseState.ENABLE, // 8: WasmTrapHandlers
    ]),
  ]);
}

describe('Windows PE icon embedder (resedit)', () => {
  it('embeds all multi-resolution frames from build/icon.ico into a real PE executable while preserving existing resources', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-win-icon-test-'));
    try {
      const targetExe = path.join(tmpDir, 'License to Bill.exe');
      fs.copyFileSync(REAL_PE_FIXTURE_PATH, targetExe);

      const originalIconFile = ResEdit.Data.IconFile.from(fs.readFileSync(ICON_ICO_PATH));
      expect(originalIconFile.icons.length).toBe(6);

      const result = embedWindowsExecutableIcon({
        exePath: targetExe,
        icoPath: ICON_ICO_PATH,
      });

      expect(result.iconCount).toBe(6);
      expect(result.iconGroupIds).toEqual([1]);
      expect(result.exePath).toBe(targetExe);

      const patchedExe = ResEdit.NtExecutable.from(fs.readFileSync(targetExe), {
        ignoreCert: true,
      });
      const patchedRes = ResEdit.NtExecutableResource.from(patchedExe);

      // Existing non-icon PE resources (VersionInfo = 16, Manifest = 24) stay intact
      expect(patchedRes.entries.some((entry) => entry.type === 16)).toBe(true);
      expect(patchedRes.entries.some((entry) => entry.type === 24)).toBe(true);

      // Multi-resolution icon group and individual RT_ICON frames match build/icon.ico
      const groups = ResEdit.Resource.IconGroupEntry.fromEntries(patchedRes.entries);
      expect(groups).toHaveLength(1);
      expect(groups[0].id).toBe(1);
      expect(groups[0].lang).toBe(1033);
      expect(groups[0].icons.map((icon) => (icon.width === 0 ? 256 : icon.width))).toEqual([
        16, 32, 48, 64, 128, 256,
      ]);

      const embeddedItems = groups[0].getIconItemsFromEntries(patchedRes.entries);
      expect(embeddedItems).toHaveLength(6);
      for (let i = 0; i < originalIconFile.icons.length; i += 1) {
        const expectedData = originalIconFile.icons[i].data;
        const actualData = embeddedItems[i];
        const expectedBytes = expectedData.isIcon()
          ? Buffer.from(expectedData.generate())
          : Buffer.from(expectedData.bin);
        const actualBytes = actualData.isIcon()
          ? Buffer.from(actualData.generate())
          : Buffer.from(actualData.bin);
        expect(actualBytes.equals(expectedBytes)).toBe(true);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('replaces an existing icon group in place without leaving orphaned RT_ICON frames', () => {
    const icoBytes = fs.readFileSync(ICON_ICO_PATH);

    // Seed a real PE binary with a dummy icon group (id=101, lang=1033) containing 1 dummy frame
    const baseExe = ResEdit.NtExecutable.from(fs.readFileSync(REAL_PE_FIXTURE_PATH), {
      ignoreCert: true,
    });
    const baseRes = ResEdit.NtExecutableResource.from(baseExe);
    const dummyPng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(baseRes.entries, 101, 1033, [
      ResEdit.Data.RawIconItem.from(dummyPng, 16, 16, 32),
    ]);
    baseRes.outputResource(baseExe);
    const preSeededPeBytes = Buffer.from(baseExe.generate());

    const result = embedIconInPeBuffer(preSeededPeBytes, icoBytes);
    expect(result.iconCount).toBe(6);
    expect(result.iconGroupIds).toEqual([101]);

    const patchedExe = ResEdit.NtExecutable.from(result.buffer, { ignoreCert: true });
    const patchedRes = ResEdit.NtExecutableResource.from(patchedExe);
    const groups = ResEdit.Resource.IconGroupEntry.fromEntries(patchedRes.entries);
    expect(groups).toHaveLength(1);
    expect(groups[0].id).toBe(101);
    expect(groups[0].lang).toBe(1033);

    // Exactly 6 RT_ICON (type === 3) entries — the dummy frame was removed
    const rtIcons = patchedRes.entries.filter((entry) => entry.type === 3);
    expect(rtIcons).toHaveLength(6);
  });

  it('rejects empty or invalid icon payloads cleanly', () => {
    const peBytes = fs.readFileSync(REAL_PE_FIXTURE_PATH);
    expect(() => embedIconInPeBuffer(peBytes, Buffer.alloc(16))).toThrow(/valid icon frames/i);
  });

  it('runs icon embedding on win32 only and applies hardened Electron fuses across both win32 and linux via afterPack', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-after-pack-test-'));
    try {
      const winOutDir = path.join(tmpDir, 'win-unpacked');
      const linuxOutDir = path.join(tmpDir, 'linux-unpacked');
      fs.mkdirSync(winOutDir, { recursive: true });
      fs.mkdirSync(linuxOutDir, { recursive: true });

      // Seed realistic PE binary + fuse sentinel inside an unused PE resource-safe overlay
      // Note: embedWindowsExecutableIcon runs BEFORE flipFuses, so place fuse wire inside a PE resource
      const basePe = ResEdit.NtExecutable.from(fs.readFileSync(REAL_PE_FIXTURE_PATH), {
        ignoreCert: true,
      });
      const basePeRes = ResEdit.NtExecutableResource.from(basePe);
      const fuseWire = createDefaultElectronFuseWire();
      basePeRes.entries.push({
        type: 10, // RT_RCDATA
        id: 'ELECTRON_FUSE_WIRE',
        lang: 1033,
        codepage: 0,
        bin: Uint8Array.from(fuseWire).buffer,
      });
      basePeRes.outputResource(basePe);
      const winExe = path.join(winOutDir, 'License to Bill.exe');
      fs.writeFileSync(winExe, Buffer.from(basePe.generate()));

      const linuxBin = path.join(linuxOutDir, 'license-to-bill');
      const fakeElf = Buffer.concat([
        Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]),
        createDefaultElectronFuseWire(),
      ]);
      fs.writeFileSync(linuxBin, fakeElf);

      // Load via electron-builder's CommonJS entry point (scripts/after-pack.cjs)
      const afterPackHook = require(path.join(REPO_ROOT, 'scripts', 'after-pack.cjs')) as (
        context: Parameters<typeof runAfterPack>[0],
      ) => Promise<
        Awaited<ReturnType<typeof runAfterPack>> & {
          fusesApplied: boolean;
          fuseBinaryPath: string;
        }
      >;

      // Non-Windows build (Linux .deb staging) skips Windows icon embedding but still hardens Electron fuses
      const linuxResult = await afterPackHook({
        electronPlatformName: 'linux',
        appOutDir: linuxOutDir,
        packager: {
          projectDir: REPO_ROOT,
          appInfo: { productFilename: 'License to Bill' },
        },
      });
      expect(linuxResult.patched).toBe(false);
      expect(linuxResult.fusesApplied).toBe(true);
      expect(linuxResult.fuseBinaryPath).toBe(linuxBin);
      const linuxFuses = await getCurrentFuseWire(linuxBin);
      expect(linuxFuses[FuseV1Options.RunAsNode]).toBe(FuseState.DISABLE);
      expect(linuxFuses[FuseV1Options.EnableCookieEncryption]).toBe(FuseState.ENABLE);
      expect(linuxFuses[FuseV1Options.EnableNodeOptionsEnvironmentVariable]).toBe(
        FuseState.DISABLE,
      );
      expect(linuxFuses[FuseV1Options.EnableNodeCliInspectArguments]).toBe(FuseState.DISABLE);
      expect(linuxFuses[FuseV1Options.OnlyLoadAppFromAsar]).toBe(FuseState.ENABLE);

      // Windows build patches <appOutDir>/<productFilename>.exe with icons AND flips hardened fuses
      const winResult = await afterPackHook({
        electronPlatformName: 'win32',
        appOutDir: winOutDir,
        packager: {
          projectDir: REPO_ROOT,
          appInfo: { productFilename: 'License to Bill' },
          getIconPath: async () => ICON_ICO_PATH,
        },
      });
      expect(winResult.patched).toBe(true);
      expect(winResult.exePath).toBe(winExe);
      expect(winResult.iconCount).toBe(6);
      expect(winResult.fusesApplied).toBe(true);
      expect(winResult.fuseBinaryPath).toBe(winExe);

      const patchedExe = ResEdit.NtExecutable.from(fs.readFileSync(winExe), { ignoreCert: true });
      const patchedRes = ResEdit.NtExecutableResource.from(patchedExe);
      const groups = ResEdit.Resource.IconGroupEntry.fromEntries(patchedRes.entries);
      expect(groups).toHaveLength(1);
      expect(groups[0].icons).toHaveLength(6);

      const winFuses = await getCurrentFuseWire(winExe);
      expect(winFuses[FuseV1Options.RunAsNode]).toBe(FuseState.DISABLE);
      expect(winFuses[FuseV1Options.EnableCookieEncryption]).toBe(FuseState.ENABLE);
      expect(winFuses[FuseV1Options.EnableNodeOptionsEnvironmentVariable]).toBe(FuseState.DISABLE);
      expect(winFuses[FuseV1Options.EnableNodeCliInspectArguments]).toBe(FuseState.DISABLE);
      expect(winFuses[FuseV1Options.OnlyLoadAppFromAsar]).toBe(FuseState.ENABLE);
      expect(winFuses[FuseV1Options.EnableEmbeddedAsarIntegrityValidation]).toBe(FuseState.DISABLE);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
