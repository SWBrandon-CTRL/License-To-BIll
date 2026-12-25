import fs from 'node:fs';
import path from 'node:path';
import { buildDebPackage, resolveDebMaintainer } from './deb-packager.mjs';

const ROOT = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

const packageName = pkg.name;
const version = pkg.version;
const productName = pkg.build?.productName || 'License to Bill';
const executableName = pkg.build?.linux?.executableName || packageName;
const maintainer = resolveDebMaintainer(pkg);
const description = pkg.description || productName;
const releaseDir = path.resolve(ROOT, pkg.build?.directories?.output || 'release');
const iconsDir = path.resolve(ROOT, 'build', 'icons');
const fallbackIconPath = path.resolve(ROOT, 'build', 'icon.png');

const TARGETS = [
  { electronDir: 'linux-unpacked', debArch: 'amd64' },
  { electronDir: 'linux-arm64-unpacked', debArch: 'arm64' },
];

const requestedArches = new Set(
  process.argv
    .slice(2)
    .map((arg) => arg.replace(/^--/, '').toLowerCase())
    .filter((arg) => arg === 'amd64' || arg === 'arm64'),
);

const activeTargets =
  requestedArches.size > 0
    ? TARGETS.filter((t) => requestedArches.has(t.debArch))
    : TARGETS;

let builtCount = 0;

for (const target of activeTargets) {
  const unpackedDir = path.join(releaseDir, target.electronDir);
  if (!fs.existsSync(unpackedDir)) {
    throw new Error(
      `Expected unpacked Linux build at ${unpackedDir}. Run "electron-builder --linux dir --x64 --arm64" first.`,
    );
  }

  const outputPath = path.join(releaseDir, `${packageName}_${version}_${target.debArch}.deb`);
  const result = buildDebPackage({
    unpackedDir,
    outputPath,
    packageName,
    productName,
    executableName,
    version,
    arch: target.debArch,
    maintainer,
    description,
    synopsis: 'Private-practice invoice generator and monthly earnings dashboard',
    iconsDir,
    fallbackIconPath,
  });

  builtCount += 1;
  const mb = (result.sizeBytes / (1024 * 1024)).toFixed(1);
  console.log(`Built ${path.basename(result.outputPath)} (${mb} MB, arch=${result.arch}, installed=${result.installedSizeKb} KiB)`);
}

if (builtCount === 0) {
  throw new Error('No .deb targets were built.');
}
