import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const AR_MAGIC = Buffer.from('!<arch>\n', 'ascii');
const TAR_BLOCK_SIZE = 512;

export const DEFAULT_DEB_MAINTAINER = 'License to Bill';

export function resolveDebMaintainer(pkg) {
  const candidate = pkg?.build?.linux?.maintainer || pkg?.author || '';
  return typeof candidate === 'string' && candidate.trim()
    ? candidate.trim()
    : DEFAULT_DEB_MAINTAINER;
}

export const DEFAULT_ELECTRON_LINUX_DEPENDS = [
  'libgtk-3-0 | libgtk-3-0t64',
  'libnotify4',
  'libnss3',
  'libxss1',
  'libxtst6',
  'xdg-utils',
  'libatspi2.0-0 | libatspi2.0-0t64',
  'libuuid1',
  'libsecret-1-0',
  'libgbm1',
  'libasound2 | libasound2t64',
];

export function isElfBinary(buffer) {
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46
  );
}

function writeAsciiField(buf, offset, length, value) {
  const bytes = Buffer.from(value, 'utf8');
  if (bytes.length > length) {
    throw new Error(`TAR header field overflow at offset ${offset}: "${value}" (${bytes.length} > ${length})`);
  }
  bytes.copy(buf, offset);
}

function writeOctalField(buf, offset, length, value) {
  const digits = length - 1;
  const octal = Math.max(0, Math.floor(value)).toString(8).padStart(digits, '0');
  if (octal.length > digits) {
    throw new Error(`TAR octal overflow at offset ${offset}: ${value}`);
  }
  Buffer.from(`${octal}\0`, 'ascii').copy(buf, offset);
}

function splitUstarPath(entryPath) {
  const normalized = entryPath.replace(/\\/g, '/');
  if (Buffer.byteLength(normalized, 'utf8') <= 100) {
    return { prefix: '', name: normalized };
  }

  // Split at the rightmost '/' where prefix <= 155 bytes and name <= 100 bytes
  for (let i = normalized.length - 1; i > 0; i -= 1) {
    if (normalized[i] !== '/') continue;
    const prefix = normalized.slice(0, i);
    const name = normalized.slice(i + 1);
    if (
      name.length > 0 &&
      Buffer.byteLength(prefix, 'utf8') <= 155 &&
      Buffer.byteLength(name, 'utf8') <= 100
    ) {
      return { prefix, name };
    }
  }

  return null;
}

function createTarHeaderBlock({ name, prefix = '', mode, size, mtime, typeflag, linkname = '' }) {
  const header = Buffer.alloc(TAR_BLOCK_SIZE, 0);

  writeAsciiField(header, 0, 100, name);
  writeOctalField(header, 100, 8, mode);
  writeOctalField(header, 108, 8, 0); // uid root
  writeOctalField(header, 116, 8, 0); // gid root
  writeOctalField(header, 124, 12, size);
  writeOctalField(header, 136, 12, mtime);

  // Checksum field filled with spaces before calculation
  header.fill(0x20, 148, 156);

  header[156] = typeflag.charCodeAt(0);
  if (linkname) {
    writeAsciiField(header, 157, 100, linkname);
  }

  writeAsciiField(header, 257, 6, 'ustar\0');
  writeAsciiField(header, 263, 2, '00');
  writeAsciiField(header, 265, 32, 'root');
  writeAsciiField(header, 297, 32, 'root');
  writeOctalField(header, 329, 8, 0); // devmajor
  writeOctalField(header, 337, 8, 0); // devminor
  if (prefix) {
    writeAsciiField(header, 345, 155, prefix);
  }

  let checksum = 0;
  for (let i = 0; i < TAR_BLOCK_SIZE; i += 1) {
    checksum += header[i];
  }
  const chksumStr = `${checksum.toString(8).padStart(6, '0')}\0 `;
  Buffer.from(chksumStr, 'ascii').copy(header, 148);

  return header;
}

function padTarPayload(content) {
  const rem = content.length % TAR_BLOCK_SIZE;
  if (rem === 0) return content;
  return Buffer.concat([content, Buffer.alloc(TAR_BLOCK_SIZE - rem, 0)]);
}

/**
 * Create a POSIX ustar tar buffer (with GNU LongLink fallback for paths > 255 bytes).
 * Each entry: { path: string, type: 'file' | 'dir' | 'symlink', mode?: number, mtime?: number, content?: Buffer, linkname?: string }
 */
export function createTarArchive(entries, defaultMtime = Math.floor(Date.now() / 1000)) {
  const chunks = [];

  for (const entry of entries) {
    const mtime = entry.mtime ?? defaultMtime;
    const typeflag = entry.type === 'dir' ? '5' : entry.type === 'symlink' ? '2' : '0';
    const content = entry.type === 'file' ? (entry.content ?? Buffer.alloc(0)) : Buffer.alloc(0);
    const mode = entry.mode ?? (entry.type === 'dir' ? 0o755 : entry.type === 'symlink' ? 0o777 : 0o644);
    let entryPath = entry.path.replace(/\\/g, '/');
    if (entry.type === 'dir' && !entryPath.endsWith('/')) {
      entryPath += '/';
    }

    const split = splitUstarPath(entryPath);
    if (split) {
      chunks.push(
        createTarHeaderBlock({
          name: split.name,
          prefix: split.prefix,
          mode,
          size: content.length,
          mtime,
          typeflag,
          linkname: entry.linkname ?? '',
        }),
      );
    } else {
      // GNU LongLink ('L') fallback for ultra-long paths
      const longNameBuf = Buffer.from(`${entryPath}\0`, 'utf8');
      chunks.push(
        createTarHeaderBlock({
          name: '././@LongLink',
          mode: 0o644,
          size: longNameBuf.length,
          mtime,
          typeflag: 'L',
        }),
      );
      chunks.push(padTarPayload(longNameBuf));

      chunks.push(
        createTarHeaderBlock({
          name: entryPath.slice(0, 100),
          mode,
          size: content.length,
          mtime,
          typeflag,
          linkname: entry.linkname ?? '',
        }),
      );
    }

    if (content.length > 0) {
      chunks.push(padTarPayload(content));
    }
  }

  // Two 512-byte zero blocks terminate a tar archive
  chunks.push(Buffer.alloc(TAR_BLOCK_SIZE * 2, 0));
  return Buffer.concat(chunks);
}

/**
 * Create a standard Debian `ar` archive (`!<arch>\n`).
 * Each member: { name: string, content: Buffer, mtime?: number, mode?: number }
 */
export function createArArchive(members, defaultMtime = Math.floor(Date.now() / 1000)) {
  const chunks = [AR_MAGIC];

  for (const member of members) {
    if (member.name.length > 16) {
      throw new Error(`ar member name exceeds 16 bytes: ${member.name}`);
    }
    const content = member.content;
    const mtime = String(member.mtime ?? defaultMtime);
    const mode = (member.mode ?? 0o100644).toString(8);
    const size = String(content.length);

    const header =
      member.name.padEnd(16, ' ') +
      mtime.padEnd(12, ' ') +
      '0'.padEnd(6, ' ') +
      '0'.padEnd(6, ' ') +
      mode.padEnd(8, ' ') +
      size.padEnd(10, ' ') +
      '`\n';

    const headerBuf = Buffer.from(header, 'ascii');
    if (headerBuf.length !== 60) {
      throw new Error(`Invalid ar header length (${headerBuf.length}) for ${member.name}`);
    }

    chunks.push(headerBuf, content);
    if (content.length % 2 !== 0) {
      chunks.push(Buffer.from('\n', 'ascii'));
    }
  }

  return Buffer.concat(chunks);
}

export function buildControlFile({
  packageName,
  version,
  arch,
  maintainer,
  installedSizeKb,
  description,
  synopsis,
  section = 'office',
  priority = 'optional',
  depends = DEFAULT_ELECTRON_LINUX_DEPENDS,
}) {
  const cleanSynopsis = (synopsis || description || packageName).replace(/\r?\n/g, ' ').trim();
  const cleanDescription = (description || cleanSynopsis)
    .split(/\r?\n/)
    .map((line) => ` ${line.trim() || '.'}`)
    .join('\n');

  const lines = [
    `Package: ${packageName}`,
    `Version: ${version}`,
    `Section: ${section}`,
    `Priority: ${priority}`,
    `Architecture: ${arch}`,
    `Maintainer: ${maintainer}`,
    `Installed-Size: ${Math.max(1, Math.ceil(installedSizeKb))}`,
    `Depends: ${depends.join(', ')}`,
    `Description: ${cleanSynopsis}`,
    cleanDescription,
  ];

  return `${lines.join('\n')}\n`;
}

export function buildDesktopEntry({
  productName,
  comment,
  executableName,
  installDir,
  categories = 'Office;Finance;',
}) {
  return [
    '[Desktop Entry]',
    `Name=${productName}`,
    `Comment=${comment}`,
    `Exec="${installDir}/${executableName}" %U`,
    'Terminal=false',
    'Type=Application',
    `Icon=${executableName}`,
    `StartupWMClass=${productName}`,
    `Categories=${categories}`,
    '',
  ].join('\n');
}

const SAFE_DEB_EXECUTABLE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const SAFE_DEB_INSTALL_DIR_RE = /^\/[A-Za-z0-9 ._/-]+$/;

function assertSafeDebShellValues(executableName, installDir) {
  if (!SAFE_DEB_EXECUTABLE_RE.test(executableName)) {
    throw new Error(`Unsafe Debian executableName: "${executableName}"`);
  }
  if (!SAFE_DEB_INSTALL_DIR_RE.test(installDir) || installDir.includes('..')) {
    throw new Error(`Unsafe Debian installDir: "${installDir}"`);
  }
}

export function buildPostInstScript({ executableName, installDir }) {
  assertSafeDebShellValues(executableName, installDir);
  return [
    '#!/bin/bash',
    'set -e',
    '',
    'if type update-alternatives >/dev/null 2>&1; then',
    `    if [ -L '/usr/bin/${executableName}' ] && [ -e '/usr/bin/${executableName}' ] && [ "$(readlink '/usr/bin/${executableName}')" != '/etc/alternatives/${executableName}' ]; then`,
    `        rm -f '/usr/bin/${executableName}'`,
    '    fi',
    `    update-alternatives --install '/usr/bin/${executableName}' '${executableName}' '${installDir}/${executableName}' 100 || ln -sf '${installDir}/${executableName}' '/usr/bin/${executableName}'`,
    'else',
    `    ln -sf '${installDir}/${executableName}' '/usr/bin/${executableName}'`,
    'fi',
    '',
    '# Enable SUID chrome-sandbox when unprivileged user namespaces are unavailable:',
    `if [ -f '${installDir}/chrome-sandbox' ]; then`,
    '    if ! { [ -L /proc/self/ns/user ] && unshare --user true 2>/dev/null; }; then',
    `        chmod 4755 '${installDir}/chrome-sandbox' || true`,
    '    else',
    `        chmod 0755 '${installDir}/chrome-sandbox' || true`,
    '    fi',
    'fi',
    '',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '    update-desktop-database -q /usr/share/applications || true',
    'fi',
    '',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '    gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true',
    'fi',
    '',
  ].join('\n');
}

export function buildPostRmScript({ executableName, installDir }) {
  assertSafeDebShellValues(executableName, installDir);
  return [
    '#!/bin/bash',
    'set -e',
    '',
    'if type update-alternatives >/dev/null 2>&1; then',
    `    update-alternatives --remove '${executableName}' '${installDir}/${executableName}' || true`,
    'else',
    `    rm -f '/usr/bin/${executableName}'`,
    'fi',
    '',
    'if command -v update-desktop-database >/dev/null 2>&1; then',
    '    update-desktop-database -q /usr/share/applications || true',
    'fi',
    '',
    'if command -v gtk-update-icon-cache >/dev/null 2>&1; then',
    '    gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true',
    'fi',
    '',
  ].join('\n');
}

function collectDirectoryEntries(rootDir, archivePrefix, executableNames) {
  const entries = [];
  let totalBytes = 0;

  function walk(currentAbs, currentRel) {
    const dirents = fs.readdirSync(currentAbs, { withFileTypes: true });
    dirents.sort((a, b) => a.name.localeCompare(b.name));

    for (const dirent of dirents) {
      const absPath = path.join(currentAbs, dirent.name);
      const relPath = currentRel ? `${currentRel}/${dirent.name}` : dirent.name;
      const tarPath = `${archivePrefix}/${relPath}`;

      if (dirent.isDirectory()) {
        entries.push({ path: `${tarPath}/`, type: 'dir', mode: 0o755 });
        walk(absPath, relPath);
      } else if (dirent.isSymbolicLink()) {
        const target = fs.readlinkSync(absPath);
        entries.push({ path: tarPath, type: 'symlink', mode: 0o777, linkname: target });
      } else if (dirent.isFile()) {
        const content = fs.readFileSync(absPath);
        totalBytes += content.length;
        const shouldBeExecutable =
          executableNames.has(dirent.name) ||
          dirent.name.endsWith('.sh') ||
          isElfBinary(content);
        entries.push({
          path: tarPath,
          type: 'file',
          mode: shouldBeExecutable ? 0o755 : 0o644,
          content,
        });
      }
    }
  }

  walk(rootDir, '');
  return { entries, totalBytes };
}

function ensureParentDirs(dirPaths) {
  const seen = new Set();
  const result = [];

  for (const raw of dirPaths) {
    const parts = raw.replace(/^\.\/?/, '').replace(/\/+$/, '').split('/').filter(Boolean);
    if (!seen.has('./')) {
      seen.add('./');
      result.push({ path: './', type: 'dir', mode: 0o755 });
    }
    let acc = '.';
    for (const part of parts) {
      acc += `/${part}`;
      const dirKey = `${acc}/`;
      if (!seen.has(dirKey)) {
        seen.add(dirKey);
        result.push({ path: dirKey, type: 'dir', mode: 0o755 });
      }
    }
  }

  return result;
}

/**
 * Assemble a complete, standards-compliant Debian `.deb` installer from an unpacked Linux Electron directory.
 */
export function buildDebPackage({
  unpackedDir,
  outputPath,
  packageName,
  productName,
  executableName,
  version,
  arch,
  maintainer,
  description,
  synopsis,
  iconsDir,
  fallbackIconPath,
  mtime = Math.floor(Date.now() / 1000),
}) {
  if (!fs.existsSync(unpackedDir)) {
    throw new Error(`Unpacked Linux directory does not exist: ${unpackedDir}`);
  }

  const installDir = `/opt/${productName}`;
  const archiveInstallPrefix = `.${installDir}`;
  const executableNames = new Set([
    executableName,
    'chrome-sandbox',
    'chrome_crashpad_handler',
  ]);

  const { entries: appEntries, totalBytes: appBytes } = collectDirectoryEntries(
    unpackedDir,
    archiveInstallPrefix,
    executableNames,
  );

  // Collect PNG icons into /usr/share/icons/hicolor/{size}x{size}/apps/{executableName}.png
  const iconEntries = [];
  const iconDirs = [];
  let iconBytes = 0;

  if (iconsDir && fs.existsSync(iconsDir)) {
    const files = fs
      .readdirSync(iconsDir)
      .filter((f) => /^\d+x\d+\.png$/i.test(f))
      .sort((a, b) => Number.parseInt(a, 10) - Number.parseInt(b, 10));

    for (const file of files) {
      const sizeFolder = file.replace(/\.png$/i, '');
      const dirPath = `./usr/share/icons/hicolor/${sizeFolder}/apps`;
      iconDirs.push(dirPath);
      const content = fs.readFileSync(path.join(iconsDir, file));
      iconBytes += content.length;
      iconEntries.push({
        path: `${dirPath}/${executableName}.png`,
        type: 'file',
        mode: 0o644,
        content,
      });
    }
  }

  if (iconEntries.length === 0 && fallbackIconPath && fs.existsSync(fallbackIconPath)) {
    const dirPath = './usr/share/icons/hicolor/512x512/apps';
    iconDirs.push(dirPath);
    const content = fs.readFileSync(fallbackIconPath);
    iconBytes += content.length;
    iconEntries.push({
      path: `${dirPath}/${executableName}.png`,
      type: 'file',
      mode: 0o644,
      content,
    });
  }

  const desktopContent = Buffer.from(
    buildDesktopEntry({
      productName,
      comment: description,
      executableName,
      installDir,
    }),
    'utf8',
  );

  const skeletonDirs = ensureParentDirs([
    archiveInstallPrefix,
    './usr/share/applications',
    ...iconDirs,
  ]);

  const dataEntries = [
    ...skeletonDirs,
    ...appEntries,
    {
      path: `./usr/share/applications/${executableName}.desktop`,
      type: 'file',
      mode: 0o644,
      content: desktopContent,
    },
    ...iconEntries,
  ];

  const totalInstalledBytes = appBytes + iconBytes + desktopContent.length;
  const installedSizeKb = Math.ceil(totalInstalledBytes / 1024);

  const controlContent = Buffer.from(
    buildControlFile({
      packageName,
      version,
      arch,
      maintainer,
      installedSizeKb,
      description,
      synopsis: synopsis || description,
    }),
    'utf8',
  );
  const postInstContent = Buffer.from(
    buildPostInstScript({ executableName, installDir }),
    'utf8',
  );
  const postRmContent = Buffer.from(
    buildPostRmScript({ executableName, installDir }),
    'utf8',
  );

  const controlTar = createTarArchive(
    [
      { path: './', type: 'dir', mode: 0o755 },
      { path: './control', type: 'file', mode: 0o644, content: controlContent },
      { path: './postinst', type: 'file', mode: 0o755, content: postInstContent },
      { path: './postrm', type: 'file', mode: 0o755, content: postRmContent },
    ],
    mtime,
  );
  const controlTarGz = zlib.gzipSync(controlTar, { level: 9 });

  const dataTar = createTarArchive(dataEntries, mtime);
  const dataTarGz = zlib.gzipSync(dataTar, { level: 6 });

  const debBuffer = createArArchive(
    [
      { name: 'debian-binary', content: Buffer.from('2.0\n', 'ascii') },
      { name: 'control.tar.gz', content: controlTarGz },
      { name: 'data.tar.gz', content: dataTarGz },
    ],
    mtime,
  );

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, debBuffer);

  return {
    outputPath,
    sizeBytes: debBuffer.length,
    installedSizeKb,
    arch,
  };
}
