export function hasUnsafePathCharsOrTraversal(candidatePath: string): boolean {
  if (/[\u0000-\u001F\u007F]/.test(candidatePath)) {
    return true;
  }
  return /(?:^|[\\/])\.\.(?:$|[\\/])/.test(candidatePath);
}

function isUncPath(candidatePath: string): boolean {
  return /^\\\\/.test(candidatePath) || /^\/\//.test(candidatePath);
}

export function isCompatibleOsPath(
  candidatePath: string | null | undefined,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const trimmed = candidatePath?.trim();
  if (!trimmed || hasUnsafePathCharsOrTraversal(trimmed) || isUncPath(trimmed)) {
    return false;
  }

  const isWindowsDrivePath = /^[A-Za-z]:[\\/]/.test(trimmed);

  if (platform === 'win32') {
    // Reject Windows Alternate Data Streams (e.g., C:\path\file.exe:stream.pdf)
    if (isWindowsDrivePath && trimmed.slice(2).includes(':')) {
      return false;
    }
    return isWindowsDrivePath;
  }

  return trimmed.startsWith('/') && !isWindowsDrivePath;
}

export function isAllowedExportedPdfPath(
  candidatePath: string | null | undefined,
  platform: NodeJS.Platform = process.platform,
): candidatePath is string {
  if (!isCompatibleOsPath(candidatePath, platform)) {
    return false;
  }
  return /\.pdf$/i.test(candidatePath!.trim());
}

export function isAllowedExportedPdfPathAnyOs(candidatePath: string | null | undefined): boolean {
  return (
    isAllowedExportedPdfPath(candidatePath, 'win32') ||
    isAllowedExportedPdfPath(candidatePath, 'linux')
  );
}

export function isValidLocalFolderPathAnyOs(candidatePath: string | null | undefined): boolean {
  return isCompatibleOsPath(candidatePath, 'win32') || isCompatibleOsPath(candidatePath, 'linux');
}

export function resolveBackupExportFolder(
  incomingFolder: string | null | undefined,
  existingFolder: string | null | undefined,
  platform: NodeJS.Platform = process.platform,
): string | null {
  if (isCompatibleOsPath(incomingFolder, platform)) {
    return incomingFolder!.trim();
  }
  if (isCompatibleOsPath(existingFolder, platform)) {
    return existingFolder!.trim();
  }
  return null;
}

export function resolveDefaultDownloadsFolder(
  downloadsPath: string | null | undefined,
  homePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (isCompatibleOsPath(downloadsPath, platform)) {
    return downloadsPath!.trim();
  }
  const separator = platform === 'win32' ? '\\' : '/';
  const normalizedHome = homePath.trim().replace(/[\\/]+$/, '');
  return `${normalizedHome}${separator}Downloads`;
}

export function resolveEffectiveExportFolder(
  configuredFolder: string | null | undefined,
  defaultFolder: string,
  platform: NodeJS.Platform = process.platform,
): string {
  if (isCompatibleOsPath(configuredFolder, platform)) {
    return configuredFolder!.trim();
  }
  return defaultFolder;
}
