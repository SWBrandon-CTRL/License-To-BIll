import type { FuseConfig } from '@electron/fuses';

export interface AfterPackFuseContext {
  electronPlatformName: string;
  appOutDir: string;
  packager?: {
    executableName?: string;
    platformSpecificBuildOptions?: { executableName?: string };
    appInfo?: { productFilename?: string; productName?: string };
  };
}

export interface ApplyElectronFusesResult {
  binaryPath: string;
  platform: string;
  config: FuseConfig;
}

export function buildElectronFuseConfig(platform: string): FuseConfig;
export function resolvePackagedElectronPath(context: AfterPackFuseContext): string;
export function applyElectronFuses(
  context: AfterPackFuseContext,
): Promise<ApplyElectronFusesResult>;
