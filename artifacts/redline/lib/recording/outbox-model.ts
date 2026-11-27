import type { GeoPt } from '../types';
export type UploadState = 'pending' | 'uploading' | 'failed' | 'synced' | 'expired';
export type Upload = {
  owner: string; key: string; title: string; createdAt: number; endedAt: number; state: UploadState;
  uploadId: string | null; offset: number; remoteId: string | null; error: string | null;
  attempts: number; retryAt: number; discarded: boolean;
};
export type StoredUpload = Upload & { payload: Record<string, unknown> };
export type UploadStore = {
  list(owner: string): Promise<Upload[]>;
  get(owner: string, key: string): Promise<StoredUpload | null>;
  put(value: StoredUpload): Promise<void>;
  patch(owner: string, key: string, patch: Partial<Upload>): Promise<void>;
  forget(owner: string, key: string): Promise<void>;
  clearOwner(owner: string): Promise<void>;
  expire(owner: string, before: number): Promise<void>;
};
export type UploadApi = {
  begin(owner: string, key: string, count: number, endedAt: number): Promise<string>;
  points(owner: string, id: string, offset: number, points: GeoPt[]): Promise<void>;
  finish(owner: string, payload: Record<string, unknown>): Promise<{ id?: string; discarded?: boolean }>;
};
export class RideOutbox {
  private owner: string | null = null;
  private epoch = 0;
  private work: Promise<void> | null = null;
  constructor(readonly store: UploadStore, readonly api: UploadApi, private changed = () => {}, private now = Date.now) {}
  select(owner: string | null) { this.owner = owner; this.epoch++; }
  async enqueue(owner: string, payload: Record<string, unknown>) {
    if (owner !== this.owner) throw new Error('Sign in again before saving this ride.');
    const key = payload.idempotency_key;
    if (typeof key !== 'string' || !key) throw new Error('The original recording key is missing. Your draft is kept.');
    const points = (payload.route_points ?? []) as GeoPt[];
    await this.store.put({ owner, key, title: String(payload.title ?? 'Ride'), createdAt: this.now(),
      endedAt: points.at(-1)?.t ?? this.now(), state: 'pending', uploadId: null, offset: 0, remoteId: null,
      error: null, attempts: 0, retryAt: 0, discarded: false, payload });
    this.changed(); return key;
  }
  async retry(owner: string, key: string) {
    if (owner !== this.owner) return;
    const row = await this.store.get(owner, key);
    if (row && row.state !== 'expired' && row.state !== 'synced') await this.store.patch(owner, key, { state: 'pending', error: null, retryAt: 0 });
    this.changed();
  }
  async flush() {
    if (this.work) return this.work;
    const who = this.owner, epoch = this.epoch;
    const alive = () => this.owner === who && this.epoch === epoch;
    const run = async () => {
      if (!who) return;
      await this.store.expire(who, this.now() - 90 * 86400_000);
      const rows = await this.store.list(who);
      for (const meta of rows) {
        if (!alive()) break;
        if (!['pending', 'uploading'].includes(meta.state) || meta.retryAt > this.now()) continue;
        const row = await this.store.get(who, meta.key);
        if (!row) continue;
        try {
          await this.store.patch(who, row.key, { state: 'uploading', error: null }); this.changed();
          const points = (row.payload.route_points ?? []) as GeoPt[];
          let id = row.uploadId;
          if (!id) {
            id = await this.api.begin(who, row.key, points.length, row.endedAt);
            if (!alive()) break;
            await this.store.patch(who, row.key, { uploadId: id });
          }
          for (let offset = row.offset; offset < points.length; offset += 1000) {
            if (!alive()) break;
            await this.api.points(who, id, offset, points.slice(offset, offset + 1000));
            if (!alive()) break;
            await this.store.patch(who, row.key, { offset: Math.min(points.length, offset + 1000) });
          }
          if (!alive()) break;
          const { route_points: _raw, trace: _legacyTrace, ...metadata } = row.payload;
          const result = await this.api.finish(who, { ...metadata, upload_id: id });
          if (!result.id && !result.discarded) throw new Error('The server did not confirm this save. Retry syncing safely.');
          await this.store.patch(who, row.key, { state: 'synced', remoteId: result.id ?? null,
            discarded: !!result.discarded, error: null, retryAt: 0 });
          // Keep the summary, not another permanent local raw GPS copy.
          await this.store.expire(who, this.now() - 90 * 86400_000);
        } catch (error: any) {
          if (!alive()) break;
          const status = error.status ?? error.response?.status;
          const transient = !status || status >= 500 || status === 408 || status === 429 || status === 404;
          await this.store.patch(who, row.key, { state: transient ? 'pending' : 'failed', attempts: row.attempts + 1,
            error: status === 401 ? 'Sign in to this account again to sync.' : status === 409 ? 'Ride allowance or upload conflict. Your GPS is kept; check ride options, then retry.'
              : error.message || 'Connection lost. Your ride is kept on this device.',
            retryAt: this.now() + Math.min(900000, 5000 * 2 ** Math.min(row.attempts, 7)),
            ...(status === 404 ? { uploadId: null, offset: 0 } : {}) });
          if (transient) break; // do not retry every queued ride against the same unavailable server
        }
        this.changed();
      }
    };
    this.work = run().finally(() => { this.work = null; this.changed(); });
    return this.work;
  }
}
