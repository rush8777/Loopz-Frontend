import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const markup = readFileSync(new URL("../src/components/marketing/WaitlistModal.astro", import.meta.url), "utf8");
const source = markup.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
function setup(response={ok:true,json:async()=>({message:"Joined!"})}) {
  const events={}, formEvents={}, dialogEvents={}, requests=[];
  const trigger={disabled:false,focus(){},getClientRects:()=>[{}]};
  const email={value:"",validity:{valid:true},focus(){}};
  const status={textContent:""},submit={disabled:false,textContent:""};
  const form={elements:{namedItem:()=>email},querySelector:()=>submit,reset(){email.value="";},addEventListener(n,fn){formEvents[n]=fn;}};
  const dialog={open:false,dataset:{},querySelector(q){return q.includes("form")?form:q.includes("status")?status:submit;},showModal(){this.open=true;},close(){this.open=false;dialogEvents.close();},focus(){},addEventListener(n,fn){dialogEvents[n]=fn;}};
  const classes=new Set();
  const doc={querySelector:()=>dialog,body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},addEventListener(n,fn,capture){events[n]={fn,capture};}};
  class Data {get(n){return n==="name"?"Test":"";}}
  const fetch=async (...args)=>{requests.push(args);return response;};
  new Function("document","FormData","fetch",source)(doc,Data,fetch);
  return {dialog,email,status,submit,requests,classes,events,click(){events.click.fn({target:{closest:()=>trigger},preventDefault(){}});},send(){return formEvents.submit({preventDefault(){}});}};
}
test("inline delegated click opens native modal and submit sends JSON to waitlist",async()=>{
  const t=setup();
  assert.equal(t.events.click.capture,true);
  assert.equal(t.dialog.open,false);
  t.click();
  assert.equal(t.dialog.open,true);
  assert.equal(t.classes.has("waitlist-open"),true);
  assert.equal(t.requests.length,0);
  t.email.value="test@example.com";
  await t.send();
  assert.equal(t.requests.length,1);
  assert.equal(t.requests[0][0],"/api/waitlist");
  assert.equal(t.requests[0][1].method,"POST");
  assert.equal(JSON.parse(t.requests[0][1].body).email,"test@example.com");
  assert.equal(t.status.textContent,"Joined!");
  t.dialog.close();
  assert.equal(t.classes.has("waitlist-open"),false);
  t.click();assert.equal(t.submit.disabled,false);
});
test("invalid email makes no request and server errors permit retry",async()=>{
  const t=setup({ok:false,json:async()=>({message:"Waitlist unavailable"})});
  t.click();await t.send();assert.equal(t.requests.length,0);
  assert.equal(t.status.textContent,"Enter a valid email address.");
  t.email.value="test@example.com";await t.send();
  assert.equal(t.requests.length,1);assert.equal(t.submit.disabled,false);
  assert.equal(t.status.textContent,"Waitlist unavailable");
});
test("HTML fallback responses cannot report a fake successful signup",async()=>{
  const t=setup({ok:true,json:async()=>{throw Error("Not JSON");}});
  t.click();t.email.value="test@example.com";await t.send();
  assert.equal(t.submit.disabled,false);
  assert.equal(t.status.textContent,"Waitlist is unavailable. Please try again.");
});
