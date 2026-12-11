import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const markup = readFileSync(new URL("../src/components/marketing/WaitlistModal.astro", import.meta.url),"utf8");
const source=markup.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
function setup(response={ok:true,status:201,json:async()=>({message:"Joined!"})}, {loading=false,missingForm=false,missingWebsite=false}={}) {
  const events={}, formEvents={}, buttonEvents={}, requests=[];
  const trigger={disabled:false,focus(){},getClientRects:()=>[{}]};
  const inputEvents={};
  const field=()=>({value:"",validity:{valid:true},focus(){},addEventListener(n,fn){inputEvents[n]=fn;}});
  const name=field(),email=field(),website=field();
  const status={textContent:"",dataset:{}},button={disabled:false,textContent:"",addEventListener(n,fn){buttonEvents[n]=fn;}};
  const form={querySelector(q){return q.includes('"name"')?name:q.includes('"email"')?email:website;},reset(){name.value=email.value=website.value="";},addEventListener(n,fn){formEvents[n]=fn;}};
  const dialog={focus(){}};
  const modal={hidden:true,dataset:{},contains:()=>true,querySelectorAll(){return [];}};
  const classes=new Set();
  const ids={"movcues-waitlist":modal,"movcues-waitlist-form":missingForm?null:form,"movcues-waitlist-dialog":dialog,"movcues-waitlist-name":name,"movcues-waitlist-email":email,"movcues-waitlist-website":missingWebsite?null:website,"waitlist-status":status,"movcues-waitlist-submit":button};
  const document={readyState:loading?"loading":"complete",getElementById:id=>ids[id]||null,querySelector:()=>modal,body:{classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}},addEventListener(n,fn){events[n]=fn;}};
  const fetch=async (...args)=>{requests.push(args);return response;};
  new Function("document","fetch","AbortController","setTimeout","clearTimeout","console",source)(document,fetch,AbortController,setTimeout,clearTimeout,{warn(){},error(){}});
  return {modal,name,email,status,button,requests,classes,ready(){events.DOMContentLoaded?.();},open(){events.click({target:{closest:()=>trigger},preventDefault(){}});},click(){return buttonEvents.click({preventDefault(){}});},enter(){return missingForm?inputEvents.keydown({key:"Enter",preventDefault(){}}):formEvents.submit({preventDefault(){}});}};
}
test("original overlay opens, clicking submit directly sends name and email",async()=>{
  const t=setup();t.open();
  assert.equal(t.modal.hidden,false);assert.equal(t.requests.length,0);
  t.name.value=" Test User ";t.email.value=" test@example.com ";
  await t.click();
  assert.equal(t.requests.length,1);assert.equal(t.requests[0][0],"/api/waitlist");
  assert.equal(t.requests[0][1].method,"POST");
  const body=JSON.parse(t.requests[0][1].body);
  assert.equal(body.name,"Test User");assert.equal(body.email,"test@example.com");
  assert.equal(t.status.textContent,"Joined!");assert.equal(t.button.disabled,true);
  await t.enter();assert.equal(t.requests.length,1);
});
test("keyboard submit and validation work; API errors remain visible and retryable",async()=>{
  const t=setup({ok:false,status:503,json:async()=>({message:"Waitlist temporarily unavailable."})});t.open();
  await t.click();assert.equal(t.requests.length,0);assert.equal(t.status.dataset.state,"error");
  t.email.value="test@example.com";await t.enter();
  assert.equal(t.requests.length,1);assert.equal(t.button.disabled,false);assert.equal(t.status.textContent,"Waitlist temporarily unavailable.");
});
test("HTML responses are not reported as successful signups",async()=>{
  const t=setup({ok:true,status:200,json:async()=>{throw Error("Not JSON");}});t.open();t.email.value="test@example.com";await t.click();
  assert.equal(t.button.disabled,false);assert.equal(t.status.dataset.state,"error");
  assert.equal(t.status.textContent,"The waitlist API did not return JSON. Check the deployed Cloudflare Worker.");
});

test("initialization waits until DOMContentLoaded when parser is still running",async()=>{
  const t=setup(undefined,{loading:true});
  assert.equal(t.modal.dataset.waitlistReady,undefined);
  t.ready();assert.equal(t.modal.dataset.waitlistReady,"true");
  t.open();t.email.value="test@example.com";await t.click();assert.equal(t.requests.length,1);
});
test("missing form wrapper or optional honeypot cannot disable direct submission",async()=>{
  const t=setup(undefined,{missingForm:true,missingWebsite:true});
  assert.equal(t.modal.dataset.waitlistReady,"true");
  t.open();t.email.value="test@example.com";await t.click();
  assert.equal(t.requests.length,1);assert.equal(JSON.parse(t.requests[0][1].body).website,"");
});
