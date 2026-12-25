export interface BuildDebOptions {
  unpackedDir: string;
  outputPath: string;
  packageName: string;
  productName: string;
  executableName: string;
  version: string;
  arch: 'amd64' | 'arm64';
  maintainer: string;
  description: string;
  synopsis?: string;
  iconsDir?: string;
  fallbackIconPath?: string;
  mtime?: number;
}

export interface BuildDebResult {
  outputPath: string;
  sizeBytes: number;
  installedSizeKb: number;
  arch: 'amd64' | 'arm64';
}

export interface DebMaintainerManifest {
  author?: string;
  build?: {
    linux?: {
      maintainer?: string;
    };
  };
}

export const DEFAULT_DEB_MAINTAINER: string;
export function resolveDebMaintainer(pkg?: DebMaintainerManifest): string;
export function isElfBinary(buffer: Buffer): boolean;
export function buildPostInstScript(options: { executableName: string; installDir: string }): string;
export function buildPostRmScript(options: { executableName: string; installDir: string }): string;
export function buildDebPackage(options: BuildDebOptions): BuildDebResult;
