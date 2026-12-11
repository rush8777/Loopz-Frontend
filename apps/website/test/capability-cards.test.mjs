import test from "node:test";
import assert from "node:assert/strict";
import { mountCapabilityCards } from "../src/scripts/capability-cards.mjs";
test("each card runs only while visible, motion allowed and document active",()=>{
  const cards=[{dataset:{}},{dataset:{}},{dataset:{}},{dataset:{}}];
  let callback,observed=[],onMotion,onVisibility;
  const root={dataset:{},querySelectorAll:()=>cards};
  const motion={matches:false,addEventListener:(n,cb)=>onMotion=cb};
  const win={matchMedia:()=>motion,document:{hidden:false,addEventListener:(n,cb)=>onVisibility=cb},IntersectionObserver:class{constructor(cb){callback=cb;}observe(card){observed.push(card);}}};
  mountCapabilityCards(root,win);
  assert.equal(observed.length,4);assert.deepEqual(cards.map(c=>c.dataset.running),["false","false","false","false"]);
  callback([{target:cards[0],isIntersecting:true,intersectionRatio:.6},{target:cards[1],isIntersecting:true,intersectionRatio:.1}]);
  assert.deepEqual(cards.map(c=>c.dataset.running),["true","false","false","false"]);
  win.document.hidden=true;onVisibility();assert.equal(cards[0].dataset.running,"false");
  win.document.hidden=false;onVisibility();assert.equal(cards[0].dataset.running,"true");
  motion.matches=true;onMotion();assert.equal(cards[0].dataset.running,"false");
  motion.matches=false;onMotion();assert.equal(cards[0].dataset.running,"true");
  callback([{target:cards[0],isIntersecting:false,intersectionRatio:0},{target:cards[2],isIntersecting:true,intersectionRatio:.3}]);
  assert.deepEqual(cards.map(c=>c.dataset.running),["false","false","true","false"]);
  mountCapabilityCards(root,win);assert.equal(observed.length,4);
});
test("fallback without IntersectionObserver stays static",()=>{
  const card={dataset:{}};
  mountCapabilityCards({dataset:{},querySelectorAll:()=>[card]},{matchMedia:()=>({matches:false,addEventListener(){}}),document:{hidden:false,addEventListener(){}}});
  assert.equal(card.dataset.running,"false");
});
