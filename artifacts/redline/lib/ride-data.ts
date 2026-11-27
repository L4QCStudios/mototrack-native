import { getRecordingSnapshot, stopRecordingForSignOut } from './recording/runtime';
import { repository } from './recording/repository';
import { purgeOutbox } from './recording/outbox-provider';
import { forgetCleanupProof } from './device-cleanup';
/** Call only AFTER the server acknowledges the user's permanent account deletion. */
export async function purgeLocalRideData(owner: string) {
  if (getRecordingSnapshot().owner === owner) await stopRecordingForSignOut();
  await purgeOutbox(owner);
  const draft = await repository.read(owner);
  if (draft) await repository.remove(owner, draft.id);
  await forgetCleanupProof(owner);
}
