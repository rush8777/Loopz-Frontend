import test from "node:test";
import assert from "node:assert/strict";
import { initial, missions, transition, target, visitorPlacement, calloutPlacement, instructionFor, cardOrder, shouldShuffle } from "../src/components/landing/geo-hero-demo.mjs";

for (const [key, mission] of Object.entries(missions)) {
  test(key + " guided mission completes and resets", () => {
    let state = transition(initial(key), "guide", missions);
    assert.equal(target(state, missions), mission.steps[0]);
    state = transition(state, mission.steps[0], missions);
    assert.equal(state.page, mission.page);
    assert.equal(state.step, 1);
    state = transition(state, mission.steps[1], missions);
    assert.equal(state.step, 2);
    if (key === "feedback") {
      assert.equal(transition(state, mission.steps[2], missions).done, false);
      assert.equal(target(state, missions), "rating:5");
      state = transition(state, "rating:5", missions);
    }
    state = transition(state, mission.steps[2], missions);
    assert.equal(state.done, true);
    assert.equal(target(state, missions), null);
    assert.deepEqual(transition(state, "reset", missions), initial(key));
  });
}
test("closing a dialog and going to the wrong page restores the next cue", () => {
  let state = transition(initial(), "guide", missions);
  state = transition(state, "nav-sources", missions);
  state = transition(state, "connect", missions);
  state = transition(state, "close", missions);
  assert.equal(target(state, missions), "connect");
  state = transition(state, "nav-team", missions);
  assert.equal(target(state, missions), "nav-sources");
});
test("switching missions clears completion and dialog", () => {
  let state = transition(transition(initial(), "nav-sources", missions), "connect", missions);
  state = transition(state, "mission:invite", missions);
  assert.deepEqual(state, initial("invite"));
});

test("other workspace actions start their corresponding mission", () => {
  let state = transition(initial("connect"), "nav-team", missions);
  state = transition(state, "invite", missions);
  assert.equal(state.mission, "invite");
  assert.equal(state.dialog, "invite");
  assert.equal(state.step, 2);
  assert.equal(transition(state, "confirm-invite", missions).done, true);
});

test("custom visitor cursor retains the real hotspot at all edges", () => {
  for (const [x,y] of [[0,0],[799,0],[799,499],[0,499],[410,220]]) {
    const p=visitorPlacement(x,y,800,500);
    assert.equal(p.x,x);
    assert.equal(p.y,y);
  }
  const p=visitorPlacement(799,499,800,500);
  assert.ok(p.labelX<0 && p.labelY<0);
});
test("pointer callout stays inside the stage and avoids the target", () => {
  for(const t of [{left:700,top:50,right:790,bottom:90},{left:10,top:12,right:115,bottom:50},{left:710,top:450,right:795,bottom:490}]){
    const p=calloutPlacement(t,800,500,200,85);
    const x=p.x+p.bubbleX,y=p.y+p.bubbleY;
    assert.ok(x>=10&&y>=10&&x+200<=790&&y+85<=490);
    assert.ok(x+200<=t.left||x>=t.right||y+85<=t.top||y>=t.bottom);
  }
});
test("feedback callout changes from rating to submission and disappears when done",()=>{
  let s=transition(initial("feedback"),"guide",missions);
  s=transition(transition(s,"nav-overview",missions),"feedback",missions);
  assert.match(instructionFor(s,missions),/rating/);
  s=transition(s,"rating:4",missions);
  assert.match(instructionFor(s,missions),/Send feedback/);
  s=transition(s,"confirm-feedback",missions);
  assert.equal(instructionFor(s,missions),"");
});

test("card shuffling is a real permutation tied to workflow steps",()=>{
  let s=initial();
  assert.deepEqual(cardOrder(s),[0,1,2,3,4,5]);
  const guided=transition(s,"guide",missions);
  assert.equal(shouldShuffle(s,guided),false);
  const page=transition(guided,"nav-sources",missions);
  assert.equal(shouldShuffle(guided,page),true);
  assert.equal(new Set(cardOrder(page)).size,6);
  assert.ok(cardOrder(page).indexOf(0)>0);
  const dialog=transition(page,"connect",missions);
  assert.equal(shouldShuffle(page,dialog),true);
  assert.equal(new Set(cardOrder(dialog)).size,6);
  const done=transition(dialog,"confirm-source",missions);
  assert.equal(shouldShuffle(dialog,done),true);
  assert.equal(cardOrder(done)[0],0);
  assert.equal(shouldShuffle(done,done),false);
});
