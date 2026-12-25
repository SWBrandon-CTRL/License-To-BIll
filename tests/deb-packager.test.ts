import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildDebPackage, resolveDebMaintainer } from '../scripts/deb-packager.mjs';

interface ArMember {
  name: string;
  size: number;
  content: Buffer;
}

interface TarEntry {
  path: string;
  mode: number;
  typeflag: string;
  size: number;
  content: Buffer;
}

function parseArArchive(buf: Buffer): ArMember[] {
  expect(buf.subarray(0, 8).toString('ascii')).toBe('!<arch>\n');
  const members: ArMember[] = [];
  let offset = 8;

  while (offset < buf.length) {
    const header = buf.subarray(offset, offset + 60).toString('ascii');
    expect(header.slice(58, 60)).toBe('`\n');
    const name = header.slice(0, 16).trim();
    const size = Number.parseInt(header.slice(48, 58).trim(), 10);
    offset += 60;
    const content = buf.subarray(offset, offset + size);
    members.push({ name, size, content });
    offset += size;
    if (size % 2 !== 0) {
      expect(buf[offset]).toBe(0x0a);
      offset += 1;
    }
  }

  return members;
}

function parseTarArchive(buf: Buffer): TarEntry[] {
  const entries: TarEntry[] = [];
  let offset = 0;

  while (offset + 512 <= buf.length) {
    const block = buf.subarray(offset, offset + 512);
    if (block.every((b) => b === 0)) {
      break;
    }

    // Verify ustar magic and header checksum
    expect(block.subarray(257, 263).toString('ascii')).toBe('ustar\0');
    const storedChecksum = Number.parseInt(block.subarray(148, 156).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    let computed = 0;
    for (let i = 0; i < 512; i += 1) {
      computed += i >= 148 && i < 156 ? 0x20 : block[i];
    }
    expect(computed).toBe(storedChecksum);

    const name = block.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const prefix = block.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullPath = prefix ? `${prefix}/${name}` : name;
    const mode = Number.parseInt(block.subarray(100, 108).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const size = Number.parseInt(block.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    const typeflag = String.fromCharCode(block[156]);

    offset += 512;
    const content = buf.subarray(offset, offset + size);
    entries.push({ path: fullPath, mode, typeflag, size, content });

    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return entries;
}

describe('Pure-Node Debian (.deb) packager', () => {
  it('assembles a valid Debian .deb archive with POSIX permissions, desktop entry, and icons', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-deb-test-'));
    try {
      const unpackedDir = path.join(tmpDir, 'linux-unpacked');
      const resourcesDir = path.join(unpackedDir, 'resources');
      const iconsDir = path.join(tmpDir, 'icons');
      fs.mkdirSync(resourcesDir, { recursive: true });
      fs.mkdirSync(iconsDir, { recursive: true });

      // Fake ELF binaries + regular Electron resources
      const fakeElf = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01, 0x00]);
      fs.writeFileSync(path.join(unpackedDir, 'license-to-bill'), fakeElf);
      fs.writeFileSync(path.join(unpackedDir, 'chrome-sandbox'), fakeElf);
      fs.writeFileSync(path.join(unpackedDir, 'libffmpeg.so'), fakeElf);
      fs.writeFileSync(path.join(resourcesDir, 'app.asar'), Buffer.from('mock-asar-content', 'utf8'));

      const fakePng = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
      fs.writeFileSync(path.join(iconsDir, '48x48.png'), fakePng);
      fs.writeFileSync(path.join(iconsDir, '512x512.png'), fakePng);

      const outputDeb = path.join(tmpDir, 'license-to-bill_2.0.0_arm64.deb');
      const result = buildDebPackage({
        unpackedDir,
        outputPath: outputDeb,
        packageName: 'license-to-bill',
        productName: 'License to Bill',
        executableName: 'license-to-bill',
        version: '2.0.0',
        arch: 'arm64',
        maintainer: 'License to Bill',
        description: 'Private-practice invoice generator and monthly earnings dashboard.',
        synopsis: 'Private-practice invoice generator',
        iconsDir,
        mtime: 1765890000,
      });

      expect(result.arch).toBe('arm64');
      expect(fs.existsSync(outputDeb)).toBe(true);

      const debBytes = fs.readFileSync(outputDeb);
      const arMembers = parseArArchive(debBytes);
      expect(arMembers.map((m) => m.name)).toEqual([
        'debian-binary',
        'control.tar.gz',
        'data.tar.gz',
      ]);
      expect(arMembers[0].content.toString('ascii')).toBe('2.0\n');

      // Inspect control.tar.gz
      const controlEntries = parseTarArchive(zlib.gunzipSync(arMembers[1].content));
      const controlMap = new Map(controlEntries.map((e) => [e.path, e]));

      const controlFile = controlMap.get('./control');
      expect(controlFile).toBeDefined();
      expect(controlFile!.mode).toBe(0o644);
      const controlText = controlFile!.content.toString('utf8');
      expect(controlText).toContain('Package: license-to-bill\n');
      expect(controlText).toContain('Version: 2.0.0\n');
      expect(controlText).toContain('Architecture: arm64\n');
      expect(controlText).toContain('Maintainer: License to Bill\n');
      expect(controlText).toContain('libgtk-3-0 | libgtk-3-0t64');
      expect(controlText).toContain('libasound2 | libasound2t64');
      expect(controlText).not.toContain('\r');
      expect(controlText).not.toContain('@');

      const postinst = controlMap.get('./postinst');
      expect(postinst).toBeDefined();
      expect(postinst!.mode).toBe(0o755);
      expect(postinst!.content.toString('utf8')).toContain("chmod 4755 '/opt/License to Bill/chrome-sandbox'");
      expect(postinst!.content.toString('utf8')).not.toContain('\r');

      const postrm = controlMap.get('./postrm');
      expect(postrm).toBeDefined();
      expect(postrm!.mode).toBe(0o755);
      expect(postrm!.content.toString('utf8')).not.toContain('\r');

      // Inspect data.tar.gz
      const dataEntries = parseTarArchive(zlib.gunzipSync(arMembers[2].content));
      const dataMap = new Map(dataEntries.map((e) => [e.path, e]));

      expect(dataMap.get('./opt/License to Bill/license-to-bill')?.mode).toBe(0o755);
      expect(dataMap.get('./opt/License to Bill/chrome-sandbox')?.mode).toBe(0o755);
      expect(dataMap.get('./opt/License to Bill/libffmpeg.so')?.mode).toBe(0o755);
      expect(dataMap.get('./opt/License to Bill/resources/app.asar')?.mode).toBe(0o644);

      const desktop = dataMap.get('./usr/share/applications/license-to-bill.desktop');
      expect(desktop).toBeDefined();
      expect(desktop!.mode).toBe(0o644);
      const desktopText = desktop!.content.toString('utf8');
      expect(desktopText).toContain('Exec="/opt/License to Bill/license-to-bill" %U');
      expect(desktopText).toContain('Icon=license-to-bill');
      expect(desktopText).toContain('StartupWMClass=License to Bill');

      expect(dataMap.get('./usr/share/icons/hicolor/48x48/apps/license-to-bill.png')?.mode).toBe(0o644);
      expect(dataMap.get('./usr/share/icons/hicolor/512x512/apps/license-to-bill.png')?.mode).toBe(0o644);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('uses v2.3.0 release version, neutral License to Bill packaging metadata, and Windows afterPack configuration', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..');
    const pkgRaw = fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8');
    const pkg = JSON.parse(pkgRaw) as {
      name: string;
      version: string;
      author: string;
      build: {
        appId: string;
        afterPack?: string;
        win: { signAndEditExecutable: boolean };
        linux: { maintainer: string };
      };
    };
    const lockRaw = fs.readFileSync(path.join(repoRoot, 'package-lock.json'), 'utf8');
    const lock = JSON.parse(lockRaw) as {
      version: string;
      packages: { '': { version: string } };
    };

    // Release v2.3.0 version alignment across manifest and lockfile
    expect(pkg.version).toBe('2.3.0');
    expect(lock.version).toBe('2.3.0');
    expect(lock.packages[''].version).toBe('2.3.0');
    // Preserve userData directory name for seamless upgrades
    expect(pkg.name).toBe('license-to-bill');
    // Neutral branding & generic OS appId (no personal email or personal identifiers)
    expect(pkg.author).toBe('License to Bill');
    expect(pkg.build.appId).toBe('app.licensetobill');
    expect(pkg.build.linux.maintainer).toBe('License to Bill');
    expect(pkg.author).not.toContain('@');
    expect(pkg.build.linux.maintainer).not.toContain('@');
    // Windows icon embedding via pure-JS afterPack while keeping signAndEditExecutable disabled
    expect(pkg.build.win.signAndEditExecutable).toBe(false);
    expect(pkg.build.afterPack).toBe('./scripts/after-pack.cjs');
    // Maintainer resolver uses neutral License to Bill metadata and falls back neutrally when omitted
    expect(resolveDebMaintainer(pkg)).toBe('License to Bill');
    expect(resolveDebMaintainer({})).toBe('License to Bill');
    expect(resolveDebMaintainer({ author: 'Custom Practice' })).toBe('Custom Practice');
    expect(resolveDebMaintainer(pkg)).not.toContain('@');
    expect(resolveDebMaintainer({})).not.toContain('@');
  });
});
