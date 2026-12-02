import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import express from "express";
import sharp from "sharp";
import { pool } from "@workspace/db";
import router from "./redline";
import { normalizedCommunityPhoto, screenSharedContent, setTestCommunityScanner, sharedContent, type ScreeningInput } from "../lib/community-screening";
import { inTransaction } from "../lib/social/store";
import { removeAccount } from "../lib/social/actions";

test("community review keeps private data local, denies ordinary riders, and records reversible moderation", async t => {
  assert.equal(process.env.NODE_ENV, "test");
  const ids = Array.from({ length: 4 }, () => "safety-fixture-" + randomUUID());
  const [author, reader, moderator, liveOwner] = ids as [string, string, string, string];
  const parentId = randomUUID(), mediaId = randomUUID(), eventId = randomUUID();
  const auditIds = new Set<string>();
  const captureAudits = async () => {
    const rows = (await pool.query("SELECT id FROM community_moderation_audit WHERE reviewer_id=ANY($1::text[]) OR target_id=ANY($1::text[])", [ids])).rows;
    for (const row of rows) auditIds.add(row.id);
  };
  const calls: ScreeningInput[] = [];
  const fixtureScanner = async (input: ScreeningInput) => {
    calls.push(input);
    if (input.text.includes("PROVIDER_FAILURE")) throw new Error("Simulated provider failure");
    return input.text.includes("REVIEW_ME") ? { allowed: false, category: "harassment" as const } : { allowed: true, category: "clear" as const };
  };
  setTestCommunityScanner(fixtureScanner);
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use((req, _res, next) => {
    Object.assign(req, {
      auth: Object.assign(() => ({ userId: req.header("x-fixture-viewer") || null, tokenType: "session_token" }),
        { [Symbol.for("@clerk/express.auth")]: true }), log: { error() {} },
    }); next();
  });
  app.use("/api/redline", router);
  const server = createServer(app).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/redline`;
  const request = async (path: string, uid: string | null, method = "GET", body?: unknown) => {
    const response = await fetch(base + path, { method, headers: {
      "Content-Type": "application/json", ...(uid ? { "x-fixture-viewer": uid } : {}),
    }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: response.status === 204 ? null : await response.json() as any };
  };
  const post = (path: string, uid: string, body: unknown) => request(path, uid, "POST", body);
  const blockedBy = async (pid: number, count: number) => {
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      const rows = (await pool.query(`WITH RECURSIVE waiting(pid) AS (
        SELECT pid FROM pg_stat_activity WHERE $1::int=ANY(pg_blocking_pids(pid))
        UNION SELECT a.pid FROM pg_stat_activity a JOIN waiting w ON w.pid=ANY(pg_blocking_pids(a.pid))
      ) SELECT pid FROM waiting`, [pid])).rows;
      if (rows.length >= count) return rows.map(row => row.pid as number);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail("Fixture requests did not reach the expected database barrier");
  };
  let heldRide: any, heldComment: any, report: any, privateRideId: string, auditId: string;
  try {
    const photo = await sharp({ create: { width: 16, height: 16, channels: 3, background: "#cccccc" } }).jpeg().withMetadata().toBuffer();
    for (const id of ids) {
      await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Safety fixture')", [id, id + "@example.invalid"]);
      await pool.query("INSERT INTO riders(id,created_by_id,display_name,handle,friend_code) VALUES($1,$1,'Safety fixture',$1,$1)", [id]);
      await pool.query("INSERT INTO privacy_settings(owner_id,birth_date,onboarding_done) VALUES($1,'1990-01-01',true)", [id]);
    }
    await pool.query("INSERT INTO community_reviewers(user_id) VALUES($1)", [moderator]);
    await pool.query("INSERT INTO rides(id,created_by_id,title,ride_date,visibility,distance_mi,duration_min) VALUES($1,$2,'Safe public fixture',CURRENT_DATE,'public',1,2)", [parentId, author]);
    await pool.query("INSERT INTO redline_media(id,created_by_id,mime,base64) VALUES($1,$2,'image/jpeg',$3)", [mediaId, author, photo.toString("base64")]);
    await pool.query("UPDATE riders SET avatar_url=$2 WHERE created_by_id=$1", [author, "/api/redline/media/" + mediaId]);
    await pool.query(`INSERT INTO events(id,created_by_id,title,event_date,location_lat,location_lng,timezone)
      VALUES($1,$2,'Safe fixture event','2099-06-01',41,-112,'America/Denver')`, [eventId, author]);
    await t.test("ordinary rider and guest cannot inspect reports or grant themselves a role", async () => {
      assert.equal((await request("/moderation/access", reader)).body.authorized, false);
      assert.equal((await request("/moderation/reports", reader)).status, 403);
      assert.equal((await request("/moderation/reports", null)).status, 401);
      assert.equal((await post("/moderation/reports/missing", reader, { action: "restrict", role: "moderator", reason: "Fixture", version: 0, request_key: randomUUID() })).status, 403);
      assert.equal((await request("/moderation/access", moderator)).body.authorized, true);
    });
    await t.test("provider inputs exclude GPS, contacts and private ride drafts; EXIF is stripped", async () => {
      const privateInput = { title: "PRIVATE_DRAFT_SENTINEL", visibility: "private", notes: "Never send this draft", ride_date: "2026-12-01", distance_mi: 0.4, duration_min: 2 };
      const before = calls.length;
      const saved = await post("/entities/Ride", author, privateInput);
      assert.equal(saved.status, 201); privateRideId = saved.body.id;
      assert.equal(calls.length, before);
      const input = sharedContent("Ride", { title: "Coffee ride", route_points: [{ lat: 41, lng: -112 }], email: "PRIVATE_EMAIL", birth_date: "PRIVATE_BIRTHDAY" });
      assert.equal(input.text, "title: Coffee ride");
      assert(!JSON.stringify(input).includes("PRIVATE_"));
      assert((await sharp(photo).metadata()).exif);
      const normalized = await normalizedCommunityPhoto(photo);
      assert.equal((await sharp(normalized).metadata()).exif, undefined);
    });
    await t.test("a flagged ride saves privately and retains recording data without publishing", async () => {
      const result = await post("/entities/Ride", author, {
        title: "REVIEW_ME recorded ride", visibility: "public", ride_date: "2026-12-01",
        distance_mi: 0.7, duration_min: 2, notes: "Fixture", idempotency_key: randomUUID(),
      });
      assert.equal(result.status, 201);
      heldRide = result.body;
      assert.equal(heldRide.visibility, "private");
      assert.equal(typeof heldRide.community_review_id, "string");
      const stored = (await pool.query("SELECT * FROM rides WHERE id=$1", [heldRide.id])).rows[0];
      assert.equal(stored.distance_mi, 0.7); assert.equal(stored.is_deleted, false);
      assert.equal((await request("/entities/Ride/" + heldRide.id, reader)).status, 404);
      assert.equal((await request("/entities/Ride/" + heldRide.id, author)).status, 200);
    });
    await t.test("flagged comments and unavailable screening never publish; owner lists cannot leak other submissions", async () => {
      assert.equal((await post("/entities/RideComment", author, { ride_id: parentId, body: "REVIEW_ME comment" })).status, 422);
      assert.equal((await post("/entities/RideComment", reader, { ride_id: parentId, body: "PROVIDER_FAILURE fixture" })).status, 422);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM ride_comments WHERE ride_id=$1", [parentId])).rows[0].n, 0);
      const own = (await request("/moderation/content", reader)).body.reviews;
      assert.equal(own.length, 1); assert.match(own[0].summary, /PROVIDER_FAILURE/);
      const all = (await request("/moderation/content", moderator)).body.reviews;
      heldComment = all.find((r: any) => r.summary.includes("REVIEW_ME comment"));
      assert(heldComment);
      assert(!JSON.stringify(all).includes("@example.invalid"));
      assert(!JSON.stringify(all).includes("birth_date"));
    });
    await t.test("private garage service edits do not resubmit unchanged display photos or text", async () => {
      const bike = randomUUID(), before = calls.length;
      await pool.query(`INSERT INTO motorcycles(id,created_by_id,nickname,make,model,photo_url,is_primary)
        VALUES($1,$2,'Fixture display','Fixture','Fixture','https://example.invalid/legacy-photo.jpg',true)`, [bike, author]);
      const result = await request("/entities/Motorcycle/" + bike, author, "PATCH", { oil_change_mi: 25, notes: "PRIVATE_SERVICE_NOTE_SENTINEL" });
      assert.equal(result.status, 200);
      assert.equal(calls.length, before);
      assert.equal(result.body.oil_change_mi, 25);
    });
    await t.test("photo ownership is checked before screening; review photos require case ownership or moderator access", async () => {
      const before = calls.length;
      assert.equal((await post("/entities/Event", reader, { title: "Photo theft fixture", event_date: "2099-06-01", cover_url: "/api/redline/media/" + mediaId })).status, 400);
      assert.equal(calls.length, before);
      const review = await screenSharedContent(author, "Rider", { display_name: "REVIEW_ME photo", avatar_url: "/api/redline/media/" + mediaId });
      const path = `/moderation/content/${review.id}/photo/${mediaId}`;
      const foreign = await fetch(base + path, { headers: { "x-fixture-viewer": reader } });
      assert.equal(foreign.status, 404);
      const own = await fetch(base + path, { headers: { "x-fixture-viewer": author } });
      assert.equal(own.status, 200);
      assert.equal((await sharp(Buffer.from(await own.arrayBuffer())).metadata()).exif, undefined);
    });
    await t.test("content approval is authorized, idempotent, version checked and never auto-publishes", async () => {
      const data = { action: "approve", reason: "Reviewed fixture text", version: heldComment.version, request_key: randomUUID() };
      assert.equal((await post("/moderation/content/" + heldComment.id, reader, data)).status, 403);
      const first = await post("/moderation/content/" + heldComment.id, moderator, data);
      assert.equal(first.status, 200);
      auditId = first.body.id;
      assert.deepEqual((await post("/moderation/content/" + heldComment.id, moderator, data)).body, first.body);
      assert.equal((await post("/moderation/content/" + heldComment.id, moderator, { ...data, reason: "Different request" })).status, 409);
      assert.equal((await post("/moderation/content/" + heldComment.id, moderator, { ...data, action: "reject", request_key: randomUUID() })).status, 409);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM ride_comments WHERE ride_id=$1", [parentId])).rows[0].n, 0);
      const callsBefore = calls.length;
      assert.equal((await post("/entities/RideComment", author, { ride_id: parentId, body: "REVIEW_ME comment" })).status, 201);
      assert.equal(calls.length, callsBefore);
      assert.equal((await pool.query("SELECT visibility FROM rides WHERE id=$1", [heldRide.id])).rows[0].visibility, "private");
      await pool.query("DELETE FROM community_reviewers WHERE user_id=$1", [moderator]);
      assert.equal((await post("/moderation/content/" + heldComment.id, moderator, data)).status, 403);
      await pool.query("INSERT INTO community_reviewers(user_id) VALUES($1)", [moderator]);
    });
    await t.test("duplicate reports have one confirmed receipt and a minimally exposed moderator preview", async () => {
      const body = { kind: "report", target_id: author, reason: "Fixture content report" };
      const first = await post("/social/action", reader, body);
      assert.equal(first.status, 200); assert.equal((await post("/social/action", reader, body)).body.id, first.body.id);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rider_reports WHERE owner_id=$1", [reader])).rows[0].n, 1);
      report = (await request("/moderation/reports", moderator)).body.reports.find((r: any) => r.id === first.body.id);
      assert(report);
      assert(!JSON.stringify(report).includes("owner_id"));
      assert(!JSON.stringify(report).includes("@example.invalid"));
      assert(!JSON.stringify(report).includes("route_points"));
    });
    await t.test("restriction hides public rides, profiles, photos and events but preserves owner data; closed reports can restore sharing", async () => {
      assert.equal((await request("/entities/Ride/" + parentId, reader)).status, 200);
      assert.equal((await fetch(base + "/media/" + mediaId, { headers: { "x-fixture-viewer": author } })).status, 200);
      const data = { action: "restrict", reason: "Fixture restriction", version: report.review_version, request_key: randomUUID() };
      assert.equal((await post("/moderation/reports/" + report.id, moderator, data)).status, 200);
      assert.equal((await request("/entities/Ride/" + parentId, reader)).status, 404);
      assert.equal((await request("/entities/Ride/" + parentId, null)).status, 404);
      assert.equal((await request("/entities/Ride/" + parentId, author)).status, 200);
      assert.equal((await request("/entities/Event/" + eventId, reader)).status, 404);
      assert(!(await request("/nearby-events?lat=41&lng=-112", reader)).body.items.some((e: any) => e.id === eventId));
      assert.equal((await fetch(base + "/media/" + mediaId, { headers: { "x-fixture-viewer": reader } })).status, 404);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM rides WHERE id=$1", [parentId])).rows[0].n, 1);
      assert.equal((await post("/moderation/reports/" + report.id, moderator, { action: "restore", reason: "Fixture restored after review", version: data.version + 1, request_key: randomUUID() })).status, 200);
      assert.equal((await request("/entities/Ride/" + parentId, reader)).status, 200);
      assert.equal((await pool.query("SELECT visibility FROM rides WHERE id=$1", [heldRide.id])).rows[0].visibility, "private");
    });
    await t.test("a decision on one case invalidates stale decisions on other cases for that account", async () => {
      const first = await post("/social/action", reader, { kind: "report", target_id: author, reason: "Fixture parallel case one" });
      const second = await post("/social/action", moderator, { kind: "report", target_id: author, reason: "Fixture parallel case two" });
      assert.equal(first.status, 200); assert.equal(second.status, 200);
      const cases = (await request("/moderation/reports", moderator)).body.reports;
      const a = cases.find((row: any) => row.id === first.body.id), b = cases.find((row: any) => row.id === second.body.id);
      assert(a && b);
      const command = { action: "restrict", reason: "Fixture account decision", version: a.review_version, request_key: randomUUID() };
      assert.equal((await post("/moderation/reports/" + a.id, moderator, command)).status, 200);
      assert.equal((await post("/moderation/reports/" + b.id, moderator, { ...command, action: "restore", version: b.review_version, request_key: randomUUID() })).status, 409);
      assert.equal((await post("/moderation/reports/" + b.id, moderator, { ...command, action: "restore", version: b.review_version + 1, request_key: randomUUID() })).status, 200);
    });
    await t.test("a late automated decision cannot overwrite a human rejection", async () => {
      let release!: () => void, started!: () => void;
      const began = new Promise<void>(resolve => { started = resolve; });
      const wait = new Promise<void>(resolve => { release = resolve; });
      setTestCommunityScanner(async () => { started(); await wait; return { allowed: true, category: "clear" }; });
      const pending = screenSharedContent(author, "Event", { title: "Delayed fixture decision" });
      await began;
      const record = (await request("/moderation/content", moderator)).body.reviews.find((r: any) => r.summary.includes("Delayed fixture decision"));
      try {
        assert.equal((await post("/moderation/content/" + record.id, moderator, {
          action: "reject", reason: "Human fixture decision", version: record.version, request_key: randomUUID(),
        })).status, 200);
      } finally { release(); }
      assert.equal((await pending).state, "rejected");
      setTestCommunityScanner(fixtureScanner);
    });
    await t.test("publishing a private ride does not publish its unscreened private comments", async () => {
      const before = calls.length;
      const comment = await post("/entities/RideComment", author, { ride_id: privateRideId!, body: "PRIVATE_COMMENT_SENTINEL" });
      assert.equal(comment.status, 201);
      assert.equal(calls.length, before);
      const snapshot = (await request("/entities/Ride/" + privateRideId!, author)).body;
      assert.equal((await request("/entities/Ride/" + privateRideId!, author, "PATCH", {
        visibility: "public", expected_visibility_revision: snapshot.visibility_revision,
      })).status, 200);
      const query = encodeURIComponent(JSON.stringify({ ride_id: privateRideId! }));
      assert.equal((await request("/entities/RideComment?query=" + query, reader)).body.items.length, 0);
      assert.equal((await request("/entities/RideComment?query=" + query, author)).body.items.length, 1);
    });
    await t.test("comment PATCH cannot spoof a private parent, author or server-owned screening marker", async () => {
      const privateParent = randomUUID(), comment = randomUUID();
      await pool.query("INSERT INTO rides(id,created_by_id,title,ride_date,visibility) VALUES($1,$2,'Fixture private parent',CURRENT_DATE,'private')", [privateParent, moderator]);
      await pool.query(`INSERT INTO ride_comments(id,created_by_id,ride_id,body,author_name,community_private)
        VALUES($1,$2,$3,'Fixture original body','Fixture original author',false)`, [comment, moderator, parentId]);
      const result = await request("/entities/RideComment/" + comment, moderator, "PATCH", {
        body: "REVIEW_ME forged parent", ride_id: privateParent, community_private: true, author_name: "Spoofed author",
      });
      assert.equal(result.status, 422);
      let stored = (await pool.query("SELECT * FROM ride_comments WHERE id=$1", [comment])).rows[0];
      assert.equal(stored.ride_id, parentId); assert.equal(stored.body, "Fixture original body");
      assert.equal(stored.author_name, "Fixture original author"); assert.equal(stored.community_private, false);
      assert.equal((await request("/entities/RideComment/" + comment, moderator, "PATCH", {
        body: "Fixture cleared edit", ride_id: privateParent, author_name: "Spoofed author", community_private: true,
      })).status, 200);
      stored = (await pool.query("SELECT * FROM ride_comments WHERE id=$1", [comment])).rows[0];
      assert.equal(stored.ride_id, parentId); assert.equal(stored.author_name, "Fixture original author");
      assert.equal(stored.body, "Fixture cleared edit"); assert.equal(stored.community_private, false);
    });
    await t.test("publication cannot race private ride edits or private comment creation and edits into sharing unscreened text", async () => {
      const ride = randomUUID(), comment = randomUUID();
      await pool.query(`INSERT INTO rides(id,created_by_id,title,notes,ride_date,visibility,distance_mi,duration_min)
        VALUES($1,$2,'Fixture concurrent publication','Original private notes.',CURRENT_DATE,'private',0.1,1)`, [ride, moderator]);
      await pool.query(`INSERT INTO ride_comments(id,created_by_id,ride_id,body,community_private)
        VALUES($1,$2,$3,'Original private comment',true)`, [comment, moderator, ride]);
      const barrier = await pool.connect();
      let publication: ReturnType<typeof request> | undefined;
      let edits: Array<ReturnType<typeof request>> = [];
      try {
        await barrier.query("BEGIN");
        const pid = (await barrier.query("SELECT pg_backend_pid() AS pid")).rows[0].pid;
        await barrier.query("SELECT id FROM rides WHERE id=$1 FOR UPDATE", [ride]);
        // The publisher holds the owner lock but cannot change the audience
        // until this barrier opens. All edits must preflight the private state.
        const snapshot = (await request("/entities/Ride/" + ride, moderator)).body;
        publication = request("/entities/Ride/" + ride, moderator, "PATCH", {
          visibility: "public", expected_visibility_revision: snapshot.visibility_revision,
        });
        const [publisherPid] = await blockedBy(pid, 1);
        edits = [
          request("/entities/Ride/" + ride, moderator, "PATCH", { notes: "REVIEW_ME_PRIVATE_RACE_NOTES" }),
          request("/entities/RideComment/" + comment, moderator, "PATCH", { body: "REVIEW_ME_PRIVATE_RACE_COMMENT" }),
          post("/entities/RideComment", moderator, { ride_id: ride, body: "REVIEW_ME_PRIVATE_RACE_NEW_COMMENT" }),
        ];
        await blockedBy(publisherPid, edits.length);
        await barrier.query("COMMIT");
        assert.equal((await publication).status, 200);
        for (const result of await Promise.all(edits)) assert.equal(result.status, 409);
      } finally {
        await barrier.query("ROLLBACK");
        barrier.release();
        await Promise.allSettled([...(publication ? [publication] : []), ...edits]);
      }
      const stored = (await pool.query("SELECT * FROM rides WHERE id=$1", [ride])).rows[0];
      assert.equal(stored.visibility, "public"); assert.equal(stored.notes, "Original private notes.");
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM ride_comments WHERE ride_id=$1", [ride])).rows[0].n, 1);
      const beforeNoop = calls.length;
      assert.equal((await request("/entities/RideComment/" + comment, moderator, "PATCH", { ride_id: parentId, author_name: "Ignored" })).status, 200);
      const storedComment = (await pool.query("SELECT * FROM ride_comments WHERE id=$1", [comment])).rows[0];
      assert.equal(storedComment.body, "Original private comment"); assert.equal(storedComment.community_private, true);
      assert.equal(calls.length, beforeNoop);
      assert.equal((await request("/entities/RideComment/" + comment, moderator, "PATCH", {
        body: "REVIEW_ME_PRIVATE_RACE_EDIT_AFTER_PUBLICATION", community_private: false,
      })).status, 200);
      const privateEdit = (await pool.query("SELECT body,community_private FROM ride_comments WHERE id=$1", [comment])).rows[0];
      assert.equal(privateEdit.body, "REVIEW_ME_PRIVATE_RACE_EDIT_AFTER_PUBLICATION");
      assert.equal(privateEdit.community_private, true); assert.equal(calls.length, beforeNoop);
      assert(!calls.some(input => input.text.includes("REVIEW_ME_PRIVATE_RACE_")), "Unshared private drafts must never reach the provider");
      assert.equal((await request("/entities/RideComment/" + comment, reader)).status, 404);
    });
    await t.test("deleting the reporter removes their identity but leaves a restricted account restorable", async () => {
      const before = (await request("/moderation/reports", moderator)).body.reports.find((r: any) => r.id === report.id);
      assert.equal((await post("/moderation/reports/" + report.id, moderator, {
        action: "restrict", version: before.review_version, reason: "Fixture reversible restriction", request_key: randomUUID(),
      })).status, 200);
      await captureAudits();
      await inTransaction(c => removeAccount(c, reader));
      const saved = (await pool.query("SELECT * FROM rider_reports WHERE id=$1", [report.id])).rows[0];
      assert.equal(saved.owner_id, null); assert.equal(saved.reason, "Reporter account deleted");
      const after = (await request("/moderation/reports", moderator)).body.reports.find((r: any) => r.id === report.id);
      assert.equal(after.restricted, true);
      assert.equal((await post("/moderation/reports/" + report.id, moderator, {
        action: "restore", version: after.review_version, reason: "Fixture restore after reporter deletion", request_key: randomUUID(),
      })).status, 200);
    });
    if (process.env.RUN_LIVE_MODERATION_TEST === "1") await t.test("connected OpenAI clears a synthetic benign sample without private data", async () => {
      setTestCommunityScanner(undefined);
      const result = await screenSharedContent(liveOwner, "RideComment", { body: "A relaxing motorcycle ride to a coffee shop with friends." });
      assert.equal(result.state, "approved", `Provider did not clear benign synthetic sample: ${result.reason}`);
      setTestCommunityScanner(fixtureScanner);
    });
    await t.test("concurrent distinct submissions cannot exceed the account screening budget", async () => {
      const before = calls.length;
      const results = await Promise.allSettled(Array.from({ length: 16 }, (_, n) => screenSharedContent(liveOwner, "Group", { name: "Fixture budget " + n })));
      assert(results.filter(r => r.status === "fulfilled").length <= 6);
      assert(calls.length - before <= 6);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM community_content_reviews WHERE owner_id=$1", [liveOwner])).rows[0].n, 6);
      for (const result of results) if (result.status === "rejected") assert.equal(result.reason.status, 429);
    });
    await t.test("account deletion clears screening data and anonymizes related audit receipts", async () => {
      await captureAudits();
      await inTransaction(c => removeAccount(c, author));
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM community_content_reviews WHERE owner_id=$1", [author])).rows[0].n, 0);
      const audit = (await pool.query("SELECT * FROM community_moderation_audit WHERE id=$1", [auditId!])).rows[0];
      assert.equal(audit.reason, "Account deleted");
      assert.equal(audit.target_id, null);
      assert.equal(audit.content_review_id, null);
    });
  } finally {
    setTestCommunityScanner(undefined);
    server.close(); server.closeAllConnections();
    await captureAudits();
    await pool.query("DELETE FROM community_moderation_audit WHERE reviewer_id=ANY($1::text[]) OR target_id=ANY($1::text[])", [ids]);
    await pool.query("DELETE FROM community_moderation_audit WHERE id=ANY($1::text[])", [[...auditIds]]);
    await pool.query("DELETE FROM ride_comments WHERE created_by_id=ANY($1::text[])", [ids]);
    await pool.query("DELETE FROM ride_kudos WHERE created_by_id=ANY($1::text[])", [ids]);
    for (const table of ["events", "rides", "riders", "redline_media", "motorcycles"])
      await pool.query(`DELETE FROM ${table} WHERE created_by_id=ANY($1::text[])`, [ids]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])", [ids]);
    await pool.end();
  }
});
