import fs from 'node:fs';
import path from 'node:path';
import {
  hasUnsafePathCharsOrTraversal,
  isCompatibleOsPath,
} from '../shared/platformPath';
import type { BackupPayload } from '../shared/types';

export const MAX_BACKUP_FILE_BYTES = 50 * 1024 * 1024; // 50 MiB
export const MAX_SIGNATURE_DATA_URL_LENGTH = 5 * 1024 * 1024; // 5 MiB

const SAFE_SIGNATURE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\r\n]+)$/i;
const ALLOWED_DEV_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const ALLOWED_OFFLINE_PROTOCOLS = new Set(['file:', 'blob:', 'data:', 'devtools:']);
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const JPEG_MAGIC = [0xff, 0xd8, 0xff] as const;

function hasValidImageMagicBytes(mime: 'png' | 'jpeg', bytes: Uint8Array): boolean {
  const magic = mime === 'png' ? PNG_MAGIC : JPEG_MAGIC;
  if (bytes.length < magic.length) {
    return false;
  }
  for (let i = 0; i < magic.length; i += 1) {
    if (bytes[i] !== magic[i]) {
      return false;
    }
  }
  return true;
}

export function parseSignatureImageDataUrl(
  dataUrl: string,
): { mime: 'png' | 'jpeg'; bytes: Uint8Array } | null {
  const match = SAFE_SIGNATURE_DATA_URL_RE.exec(dataUrl.trim());
  if (!match) {
    return null;
  }
  const mime = match[1].toLowerCase() === 'png' ? 'png' : 'jpeg';
  const bytes = Uint8Array.from(Buffer.from(match[2], 'base64'));
  if (!hasValidImageMagicBytes(mime, bytes)) {
    return null;
  }
  return { mime, bytes };
}

export function isAllowedSessionRequestUrl(
  requestUrl: string,
  devServerUrl: URL | null,
): boolean {
  if (!requestUrl) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return false;
  }

  if (ALLOWED_OFFLINE_PROTOCOLS.has(parsed.protocol)) {
    return true;
  }

  if (
    devServerUrl &&
    (parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      parsed.protocol === 'ws:' ||
      parsed.protocol === 'wss:') &&
    parsed.host.toLowerCase() === devServerUrl.host.toLowerCase()
  ) {
    return true;
  }

  return false;
}

export function isApprovedFolderUpdate(options: {
  requestedFolder: string | null | undefined;
  currentFolder: string | null | undefined;
  approvedFolders: ReadonlySet<string>;
  platform?: NodeJS.Platform;
}): boolean {
  const { requestedFolder, currentFolder, approvedFolders, platform = process.platform } = options;
  if (requestedFolder === undefined || requestedFolder === null) {
    return true;
  }
  const trimmed = requestedFolder.trim();
  if (!trimmed) {
    return true;
  }
  const normalizedRequested = normalizePathForCompare(trimmed, platform);
  if (
    currentFolder &&
    normalizePathForCompare(currentFolder, platform) === normalizedRequested
  ) {
    return true;
  }
  return approvedFolders.has(normalizedRequested);
}

export function isAuthorizedIpcSender<TFrame>(
  senderFrame: TFrame | null | undefined,
  mainFrame: TFrame | null | undefined,
): boolean {
  return Boolean(senderFrame && mainFrame && senderFrame === mainFrame);
}

export function resolveAllowedDevServerUrl(
  rawUrl: string | undefined,
  isPackaged: boolean,
): URL | null {
  if (isPackaged || !rawUrl || !rawUrl.trim()) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  if (!ALLOWED_DEV_HOSTNAMES.has(parsed.hostname.toLowerCase())) {
    return null;
  }

  return parsed;
}

export function isAllowedNavigationUrl(targetUrl: string, allowedAppUrl: string): boolean {
  if (!targetUrl || !allowedAppUrl) {
    return false;
  }

  let target: URL;
  let allowed: URL;
  try {
    target = new URL(targetUrl);
    allowed = new URL(allowedAppUrl);
  } catch {
    return false;
  }

  if (allowed.protocol === 'file:') {
    if (target.protocol !== 'file:') {
      return false;
    }
    const normalizeFilePathname = (p: string) =>
      process.platform === 'win32' ? decodeURIComponent(p).toLowerCase() : decodeURIComponent(p);
    return normalizeFilePathname(target.pathname) === normalizeFilePathname(allowed.pathname);
  }

  if (allowed.protocol === 'http:' || allowed.protocol === 'https:') {
    return target.origin === allowed.origin;
  }

  return false;
}

export function normalizePathForCompare(
  filePath: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const trimmed = filePath.trim();
  const normalized = platform === 'win32' ? path.win32.normalize(trimmed) : path.posix.normalize(trimmed);
  return platform === 'win32' ? normalized.toLowerCase() : normalized;
}

export interface ShellOpenPathOptions {
  allowedExtensions: readonly string[];
  knownAllowedPaths?: ReadonlySet<string>;
  platform?: NodeJS.Platform;
  fileExists?: (candidatePath: string) => boolean;
}

function defaultIsRegularFile(candidatePath: string): boolean {
  try {
    const stats = fs.lstatSync(candidatePath);
    return !stats.isSymbolicLink() && stats.isFile();
  } catch {
    return false;
  }
}

export function isSafeShellOpenPath(
  targetPath: string | null | undefined,
  options: ShellOpenPathOptions,
): boolean {
  const platform = options.platform ?? process.platform;
  if (!isCompatibleOsPath(targetPath, platform)) {
    return false;
  }

  const trimmed = targetPath!.trim();
  if (hasUnsafePathCharsOrTraversal(trimmed)) {
    return false;
  }

  const ext = (platform === 'win32' ? path.win32.extname(trimmed) : path.posix.extname(trimmed)).toLowerCase();
  const allowedExts = options.allowedExtensions.map((item) => item.toLowerCase());
  if (!ext || !allowedExts.includes(ext)) {
    return false;
  }

  if (options.knownAllowedPaths) {
    const normalizedTarget = normalizePathForCompare(trimmed, platform);
    if (!options.knownAllowedPaths.has(normalizedTarget)) {
      return false;
    }
  }

  const checkFile = options.fileExists ?? defaultIsRegularFile;
  return checkFile(trimmed);
}

export function sanitizeSignatureDataUrl(
  value: unknown,
  options: { strict?: boolean } = {},
): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  if (typeof value !== 'string') {
    if (options.strict) {
      throw new Error('Invalid signature image format.');
    }
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  if (
    trimmed.length > MAX_SIGNATURE_DATA_URL_LENGTH ||
    !parseSignatureImageDataUrl(trimmed)
  ) {
    if (options.strict) {
      throw new Error('Signature must be a valid PNG or JPEG image under 5 MB.');
    }
    return null;
  }

  return trimmed;
}

export function readValidatedBackupFile(filePath: string): BackupPayload {
  let stats: fs.Stats;
  try {
    stats = fs.statSync(filePath);
  } catch {
    throw new Error('Selected backup file could not be accessed.');
  }

  if (!stats.isFile()) {
    throw new Error('Selected backup path is not a file.');
  }

  if (stats.size > MAX_BACKUP_FILE_BYTES) {
    throw new Error('Backup file exceeds the 50 MB maximum size limit.');
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Backup file is not valid JSON.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup file format.');
  }

  return parsed as BackupPayload;
}
