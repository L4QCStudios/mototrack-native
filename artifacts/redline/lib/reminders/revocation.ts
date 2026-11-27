import { detachRideReminderInstallation, type RideReminderInstallationProof } from '@workspace/api-client-react';

export type OwnedReminderInstallation = RideReminderInstallationProof & { owner: string | null; pushOwner?: string | null };

/** Revocation is a proof-only capability, including after the Clerk session expires. */
export async function revokeInstallation(installation: OwnedReminderInstallation, dismiss: () => Promise<void>) {
  if (installation.owner) await detachRideReminderInstallation({
    installation_id: installation.installation_id,
    installation_secret: installation.installation_secret,
  }, {
    // customFetch explicitly skips its token getter when an Authorization header is supplied.
    // An empty header sends no bearer credential; omit cookies as well, so stale auth cannot block cleanup.
    headers: { Authorization: '' },
    credentials: 'omit',
    signal: AbortSignal.timeout(10000),
  });
  installation.owner = null;
  installation.pushOwner = null;
  await dismiss();
}
