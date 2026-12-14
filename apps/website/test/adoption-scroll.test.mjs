import test from "node:test";
import assert from "node:assert/strict";
import { activeSceneIndex, delayedSceneIndex, mountAdoptionScroll, ADOPTION_DESKTOP_QUERY, shouldPlayScene } from "../src/scripts/adoption-scroll.mjs";
test("nearest scene follows scroll both ways",()=>{
  const rects=[{top:0,bottom:600},{top:600,bottom:1200},{top:1200,bottom:1800}];
  for(const [anchor,index] of [[-100,0],[300,0],[599,0],[601,1],[1000,1],[1250,2],[2200,2],[310,0]])assert.equal(activeSceneIndex(rects,anchor),index);
});

test("scene changes wait for a short scroll threshold",()=>{
  const rects=[{top:0,bottom:600},{top:600,bottom:1200},{top:1200,bottom:1800}];
  assert.equal(delayedSceneIndex(rects,510,0),1);
  assert.equal(delayedSceneIndex(rects,509,0),0);
  assert.equal(delayedSceneIndex(rects,800,1),1);
  assert.equal(delayedSceneIndex(rects,510,1),0);
});
test("only the selected copy and image are active; scrolling backwards restores the previous pair",()=>{
  let scroll=0,change,serial=0;
  const frames=new Map(),events={},attrs=new Set();
  const tracks=[0,1,2].map(i=>({getBoundingClientRect:()=>({top:i*600-scroll,bottom:(i+1)*600-scroll})}));
  const panel=()=>({dataset:{},inert:false,attributes:new Set(),setAttribute(k){this.attributes.add(k)},removeAttribute(k){this.attributes.delete(k)}});
  const copies=[panel(),panel(),panel()],visuals=[panel(),panel(),panel()];
  const section={dataset:{},querySelectorAll:s=>s.includes("track")?tracks:s.includes("copy")?copies:visuals,setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),getBoundingClientRect:()=>({})};
  const media={matches:true,addEventListener:(name,cb)=>{change=cb}};
  const win={innerHeight:800,matchMedia:q=>q===ADOPTION_DESKTOP_QUERY?media:{matches:false,addEventListener(){}},addEventListener:(name,cb)=>events[name]=cb,requestAnimationFrame:cb=>{frames.set(++serial,cb);return serial},cancelAnimationFrame:id=>frames.delete(id)};
  const flush=()=>{const work=[...frames.values()];frames.clear();work.forEach(cb=>cb())};
  const assertActive=index=>{
    for(const panels of [copies,visuals])panels.forEach((el,i)=>{
      assert.equal(el.dataset.active,String(i===index));
      assert.equal(el.inert,i!==index);
      assert.equal(el.attributes.has("aria-hidden"),i!==index);
    });
  };
  mountAdoptionScroll(section,win);flush();
  assert.ok(attrs.has("data-scroll-enhanced"));
  assert.ok(attrs.has("data-scroll-ready"));
  assertActive(0);
  scroll=500;events.scroll();flush();assertActive(1);
  assert.equal(copies[0].dataset.exiting,"true");
  assert.equal(section.dataset.scrollDirection,"down");
  scroll=1200;events.scroll();flush();assertActive(2);
  scroll=0;events.scroll();flush();assertActive(0);
  assert.equal(section.dataset.scrollDirection,"up");
  media.matches=false;change();
  assert.ok(!attrs.has("data-scroll-enhanced"));
  for(const el of [...copies,...visuals]){assert.equal(el.inert,false);assert.equal(el.attributes.has("aria-hidden"),false);}
  media.matches=true;change();flush();assertActive(0);
});

test("video autoplay is restricted to the visible active scene, and disabled for reduced motion",()=>{
  const base={inViewport:true,documentHidden:false,enhanced:true,active:0,index:0,reducedMotion:false};
  assert.equal(shouldPlayScene(base),true);
  assert.equal(shouldPlayScene({...base,index:1}),false);
  assert.equal(shouldPlayScene({...base,inViewport:false}),false);
  assert.equal(shouldPlayScene({...base,documentHidden:true}),false);
  assert.equal(shouldPlayScene({...base,reducedMotion:true}),false);
  assert.equal(shouldPlayScene({...base,enhanced:false,index:1}),true);
});
