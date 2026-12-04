import { halt, ingest, newDraft, type Draft, type Fix, type RecordingRepository, type RideDetails } from './model';

/** All foreground controls and headless callbacks share this serialized durable state. */
export class RecordingEngine {
  private tail: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  constructor(readonly repository: RecordingRepository, private now: () => number = Date.now) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private run<T>(fn: () => Promise<T>): Promise<T> {
    const result = this.tail.then(fn);
    this.tail = result.catch(() => {});
    return result;
  }
  private async write(previous: Draft, next: Draft, append: Parameters<RecordingRepository['write']>[1] = []) {
    await this.repository.write(next, append, previous.revision);
    this.listeners.forEach(fn => fn());
    return next;
  }
  /** Merely hydrating never starts a location service. */
  select(owner: string | null, nativeStillRunning = false) {
    return this.run(async () => {
      const previous = await this.repository.activeOwner();
      const old = previous ? await this.repository.read(previous) : null;
      if (old?.status === 'recording' && (previous !== owner || !nativeStillRunning)) {
        const cutoff = Math.max(old.activeSince ?? old.startedAt, old.lastFixAt);
        await this.write(old, halt(old, Math.min(this.now(), cutoff), 'paused',
          'Recording was interrupted. Your captured route is kept; tap Resume to continue or Finish to save.'));
      }
      await this.repository.activate(owner);
      this.listeners.forEach(fn => fn());
      return owner ? this.repository.read(owner) : null;
    });
  }
  start(owner: string, id: string, mode: Draft['mode'], details: RideDetails) {
    return this.run(async () => {
      if (await this.repository.activeOwner() !== owner) throw new Error('Sign in again before recording.');
      if (await this.repository.read(owner)) throw new Error('Finish or discard your existing ride first.');
      const draft = newDraft(owner, id, this.now(), mode, details);
      await this.repository.write(draft, [], null);
      this.listeners.forEach(fn => fn());
      return draft;
    });
  }
  resume(owner: string, id: string, mode: Draft['mode']) {
    return this.mutate(owner, id, draft => {
      if (draft.status !== 'paused') throw new Error('This ride cannot be resumed.');
      return { ...draft, revision: draft.revision + 1, status: 'recording', mode,
        activeSince: this.now(), breakNext: true, speed: 0, interruption: null };
    });
  }
  private mutate(owner: string, id: string, fn: (draft: Draft) => Draft) {
    return this.run(async () => {
      if (await this.repository.activeOwner() !== owner) throw new Error('The signed-in rider changed.');
      const draft = await this.repository.read(owner);
      if (!draft || draft.id !== id) throw new Error('This recording is no longer active.');
      return this.write(draft, fn(draft));
    });
  }
  pause(owner: string, id: string, message: string | null = null) {
    return this.mutate(owner, id, draft => halt(draft, this.now(), draft.status === 'finished' ? 'finished' : 'paused', message));
  }
  finish(owner: string, id: string) {
    return this.mutate(owner, id, draft => halt(draft, this.now(), 'finished'));
  }
  details(owner: string, id: string, details: Partial<RideDetails>) {
    return this.mutate(owner, id, draft => {
      if (draft.savePayload) throw new Error('Retry the original save before editing this ride.');
      return { ...draft, details: { ...draft.details, ...details }, revision: draft.revision + 1 };
    });
  }
  /** Freeze the first save payload, including visibility, for response-loss retries. */
  prepareSave(owner: string, id: string, payload: Record<string, unknown>) {
    return this.mutate(owner, id, draft => {
      if (draft.status !== 'finished') throw new Error('Finish the ride before saving.');
      const details = draft.details;
      return { ...draft, revision: draft.revision + 1, savePayload: draft.savePayload ?? {
        ...payload, idempotency_key: draft.id,
        title: details.title.trim() || details.type + ' ride', ride_type: details.type,
        visibility: details.visibility, weather: details.weather, road_conditions: details.cond,
        notes: details.notes.trim(), photos: details.photos,
        ...(details.bikeSel ? { motorcycle_id: details.bikeSel } : {}),
      } };
    });
  }
  accept(fixes: Fix[]) {
    return this.run(async () => {
      const owner = await this.repository.activeOwner();
      const draft = owner ? await this.repository.read(owner) : null;
      if (!draft || draft.status !== 'recording') return;
      if (draft.pointCount >= 100000) throw new Error('This recording reached its GPS point limit. Finish and save it before starting another ride.');
      const result = ingest(draft, fixes, this.now());
      if (result.draft !== draft) await this.write(draft, result.draft, result.append);
    });
  }
  clear(owner: string, id: string) {
    return this.run(async () => {
      if (await this.repository.activeOwner() !== owner) throw new Error('The signed-in rider changed.');
      const draft = await this.repository.read(owner);
      if (draft?.id !== id) throw new Error('This recording is no longer active.');
      if (draft.status === 'recording') throw new Error('Stop recording before clearing the draft.');
      await this.repository.remove(owner, id);
      this.listeners.forEach(fn => fn());
    });
  }
  flush() { return this.tail; }
}
