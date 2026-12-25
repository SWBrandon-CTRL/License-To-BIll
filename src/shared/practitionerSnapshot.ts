import type { Invoice, Practitioner } from './types';

export interface EffectivePractitionerProfile {
  fullName: string;
  credentials: string;
  ocswsswNumber: string;
  address: string;
  phone: string;
  email: string;
  signatureDataUrl: string | null;
}

export type PractitionerSnapshotSource = Pick<
  Invoice,
  | 'practitionerSnapshotLocked'
  | 'practitionerNameSnapshot'
  | 'practitionerCredentialsSnapshot'
  | 'practitionerOcswsswSnapshot'
  | 'practitionerAddressSnapshot'
  | 'practitionerPhoneSnapshot'
  | 'practitionerEmailSnapshot'
  | 'practitionerSignatureSnapshot'
>;

export type LivePractitionerProfile = Pick<
  Practitioner,
  'fullName' | 'credentials' | 'ocswsswNumber' | 'address' | 'phone' | 'email' | 'signatureDataUrl'
>;

export function resolveEffectivePractitioner(
  invoice: PractitionerSnapshotSource | null | undefined,
  livePractitioner: LivePractitionerProfile,
): EffectivePractitionerProfile {
  if (invoice?.practitionerSnapshotLocked) {
    return {
      fullName: invoice.practitionerNameSnapshot ?? '',
      credentials: invoice.practitionerCredentialsSnapshot ?? '',
      ocswsswNumber: invoice.practitionerOcswsswSnapshot ?? '',
      address: invoice.practitionerAddressSnapshot ?? '',
      phone: invoice.practitionerPhoneSnapshot ?? '',
      email: invoice.practitionerEmailSnapshot ?? '',
      signatureDataUrl: invoice.practitionerSignatureSnapshot ?? null,
    };
  }

  return {
    fullName: livePractitioner.fullName,
    credentials: livePractitioner.credentials,
    ocswsswNumber: livePractitioner.ocswsswNumber,
    address: livePractitioner.address,
    phone: livePractitioner.phone,
    email: livePractitioner.email,
    signatureDataUrl: livePractitioner.signatureDataUrl,
  };
}
