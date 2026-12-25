import { describe, expect, it } from 'vitest';
import { LicenseToBillDatabase } from '../src/main/db/database';
import {
  isCompatibleOsPath,
  resolveBackupExportFolder,
  resolveDefaultDownloadsFolder,
  resolveEffectiveExportFolder,
} from '../src/shared/platformPath';

describe('Cross-OS path safety & backup restore', () => {
  it('resolves the OS Downloads folder with safe fallback across Windows and Linux/Chromebook', () => {
    expect(
      resolveDefaultDownloadsFolder('C:\\Users\\alex\\Downloads', 'C:\\Users\\alex', 'win32'),
    ).toBe('C:\\Users\\alex\\Downloads');
    expect(
      resolveDefaultDownloadsFolder('  C:\\Users\\alex\\Downloads  ', 'C:\\Users\\alex', 'win32'),
    ).toBe('C:\\Users\\alex\\Downloads');
    expect(resolveDefaultDownloadsFolder('', 'C:\\Users\\alex', 'win32')).toBe(
      'C:\\Users\\alex\\Downloads',
    );
    expect(resolveDefaultDownloadsFolder(null, 'C:\\Users\\alex\\', 'win32')).toBe(
      'C:\\Users\\alex\\Downloads',
    );

    expect(
      resolveDefaultDownloadsFolder('/home/alex/Downloads', '/home/alex', 'linux'),
    ).toBe('/home/alex/Downloads');
    expect(
      resolveDefaultDownloadsFolder('/mnt/chromeos/MyFiles/Downloads', '/home/alex', 'linux'),
    ).toBe('/mnt/chromeos/MyFiles/Downloads');
    expect(resolveDefaultDownloadsFolder('', '/home/alex', 'linux')).toBe('/home/alex/Downloads');
    expect(resolveDefaultDownloadsFolder(undefined, '/home/alex/', 'linux')).toBe(
      '/home/alex/Downloads',
    );
    expect(
      resolveDefaultDownloadsFolder('C:\\Users\\alex\\Downloads', '/home/alex', 'linux'),
    ).toBe('/home/alex/Downloads');
  });

  it('validates Windows vs Linux/Chromebook POSIX paths accurately', () => {
    expect(isCompatibleOsPath('C:\\Users\\alex\\Downloads', 'win32')).toBe(true);
    expect(isCompatibleOsPath('D:/Practice/Invoices', 'win32')).toBe(true);
    expect(isCompatibleOsPath('\\\\NAS\\Share\\Invoices', 'win32')).toBe(false);
    expect(isCompatibleOsPath('C:\\Users\\alex\\..\\Windows', 'win32')).toBe(false);
    expect(isCompatibleOsPath('/home/alex/Downloads', 'win32')).toBe(false);
    expect(isCompatibleOsPath('/mnt/chromeos/MyFiles/Downloads', 'win32')).toBe(false);
    expect(isCompatibleOsPath('Downloads', 'win32')).toBe(false);

    expect(isCompatibleOsPath('/home/alex/Downloads', 'linux')).toBe(true);
    expect(isCompatibleOsPath('/mnt/chromeos/MyFiles/Downloads', 'linux')).toBe(true);
    expect(isCompatibleOsPath('C:\\Users\\alex\\Downloads', 'linux')).toBe(false);
    expect(isCompatibleOsPath('\\\\NAS\\Share\\Invoices', 'linux')).toBe(false);
    expect(isCompatibleOsPath('Downloads', 'linux')).toBe(false);
    expect(isCompatibleOsPath('   ', 'linux')).toBe(false);
    expect(isCompatibleOsPath('', 'linux')).toBe(false);
    expect(isCompatibleOsPath(null, 'win32')).toBe(false);
    expect(isCompatibleOsPath(undefined, 'linux')).toBe(false);
  });

  it('falls back to OS Downloads when unconfigured or resolving foreign-OS export folders', () => {
    const winDownloads = 'C:\\Users\\alex\\Downloads';
    const linuxDownloads = '/home/alex/Downloads';

    // Default Downloads fallback when no custom folder is configured
    expect(resolveEffectiveExportFolder(null, winDownloads, 'win32')).toBe(winDownloads);
    expect(resolveEffectiveExportFolder(undefined, linuxDownloads, 'linux')).toBe(linuxDownloads);
    expect(resolveEffectiveExportFolder('   ', linuxDownloads, 'linux')).toBe(linuxDownloads);

    // Valid same-OS custom folders take precedence over Downloads
    expect(
      resolveEffectiveExportFolder('  C:\\Users\\alex\\OneDrive\\Invoices  ', winDownloads, 'win32'),
    ).toBe('C:\\Users\\alex\\OneDrive\\Invoices');
    expect(
      resolveEffectiveExportFolder('/home/alex/Billing/Invoices', linuxDownloads, 'linux'),
    ).toBe('/home/alex/Billing/Invoices');

    // Foreign-OS configured folders safely fall back to OS Downloads
    expect(
      resolveEffectiveExportFolder('C:\\Users\\alex\\Invoices', linuxDownloads, 'linux'),
    ).toBe(linuxDownloads);
    expect(
      resolveEffectiveExportFolder('/home/alex/Invoices', winDownloads, 'win32'),
    ).toBe(winDownloads);

    // Backup restore folder resolution preserves same-OS incoming, else current device, else null (Downloads)
    expect(
      resolveBackupExportFolder(
        'C:\\Users\\alex\\OneDrive\\Invoices',
        '/home/alex/Billing',
        'linux',
      ),
    ).toBe('/home/alex/Billing');
    expect(
      resolveBackupExportFolder('C:\\Users\\alex\\Invoices', null, 'linux'),
    ).toBeNull();
    expect(
      resolveBackupExportFolder(
        '/home/alex/Billing/Invoices',
        '/home/alex/OldFolder',
        'linux',
      ),
    ).toBe('/home/alex/Billing/Invoices');
    expect(
      resolveBackupExportFolder(
        'C:\\Users\\alex\\Billing\\Invoices',
        'C:\\Users\\alex\\OldFolder',
        'win32',
      ),
    ).toBe('C:\\Users\\alex\\Billing\\Invoices');
  });

  it('reverts to OS Downloads when a custom PDF export folder is reset to null', async () => {
    const db = await LicenseToBillDatabase.open(':memory:');
    try {
      const initial = db.getPractitioner();
      const customWinFolder = 'C:\\Users\\alex\\Accounting\\Invoices';
      const winDownloads = 'C:\\Users\\alex\\Downloads';
      const linuxDownloads = '/home/alex/Downloads';

      const withCustom = db.updatePractitioner({
        ...initial,
        pdfExportFolder: customWinFolder,
      });
      expect(withCustom.pdfExportFolder).toBe(customWinFolder);
      expect(resolveEffectiveExportFolder(withCustom.pdfExportFolder, winDownloads, 'win32')).toBe(
        customWinFolder,
      );

      // Simulate clicking "Reset to Downloads" in Settings
      const afterReset = db.updatePractitioner({
        ...withCustom,
        pdfExportFolder: null,
      });
      expect(afterReset.pdfExportFolder).toBeNull();
      expect(resolveEffectiveExportFolder(afterReset.pdfExportFolder, winDownloads, 'win32')).toBe(
        winDownloads,
      );
      expect(
        resolveEffectiveExportFolder(afterReset.pdfExportFolder, linuxDownloads, 'linux'),
      ).toBe(linuxDownloads);
    } finally {
      db.close();
    }
  });

  it('preserves valid same-OS custom export folders and ignores foreign-OS paths on Windows <-> Linux/Chromebook restore', async () => {
    const winDb = await LicenseToBillDatabase.open(':memory:');
    const linuxDb = await LicenseToBillDatabase.open(':memory:');
    const sameOsWinDb = await LicenseToBillDatabase.open(':memory:');
    const sameOsLinuxDb = await LicenseToBillDatabase.open(':memory:');
    const freshChromebook = await LicenseToBillDatabase.open(':memory:');
    const freshWindows = await LicenseToBillDatabase.open(':memory:');
    try {
      const winDownloads = 'C:\\Users\\alex\\Downloads';
      const linuxDownloads = '/home/alex/Downloads';
      const winCustomFolder = 'C:\\Users\\alex\\OneDrive\\Billing\\Invoices';
      const winPdfPath =
        'C:\\Users\\alex\\OneDrive\\Billing\\Invoices\\LTB-2026-12-001_Harbour-Counselling.pdf';

      const prac = winDb.getPractitioner();
      winDb.updatePractitioner({
        ...prac,
        pdfExportFolder: winCustomFolder,
      });
      const agency = winDb.saveAgency({
        name: 'Harbour Counselling',
        address: '100 Harbour St',
        email: 'billing@harbour.example',
        notes: '',
        defaultPayoutSplit: 50,
        taxEnabled: false,
        taxLabel: 'HST',
        taxRatePercent: 13,
        taxNumber: '',
        rateTiers: [
          {
            name: 'Standard Session',
            billingType: 'hourly',
            grossRateCents: 16000,
            payoutSplitOverride: null,
          },
        ],
        signatories: [],
      });
      const inv = winDb.saveInvoice({
        agencyId: agency.id,
        billingYear: 2026,
        billingMonth: 12,
        issueDate: '2026-12-16',
        paymentTerms: 'Net 15',
        notes: '',
        includePractitionerSignature: true,
        lineItems: [
          {
            rateTierId: agency.rateTiers[0].id,
            rateTierName: agency.rateTiers[0].name,
            serviceNote: '',
            billingType: 'hourly',
            quantity: 4,
            grossRateCents: 16000,
            payoutSplitPercent: 50,
          },
        ],
      });
      winDb.recordExportedPdfPath(inv.id, winPdfPath);

      const winBackup = winDb.exportBackupPayload();

      // Same-OS Windows -> Windows restore preserves custom Windows export folder & lastExportedPath
      sameOsWinDb.restoreBackupPayload(winBackup, 'win32');
      expect(sameOsWinDb.getPractitioner().pdfExportFolder).toBe(winCustomFolder);
      expect(sameOsWinDb.getInvoice(inv.id)?.lastExportedPath).toBe(winPdfPath);

      // Cross-OS Windows -> Chromebook with local Linux folder preserves Linux folder & strips Windows PDF path
      const linuxCustomFolder = '/home/alex/Billing';
      const linuxPrac = linuxDb.getPractitioner();
      linuxDb.updatePractitioner({
        ...linuxPrac,
        pdfExportFolder: linuxCustomFolder,
      });
      linuxDb.restoreBackupPayload(winBackup, 'linux');
      expect(linuxDb.getPractitioner().pdfExportFolder).toBe(linuxCustomFolder);
      expect(linuxDb.getInvoice(inv.id)?.lastExportedPath).toBeNull();

      // Cross-OS Windows -> fresh Chromebook with no custom folder resets to null (Downloads default)
      freshChromebook.restoreBackupPayload(winBackup, 'linux');
      expect(freshChromebook.getPractitioner().pdfExportFolder).toBeNull();
      expect(
        resolveEffectiveExportFolder(
          freshChromebook.getPractitioner().pdfExportFolder,
          linuxDownloads,
          'linux',
        ),
      ).toBe(linuxDownloads);

      // Now test reverse direction: Linux/Chromebook -> Windows & Linux/Chromebook -> Linux/Chromebook
      const linuxPdfPath = '/home/alex/Billing/LTB-2026-12-001_Harbour-Counselling.pdf';
      linuxDb.recordExportedPdfPath(inv.id, linuxPdfPath);
      const linuxBackup = linuxDb.exportBackupPayload();

      // Same-OS Linux -> Linux preserves custom Linux folder & lastExportedPath
      sameOsLinuxDb.restoreBackupPayload(linuxBackup, 'linux');
      expect(sameOsLinuxDb.getPractitioner().pdfExportFolder).toBe(linuxCustomFolder);
      expect(sameOsLinuxDb.getInvoice(inv.id)?.lastExportedPath).toBe(linuxPdfPath);

      // Cross-OS Linux -> Windows with existing Windows custom folder preserves Windows folder
      sameOsWinDb.restoreBackupPayload(linuxBackup, 'win32');
      expect(sameOsWinDb.getPractitioner().pdfExportFolder).toBe(winCustomFolder);
      expect(sameOsWinDb.getInvoice(inv.id)?.lastExportedPath).toBeNull();

      // Cross-OS Linux -> fresh Windows with no custom folder resets to null (Windows Downloads default)
      freshWindows.restoreBackupPayload(linuxBackup, 'win32');
      expect(freshWindows.getPractitioner().pdfExportFolder).toBeNull();
      expect(
        resolveEffectiveExportFolder(
          freshWindows.getPractitioner().pdfExportFolder,
          winDownloads,
          'win32',
        ),
      ).toBe(winDownloads);
    } finally {
      winDb.close();
      linuxDb.close();
      sameOsWinDb.close();
      sameOsLinuxDb.close();
      freshChromebook.close();
      freshWindows.close();
    }
  });
});
