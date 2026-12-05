import test from "node:test";
import assert from "node:assert/strict";
import { tokenize, wordDelay, TEXT_SELECTOR, BLOCK_SELECTOR } from "../src/scripts/landing-scroll-reveal.mjs";
test("tokenization preserves whitespace, punctuation and Unicode",()=>{
  for(const text of ["  Hello, world!\n","Guide users — right here.", "Don't guess. Ask.", "","日本語  テスト"]){
    assert.equal(tokenize(text).join(""),text);
  }
});
test("stagger is quick and bounded even for long paragraphs",()=>{
  assert.equal(wordDelay(0,true),0);
  assert.equal(wordDelay(1,true),60);
  assert.equal(wordDelay(100,true),540);
  assert.equal(wordDelay(1,false),19);
  assert.equal(wordDelay(100,false),420);
  assert.ok(wordDelay(4,true)+620<=1200);
});
test("reveal targets exclude hero headline and product internals",()=>{
  assert.ok(!TEXT_SELECTOR.includes(".hero-headline"));
  assert.ok(!BLOCK_SELECTOR.includes(".hero-product"));
  assert.ok(!TEXT_SELECTOR.includes(".geo-lab"));
  assert.ok(TEXT_SELECTOR.includes(".capability-copy h3"));
  assert.ok(BLOCK_SELECTOR.includes(".story-step"));
});
