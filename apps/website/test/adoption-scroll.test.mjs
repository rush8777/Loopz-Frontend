import test from "node:test";
import assert from "node:assert/strict";
import { activeSceneIndex, mountAdoptionScroll, ADOPTION_DESKTOP_QUERY } from "../src/scripts/adoption-scroll.mjs";
test("nearest scene follows scroll both ways",()=>{
  const rects=[{top:0,bottom:600},{top:600,bottom:1200},{top:1200,bottom:1800}];
  for(const [anchor,index] of [[-100,0],[300,0],[599,0],[601,1],[1000,1],[1250,2],[2200,2],[310,0]])assert.equal(activeSceneIndex(rects,anchor),index);
});
test("desktop activates on scroll, mobile and reduced motion restore normal flow",()=>{
  let scroll=0,frame=null,change;
  const copies=[0,1,2].map(i=>({getBoundingClientRect:()=>({top:i*600-scroll,bottom:(i+1)*600-scroll})}));
  const visuals=[0,1,2].map(()=>({dataset:{}}));
  const attrs=new Set();
  const section={dataset:{},querySelectorAll:s=>s.includes("copy")?copies:visuals,setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k)};
  const events={};
  const media={matches:true,addEventListener:(name,cb)=>{change=cb}};
  const win={innerHeight:800,matchMedia:q=>{assert.equal(q,ADOPTION_DESKTOP_QUERY);return media},addEventListener:(name,cb)=>events[name]=cb,requestAnimationFrame:cb=>{frame=cb;return 1},cancelAnimationFrame:()=>{frame=null}};
  const selected=()=>visuals.findIndex(v=>v.dataset.active==="true");
  mountAdoptionScroll(section,win);
  assert.ok(attrs.has("data-scroll-enhanced"));
  assert.equal(selected(),0);
  scroll=800;events.scroll();frame();assert.equal(selected(),2);
  scroll=0;events.scroll();frame();assert.equal(selected(),0);
  media.matches=false;change();assert.ok(!attrs.has("data-scroll-enhanced"));
  events.scroll();assert.equal(frame===null||typeof frame==="function",true);
  media.matches=true;change();assert.ok(attrs.has("data-scroll-enhanced"));assert.equal(selected(),0);
});
