import type { PoolClient } from "pg";
import type { Row } from "./redline-models";
import { internalMediaId } from "./ride-access";

const reject = (message: string): never => { throw Object.assign(new Error(message), { status: 400 }); };

/** Link only the caller's uploads. Unchanged historical references may be retained. */
export async function prepareMedia(client: PoolClient, data: Row, owner: string, existing?: Row) {
  const keys = ["photos", "photo_url", "cover_url", "avatar_url", "rider_avatar", "author_avatar", "requester_avatar"];
  const previous = new Set<string>(keys.flatMap(key => {
    const value = existing?.[key];
    return (Array.isArray(value) ? value : [value]).map(internalMediaId).filter((id): id is string => !!id);
  }));
  for (const key of keys) {
    if (!Object.hasOwn(data, key)) continue;
    const entries: string[] = Array.isArray(data[key]) ? data[key] : [data[key]];
    const normalized: string[] = [];
    for (const url of entries) {
      const id = internalMediaId(url);
      if (!id) { normalized.push(url); continue; }
      if (!previous.has(id)) {
        const media = await client.query("SELECT id FROM redline_media WHERE id=$1 AND created_by_id=$2", [id, owner]);
        if (!media.rowCount) reject("Choose a photo you uploaded yourself.");
      }
      normalized.push(`/api/redline/media/${id}`);
    }
    data[key] = Array.isArray(data[key]) ? normalized : normalized[0];
  }
}
