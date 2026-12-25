import type { LicenseToBillApi } from '../shared/types';

declare global {
  const __APP_VERSION__: string;

  interface Window {
    licenseToBill: LicenseToBillApi;
  }
}

export {};
