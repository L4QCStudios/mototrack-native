import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";
import express from "express";
import { pool } from "@workspace/db";
import router from "../../routes/redline";
import { serviceMileage } from "../garage";
import { runReminders, type PushMessage, type Ticket } from "./dispatcher";

test("tracked service boundaries preserve cumulative baselines, not odometer values", () => {
  for (const [miles, oil, tire] of [[0,false,false],[2999.999,false,false],[3000,true,false],[5999.999,true,false],[6000,true,true]] as const) {
    const row = serviceMileage({id:"bike",oil_change_mi:0,tire_change_mi:0}, miles);
    assert.equal(row.oil.due, oil); assert.equal(row.tire.due, tire);
  }
  const row = serviceMileage({id:"bike",oil_change_mi:3000,tire_change_mi:6000},6000);
  assert.equal(row.oil.since_mi,3000); assert.equal(row.oil.due,true);
  assert.equal(row.tire.since_mi,0); assert.equal(row.tire.due,false);
  assert.equal(serviceMileage({id:"bike",oil_change_mi:9000},20).oil.since_mi,0);
});
test("Garage account API and real dispatcher use complete owned mileage and durable cycles", async t => {
  assert.notEqual(process.env.NODE_ENV,"production");
  const prefix = `garage-fixture-${randomUUID()}`, owners: string[] = [];
  const before = (await pool.query("SELECT id,updated_date FROM rides ORDER BY id")).rows;
  const app = express(); app.use(express.json());
  app.use((req,_res,next) => {
    Object.assign(req,{auth:Object.assign(()=>({userId:req.header("x-fixture-viewer")||null,tokenType:"session_token"}),
      {[Symbol.for("@clerk/express.auth")]:true}),log:{error(){}}}); next();
  });
  app.use("/api/redline",router);
  app.use((e:any,_req:any,res:any,_next:any)=>res.status(e.status??(e.name==="ZodError"?400:500)).json({error:e.message}));
  const server=createServer(app).listen(0,"127.0.0.1"); await once(server,"listening");
  const port=(server.address() as {port:number}).port;
  async function request(path:string,owner?:string,method="GET",body?:unknown,expected?:string) {
    const res=await fetch(`http://127.0.0.1:${port}/api/redline${path}`,{method,headers:{"Content-Type":"application/json",
      ...(owner?{"x-fixture-viewer":owner}:{}),...(expected?{"X-Reminder-Account":expected}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:res.status,body:res.status===204?null:await res.json() as any};
  }
  async function owner() {
    const id=`${prefix}-${owners.length}`; owners.push(id);
    await pool.query("INSERT INTO redline_users(id,email,full_name) VALUES($1,$2,'Garage fixture')",[id,`${id}@example.invalid`]);
    await request("/reminders",id); return id;
  }
  async function bike(uid:string) {
    const id=randomUUID();
    await pool.query("INSERT INTO motorcycles(id,created_by_id,nickname,make,model) VALUES($1,$2,'Fixture bike','Fixture','Fixture')",[id,uid]);return id;
  }
  async function ride(uid:string,id:string,miles=3500,deleted=false) {
    const rid=randomUUID();
    await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,motorcycle_id,distance_mi,visibility,is_deleted,counts_toward_limit)
      VALUES($1,$2,'Fixture ride','2026-01-01',$3,$4,'private',$5,false)`,[rid,uid,id,miles,deleted]);return rid;
  }
  async function device(uid:string) {
    const input={installation_id:randomUUID(),installation_secret:randomUUID().replace(/-/g,"")+randomUUID().replace(/-/g,""),
      platform:"android",notification_channel:"mototrack-silent-v1",token:`ExponentPushToken[fixture_${randomUUID().replace(/-/g,"")}]`};
    assert.equal((await request("/reminders/installation",uid,"PUT",input)).status,200);return input;
  }
  const consent=(uid:string,on=true)=>request("/reminders",uid,"PATCH",{garage_enabled:on});
  const snapshot=async(uid:string)=>(await request("/garage",uid)).body;
  const mark=async(uid:string,id:string,service:"oil"|"tire",cycle:string)=>
    request(`/garage/${id}/service`,uid,"POST",{service,expected_cycle:cycle},uid);
  let clock=new Date("2028-01-01T23:59:00Z"), messages:PushMessage[]=[], outcome:Ticket|Error={status:"ok",id:"fixture"};
  const transport={async send(message:PushMessage){messages.push(message);if(outcome instanceof Error)throw outcome;return outcome;},
    async receipts(ids:string[]){return Object.fromEntries(ids.map(id=>[id,{status:"ok",id} as Ticket]));}};
  const run=(uid:string)=>runReminders({onlyOwners:[uid],now:()=>new Date(clock),transport});
  const reset=()=>{messages=[];clock=new Date("2028-01-01T23:59:00Z");outcome={status:"ok",id:randomUUID()};};
  const ledger=async(uid:string)=>(await pool.query(`SELECT d.*,p.kind,p.period_key,p.motorcycle_id FROM ride_reminder_deliveries d
    JOIN ride_reminder_campaigns p ON p.id=d.campaign_id WHERE p.owner_id=$1`,[uid])).rows;
  try {
    await t.test("default-off independent preferences, empty input and cross-account requests",async()=>{
      const a=await owner(),b=await owner();
      assert.equal((await request("/garage")).status,401);
      assert.equal((await request("/reminders",a)).body.garage_enabled,false);
      assert.equal((await request("/reminders",a,"PATCH",{})).status,400);
      const enabled=await consent(a);assert.equal(enabled.body.garage_enabled,true);assert.equal(enabled.body.enabled,false);
      await request("/reminders",a,"PATCH",{enabled:true}); await request("/reminders",a,"PATCH",{enabled:false});
      assert.equal((await request("/reminders",a)).body.garage_enabled,true);
      assert.equal((await request("/reminders",b)).body.garage_enabled,false);
      assert.equal((await request("/garage",a,"GET",undefined,b)).status,403);
      const bid=await bike(b);assert.equal((await mark(a,bid,"oil","legacy:0")).status,404);
      assert.equal((await snapshot(a)).bikes.length,0);
    });
    await t.test("all history beyond 1000 rides; excludes deleted and other owners, not private/credit-free rides",async()=>{
      const a=await owner(),b=await owner(),bid=await bike(a);
      await pool.query(`INSERT INTO rides(id,created_by_id,title,ride_date,motorcycle_id,distance_mi,visibility,counts_toward_limit)
        SELECT $3||'-'||n,$1,'Fixture','2026-01-01',$2,3,'private',false FROM generate_series(1,1105)n`,[a,bid,randomUUID()]);
      await ride(a,bid,9000,true);await ride(b,bid,10000);
      const g=await snapshot(a);assert.equal(g.owner_id,a);assert.equal(g.bikes[0].tracked_mi,3315);
      assert.equal(g.bikes[0].oil.due,true);assert.equal(g.bikes[0].tire.due,false);
      await device(a);await consent(a);reset();await run(a);
      assert.equal(messages.length,1);assert.equal(messages[0].data.kind,"garage-service");
    });
    await t.test("already due opt-in, concurrent runs, late phones and token rotation do not duplicate cycles",async()=>{
      const a=await owner(),bid=await bike(a);await ride(a,bid);const first=await device(a);await device(a);
      reset();await run(a);assert.equal(messages.length,0);await consent(a);
      await Promise.all([run(a),run(a)]);await run(a);assert.equal(messages.length,2);
      for(const message of messages){assert.equal(message.sound,null);assert.equal(message.channelId,"mototrack-silent-v1");assert.equal(message.data.route,"/garage");assert.equal(message.data.owner_id,a);}
      await device(a);await run(a);assert.equal(messages.length,3);
      await request("/reminders/installation",a,"PUT",{...first,token:"ExponentPushToken[fixture_rotated]"});await run(a);assert.equal(messages.length,3);
      await request(`/entities/Motorcycle/${bid}`,a,"PATCH",{nickname:"Renamed",notes:"Unrelated edit"});
      await consent(a,false);await consent(a);await run(a);assert.equal(messages.length,3);
      assert.equal((await ledger(a)).length,3);
    });
    await t.test("authoritative service reset affects one cycle; stale replay cannot reset later mileage",async()=>{
      const a=await owner(),bid=await bike(a);await ride(a,bid,6500);await device(a);await consent(a);
      reset();outcome={status:"error",details:{error:"MessageRateExceeded"}};await run(a);
      const g=(await snapshot(a)).bikes[0];assert.equal((await ledger(a)).length,2);
      const done=await mark(a,bid,"oil",g.oil.cycle);assert.equal(done.status,200);
      assert.equal(done.body.oil.baseline_mi,6500);assert.equal(done.body.oil.since_mi,0);
      assert.equal(done.body.tire.cycle,g.tire.cycle);assert.equal(done.body.tire.since_mi,6500);
      assert.equal((await mark(a,bid,"oil",g.oil.cycle)).status,409);
      outcome={status:"ok",id:randomUUID()};clock=new Date(clock.getTime()+300000);messages=[];await run(a);
      assert.equal(messages.length,1);assert.match(messages[0].body,/tire/);
      await ride(a,bid,3000);await run(a);assert.equal(messages.length,2);assert.match(messages[1].body,/oil/);
      assert.equal((await snapshot(a)).bikes[0].oil.since_mi,3000);
    });
    await t.test("ride opt-out does not cancel Garage retry; Garage disable cancels known unsent only",async()=>{
      const a=await owner(),bid=await bike(a);await ride(a,bid);await device(a);await consent(a);
      reset();outcome={status:"error",details:{error:"MessageRateExceeded"}};await run(a);
      await request("/reminders",a,"PATCH",{enabled:true});await request("/reminders",a,"PATCH",{enabled:false});
      assert.equal((await ledger(a))[0].state,"retry");
      await consent(a,false);assert.equal((await ledger(a))[0].state,"cancelled");
      clock=new Date(clock.getTime()+300000);await run(a);assert.equal(messages.length,1);
      await consent(a);outcome={status:"ok",id:randomUUID()};await run(a);assert.equal(messages.length,2);
      await run(a);assert.equal(messages.length,2);
    });
    await t.test("Pro expiry cancels extra-bike alerts and renewal resumes the preserved service cycle",async()=>{
      const a=await owner(),primary=await bike(a),extra=await bike(a);
      await pool.query("UPDATE motorcycles SET is_primary=true WHERE id=$1",[primary]);
      const plan=(active:boolean)=>pool.query("UPDATE redline_users SET subscription_status='pro',pro_expires_at=clock_timestamp()+$2::interval WHERE id=$1",[a,active?'1 day':'-1 second']);
      await plan(true);await ride(a,primary);await ride(a,extra);await device(a);await consent(a);
      reset();outcome={status:"error",details:{error:"MessageRateExceeded"}};await run(a);
      assert.equal(messages.length,2);
      await plan(false);messages=[];clock=new Date(clock.getTime()+300000);outcome={status:"ok",id:randomUUID()};await run(a);
      assert.equal(messages.length,1);
      assert.equal((await ledger(a)).find(d=>d.motorcycle_id===extra).state,"cancelled");
      assert.equal((await snapshot(a)).bikes.find((b:any)=>b.id===extra).oil,undefined);
      await plan(true);await run(a);assert.equal(messages.length,2);
      assert.equal((await snapshot(a)).bikes.find((b:any)=>b.id===extra).oil.since_mi,3500);
    });
    await t.test("deleted bikes and no-longer-due mileage cancel retries at preflight",async()=>{
      for(const deletion of [false,true]){
        const a=await owner(),bid=await bike(a),rid=await ride(a,bid);await device(a);await consent(a);
        reset();outcome={status:"error",details:{error:"MessageRateExceeded"}};await run(a);
        if(deletion)assert.equal((await request(`/entities/Motorcycle/${bid}`,a,"DELETE")).status,204);
        else await pool.query("UPDATE rides SET is_deleted=true WHERE id=$1",[rid]);
        clock=new Date(clock.getTime()+300000);outcome={status:"ok",id:randomUUID()};await run(a);
        assert.equal(messages.length,1);assert.equal((await ledger(a))[0].state,"cancelled");
      }
    });
    await t.test("recording and paused suppression retains eventual service delivery, including winter midnight",async()=>{
      const a=await owner(),bid=await bike(a);await ride(a,bid);const d=await device(a);await consent(a);
      reset();
      await request("/reminders/presence",a,"POST",{...d,phase:"recording"});await run(a);assert.equal(messages.length,0);
      await request("/reminders/presence",a,"POST",{...d,phase:"idle"});
      outcome={status:"error",details:{error:"MessageRateExceeded"}};await run(a);assert.equal(messages.length,1);
      await request("/reminders/presence",a,"POST",{...d,phase:"paused"});
      clock=new Date(clock.getTime()+300000);await run(a);assert.equal(messages.length,1);
      assert.equal((await ledger(a))[0].state,"pending");
      await request("/reminders/presence",a,"POST",{...d,phase:"idle"});
      clock=new Date(clock.getTime()+900000);outcome={status:"ok",id:randomUUID()};await run(a);assert.equal(messages.length,2);
    });
    await t.test("uncertain acceptance and committed claims survive restart, opt-out and re-opt-in without resend",async()=>{
      const a=await owner(),bid=await bike(a);await ride(a,bid);await device(a);await consent(a);
      reset();outcome=new Error("Lost provider response");await run(a);
      assert.equal((await ledger(a))[0].state,"unknown");
      await consent(a,false);await consent(a);await run(a);assert.equal(messages.length,1);
      await pool.query("UPDATE ride_reminder_deliveries SET state='dispatching' WHERE campaign_id IN (SELECT id FROM ride_reminder_campaigns WHERE owner_id=$1)",[a]);
      await run(a);assert.equal(messages.length,1);
    });
  } finally {
    await pool.query("DELETE FROM motorcycles WHERE created_by_id=ANY($1::text[])",[owners]);
    await pool.query("DELETE FROM rides WHERE created_by_id=ANY($1::text[])",[owners]);
    await pool.query("DELETE FROM riders WHERE created_by_id=ANY($1::text[])",[owners]);
    await pool.query("DELETE FROM redline_users WHERE id=ANY($1::text[])",[owners]);
    await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));
    assert.deepEqual((await pool.query("SELECT id,updated_date FROM rides ORDER BY id")).rows,before);
    await pool.end();
  }
});
