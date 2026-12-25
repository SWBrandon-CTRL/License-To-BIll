export interface EmbedIconBufferResult {
  buffer: Buffer;
  iconCount: number;
  iconGroupIds: Array<string | number>;
}

export interface EmbedWindowsExecutableIconOptions {
  exePath: string;
  icoPath: string;
}

export interface EmbedWindowsExecutableIconResult {
  exePath: string;
  iconCount: number;
  iconGroupIds: Array<string | number>;
}

export interface AfterPackContext {
  electronPlatformName: string;
  appOutDir: string;
  packager?: {
    projectDir?: string;
    appInfo?: { productFilename?: string };
    getIconPath?: () => Promise<string | null | undefined>;
  };
}

export interface AfterPackResult {
  patched: boolean;
  exePath?: string;
  iconCount?: number;
  iconGroupIds?: Array<string | number>;
}

export function embedIconInPeBuffer(
  exeBytes: Buffer | Uint8Array,
  icoBytes: Buffer | Uint8Array,
): EmbedIconBufferResult;

export function embedWindowsExecutableIcon(
  options: EmbedWindowsExecutableIconOptions,
): EmbedWindowsExecutableIconResult;

export function runAfterPack(context: AfterPackContext): Promise<AfterPackResult>;
