import test from "node:test";
import assert from "node:assert/strict";
import { inputs, outputs, networkPaths, mountNetwork } from "../src/scripts/geo-intelligence-network.mjs";
test("all nine unique knowledge and guidance nodes map to the intended hub endpoints",()=>{
  const left=networkPaths(inputs,"in"),right=networkPaths(outputs,"out");
  assert.equal(left.length,5);assert.equal(right.length,4);
  assert.equal(new Set([...left,...right].map(p=>p.id)).size,9);
  left.forEach((p,i)=>{assert.ok(p.d.startsWith("M 252 "+((i+.5)*400/5)));assert.ok(p.d.endsWith("416 200"));});
  right.forEach((p,i)=>{assert.ok(p.d.startsWith("M 584 200"));assert.ok(p.d.endsWith("748 "+((i+.5)*400/4)));});
  assert.ok(right[0].delay>left[0].delay);
});
test("pulse playback follows viewport, document visibility and reduced motion",()=>{
  let intersect,change,visibility;
  const root={dataset:{},addEventListener(){}};
  const motion={matches:false,addEventListener(_,cb){change=cb}};
  const win={matchMedia:()=>motion,document:{hidden:false,addEventListener(_,cb){visibility=cb}},IntersectionObserver:class{constructor(cb){intersect=cb}observe(){}}};
  mountNetwork(root,win);
  assert.equal(root.dataset.running,"false");
  intersect([{isIntersecting:true}]);assert.equal(root.dataset.running,"true");assert.equal(root.dataset.entered,"true");
  win.document.hidden=true;visibility();assert.equal(root.dataset.running,"false");
  win.document.hidden=false;visibility();assert.equal(root.dataset.running,"true");
  motion.matches=true;change();assert.equal(root.dataset.running,"false");
  motion.matches=false;change();assert.equal(root.dataset.running,"true");
  intersect([{isIntersecting:false}]);assert.equal(root.dataset.running,"false");
});
