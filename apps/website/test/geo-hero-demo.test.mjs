import test from "node:test";
import assert from "node:assert/strict";
import { initial, missions, transition, target } from "../src/components/landing/geo-hero-demo.mjs";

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
