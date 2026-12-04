import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';
import type { GeoPt } from '../types';
import type { Draft, RecordingRepository } from './model';

let database: SQLiteDatabase | null = null;
function db() {
  if (database) return database;
  database = openDatabaseSync('redline-recordings-v1.db');
  database.execSync(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS recording_control (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS recording_drafts (owner TEXT PRIMARY KEY, id TEXT NOT NULL, revision INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS recording_points (owner TEXT NOT NULL, id TEXT NOT NULL, n INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY(owner,id,n));
  `);
  return database;
}
export { db as recordingDatabase };
/** Each fix appends rows, never rewrites the growing GPS array. CAS protects another runtime. */
export const repository: RecordingRepository = {
  async activeOwner() { return db().getFirstSync<{ value: string | null }>("SELECT value FROM recording_control WHERE key='active'")?.value ?? null; },
  async activate(owner) { db().runSync("INSERT OR REPLACE INTO recording_control(key,value) VALUES('active',?)", owner); },
  async read(owner) {
    const row = db().getFirstSync<{ body: string }>('SELECT body FROM recording_drafts WHERE owner=?', owner);
    return row ? JSON.parse(row.body) as Draft : null;
  },
  async points(owner, id, after = 0) {
    return db().getAllSync<{ body: string }>('SELECT body FROM recording_points WHERE owner=? AND id=? AND n>? ORDER BY n', owner, id, after).map(row => JSON.parse(row.body) as GeoPt);
  },
  async write(draft, append, expectedRevision) {
    db().withTransactionSync(() => {
      const row = db().getFirstSync<{ revision: number }>('SELECT revision FROM recording_drafts WHERE owner=?', draft.owner);
      if ((row?.revision ?? null) !== expectedRevision) throw new Error('The recording changed in another session. Reopen Record to recover it.');
      db().runSync('INSERT OR REPLACE INTO recording_drafts(owner,id,revision,body) VALUES(?,?,?,?)', draft.owner, draft.id, draft.revision, JSON.stringify(draft));
      append.forEach((point, index) => db().runSync('INSERT INTO recording_points(owner,id,n,body) VALUES(?,?,?,?)', draft.owner, draft.id, draft.pointCount - append.length + index + 1, JSON.stringify(point)));
    });
  },
  async remove(owner, id) {
    db().withTransactionSync(() => {
      db().runSync('DELETE FROM recording_points WHERE owner=? AND id=?', owner, id);
      db().runSync('DELETE FROM recording_drafts WHERE owner=? AND id=?', owner, id);
    });
  },
};
