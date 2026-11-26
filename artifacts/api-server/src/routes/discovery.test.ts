import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import { BADGES, METERS_PER_MILE, distance, matchSegments, novelLength, score, segmentsFromOsm, tileFor, trustedPairs, type Fix, type Segment } from "../lib/discovery-geometry";
import { discoveryTransaction, enqueueRide, processJob, summaryFor } from "../lib/discovery-jobs";
import { getRoadTile } from "../lib/discovery-provider";
import { createDiscoveryRouter } from "./discovery";
import redline from "./redline";

// Real OSM node-pair geometry, downloaded 2026-11-26 from the bounded Denver
// Overpass query. © OpenStreetMap contributors, ODbL, https://osm.org/copyright.
const a = { lat: 39.7274337, lng: -104.9946222 }, b = { lat: 39.7288309, lng: -104.994638 };
const bounds = { south: 39.727, west: -104.996, north: 39.730, east: -104.994 };
const osm = (reverse = false, way = 142786729) => ({ elements: [{ type: "way", id: way, tags: { highway: "service" },
  nodes: reverse ? [5233976359, 3472783911] : [3472783911, 5233976359],
  geometry: (reverse ? [b, a] : [a, b]).map(p => ({ lat: p.lat, lon: p.lng })) }] });
const segments = segmentsFromOsm(osm(), bounds);
const route = (reverse = false, lngOffset = 0, accuracy: number | undefined = 3): Fix[] => Array.from({ length: 17 }, (_, i) => {
  const f = reverse ? 1 - i / 16 : i / 16;
  return { lat: a.lat + (b.lat-a.lat)*f, lng: a.lng + (b.lng-a.lng)*f + lngOffset,
    t: 1730000000000+i*1000, ...(accuracy === undefined ? {} : { accuracy }) };
});
test("discovery scoring uses unique unrounded meters and exact badge boundaries", () => {
  assert.equal(score(METERS_PER_MILE).points, 100);
  for (const badge of BADGES) {
    assert.equal(score(badge.miles*METERS_PER_MILE-.001).badges.find(b=>b.id===badge.id)?.earned, false);
    assert.equal(score(badge.miles*METERS_PER_MILE).badges.find(b=>b.id===badge.id)?.earned, true);
  }
  assert.equal(score(0).next_badge_miles, 1);
  assert.equal(score(METERS_PER_MILE).next_badge_miles, 10);
  assert.equal(score(METERS_PER_MILE).progress, 0);
  assert.equal(score(100*METERS_PER_MILE).next_badge_miles, null);
  assert.equal(score(100*METERS_PER_MILE).progress, 1);
  assert.equal(score(Array.from({length:1000},()=>METERS_PER_MILE/1000).reduce((x,y)=>x+y,0)).points, 100);
});
test("real OSM node pairs are stable across direction, duplicate ways and way splits", () => {
  assert.deepEqual(segmentsFromOsm(osm(true, 999), bounds), segments);
  assert.deepEqual(segmentsFromOsm({elements:[...osm().elements,...osm(true).elements]}, bounds),segments);
  assert.equal(segments.length, 7);
  assert.ok(segments.every(s=>s.length_m<=25));
  assert.ok(Math.abs(segments.reduce((sum,s)=>sum+s.length_m,0)-155.36764170704473)<1e-8);
  assert.equal(segmentsFromOsm({elements:[{...osm().elements[0],tags:{highway:"footway"}}]},bounds).length,0);
  assert.throws(()=>segmentsFromOsm({elements:[],remark:"runtime timeout"},bounds));
});
test("real-coordinate matching deduplicates reverse travel and credits only covered microsegments", () => {
  const ids = (raw:Fix[]) => matchSegments(trustedPairs(raw),segments).map(s=>s.id).sort();
  assert.deepEqual(ids(route()),segments.map(s=>s.id).sort());
  assert.deepEqual(ids(route(true)),ids(route()));
  assert.deepEqual(ids(route(false,0,undefined)),ids(route()));
  const partial=matchSegments(trustedPairs(route().slice(0,9)),segments);
  assert.ok(partial.length>0 && partial.length<segments.length/2+1);
});
test("uncertain offsets, parallel roads, stationary wobble, jumps and decorative traces earn nothing", () => {
  assert.equal(trustedPairs(route(false,0,80)).length,0);
  assert.equal(matchSegments(trustedPairs(route(false,.0008)),segments).length,0);
  const parallel: Segment[] = segments.map(s=>({...s,id:"parallel:"+s.id,edge_id:"parallel-edge",node_a:"other-a",node_b:"other-b",
    a:{...s.a,lng:s.a.lng+.00011},b:{...s.b,lng:s.b.lng+.00011}}));
  assert.equal(matchSegments(trustedPairs(route(false,0,10)),[...segments,...parallel]).length,0);
  assert.equal(matchSegments(trustedPairs(route(false,.00005,3)),[...segments,...parallel]).length,0);
  assert.equal(matchSegments(trustedPairs(route()),[...segments,...parallel]).filter(s=>s.id.startsWith("parallel")).length,0);
  assert.equal(trustedPairs([{lat:.4,lng:.7,t:0},{lat:.5,lng:.8,t:1},{lat:.6,lng:.9,t:2}]).length,0);
  assert.equal(trustedPairs(route().map((p,i)=>({...p,lat:i%2?a.lat:a.lat+.00006}))).length,0);
  assert.equal(trustedPairs(route().map((p,i)=>({...p,t:1730000000000+i*60000}))).length,0);
  assert.equal(trustedPairs(route().map((p,i)=>({...p,lat:p.lat+i*.02}))).length,0);
});
test("map-node edits do not re-award the same pavement or merge a distinct parallel street",()=>{
  const changed = {...segments[2],id:"osm:new-node:pair:0",edge_id:"osm:new-node:pair"};
  assert.equal(novelLength(changed,segments),0);
  assert.equal(novelLength({...changed,a:{...changed.a,lng:changed.a.lng+.0001},b:{...changed.b,lng:changed.b.lng+.0001}},segments),changed.length_m);
  const midpoint={lat:(changed.a.lat+changed.b.lat)/2,lng:(changed.a.lng+changed.b.lng)/2};
  assert.ok(Math.abs(novelLength(changed,[{a:changed.a,b:midpoint}])-changed.length_m/2)<1e-6);
});

test("private discovery persists safely through outages, retries, backfill and soft deletion", async t => {
  assert.notEqual(process.env.NODE_ENV,"production");
  const prefix=`discovery-test-${randomUUID()}`, owner=prefix+"-owner", stranger=prefix+"-stranger", crew=prefix+"-crew";
  const people=[owner,stranger,crew], rideIds:string[]=[], riderId=randomUUID();
  const original=(await pool.query("SELECT id,visibility,is_deleted FROM rides ORDER BY id")).rows;
  const load=async(tile:ReturnType<typeof tileFor>)=>({segments,bounds,fetched_at:new Date().toISOString(),stale:false});
  const app=express();
  app.use(express.json());
  app.use((req,_res,next)=>{
    Object.assign(req,{auth:Object.assign(()=>({userId:req.header("x-fixture-viewer")||null,tokenType:"session_token"}),{[Symbol.for("@clerk/express.auth")]:true}),log:{error(){}}});next();
  });
  app.use("/api/redline/discovery",createDiscoveryRouter(load,()=>{}));
  app.use("/api/redline",redline);
  app.use((error:any,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{
    res.status(error.status??(error.name==="ZodError"?400:500)).json({message:error.message});
  });
  const server=createServer(app).listen(0,"127.0.0.1"); await once(server,"listening");
  const port=(server.address() as {port:number}).port;
  const request=async(path:string,viewer:string|null=owner,method="GET",data?:unknown)=>{
    const response=await fetch(`http://127.0.0.1:${port}/api/redline${path}`,{method,
      headers:{...(viewer?{"x-fixture-viewer":viewer}:{}),...(data?{"Content-Type":"application/json"}:{})},
      body:data?JSON.stringify(data):undefined});
    return {status:response.status,body:response.status===204?null:await response.json() as any};
  };
  const seed=async(user=owner,points:unknown=route(),id:string=randomUUID(),deleted=false)=>{
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,visibility,distance_mi,route_points,trace,is_deleted)
      VALUES($1,$2,$3,'2026-11-26','private',1,$4,$5,$6)`,[id,user,prefix,JSON.stringify(points),JSON.stringify([{x:.1,y:.2},{x:.8,y:.7}]),deleted]);
    rideIds.push(id); return id;
  };
  try {
    for(const uid of people) await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Discovery fixture')",[uid,uid+"@example.invalid"]);
    await pool.query("INSERT INTO riders(id,created_by_id,display_name,friend_code) VALUES($1,$2,'Discovery fixture',$3)",[riderId,owner,prefix]);
    await pool.query("INSERT INTO friendships(id,created_by_id,requester_id,recipient_id,status) VALUES($1,$2,$2,$3,'accepted')",[randomUUID(),owner,crew]);
    const first=await seed(), repeat=await seed(), other=await seed(stranger);
    const demo=await seed(owner,route(),"demo-"+randomUUID()), decorative=await seed(owner,[]), deleted=await seed(owner,route(),randomUUID(),true);
    await t.test("provider failure cannot undo a saved ride or its allowance flags",async()=>{
      await discoveryTransaction(async c=>enqueueRide(c,{id:first,created_by_id:owner,route_points:route()}));
      const before=(await pool.query("SELECT * FROM rides WHERE id=$1",[first])).rows[0];
      await processJob(owner,first,async()=>{throw new Error("Fixture provider offline");});
      const job=(await pool.query("SELECT status,message FROM discovery_jobs WHERE ride_id=$1",[first])).rows[0];
      assert.equal(job.status,"pending"); assert.match(job.message,/offline/);
      assert.deepEqual((await pool.query("SELECT * FROM rides WHERE id=$1",[first])).rows[0],before);
      assert.equal((await summaryFor(owner)).meters,0);
    });
    await t.test("retry, repeat rides, concurrent retries and repeat backfill never double award",async()=>{
      await Promise.all([processJob(owner,first,load),processJob(owner,first,load)]);
      const before=await summaryFor(owner);
      assert.ok(Math.abs(before.meters-distance(a,b))<1e-8);
      const imported=await request("/discovery/backfill",owner,"POST");
      assert.equal(imported.status,202); assert.equal(imported.body.queued,1);
      assert.equal((await request("/discovery/backfill",owner,"POST")).body.queued,0);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM discovery_jobs WHERE ride_id=ANY($1::text[])",[[other,demo,decorative,deleted]])).rows[0].n,0);
      await processJob(owner,repeat,load);
      assert.deepEqual(await summaryFor(owner),before);
      assert.equal((await pool.query("SELECT new_meters FROM discovery_jobs WHERE ride_id=$1",[repeat])).rows[0].new_meters,0);
      const changed=await seed();
      await discoveryTransaction(c=>enqueueRide(c,{id:changed,created_by_id:owner,route_points:route()}));
      await processJob(owner,changed,async tile=>({...await load(tile),segments:segments.map(s=>({...s,id:"remapped:"+s.id}))}));
      assert.deepEqual(await summaryFor(owner),before);
    });
    await t.test("only the owner receives personal geometry, jobs and real GPS center",async()=>{
      const state=await request("/discovery"); assert.equal(state.status,200);assert.ok(state.body.center);
      const nearby=await request(`/discovery/nearby?lat=${a.lat}&lng=${a.lng}`);
      assert.ok(nearby.body.segments.every((s:any)=>s.discovered));assert.equal(nearby.body.segments.length,7);
      for(const viewer of [stranger,crew]){
        const theirs=await request(`/discovery/nearby?lat=${a.lat}&lng=${a.lng}`,viewer);
        assert.ok(theirs.body.segments.every((s:any)=>!s.discovered));
        const state=await request("/discovery?user_id="+owner,viewer);
        assert.equal(state.body.summary.meters,0);assert.equal(state.body.jobs.length,0);
        assert.equal((await request("/discovery/process",viewer,"POST",{ride_id:first})).status,404);
        assert.equal((await request(`/entities/Ride/${first}`,viewer)).status,404);
      }
      for(const path of ["/discovery",`/discovery/nearby?lat=${a.lat}&lng=${a.lng}`])
        assert.equal((await request(path,null)).status,401);
      const publicSummary=await request("/discovery/riders/"+riderId,null);
      assert.equal(publicSummary.status,200);assert.ok(publicSummary.body.points>0);
      assert.ok(!/route_points|ride_id|geometry|\"lat\"|\"lng\"|completed_tiles|jobs/.test(JSON.stringify(publicSummary.body)));
      assert.equal((await request("/discovery/nearby?lat=200&lng=0")).status,400);
    });
    await t.test("earned length and badges survive deletion, while details and queued deleted rides stay hidden",async()=>{
      // Isolated scoring fixture: verify transactional badge persistence at the boundary,
      // without pretending this synthetic threshold adjustment is a real recorded road.
      const total=(await summaryFor(owner)).meters;
      await pool.query("INSERT INTO discovered_segments(user_id,segment_id,length_m,geometry) VALUES($1,$2,$3,$4)",
        [owner,prefix+"-threshold-fixture",METERS_PER_MILE-total,JSON.stringify({a,b})]);
      const badgeRide=await seed();
      await discoveryTransaction(c=>enqueueRide(c,{id:badgeRide,created_by_id:owner,route_points:route()}));
      await processJob(owner,badgeRide,load);
      const summary=await summaryFor(owner);assert.equal(summary.points,100);assert.equal(summary.badges[0].earned,true);
      assert.ok(summary.badges[0].earned_at);
      assert.equal((await pool.query("SELECT count(*)::int AS n FROM discovery_badges WHERE user_id=$1",[owner])).rows[0].n,1);
      await processJob(owner,badgeRide,load);
      assert.equal((await request("/entities/Ride/"+first,owner,"DELETE")).status,204);
      assert.deepEqual(await summaryFor(owner),summary);
      assert.equal((await request("/entities/Ride/"+first)).status,404);
      assert.ok(!(await request("/discovery")).body.jobs.some((j:any)=>j.ride_id===first));
    });
    await t.test("cached real road data remains available, explicitly stale, during outages",async()=>{
      const tile={id:prefix+"-tile",bounds};
      const initial=await getRoadTile(tile,async()=>segments);assert.equal(initial.stale,false);
      await pool.query("UPDATE discovery_tiles SET fetched_at=now()-interval '31 days' WHERE id=$1",[tile.id]);
      const stale=await getRoadTile(tile,async()=>{throw new Error("Offline");});
      assert.equal(stale.stale,true);assert.deepEqual(stale.segments,segments);
      await pool.query("DELETE FROM discovery_tiles WHERE id=$1",[tile.id]);
    });
  } finally {
    for(const table of ["discovery_badges","discovered_segments","discovery_jobs"])await pool.query(`DELETE FROM ${table} WHERE user_id=ANY($1::text[])`,[people]);
    for(const table of ["rides","friendships","riders"])await pool.query(`DELETE FROM ${table} WHERE created_by_id=ANY($1::text[])`,[people]);
    await pool.query("DELETE FROM discovery_tiles WHERE id=$1",[prefix+"-tile"]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])",[people]);
    await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
    assert.deepEqual((await pool.query("SELECT id,visibility,is_deleted FROM rides ORDER BY id")).rows,original);
    await pool.end();
  }
});
