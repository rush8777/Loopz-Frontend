import test from "node:test";
import assert from "node:assert/strict";
import { initial, missions, transition, target, visitorPlacement, calloutPlacement, instructionFor, cardOrder, shouldShuffle, nextDemoAction, demoDelay, DEMO_REPLAY_DELAY, guidedState, heroAvatarSource, GEO_STATIC_AVATAR, GEO_THINKING_AVATAR } from "../src/components/landing/geo-hero-demo.mjs";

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
  assert.match(instructionFor(s,missions),/Continue/);
  s=transition(s,"confirm-feedback",missions);
  assert.equal(instructionFor(s,missions),"");
});

test("cards stay fixed until a valid Continue action completes each mission",()=>{
  for(const [id,m] of Object.entries(missions)){
    let s=initial(id);
    const baseline=cardOrder(s);
    assert.equal(new Set(baseline).size,6);
    const advance=(action,expected=false)=>{
      const next=transition(s,action,missions);
      assert.equal(shouldShuffle(s,next,action),expected);
      if(!expected&&!s.done)assert.deepEqual(cardOrder(next),baseline);
      s=next;
    };
    advance("guide");
    advance(m.steps[0]);
    advance(m.steps[1]);
    advance("close");
    advance(m.steps[1]);
    if(id==="feedback"){advance(m.steps[2]);advance("rating:4");}
    advance(m.steps[2],true);
    assert.equal(s.done,true);
    assert.equal(cardOrder(s)[0],0);
    assert.equal(shouldShuffle(s,s,m.steps[2]),false);
    assert.equal(shouldShuffle(s,initial(id),"reset"),false);
  }
});
test("switching pages or missions never triggers card animation",()=>{
  const s=transition(initial(),"guide",missions);
  for(const action of ["nav-sources","nav-team","nav-overview","mission:invite","reset"]){
    assert.equal(shouldShuffle(s,transition(s,action,missions),action),false);
  }
});

test("larger cursor label flips at canvas edges while keeping exact hotspot",()=>{
  const p=visitorPlacement(490,390,500,400,44,24,31,34);
  assert.equal(p.x,490);
  assert.equal(p.y,390);
  assert.ok(p.labelX<0&&p.labelY<0);
  assert.ok(p.x+p.labelX+44<=500&&p.y+p.labelY+24<=400);
});
test("larger callout fits a narrower canvas",()=>{
  for(const t of [{left:580,top:40,right:640,bottom:84},{left:18,top:470,right:140,bottom:520}]){
    const p=calloutPlacement(t,650,560,290,110,[],31,34);
    const x=p.x+p.bubbleX,y=p.y+p.bubbleY;
    assert.ok(x>=10&&y>=10&&x+290<=640&&y+110<=550);
    assert.ok(p.x+31<=650&&p.y+34<=560);
    assert.ok(x+290<=t.left||x>=t.right||y+110<=t.top||y>=t.bottom);
  }
});

test("all guided steps wait for user clicks and only completion can schedule a reset",()=>{
  for(const [id,m] of Object.entries(missions)){
    let s=guidedState(initial(id)),shuffles=0;
    assert.equal(target(s,missions),m.steps[0]);
    const assertWaiting=()=>{
      assert.equal(nextDemoAction(s),null);
      assert.equal(demoDelay(s),null);
    };
    const click=action=>{
      const next=transition(s,action,missions);
      if(shouldShuffle(s,next,action))shuffles++;
      s=next;
    };
    assertWaiting();
    click(m.steps[0]);assertWaiting();
    click(m.steps[1]);assertWaiting();
    if(id==="feedback"){
      click(m.steps[2]);assertWaiting();
      click("rating:3");assertWaiting();
    }
    click(m.steps[2]);
    assert.ok(s.done);
    assert.equal(shuffles,1);
    assert.equal(nextDemoAction(s),"reset");
    assert.equal(demoDelay(s),DEMO_REPLAY_DELAY);
    const replay=guidedState(transition(s,nextDemoAction(s),missions));
    assert.deepEqual(replay,guidedState(initial(id)));
    assert.equal(target(replay,missions),m.steps[0]);
    assert.equal(nextDemoAction(replay),null);
    assert.equal(demoDelay(replay),null);
    assert.equal(shouldShuffle(s,replay,"reset"),false);
  }
});

test("hero uses thinking blob only during visible guidance",()=>{
  const state={visible:true,documentHidden:false,reducedMotion:false,guiding:true,done:false};
  assert.equal(heroAvatarSource(state),GEO_THINKING_AVATAR);
  for(const override of [{visible:false},{documentHidden:true},{reducedMotion:true},{guiding:false},{done:true},{failed:true}]){
    assert.equal(heroAvatarSource({...state,...override}),GEO_STATIC_AVATAR);
  }
});
