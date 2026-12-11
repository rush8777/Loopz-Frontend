import test from "node:test";
import assert from "node:assert/strict";
import { serveWaitlist } from "../src/waitlist/handler.mjs";
const url="https://movcues.com/api/waitlist";
const make=(body,opts={})=>new Request(url,{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://movcues.com",...opts.headers},body:JSON.stringify(body)});
const valid={name:"  Test   User ",email:" TEST@example.com ",elapsedMs:1500};
test("restored D1 insertion normalizes input and does not cache the response",async()=>{
  let sql,values,calls=0;
  const env={WAITLIST_DB:{prepare(q){sql=q;return {bind(...args){values=args;return this;},async run(){calls++;}}}}};
  const response=await serveWaitlist(make(valid),env);
  assert.equal(response.status,201);assert.equal(response.headers.get("Cache-Control"),"no-store");
  assert.equal(sql,"INSERT INTO waitlist (name, email) VALUES (?, ?)");assert.deepEqual(values,["Test User","test@example.com"]);assert.equal(calls,1);
});
test("duplicates and unavailable bindings have explicit errors",async()=>{
  const env={WAITLIST_DB:{prepare(){return {bind(){return this;},async run(){throw Error("UNIQUE constraint failed");}}}}};
  assert.equal((await serveWaitlist(make(valid),env)).status,409);
  assert.equal((await serveWaitlist(make(valid),{})).status,503);
});
test("invalid payloads, origin, content type, method and premature submits never write",async()=>{
  let calls=0;const env={WAITLIST_DB:{prepare(){calls++;throw Error("unexpected");}}};
  for(const [req,status] of [[make(null),400],[make([]),400],[make({...valid,email:"bad"}),400],[make({...valid,name:"x".repeat(2200)}),413],[make({...valid,elapsedMs:100}),429],[make(valid,{headers:{Origin:"https://other.test"}}),403],[make(valid,{headers:{"Content-Type":"text/plain"}}),415],[new Request(url),405],[make({...valid,website:"spam"}),200]])assert.equal((await serveWaitlist(req,env)).status,status);
  assert.equal(calls,0);
});
